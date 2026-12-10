'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const { WebSocket } = require('ws');
const rules = require('./skirmish-rules.js');
const frontier = require('./skirmish-frontier.js');
const { createLanServer } = require('./lan-server.cjs');

test('two opposing players control their own commanders and retain independent combat input', () => {
  const state = rules.create({ mode: 'frontier', roomSides: ['ally', 'enemy'], aiCommanders: { enemy: 'vanguard' }, random: () => .4 });
  const green = state.units[state.roomControls.ally];
  const red = state.units[state.roomControls.enemy];
  const ai = state.units[state.frontier.armies.third.commander];
  const point = state.frontier.points[0];
  Object.assign(green, { x: point.x - 40, y: point.y });
  Object.assign(red, { x: point.x + 40, y: point.y });
  rules.begin(state);
  rules.step(state, 1 / 60, { ally: { x: 1 }, enemy: { x: -1 } });
  assert.ok(green.x > point.x - 40);
  assert.ok(red.x < point.x + 40);
  assert.equal(rules.frontierCommand(state, 'third', 'attack'), false);
  assert.equal(rules.frontierCommand(state, 'ally', 'attack', { x: 1 }), true);
  assert.equal(rules.frontierCommand(state, 'enemy', 'attack', { x: -1 }), true);
  assert.equal(rules.frontierCommand(state, 'ally', 'attack', { x: 1 }), true);
  assert.equal(rules.frontierCommand(state, 'enemy', 'attack', { x: -1 }), true);
  assert.notEqual(green.inputBuffer, red.inputBuffer);
  assert.equal(green.inputBuffer.index, green.index);
  assert.equal(red.inputBuffer.index, red.index);
  for (let frame = 0; frame < 18; frame++) rules.step(state, 1 / 60);
  assert.ok(green.hp < green.maxHp, 'red hit green');
  assert.ok(red.hp < red.maxHp, 'green hit red');
  assert.equal(ai.inputBuffer, undefined);
  red.hp = 0;
  rules.step(state, 1 / 60);
  assert.notEqual(state.roomControls.enemy, red.index);
  assert.equal(state.units[state.roomControls.enemy].side, 'enemy');
  assert.equal(state.roomControls.ally, green.index);
});

test('all four camps have independent cavalry mounts that only their own commanders can ride', () => {
  const sides = ['ally', 'enemy', 'third', 'fourth'];
  const state = rules.create({ mode: 'frontier', roomSides: sides, random: () => .4 });
  const horses = state.frontier.horses;
  assert.deepEqual(Object.keys(horses), sides);
  assert.equal(new Set(Object.values(horses).map(horse => horse.index)).size, 4);
  const soldierCounts = sides.map(side => frontier.soldierCount(state, side));
  rules.begin(state);
  const enemy = state.units[state.roomControls.enemy];
  const enemySpawn = { x: enemy.x, y: enemy.y };
  Object.assign(enemy, { x: horses.ally.x, y: horses.ally.y });
  assert.equal(rules.frontierCommand(state, 'enemy', 'mount'), false);
  Object.assign(enemy, enemySpawn);
  for (const side of sides) {
    const horse = horses[side];
    const unit = state.units[state.roomControls[side]];
    const camp = state.arena.camps.find(camp => camp.side === side);
    assert.equal(horse.side, side);
    assert.ok((horse.x - camp.x) * camp.facing > 0);
    assert.deepEqual(frontier.travel(unit, horse.x, horse.y, false), { x: horse.x, y: horse.y });
    assert.equal(horse.maxHp, 520);
    assert.equal(horse.hp, horse.maxHp);
    Object.assign(unit, { x: horse.x, y: horse.y });
    assert.equal(rules.frontierCommand(state, side, 'mount'), true);
    assert.equal(horse.rider, unit.index);
    assert.equal(rules.isMounted(state, unit), true);
  }
  rules.step(state, 1 / 60, { ally: { x: 1 } });
  const rider = state.units[horses.ally.rider];
  assert.equal(horses.ally.x, rider.x);
  assert.equal(horses.ally.y, rider.y);
  assert.equal(rules.frontierCommand(state, 'ally', 'mount'), true);
  assert.equal(horses.ally.rider, null);
  assert.equal(horses.enemy.rider, enemy.index);
  assert.deepEqual(sides.map(side => frontier.soldierCount(state, side)), soldierCounts);
});

test('room strategists can issue scoped tactics and switch back to the same commander', () => {
  const state = rules.create({ mode: 'frontier', roomSides: ['ally', 'third'], random: () => .4 });
  rules.begin(state);
  const commander = state.units[state.roomControls.third];
  const opponent = state.units[state.roomControls.ally];
  const army = state.frontier.armies.third;
  assert.equal(rules.frontierCommand(state, 'third', 'switch-role'), true);
  assert.equal(state.roomControls.third, army.strategist);
  assert.equal(state.roomControls.ally, opponent.index);
  const target = { targetIndex: opponent.index };
  assert.equal(rules.frontierCommand(state, 'third', 'issue-movement', { selection: [opponent.index], ...target }), false);
  assert.equal(rules.frontierCommand(state, 'third', 'issue-movement', {
    selection: Array(rules.MAX_SELECTION + 1).fill(commander.index), ...target,
  }), false);
  assert.equal(rules.frontierCommand(state, 'third', 'issue-movement', { selection: [commander.index], ...target }), true);
  assert.deepEqual(commander.manualOrder, { type: 'target', ...target });
  assert.equal(rules.frontierCommand(state, 'third', 'battle-stance', { stance: 'wall', selection: [commander.index] }), true);
  assert.equal(commander.battleStance, 'wall');
  assert.equal(rules.frontierCommand(state, 'third', 'unit-order', { order: 'advance', selection: [commander.index] }), true);
  assert.equal(commander.advanceUntil, state.time + 5);
  assert.equal(rules.frontierCommand(state, 'third', 'switch-role'), true);
  assert.equal(state.roomControls.third, commander.index);
});

test('an enemy strike can hit an unmounted warhorse and hitting its rider can force a dismount', () => {
  const state = rules.create({ mode: 'frontier', roomSides: ['ally', 'enemy'], aiCommanders: { enemy: 'vanguard' }, random: () => .4 });
  const { ally, enemy } = state.frontier.horses;
  const attacker = state.units[state.roomControls.ally];
  const defender = state.units[state.roomControls.enemy];
  const { x, y } = state.frontier.points[0];
  Object.assign(attacker, { x: x - 65, y });
  Object.assign(defender, { x: x + 250, y });
  Object.assign(ally, { x: x - 3, y });
  Object.assign(enemy, { x, y });
  rules.begin(state);
  assert.equal(rules.frontierCommand(state, 'ally', 'attack', { x: 1 }), true);
  for (let frame = 0; frame < 30; frame++) rules.step(state, 1 / 60);
  assert.ok(enemy.hp < enemy.maxHp);
  assert.equal(ally.hp, ally.maxHp);
  assert.equal(defender.hp, defender.maxHp);

  Object.assign(defender, { x, y });
  assert.equal(rules.frontierCommand(state, 'enemy', 'mount'), true);
  const horseHealth = enemy.hp;
  const riderHealth = defender.hp;
  Object.assign(attacker, { x: x - 65, y, action: null, combo: null, attackCooldown: 0 });
  assert.equal(rules.frontierCommand(state, 'ally', 'attack', { x: 1 }), true);
  for (let frame = 0; frame < 18; frame++) rules.step(state, 1 / 60);
  assert.ok(defender.hp < riderHealth);
  assert.equal(horseHealth - enemy.hp, Math.round((riderHealth - defender.hp) / 2));
  assert.equal(rules.isMounted(state, defender), true);

  enemy.hp = 1;
  Object.assign(defender, { x, y, knockX: 0, knockY: 0 });
  Object.assign(attacker, { x: x - 65, y, action: null, combo: null, attackCooldown: 0 });
  assert.equal(rules.frontierCommand(state, 'ally', 'attack', { x: 1 }), true);
  for (let frame = 0; frame < 18; frame++) rules.step(state, 1 / 60);
  assert.ok(defender.hp > 0 && defender.hp < defender.maxHp);
  assert.equal(enemy.hp, 0);
  assert.equal(enemy.rider, null);
  assert.ok(enemy.fallenAt > 0);
  assert.equal(rules.isMounted(state, defender), false);
  assert.equal(rules.frontierCommand(state, 'enemy', 'mount'), false);
});

test('an arrow can hit an enemy warhorse independently of the commander', () => {
  const state = rules.create({ mode: 'frontier', roomSides: ['ally', 'enemy'], player: 'bowmaster', random: () => .4 });
  const target = state.frontier.horses.enemy;
  const attacker = state.units[state.roomControls.ally];
  const defender = state.units[state.roomControls.enemy];
  const { x, y } = state.frontier.points[0];
  Object.assign(attacker, { x: x - 155, y });
  Object.assign(target, { x, y });
  Object.assign(defender, { x: x + 380, y });
  rules.begin(state);
  assert.equal(rules.frontierCommand(state, 'ally', 'attack', { x: 1 }), true);
  for (let frame = 0; frame < 30; frame++) rules.step(state, 1 / 60);
  assert.ok(target.hp < target.maxHp);
  assert.equal(defender.hp, defender.maxHp);
});

async function connect(port, t) {
  const socket = new WebSocket('ws://127.0.0.1:' + port + '/lan-socket');
  const messages = [];
  let wake;
  socket.on('message', data => {
    messages.push(JSON.parse(data));
    wake?.();
  });
  t.after(() => socket.terminate());
  await once(socket, 'open');
  return {
    send: message => socket.send(JSON.stringify(message)),
    async take(type, match = () => true) {
      const timeout = AbortSignal.timeout(4000);
      while (!timeout.aborted) {
        const index = messages.findIndex(message => message.type === type && match(message));
        if (index >= 0) return messages.splice(index, 1)[0];
        await new Promise(resolve => {
          wake = () => {
            timeout.removeEventListener('abort', wake);
            wake = undefined;
            resolve();
          };
          timeout.addEventListener('abort', wake, { once: true });
        });
      }
      throw new Error('missing ' + type + '; recent messages: ' + messages.slice(-4).map(message => message.type + '/' + message.phase));
    },
  };
}

test('two players pick their commanders and share the battle, result and rematch', { timeout: 12_000 }, async t => {
  let created = 0;
  const lan = createLanServer({ createBattle(options) {
    const state = rules.create({ ...options, random: () => .4 });
    if (++created === 1) {
      state.time = frontier.TIME_LIMIT - 3;
      const point = state.frontier.points[0];
      const commander = state.units[state.roomControls.third];
      Object.assign(commander, { x: point.x, y: point.y });
      Object.assign(state.frontier.horses.third, { x: point.x + 24, y: point.y, hp: 450 });
      point.claimant = 'third';
      point.held = frontier.CAPTURE_TIME - .05;
      state.units[state.frontier.armies.third.gate].hp = 100;
      const pass = state.frontier.borderPasses.find(site => site.id === 'east');
      pass.gate.hp = 0;
      frontier.breach(state, pass.gate, 'third');
      for (const army of Object.values(state.frontier.armies)) army.economyAt = Infinity;
    }
    return state;
  } });
  lan.server.listen(0, '127.0.0.1');
  t.after(lan.close);
  await once(lan.server, 'listening');
  const port = lan.server.address().port;
  const response = await fetch('http://127.0.0.1:' + port + '/lan');
  assert.equal(response.status, 200);
  const page = await response.text();
  assert.match(page, /创建房间/);
  assert.match(page, /出战主将 <select id="lan-commander">/);
  assert.match(page, /src="\.\/frontier-strategy\/skirmish-scene\.js"/);
  const host = await connect(port, t);
  const guest = await connect(port, t);
  host.send({ type: 'create' });
  const { code, commander } = await host.take('room', room => room.host && room.sides.length === 1);
  assert.equal(commander, 'vanguard');
  guest.send({ type: 'join', code });
  await guest.take('room', room => !room.host);
  guest.send({ type: 'pick', side: 'ally' });
  assert.match((await guest.take('error')).message, /已被/);
  host.send({ type: 'pick', side: 'third' });
  await host.take('room', room => room.side === 'third');
  guest.send({ type: 'pick', side: 'ally' });
  await guest.take('room', room => room.side === 'ally' && room.commander === 'vanguard');
  guest.send({ type: 'pick-commander', commander: 'constructor' });
  assert.match((await guest.take('error')).message, /可用的主将/);
  guest.send({ type: 'pick-commander', commander: 'bowmaster' });
  host.send({ type: 'pick-commander', commander: 'tactician' });
  await guest.take('room', room => room.commander === 'bowmaster');
  guest.send({ type: 'pick-commander', commander: 'iron' });
  await guest.take('room', room => room.commander === 'iron');
  await host.take('room', room => room.commander === 'tactician');
  guest.send({ type: 'start' });
  assert.match((await guest.take('error')).message, /房主/);
  host.send({ type: 'start' });
  const first = await host.take('snapshot', view => view.phase === 'fighting');
  assert.deepEqual(await guest.take('snapshot', view => view.time === first.time), first);
  assert.deepEqual(Object.keys(first.controls), ['ally', 'third']);
  assert.equal(first.units[first.controls.third].side, 'third');
  assert.equal(first.units[first.controls.ally].side, 'ally');
  assert.equal(first.units[first.controls.third].profile, 'tactician');
  assert.equal(first.units[first.controls.ally].profile, 'iron');
  assert.equal(first.frontier.points.length, 9);
  assert.equal(first.frontier.dens.length, 12);
  assert.equal(first.units.filter(unit => unit.wallId).length, 20);
  const pass = first.frontier.passages.find(site => site.id === 'east');
  assert.equal(pass.owner, 'third');
  assert.equal(first.units[pass.gate].passId, 'east');
  assert.equal(first.units[pass.gate].hp, 2000);
  assert.equal(first.units[first.frontier.armies.third.strategist].special, 'strategist');
  guest.send({ type: 'pick-commander', commander: 'vanguard' });
  const captured = await guest.take('snapshot', view => view.frontier.points[0].owner === 'third');
  assert.deepEqual(await host.take('snapshot', view => view.time === captured.time), captured);

  guest.send({ type: 'action', round: 1, kind: 'iron' });
  const coated = await host.take('snapshot', view => view.units[view.controls.ally].ironUntil > view.time);
  assert.deepEqual(await guest.take('snapshot', view => view.time === coated.time), coated);
  assert.equal(coated.units[coated.controls.ally].ironReadyAt - coated.units[coated.controls.ally].ironUntil, 12.5);

  assert.deepEqual(Object.keys(captured.frontier.horses), ['ally', 'enemy', 'third', 'fourth']);
  assert.equal(captured.frontier.horses.third.hp, 450);
  host.send({ type: 'action', round: 1, kind: 'mount' });
  const mounted = await host.take('snapshot', view => view.frontier.horses.third.rider === view.controls.third);
  assert.deepEqual(await guest.take('snapshot', view => view.time === mounted.time), mounted);
  for (let i = 0; i < 2; i++) host.send({ type: 'action', round: 1, kind: 'economy', key: 'cook-tiger', change: 'add', side: 'ally' });
  const queued = await guest.take('snapshot', view => view.frontier.armies.third.kitchenQueue[0]?.count === 2);
  assert.deepEqual(queued.frontier.armies.ally.kitchenQueue, []);
  assert.equal(queued.frontier.armies.third.kitchenQueue[0].reserved, false);
  assert.equal(queued.frontier.armies.third.meat, 0);
  const before = captured.units[captured.controls.ally];
  guest.send({ type: 'input', round: 1, x: 1 });
  guest.send({ type: 'action', round: 1, kind: 'dash', x: 1 });
  const moved = await host.take('snapshot', view => view.units[view.controls.ally].x > before.x + 10);
  assert.deepEqual(await guest.take('snapshot', view => view.time === moved.time), moved);
  const final = await host.take('snapshot', view => view.phase !== 'fighting');
  assert.equal(final.time, frontier.TIME_LIMIT);
  assert.equal(final.frontier.armies.third.gate, first.frontier.armies.third.gate);
  assert.deepEqual(await guest.take('snapshot', view => view.phase !== 'fighting'), final);
  host.send({ type: 'rematch' });
  const next = await guest.take('snapshot', view => view.round === 2 && view.phase === 'fighting');
  assert.ok(next.time < 1);
  assert.deepEqual(next.controls, first.controls);
  assert.equal(next.units[next.controls.third].profile, 'tactician');
  assert.equal(next.units[next.controls.ally].profile, 'iron');
  assert.equal(next.units[next.controls.ally].ironUntil, 0);
  assert.ok(Object.values(next.frontier.horses).every(horse => horse.hp === horse.maxHp && horse.rider === null));
  assert.deepEqual(await host.take('snapshot', view => view.round === 2 && view.time === next.time), next);
  guest.send({ type: 'leave' });
  const lobby = await host.take('room', room => room.phase === 'lobby' && room.sides.length === 1 && room.side === 'third');
  assert.equal(lobby.code, code);
});
