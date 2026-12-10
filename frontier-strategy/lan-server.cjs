'use strict';

const http = require('node:http');
const { createReadStream } = require('node:fs');
const { stat } = require('node:fs/promises');
const path = require('node:path');
const { randomInt } = require('node:crypto');
const { networkInterfaces } = require('node:os');
const { WebSocketServer, WebSocket } = require('ws');
const rules = require('./skirmish-rules.js');
const { arena } = require('./skirmish-frontier.js');
const { WORK_ORDERS, COMMANDER_RELICS } = require('./skirmish-frontier-ecology.js');
const { STANCES } = require('./skirmish-frontier-strategist.js');

const STEP = 1 / 60;
const SNAPSHOT_EVERY = 3;
const SIDES = arena.camps.map(camp => camp.side);
const ACTIONS = new Set(['attack', 'skill', 'dash', 'jump', 'banner', 'volley', 'iron', 'recruit', 'mount', 'medicine', 'economy',
  'switch-role', 'issue-movement', 'unit-order', 'battle-stance', 'commander-relic', 'horse-revive']);
const ORDER_CHANGES = new Set(['add', 'remove', 'priority', 'cancel']);
const UNIT_ORDERS = new Set(['advance', 'hold', 'withdraw', 'auto']);
const UNIT_FIELDS = (
  'index side x y dx dy facing hp maxHp moving action attackCooldown skillCooldown dashCooldown dash jump guard ' +
  'stagger flash reaction combo flourish spearGuard ironUntil ironReadyAt volleyCooldown tacticianHold tacticianLatched crossbow crossbowExit ' +
  'bannerCooldown bannerBuff structure cavalryRun brace capturePost captureSalute medicine squadRole squadTactic ' +
  'special neutral beastKey outfit edgeStacks edgeUntil tigerUntil heartGuardUntil reviveToken ' +
  'reviveProtectedUntil engineWindup engineFiredAt siegePosture commandAt stride shake recycleAt ' +
  'manualOrder tacticalOrder battleStance advanceUntil sprint sweepCharges sweepRechargeAt swordGuardUntil ' +
  'surgeStacks huntStacks huntRollUntil blinkUntil retreating'
).split(' ');
const ARMY_FIELDS = (
  'gate commander strategist grain income iron meat topTarget criticalThreat recruitTemplate waves lastRecruitTime ' +
  'weaponStock armorStock mealStock beastBuffs smithQueue kitchenQueue workshopQueue engineSlots workshopReady ' +
  'commanderRelics stanceReadyAt chargeReadyAt battleStance'
).split(' ');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.wav': 'audio/wav' };

function fields(source, keys) {
  const view = {};
  for (const key of keys) if (source?.[key] !== undefined) view[key] = source[key];
  return view;
}

function snapshot(state, round) {
  const { phase, winner, time, roomControls, waves, arrows, effects, frontier } = state;
  const { points, horse, horses, passBattleStarted, wallState, stones } = frontier;
  const armies = Object.fromEntries(SIDES.map(side => [
    side, {
      ...fields(frontier.armies[side], ARMY_FIELDS),
      persona: { label: frontier.armies[side].persona?.label },
      strategistProfile: fields(frontier.armies[side].strategistProfile, ['id', 'name']),
    },
  ]));
  const profiles = {};
  const units = state.units.map(unit => {
    const key = unit.profile.commanderKey ?? unit.profile.id ?? unit.profile.name;
    profiles[key] = unit.profile;
    return { ...fields(unit, UNIT_FIELDS), profile: key, borderGuard: Boolean(unit.borderGuard),
      ...(unit.campWall ? { wallId: unit.campWall.id } : {}),
      ...(unit.borderPass ? { passId: unit.borderPass.id } : {}) };
  });
  const passages = frontier.borderPasses.map(pass => ({ id: pass.id, owner: pass.owner, gate: pass.gate.index }));
  const dens = frontier.wildDens.map(({ beast, respawnAt }) => ({ beast, respawnAt }));
  return { type: 'snapshot', round, phase, winner, time, controls: roomControls, units, profiles,
    waves, arrows, effects, frontier: { points, horse, horses, passBattleStarted, armies, wallState, stones, passages, dens } };
}

function serve(request, response) {
  let url;
  try { url = new URL(request.url, 'http://localhost'); }
  catch { response.writeHead(400).end(); return; }
  const page = url.pathname === '/lan' || url.pathname === '/' ? '/frontier-strategy/skirmish-lan.html' : url.pathname;
  const classicFiles = /^\/(?:index\.html|skirmish\.html|skirmish(?:-[-a-z]+)?\.js|game-menu\.js|style\.css|art\/(?:iron-general\/)?[-a-zA-Z0-9_.]+\.(?:png|webp)|audio\/[-a-zA-Z0-9_.]+\.wav)$/;
  const strategyFiles = /^\/frontier-strategy\/(?:index\.html|skirmish-lan\.html|skirmish-[-a-z]+\.js|style\.css|lan-(?:client\.js|room\.css)|art\/[-a-zA-Z0-9_.]+\.(?:png|webp))$/;
  if ((request.method !== 'GET' && request.method !== 'HEAD') || !(classicFiles.test(page) || strategyFiles.test(page))) {
    response.writeHead(404).end('Not found');
    return;
  }
  const file = path.join(__dirname, '..', page.slice(1));
  stat(file).then(info => {
    if (!info.isFile()) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)],
      'Content-Length': info.size,
      'Cache-Control': /\/(?:art|audio)\//.test(page) ? 'public, max-age=3600' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  }).catch(() => response.writeHead(404).end('Not found'));
}

function directions(message) {
  return {
    x: [-1, 0, 1].includes(message.x) ? message.x : 0,
    y: [-1, 0, 1].includes(message.y) ? message.y : 0,
    attack: message.attack === true,
    flourish: message.flourish === true,
    spearGuard: message.spearGuard === true,
  };
}

function createLanServer({ createBattle = rules.create } = {}) {
  const rooms = new Map();
  const server = http.createServer(serve);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  server.on('upgrade', (request, socket, head) => {
    const origin = request.headers.origin;
    if (request.url !== '/lan-socket' || (origin && origin !== 'http://' + request.headers.host)) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, peer => sockets.emit('connection', peer));
  });

  const send = (peer, data) => {
    if (peer.socket.readyState === WebSocket.OPEN) peer.socket.send(JSON.stringify(data));
  };
  const error = (peer, message) => send(peer, { type: 'error', message });
  function notify(room, message) {
    for (const [index, peer] of room.players.entries()) {
      send(peer, { type: 'room', code: room.code, host: index === 0, side: peer.side, commander: peer.commander,
        sides: room.players.map(player => player.side), phase: room.state?.phase ?? 'lobby', message });
    }
  }
  function publish(room, force = false) {
    const data = JSON.stringify(snapshot(room.state, room.round));
    for (const peer of room.players) {
      if (peer.socket.readyState === WebSocket.OPEN && (force || peer.socket.bufferedAmount < 512_000)) peer.socket.send(data);
    }
  }
  function leave(peer) {
    const { room } = peer;
    if (!room) return;
    room.players.splice(room.players.indexOf(peer), 1);
    peer.room = null;
    peer.side = null;
    if (!room.players.length) rooms.delete(room.code);
    else {
      room.state = null;
      notify(room, '另一名玩家已离开，可以邀请朋友重新加入。');
    }
  }
  function add(room, peer) {
    peer.room = room;
    peer.side = SIDES.find(side => room.players.every(player => player.side !== side));
    peer.commander = 'vanguard';
    room.players.push(peer);
    notify(room);
  }
  function start(room) {
    const commanders = Object.fromEntries(room.players.map(({ side, commander }) => [side, commander]));
    room.state = createBattle({ mode: 'frontier', roomSides: Object.keys(commanders),
      player: commanders.ally, aiCommanders: commanders });
    room.round++;
    room.tick = 0;
    for (const peer of room.players) {
      peer.input = {};
      peer.commands.length = 0;
      peer.flourishReleased = false;
      peer.lastInput = performance.now();
    }
    rules.begin(room.state);
    notify(room);
    publish(room, true);
  }
  function receive(peer, message) {
    if (!message || typeof message !== 'object') return;
    const { room } = peer;
    if (message.type === 'create' && !room) {
      if (rooms.size >= 12) return error(peer, '房间已满，请稍后再试。');
      let code;
      do { code = randomInt(10_000, 100_000).toString(); } while (rooms.has(code));
      const created = { code, players: [], round: 0, tick: 0, state: null };
      rooms.set(code, created);
      return add(created, peer);
    }
    if (message.type === 'join' && !room) {
      const target = typeof message.code === 'string' && rooms.get(message.code.trim());
      if (!target) return error(peer, '找不到该房间，请检查房间码。');
      if (target.players.length >= 2) return error(peer, '房间已有两名玩家。');
      return add(target, peer);
    }
    if (!room) return;
    if (message.type === 'leave') {
      leave(peer);
      return send(peer, { type: 'left' });
    }
    if (message.type === 'pick' && !room.state && SIDES.includes(message.side)) {
      if (room.players.some(player => player !== peer && player.side === message.side)) {
        notify(room);
        return error(peer, '这个阵营已被另一名玩家选择。');
      }
      peer.side = message.side;
      return notify(room);
    }
    if (message.type === 'pick-commander' && !room.state) {
      const { commander } = message;
      if (typeof commander !== 'string' || !Object.hasOwn(rules.commanders, commander)) {
        return error(peer, '请选择一名可用的主将。');
      }
      peer.commander = commander;
      return notify(room);
    }
    if (message.type === 'start' || message.type === 'rematch') {
      if (room.players[0] !== peer) return error(peer, '等待房主开始对局。');
      if (room.players.length !== 2) return error(peer, '需要两名玩家才能开战。');
      if (message.type === 'start' ? !room.state : room.state && room.state.phase !== 'fighting') start(room);
      return;
    }
    if (room.state?.phase !== 'fighting' || message.round !== room.round) return;
    if (message.type === 'input') {
      peer.lastInput = performance.now();
      peer.input = directions(message);
      peer.flourishReleased ||= message.flourishReleased === true;
    } else if (message.type === 'action' && ACTIONS.has(message.kind) && peer.commands.length < 12) {
      const { kind } = message;
      if (kind === 'economy') {
        const { key, change } = message;
        if (typeof key !== 'string' || !ORDER_CHANGES.has(change) ||
            (!Object.hasOwn(WORK_ORDERS, key) && (key !== 'hunter' || change !== 'add'))) return;
        peer.commands.push({ kind: 'economy', input: { key, change } });
        return;
      }
      if (kind === 'issue-movement' || kind === 'unit-order' || kind === 'battle-stance') {
        const { selection, x, y, targetIndex, order, stance } = message;
        if (!Array.isArray(selection) || selection.length > rules.MAX_SELECTION ||
            (kind !== 'battle-stance' && !selection.length) ||
            selection.some(index => !Number.isSafeInteger(index) || !rules.orderable(room.state.units[index], peer.side))) return;
        if (kind === 'issue-movement' && (targetIndex === undefined
          ? !Number.isFinite(x) || !Number.isFinite(y) : !Number.isSafeInteger(targetIndex))) return;
        if (kind === 'unit-order' && !UNIT_ORDERS.has(order)) return;
        if (kind === 'battle-stance' && (typeof stance !== 'string' || !Object.hasOwn(STANCES, stance))) return;
        peer.commands.push({ kind, input: { selection, x, y, targetIndex, order, stance } });
        return;
      }
      if (kind === 'commander-relic') {
        const { key } = message;
        if (typeof key === 'string' && Object.hasOwn(COMMANDER_RELICS, key)) peer.commands.push({ kind, input: { key } });
        return;
      }
      peer.commands.push({ kind, input: directions(message) });
    } else if (message.type === 'clear') {
      peer.input = {};
      peer.commands.length = 0;
      peer.flourishReleased = false;
      rules.frontierCommand(room.state, peer.side, 'clear');
    }
  }

  sockets.on('connection', socket => {
    socket.on('error', () => socket.terminate());
    const peer = { socket, room: null, side: null, input: {}, commands: [], alive: true };
    socket.on('pong', () => { peer.alive = true; });
    socket.on('message', (data, binary) => {
      if (binary) return;
      let message;
      try { message = JSON.parse(data); } catch { return; }
      receive(peer, message);
    });
    socket.on('close', () => leave(peer));
    const ping = setInterval(() => {
      if (!peer.alive) return socket.terminate();
      peer.alive = false;
      socket.ping();
    }, 10_000);
    socket.once('close', () => clearInterval(ping));
  });

  let previousTick = performance.now();
  let elapsed = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    elapsed = Math.min(elapsed + (now - previousTick) / 1000, STEP * 5);
    previousTick = now;
    while (elapsed + 1e-8 >= STEP) {
      elapsed -= STEP;
      for (const room of rooms.values()) {
        const { state } = room;
        if (state?.phase !== 'fighting') continue;
        const controls = {};
        for (const peer of room.players) {
          for (const command of peer.commands) {
            if (rules.frontierCommand(state, peer.side, command.kind, command.input) && command.kind === 'switch-role') {
              peer.input = {};
              peer.flourishReleased = false;
            }
          }
          peer.commands.length = 0;
          if (now - peer.lastInput > 900) peer.input = {};
          controls[peer.side] = { ...peer.input, flourishReleased: peer.flourishReleased };
          peer.flourishReleased = false;
        }
        rules.step(state, STEP, controls);
        room.tick++;
        if (state.phase !== 'fighting') notify(room);
        if (room.tick % SNAPSHOT_EVERY === 0 || state.phase !== 'fighting') publish(room, state.phase !== 'fighting');
      }
    }
  }, 8);
  server.once('close', () => clearInterval(loop));
  return { server, close: () => {
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.close();
  } };
}

if (require.main === module) {
  const [host = '127.0.0.1', port = '3080'] = process.argv.slice(2);
  const lan = createLanServer();
  lan.server.on('error', err => {
    console.error(err.message);
    lan.close();
    process.exitCode = 1;
  });
  lan.server.listen(Number(port), host, () => {
    const address = host.includes(':') ? '[' + host + ']' : host;
    const port = lan.server.address().port;
    if (host === '0.0.0.0') {
      console.log('本机: http://127.0.0.1:' + port + '/lan');
      for (const { family, internal, address } of Object.values(networkInterfaces()).flat().filter(Boolean)) {
        if (family === 'IPv4' && !internal) console.log('局域网: http://' + address + ':' + port + '/lan');
      }
    } else console.log('乱世先锋 · 四军争关局域网: http://' + address + ':' + port + '/lan');
  });
}
module.exports = { createLanServer, snapshot };
