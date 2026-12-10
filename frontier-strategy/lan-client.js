(() => {
  'use strict';

  const panel = document.getElementById('lan-room');
  const status = document.getElementById('lan-status');
  const actions = document.getElementById('lan-actions');
  const lobby = document.getElementById('lan-lobby');
  const join = document.getElementById('lan-join');
  const create = document.getElementById('lan-create');
  const codeInput = document.getElementById('lan-code-input');
  const factions = document.getElementById('lan-faction');
  const commanders = document.getElementById('lan-commander');
  const start = document.getElementById('lan-start');
  const leave = document.getElementById('lan-leave');
  const retry = document.getElementById('skirmish-retry');
  const mode = document.getElementById('skirmish-mode');
  const camps = globalThis.SkirmishFrontier.arena.camps;
  const names = Object.fromEntries(camps.map(({ side, name }) => [side, name]));
  const wallGeometry = new Map(globalThis.SkirmishFrontier.arena.campWalls.map(wall => [wall.id, wall]));
  const homeMode = '四军争关 · 局域网';
  let socket;
  let room = null;
  let latest = null;
  let applied = null;
  let targets = [];
  let lastInput = 0;

  for (const camp of camps) factions.add(new Option(camp.name, camp.side));
  for (const [key, { name }] of Object.entries(globalThis.CommanderSkirmish.commanders)) {
    commanders.add(new Option(name, key));
  }

  function renderRoom(message) {
    const connected = socket?.readyState === WebSocket.OPEN;
    const waiting = room?.phase === 'lobby';
    actions.hidden = Boolean(room);
    lobby.hidden = !waiting;
    panel.hidden = Boolean(room && !waiting);
    create.disabled = !connected;
    join.querySelector('button').disabled = !connected;
    leave.hidden = !room;
    mode.textContent = room ? names[room.side] + ' · 房间 ' + room.code : homeMode;
    document.getElementById('lan-room-code').textContent = room?.code ?? '';
    retry.hidden = Boolean(room && !room.host);
    document.getElementById('lan-result-note').hidden = !room || room.host;
    if (waiting) {
      factions.value = room.side;
      commanders.value = room.commander;
      for (const option of factions.options) option.disabled = option.value !== room.side && room.sides.includes(option.value);
      start.disabled = !room.host || room.sides.length < 2;
    }
    status.textContent = message ?? (waiting
      ? room.sides.length < 2 ? '把房间码发给朋友，等待对方加入。'
        : room.host ? '两人已就位，选好阵营和主将即可开战。' : '选择阵营和主将，等待房主开战。'
      : connected ? '创建房间，或输入朋友给你的房间码。' : '正在连接房间服务…');
  }

  function send(message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  function connect() {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(protocol + '//' + location.host + '/lan-socket');
    socket.addEventListener('open', () => renderRoom());
    socket.addEventListener('close', () => {
      room = latest = null;
      renderRoom('连接已断开，正在重新连接。');
      setTimeout(connect, 1200);
    });
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.type === 'snapshot') {
        if (room && room.phase !== 'lobby') latest = message;
      } else if (message.type === 'room') {
        room = message;
        if (room.phase === 'lobby') latest = null;
        renderRoom(room.message);
      } else if (message.type === 'left') {
        room = latest = null;
        renderRoom();
      } else if (message.type === 'error') renderRoom(message.message);
    });
  }

  create.addEventListener('click', () => send({ type: 'create' }));
  join.addEventListener('submit', event => {
    event.preventDefault();
    send({ type: 'join', code: codeInput.value });
  });
  factions.addEventListener('change', () => send({ type: 'pick', side: factions.value }));
  commanders.addEventListener('change', () => send({ type: 'pick-commander', commander: commanders.value }));
  start.addEventListener('click', () => send({ type: 'start' }));
  leave.addEventListener('click', () => send({ type: 'leave' }));
  renderRoom();
  connect();

  function applySnapshot(battle, dt) {
    if (!latest || !room) return;
    if (latest !== applied) {
      const { phase, time, winner, controls, units, profiles, frontier, effects, waves, arrows } = latest;
      const { dens, passages, ...view } = frontier;
      Object.assign(battle, { phase, time, winner, roomControls: controls, selected: controls[room.side], effects, waves, arrows });
      // JSON encodes the initial, unrestricted recruitment time as null.
      for (const army of Object.values(view.armies)) army.lastRecruitTime ??= -Infinity;
      const war = battle.frontier;
      Object.assign(war, view);
      for (const [index, den] of dens.entries()) {
        Object.assign(war.wildDens[index], { beast: den.beast, respawnAt: den.respawnAt ?? Infinity });
      }
      const passes = new Map(war.borderPasses.map(pass => [pass.id, pass]));
      const walls = {};
      units.forEach(({ profile, wallId, passId, x, y, ...data }, index) => {
        const previous = targets[index];
        const fresh = !previous || profile !== previous.profile || Boolean(data.hp > 0 && previous.hp <= 0);
        if (fresh) {
          battle.units[index] = { x, y, phase: 0, gait: 0, horseCycle: 0, flourishExit: null };
        }
        const unit = battle.units[index];
        const camp = camps.find(camp => camp.side === data.side);
        const homeGate = data.structure && !wallId && !passId;
        Object.assign(unit, { manualOrder: null, tacticalOrder: null, battleStance: null, advanceUntil: 0, sprint: null }, data, {
          profile: profiles[profile], field: battle.arena.field, camp, frontierArmy: war.armies[data.side],
          warhorse: profiles[profile].role === 'commander' ? war.horses?.[data.side] : undefined,
          frontierWallState: war.wallState, campWall: wallGeometry.get(wallId), borderPass: passes.get(passId),
          building: homeGate ? camp?.gate : undefined, headquarters: homeGate ? camp?.headquarters : undefined,
        });
        if (wallId) walls[wallId] = unit;
        targets[index] = { x, y, profile, hp: unit.hp };
      });
      battle.units.length = units.length;
      targets.length = units.length;
      war.walls = walls;
      war.gates = camps.map(camp => battle.units[war.armies[camp.side].gate]);
      for (const { id, owner, gate } of passages) Object.assign(passes.get(id), { owner, gate: battle.units[gate] });
      war.collisionGates = [...war.gates, ...war.borderPasses.map(pass => pass.gate)];
      for (const unit of battle.units) unit.frontierGates = war.collisionGates;
      applied = latest;
    }
    const mix = 1 - Math.exp(-32 * dt);
    battle.units.forEach((unit, index) => {
      const target = targets[index];
      unit.x += (target.x - unit.x) * mix;
      unit.y += (target.y - unit.y) * mix;
    });
  }

  globalThis.FrontierLan = {
    side: () => room?.side ?? 'ally',
    round: () => latest ? room.code + '/' + latest.round : '',
    resetView: () => { applied = null; targets = []; lastInput = 0; },
    applySnapshot,
    input(commands, released, now) {
      if (!latest || room?.phase !== 'fighting' || (!released && now - lastInput < 45)) return false;
      lastInput = now;
      send({ type: 'input', round: latest.round, ...commands, flourishReleased: released });
      return true;
    },
    action(kind, direction = {}) {
      if (latest && room?.phase === 'fighting') send({ type: 'action', round: latest.round, kind, ...direction });
    },
    economy(key, change) {
      if (latest && room?.phase === 'fighting') send({ type: 'action', round: latest.round, kind: 'economy', key, change });
    },
    clear() {
      if (latest && room?.phase === 'fighting') send({ type: 'clear', round: latest.round });
    },
    rematch() {
      if (room?.host) send({ type: 'rematch' });
    },
  };
})();
