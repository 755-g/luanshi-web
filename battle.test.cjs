const test = require('node:test');
const assert = require('node:assert/strict');
const Battle = require('./battle.js');

function run(state, seconds, input = {}) {
  const frames = Math.ceil(seconds / (1 / 30));
  state.seenEvents ||= [];
  for (let i = 0; i < frames && state.phase !== 'victory' && state.phase !== 'defeat'; i++) {
    Battle.step(state, 1 / 30, input);
    state.seenEvents.push(...state.events);
  }
  return state;
}

test('creates one fixed, deterministic deployment and expected interface', () => {
  const a = Battle.create(17), b = Battle.create(17);
  assert.equal(a.width, 2300); assert.equal(a.height, 560);
  assert.equal(a.units.filter(u => u.team === 'ally' && u.kind === 'cavalry').length, 58);
  assert.equal(a.units.filter(u => u.team === 'enemy').length, 65);
  assert.deepEqual(a.units.map(u => [u.kind, u.x, u.y, u.hp]), b.units.map(u => [u.kind, u.x, u.y, u.hp]));
  assert.equal(a.hero.x, 570); assert.equal(a.phase, 'ready');
});

test('charge reaches enemy line, resolves shield blocks and knockback impacts', () => {
  const s = Battle.create(42);
  assert.equal(Battle.order(s, 'charge'), true);
  assert.equal(s.phase, 'fighting');
  let firstHit = null;
  for (let i = 0; i < 270; i++) {
    Battle.step(s, 1 / 30);
    s.seenEvents ||= []; s.seenEvents.push(...s.events);
    if (firstHit === null && s.events.some(e => e.type === 'impact' || e.type === 'block')) firstHit = (i + 1) / 30;
  }
  assert.ok(firstHit >= 3 && firstHit <= 5, `first collision at ${firstHit}s`);
  assert.ok(s.stats.blocked > 0 || s.stats.impacts > 0, JSON.stringify(s.stats));
  assert.ok(s.seenEvents.some(e => e.type === 'impact' || e.type === 'block'));
});

test('rally returns units and permits another charge after cooldown', () => {
  const s = Battle.create(123);
  assert.equal(Battle.order(s, 'charge'), true);
  run(s, 4);
  assert.equal(Battle.order(s, 'rally'), true);
  assert.ok(s.units.some(u => u.team === 'ally' && u.mode === 'rally'));
  run(s, 5);
  assert.equal(Battle.order(s, 'charge'), true);
  assert.ok(s.events.some(e => e.type === 'charge'));
});

test('player movement, attack and dash obey cooldowns; commands emit persistent events', () => {
  const s = Battle.create(9);
  assert.equal(Battle.attack(s), true); assert.equal(Battle.attack(s), false);
  assert.equal(Battle.dash(s), true); assert.equal(Battle.dash(s), false);
  assert.ok(s.events.some(e => e.type === 'swing'));
  const xBeforeDashStep = s.hero.x;
  Battle.step(s, 1 / 30, { x: 1, y: -1 });
  assert.ok(s.hero.vx > 226, `dash speed was ${s.hero.vx}`);
  assert.ok(s.hero.x > xBeforeDashStep && s.hero.y < 280);
  assert.ok(s.events.some(e => e.type === 'swing'));
});

test('seeded battles can reach both real terminal outcomes; recreate restarts cleanly', () => {
  const win = Battle.create(5);
  run(win, 150);
  assert.equal(win.phase, 'victory');
  assert.equal(win.stats.enemyDown, 65);
  const loss = Battle.create(5);
  for (const u of loss.units) if (u.team === 'ally') { u.hp = 1; }
  run(loss, 20);
  assert.equal(loss.phase, 'defeat');
  const restarted = Battle.create(5);
  assert.equal(restarted.phase, 'ready'); assert.equal(restarted.time, 0);
  assert.equal(restarted.units.filter(u => !u.dead).length, 124);
});
