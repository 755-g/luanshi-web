const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { createContext, runInContext } = require('node:vm');
const Battle = require('./skirmish-rules.js');
const Frontier = require('./skirmish-frontier.js');
const Ecology = require('./skirmish-frontier-ecology.js');
const Strategists = require('./skirmish-frontier-strategist.js');
const FrontierCavalry = require('./skirmish-frontier-cavalry.js');
const ChargeDrill = require('./skirmish-charge-drill.js');

function step(state, seconds, input = {}) {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) Battle.step(state, 1 / 60, input);
}

function walkOnOpenGround(state, rider, goal) {
  FrontierCavalry.step(state, rider, 1 / 60, {
    objective: () => goal, clear: () => true, thrust() {},
    move(unit, dx, dy) { unit.x += dx; unit.y += dy; },
    face(unit, dx, dy) { Object.assign(unit, { dx, dy, facing: Math.sign(dx) || unit.facing }); },
  });
}

function place(sourceIndex, targets = []) {
  const state = Battle.create();
  Battle.begin(state);
  for (const unit of state.units) {
    unit.x = unit.side === 'ally' ? 200 : 1240;
    unit.y = 350 + unit.index % 2 * 100;
    unit.action = { hit: true, left: 100 };
  }
  const source = state.units[sourceIndex];
  Battle.select(state, sourceIndex);
  source.x = 680;
  source.y = 410;
  source.action = null;
  for (const [index, x, y] of targets) {
    state.units[index].x = source.x + x;
    state.units[index].y = source.y + y;
  }
  return { state, source };
}

function impacts(state) {
  return state.effects.filter(effect => effect.type === 'impact');
}

function onDrySand(unit, outline) {
  return outline.every(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    return (bx - ax) * (unit.y - ay) - (by - ay) * (unit.x - ax) >= -1e-6;
  });
}

test('雁回关 deploys four armies that trade damage, reinforce, and finish the battle', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .72 });
  assert.deepEqual(state.arena.camps.map(({ side }) => Frontier.soldierCount(state, side)), [18, 18, 18, 18]);
  assert.deepEqual([state.arena.width, state.arena.height], [10140, 4420]);
  assert.equal(Battle.player(state).profile.role, 'commander');
  for (const gate of state.frontier.gates) assert.deepEqual([gate.hp, gate.maxHp], [10500, 10500]);
  for (const { x, y } of state.units) assert.deepEqual(Frontier.boundaryPoint(x, y), { x, y });

  Battle.begin(state);
  const attacks = new Set();
  const mountedAttacks = new Set();
  let lastImpact = 0;
  for (let i = 0; i < Frontier.TIME_LIMIT * 60 && state.phase === 'fighting'; i++) {
    Battle.step(state, 1 / 60, { auto: true });
    for (const effect of impacts(state)) {
      if (effect.id <= lastImpact) continue;
      lastImpact = effect.id;
      const source = state.units[effect.source];
      const sourceSide = effect.sourceSide ?? source.side;
      for (const contact of effect.contacts) {
        const target = state.units[contact.target];
        const targetSide = contact.targetSide ?? target.side;
        assert.notEqual(sourceSide, targetSide);
        if (contact.amount > 0) attacks.add(`${sourceSide}/${targetSide}`);
        if (source.cavalryRun && effect.cavalryOutcome === 'broken' && contact.amount > 0) mountedAttacks.add(source.side);
      }
    }
  }
  assert.ok(attacks.has('enemy/third'));
  assert.ok(attacks.has('third/enemy'));
  assert.ok([...attacks].some(pair => pair.startsWith('ally/')));
  assert.ok([...attacks].some(pair => pair.startsWith('fourth/')));
  assert.deepEqual([...mountedAttacks].sort(), state.arena.camps.map(camp => camp.side).sort());
  assert.notEqual(state.phase, 'fighting');
  const gates = Object.values(state.frontier.armies).map(army => state.units[army.gate]);
  gates.sort((a, b) => b.hp - a.hp);
  if (gates[1].hp > 0) assert.ok(Math.abs(state.time - Frontier.TIME_LIMIT) < 1 / 60);
  assert.equal(state.winner, gates[0].hp === gates[1].hp ? null : gates[0].side);
  assert.ok(Object.values(state.frontier.armies).every(army => army.waves > 0));
});

function freezeFrontier(random) {
  const state = Battle.create({ mode: 'frontier', random });
  Battle.begin(state);
  for (const unit of state.units) {
    unit.action = { hit: true, left: 120 };
    if (unit.cavalryRun) unit.stagger = 120;
  }
  for (const army of Object.values(state.frontier.armies)) {
    army.recruitAt = Infinity;
    army.economyAt = Infinity;
  }
  return state;
}

test('a marching fighter slips past stationary allies instead of pushing them down the road', () => {
  for (const count of [1, 3]) {
    const state = freezeFrontier(() => .72);
    const hero = Battle.player(state);
    const x = state.arena.field.x - 500;
    const y = state.arena.field.y + 235;
    Object.assign(hero, { x, y, action: null });
    const blockers = state.units.filter(unit => unit !== hero && unit.side === hero.side && !unit.structure).slice(0, count);
    blockers.forEach((unit, index) => Object.assign(unit, { x: x + 60, y: y + index * 46 }));

    step(state, .95, { x: 1 });
    assert.ok(hero.x > x + 200);
    assert.ok(Math.abs(hero.y - y) > 15);
    assert.ok(blockers.every(unit => Math.abs(unit.x - (x + 60)) < 40));
  }
});

test('allied infantry approaching in opposite directions step aside and keep marching', () => {
  const state = freezeFrontier(() => .72);
  const hero = Battle.player(state);
  const x = state.arena.field.x - 500;
  const y = state.arena.field.y + 235;
  Object.assign(hero, { x, y, action: null });
  const approaching = state.units.filter(unit => unit !== hero && unit.side === hero.side && !unit.structure).slice(0, 2);
  approaching.forEach((unit, index) => {
    const lane = y + index * 46;
    Object.assign(unit, { x: x + 60, y: lane, action: null, squadRole: 'GATE_GUARD',
      guardReturnWaypoint: { x: x - 260, y: lane } });
  });

  step(state, .15, { x: 1 });
  assert.ok(hero.y > y);
  assert.ok(approaching[0].y < y);
  step(state, .8, { x: 1 });
  assert.ok(hero.x > x + 200);
  assert.ok(approaching.every(unit => unit.x < x - 45));
});

test('two AI allies pass each other along a bank and beside the southeast outpost tent', () => {
  const { field, camps, buildings } = Frontier.arena;
  const camp = camps.find(({ side }) => side === 'third');
  const bankStart = [field.x - 1700, field.top];
  const bankEnd = [field.x - 1300, field.top];
  const bankLength = Math.hypot(bankEnd[0] - bankStart[0], bankEnd[1] - bankStart[1]);
  const dx = (bankEnd[0] - bankStart[0]) / bankLength;
  const dy = (bankEnd[1] - bankStart[1]) / bankLength;
  const tent = buildings.find(building => building.kind === 'checkpoint-shelter' && building.supplyPost === camp.forwardPost);
  const lanes = [
    { name: 'bank', x: (bankStart[0] + bankEnd[0]) / 2 - dy * 2, y: (bankStart[1] + bankEnd[1]) / 2 + dx * 2, dx, dy },
    { name: 'tent', x: tent.x, y: tent.y + 37, dx: 1, dy: 0 },
  ];
  for (const lane of lanes) {
    for (const dt of [1 / 60, 1 / 20]) {
      const state = freezeFrontier(() => .72);
      const troops = state.units.filter(unit => unit.side === camp.side && unit.profile.weapon === 'spear').slice(0, 2);
      const along = unit => (unit.x - lane.x) * lane.dx + (unit.y - lane.y) * lane.dy;
      const across = unit => (unit.y - lane.y) * lane.dx - (unit.x - lane.x) * lane.dy;
      const point = offset => ({ x: lane.x + lane.dx * offset, y: lane.y + lane.dy * offset });
      Object.assign(troops[0], point(-45), { action: null, squadRole: 'GATE_GUARD', guardReturnWaypoint: point(90) });
      Object.assign(troops[1], point(45), { action: null, squadRole: 'GATE_GUARD', guardReturnWaypoint: point(-90) });

      let passed = false;
      let widest = 0;
      for (let frame = 0; frame < (lane.name === 'bank' ? 1.8 : .9) / dt; frame++) {
        Battle.step(state, dt, { auto: true });
        widest = Math.max(widest, Math.abs(across(troops[0]) - across(troops[1])));
        passed ||= along(troops[0]) > 12 && along(troops[1]) < -12;
        for (const { x, y } of troops) assert.deepEqual(Frontier.boundaryPoint(x, y), { x, y });
        if (passed) break;
      }
      assert.ok(passed && widest > 43, lane.name);
    }
  }
});

test('allied crowding sends a marcher toward the open side when the bank blocks a sidestep', () => {
  const state = freezeFrontier(() => .72);
  const hero = Battle.player(state);
  const blocker = state.units.find(unit => unit !== hero && unit.side === hero.side && !unit.structure);
  const x = state.arena.field.x - 500;
  const y = state.arena.field.bottom - 5;
  Object.assign(hero, { x, y, action: null });
  Object.assign(blocker, { x: x + 60, y });
  assert.ok(Frontier.travel(hero, x, y + 18, false).y < y + 18);

  let innermost = hero.y;
  for (let frame = 0; frame < 200; frame++) {
    Battle.step(state, 1 / 60, { x: 1 });
    innermost = Math.min(innermost, hero.y);
    assert.deepEqual(Frontier.boundaryPoint(hero.x, hero.y), { x: hero.x, y: hero.y });
  }
  assert.ok(hero.x > x + 200);
  assert.ok(innermost < y - 12);
});

test('both Yanhuiguan armies give moving cavalry priority over their own infantry', () => {
  function encounter(side, stage, nearBank, blocked) {
    const state = Battle.create({ mode: 'frontier', cavalryTest: true, random: () => .32 });
    Battle.begin(state);
    const facing = side === 'ally' ? 1 : -1;
    const x = state.arena.field.x - facing * 500;
    const y = nearBank ? state.arena.field.bottom - 3 : state.arena.field.y + 235;
    const rider = state.units.find(unit => unit.side === side && unit.cavalryRun);
    const ally = state.units.find(unit => unit.side === side && !unit.cavalryRun && !unit.structure);
    const foe = state.units.find(unit => unit.side !== side && !unit.cavalryRun && !unit.structure);
    for (const unit of state.units) {
      if (!unit.structure && ![rider, ally, foe].includes(unit)) unit.hp = 0;
    }
    for (const army of Object.values(state.frontier.armies)) army.recruitAt = Infinity;
    Object.assign(rider, { x, y, dx: facing, dy: 0, facing, action: { hit: true, left: 120 } });
    Object.assign(rider.cavalryRun, { stage, heading: facing > 0 ? 0 : Math.PI, speed: stage === 'charge' ? 450 : 245,
      forward: 900, struck: true, target: foe.index, checkAt: Infinity });
    Object.assign(ally, { x: x + facing * (stage === 'charge' ? 65 : 42), y: y - (blocked ? 0 : 100),
      action: { hit: true, left: 120 } });
    Object.assign(foe, { x: x + facing * 520, y, action: { hit: true, left: 120 } });
    const initial = { x: ally.x, y: ally.y };
    Battle.step(state, 1 / 20);
    assert.ok((rider.x - x) * facing > 10 * Frontier.terrainSpeedScale(rider));
    assert.equal(rider.y, y);
    assert.equal(ally.hp, ally.maxHp);
    assert.equal(ally.reaction, null);
    assert.equal(ally.x, initial.x);
    if (blocked) {
      assert.ok(Math.abs(ally.y - initial.y) >= 43);
      if (nearBank) assert.ok(ally.y < initial.y);
      assert.deepEqual(Frontier.boundaryPoint(ally.x, ally.y), { x: ally.x, y: ally.y });
    } else {
      assert.equal(ally.y, initial.y);
    }
    return { x: rider.x, y: rider.y, facing: rider.facing, speed: rider.cavalryRun.speed, heading: rider.cavalryRun.heading };
  }

  for (const side of ['ally', 'enemy']) {
    for (const stage of ['approach', 'charge']) {
      for (const nearBank of [false, true]) {
        assert.deepEqual(encounter(side, stage, nearBank, true), encounter(side, stage, nearBank, false));
      }
    }
  }
});

test('the Yanhuiguan cavalry test uses two AI armies and riders make repeated passes on dry ground', () => {
  const state = Battle.create({ mode: 'frontier', cavalryTest: true, random: () => .32 });
  assert.equal(state.arena.field, Frontier.arena.field);
  assert.deepEqual(state.arena.camps.map(camp => camp.side), ['ally', 'enemy']);
  assert.deepEqual(Object.keys(state.frontier.armies), ['ally', 'enemy']);
  assert.equal(state.frontier.gates.length, 2);
  assert.equal(Object.keys(state.frontier.walls).length, 10);
  assert.equal(state.units.filter(unit => unit.cavalryRun).length, 4);
  assert.equal(Battle.player(state), undefined);
  assert.equal(state.frontier.points.filter(point => !point.inactive).length, 5);
  for (const side of ['ally', 'enemy']) assert.equal(Frontier.soldierCount(state, side), Frontier.ARMY_SIZE);

  Battle.begin(state);
  const riders = state.units.filter(unit => unit.cavalryRun);
  const previous = new Map();
  const passes = new Set();
  const sides = new Set();
  const contacts = new Set();
  let activeFrames = 0;
  let runningFrames = 0;
  for (let i = 0; i < 22 * 60; i++) {
    Battle.step(state, 1 / 60);
    for (const unit of riders) {
      const run = unit.cavalryRun;
      assert.deepEqual(Frontier.boundaryPoint(unit.x, unit.y), { x: unit.x, y: unit.y });
      if (unit.hp > 0) {
        activeFrames++;
        if (run.speed >= 245) runningFrames++;
      }
      if (run.stage === 'charge' && previous.get(unit.index)?.stage === 'charge') {
        assert.equal(run.heading, previous.get(unit.index).heading);
      }
      if (run.stage === 'charge' && previous.get(unit.index)?.stage === 'approach') {
        assert.equal(run.heading, previous.get(unit.index).heading);
        assert.ok(run.speed - previous.get(unit.index).speed <= 18);
        assert.ok(unit.moving);
      }
      if (run.stage === 'return') passes.add(unit.side);
      previous.set(unit.index, { stage: run.stage, heading: run.heading, speed: run.speed });
    }
    for (const effect of state.effects) {
      if (effect.cavalryOutcome !== 'broken' || contacts.has(effect.id)) continue;
      contacts.add(effect.id);
      const source = state.units[effect.source];
      assert.ok(effect.contacts.every(contact => state.units[contact.target].side !== source.side));
      sides.add(source.side);
    }
  }
  assert.deepEqual([...sides].sort(), ['ally', 'enemy']);
  assert.deepEqual([...passes].sort(), ['ally', 'enemy']);
  assert.ok(riders.every(unit => unit.cavalryRun.attempts >= 1));
  assert.ok(['ally', 'enemy'].every(side => riders.some(unit => unit.side === side && unit.cavalryRun.attempts >= 2)));
  assert.ok(runningFrames > activeFrames * .5);
  assert.ok(state.frontier.points.filter(point => point.inactive).every(point => !point.owner && !point.claimant));
});

test('a clean impact flows through the run-out and curved turn into another pass without a stopped frame', () => {
  const state = Battle.create({ mode: 'frontier', cavalryTest: true });
  Battle.begin(state);
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  const target = state.units.find(unit => unit.side === 'enemy' && unit.profile.weapon === 'bow');
  for (const unit of state.units) if (!unit.structure && unit !== rider && unit !== target) unit.hp = 0;
  const start = { x: 4360, y: 2470 };
  Object.assign(rider, start, { dx: 1, dy: 0, facing: 1 });
  Object.assign(target, { x: start.x + 365, y: start.y, stagger: 30 });
  const run = rider.cavalryRun;
  Object.assign(run, { stage: 'approach', heading: 0, speed: 258 });

  let hitX;
  let exitX;
  let secondStart;
  let turnFrames = 0;
  for (let i = 0; i < 5 * 60 && run.breaks < 2; i++) {
    const { x, y } = rider;
    const { heading } = run;
    Battle.step(state, 1 / 60);
    assert.ok(Math.hypot(rider.x - x, rider.y - y) > 2);
    assert.ok(Math.abs(run.heading - heading) < .09);
    if (run.stage === 'return') turnFrames++;
    if (run.breaks === 1 && hitX === undefined) hitX = rider.x;
    if (hitX !== undefined && exitX === undefined) {
      assert.equal(rider.facing, 1);
      assert.ok(run.speed > 500);
      if (run.stage === 'return') exitX = rider.x;
    }
    if (run.stage === 'charge' && run.attempts === 2 && secondStart === undefined) {
      assert.equal(rider.facing, -1);
      secondStart = Math.hypot(rider.x - target.x, rider.y - target.y);
    }
  }
  assert.ok(exitX - hitX > 550);
  assert.ok(secondStart > 260);
  assert.ok(turnFrames >= 20);
  assert.equal(run.breaks, 2);
  assert.equal(run.attempts, 2);
});

test('a missed charge keeps moving and turns clear of the bank before meeting it', () => {
  const state = Battle.create({ mode: 'frontier', cavalryTest: true });
  Battle.begin(state);
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  const target = state.units.find(unit => unit.side === 'enemy' && unit.profile.weapon === 'bow');
  for (const unit of state.units) if (!unit.structure && unit !== rider && unit !== target) unit.hp = 0;
  Object.assign(rider, { x: 5050, y: state.arena.field.bottom - 225, dx: 0, dy: 1 });
  Object.assign(target, { x: 4600, y: state.arena.field.bottom - 205, stagger: 30 });
  const run = rider.cavalryRun;
  Object.assign(run, { stage: 'charge', heading: Math.PI / 2, speed: 542, forward: 600 });

  let turned = false;
  let southmost = rider.y;
  for (let i = 0; i < 126; i++) {
    const { x, y } = rider;
    Battle.step(state, 1 / 60);
    assert.ok(Math.hypot(rider.x - x, rider.y - y) > 2 * Frontier.terrainSpeedScale(rider));
    assert.deepEqual(Frontier.boundaryPoint(rider.x, rider.y), { x: rider.x, y: rider.y });
    assert.ok(!run.reinStop);
    turned ||= run.stage === 'return' && rider.dy < 0;
    southmost = Math.max(southmost, rider.y);
  }
  assert.ok(turned && rider.x < 5200 && southmost < state.arena.field.bottom - 35);
  assert.equal(target.hp, target.maxHp);
});

test('cavalry test wave dispatch ignores the unused camps and their posts', () => {
  const state = Battle.create({ mode: 'frontier', cavalryTest: true, random: () => .32 });
  Battle.begin(state);
  state.time = 21;
  state.frontier.passBattleStarted = true;
  Frontier.tick(state, 0);
  const { points, armies } = state.frontier;
  for (const army of Object.values(armies)) {
    assert.ok(army.scoredTargets.some(target => target.utility > 0));
    for (const target of army.scoredTargets) {
      const camp = Frontier.arena.camps[target.node - points.length];
      if (points[target.node]?.inactive || (camp && !armies[camp.side])) assert.equal(target.utility, 0);
    }
  }
});

test('a cavalry rider slows into a walking turn, changes facing once and builds speed without stopping', () => {
  const state = Battle.create({ mode: 'frontier', cavalryTest: true });
  Battle.begin(state);
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  for (const unit of state.units) if (!unit.structure && unit !== rider) unit.hp = 0;
  Object.assign(rider, { x: 5060, y: 2420, dx: 1, dy: 0, facing: 1 });
  const run = rider.cavalryRun;
  Object.assign(run, { stage: 'roam', heading: 0, speed: 258 });
  let lowest = run.speed;
  let turns = 0;
  const afterTurnSpeeds = [];
  for (let i = 0; i < 72; i++) {
    const { x, y, facing } = rider;
    const { heading, speed } = run;
    walkOnOpenGround(state, rider, { x: 4590, y: 2740 });
    assert.ok(Math.hypot(rider.x - x, rider.y - y) > 1);
    assert.ok(Math.abs(run.heading - heading) < .09);
    assert.ok(Math.abs(run.speed - speed) < 8);
    if (facing !== rider.facing) turns++;
    if (rider.facing < 0) afterTurnSpeeds.push(run.speed);
    lowest = Math.min(lowest, run.speed);
  }
  assert.equal(turns, 1);
  assert.ok(lowest > 85 && lowest < 106);
  assert.ok(afterTurnSpeeds.some(speed => speed > 155 && speed < 201));
  assert.ok(run.speed > 270 && rider.x < 5000);
});

test('frontier cavalry walks left and right and can accelerate into straight and diagonal charges', () => {
  for (const facing of [1, -1]) {
    for (const depth of [0, -.6]) {
      const state = Battle.create({ mode: 'frontier', cavalryTest: true });
      Battle.begin(state);
      const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
      const target = state.units.find(unit => unit.side === 'enemy' && unit.profile.weapon === 'bow');
      for (const unit of state.units) if (!unit.structure && unit !== rider && unit !== target) unit.hp = 0;
      const run = rider.cavalryRun;
      const x = facing > 0 ? 4700 : 5440;
      const y = 2530;
      const dx = facing * Math.sqrt(1 - depth ** 2);
      const heading = Math.atan2(depth, dx);
      Object.assign(rider, { x, y, dx: facing, dy: 0, facing });
      Object.assign(target, { x: 5100, y: 2200, stagger: 5 });
      Object.assign(run, { stage: 'roam', checkAt: 3, heading: Math.atan2(0, facing), speed: 0 });
      for (let i = 0; i < 33; i++) walkOnOpenGround(state, rider, { x: x + facing * 525, y });
      assert.ok(rider.x * facing > x * facing + 30);
      assert.ok(Math.abs(rider.y - y) < 1e-8 && run.speed > 100 && run.speed < 104);

      Object.assign(rider, { x, y, dx, dy: depth, facing });
      Object.assign(target, { x: x + dx * 365, y: y + depth * 365 });
      Object.assign(run, { stage: 'approach', heading, checkAt: 0 });
      step(state, .65);
      assert.equal(run.stage, 'charge');
      assert.ok(run.speed > 450);
      assert.ok(Math.abs(rider.y - (y + depth * (rider.x - x) / dx)) < 1e-8);
      step(state, .45);
      assert.ok(target.hp < target.maxHp && run.breaks === 1);
    }
  }
});

test('a charging rider can rein in before a spear line and stay facing forward until landing', () => {
  const state = Battle.create({ mode: 'frontier', cavalryTest: true });
  Battle.begin(state);
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  const spear = state.units.find(unit => unit.side === 'enemy' && !unit.cavalryRun && unit.profile.weapon === 'spear');
  for (const unit of state.units) if (!unit.structure && unit !== rider && unit !== spear) unit.hp = 0;
  const start = { x: 4700, y: 2420 };
  Object.assign(rider, start, { dx: 1, dy: 0, facing: 1 });
  Object.assign(spear, { x: 5120, y: 2420, skillCooldown: 20 });
  const run = rider.cavalryRun;
  Object.assign(run, { stage: 'charge', heading: 0, speed: 185, forward: 700 });
  while (!run.reinStop && state.time < 1.1) Battle.step(state, 1 / 60);
  assert.ok(run.reinStop && run.speed > 300);
  assert.equal(run.stage, 'return');
  assert.ok(spear.brace >= .75);
  const stopX = rider.x;
  const startedAt = state.time;
  while (run.speed > 0 && state.time < startedAt + .20) Battle.step(state, 1 / 60);
  assert.equal(run.speed, 0);
  assert.ok(rider.x > stopX && rider.x - stopX < 50 && spear.x - rider.x > 85);
  const footfall = rider.x;
  while (run.reinStop && state.time < startedAt + .7) {
    Battle.step(state, 1 / 60);
    assert.equal(rider.x, footfall);
    assert.equal(rider.facing, 1);
    assert.equal(run.speed, 0);
  }
  assert.equal(run.reinStop, null);
  assert.equal(rider.hp, rider.maxHp);
  assert.equal(spear.hp, spear.maxHp);
  Battle.step(state, 1 / 60);
  assert.ok(run.speed > 0);
});

test('horse animation uses distinct walk, trot, gallop and rear poses', () => {
  class Path {
    rect() {}
    addPath() {}
  }
  const context = createContext({ Image: class {}, Path2D: Path });
  runInContext(readFileSync(join(__dirname, 'skirmish-horse.js'), 'utf8'), context);
  const { locomotionAt, reinPose } = context.SkirmishHorse;
  const walk = locomotionAt(94);
  const trot = locomotionAt(180);
  const gallop = locomotionAt(258);
  assert.equal(locomotionAt(0).motion, 0);
  assert.deepEqual([walk.walk, trot.trot, gallop.gallop], [1, 1, 1]);
  assert.ok(walk.strideLength < trot.strideLength && trot.strideLength < gallop.strideLength);
  assert.ok(walk.effort < trot.effort && trot.effort < gallop.effort);
  for (const speed of [120, 225]) {
    const weights = locomotionAt(speed);
    assert.ok([weights.walk, weights.trot, weights.gallop].filter(weight => weight > 0 && weight < 1).length === 2);
  }
  assert.deepEqual([reinPose(0).foreLift, reinPose(1).foreLift], [0, 0]);
  const rear = reinPose(.5);
  assert.ok(rear.foreLift > 35 && rear.rise > 0 && rear.pitch < -.4 && rear.shift < 0);
});

function loadCavalryAnimation() {
  class Path {
    rect() {}
    addPath() {}
  }
  const context = createContext({ Image: class {}, Path2D: Path, CommanderSkirmish: Battle,
    SkirmishRig: { createRig: () => ({}) }, SkirmishSpearman: {} });
  for (const file of ['skirmish-horse.js', 'skirmish-cavalry.js']) {
    runInContext(readFileSync(join(__dirname, file), 'utf8'), context);
  }
  return context.SkirmishCavalry;
}

test('cavalry samples a complete pose at 24 frames per game second across display refresh rates', () => {
  const { advance } = loadCavalryAnimation();
  const options = { xScale: 1, yScale: 1, finishTime: 0 };
  const sequences = [60, 120, 144].map(hz => {
    const rider = { hp: 100, facing: 1 };
    const poses = new Set();
    for (let i = 0; i < hz; i++) {
      advance(rider, 197 / hz, 0, 1 / hz, options);
      if (rider.cavalryAnimation.pose) poses.add(rider.cavalryAnimation.pose);
    }
    assert.equal(poses.size, 24);
    assert.deepEqual([...poses].map(pose => pose.tick), Array.from({ length: 24 }, (_, i) => i + 1));
    return [...poses];
  });
  for (const sequence of sequences.slice(1)) {
    for (let i = 0; i < sequence.length; i++) {
      assert.ok(Math.abs(sequence[i].cycle - sequences[0][i].cycle) < .002);
    }
  }
});

test('cavalry actions share the running stride and sample the jump and rearing poses', () => {
  const { advance } = loadCavalryAnimation();
  const options = { xScale: 1, yScale: 1, finishTime: 0 };
  const rider = { hp: 100, facing: 1 };
  const dt = 1 / 24;
  for (let i = 0; i < 6; i++) advance(rider, 9, 0, dt, options);
  const state = rider.cavalryAnimation;
  let previous = state.pose;
  rider.action = { kind: 'attack', hit: true, left: .32, recovery: .32 };
  advance(rider, 9, 0, dt, options);
  assert.ok(state.pose.thrust > .9 && state.pose.cycle > previous.cycle);
  previous = state.pose;
  rider.action = { charge: true, windup: .18, left: .2, rush: .38 };
  rider.facing = -1;
  advance(rider, -9, 0, dt, options);
  assert.ok(state.pose.charge > .5 && state.pose.cycle > previous.cycle);
  assert.equal(state.pose.facing, -1);
  rider.action = null;
  rider.jump = { mounted: true, left: .37, duration: .74, moveX: -1 };
  advance(rider, -9, 0, dt, options);
  assert.ok(state.pose.jumpPose.height > 55);
  assert.equal(state.pose.gait, 0);
  assert.ok(state.pose.cycle > 0);
  rider.jump = null;
  rider.cavalryRun = { reinStop: { progress: .5 } };
  advance(rider, 0, 0, dt, options);
  assert.ok(state.pose.rear.pitch < -.4 && state.pose.rear.rise > 0);
  assert.equal(state.pose.gait, 0);
});

test('when it is too late to rein in, a braced spear stops the horse and a shield line brakes it', () => {
  for (const [weapon, result] of [['spear', 'braced'], ['shield', 'shielded']]) {
    const state = Battle.create({ mode: 'frontier', cavalryTest: true });
    Battle.begin(state);
    const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
    const [front, support] = state.units.filter(unit => unit.side === 'enemy' && !unit.cavalryRun && unit.profile.weapon === weapon);
    for (const unit of state.units) {
      if (!unit.structure && unit !== rider && unit !== front && (weapon !== 'shield' || unit !== support)) unit.hp = 0;
    }
    Object.assign(rider, { x: 5035, y: 2420, dx: 1, dy: 0, facing: 1 });
    Object.assign(front, { x: 5120, y: 2420, skillCooldown: 20 });
    Object.assign(support, { x: 5120, y: 2490, skillCooldown: 20 });
    if (weapon === 'spear') Object.assign(front, { brace: 1, braceUntil: 1 });
    Object.assign(rider.cavalryRun, { stage: 'charge', heading: 0, speed: 542, forward: 320 });
    for (let i = 0; i < 90 && !impacts(state).some(effect => effect.cavalryOutcome); i++) Battle.step(state, 1 / 60);
    assert.equal(impacts(state).find(effect => effect.cavalryOutcome)?.cavalryOutcome, result);
    assert.equal(rider.cavalryRun.stage, 'return');
    assert.equal(rider.cavalryRun.reinStop, undefined);
    assert.equal(rider.cavalryRun.speed > 0, weapon === 'shield');
    assert.equal(rider.hp < rider.maxHp, weapon === 'spear');
    if (weapon === 'spear') assert.equal(front.brace, 1);
  }
});

test('frontier cavalry losses are replaced from each main camp within the normal recruitment wave', () => {
  for (const cavalryTest of [false, true]) {
    const state = Battle.create({ mode: 'frontier', cavalryTest, random: () => .72 });
    Battle.begin(state);
    state.time = 12;
    for (const { side } of state.arena.camps) {
      const riders = () => state.units.filter(unit => unit.side === side && unit.hp > 0 && unit.cavalryRun);
      assert.deepEqual(riders().map(unit => unit.cavalryRun.wing), [-1, 1]);
      const [fallen] = riders();
      assert.equal(Battle.select(state, fallen.index), false);
      fallen.hp = 0;
      const army = state.frontier.armies[side];
      const grain = army.grain;
      assert.ok(Battle.reinforce(state, side, true));
      assert.equal(army.grain, grain - Frontier.RECRUIT_COST);
      assert.equal(riders().length, 2);
      const replacement = riders().find(unit => unit.cavalryRun.wing === fallen.cavalryRun.wing);
      assert.ok(replacement.index > fallen.index);
      assert.ok(Math.hypot(replacement.x - fallen.camp.x, replacement.y - fallen.camp.y) < 250);
      assert.equal(Frontier.soldierCount(state, side), Frontier.ARMY_SIZE + 2);
    }
  }
});

test('frontier cavalry uses its lance on its assigned stockade when the approach is clear', () => {
  const state = freezeFrontier(() => .72);
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  const camp = state.arena.camps.find(({ side }) => side === 'fourth');
  const gate = state.units[state.frontier.armies[camp.side].gate];
  state.frontier.passBattleStarted = true;
  for (const unit of state.units) if (!unit.structure && unit.side !== rider.side) unit.hp = 0;
  Object.assign(rider, { x: gate.x + 120, y: gate.y, dx: -1, dy: 0, facing: -1, action: null, stagger: 0,
    marchToPass: false, squadRole: 'FIELD_SQUAD', targetNode: state.frontier.points.length + state.arena.camps.indexOf(camp) });
  step(state, .35, { auto: true });
  assert.equal(gate.hp, gate.maxHp - 36);
  assert.ok(impacts(state).some(effect => effect.source === rider.index &&
    effect.contacts.some(contact => contact.target === gate.index && contact.amount === 36)));
});

test('all four armies start with four archers and can recruit more', () => {
  const state = freezeFrontier();
  for (const { side } of state.arena.camps) {
    const archers = () => state.units.filter(unit => unit.side === side && unit.hp > 0 && unit.profile.role === 'archer');
    const opening = archers();
    assert.equal(opening.length, 4);
    assert.ok(opening.every(unit => unit.maxHp === 210));
    opening[0].hp = 0;
    assert.ok(Battle.reinforce(state, side));
    assert.ok(archers().some(unit => !opening.includes(unit)));
    assert.equal(Frontier.soldierCount(state, side), 20);
  }
});

test('frontier arrows spare allies and apply the same infantry matchup damage as a duel', () => {
  for (const [kind, weapon, damage, guard = 0] of [['attack', 'spear', 77], ['skill', 'spear', 168],
    ['attack', 'shield', 51], ['skill', 'shield', 112], ['attack', 'shield', 26, 1.45], ['skill', 'shield', 56, 1.45]]) {
    const state = freezeFrontier();
    const keep = state.frontier.points[0];
    const archer = state.units.find(unit => unit.side === 'ally' && unit.profile.weapon === 'bow');
    const ally = state.units.find(unit => unit.side === 'ally' && unit.profile.weapon === 'shield');
    const target = state.units.find(unit => unit.side === 'third' && unit.profile.weapon === weapon);
    const farther = state.units.find(unit => unit.side === 'enemy' && unit.profile.weapon === 'spear');
    Object.assign(archer, { x: keep.x - 230, y: keep.y, action: null, skillCooldown: 0 });
    Object.assign(ally, { x: archer.x + 100, y: archer.y });
    Object.assign(target, { x: archer.x + 225, y: archer.y, guard });
    Object.assign(farther, { x: archer.x + 360, y: archer.y });
    assert.ok(Battle.select(state, archer.index));
    assert.ok(Battle.act(state, kind, { x: 1 }));
    step(state, kind === 'attack' ? .70 : .88);
    assert.equal(ally.hp, ally.maxHp);
    assert.equal(target.hp, target.maxHp - damage);
    assert.equal(farther.hp, farther.maxHp);
    assert.deepEqual(impacts(state).at(-1).contacts.map(contact => contact.target), [target.index]);
  }
});

test('frontier boulders and enemy stockades stop arrows before they reach sheltered troops', () => {
  const state = freezeFrontier();
  const archer = state.units.find(unit => unit.side === 'ally' && unit.profile.weapon === 'bow');
  const target = state.units.find(unit => unit.side === 'enemy' && unit.profile.weapon === 'spear');
  const rock = state.arena.obstacles.find(obstacle => obstacle.type === 'boulder');
  const gate = state.units[state.frontier.armies.enemy.gate];
  assert.ok(Battle.select(state, archer.index));
  for (const cover of [{ x: rock.x, y: rock.footprint.y }, gate]) {
    Object.assign(archer, { x: cover.x - 140, y: cover.y, action: null, skillCooldown: 0 });
    Object.assign(target, { x: cover.x + 140, y: cover.y });
    assert.ok(Battle.act(state, 'skill', { x: 1 }));
    step(state, .70);
    const [arrow] = state.arrows;
    assert.ok(arrow && arrow.x + arrow.remaining < cover.x);
    step(state, .55);
    assert.equal(state.arrows.length, 0);
    assert.equal(target.hp, target.maxHp);
  }
});

test('every frontier army renders spear, shield, and archer rigs in its own colors', () => {
  class TestImage {
    naturalWidth = 768;
    naturalHeight = 512;

    addEventListener(event, callback) {
      if (event === 'load') this.load = callback;
    }

    set src(url) {
      if (url.endsWith('/archer-atlas.png')) {
        this.naturalWidth = 1536;
        this.naturalHeight = 1024;
      }
      this.load?.();
    }
  }
  const document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const layer = {
        getContext: () => ({
          set filter(value) { layer.tone = value; },
          drawImage() {},
        }),
      };
      return layer;
    },
  };
  const scene = createContext({ Image: TestImage, document });
  for (const file of ['skirmish-rig.js', 'skirmish-spearman.js', 'skirmish-shieldman.js', 'skirmish-archer.js']) {
    runInContext(readFileSync(join(__dirname, file), 'utf8'), scene, { filename: file });
  }
  const drawnTones = new Set();
  const gradient = { addColorStop() {} };
  const ctx = {
    ...Object.fromEntries(['save', 'restore', 'translate', 'rotate', 'scale', 'beginPath',
      'moveTo', 'lineTo', 'closePath', 'stroke', 'clip', 'quadraticCurveTo', 'bezierCurveTo'].map(method => [method, () => {}])),
    set filter(value) { assert.fail(`Infantry applied a live filter: ${value}`); },
    createLinearGradient() { return gradient; },
    drawImage(source) { drawnTones.add(source.tone); },
    fill() { if (this.fillStyle !== gradient) assert.match(this.fillStyle, /^#[\da-f]{6}$/i); },
  };
  const stance = { hipX: 0, hipY: -41, tilt: 0, rearAnkle: { x: -12, y: -8 }, frontAnkle: { x: 12, y: -8 }, wind: 0 };
  const grip = { x: 16, y: -48, angle: -.20, tip: 82, spacing: 43, open: 0 };
  const { SkirmishSpearman: spear, SkirmishShieldman: shield, SkirmishArcher: bow } = scene;
  const bowStance = { elapsed: 0, gait: 0, recoil: { step: 0, drop: 0, lean: 0 } };
  bow.load();
  assert.ok(spear.ready && shield.ready);
  for (const { side } of Frontier.arena.camps) {
    spear.drawWeapon(ctx, grip, side);
    assert.ok(Number.isFinite(spear.draw(ctx, side, stance, grip)), side);
    assert.ok(Number.isFinite(spear.draw(ctx, side, { ...stance, flash: true }, grip)), side);
    assert.ok(Number.isFinite(shield.draw(ctx, side, stance, grip, grip)), side);
    assert.ok(Number.isFinite(shield.draw(ctx, side, { ...stance, flash: true }, grip, grip)), side);
    assert.ok(Number.isFinite(shield.draw(ctx, side, { ...stance, guarded: true }, grip, grip)), side);
    assert.ok(Number.isFinite(shield.draw(ctx, side, { ...stance, guarded: true, blocked: true, flash: true }, grip, grip)), side);
    assert.ok(Number.isFinite(bow.draw(ctx, side, bowStance)), side);
    assert.ok(Number.isFinite(bow.draw(ctx, side, { ...bowStance, flash: true,
      action: { kind: 'skill', hit: false, left: .04, windup: .69 } })), side);
  }
  for (const brightness of [.73, 1.16, 1.42, 1.48, 1.85]) {
    assert.ok(drawnTones.has(`brightness(${brightness})`));
  }
});

test('each relief squad marches through both home road posts before reaching the pass', () => {
  const arrivals = Frontier.arena.camps.map(({ side, supplyPost, forwardPost }) => {
    const state = freezeFrontier();
    const soldier = state.units.find(unit => unit.side === side && unit.post === 0);
    const route = [supplyPost, forwardPost, 0];
    const visited = [];
    const { a: west, b: east } = state.arena.roads.find(road => road.main);
    const fork = soldier.camp.facing === 1 ? west : east;
    const lane = Math.sign(soldier.camp.y - state.frontier.points[0].y);
    let crossedFork = false;
    // Measure march time without stopping to salute either home capture.
    for (const index of [supplyPost, forwardPost]) state.frontier.points[index].owner = side;
    soldier.action = null;
    for (let frame = 0; frame < 26 * 60; frame++) {
      Battle.step(state, 1 / 60);
      if (!crossedFork && (soldier.x - fork.x) * soldier.camp.facing >= 0) {
        assert.ok((soldier.y - fork.y) * lane >= 130, `${side} left its march lane at the fork`);
        crossedFork = true;
      }
      for (const index of route) {
        if (!visited.includes(index) && Frontier.inPost(state.frontier.points[index], soldier)) visited.push(index);
      }
      if (visited.includes(0)) {
        assert.ok(crossedFork, side);
        assert.deepEqual(visited, route, side);
        return state.time;
      }
    }
    assert.fail(`${side} did not reach the pass`);
  });
  assert.ok(Math.max(...arrivals) - Math.min(...arrivals) < .8, arrivals.join(', '));
});

test('relief and assault troops march past both occupied home posts before the opening battle starts', () => {
  const state = Battle.create({ mode: 'frontier' });
  const opening = state.units.slice();
  Battle.begin(state);
  step(state, 16);
  assert.equal(state.frontier.passBattleStarted, false);
  const { camps, roads } = state.arena;
  for (const [index, camp] of camps.entries()) {
    const bend = roads[1 + index * 2].b;
    const relief = opening.filter(unit => unit.side === camp.side && unit.post === 0);
    const assault = opening.filter(unit => unit.side === camp.side && unit.attackingCamp);
    assert.equal(relief.length, 6);
    assert.equal(assault.length, 8);
    assert.ok([...relief, ...assault].every(unit => (unit.x - bend.x) * camp.facing > 80), camp.side);
    for (const postIndex of [camp.supplyPost, camp.forwardPost]) {
      const post = state.frontier.points[postIndex];
      const guards = state.units.filter(unit => unit.side === camp.side && unit.guardPost === postIndex);
      assert.equal(guards.length, 1, post.name);
      assert.ok(guards.every(unit => Math.abs(unit.y - post.y) > 60), post.name);
    }
  }
});

test('frontier spectators have no selected fighter and all four armies are controlled by AI', () => {
  const options = { mode: 'frontier', spectator: true, random: () => .72 };
  const state = Battle.create(options);
  const reference = Battle.create(options);
  const soldiers = state.units.filter(Ecology.regular);
  assert.equal(Battle.player(state), undefined);
  for (const { side } of state.arena.camps) {
    assert.equal(Frontier.soldierCount(state, side), Frontier.ARMY_SIZE);
    const { commander, strategist } = state.frontier.armies[side];
    assert.equal(state.units[commander].profile.role, 'commander');
    assert.equal(state.units[strategist].profile.role, 'strategist');
    assert.equal(soldiers.filter(unit => unit.side === side && unit.cavalryRun).length, 2);
  }
  assert.ok(soldiers.every(unit => ['spear', 'shield', 'bow'].includes(unit.profile.weapon) &&
    unit.profile.role !== 'commander' && !unit.medicine));
  const [first] = soldiers;
  const start = { x: first.x, y: first.y };

  Battle.begin(state);
  Battle.begin(reference);
  assert.equal(Battle.select(state, first.index), false);
  assert.equal(Battle.act(state, 'attack', { x: -1 }), false);
  assert.equal(Battle.toggleMount(state), false);
  assert.equal(Battle.bandage(state), false);
  assert.equal(Battle.reinforce(state), false);

  for (const match of [state, reference]) {
    for (const army of Object.values(match.frontier.armies)) army.recruitAt = 0;
  }
  step(state, 1, { x: -1, y: 1, attack: true, flourish: true });
  step(reference, 1);
  assert.notDeepEqual({ x: first.x, y: first.y }, start);
  assert.deepEqual(state.units, reference.units);
  assert.equal(Battle.player(state), undefined);
  assert.ok(Object.values(state.frontier.armies).every(army => army.waves > 0));
});

test('a frontier spectator stays without a fighter when a match ends', () => {
  const state = Battle.create({ mode: 'frontier', spectator: true, random: () => .72 });
  Battle.begin(state);
  for (const side of ['ally', 'enemy', 'third']) state.units[state.frontier.armies[side].gate].hp = 0;
  Battle.step(state, 1 / 60);
  assert.equal(state.winner, 'fourth');
  assert.equal(Battle.player(state), undefined);
  assert.equal(Battle.count(state, 'ally'), 0);
});

test('the four armies reach the main road and fight across the pass', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .72,
    aiCommanders: { enemy: 'vanguard', third: 'tactician', fourth: 'tactician' } });
  Battle.begin(state);
  const { camps, roads } = state.arena;
  const [keep] = state.frontier.points;
  const { a: west, b: east } = roads.find(road => road.main);
  const entered = new Set();
  const engaged = new Set();
  let sidesAtFirstSiege;
  let crossFlank = false;
  let lastImpact = 0;
  for (let frame = 0; frame < 90 * 60; frame++) {
    Battle.step(state, 1 / 60);
    if (!sidesAtFirstSiege && Object.values(state.frontier.armies).some(army => army.attackCamp)) {
      sidesAtFirstSiege = new Set(state.frontier.passArrivals);
    }
    for (const unit of state.units) {
      if (unit.post !== 0 || entered.has(unit.side)) continue;
      const fork = unit.camp.facing === 1 ? west : east;
      if ((unit.x - fork.x) * unit.camp.facing < 0) continue;
      entered.add(unit.side);
    }
    for (const effect of impacts(state)) {
      if (effect.id <= lastImpact) continue;
      lastImpact = effect.id;
      const source = state.units[effect.source];
      for (const contact of effect.contacts) {
        const target = state.units[contact.target];
        if (!contact.amount || !Ecology.combatant(source) || !Ecology.combatant(target)) continue;
        const nearKeep = Math.abs(effect.x - keep.x) < 500;
        engaged.add(source.side);
        if (nearKeep && source.camp.facing !== target.camp.facing) crossFlank = true;
      }
    }
    if (entered.size === camps.length && engaged.size === camps.length && crossFlank && sidesAtFirstSiege) break;
  }
  assert.deepEqual([...entered].sort(), camps.map(camp => camp.side).sort());
  assert.deepEqual(engaged, entered);
  assert.deepEqual(sidesAtFirstSiege, entered);
  assert.ok(crossFlank, 'armies from opposite ends of the road must also fight at the pass');
});

test('each army opens with six central, eight fork reserve, and four garrison troops', () => {
  const state = freezeFrontier();
  for (const camp of state.arena.camps) {
    const troops = state.units.filter(unit => unit.side === camp.side && Ecology.regular(unit));
    assert.equal(troops.length, 18);
    assert.equal(troops.filter(unit => unit.post === 0).length, 6);
    assert.equal(troops.filter(unit => unit.attackingCamp).length, 8);
    assert.equal(troops.filter(unit => unit.squadRole === 'GATE_GUARD').length, 2);
    for (const index of [camp.supplyPost, camp.forwardPost]) {
      const point = state.frontier.points[index];
      const guards = troops.filter(unit => !unit.attackingCamp && unit.post === index);
      assert.equal(guards.length, 1);
      const [guard] = guards;
      Object.assign(guard, { x: point.x, y: point.y });
      assert.ok(Frontier.inPost(point, Frontier.objective(state, guard)));
      assert.equal(guard.guardPost, index);
    }
  }
  state.frontier.passBattleStarted = true;
  state.time = 1;
  Frontier.tick(state, 0);
  for (const camp of state.arena.camps) {
    const army = state.frontier.armies[camp.side];
    assert.ok(['overlord', 'warlord', 'strategist'].includes(army.persona.key));
    assert.notEqual(army.attackCamp, null);
    assert.notEqual(army.attackCamp.side, camp.side);
  }
});

test('anti-overkill and anti-trickle gates govern wave assignment and persona aggression', () => {
  const overlordState = Battle.create({ mode: 'frontier', personas: { ally: 'overlord', enemy: 'warlord', third: 'warlord', fourth: 'strategist' } });
  Battle.begin(overlordState);
  for (const unit of overlordState.units) unit.action = { hit: true, left: 120 };
  for (const army of Object.values(overlordState.frontier.armies)) army.recruitAt = Infinity;
  const [home, enemyCamp, , fourthCamp] = overlordState.arena.camps;
  const { points, armies } = overlordState.frontier;
  overlordState.frontier.passBattleStarted = true;
  points[home.supplyPost].owner = home.side;
  points[home.forwardPost].owner = home.side;
  points[0].owner = enemyCamp.side;
  points[fourthCamp.supplyPost].owner = fourthCamp.side;
  points[fourthCamp.forwardPost].owner = fourthCamp.side;
  // Place overwhelming enemy forces on all reachable offensive targets so 3 rallying allies (~3.0 power)
  // are rejected by Anti-Trickle across every offensive option until reinforced to 6.
  const keep = points[0];
  for (const unit of overlordState.units.filter(u => u.side === 'enemy' && !u.structure).slice(0, 8)) {
    Object.assign(unit, { x: keep.x, y: keep.y });
  }
  const fourthUnits = overlordState.units.filter(u => u.side === 'fourth' && !u.structure);
  for (const unit of fourthUnits.slice(0, 6)) Object.assign(unit, { x: points[fourthCamp.forwardPost].x, y: points[fourthCamp.forwardPost].y });
  for (const unit of fourthUnits.slice(6, 12)) Object.assign(unit, { x: points[fourthCamp.supplyPost].x, y: points[fourthCamp.supplyPost].y });
  for (const unit of fourthUnits.slice(12)) Object.assign(unit, { x: fourthCamp.x, y: fourthCamp.y });
  for (const unit of overlordState.units.filter(u => u.side === home.side && !u.structure && (u.post === 0 || u.squadRole === 'RESERVE_FORK'))) {
    unit.hp = 0;
  }
  assert.ok(Battle.reinforce(overlordState, home.side));
  const smallWave = overlordState.units.slice(-3);
  overlordState.time = 20;
  armies[home.side].decisionAt = overlordState.time;
  Frontier.tick(overlordState, 0);
  assert.ok(smallWave.every(unit => unit.squadRole === 'RALLYING'), 'undersized wave must be held by Anti-Trickle');

  // Once reinforced to 6 soldiers, Battle.reinforce hits the wave release threshold immediately,
  // clears Anti-Trickle (~6.0 >= 0.70 * 8), and commits the cohesive wave.
  overlordState.time += 15;
  armies[home.side].grain = Frontier.RECRUIT_COST;
  assert.ok(Battle.reinforce(overlordState, home.side));
  const secondBatch = overlordState.units.slice(-3);
  assert.ok([...smallWave, ...secondBatch].every(unit => unit.squadRole === 'FIELD_SQUAD'),
    '6-soldier wave clears Anti-Trickle and deploys immediately upon hitting minSize');

  // Verify Anti-Overkill: saturate node 0 with friendly power (> 1.25 * needed), then release another wave;
  // it must overflow to another node rather than over-committing onto 0.
  for (const unit of overlordState.units.filter(u => u.side === 'enemy' && !u.structure)) unit.hp = 0;
  points[0].owner = home.side;
  for (const unit of [...smallWave, ...secondBatch]) Object.assign(unit, { targetNode: 0, post: 0, assignedAt: overlordState.time });
  for (const unit of fourthUnits.slice(0, 6)) unit.hp = 0;
  points[fourthCamp.forwardPost].owner = null;
  overlordState.time += 15;
  armies[home.side].grain = Frontier.RECRUIT_COST;
  assert.ok(Battle.reinforce(overlordState, home.side));
  const overflow = overlordState.units.slice(-3);
  for (const unit of overflow) unit.rallyJoinedAt = 0;
  overlordState.time += 10;
  armies[home.side].decisionAt = overlordState.time;
  Frontier.tick(overlordState, 0);
  assert.ok(overflow.every(unit => unit.squadRole === 'FIELD_SQUAD' && unit.targetNode !== 0),
    'Anti-Overkill prevents dumping surplus waves onto an already-saturated node');
});

test('the last surviving enemy gate is evaluated as one attack objective', () => {
  const state = freezeFrontier();
  const [home, last, ...eliminated] = state.arena.camps;
  const { armies, points } = state.frontier;
  for (const rival of eliminated) state.units[armies[rival.side].gate].hp = 0;
  points[home.supplyPost].owner = home.side;
  points[home.forwardPost].owner = home.side;
  state.frontier.passBattleStarted = true;
  state.time = 1;
  armies.ally.decisionAt = 1;
  Frontier.tick(state, 0);
  assert.equal(armies.ally.attackCamp, last);
  assert.equal(armies.ally.secondaryAttackCamp, last);
  const orders = Frontier.reinforcementPlan(state, home, 3);
  assert.equal(orders.length, 3);
  assert.ok(orders.every(order => order.squadRole === 'RALLYING'));
});

test('wave dispatch fills the army cap while respecting center guard and near-cap release', () => {
  const state = freezeFrontier();
  const [camp] = state.arena.camps;
  const army = state.frontier.armies[camp.side];
  const keep = state.frontier.points[0];
  keep.owner = camp.side;
  state.frontier.points[camp.supplyPost].owner = camp.side;
  state.frontier.points[camp.forwardPost].owner = camp.side;
  state.frontier.passBattleStarted = true;
  Frontier.tick(state, 0);
  const casualties = state.units.filter(unit => unit.side === camp.side && unit.attackingCamp).slice(0, 3);
  for (const unit of casualties) unit.hp = 0;
  while (Frontier.soldierCount(state, camp.side) < Frontier.ARMY_CAP) {
    state.time += 15;
    army.grain = Frontier.RECRUIT_COST;
    assert.ok(Battle.reinforce(state, camp.side));
    Frontier.tick(state, 0);
  }
  const troops = state.units.filter(unit => unit.side === camp.side && unit.hp > 0 && Ecology.regular(unit));
  assert.equal(troops.length, Frontier.ARMY_CAP);
  assert.ok(troops.filter(unit => unit.squadRole === 'RALLYING').length < Frontier.DISPATCH_CONFIG.standardRallyMinSize,
    'near-cap pop release prevents troops idling in rally buffer');
  const guardSamples = troops.filter(unit => unit.squadRole !== 'GATE_GUARD').slice(0, 5);
  for (const [idx, unit] of guardSamples.entries()) {
    unit.squadRole = 'RESERVE_FORK';
    unit.targetNode = 0;
    unit.post = 0;
    unit.guardPost = null;
    unit.member = idx;
    Object.assign(unit, { x: keep.x, y: keep.y, march: { destination: 0, assemble: false, stops: [0], next: 1 } });
    const goal = Frontier.objective(state, unit);
    if (idx >= 3) assert.ok(!Frontier.inPost(keep, goal));
  }
  assert.equal(guardSamples.filter(unit => unit.guardPost === 0).length, 3);
});

test('personas configure utility weights and Phase 2 suppresses premature cross-bridge attacks', () => {
  const custom = Battle.create({
    mode: 'frontier',
    spectator: true,
    personas: { ally: 'overlord', enemy: 'warlord', third: 'strategist', fourth: 'overlord' },
  });
  const { armies, points } = custom.frontier;
  assert.equal(armies.ally.persona.label, '霸主型');
  assert.equal(armies.enemy.minEngageRatio, 0.65);
  assert.equal(armies.third.persona.label, '谋士型');
  assert.ok(armies.strategist === undefined && armies.third.weights.w4 > armies.ally.weights.w4);

  Battle.begin(custom);
  custom.frontier.passBattleStarted = true;
  custom.time = 20;
  // Ensure 雁回关 is NOT owned by ally and neighbor fourth is alive: cross-bridge camps must stay locked.
  points[0].owner = 'enemy';
  const ally = custom.arena.camps[0];
  points[ally.supplyPost].owner = ally.side;
  points[ally.forwardPost].owner = ally.side;
  armies.ally.decisionAt = custom.time;
  Frontier.tick(custom, 0);
  const opposite = custom.arena.camps.slice(1, 3).map(camp => Frontier.roadNodes.indexOf(camp));
  const activeAttackingOpposite = custom.units.filter(u =>
    u.side === 'ally' && !u.structure && opposite.includes(u.targetNode));
  assert.equal(activeAttackingOpposite.length, 0);
  assert.notEqual(armies.ally.attackCamp?.side, 'enemy');
  assert.notEqual(armies.ally.attackCamp?.side, 'third');
});

test('a post defender intercepts a visible enemy in range and returns after it leaves', () => {
  const state = freezeFrontier();
  const [camp] = state.arena.camps;
  const post = state.frontier.points[camp.supplyPost];
  const defender = state.units.find(unit => unit.side === camp.side && unit.post === camp.supplyPost && unit.index !== state.selected);
  const rival = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  const startX = post.x + 125;
  Object.assign(defender, { x: startX, y: post.y, action: null });
  Frontier.objective(state, defender);
  Object.assign(rival, { x: post.x + 330, y: post.y });
  assert.ok(Frontier.canFight(defender, rival));
  Battle.step(state, 1 / 60);
  assert.ok(defender.x > startX);
  const responseX = defender.x;
  rival.x = defender.x + 491;
  Battle.step(state, 1 / 60);
  assert.ok(defender.x < responseX);
});

test('gate guards return through their own doorway after getting stuck against either wing of the wall', () => {
  for (const camp of Frontier.arena.camps) {
    const { halfSpan } = camp.gate ?? camp.headquarters;
    const wallSide = unit => camp.facing * (unit.x - camp.x);
    for (const offset of [-halfSpan - 60, halfSpan + 60]) {
      const state = freezeFrontier();
      const commander = Battle.player(state);
      const guard = state.units.find(unit => unit.side === camp.side && unit.post === -1 && unit.member === 1);
      for (const unit of state.units) {
        if (unit !== commander && unit !== guard && !unit.structure) unit.hp = 0;
      }
      const oldStation = { x: camp.x - camp.facing * 122, y: camp.y + 76 };
      const station = camp.side === 'ally' ? { x: camp.x - 232, y: camp.y - 110 } : oldStation;
      const outside = { x: camp.x + camp.facing * 68, y: camp.y + offset };
      const contact = Frontier.travel(outside, oldStation.x, oldStation.y, false, guard);
      assert.notDeepEqual(contact, oldStation);
      assert.ok(wallSide(contact) > 0);
      Object.assign(guard, { ...contact, action: null });

      let crossed = false;
      for (let frame = 0; frame < 5 * 60; frame++) {
        Battle.step(state, 1 / 60);
        if (!crossed && wallSide(guard) < 0) {
          assert.ok(Math.abs(guard.y - camp.y) < halfSpan - 29, camp.post);
          crossed = true;
        }
      }
      assert.ok(crossed, `${camp.post} (${offset})`);
      assert.ok(Math.hypot(guard.x - station.x, guard.y - station.y) <= 8, `${camp.post} (${offset})`);
      if (camp.side === 'ally') assert.equal(guard.facing, camp.facing);
    }
  }
});

test('fresh recruits stage at safe rally buffer behind shields and deploy together as a wave', () => {
  const state = freezeFrontier();
  const [camp] = state.arena.camps;
  const forward = state.frontier.points[camp.forwardPost];
  state.frontier.points[camp.supplyPost].owner = camp.side;
  forward.owner = camp.side;
  for (const unit of state.units.filter(unit => unit.side === camp.side && unit.attackingCamp)) unit.hp = 0;
  assert.ok(Battle.reinforce(state, camp.side));
  const batchA = state.units.slice(-3);
  assert.ok(batchA.every(unit => unit.squadRole === 'RALLYING' && unit.rallyNode === camp.forwardPost));
  // Before wave release, shields hold forward and bows stage behind them inside the rally post.
  const shield = batchA.find(u => u.profile.weapon === 'shield');
  const bow = batchA.find(u => u.profile.weapon === 'bow');
  if (shield && bow) {
    Object.assign(shield, { x: forward.x, y: forward.y });
    Object.assign(bow, { x: forward.x, y: forward.y });
    const shieldGoal = Frontier.objective(state, shield);
    const bowGoal = Frontier.objective(state, bow);
    assert.ok((shieldGoal.x - bowGoal.x) * camp.facing > 0);
  }

  state.frontier.passBattleStarted = true;
  state.time += 15;
  state.frontier.armies[camp.side].grain = Frontier.RECRUIT_COST;
  assert.ok(Battle.reinforce(state, camp.side));
  const wave = state.units.slice(-6);
  state.frontier.armies[camp.side].decisionAt = state.time;
  Frontier.tick(state, 0);
  assert.ok(wave.every(unit => unit.squadRole === 'FIELD_SQUAD'));
  assert.equal(new Set(wave.map(unit => unit.squadId)).size, 1);
});

test('two reinforcement waves use separate spaces at the southeast outpost and march out together', () => {
  const state = freezeFrontier(() => .72);
  const camp = state.arena.camps.find(({ side }) => side === 'third');
  const { armies, points } = state.frontier;
  const outpost = points[camp.forwardPost];
  points[camp.supplyPost].owner = outpost.owner = camp.side;
  for (const army of Object.values(armies)) army.decisionAt = Infinity;

  assert.equal(Battle.reinforce(state, camp.side), true);
  step(state, 2);
  state.time = 15;
  armies[camp.side].grain = Frontier.RECRUIT_COST;
  assert.equal(Battle.reinforce(state, camp.side), true);
  const wave = state.units.slice(-6);
  const stations = wave.map(({ x, y }) => ({ x, y }));
  for (const [index, station] of stations.entries()) {
    assert.ok(Frontier.inPost(outpost, station));
    for (const other of stations.slice(index + 1)) {
      assert.ok(Math.hypot(station.x - other.x, station.y - other.y) > 50);
    }
  }
  step(state, 2);
  assert.deepEqual(wave.map(({ x, y }) => ({ x, y })), stations);
  assert.ok(wave.every(unit => unit.squadRole === 'RALLYING' && !unit.moving));

  state.frontier.passBattleStarted = true;
  armies[camp.side].decisionAt = state.time;
  Frontier.tick(state, 0);
  assert.ok(wave.every(unit => unit.squadRole === 'FIELD_SQUAD'));
  step(state, 3);
  assert.ok(wave.every(unit => (unit.x - outpost.x) * camp.facing > 230));
});

test('friendly squads stop at separate stations in the pass even when their preferred spots overlap', () => {
  for (const [weapon, members, squads, offset] of [
    ['bow', [0, 0], [1, 2], 72],
    ['shield', [0, 2], [1, 1], -84],
  ]) {
    const state = freezeFrontier(() => .72);
    state.frontier.passBattleStarted = true;
    for (const army of Object.values(state.frontier.armies)) army.decisionAt = Infinity;
    const [keep] = state.frontier.points;
    keep.owner = 'third';
    const pair = state.units.filter(unit => unit.side === 'third' && unit.profile.weapon === weapon &&
      unit.squadRole !== 'GATE_GUARD').slice(0, 2);
    for (const [i, unit] of pair.entries()) {
      Object.assign(unit, {
        x: keep.x + offset + (i === 0 ? -67 : 67), y: keep.y - 78, action: null,
        squadRole: 'FIELD_SQUAD', squadTactic: 'HOLD_CHOKEPOINT', squadId: squads[i], member: members[i],
        targetNode: 0, post: 0, marchToPass: false, attackingCamp: false,
        march: { destination: 0, assemble: false, stops: [], next: 0 },
      });
    }
    const goals = pair.map(unit => Frontier.objective(state, unit));
    assert.ok(Math.hypot(goals[0].x - goals[1].x, goals[0].y - goals[1].y) >= 58, weapon);

    step(state, 3);
    const settled = pair.map(({ x, y }) => ({ x, y }));
    assert.ok(pair.every(unit => Frontier.inPost(keep, unit) && !unit.moving), weapon);
    step(state, 2);
    assert.deepEqual(pair.map(({ x, y }) => ({ x, y })), settled, weapon);
  }
});

test('a squad member waits at a full pass and takes a station as soon as it opens', () => {
  const state = freezeFrontier(() => .72);
  state.frontier.passBattleStarted = true;
  for (const army of Object.values(state.frontier.armies)) army.decisionAt = Infinity;
  const [keep] = state.frontier.points;
  keep.owner = 'third';
  const troops = state.units.filter(unit => unit.side === 'third' && !unit.structure);
  const archer = troops.find(unit => unit.profile.weapon === 'bow');
  const occupants = troops.filter(unit => unit !== archer).slice(0, 15);
  for (const [i, unit] of occupants.entries()) {
    Object.assign(unit, { x: keep.x + (i % 5 - 2) * 60, y: keep.y + (Math.floor(i / 5) - 1) * 64 });
  }
  Object.assign(archer, {
    x: keep.x + 72, y: keep.y - 133, action: null, squadRole: 'FIELD_SQUAD', squadTactic: 'HOLD_CHOKEPOINT',
    member: 0, targetNode: 0, post: 0, marchToPass: false, attackingCamp: false,
    march: { destination: 0, assemble: false, stops: [], next: 0 },
  });
  const waitingAt = { x: archer.x, y: archer.y };
  step(state, .5);
  assert.deepEqual({ x: archer.x, y: archer.y }, waitingAt);

  occupants[3].hp = 0;
  step(state, 1);
  assert.ok(Frontier.inPost(keep, archer) && !archer.moving);
});

test('assault reinforcements use the furthest safe rally post and otherwise march from the gate', () => {
  for (const camp of Frontier.arena.camps) {
    const state = freezeFrontier();
    const { points, armies } = state.frontier;
    const [keep] = points;
    const forward = points[camp.forwardPost];
    for (const post of [keep, forward, points[camp.supplyPost]]) post.owner = camp.side;
    const rival = state.arena.camps.find(other => other.facing !== camp.facing);
    armies[camp.side].attackCamp = rival;
    state.frontier.passBattleStarted = true;
    assert.equal(Frontier.rallyPost(state, camp), keep);
    for (const unit of state.units.filter(unit => unit.side === camp.side && unit.squadRole === 'RESERVE_FORK' && !unit.cavalryRun).slice(0, 3)) unit.hp = 0;
    assert.ok(Battle.reinforce(state, camp.side));
    assert.ok(state.units.slice(-3).every(unit => Frontier.inPost(keep, unit) && unit.squadRole === 'RALLYING'));
    const opponent = state.units.find(unit => unit.camp === rival);
    const original = { x: opponent.x, y: opponent.y };
    Object.assign(opponent, { x: keep.x + 190, y: keep.y });
    assert.equal(Frontier.rallyPost(state, camp), forward);
    Object.assign(opponent, { x: camp.x + 300, y: camp.y });
    assert.equal(Frontier.rallyPost(state, camp), null);
    Object.assign(opponent, original);
    points[camp.supplyPost].owner = rival.side;
    assert.equal(Frontier.rallyPost(state, camp), null);
    state.time += 15;
    armies[camp.side].grain = Frontier.RECRUIT_COST;
    assert.ok(Battle.reinforce(state, camp.side));
    assert.equal(armies[camp.side].lastRecruitTime, state.time);
    assert.ok(state.units.slice(-3).every(unit => Math.hypot(unit.x - camp.x, unit.y - camp.y) < 250));
  }
});

test('dynamic potential field replans from current branch after a gate falls', () => {
  const state = freezeFrontier();
  const { armies, points } = state.frontier;
  const [keep] = points;
  const [home, , southeast, northwest] = state.arena.camps;
  const [guardA, guardB] = state.units.filter(unit => unit.side === home.side && unit.post === 0);
  state.frontier.passBattleStarted = true;
  keep.owner = home.side;
  points[home.supplyPost].owner = home.side;
  points[home.forwardPost].owner = home.side;
  // Clear non-gate enemies so utility reflects gate hpRatio directly without enemy troop noise.
  for (const unit of state.units) if (!unit.structure && unit.side !== home.side) unit.hp = 0;
  state.units[armies[southeast.side].gate].hp = 5500;
  state.units[armies[northwest.side].gate].hp = 500;
  for (const unit of [guardA, guardB]) {
    Object.assign(unit, { x: keep.x, y: keep.y });
    Frontier.objective(state, unit);
  }
  assert.deepEqual([guardA.guardPost, guardB.guardPost], [0, 0]);

  state.time = 10;
  armies[home.side].decisionAt = state.time;
  Frontier.tick(state, 0);
  assert.equal(armies[home.side].attackCamp, northwest);
  const nwNode = points.length + state.arena.camps.indexOf(northwest);
  const activeSq = state.units.find(u => u.side === home.side && u.squadRole === 'FIELD_SQUAD' && u.targetNode === nwNode);
  assert.ok(activeSq);

  // Knock out northwest gate; tick releases field squad immediately and replans to southeast (5500 HP gate).
  state.units[armies[northwest.side].gate].hp = 0;
  state.time += 1;
  armies[home.side].decisionAt = state.time;
  Frontier.tick(state, 0);
  assert.equal(armies[home.side].attackCamp, southeast);
  assert.equal(activeSq.targetNode, points.length + state.arena.camps.indexOf(southeast));
  Frontier.objective(state, activeSq);
  assert.ok(activeSq.march.stops.includes(southeast.forwardPost));
});

test('marching spears and shields turn toward a nearby enemy archer already firing at them', () => {
  for (const weapon of ['spear', 'shield']) {
    const state = freezeFrontier();
    const [keep] = state.frontier.points;
    const [, target] = state.arena.camps;
    const soldier = state.units.find(unit => unit.side === 'ally' && unit.attackingCamp && unit.profile.weapon === weapon);
    const opponent = state.units.find(unit => unit.side === target.side && unit.profile.weapon === 'bow');
    keep.owner = 'ally';
    state.frontier.passBattleStarted = true;
    state.frontier.armies.ally.attackCamp = target;
    Object.assign(soldier, { x: keep.x, y: keep.y, marchToPass: false, action: null });
    Object.assign(opponent, { x: keep.x - 195, y: keep.y, action: null });
    assert.ok(Frontier.canFight(soldier, opponent));
    Battle.step(state, 1 / 60);
    assert.equal(opponent.action?.kind, 'attack');
    assert.equal(opponent.action.target, soldier.index);
    assert.ok(soldier.x < keep.x || soldier.action?.dx < 0);
  }
});

test('frontier spears and shields detect archers up to 20 units beyond quick-shot range', () => {
  for (const weapon of ['spear', 'shield']) {
    for (const [extraRange, shouldEngage] of [[20, true], [21, false]]) {
      const state = freezeFrontier(() => .72);
      const [keep] = state.frontier.points;
      const [, target] = state.arena.camps;
      const soldier = state.units.find(unit => unit.side === 'ally' && unit.attackingCamp && unit.profile.weapon === weapon);
      const archer = state.units.find(unit => unit.side === target.side && unit.profile.weapon === 'bow');
      const quickShotRange = archer.profile.attacks[0].shape.range;
      state.frontier.passBattleStarted = true;
      state.frontier.armies.ally.attackCamp = target;
      // A dispatch reevaluation would change the march direction independently of detection.
      state.frontier.armies.ally.decisionAt = Infinity;
      Object.assign(soldier, { x: keep.x, y: keep.y, marchToPass: false, action: null });
      Object.assign(archer, { x: keep.x - quickShotRange - extraRange, y: keep.y });
      assert.ok(Frontier.canFight(soldier, archer));
      Battle.step(state, 1 / 60);
      assert.equal(Math.sign(soldier.x - keep.x), shouldEngage ? -1 : 1, `${weapon} at ${quickShotRange + extraRange}`);
    }
  }
});

test('a siege spearman attacks an enemy in range before a reachable target gate', () => {
  const state = freezeFrontier();
  const target = state.arena.camps.find(camp => camp.side === 'enemy');
  const gate = state.units[state.frontier.armies[target.side].gate];
  const soldier = state.units.find(unit => unit.side === 'ally' && unit.attackingCamp && unit.profile.weapon === 'spear');
  const opponent = state.units.find(unit => unit.side === target.side && !unit.structure);
  for (const unit of state.units) {
    if (!unit.structure && unit.side !== soldier.side && unit !== opponent) unit.hp = 0;
  }
  state.frontier.passBattleStarted = true;
  state.frontier.armies.ally.attackCamp = target;
  const startX = gate.x - 160;
  Object.assign(soldier, { x: startX, y: gate.y, marchToPass: false, action: null });
  Object.assign(opponent, { x: startX - 85, y: gate.y });
  assert.ok(Frontier.canFight(soldier, opponent));
  assert.ok(Frontier.canFight(soldier, gate, soldier, gate));

  Battle.step(state, 1 / 60);

  assert.ok(soldier.x < startX || soldier.action?.dx < 0);
  Object.assign(soldier, { action: null, attackCooldown: 0, skillCooldown: 0, combo: null, aiPause: 0 });
  opponent.hp = 0;
  const afterCombatX = soldier.x;
  Battle.step(state, 1 / 60);
  assert.ok(soldier.x > afterCombatX || soldier.action?.dx > 0);
});

test('an opening archer shoots at a visible enemy before reaching the pass and then resumes its march', () => {
  const state = freezeFrontier();
  const [keep] = state.frontier.points;
  const archer = state.units.find(unit => unit.side === 'ally' && unit.profile.weapon === 'bow' && unit.marchToPass);
  const enemy = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  Object.assign(archer, { x: keep.x - 400, y: keep.y, action: null });
  Object.assign(enemy, { x: keep.x - 120, y: keep.y });
  assert.ok(Frontier.canFight(archer, enemy));
  Battle.step(state, 1 / 60);
  assert.equal(archer.action?.kind, 'attack');
  assert.equal(archer.action.target, enemy.index);
  assert.equal(archer.marchToPass, true);
  enemy.hp = 0;
  archer.action = null;
  Battle.step(state, 1 / 60);
  assert.equal(archer.march.destination, 0);
});

test('a siege soldier captures the forward post and depot before destroying its assigned gate', () => {
  const state = freezeFrontier();
  const { armies, points } = state.frontier;
  const [keep] = points;
  const [home, target, other] = state.arena.camps;
  const attackers = state.units.filter(unit => unit.side === home.side && unit.attackingCamp && unit.profile.weapon !== 'bow').slice(0, 2);
  const [guardA, guardB] = state.units.filter(unit => unit.side === home.side && unit.post === 0);
  for (const unit of state.units) if (!unit.structure && unit.side !== home.side) unit.hp = 0;
  keep.owner = home.side;
  points[home.supplyPost].owner = home.side;
  points[home.forwardPost].owner = home.side;
  state.frontier.passBattleStarted = true;
  guardA.guardPost = guardB.guardPost = 0;
  for (const u of attackers) Object.assign(u, { x: keep.x, y: keep.y, action: null });
  const gate = state.units[armies[target.side].gate];
  gate.hp = 75;
  const captures = [];
  const stops = [target.forwardPost, target.supplyPost];
  for (let frame = 0; frame < 45 * 60 && gate.hp > 0; frame++) {
    Battle.step(state, 1 / 60);
    for (const index of stops) {
      if (points[index].owner === home.side && !captures.includes(index)) captures.push(index);
    }
  }
  assert.deepEqual(captures, stops);
  assert.equal(gate.hp, 0);
  assert.notEqual(armies[home.side].attackCamp, target);
  assert.equal(state.units[armies[other.side].gate].hp, Frontier.GATE_HP);
});

test('the rectangular limits contain movement while four road branches cross the new wilderness', () => {
  const state = freezeFrontier();
  const hero = Battle.player(state);
  const [keep] = state.frontier.points;
  const [ally, enemy, third, northwest] = state.arena.camps;
  const lookout = state.frontier.points[northwest.supplyPost];
  const { field } = state.arena;
  assert.deepEqual(field.outline, [[field.left, field.top], [field.right, field.top],
    [field.right, field.bottom], [field.left, field.bottom]]);
  const main = state.arena.roads.filter(road => road.main);
  assert.equal(main.length, 1);
  const { a: west, b: east } = main[0];
  assert.equal(west.y, keep.y);
  assert.equal(east.y, keep.y);
  assert.equal(east.x - west.x, 3238);
  const approaches = state.arena.roads.filter(({ main, perimeter, a, b }) => !main && !perimeter && a.y === b.y);
  assert.equal(approaches.length, 4);
  assert.equal(state.frontier.points.filter(post => !post.inactive).length, 9);
  assert.equal(state.frontier.borderPasses.length, 4);
  assert.ok(!state.frontier.points.some(post => post.type === 'border-pass'));
  assert.ok(state.frontier.points.every(post => !Frontier.inPost(post, west) && !Frontier.inPost(post, east)));
  for (const [index, { a, b }] of approaches.entries()) {
    const { x, facing, supplyPost, forwardPost } = state.arena.camps[index];
    const onRoad = state.frontier.points.filter(post => post.y === a.y &&
      (post.x - x) * facing > post.halfWidth && (b.x - post.x) * facing > post.halfWidth);
    assert.deepEqual(onRoad, [state.frontier.points[supplyPost], state.frontier.points[forwardPost]]);
    assert.ok(Math.abs(b.x - x) > 750 * 1.7);
    const slope = state.arena.roads.find(({ a }) => a === b);
    assert.ok(Math.hypot(slope.b.x - b.x, slope.b.y - b.y) < Math.hypot(550, 830) * 1.7);
  }
  assert.ok(state.arena.roads.every(({ a, b }) => Frontier.canFight(a, b)));
  for (const [upper, lower] of [[northwest, ally], [enemy, third]]) {
    assert.equal(Frontier.onRoad(upper, lower), false);
  }
  assert.ok(Frontier.onRoad(lookout, { x: approaches[3].b.x, y: lookout.y }));
  const bank = { x: keep.x - 480, y: field.top };
  Object.assign(hero, { x: bank.x, y: bank.y + 35, action: null });
  step(state, .55, { y: -1 });
  assert.ok(Math.abs(hero.y - bank.y) < 1);
  const onField = () => assert.deepEqual(Frontier.boundaryPoint(hero.x, hero.y), { x: hero.x, y: hero.y });
  onField();
  assert.equal(Battle.act(state, 'dash', { y: -1 }), true);
  step(state, .25);
  onField();
  hero.knockY = -1400;
  step(state, .3);
  onField();
  assert.ok(Math.abs(hero.y - bank.y) < 1);
});

test('the central gatehouse blocks its footprint and leaves both bypasses open', () => {
  const { buildings, posts } = Frontier.arena;
  const keep = buildings.find(building => building.kind === 'keep');
  const from = { x: keep.x, y: posts[0].y };
  const behind = { x: keep.x, y: keep.y - 125 };
  assert.equal(Frontier.canFight(from, behind), false);
  const stopped = Frontier.travel(from, behind.x, behind.y, false);
  assert.ok(stopped.y > keep.y + keep.depth / 2);
  for (const y of [from.y, behind.y]) {
    const start = { x: keep.x - 450, y };
    const end = { x: keep.x + 450, y };
    assert.deepEqual(Frontier.travel(start, end.x, end.y, false), end);
    assert.equal(Frontier.canFight(start, end), true);
  }
});

test('the Baiyangtun depot blocks its footprint and leaves the capture yard open', () => {
  const { buildings, camps, posts } = Frontier.arena;
  const post = posts[camps[0].supplyPost];
  const depot = buildings.find(({ kind }) => kind === 'baiyang-depot');
  assert.ok(Frontier.travel(post, depot.x, depot.y, false).y > depot.y + depot.depth / 2);
  for (const y of [post.y, post.y - post.halfDepth + 8]) {
    const start = { x: post.x - 200, y };
    const end = { x: post.x + 200, y };
    assert.deepEqual(Frontier.travel(start, end.x, end.y, false), end);
    assert.equal(Frontier.canFight(start, end), true);
  }
});

test('the Baiyangtun roadside props have narrow footprints outside the capture yard', () => {
  const { buildings, camps, posts } = Frontier.arena;
  const post = posts[camps[0].supplyPost];
  const poplars = buildings.filter(({ kind, x, y }) => kind === 'poplar' && Math.hypot(x - post.x, y - post.y) < 550);
  const cart = buildings.find(({ kind }) => kind === 'baiyang-grain-cart');
  assert.equal(poplars.length, 3);
  for (const prop of [...poplars, cart]) {
    assert.ok(!Frontier.inPost(post, prop, prop.footprintWidth / 2));
    const start = { x: prop.x, y: prop.y + 45 };
    assert.ok(Frontier.travel(start, prop.x, prop.y, false).y > prop.y + prop.depth / 2);
  }
  for (const { x, y } of poplars) {
    const start = { x: x + 32, y: y + 36 };
    const end = { x: start.x, y: y - 36 };
    assert.deepEqual(Frontier.travel(start, end.x, end.y, false), end);
  }
});

test('frontier grove footprints leave every march route and capture yard clear', () => {
  const { buildings, roads, posts } = Frontier.arena;
  const trees = buildings.filter(({ tree, depth }) => tree && depth > 0);
  for (const { x, y, depth } of trees) {
    assert.deepEqual(Frontier.boundaryPoint(x, y), { x, y });
    for (const { a, b, width } of roads) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
      assert.ok(Math.hypot(x - a.x - t * dx, y - a.y - t * dy) > (width + depth) / 2);
    }
    assert.ok(posts.every(post => !Frontier.inPost(post, { x, y }, depth / 2)));
  }
});

test('the eastern and northwestern garrisons can march out past their buildings', () => {
  const state = Battle.create({ mode: 'frontier' });
  const camps = state.arena.camps.slice(1);
  assert.equal(camps.length, 3);
  for (const camp of camps) {
    const gate = state.units[state.frontier.armies[camp.side].gate];
    assert.equal(gate.building ?? gate.headquarters, camp.gate ?? camp.headquarters);
    assert.equal(Frontier.canFight({ x: gate.x + 125 * camp.facing, y: gate.y }, gate), true);
    for (const unit of state.units.filter(unit => !unit.structure && unit.side === camp.side)) {
      const x = unit.x + 15 * camp.facing;
      assert.deepEqual(Frontier.travel(unit, x, unit.y, false), { x, y: unit.y });
    }
  }

  Battle.begin(state);
  step(state, 6);
  for (const camp of camps) {
    const garrison = state.units.filter(unit => Ecology.regular(unit) && unit.side === camp.side);
    assert.ok(garrison.filter(unit => unit.post !== -1).every(unit => (unit.x - camp.x) * camp.facing > 180), camp.post);
    assert.ok(garrison.filter(unit => unit.post === -1).every(unit => (unit.x - camp.x) * camp.facing < 0), camp.post);
  }
});

test('the northwestern army captures North Watch and recruits from its own stockade', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .15 });
  const camp = state.arena.camps.find(({ side }) => side === 'fourth');
  const post = state.frontier.points[camp.supplyPost];
  const army = state.frontier.armies[camp.side];
  assert.equal(post.name, '北望台');
  assert.equal(post.owner, null);
  assert.ok(post.x > camp.x);
  Battle.begin(state);
  step(state, 10);
  assert.equal(post.owner, camp.side);
  // Opening kitchen orders can delay the first automatic wave.
  for (let frame = 0; frame < 6 * 60 && army.waves === 0; frame++) Battle.step(state, 1 / 60);
  assert.equal(army.waves, 1);
  assert.equal(Frontier.soldierCount(state, camp.side), Frontier.ARMY_SIZE + 3);
  assert.ok(state.units.filter(unit => unit.side === camp.side).every(unit => unit.structure || unit.camp === camp));
});

test('rectangular citadels have straight, continuous ramparts and only admit their own army until the gate falls', () => {
  const state = Battle.create({ mode: 'frontier' });
  Battle.begin(state);
  const { field } = state.arena;
  const onEdge = point => point.x === field.left || point.x === field.right || point.y === field.top || point.y === field.bottom;
  for (const [index, camp] of state.arena.camps.entries()) {
    const gate = state.units[state.frontier.armies[camp.side].gate];
    assert.equal(Frontier.gateOpen(state, gate), false);
    const walls = state.arena.campWalls.filter(({ side }) => side === camp.side);
    const [north, south] = walls.filter(wall => wall.kind === 'front');
    const [upper, lower] = walls.filter(wall => wall.kind === 'side');
    const rear = walls.find(wall => wall.kind === 'rear');
    const { halfSpan } = camp.gate ?? camp.headquarters;
    assert.equal(walls.length, 5);
    assert.deepEqual(state.arena.campYards[index], [upper.a, upper.b, lower.b, lower.a]);
    assert.deepEqual(north.a, upper.b);
    assert.deepEqual(south.b, lower.b);
    assert.deepEqual(rear.a, upper.a);
    assert.deepEqual(rear.b, lower.a);
    assert.deepEqual(north.b, { x: camp.x, y: camp.y - halfSpan });
    assert.deepEqual(south.a, { x: camp.x, y: camp.y + halfSpan });
    assert.ok(onEdge(upper.a) && onEdge(lower.a), camp.side);
    assert.equal(north.a.x, south.b.x);
    assert.equal(north.a.x, camp.x);
    assert.ok(walls.every(wall => wall.a.x === wall.b.x || wall.a.y === wall.b.y));
    const towers = state.arena.buildings.filter(b => b.side === camp.side && b.kind === 'camp-bastion-tower');
    assert.deepEqual(towers.filter(tower => !tower.gatePier).map(({ x, y }) => ({ x, y })),
      [north.a, south.b, rear.a, rear.b]);
    assert.deepEqual(towers.filter(tower => tower.gatePier).map(({ x, y }) => ({ x, y })), [north.b, south.a]);
    for (const { a, b } of walls) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      for (let d = 0; d <= length; d += 13) {
        const t = d / length;
        const x = a.x + dx * t;
        const y = a.y + dy * t;
        const from = { x: x - dy * 55 / length, y: y + dx * 55 / length };
        const to = { x: x + dy * 55 / length, y: y - dx * 55 / length };
        if ([from, to].some(p => p.x < field.left || p.x > field.right || p.y < field.top || p.y > field.bottom)) continue;
        assert.equal(Frontier.canFight(from, to), false, camp.side);
        assert.ok(Math.hypot(Frontier.travel(from, to.x, to.y, false).x - to.x,
          Frontier.travel(from, to.x, to.y, false).y - to.y) > 40, camp.side);
      }
    }

    const exit = { x: gate.x + 145 * camp.facing, y: gate.y };
    const interior = { x: gate.x - 145 * camp.facing, y: gate.y };
    const guard = state.units.find(unit => !unit.structure && unit.side === camp.side);
    Object.assign(guard, { x: gate.x - 50 * camp.facing, y: gate.y });
    assert.equal(Frontier.gateOpen(state, gate), true);
    for (const { side } of state.arena.camps) {
      const unit = state.units.find(unit => unit.side === side && !unit.structure);
      const entering = Frontier.travel({ ...unit, ...exit }, interior.x, interior.y, false);
      const leaving = Frontier.travel({ ...unit, ...interior }, exit.x, exit.y, false);
      if (side === camp.side) {
        assert.deepEqual(entering, interior);
        assert.deepEqual(leaving, exit);
      } else {
        assert.ok((entering.x - gate.x) * camp.facing > 0);
        assert.ok((leaving.x - gate.x) * camp.facing < 0);
        assert.equal(Frontier.canFight(exit, interior, unit), false);
        assert.equal(Frontier.canFight(exit, gate, unit), true);
      }
    }
    Object.assign(guard, interior);
    assert.equal(Frontier.gateOpen(state, gate), false);
    gate.hp = 0;
    const intruder = { ...state.units.find(unit => unit.side !== camp.side && !unit.structure), ...exit };
    assert.deepEqual(Frontier.travel(intruder, interior.x, interior.y, false), interior);
    assert.equal(Frontier.canFight(exit, interior, intruder), true);
    assert.equal(Frontier.gateOpen(state, gate), false);
  }
});

test('the commander can break each opposing gate from the attacking side', () => {
  for (const { side, facing } of Frontier.arena.camps.slice(1)) {
    const state = freezeFrontier();
    const hero = Battle.player(state);
    const gate = state.units[state.frontier.armies[side].gate];
    Object.assign(hero, { x: gate.x + 142 * facing, y: gate.y, facing: -facing, action: null });
    gate.hp = 12;
    assert.equal(Battle.act(state, 'attack'), true);
    step(state, .30);
    assert.equal(gate.hp, 0);
    assert.equal(Battle.count(state, side), 0);
    const interior = { x: gate.x - 90 * facing, y: gate.y };
    assert.deepEqual(Frontier.travel(hero, interior.x, interior.y, false), interior);
  }
});

test('both wall wings take one fifth of a strike and crumble independently of the core gate', () => {
  for (const { side, facing } of Frontier.arena.camps.slice(1)) {
    const state = freezeFrontier();
    const gate = state.units[state.frontier.armies[side].gate];
    const hero = Battle.player(state);
    const walls = state.arena.campWalls.filter(wall => wall.side === side && wall.approach);
    for (const { a, b, id } of walls) {
      const wall = state.frontier.walls[id];
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2 - 64;
      Object.assign(hero, { x: x + 69 * facing, y, facing: -facing, action: null, combo: null, attackCooldown: 0 });
      const hp = wall.hp;
      assert.equal(Battle.act(state, 'attack'), true);
      step(state, .32);
      const impact = impacts(state).at(-1);
      const contacts = impact.contacts.filter(contact => contact.target === wall.index);
      assert.equal(contacts.length, 1);
      const [contact] = contacts;
      assert.ok(Math.abs(contact.y - y) < 35);
      assert.ok(Math.abs(contact.y - gate.y) > 150);
      assert.equal(wall.hp, hp - Math.round(impact.shape.damage * .20));
      assert.ok(wall.shake.time > state.time - .32);
      assert.equal(gate.hp, 10500);
      assert.equal(gate.shake, undefined);
      assert.deepEqual([gate.x, gate.y, gate.reaction], [state.arena.camps.find(camp => camp.side === side).x,
        state.arena.camps.find(camp => camp.side === side).y, null]);
      assert.ok(state.effects.some(effect => effect.text?.includes('坚壁') && effect.x === contact.x && effect.y === contact.y));
      wall.hp = 1;
      Object.assign(hero, { x: x + 69 * facing, y, action: null, combo: null, attackCooldown: 0 });
      assert.equal(Battle.act(state, 'attack'), true);
      step(state, .32);
      assert.equal(wall.hp, 0);
      assert.equal(gate.hp, gate.maxHp);
      const opening = { x: x - 72 * facing, y };
      assert.deepEqual(Frontier.travel(hero, opening.x, opening.y, false), opening);
    }
  }
});

test('a wide strike that reaches the gate and its wall only damages the stockade once', () => {
  const state = freezeFrontier();
  const gate = state.units[state.frontier.armies.enemy.gate];
  const hero = Battle.player(state);
  Object.assign(hero, { x: gate.x - 96, y: gate.y + 57, facing: 1, action: null });
  assert.equal(Battle.act(state, 'skill'), true);
  step(state, .93);
  const contacts = impacts(state).flatMap(impact => impact.contacts.filter(contact => contact.target === gate.index));
  assert.equal(contacts.length, 1);
  assert.equal(gate.hp, gate.maxHp - hero.profile.skill.damage);
  assert.ok(gate.shake);
});

test('the southwest camp keeps the starting formation clear and its gate reachable', () => {
  const state = Battle.create({ mode: 'frontier' });
  const [camp] = state.arena.camps;
  const hero = Battle.player(state);
  const exit = { x: camp.x + 168, y: camp.y };
  assert.deepEqual(Frontier.travel(hero, exit.x, exit.y, false), exit);
  assert.equal(Frontier.canFight(exit, camp), true);

  for (const unit of state.units.filter(unit => unit.side === 'ally' && !unit.structure)) {
    const stepForward = Frontier.travel(unit, unit.x + 4, unit.y, false);
    assert.equal(stepForward.x, unit.x + 4);
  }
});

test('the southwest commander starts behind the infantry and stays put during deployment', () => {
  const state = Battle.create({ mode: 'frontier' });
  const hero = Battle.player(state);
  const infantry = state.units.filter(unit => unit.side === 'ally' && Ecology.regular(unit));
  assert.ok(infantry.every(unit => (unit.x - hero.x) * hero.facing > 0));

  Battle.begin(state);
  assert.equal(Battle.reinforce(state), true);
  const start = { x: hero.x, y: hero.y };
  step(state, 6);
  assert.deepEqual({ x: hero.x, y: hero.y }, start);
});

test('the north tent leaves a clear route across the southwest camp to the gate', () => {
  const [camp] = Frontier.arena.camps;
  const yard = { x: camp.x - 400, y: camp.y - 157 };
  const approach = { x: camp.x - 90, y: yard.y };
  const entrance = { x: approach.x, y: camp.y };
  const exit = { x: camp.x + 168, y: camp.y };

  assert.deepEqual(Frontier.travel(yard, approach.x, approach.y, false), approach);
  assert.deepEqual(Frontier.travel(approach, entrance.x, entrance.y, false), entrance);
  assert.deepEqual(Frontier.travel(entrance, exit.x, exit.y, false), exit);
});

test('southwest tents, granary, and supply crates block their ground footprints', () => {
  const { arena } = Battle.create({ mode: 'frontier' });
  const props = arena.buildings.filter(({ kind, y }) =>
    y > arena.height / 2 && ['tent', 'camp-granary', 'camp-supplies'].includes(kind));
  assert.deepEqual(props.map(({ kind }) => kind), ['tent', 'camp-granary', 'camp-supplies', 'camp-supplies']);
  for (const { x, y, width, kind } of props) {
    const from = { x: x + width / 2 + 44, y };
    const towardProp = Frontier.travel(from, x, y, false);
    assert.ok(towardProp.x > x + width / 2 && towardProp.x < from.x, kind);
  }
});

test('southwest infantry clear the gate with the commander idle, advancing, or recruiting', () => {
  for (const [name, input, recruit] of [
    ['idle', {}, false],
    ['advancing', { x: 1 }, false],
    ['recruiting', {}, true],
  ]) {
    const state = Battle.create({ mode: 'frontier' });
    const [camp] = state.arena.camps;
    Battle.begin(state);
    if (recruit) assert.equal(Battle.reinforce(state), true);
    step(state, 6, input);

    const infantry = state.units.filter(unit => unit.side === 'ally' && Ecology.regular(unit));
    assert.equal(infantry.length, recruit ? 21 : 18);
    const leftInside = infantry.filter(unit => unit.post !== -1 && unit.x <= camp.x + camp.gate.width / 2);
    assert.deepEqual(leftInside.map(unit => unit.index), [], name);
    assert.ok(infantry.filter(unit => unit.post === -1).every(unit => unit.x < camp.x), name);
  }
});

test('the stockade keeps its walls solid and shows an open passage for friendly troops', () => {
  const state = Battle.create({ mode: 'frontier' });
  const gate = state.units[state.frontier.armies.ally.gate];
  const hero = Battle.player(state);
  assert.equal(Frontier.gateOpen(state, gate), false);
  Battle.begin(state);
  assert.equal(Frontier.gateOpen(state, gate), false);
  hero.x = gate.x - 70;
  hero.y = gate.y;
  assert.equal(Frontier.gateOpen(state, gate), true);
  assert.deepEqual(Frontier.travel(hero, gate.x + 120, gate.y, false), { x: gate.x + 120, y: gate.y });
  for (const offset of [-45, 45]) {
    const from = { ...hero, x: gate.x - 120, y: gate.y + offset };
    const exit = { x: gate.x + 120, y: from.y };
    assert.deepEqual(Frontier.travel(from, exit.x, exit.y, false), exit);
  }
  hero.x = gate.x + 160;
  assert.equal(Frontier.gateOpen(state, gate), false);

  for (const { a, b, kind } of state.arena.campWalls) {
    if (kind === 'rear' || kind === 'side' && (a.y === state.arena.field.top || a.y === state.arena.field.bottom)) continue;
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    const dx = a.x === b.x ? 80 : 0;
    const dy = a.y === b.y ? 80 : 0;
    const start = { x: x - dx, y: y - dy };
    const end = { x: x + dx, y: y + dy };
    assert.equal(Frontier.canFight(start, end), false);
    assert.notDeepEqual(Frontier.travel(start, end.x, end.y, false), end);
  }
});

test('the gate stops raiders and neutral beasts while the southwest return stays solid after demolition', () => {
  const state = Battle.create({ mode: 'frontier' });
  const gate = state.units[state.frontier.armies.ally.gate];
  const hero = Battle.player(state);
  const enemy = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  Object.assign(enemy, { x: gate.x + 125, y: gate.y });
  Object.assign(hero, { x: gate.x - 125, y: gate.y });
  const beast = state.units.find(unit => unit.neutral);
  const raiders = [enemy, { ...beast, x: enemy.x, y: enemy.y },
    { ...enemy, special: 'ram' }, { ...enemy, cavalryRun: {} }];
  for (const raider of raiders) {
    assert.equal(Frontier.canFight(raider, hero), false);
    assert.equal(Frontier.canFight(raider, gate), true);
    assert.ok(Frontier.travel(raider, hero.x, hero.y, false).x > gate.x);
  }
  gate.hp = 0;
  for (const raider of raiders) assert.deepEqual(Frontier.travel(raider, hero.x, hero.y, false), { x: hero.x, y: hero.y });
  const rear = state.arena.campWalls.find(wall => wall.side === 'ally' && !wall.approach && wall.a.x === wall.b.x);
  const y = (rear.a.y + rear.b.y) / 2;
  assert.ok(Frontier.travel({ ...enemy, x: rear.a.x + 65, y }, rear.a.x - 65, y, false).x > rear.a.x);
});

test('the commander can ride the horse just outside the southwest gate and leave it where he dismounts', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .72 });
  const hero = Battle.player(state);
  const { horse } = state.frontier;
  const gate = state.units[state.frontier.armies.ally.gate];
  const start = { x: horse.x, y: horse.y };
  assert.ok(horse.x > gate.x);
  assert.ok(Math.hypot(horse.x - hero.x, horse.y - hero.y) < 600);
  assert.equal(Battle.toggleMount(state), false);
  Battle.begin(state);
  assert.equal(Battle.toggleMount(state), false);
  for (let i = 0; i < 180 && !Battle.canMount(state); i++) Battle.step(state, 1 / 60, { x: 1 });
  assert.equal(Battle.toggleMount(state), true);
  assert.equal(horse.rider, hero.index);
  assert.deepEqual({ x: hero.x, y: hero.y }, start);
  assert.equal(Battle.act(state, 'dash'), false);

  step(state, .5, { x: 1, flourish: true });
  assert.ok(hero.x - start.x > .5 * hero.profile.speed);
  assert.equal(hero.action, null);
  assert.equal(hero.flourish, null);
  const stop = { x: hero.x, y: hero.y };
  assert.equal(Battle.toggleMount(state), true);
  assert.equal(horse.rider, null);
  assert.deepEqual({ x: horse.x, y: horse.y }, stop);
  assert.ok(Math.hypot(hero.x - stop.x, hero.y - stop.y) > 0);
  assert.deepEqual(Frontier.travel(stop, hero.x, hero.y, false), { x: hero.x, y: hero.y });
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(Battle.toggleMount(state), false);
  step(state, 1);
  for (let i = 0; i < 75 && !Battle.canMount(state); i++) {
    step(state, 1 / 60, { x: Math.sign(horse.x - hero.x), y: Math.sign(horse.y - hero.y) });
  }
  assert.equal(Battle.toggleMount(state), true);

  const freshHorse = Battle.create({ mode: 'frontier' }).frontier.horse;
  assert.deepEqual({ x: freshHorse.x, y: freshHorse.y }, start);
  assert.equal(freshHorse.rider, null);
});

test('the commander cannot mount through the stockade wall and the horse stays when the rider falls', () => {
  const state = Battle.create({ mode: 'frontier' });
  const hero = Battle.player(state);
  const { horse } = state.frontier;
  const { a, b } = state.arena.campWalls[0];
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  Object.assign(horse, { x: x + 39, y });
  Object.assign(hero, { x: x - 39, y });
  Battle.begin(state);
  assert.equal(Battle.toggleMount(state), false);
  Object.assign(hero, { x: horse.x + 34, y });
  assert.equal(Battle.toggleMount(state), true);
  step(state, .3, { x: 1 });
  assert.equal(Battle.isMounted(state), true);
  const stop = { x: hero.x, y: hero.y };
  hero.hp = 0;
  Battle.step(state, 1 / 60);
  assert.equal(horse.rider, null);
  assert.deepEqual({ x: horse.x, y: horse.y }, stop);
  const infantry = Battle.player(state);
  assert.notEqual(infantry, hero);
  Object.assign(infantry, stop);
  assert.equal(Battle.canMount(state), false);
});

function mountedFrontier(player = 'vanguard') {
  const state = Battle.create({ mode: 'frontier', player });
  const hero = Battle.player(state);
  for (const unit of state.units) {
    if (unit !== hero && !unit.structure) unit.hp = 0;
  }
  Object.assign(hero, { x: state.frontier.horse.x, y: state.frontier.horse.y });
  Battle.begin(state);
  assert.equal(Battle.toggleMount(state), true);
  return { state, hero };
}

function ridingTarget(state, index, x, y) {
  const target = state.units.filter(unit => unit.side === 'enemy' && !unit.structure)[index];
  Object.assign(target, { x, y, hp: 1000, maxHp: 1000, dummy: true });
  return target;
}

test('a mounted jump follows the takeoff direction and resumes mounted controls after landing', () => {
  const { state, hero } = mountedFrontier();
  const start = { x: hero.x, y: hero.y };

  assert.equal(Battle.act(state, 'jump'), true);
  assert.equal(Battle.jumpHeight(hero.jump), 0);
  step(state, .37);
  const stationaryHeight = Battle.jumpHeight(hero.jump);
  assert.ok(stationaryHeight > 50);
  assert.deepEqual({ x: hero.x, y: hero.y }, start);
  step(state, .5);
  assert.equal(hero.jump, null);

  assert.equal(Battle.act(state, 'jump', { x: 1 }), true);
  step(state, .37, { x: -1, attack: true });
  assert.ok(Battle.jumpHeight(hero.jump) > stationaryHeight);
  assert.ok(Math.abs(hero.x - start.x - 425 * Math.ceil(.37 * 60) / 60) < 1e-7);
  assert.equal(hero.y, start.y);
  assert.equal(hero.facing, 1);
  assert.equal(hero.action, null);
  assert.equal(Battle.act(state, 'attack'), false);
  assert.equal(Battle.act(state, 'jump'), false);
  assert.equal(Battle.toggleMount(state), false);
  step(state, .5);
  assert.equal(hero.jump, null);
  assert.equal(Battle.isMounted(state), true);
  assert.ok(Math.abs(hero.x - start.x - 425 * .74) < 1e-7);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(hero.action.mounted, true);
});

test('a mounted jump follows the existing boulder footprint from takeoff through landing', () => {
  const { state, hero } = mountedFrontier();
  const boulder = state.arena.obstacles.find(obstacle => obstacle.type === 'boulder');
  Object.assign(hero, { x: boulder.x - boulder.radius - 35, y: boulder.footprint.y });

  assert.equal(Battle.act(state, 'jump', { x: 1 }), true);
  step(state, .37);
  assert.ok(Battle.jumpHeight(hero.jump) > 50);
  assert.ok(hero.x <= boulder.x - boulder.radius - 11);
  step(state, .5);
  assert.equal(hero.jump, null);
  assert.ok(hero.x <= boulder.x - boulder.radius - 11);
  assert.equal(Battle.toggleMount(state), true);
});

test('a mounted chop keeps moving and strikes from the horse\'s current position', () => {
  const { state, hero } = mountedFrontier();
  const start = hero.x;
  const target = ridingTarget(state, 0, start + 258, hero.y);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  assert.equal(Battle.toggleMount(state), false);
  step(state, .10, { x: 1 });
  assert.ok(Math.abs(hero.x - start - 42.5) < 1e-7);
  const beforeReverse = hero.x;
  Battle.turn(state, -1);
  Battle.step(state, 1 / 60, { x: -1 });
  assert.equal(hero.action.dx, 1);
  assert.equal(hero.facing, 1);
  assert.equal(hero.x, beforeReverse);

  step(state, .27, { x: 1 });
  const [impact] = impacts(state);
  assert.equal(impact.attackStage, 1);
  assert.equal(impact.contacts[0].target, target.index);
  assert.ok(impact.x > start + 125);
  assert.ok(target.hp < target.maxHp);
  step(state, .26);
  assert.equal(hero.action, null);
  assert.equal(state.impactId, 1);
  assert.equal(Battle.toggleMount(state), true);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(hero.action.mounted, undefined);
});

test('holding attack rides through all three cuts, with only the return sweep reaching the rear flank', () => {
  const { state, hero } = mountedFrontier();
  const front = ridingTarget(state, 0, hero.x + 91, hero.y + 22);
  const flank = ridingTarget(state, 1, hero.x - 49, hero.y + 83);
  const seen = new Map();
  for (let i = 0; i < 92; i++) {
    Battle.step(state, 1 / 60, { attack: true });
    for (const impact of impacts(state)) seen.set(impact.id, impact);
  }
  const cuts = [...seen.values()];
  assert.deepEqual(cuts.map(cut => cut.attackStage), [1, 2, 3]);
  assert.ok(cuts.every(cut => cut.mounted === true));
  assert.deepEqual(cuts.map(cut => cut.contacts.map(({ target }) => target)), [
    [front.index], [front.index, flank.index], [front.index],
  ]);
  assert.ok(cuts[2].shape.finisher);
  assert.ok(cuts[2].shape.damage > cuts[1].shape.damage);
  assert.equal(Battle.isMounted(state), true);
});

test('a buffered tap links two mounted chops and then lets the rider recover', () => {
  const { state, hero } = mountedFrontier();
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, .12);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(Battle.act(state, 'skill'), false);
  step(state, .27);
  const [miss] = impacts(state);
  assert.equal(miss.mounted, true);
  assert.equal(miss.hits, 0);
  step(state, .88);
  assert.equal(state.impactId, 2);
  assert.equal(hero.action, null);
  assert.equal(hero.combo, null);
  assert.equal(Battle.toggleMount(state), true);
});

test('enemy infantry can still attack and destroy the southwest gate', () => {
  const state = freezeFrontier();
  const gate = state.units[state.frontier.armies.ally.gate];
  const spear = state.units.find(unit => unit.side === 'enemy' && unit.attackingCamp && unit.profile.weapon === 'spear');
  for (const unit of state.units) {
    if (unit.side === 'ally' && !unit.structure) Object.assign(unit, { x: gate.x - 285, y: gate.y - 280 });
  }
  gate.hp = 12;
  Object.assign(spear, { x: gate.x + 170, y: gate.y, action: null });

  step(state, 2);
  assert.equal(gate.hp, 0);
  assert.equal(Battle.count(state, 'ally'), 0);
});

test('a frontier boulder stops walking, dashing, and attacks while leaving room to go around', () => {
  const state = freezeFrontier();
  const hero = Battle.player(state);
  const rival = state.units.find(unit => unit.side === 'enemy');
  const boulder = state.arena.obstacles.find(obstacle => obstacle.type === 'boulder');
  const reach = boulder.radius + 19;
  const start = { x: boulder.x - reach, y: boulder.footprint.y };
  Object.assign(hero, start, { action: null, facing: 1 });
  Object.assign(rival, { x: boulder.x + reach, y: start.y });
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, .4);
  assert.equal(rival.hp, rival.maxHp);
  step(state, .4, { x: 1 });
  assert.ok(hero.x <= boulder.x - boulder.radius - 11);
  Object.assign(hero, start);
  assert.equal(Battle.act(state, 'dash', { x: 1 }), true);
  step(state, .25);
  assert.ok(hero.x <= boulder.x - boulder.radius - 11);

  Object.assign(hero, start);
  step(state, .30, { y: -1 });
  step(state, .52, { x: 1 });
  assert.ok(hero.x > boulder.x + boulder.radius);
});

test('all three frontier boulders block at their bases and leave the ground above them open', () => {
  const { arena } = Battle.create({ mode: 'frontier' });
  const boulders = arena.obstacles.filter(obstacle => obstacle.type === 'boulder');
  assert.equal(boulders.length, 3);
  for (const boulder of boulders) {
    const clearance = boulder.radius + 22;
    const left = { x: boulder.x - clearance, y: boulder.footprint.y };
    const right = { x: boulder.x + clearance, y: boulder.footprint.y };
    assert.equal(Frontier.canFight(left, right), false);
    const blocked = Frontier.travel(left, right.x, right.y, false);
    assert.ok(blocked.x <= boulder.x - boulder.radius - 11);
    const lane = boulder.y - boulder.radius * .56;
    const above = Frontier.travel(left, left.x, lane, false);
    assert.deepEqual(above, { x: left.x, y: lane });
    assert.deepEqual(Frontier.travel(above, right.x, lane, false), { x: right.x, y: lane });

    const approach = Frontier.travel({ x: boulder.x, y: lane }, boulder.x, boulder.footprint.y, false);
    assert.ok(approach.y > lane && approach.y < boulder.footprint.y);
  }
  for (const road of arena.roads) assert.equal(Frontier.canFight(road.a, road.b), true);
});

test('the rider crosses the clear lane just above the central boulder with horizontal input alone', () => {
  const { state, hero } = mountedFrontier();
  const boulder = state.arena.obstacles.filter(obstacle => obstacle.type === 'boulder')[1];
  const lane = boulder.y - boulder.radius * .56;
  Object.assign(hero, { x: boulder.x - boulder.radius - 27, y: lane });
  step(state, .42, { x: 1 });
  assert.ok(hero.x > boulder.x + boulder.radius);
  assert.equal(hero.y, lane);
  assert.equal(Battle.isMounted(state), true);
});

test('a squad dispatched from the east junction to the neutral lookout follows the northwestern branch', () => {
  const state = freezeFrontier();
  const soldier = state.units[1];
  const east = state.arena.roads.find(road => road.main).b;
  const { supplyPost } = state.arena.camps.at(-1);
  const lookout = state.frontier.points[supplyPost];
  Object.assign(soldier, { x: east.x, y: east.y, post: supplyPost, action: null });
  assert.equal(Frontier.onRoad(soldier, lookout), false);
  let arrived = false;
  for (let i = 0; i < 36 * 60; i++) {
    Battle.step(state, 1 / 60);
    if (Frontier.inPost(lookout, soldier)) {
      arrived = true;
      break;
    }
  }
  assert.equal(arrived, true);
});

test('the commander finisher damages a gate without launching or moving it', () => {
  const state = freezeFrontier();
  const gate = state.units[state.frontier.armies.enemy.gate];
  const hero = Battle.player(state);
  const { x, y } = gate;
  Object.assign(hero, { x: x - 110, y, facing: 1, action: null, combo: { stage: 5, left: 1 } });
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, .55);
  assert.ok(gate.hp < gate.maxHp);
  assert.deepEqual([gate.x, gate.y, gate.reaction], [x, y, null]);
});

test('isolated flags can be captured but only the home base supplies grain', () => {
  const state = freezeFrontier();
  const [keep, first, second] = state.frontier.points;
  const hero = Battle.player(state);
  const red = state.units.filter(unit => unit.side === 'enemy');
  const third = state.units.find(unit => unit.side === 'third');
  const home = { x: third.x, y: third.y };
  Object.assign(hero, { x: keep.x, y: keep.y });
  Object.assign(red[0], { x: first.x, y: first.y });
  Object.assign(red[1], { x: second.x, y: second.y });
  step(state, 1);
  assert.equal(keep.owner, null);
  const before = keep.held;
  Object.assign(third, { x: keep.x + 57, y: keep.y });
  step(state, .8);
  assert.ok(keep.contested);
  assert.equal(keep.held, before);
  assert.equal(first.owner, 'enemy');
  assert.equal(second.owner, 'enemy');
  Object.assign(third, home);
  step(state, .6);
  assert.equal(keep.owner, 'ally');
  const { ally, enemy } = state.frontier.armies;
  const beforeAlly = ally.grain;
  const beforeEnemy = enemy.grain;
  step(state, 1);
  assert.ok(Math.abs(ally.grain - beforeAlly - 1) < .001);
  assert.ok(Math.abs(enemy.grain - beforeEnemy - 1) < .001);

  Object.assign(third, { x: keep.x + 57, y: keep.y });
  const heldGrain = ally.grain;
  step(state, .5);
  assert.ok(Math.abs(ally.grain - heldGrain - .5) < .001);
  assert.equal(keep.owner, 'ally');
});

test('a rider captures the depot from within its visible yard and cues once on takeover', () => {
  const { state, hero } = mountedFrontier();
  const post = state.frontier.points[hero.camp.supplyPost];
  Object.assign(hero, { x: post.x, y: post.y + post.halfDepth + 6 });
  step(state, 1.6);
  assert.equal(post.held, 0);
  assert.equal(post.owner, null);

  const corner = { x: post.x + post.halfWidth - 2, y: post.y + post.halfDepth - 2 };
  assert.equal(Frontier.inPost(post, corner), false);
  assert.ok(Frontier.postOutline(post).every(([x, y]) => Frontier.inPost(post, { x, y })));
  Object.assign(hero, { x: post.x, y: post.y + post.halfDepth - 3 });
  step(state, 1);
  assert.equal(post.claimant, 'ally');
  assert.equal(post.owner, null);
  const enemy = ridingTarget(state, 0, post.x + 55, post.y);
  const held = post.held;
  step(state, .75);
  assert.equal(post.contested, true);
  assert.equal(post.held, held);
  enemy.hp = 0;
  step(state, .53);
  assert.equal(post.owner, 'ally');
  assert.equal(post.claimant, null);
  const captures = state.effects.filter(effect => effect.cue === 'capture');
  assert.deepEqual(captures.map(({ name, side, cheered }) => [name, side, cheered]), [['白杨屯', 'ally', false]]);
  step(state, .6);
  assert.deepEqual(state.effects.filter(effect => effect.cue === 'capture').map(effect => effect.id),
    captures.map(effect => effect.id));
});

test('idle allies salute the capture and break off immediately when a hostile approaches', () => {
  const state = freezeFrontier();
  const post = state.frontier.points[state.arena.camps[0].supplyPost];
  const [hero, soldier, busy] = state.units.filter(unit => unit.side === 'ally' && !unit.structure);
  const enemy = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  Object.assign(hero, { x: post.x - 60, y: post.y });
  Object.assign(soldier, { x: post.x + 65, y: post.y, action: null, facing: -1 });
  Object.assign(busy, { x: post.x - 10, y: post.y });
  Object.assign(post, { claimant: 'ally', held: Frontier.CAPTURE_TIME - .01 });
  Battle.step(state, .02);
  assert.equal(post.owner, 'ally');
  assert.equal(state.effects.find(effect => effect.cue === 'capture').cheered, true);
  assert.ok(soldier.captureSalute);
  assert.equal(busy.captureSalute, undefined);
  assert.equal(hero.captureSalute, undefined);
  step(state, .50);
  assert.equal(soldier.facing, 1);
  assert.ok(soldier.captureSalute);

  Object.assign(enemy, { x: post.x + post.halfWidth + 22, y: post.y });
  Battle.step(state, .02);
  assert.equal(soldier.captureSalute, null);
  assert.ok(soldier.action || soldier.moving);
});

test('an allied capture cues its first visible grain receipt once, after any contest clears', () => {
  const state = freezeFrontier();
  const post = state.frontier.points[state.arena.camps[0].supplyPost];
  const hero = Battle.player(state);
  const enemy = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  const army = state.frontier.armies.ally;
  const receipts = () => state.effects.filter(effect => effect.cue === 'capture-supply');
  Object.assign(hero, { x: post.x, y: post.y });
  Object.assign(post, { claimant: 'ally', held: Frontier.CAPTURE_TIME - .01 });
  army.grain = 20.05;
  Battle.step(state, .02);
  assert.equal(post.owner, 'ally');
  assert.equal(post.awaitingSupply, true);
  assert.equal(receipts().length, 0);

  Object.assign(enemy, { x: post.x + 55, y: post.y });
  army.grain = 20.99;
  Battle.step(state, .05);
  assert.equal(Math.floor(army.grain), 21);
  assert.equal(receipts().length, 0);
  assert.equal(post.awaitingSupply, true);

  enemy.hp = 0;
  army.grain = 21.99;
  Battle.step(state, .05);
  assert.equal(Math.floor(army.grain), 22);
  assert.equal(receipts().length, 1);
  assert.equal(post.awaitingSupply, false);
  const cueId = state.cueId;
  step(state, 1);
  assert.equal(state.cueId, cueId);
});

test('雁回关 keeps fighting after four minutes and settles at fifteen by gate health', () => {
  const limit = 15 * 60;
  for (const [health, expected] of [
    [{ ally: 7, enemy: 10, third: 17, fourth: 21 }, 'fourth'],
    [{ ally: 14, enemy: 4, third: 10, fourth: 14 }, null],
  ]) {
    const state = freezeFrontier();
    for (const [side, hp] of Object.entries(health)) state.units[state.frontier.armies[side].gate].hp = hp;
    state.time = 4 * 60 - 1 / 60;
    step(state, 1 / 60);
    assert.equal(state.phase, 'fighting');

    // Frame additions may land slightly below the limit on the final tick.
    state.time = limit - 2 / 60 - 1e-9;
    step(state, 1 / 60);
    assert.equal(state.phase, 'fighting');
    step(state, 1 / 60);
    assert.equal(state.time, limit);
    assert.equal(state.winner, expected);
    assert.equal(state.phase, expected ? 'defeat' : 'draw');
  }
});

test('recruitment costs grain, spawns at the friendly gate and respects the army cap', () => {
  const state = freezeFrontier();
  const { ally } = state.frontier.armies;
  assert.equal(Battle.reinforce(state), true);
  assert.equal(ally.grain, 0);
  assert.equal(Frontier.soldierCount(state, 'ally'), 21);
  assert.equal(Battle.reinforce(state), false);
  const gate = state.units[ally.gate];
  assert.ok(state.units.slice(-3).every(unit => unit.side === 'ally' && Math.hypot(unit.x - gate.x, unit.y - gate.y) < 250));
  while (Frontier.soldierCount(state, 'ally') < 60) {
    state.time += 15;
    ally.grain = 48;
    assert.equal(Battle.reinforce(state), true);
  }
  assert.equal(Battle.count(state, 'ally'), 62);
  state.time += 15;
  assert.equal(Battle.reinforce(state), false);
  Battle.player(state).hp = 0;
  assert.equal(Battle.reinforce(state), false);
  state.units.at(-1).hp = 0;
  ally.grain = 4;
  assert.equal(Battle.reinforce(state), true);
  assert.equal(ally.grain, 0);
  assert.equal(Frontier.soldierCount(state, 'ally'), 60);
  gate.hp = 0;
  assert.equal(Battle.reinforce(state), false);
});

test('supply routes stop local receipts during a contest and stop downstream receipts on capture', () => {
  const state = freezeFrontier();
  for (const home of state.arena.camps) {
    const { points, armies } = state.frontier;
    for (const post of points) Object.assign(post, { owner: home.side, contested: false, claimant: null });
    const income = () => Number(Frontier.supplyIncome(home, points).toFixed(2));
    assert.equal(income(), 5.8);
    points[home.supplyPost].contested = true;
    assert.equal(income(), 4.7);
    points[home.supplyPost].owner = null;
    assert.equal(income(), 1);
    for (const post of points) post.owner = null;
    for (const index of [home.supplyPost, home.forwardPost, 0]) {
      Object.assign(points[index], { owner: home.side, contested: false });
    }
    assert.equal(income(), 4);
    armies[home.side].grain = 71.99;
    Frontier.tick(state, .1);
    assert.equal(armies[home.side].grain, 72);
  }
});

test('stock on hand sets the live recruitment interval for both manual and automatic orders', () => {
  for (const [stock, delay] of [[12, 9], [24, 7.08], [36, 5.16], [48, 3.24], [72, 3.24]]) {
    const state = freezeFrontier();
    const army = state.frontier.armies.enemy;
    army.recruitAt = 0;
    assert.ok(Battle.reinforce(state, 'enemy', true));
    army.grain = stock;
    state.time += delay - .001;
    assert.equal(Battle.reinforce(state, 'enemy'), false);
    assert.equal(army.grain, stock);
    state.time = army.lastRecruitTime + delay;
    assert.ok(Battle.reinforce(state, 'enemy', true));
    assert.equal(army.grain, stock - 12);
    assert.equal(Battle.reinforce(state, 'enemy'), false);
  }
});

test('fresh soldiers screen an outnumbered gate then resume their central assignment', () => {
  const state = freezeFrontier();
  const [home] = state.arena.camps;
  const raiders = state.units.filter(unit => unit.side === 'enemy' && !unit.structure).slice(0, 10);
  for (const unit of raiders) Object.assign(unit, { x: home.x + 150, y: home.y });
  Frontier.tick(state, 0);
  assert.ok(Battle.reinforce(state));
  const recruits = state.units.slice(-3);
  assert.ok(recruits.every(unit => unit.homeRelief && !unit.marchToPass && unit.post === 0));
  for (const unit of raiders) unit.hp = 0;
  Frontier.tick(state, 0);
  for (const unit of recruits) {
    Frontier.objective(state, unit);
    assert.equal(unit.homeRelief, false);
    assert.equal(unit.march.destination, 0);
  }
});

test('vulnerable gate, contested center, and adaptive recruit packages dynamically shift wave assignments', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .72 });
  Battle.begin(state);
  const [home] = state.arena.camps;
  const { armies, points } = state.frontier;
  state.frontier.passBattleStarted = true;
  points[0].owner = home.side;
  points[home.supplyPost].owner = home.side;
  points[home.forwardPost].owner = home.side;
  state.time = 10;
  armies.ally.decisionAt = state.time;
  Frontier.tick(state, 0);

  const secondary = armies.ally.secondaryAttackCamp;
  assert.ok(secondary);
  const gate = state.units[armies[secondary.side].gate];
  // Clear field enemies around secondary so nonlinear Execute dominates at 5% gate HP.
  for (const unit of state.units) if (!unit.structure && unit.side === secondary.side) unit.hp = 0;
  gate.hp = gate.maxHp * .05;
  state.time += 5;
  armies.ally.decisionAt = state.time;
  Frontier.tick(state, 0);
  assert.equal(armies.ally.attackCamp, secondary);
  assert.equal(armies.ally.topTarget, points.length + state.arena.camps.indexOf(secondary));

  // Hostile-captured contested center triggers high Defend + Entangle priority.
  gate.hp = gate.maxHp;
  points[0].owner = 'enemy';
  points[0].contested = true;
  for (const unit of state.units.filter(unit => unit.side === 'enemy' && Ecology.regular(unit)).slice(0, 6)) {
    unit.hp = unit.maxHp;
    Object.assign(unit, { x: points[0].x, y: points[0].y });
  }
  for (const unit of state.units.filter(unit => unit.side === 'ally' && Ecology.regular(unit)).slice(0, 5)) {
    Object.assign(unit, { x: points[0].x, y: points[0].y });
  }
  state.time += 5;
  armies.ally.decisionAt = state.time;
  Frontier.tick(state, 0);
  assert.equal(armies.ally.topTarget, 0);

  // Friendly archer ratio >= 0.26 guardrail enforces melee-heavy 破阵斩首组 package.
  for (const unit of state.units.filter(u => u.side === 'ally' && !u.structure && u.profile.weapon !== 'bow').slice(0, 8)) {
    unit.hp = 0;
  }
  state.time += 5;
  armies.ally.decisionAt = state.time;
  Frontier.tick(state, 0);
  assert.equal(armies.ally.recruitTemplate.key, 'breaker');
});

test('a destroyed gate removes its own garrison and the last standing gate wins', () => {
  const state = freezeFrontier();
  const { enemy, third, fourth } = state.frontier.armies;
  const gate = state.units[enemy.gate];
  const hero = Battle.player(state);
  Object.assign(hero, { x: gate.x + 95, y: gate.y, facing: -1, action: null });
  gate.hp = 1;
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, .35);
  assert.equal(gate.hp, 0);
  assert.equal(Battle.count(state, 'enemy'), 0);
  assert.equal(state.phase, 'fighting');
  state.units[third.gate].hp = 0;
  step(state, 1 / 60);
  assert.equal(state.phase, 'fighting');
  state.units[fourth.gate].hp = 0;
  step(state, 1 / 60);
  assert.equal(state.phase, 'victory');
  assert.equal(state.winner, 'ally');
});

test('雁回关 hands control to the infantry and resolves the surviving army after the player is eliminated', () => {
  const state = Battle.create({ mode: 'frontier' });
  Battle.begin(state);
  Battle.player(state).hp = 0;
  step(state, 1 / 60);
  assert.equal(Battle.player(state).side, 'ally');
  assert.ok(Battle.player(state).hp > 0);
  assert.notEqual(state.selected, 0);

  for (const unit of state.units) if (unit.side === 'ally') unit.hp = 0;
  step(state, 1 / 60);
  assert.equal(state.phase, 'fighting');
  assert.equal(state.winner, null);
  assert.equal(Battle.act(state, 'attack'), false);

  for (const unit of state.units) if (unit.side === 'enemy') unit.hp = 0;
  step(state, 1 / 60);
  assert.equal(state.phase, 'fighting');
  for (const unit of state.units) if (unit.side === 'third') unit.hp = 0;
  step(state, 1 / 60);
  assert.equal(state.phase, 'defeat');
  assert.equal(state.winner, 'fourth');
  const next = Battle.create({ mode: 'frontier' });
  assert.equal(next.phase, 'ready');
  assert.equal(next.winner, null);
  assert.deepEqual(next.arena.camps.map(({ side }) => Frontier.soldierCount(next, side)), [18, 18, 18, 18]);
});

test('the ford deploys every mode on dry sand and contains walking, dash and knockback at the bank', () => {
  for (const mode of ['battle', 'duel', 'dummy', 'commander']) {
    const state = Battle.create({ mode, arena: 'ford' });
    assert.equal(state.arena.id, 'ford');
    assert.ok(state.units.every(unit => onDrySand(unit, state.arena.field.outline)));
  }
  assert.equal(Battle.create({ arena: 'missing' }).arena.id, 'plain');

  const state = Battle.create({ arena: 'ford', mode: 'dummy' });
  const hero = Battle.player(state);
  const { outline } = state.arena.field;
  Battle.begin(state);
  Object.assign(hero, { x: 960, y: 474 });
  step(state, 1, { x: 1, y: 1 });
  assert.ok(hero.x > 1050 && hero.y < 480);
  assert.ok(onDrySand(hero, outline));
  assert.equal(Battle.act(state, 'dash', { x: 1, y: 1 }), true);
  step(state, .22);
  assert.ok(onDrySand(hero, outline));
  Object.assign(hero, { knockX: 640, knockY: 380 });
  step(state, .25);
  assert.ok(onDrySand(hero, outline));
});

test('the ford clips a horizontal lunge at the bank without changing its depth', () => {
  const state = Battle.create({ arena: 'ford', mode: 'dummy' });
  const hero = Battle.player(state);
  Object.assign(hero, { x: 1160, y: 435 });
  Battle.begin(state);
  assert.equal(Battle.act(state, 'skill', { x: 1, y: 1 }), true);
  const end = Battle.area(hero);
  const bankX = 1257 - 125 * (435 - 416) / (460 - 416);
  assert.ok(Math.abs(end.endX - bankX) < 1e-6);
  assert.equal(end.endY, 435);
  step(state, hero.action.left);
  assert.ok(Math.abs(hero.x - bankX) < 1e-6);
  assert.equal(hero.y, 435);
  assert.ok(onDrySand(hero, state.arena.field.outline));
});

test('a removed raid mode falls back to the default 2v2 battle', () => {
  const state = Battle.create({ mode: 'raid' });
  assert.equal(state.mode, 'battle');
  assert.equal(state.arena.id, 'plain');
  assert.equal(Battle.count(state, 'ally'), 2);
  assert.equal(Battle.count(state, 'enemy'), 2);
});

test('the commander carries one dose, bandages for 1.2 seconds at a slow walk, and caps the heal at full health', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .5 });
  const hero = Battle.player(state);
  const [pass] = state.frontier.points;
  Object.assign(hero, { x: pass.x, y: pass.y });
  const startX = hero.x;
  assert.equal(hero.medicine.carried, true);
  assert.equal(Battle.bandage(state), false);
  Battle.begin(state);
  assert.equal(Battle.bandage(state), false);
  hero.hp = 720;
  assert.equal(Battle.bandage(state), true);
  assert.equal(Battle.bandage(state), false);
  step(state, 1, { x: 1 });
  assert.ok(Math.abs(hero.x - startX - hero.profile.speed * .40) < 1e-8);
  assert.equal(hero.hp, 720);
  assert.equal(hero.medicine.carried, true);
  step(state, .2);
  assert.equal(hero.hp, 1170);
  assert.equal(hero.medicine.carried, false);
  assert.equal(Battle.bandage(state), false);
  assert.ok(state.effects.some(effect => effect.type === 'number' && effect.amount === 450));

  hero.hp = 1750;
  hero.medicine.carried = true;
  assert.equal(Battle.bandage(state), true);
  step(state, 1.2);
  assert.equal(hero.hp, hero.maxHp);
  assert.ok(state.effects.some(effect => effect.type === 'number' && effect.amount === 50));
});

test('a hit on the last bandage frame and starting an action cancel treatment without spending the dose', () => {
  const state = freezeFrontier();
  const hero = Battle.player(state);
  const [pass] = state.frontier.points;
  Object.assign(hero, { x: pass.x, y: pass.y, hp: 1000, action: null });
  for (const kind of ['attack', 'skill', 'dash', 'jump']) {
    assert.equal(Battle.bandage(state), true);
    assert.equal(Battle.act(state, kind), true);
    assert.equal(hero.medicine.bandageLeft, 0);
    assert.equal(hero.medicine.carried, true);
    step(state, 1.5);
    assert.equal(hero.hp, 1000);
  }
  Object.assign(hero, { x: pass.x, y: pass.y });
  const attacker = state.units.find(unit => unit.side === 'enemy' && unit.profile.weapon === 'spear');
  assert.equal(Battle.bandage(state), true);
  step(state, 71 / 60);
  Object.assign(attacker, { x: hero.x + 72, y: hero.y, facing: -1,
    action: { kind: 'attack', attackStage: 1, x: hero.x + 72, y: hero.y, dx: -1, dy: 0,
      windup: .2, left: 1 / 60, recovery: .16, hit: false } });
  step(state, 1 / 60);
  assert.equal(hero.hp, 938);
  assert.equal(hero.medicine.bandageLeft, 0);
  assert.equal(hero.medicine.carried, true);
});

test('frontier medicine is picked up at safe owned posts and restocks per post across changes of ownership', () => {
  const state = freezeFrontier();
  const hero = Battle.player(state);
  const post = state.frontier.points[hero.camp.supplyPost];
  const other = state.frontier.points[hero.camp.forwardPost];
  const enemy = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  const home = { x: enemy.x, y: enemy.y };
  Object.assign(hero, { x: post.x, y: post.y, action: null });
  hero.medicine.carried = false;
  step(state, 1);
  assert.equal(hero.medicine.carried, false);
  Object.assign(enemy, { x: post.x + 70, y: post.y });
  step(state, .6);
  assert.equal(hero.medicine.carried, false);
  Object.assign(enemy, home);
  step(state, .5);
  assert.equal(post.owner, 'ally');
  assert.equal(hero.medicine.carried, true);
  const restockAt = post.medicineRestockAt;
  assert.ok(Math.abs(restockAt - state.time - 120) < .05);
  assert.equal(other.medicineRestockAt, 0);

  hero.medicine.carried = false;
  hero.x = post.x - post.halfWidth - 50;
  Object.assign(enemy, { x: post.x + 70, y: post.y });
  step(state, 1.5);
  assert.equal(post.owner, 'enemy');
  Object.assign(enemy, home);
  hero.x = post.x;
  step(state, 1.5);
  assert.equal(post.owner, 'ally');
  assert.equal(post.medicineRestockAt, restockAt);
  assert.equal(hero.medicine.carried, false);
  state.time = restockAt - 2 / 60;
  step(state, 1 / 60);
  assert.equal(hero.medicine.carried, false);
  step(state, 1 / 60);
  assert.equal(hero.medicine.carried, true);

  hero.hp = 0;
  step(state, 1 / 60);
  assert.notEqual(Battle.player(state), hero);
  assert.equal(Battle.bandage(state), false);
});

test('the southwest aid tent is reachable and resets its two-second wait when the commander moves or attacks', () => {
  const state = freezeFrontier();
  const hero = Battle.player(state);
  const tent = state.arena.aidStation;
  assert.deepEqual(Frontier.travel(hero, tent.x, tent.y), { x: tent.x, y: tent.y });
  Object.assign(hero, { x: tent.x, y: tent.y, action: null, hp: 360 });
  hero.medicine.carried = false;
  step(state, 1);
  step(state, 1 / 60, { x: 1 });
  assert.equal(hero.medicine.campTime, 0);
  step(state, 1);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(hero.medicine.campTime, 0);
  while (hero.action) step(state, 1 / 60);
  step(state, 1.9);
  assert.equal(hero.hp, 360);
  assert.equal(hero.medicine.carried, false);
  step(state, 1.1);
  assert.equal(hero.medicine.carried, true);
  assert.ok(hero.hp >= 540 && hero.hp <= 543);
  step(state, 7);
  assert.equal(hero.hp, hero.maxHp);
});

test('medicine is unavailable while mounted and in modes outside frontier', () => {
  const { state, hero } = mountedFrontier();
  hero.hp = 900;
  assert.equal(Battle.bandage(state), false);
  assert.equal(Battle.toggleMount(state), true);
  assert.equal(Battle.bandage(state), true);
  for (const mode of ['battle', 'duel', 'commander', 'dummy']) {
    const other = Battle.create({ mode, player: 'commander' });
    Battle.begin(other);
    Battle.player(other).hp -= 100;
    assert.equal(Battle.bandage(other), false);
  }
});

test('dummy practice supports repeated full commander combos against one stationary target', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const [hero, dummy] = state.units;
  assert.equal(hero.profile.role, 'commander');
  assert.ok(dummy.dummy);
  const anchor = [dummy.x, dummy.y];
  hero.x = dummy.x - 100;
  dummy.hp = 100;
  Battle.begin(state);
  const releases = new Map();
  for (let frame = 0; frame < 360; frame++) {
    Battle.step(state, 1 / 60, { attack: true });
    for (const effect of impacts(state)) {
      if (effect.hits) releases.set(effect.id, effect);
    }
  }
  const hits = [...releases.values()];
  assert.deepEqual(hits.slice(0, 10).map(hit => hit.attackStage), [1, 2, 3, 4, 5, 1, 2, 3, 4, 5]);
  assert.deepEqual(hits.slice(0, 5).map(hit => hit.contacts[0].amount), [49, 68, 83, 186, 74]);
  assert.ok(dummy.hp > 100);
  assert.equal(state.phase, 'fighting');
  assert.deepEqual([dummy.x, dummy.y], anchor);
});

test('holding 摇枪花 walks at reduced speed without turning and hits once per revolution', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const [hero, dummy] = state.units;
  Battle.begin(state);
  dummy.x = hero.x + 90;
  const startX = hero.x;
  const startY = hero.y;
  const held = { flourish: true };
  const { damage, moveScale } = hero.profile.flourish;
  Battle.setFlourish(state, true);
  Battle.turn(state, -1);
  step(state, .05, { ...held, x: -1 });
  assert.equal(hero.facing, 1);
  assert.ok(Math.abs(hero.x - (startX - hero.profile.speed * moveScale * .05)) < .001);
  step(state, .05, { ...held, y: 1 });
  assert.ok(Math.abs(hero.y - (startY + hero.profile.speed * moveScale * .05)) < .001);
  assert.equal(dummy.hp, dummy.maxHp);
  step(state, .75, held);
  assert.equal(dummy.hp, dummy.maxHp - 2 * damage);
  assert.equal(dummy.stagger, 0);
  assert.equal(dummy.reaction, null);
  step(state, 4.2, held);
  assert.ok(hero.flourish);
  assert.equal(dummy.hp, dummy.maxHp - 12 * damage);
  assert.equal(Battle.act(state, 'attack'), false);
  Battle.setFlourish(state, false);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(hero.action.attackStage, 1);
});

function incomingStrike({ behind = false, depth = 0, distance = 82, kind = 'attack', stage = 1, soldier = 1 } = {}) {
  const state = Battle.create({ mode: 'commander' });
  Battle.begin(state);
  const [hero] = state.units;
  for (const enemy of state.units.slice(1)) enemy.action = { hit: true, left: 100 };
  const source = state.units[soldier];
  const dx = behind ? 1 : -1;
  source.x = hero.x - dx * distance;
  source.y = hero.y + depth;
  source.action = { kind, attackStage: kind === 'skill' ? 0 : stage, dx, dy: 0,
    x: source.x, y: source.y, windup: .2, recovery: .2, left: 0, hit: false };
  step(state, 1 / 60, { flourish: true });
  return { state, hero, contact: impacts(state).find(effect => effect.source === soldier).contacts[0] };
}

test('摇枪花 blocks frontal ordinary strikes without taking damage and leaves the flanks open', () => {
  for (const attack of [{}, { stage: 2 }, { soldier: 2 }, { soldier: 2, stage: 2 }]) {
    const { hero, contact } = incomingStrike(attack);
    assert.equal(hero.hp, hero.maxHp);
    assert.equal(hero.stagger, 0);
    assert.equal(hero.knockX, 0);
    assert.ok(hero.flourish);
    assert.equal(contact.flourishBlock, true);
    assert.equal(contact.amount, 0);
  }
  for (const attack of [{ behind: true }, { depth: 27, distance: 12 }]) {
    const { hero, contact } = incomingStrike(attack);
    assert.equal(hero.hp, hero.maxHp - 62);
    assert.equal(contact.guarded, false);
  }
});

test('heavy attacks break 摇枪花 and a held key resumes only after the stagger', () => {
  for (const attack of [{ stage: 3 }, { kind: 'skill' }, { kind: 'skill', soldier: 2 }]) {
    const { state, hero, contact } = incomingStrike(attack);
    assert.ok(hero.hp < hero.maxHp);
    assert.ok(hero.stagger >= .34);
    assert.equal(hero.flourish, null);
    assert.equal(contact.guarded, false);
    step(state, .15, { flourish: true });
    assert.equal(hero.flourish, null);
    step(state, .5, { flourish: true });
    assert.ok(hero.flourish);
    Battle.clearInput(state);
    assert.equal(hero.flourish, null);
    assert.equal(Battle.act(state, 'dash'), true);
  }
});

test('摇枪花 requires a grounded white-robed commander and never starts after input is released', () => {
  const ordinary = Battle.create();
  Battle.begin(ordinary);
  step(ordinary, .5, { flourish: true });
  assert.equal(Battle.player(ordinary).flourish, null);

  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const hero = Battle.player(state);
  step(state, .5, { flourish: true });
  assert.equal(hero.flourish, null);
  Battle.begin(state);
  assert.equal(Battle.act(state, 'jump'), true);
  step(state, .2, { flourish: true });
  assert.equal(hero.flourish, null);
  step(state, .5);
  assert.equal(hero.flourish, null);
  step(state, 1 / 60, { flourish: true });
  assert.ok(hero.flourish);
  step(state, 1 / 60);
  assert.equal(hero.flourish, null);
  assert.equal(Battle.act(state, 'skill'), true);
});

test('the commander can jump, dive on an air attack, and hit only on landing', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const [hero, dummy] = state.units;
  hero.x = dummy.x - 110;
  hero.combo = { stage: 3, left: .30 };
  assert.equal(Battle.act(state, 'jump'), false);
  Battle.begin(state);
  assert.equal(Battle.act(state, 'jump'), true);
  assert.equal(hero.combo, null);
  assert.equal(Battle.act(state, 'jump'), false);
  assert.equal(Battle.act(state, 'dash'), false);
  step(state, .20, { attack: true });
  assert.equal(hero.action, null);
  const height = Battle.jumpHeight(hero.jump);
  assert.ok(height > 40);

  const hp = dummy.hp;
  assert.equal(Battle.act(state, 'attack'), true);
  assert.ok(hero.action.aerial);
  assert.ok(hero.action.windup < .23);
  assert.equal(Battle.jumpHeight(hero.jump), height);
  const x = hero.x;
  step(state, .07, { x: -1 });
  assert.ok(Battle.jumpHeight(hero.jump) < height);
  assert.equal(dummy.hp, hp);
  assert.equal(hero.x, x);
  assert.equal(hero.action.dx, 1);
  while (!hero.action.hit) Battle.step(state, 1 / 60);
  const [landing] = impacts(state);
  assert.equal(hero.jump, null);
  assert.equal(Battle.jumpHeight(hero.jump), 0);
  assert.equal(landing.shape.name, '空中下劈');
  assert.equal(landing.hits, 1);
  assert.equal(dummy.hp, hp - landing.shape.damage);
  step(state, .33);
  assert.equal(dummy.hp, hp - landing.shape.damage);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(hero.action.attackStage, 1);
});

test('a commander attack on the same frame as takeoff rises and hits on landing', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const [hero, dummy] = state.units;
  hero.x = dummy.x + 110;
  const x = hero.x;
  const hp = dummy.hp;
  Battle.begin(state);

  assert.equal(Battle.act(state, 'jump', { x: -1 }), true);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.ok(hero.action.aerial);
  assert.equal(Battle.jumpHeight(hero.jump), 0);

  step(state, .05);
  assert.ok(Battle.jumpHeight(hero.jump) > 15);
  assert.ok(hero.x < x);
  assert.equal(dummy.hp, hp);
  assert.deepEqual(impacts(state), []);

  step(state, .08);
  assert.equal(hero.jump, null);
  const [landing] = impacts(state);
  assert.equal(landing.shape.name, '空中下劈');
  assert.equal(dummy.hp, hp - landing.shape.damage);
});

test('a moving jump carries its direction into the dive and strikes from the landing point', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const [hero, dummy] = state.units;
  hero.x = dummy.x - 190;
  hero.y = dummy.y - 30;
  const hp = dummy.hp;
  const dt = 1 / 60;
  Battle.begin(state);
  Battle.act(state, 'jump');
  step(state, .10, { x: 1, y: 1 });
  const before = { x: hero.x, y: hero.y };
  const runSpeed = hero.profile.speed * .72 / Math.SQRT2;
  assert.equal(Battle.act(state, 'attack', { x: -1, y: -1 }), true);
  assert.ok(dummy.x - before.x > Battle.area(hero).range);

  Battle.step(state, dt, { x: -1, y: -1 });
  const firstStride = hero.x - before.x;
  assert.ok(Math.abs(firstStride / dt - runSpeed) < .5);
  assert.ok(hero.y > before.y);
  assert.equal(dummy.hp, hp);
  assert.equal(hero.action.dx, 1);

  step(state, .10, { x: -1, y: -1 });
  const nearLanding = hero.x;
  Battle.step(state, dt, { x: -1, y: -1 });
  assert.ok(hero.x > nearLanding && hero.x - nearLanding < firstStride);
  step(state, .10, { x: -1, y: -1 });
  const [landing] = impacts(state);
  assert.equal(hero.jump, null);
  assert.deepEqual([landing.x, landing.y], [hero.x, hero.y]);
  assert.equal(dummy.hp, hp - landing.shape.damage);
  assert.ok(hero.x > before.x && hero.y > before.y);
});

test('the commander can steer a normal jump and land without striking', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const hero = Battle.player(state);
  Battle.begin(state);
  const x = hero.x;
  assert.equal(Battle.act(state, 'jump'), true);
  step(state, .22, { x: -1 });
  assert.ok(hero.x < x);
  assert.ok(Battle.jumpHeight(hero.jump) > 0);
  step(state, .40);
  assert.equal(hero.jump, null);
  assert.equal(hero.action, null);
  assert.deepEqual(impacts(state), []);

  const spearman = Battle.create({ mode: 'dummy' });
  Battle.begin(spearman);
  assert.equal(Battle.act(spearman, 'jump'), false);
  assert.equal(Battle.act(spearman, 'dash'), true);
});

test('the commander can adjust depth during an attack while the strike stays horizontal', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander' });
  const [hero, dummy] = state.units;
  hero.x = dummy.x - 120;
  hero.y = dummy.y - 59;
  const start = { x: hero.x, y: hero.y };
  Battle.begin(state);
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, .05, { x: 1 });
  assert.ok(hero.x < start.x + 1);
  assert.equal(hero.y, start.y);
  assert.equal(hero.moving, false);

  step(state, .10, { x: 1, y: 1 });
  assert.ok(hero.y > start.y + 10 && hero.y < start.y + 12);
  assert.equal(hero.action.hit, false);
  assert.equal(hero.action.y, hero.y);
  assert.ok(hero.moving);
  step(state, hero.action.left, { x: 1, y: 1 });
  const [impact] = impacts(state);
  assert.deepEqual([impact.x, impact.y, impact.dx, impact.dy, impact.hits], [hero.x, hero.y, 1, 0, 1]);
  assert.ok(Math.abs(impact.x - start.x - 12) < 1e-6);

  step(state, .05, { x: -1, y: -1 });
  assert.ok(hero.y < impact.y - 5);
  assert.equal(hero.x, impact.x);
  assert.equal(hero.action.hit, true);
  assert.equal(hero.action.dx, 1);
  assert.equal(hero.facing, -1);
});

test('the commander stops at a sloped bank during an attack without drifting sideways', () => {
  const state = Battle.create({ mode: 'dummy', player: 'commander', arena: 'ford' });
  const hero = Battle.player(state);
  Object.assign(hero, { x: 1050, y: 480, combo: { stage: 2, left: .30 } });
  Battle.begin(state);
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, .10, { y: 1 });
  assert.equal(hero.x, 1050);
  assert.ok(Math.abs(hero.y - (496 - 36 * (1050 - 1001) / (1132 - 1001))) < 1e-6);
  assert.ok(onDrySand(hero, state.arena.field.outline));
});

test('the commander buffers the spin into a forward landing strike and launches enemies with the last sweep', () => {
  const state = Battle.create({ mode: 'commander' });
  Battle.begin(state);
  const hero = Battle.player(state);
  const soldiers = state.units.slice(1);
  assert.equal(soldiers.length, 6);
  for (const soldier of soldiers) soldier.stagger = 10;
  soldiers[0].hp = soldiers[0].maxHp = 1000;
  soldiers[0].y = hero.y;
  soldiers[1].y = hero.y + 35;
  soldiers[1].guard = 10;
  Object.assign(soldiers[2], { x: 750, y: 365 });
  Object.assign(soldiers[3], { x: 795, y: 540 });
  Object.assign(soldiers[4], { x: 814, y: 380 });
  soldiers[5].x = hero.x - 70;
  soldiers[5].y = hero.y;
  const releases = [];
  let fourthStart;
  let thirdHit;
  Battle.act(state, 'attack', { x: 1, y: 0 });
  for (let i = 0; i < 180; i++) {
    if (hero.action && hero.action.attackStage < 5) Battle.act(state, 'attack', { x: 1, y: 0 });
    Battle.step(state, 1 / 60);
    if (hero.action?.attackStage === 4 && fourthStart === undefined) fourthStart = state.time;
    for (const effect of impacts(state)) {
      if (effect.source !== hero.index || releases.includes(effect)) continue;
      releases.push(effect);
      if (effect.attackStage === 3) thirdHit = state.time;
      if (effect.attackStage === 4) assert.ok(soldiers.every(soldier => !soldier.reaction?.lift));
    }
    if (releases.length === 5) break;
  }
  assert.deepEqual(releases.map(e => e.attackStage), [1, 2, 3, 4, 5]);
  assert.deepEqual(releases.map(e => e.shape.name), ['踏步斜扫', '贴地回枪', '回身旋扫', '腾空砸地', '踏地横抡']);
  const hits = (stage, soldier) => releases[stage - 1].contacts.some(c => c.target === soldier.index);
  assert.ok(hits(1, soldiers[0]) && !hits(1, soldiers[3]));
  assert.ok(!hits(1, soldiers[4]) && hits(2, soldiers[4]));
  assert.ok(!hits(2, soldiers[2]) && hits(3, soldiers[2]));
  assert.ok(fourthStart - thirdHit > 0 && fourthStart - thirdHit < .10);
  assert.ok(releases[3].shape.slam && hits(4, soldiers[1]));
  assert.ok(releases[3].x > releases[2].x + 40);
  assert.equal(releases[4].x, releases[3].x);
  assert.ok(hits(5, soldiers[0]));
  for (const soldier of [soldiers[3], soldiers[5]]) {
    assert.equal(soldier.hp, soldier.maxHp);
  }
  assert.ok(releases[4].shape.finisher);
  assert.equal(soldiers[1].reaction.lift, undefined);
  const struck = soldiers[0];
  const contactX = struck.x;
  step(state, .25);
  assert.ok(struck.x > contactX + 28);
  assert.ok(Battle.airHeight(struck.reaction) > 30);
  step(state, .30);
  assert.equal(Battle.airHeight(struck.reaction), 0);
});

test('player attacks and skills keep their horizontal facing without tracking a target behind them', () => {
  for (const role of ['spear', 'shield', 'commander']) {
    for (const kind of role === 'commander' ? ['attack'] : ['attack', 'skill']) {
      const state = Battle.create({ mode: 'dummy', player: role });
      const [source, dummy] = state.units;
      source.x = dummy.x + 100;
      Battle.begin(state);
      step(state, .05, { y: -1 });
      assert.equal(Battle.act(state, kind, { y: -1 }), true);
      assert.deepEqual([source.action.dx, source.action.dy], [1, 0]);
      step(state, source.action.left, { y: 1 });
      assert.equal(impacts(state)[0].hits, 0);
      assert.equal(dummy.hp, dummy.maxHp);
    }
  }
});

test('横扫千军 sweeps the entire near rank and only the delayed wave hits the far rank', () => {
  const state = Battle.create({ mode: 'commander' });
  const [hero, ...soldiers] = state.units;
  const lineup = [[748, 380], [780, 435], [735, 499], [891, 405], [920, 479], [533, 430]];
  soldiers.forEach((soldier, index) => {
    const [x, y] = lineup[index];
    Object.assign(soldier, { x, y, hp: 650, stagger: 5 });
  });
  soldiers[1].guard = 5;
  const [near, guarding, flank, far, farFlank, behind] = soldiers;
  const startX = hero.x;
  Battle.begin(state);
  assert.equal(Battle.act(state, 'skill', { x: 1 }), true);
  assert.equal(Battle.act(state, 'skill'), false);
  while (!hero.action.hit) Battle.step(state, 1 / 60, { x: -1 });
  const [blade] = impacts(state);
  assert.equal(blade.shape.type, 'commander_sweep');
  assert.ok(Math.abs(blade.x - startX - 26) < 1e-6);
  assert.equal(blade.dx, 1);
  assert.deepEqual(blade.contacts.map(({ target }) => target), [near.index, guarding.index, flank.index]);
  assert.equal(near.hp, 440);
  assert.equal(guarding.hp, 545);
  assert.ok(guarding.reaction.lift > 0 && guarding.reaction.lift < near.reaction.lift);
  assert.equal(far.hp, 650);
  assert.equal(farFlank.hp, 650);

  // Even if a launched soldier enters the wave's outer zone, it is already hit.
  Object.assign(near, { x: 861, y: 385, knockX: 0, knockY: 0 });
  step(state, .10);
  assert.equal(impacts(state).length, 1);
  assert.ok(Battle.airHeight(near.reaction) > 20);
  step(state, .08);
  const wave = impacts(state).find(effect => effect.shape.type === 'commander_wave');
  assert.deepEqual(wave.contacts.map(({ target }) => target), [far.index, farFlank.index]);
  assert.deepEqual([wave.x, wave.y, wave.dx], [blade.x, blade.y, blade.dx]);
  assert.equal(near.hp, 440);
  assert.equal(far.hp, 568);
  assert.equal(Battle.airHeight(far.reaction), 0);
  assert.ok(far.knockX > 0);
  assert.equal(behind.hp, 650);
  step(state, .65);
  assert.equal(far.hp, 568);
  assert.equal(Battle.act(state, 'skill'), false);
});

test('横扫千军 sends a leftward wave after a missed blade even when recovery is interrupted', () => {
  const state = Battle.create({ mode: 'commander' });
  const [hero, far, ...soldiers] = state.units;
  Object.assign(far, { x: 293, y: hero.y, hp: 650, stagger: 5 });
  for (const soldier of soldiers) soldier.stagger = 5;
  Battle.begin(state);
  assert.equal(Battle.act(state, 'skill', { x: -1 }), true);
  while (!hero.action.hit) Battle.step(state, 1 / 60);
  const [blade] = impacts(state);
  assert.equal(blade.hits, 0);
  hero.action = null;
  hero.x += 40;
  step(state, .19, { x: 1 });
  const wave = impacts(state).find(effect => effect.shape.type === 'commander_wave');
  assert.equal(wave.dx, -1);
  assert.equal(wave.x, blade.x);
  assert.deepEqual(wave.contacts.map(({ target }) => target), [far.index]);
  assert.equal(far.hp, 568);
});

test('ordinary strikes damage the commander without interrupting 横扫千军', () => {
  const state = Battle.create({ mode: 'commander' });
  const [hero, , shield] = state.units;
  Object.assign(shield, { x: hero.x + 68, y: hero.y });
  shield.action = { kind: 'attack', attackStage: 1, dx: -1, dy: 0, x: shield.x, y: shield.y,
    windup: .22, left: .01, recovery: .14, hit: false };
  Battle.begin(state);
  assert.equal(Battle.act(state, 'skill'), true);
  Battle.step(state, .02);
  assert.ok(hero.hp < hero.maxHp);
  assert.equal(hero.stagger, 0);
  assert.equal(hero.action.kind, 'skill');
  assert.equal(hero.action.hit, false);
});

test('a horizontal turn redirects the windup and a later turn redirects the buffered follow-up', () => {
  const { state, source } = place(0, [[2, 98, 0], [3, -98, 0]]);
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, .08, { x: -1, y: 1 });
  assert.deepEqual([source.action.dx, source.action.dy], [-1, 0]);
  assert.equal(Battle.act(state, 'attack', { x: -1 }), true);
  step(state, source.action.left);
  const first = impacts(state)[0];
  assert.deepEqual(first.contacts.map(contact => contact.target), [3]);
  Battle.turn(state, 1);
  assert.equal(source.action.dx, -1);
  step(state, source.action.left + .02);
  assert.equal(source.action.attackStage, 2);
  assert.deepEqual([source.action.dx, source.action.dy], [1, 0]);
  step(state, source.action.left);
  assert.deepEqual(impacts(state).at(-1).contacts.map(contact => contact.target), [2]);
});

test('both teams deploy mirrored spear and sword-and-shield profiles with full health and no opening cooldown', () => {
  const state = Battle.create();
  assert.equal(state.phase, 'ready');
  assert.deepEqual(state.units.map(unit => unit.side), ['ally', 'ally', 'enemy', 'enemy']);
  assert.deepEqual(state.units.map(unit => unit.profile.weapon), ['spear', 'shield', 'spear', 'shield']);
  assert.deepEqual(state.units.map(unit => unit.hp), [950, 1200, 950, 1200]);
  for (const [ally, enemy] of [[state.units[0], state.units[2]], [state.units[1], state.units[3]]]) {
    assert.equal(ally.profile, enemy.profile);
    assert.equal(ally.x + enemy.x, Battle.WIDTH);
    assert.equal(ally.y, enemy.y);
    assert.equal(ally.facing, -enemy.facing);
  }
  assert.equal(Battle.act(state, 'skill'), false);
  assert.equal(Battle.begin(state), true);
  assert.equal(Battle.begin(state), false);
  assert.ok(state.units.every(unit => unit.skillCooldown === 0 && unit.hp === unit.maxHp));
});

test('贯虹枪 telegraphs, lunges and hits multiple opponents in the corridor exactly once', () => {
  const { state, source } = place(0, [[2, 110, 0], [3, 230, 12]]);
  const start = source.x;
  const skill = source.profile.skill;
  assert.equal(Battle.act(state, 'skill', { x: 1 }), true);
  assert.equal(Battle.act(state, 'skill'), false);
  assert.equal(Battle.area(source).endX, start + skill.travel);
  step(state, .30);
  assert.equal(impacts(state).length, 0);
  assert.equal(source.x, start);
  assert.equal(state.units[2].hp, 950);
  step(state, .15);
  assert.equal(source.x, start + skill.travel);
  assert.deepEqual(state.units.slice(2).map(unit => unit.hp), [800, 1050]);
  assert.ok(state.units.slice(2).every(unit => unit.knockX > 240 && unit.hp > 0));
  const [impact] = impacts(state);
  assert.equal(impact.id, 1);
  assert.equal(impact.source, source.index);
  assert.equal(impact.kind, 'skill');
  assert.equal(impact.shape.type, 'lunge');
  assert.equal(impact.hits, 2);
  assert.deepEqual(impact.contacts.map(({ target, x, y, amount, guarded, reaction }) => ({ target, x, y, amount, guarded, reaction })), [
    { target: 2, x: start + 110, y: 410, amount: 150, guarded: false, reaction: 'recoil' },
    { target: 3, x: start + 230, y: 422, amount: 150, guarded: false, reaction: 'recoil' }
  ]);
  for (const contact of impact.contacts) {
    assert.ok(Math.abs(Math.hypot(contact.dx, contact.dy) - 1) < .001);
    const pose = state.units[contact.target].reaction;
    assert.equal(pose.kind, 'recoil');
    assert.deepEqual([pose.dx, pose.dy], [contact.dx, contact.dy]);
    assert.ok(pose.left > 0);
  }
  step(state, .30);
  assert.deepEqual(state.units.slice(2).map(unit => unit.hp), [800, 1050]);
  assert.equal(Battle.act(state, 'skill'), false);
});

test('贯虹枪 ignores vertical input, stops at a horizontal wall and can miss to the side', () => {
  const { state, source } = place(0, [[2, 185, -55]]);
  const start = { x: Battle.FIELD.right - 30, y: Battle.FIELD.bottom - 105 };
  Object.assign(source, start);
  assert.equal(Battle.act(state, 'skill', { x: 1, y: 1 }), true);
  const shape = Battle.area(source);
  assert.ok(Math.abs(shape.endX - (start.x + 30)) < .001);
  assert.equal(shape.endY, start.y);
  step(state, source.action.left);
  assert.ok(Math.abs(source.x - shape.endX) < .001);
  assert.ok(Math.abs(source.y - shape.endY) < .001);
  assert.equal(impacts(state)[0].hits, 0);
  assert.equal(impacts(state)[0].contacts.length, 0);
  assert.ok(source.action.left > source.profile.skill.recovery);

  const sideStep = place(0, [[2, 140, 55], [3, -86, 0]]);
  Battle.act(sideStep.state, 'skill', { x: 1 });
  step(sideStep.state, sideStep.source.action.left);
  assert.deepEqual(sideStep.state.units.slice(2).map(unit => unit.hp), [950, 1200]);
  assert.equal(impacts(sideStep.state)[0].hits, 0);
});

test('震岳盾 guards during its windup and staggers only enemies in the forward cone', () => {
  const { state, source } = place(1, [[2, 92, 0], [3, -120, 0]]);
  const spear = state.units[2];
  assert.equal(Battle.act(state, 'skill', { x: 1 }), true);
  assert.ok(source.guard > 1);
  spear.action = null;
  state.selected = 2;
  assert.equal(Battle.act(state, 'attack', { x: -1 }), true);
  step(state, .40);
  assert.equal(source.hp, 1200 - 31);
  assert.equal(impacts(state)[0].contacts[0].guarded, true);
  assert.equal(impacts(state)[0].contacts[0].reaction, 'guard');
  assert.equal(impacts(state)[0].kind, 'attack');
  assert.equal(Battle.act(state, 'skill', { x: -1 }), true);
  step(state, source.action.left);
  assert.equal(spear.hp, 950 - 102);
  assert.equal(spear.action, null);
  assert.ok(spear.stagger > .2);
  assert.equal(state.units[3].hp, 1200);
  assert.equal(state.units[3].stagger, 0);
  const bash = impacts(state).find(impact => impact.shape.type === 'shield_bash');
  assert.equal(bash.id, 2);
  assert.equal(bash.hits, 1);
  assert.equal(bash.contacts[0].reaction, 'stagger');
  assert.equal(spear.reaction.kind, 'stagger');
  assert.equal(Battle.act(state, 'dash', { x: -1 }), false);
});

test('same-frame lethal spear strikes can trade symmetrically and end in a draw', () => {
  const { state, source } = place(0, [[2, 210, 0]]);
  const opponent = state.units[2];
  state.units[1].hp = 0;
  state.units[3].hp = 0;
  source.hp = 20;
  opponent.hp = 20;
  opponent.action = null;
  assert.equal(Battle.act(state, 'skill', { x: 1 }), true);
  state.selected = 2;
  assert.equal(Battle.act(state, 'skill', { x: -1 }), true);
  step(state, .45);
  assert.equal(state.phase, 'draw');
  assert.deepEqual(impacts(state).map(impact => [impact.source, impact.hits]), [[0, 1], [2, 1]]);
});

test('switching and movement follow the chosen ally, including dash completion and fallen ally handover', () => {
  const state = Battle.create();
  assert.equal(Battle.select(state, 2), false);
  assert.equal(Battle.select(state, 1), true);
  Battle.begin(state);
  const source = Battle.player(state);
  const before = source.x;
  step(state, .10, { x: 1 });
  assert.ok(source.x > before);
  assert.equal(Battle.act(state, 'dash', { x: 1 }), true);
  assert.equal(Battle.act(state, 'skill'), false);
  assert.equal(Battle.select(state, 0), true);
  step(state, .30);
  assert.equal(source.dash, 0);
  state.units[0].hp = 0;
  step(state, .05);
  assert.equal(Battle.player(state), source);
  assert.equal(Battle.select(state, 0), false);
});

test('both mirrored AI roles land skills in a complete match and replay starts cleanly', () => {
  const matchLimit = 75;
  for (const fps of [20, 60]) {
    const state = Battle.create();
    Battle.begin(state);
    const sources = new Set();
    for (let i = 0; i < matchLimit * fps && state.phase === 'fighting'; i++) {
      Battle.step(state, 1 / fps, { auto: true });
      for (const impact of impacts(state)) if (impact.kind === 'skill' && impact.hits > 0) sources.add(impact.source);
    }
    assert.equal(state.phase, 'draw', `${fps} Hz units should act on mirrored inputs without a side going first`);
    assert.ok(state.time > 10 && state.time < matchLimit, `finished in ${state.time.toFixed(1)} seconds`);
    assert.deepEqual([...sources].sort(), [0, 1, 2, 3]);
  }

  const defeat = Battle.create();
  Battle.begin(defeat);
  for (const unit of defeat.units) if (unit.side === 'ally') unit.hp = 70;
  step(defeat, 45);
  assert.equal(defeat.phase, 'defeat');

  const restarted = Battle.create();
  assert.equal(restarted.phase, 'ready');
  assert.equal(restarted.selected, 0);
  assert.equal(restarted.time, 0);
  assert.deepEqual(restarted.effects, []);
  assert.ok(restarted.units.every(unit => unit.hp === unit.maxHp && unit.skillCooldown === 0));
});

test('AI infantry sidestep away from the wall after their attack sequence and reengage with an opener', () => {
  for (const opponent of ['spear', 'shield']) {
    const state = Battle.create({ mode: 'duel', opponent });
    const [fighter, rival] = state.units;
    const { field } = state.arena;
    const wall = opponent === 'spear' ? field.top : field.bottom;
    Object.assign(fighter, { x: 600, y: wall });
    Object.assign(rival, { x: 660, y: wall, skillCooldown: 10 });
    Battle.begin(state);

    const releases = new Map();
    for (let i = 0; i < 120 && (state.cueId === 0 || rival.action); i++) {
      Battle.step(state, 1 / 60);
      for (const impact of impacts(state)) releases.set(impact.id, impact);
    }
    const attacks = [...releases.values()];
    const expectedAttacks = opponent === 'shield'
      ? [[1, 'shield_bash', 1], [2, 'cleave', 1]]
      : [[1, 'pierce', 1], [2, 'cleave', 1], [3, 'cleave', 1]];
    assert.deepEqual(attacks.map(({ attackStage, shape, hits }) => [attackStage, shape.type, hits]), expectedAttacks);
    assert.equal(rival.action, null);
    if (opponent === 'spear') {
      assert.ok(attacks[2].contacts[0].x - fighter.x >= 30, 'the overhead chop should visibly push the fighter away');
    }
    const startY = rival.y;
    const startDistance = Math.hypot(fighter.x - rival.x, fighter.y - rival.y);
    step(state, .60);
    assert.equal(state.cueId, releases.size, `${opponent} should leave a gap after its attack sequence`);
    assert.ok(Math.abs(rival.y - startY) > 25, `${opponent} should step sideways into the arena`);
    assert.ok(Math.hypot(fighter.x - rival.x, fighter.y - rival.y) >= startDistance,
      `${opponent} should preserve its distance during the gap`);
    assert.ok(rival.dx * (fighter.x - rival.x) + rival.dy * (fighter.y - rival.y) > 0);

    for (let i = 0; i < 150 && !rival.action; i++) Battle.step(state, 1 / 60);
    assert.equal(rival.action?.attackStage, 1, `${opponent} should reengage from its opener`);
  }
});

test('AI shield infantry follow a missed shove with the sword even when their skill is ready', () => {
  const state = Battle.create({ mode: 'duel', opponent: 'shield' });
  const [fighter, rival] = state.units;
  Object.assign(fighter, { x: 600, y: 420 });
  Object.assign(rival, { x: 660, y: 420, skillCooldown: 10 });
  Battle.begin(state);
  step(state, 1 / 60);
  assert.equal(rival.action?.attackStage, 1);
  fighter.x = 545;
  rival.skillCooldown = 0;

  step(state, .50);
  assert.deepEqual(impacts(state).map(({ attackStage, hits }) => [attackStage, hits]), [[1, 0]]);
  assert.equal(rival.action?.kind, 'attack');
  assert.equal(rival.action?.attackStage, 2);
  step(state, rival.action.left);
  assert.deepEqual(impacts(state).map(({ attackStage, hits }) => [attackStage, hits]), [[2, 0]]);
});

test('only a legal late recovery press is buffered and the cue fires once when the skill actually starts', () => {
  const { state, source } = place(0, [[2, 92, 0]]);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  assert.equal(state.cueId, 1);
  assert.equal(Battle.act(state, 'skill', { x: -1 }), false);
  step(state, source.action.left + source.action.recovery - .09);
  assert.equal(Battle.act(state, 'skill', { x: -1 }), true);
  assert.equal(Battle.act(state, 'attack'), false);
  assert.equal(Battle.act(state, 'dash', { x: 1 }), false);
  assert.equal(state.cueId, 1);
  assert.equal(source.skillCooldown, 0);
  step(state, .13);
  assert.equal(source.action.kind, 'skill');
  assert.equal(source.action.dx, -1);
  assert.ok(source.skillCooldown > 0);
  assert.equal(state.buffered, null);
  assert.equal(state.cueId, 2);
  const [cue] = state.effects.filter(effect => effect.type === 'cue');
  assert.deepEqual([cue.cue, cue.source, cue.kind, cue.weapon, cue.shape.type], ['windup', 0, 'skill', 'spear', 'lunge']);
  step(state, .16);
  assert.equal(state.cueId, 2);
});

test('holding attack chains a straight poke, a wide sweep and a narrow overhead chop before restarting', () => {
  const { state, source } = place(0, [[2, 94, 0], [3, 76, 43]]);
  const releases = new Map();
  for (let i = 0; i < 120; i++) {
    Battle.step(state, 1 / 60, { attack: true, x: 1 });
    for (const impact of impacts(state)) releases.set(impact.id, impact);
    if (releases.size === 3 && !source.action) break;
  }
  const [poke, sweep, heavy] = releases.values();
  assert.deepEqual([...releases.values()].map(impact => [impact.attackStage, impact.shape.type, impact.contacts.map(contact => contact.target)]), [
    [1, 'pierce', [2]], [2, 'cleave', [2, 3]], [3, 'cleave', [2]]
  ]);
  assert.deepEqual([poke, sweep, heavy].map(impact => impact.contacts[0].amount), [62, 46, 78]);
  assert.ok(heavy.shape.range > sweep.shape.range && heavy.shape.knock > sweep.shape.knock);
  assert.ok(heavy.shape.angle < sweep.shape.angle);
  assert.deepEqual(state.units.slice(2).map(unit => unit.profile.hp - unit.hp), [186, 46]);
  assert.equal(Battle.act(state, 'attack'), false);
  step(state, .40, { attack: true });
  assert.equal(source.action.attackStage, 1);
});

test('the buffered overhead chop hits within its narrow arc and misses a target outside it', () => {
  const { state, source } = place(0, [[2, 120, 42], [3, 100, -91]]);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), false);
  step(state, source.action.left + source.action.recovery + .01);
  assert.equal(source.action.attackStage, 2);
  assert.equal(impacts(state)[0].hits, 0);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  step(state, source.action.left + source.action.recovery + .01);
  assert.equal(source.action.attackStage, 3);
  assert.equal(impacts(state)[0].hits, 0);
  step(state, source.action.left);
  assert.deepEqual(impacts(state)[0].contacts.map(contact => [contact.target, contact.amount]), [[2, 78]]);
});

test('waiting, using a skill or dashing resets the next spear attack to the opener', () => {
  for (const kind of [null, 'skill', 'dash']) {
    const { state, source } = place(0);
    Battle.act(state, 'attack');
    step(state, source.action.left + source.action.recovery + .01);
    assert.equal(source.combo.stage, 2);
    if (kind) {
      assert.equal(Battle.act(state, kind), true);
      assert.equal(source.combo, null);
    }
    step(state, 1);
    assert.equal(Battle.act(state, 'attack'), true);
    assert.equal(source.action.attackStage, 1);
  }
});

test('a shield bash interrupts a spear follow-up and drops its buffered finisher', () => {
  const { state, source } = place(0, [[3, 75, 0]]);
  state.units[3].action = null;
  state.selected = 3;
  assert.equal(Battle.act(state, 'skill', { x: -1 }), true);
  state.selected = 0;
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, source.action.left + source.action.recovery + .01);
  assert.equal(source.action.attackStage, 2);
  assert.equal(Battle.act(state, 'attack'), true);
  step(state, state.units[3].action.left);
  assert.ok(source.stagger > 0);
  assert.equal(source.action, null);
  assert.equal(source.combo, null);
  assert.equal(state.buffered, null);
  step(state, .35);
  assert.equal(Battle.act(state, 'attack'), true);
  assert.equal(source.action.attackStage, 1);
});

test('the basic shield shove interrupts a windup and locks the target for half a second', () => {
  const { state, source } = place(1, [[2, 79, 0], [3, 70, 55]]);
  const target = state.units[2];
  target.action = null;
  state.selected = target.index;
  assert.equal(Battle.act(state, 'skill', { x: -1 }), true);
  state.selected = source.index;
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  step(state, source.action.left);
  assert.deepEqual(impacts(state)[0].contacts.map(contact => [contact.target, contact.amount]), [[target.index, 28]]);
  assert.equal(target.action, null);
  assert.equal(target.stagger, .50);
  assert.equal(target.reaction.duration, .50);
  assert.equal(source.guard, 0);

  state.selected = target.index;
  assert.equal(Battle.act(state, 'dash'), false);
  step(state, .45, { x: 1 });
  assert.ok(target.stagger > 0);
  assert.equal(target.moving, false);
  step(state, .07);
  assert.equal(target.stagger, 0);
  assert.equal(Battle.act(state, 'dash'), true);
});

test('holding attack follows the shield shove with a wider sword chop before stagger ends', () => {
  const { state, source } = place(1, [[2, 82, 0], [3, 79, 43]]);
  const releases = new Map();
  for (let i = 0; i < 60 && releases.size < 2; i++) {
    Battle.step(state, 1 / 60, { attack: true, x: 1 });
    for (const impact of impacts(state)) releases.set(impact.id, impact);
  }
  assert.deepEqual([...releases.values()].map(({ attackStage, shape, contacts }) =>
    [attackStage, shape.type, contacts.map(contact => [contact.target, contact.amount])]), [
    [1, 'shield_bash', [[2, 28]]], [2, 'cleave', [[2, 56], [3, 56]]]
  ]);
  assert.ok(state.units[2].stagger > 0 && state.units[2].stagger < .20);
  assert.equal(state.units[3].stagger, 0);
  step(state, .25);
  assert.equal(source.combo, null);
  assert.equal(Battle.act(state, 'attack'), false);
});

test('a guarded shield shove does not stagger and one buffered press still follows with the sword', () => {
  const { state, source } = place(1, [[3, 80, 0]]);
  const target = state.units[3];
  target.guard = 1;
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  step(state, source.action.left);
  const [contact] = impacts(state)[0].contacts;
  assert.deepEqual([contact.guarded, contact.amount, target.stagger], [true, 14, 0]);
  step(state, source.action.left + .01);
  assert.equal(source.action.attackStage, 2);
  step(state, source.action.left);
  assert.equal(impacts(state).at(-1).contacts[0].amount, 28);
});

test('buffer clears on switching, being interrupted, losing focus, and reaching a terminal phase', () => {
  for (const clear of [
    ({ state }) => { Battle.select(state, 1); Battle.select(state, 0); },
    ({ source }) => { source.action = null; source.stagger = .32; },
    ({ state }) => Battle.clearInput(state),
    ({ state }) => { state.units[2].hp = state.units[3].hp = 0; }
  ]) {
    const setup = place(0);
    const { state, source } = setup;
    Battle.act(state, 'attack', { x: 1 });
    step(state, source.action.left + source.action.recovery - .09);
    assert.equal(Battle.act(state, 'skill'), true);
    clear(setup);
    step(state, .35);
    assert.equal(state.buffered, null);
    assert.equal(source.skillCooldown, 0);
  }
  assert.equal(Battle.create().buffered, null);
});

test('training deploys one chosen fighter per side and uses stable default classes', () => {
  const dummy = Battle.create({ mode: 'dummy', player: 'shield' });
  assert.equal(dummy.mode, 'dummy');
  assert.equal(dummy.units.length, 2);
  assert.equal(Battle.player(dummy).profile.weapon, 'shield');
  assert.equal(dummy.units[1].profile.name, '练习木桩');
  assert.equal(dummy.units[1].dummy, true);
  assert.equal(Battle.select(dummy, 1), false);

  const standard = Battle.create({ mode: 'duel' });
  const reversed = Battle.create({ mode: 'duel', player: 'shield', opponent: 'spear' });
  assert.equal(standard.mode, 'duel');
  assert.deepEqual(standard.units.map(unit => unit.profile.weapon), ['spear', 'shield']);
  assert.deepEqual(reversed.units.map(unit => unit.profile.weapon), ['shield', 'spear']);
  assert.ok(standard.units.every(unit => !unit.dummy));
});

test('both duel slots can choose an archer without changing the battle and commander lineups', () => {
  const options = { player: 'bow', opponent: 'bow' };
  const duel = Battle.create({ ...options, mode: 'duel' });
  assert.deepEqual(duel.units.map(unit => unit.profile.weapon), ['bow', 'bow']);
  for (const mode of ['battle', 'commander']) {
    const state = Battle.create({ ...options, mode });
    assert.ok(state.units.every(unit => unit.profile.weapon !== 'bow'));
  }
});

test('both duel arenas provide extra space to ride and charge beyond the original field', () => {
  for (const arena of ['plain', 'ford']) {
    const state = Battle.create({ mode: 'duel', arena, player: 'cavalry', opponent: 'spear' });
    const original = Battle.create({ mode: 'battle', arena }).arena;
    const { field, width } = state.arena;
    const right = field.right ?? Math.max(...field.outline.map(([x]) => x));
    const originalRight = original.field.right ?? Math.max(...original.field.outline.map(([x]) => x));
    const [rider, rival] = state.units;
    assert.ok(width > Battle.WIDTH);
    assert.ok(field.bottom - field.top > (original.field.bottom - original.field.top) * 1.35);
    assert.ok(right - originalRight > 300);
    assert.ok(Battle.begin(state));
    const chargeDepth = field.outline ? field.outline.find(([x]) => x === right)[1] : 430;
    Object.assign(rider, { x: originalRight - 80, y: chargeDepth });
    Object.assign(rival, { x: 700, y: 420, stagger: 3 });
    assert.ok(Battle.act(state, 'skill', { x: 1 }));
    step(state, .61);
    assert.ok(rider.x > originalRight + 180);

    Object.assign(rider, { x: width / 2, y: original.field.bottom - 30 });
    step(state, .25, { y: 1 });
    assert.ok(rider.y > original.field.bottom + 40);
  }
});

test('AI duels play both selected fighters through the result without accepting player input', () => {
  const loadout = { mode: 'duel', arena: 'ford', player: 'bow', opponent: 'shield' };
  const state = Battle.create(loadout);
  const [ally, enemy] = state.units;
  const initialX = [ally.x, enemy.x];
  assert.ok(Battle.begin(state, { aiDuel: true }));
  assert.equal(Battle.begin(state), false);
  assert.equal(state.aiDuel, true);
  assert.equal(Battle.select(state, ally.index), false);
  Battle.turn(state, -1);
  assert.equal(ally.facing, 1);
  for (const kind of ['attack', 'skill', 'dash']) assert.equal(Battle.act(state, kind, { x: -1 }), false);

  const input = { x: -1, y: 1, attack: true };
  step(state, .5, input);
  assert.ok(ally.x > initialX[0] && enemy.x < initialX[1]);
  step(state, 75, input);
  assert.ok(['victory', 'defeat', 'draw'].includes(state.phase));
  assert.ok(ally.hp < ally.maxHp && enemy.hp < enemy.maxHp);

  const manual = Battle.create(loadout);
  assert.ok(Battle.begin(manual));
  assert.equal(manual.aiDuel, false);
  assert.ok(Battle.act(manual, 'attack'));
});

test('three cavalry presets share a run-up and the same charge breaks, slows, or stops at the line', () => {
  const positions = units => units.map(({ x, y }) => [x, y]);
  const initialRiders = positions(Battle.create({ mode: 'charge' }).units.slice(0, 3));
  for (const [formation, result] of [['loose', 'broken'], ['shield', 'shielded'], ['spear', 'braced']]) {
    const state = Battle.create({ mode: 'charge', formation });
    const riders = state.units.slice(0, 3);
    const defenders = state.units.slice(5);
    assert.deepEqual(positions(riders), initialRiders);
    assert.equal(Battle.drillOrder(state, 'charge'), false);
    Battle.begin(state);
    assert.equal(Battle.drillOrder(state, 'follow'), false);
    assert.ok(Battle.drillOrder(state, 'charge'));
    step(state, .83);
    assert.ok(state.drill.speed >= ChargeDrill.IMPACT_SPEED);
    assert.equal(state.drill.contact, 0);
    if (formation === 'spear') assert.ok(defenders.every(unit => unit.brace === 1));
    step(state, 3);
    assert.equal(state.drill.stage, 'spent');
    assert.equal(state.drill.report[result], formation === 'loose' ? 6 : 3);
    assert.equal(state.drill.breach, formation === 'loose');
    assert.equal(Battle.drillOrder(state, 'follow'), formation === 'loose');
    if (formation === 'loose') {
      assert.ok(riders.every(unit => unit.x > ChargeDrill.LINE_X + 170));
      assert.ok(defenders.every(unit => unit.drillDisplaced));
    } else {
      assert.ok(riders.every(unit => unit.x < ChargeDrill.LINE_X));
      assert.ok(defenders.every(unit => !unit.drillDisplaced));
      assert.equal(riders.every(unit => unit.hp < unit.maxHp), formation === 'spear');
    }
    assert.ok(Battle.drillOrder(state, 'rally'));
    step(state, 5);
    assert.equal(state.drill.stage, 'idle');
    assert.deepEqual(positions(riders), initialRiders);
    assert.equal(state.drill.followed, formation === 'loose' ? 2 : 0);
    if (formation === 'loose') assert.ok(defenders.every(unit => unit.drillDisplaced));
    assert.ok(Battle.drillOrder(state, 'charge'));
    assert.equal(state.drill.attempt, 2);
    step(state, 4);
    if (formation !== 'loose') assert.equal(state.drill.report[result], 3);
  }
});

test('charge drill cavalry pushes friendly infantry aside while marching and charging', () => {
  for (const charging of [false, true]) {
    const speeds = [true, false].map(blocked => {
      const state = Battle.create({ mode: 'charge' });
      Battle.begin(state);
      const rider = state.units[0];
      const infantry = state.units[3];
      const { x, y } = rider;
      Object.assign(infantry, { x: x + 64, y: y + (blocked ? 0 : 135) });
      if (charging) Battle.drillOrder(state, 'charge');
      Battle.step(state, 1 / 20, { x: 1 });
      assert.ok(rider.x > x && rider.y === y);
      assert.equal(infantry.x, x + 64);
      assert.equal(infantry.y, y + (blocked ? 44 : 135));
      assert.equal(infantry.hp, infantry.maxHp);
      return { stride: rider.x - x, speed: rider.drillRun?.speed };
    });
    assert.deepEqual(speeds[0], speeds[1]);
  }
});

test('a second cavalry lane pushes an ally clear of the first lane', () => {
  const state = Battle.create({ mode: 'charge' });
  Battle.begin(state);
  const [lead, , flank, infantry] = state.units;
  const y = lead.y;
  Object.assign(infantry, { x: lead.x + 87, y });
  Battle.step(state, 1 / 60, { x: 1 });
  assert.ok(infantry.y > y && infantry.y < flank.y);
  step(state, .55, { x: 1 });
  assert.ok(infantry.y > flank.y + 43);
  assert.equal(lead.y, y);
});

test('cavalry drill limits fast steering and point-blank input only bumps infantry', () => {
  const state = Battle.create({ mode: 'charge', formation: 'loose' });
  Battle.begin(state);
  assert.ok(Battle.drillOrder(state, 'charge'));
  step(state, .30);
  const early = state.drill.speed;
  step(state, .53);
  assert.ok(early < ChargeDrill.IMPACT_SPEED && state.drill.speed > ChargeDrill.IMPACT_SPEED);
  step(state, .12, { x: -1 });
  assert.ok(state.units.slice(0, 3).every(rider => rider.dx > .99 && Math.abs(rider.dy) < .1));

  const close = Battle.create({ mode: 'charge', formation: 'loose' });
  Battle.begin(close);
  const lead = close.units[0];
  const center = close.units[6];
  step(close, 3.5, { x: 1 });
  assert.ok(center.x - lead.x < 93);
  assert.ok(Battle.drillOrder(close, 'charge'));
  step(close, 3);
  assert.ok(close.drill.report.short > 0);
  assert.equal(close.drill.report.broken, 0);
  assert.equal(close.drill.breach, false);
  assert.equal(center.drillDisplaced, undefined);
});

test('cavalry can break a braced spear unit from behind', () => {
  const state = Battle.create({ mode: 'charge', formation: 'spear' });
  Battle.begin(state);
  for (const rider of state.units.slice(0, 3)) {
    Object.assign(rider, { x: state.arena.field.right - 32, dx: -1, dy: 0, facing: -1 });
  }
  assert.ok(Battle.drillOrder(state, 'charge'));
  step(state, .8);
  assert.ok(state.units.slice(5).every(unit => unit.brace === 1));
  step(state, 3);
  assert.ok(state.drill.report.broken > 0);
  assert.equal(state.drill.report.braced, 0);
  assert.ok(state.units.slice(0, 3).every(unit => unit.hp === unit.maxHp));
});

test('a surviving shield soldier without adjacent guards cannot stall the cavalry', () => {
  const state = Battle.create({ mode: 'charge', formation: 'shield' });
  Battle.begin(state);
  const target = state.units[6];
  for (const defender of state.units.slice(5)) {
    if (defender !== target) defender.hp = 0;
  }
  assert.ok(Battle.drillOrder(state, 'charge'));
  step(state, 4);
  assert.equal(state.drill.report.shielded, 0);
  assert.equal(state.drill.report.broken, 1);
  assert.ok(target.drillDisplaced);
});

test('duel cavalry turns immediately and locks its attack facing like the mounted commander', () => {
  const { state: frontierState, hero } = mountedFrontier();
  const duel = Battle.create({ mode: 'duel', player: 'cavalry', opponent: 'spear' });
  const [rider, rival] = duel.units;
  rival.stagger = 5;
  assert.ok(Battle.begin(duel));

  for (const [state, unit] of [[frontierState, hero], [duel, rider]]) {
    for (const x of [-1, 1, -1, 1]) {
      const previous = unit.x;
      Battle.step(state, 1 / 60, { x });
      assert.equal(unit.facing, x);
      assert.equal(Math.sign(unit.x - previous), x);
    }
    assert.ok(Battle.act(state, 'attack', { x: 1 }));
    const beforeReverse = unit.x;
    Battle.step(state, 1 / 60, { x: -1 });
    assert.equal(unit.facing, 1);
    assert.equal(unit.action.dx, 1);
    assert.ok(unit.x >= beforeReverse);
  }
});

test('duel cavalry keeps galloping after steering is released and turns back at the boundary', () => {
  const options = { player: 'cavalry', opponent: 'cavalry' };
  const state = Battle.create({ ...options, mode: 'duel' });
  const { field } = state.arena;
  const [rider, rival] = state.units;
  assert.ok(state.units.every(unit => unit.profile.role === 'cavalry' && Battle.isMounted(state, unit)));
  assert.equal(Battle.isMounted(Battle.create({ ...options, mode: 'dummy' })), false);
  assert.equal(Battle.isMounted(Battle.create({ ...options, mode: 'battle' })), false);
  assert.ok(Battle.begin(state));
  rival.stagger = 10;
  const { x: startX, y: startY } = rider;
  step(state, .25);
  assert.ok(rider.x - startX > rider.profile.speed * .25);
  step(state, .1, { y: 1 });
  step(state, .1);
  assert.ok(rider.y > startY + rider.profile.speed * .2);
  assert.equal(Battle.toggleMount(state), false);
  assert.equal(Battle.act(state, 'dash'), false);
  step(state, .1, { x: -1 });
  assert.ok(Battle.act(state, 'jump'));
  assert.equal(rider.jump.moveX, -1);
  assert.equal(Battle.act(state, 'attack'), false);
  assert.equal(Battle.act(state, 'skill'), false);
  step(state, .8);
  assert.equal(rider.jump, null);
  rider.x = field.left + 5;
  step(state, .15);
  assert.ok(rider.x > field.left + 15);
  assert.equal(rider.facing, 1);
  assert.equal(rival.hp, rival.maxHp);
});

test('a cavalry basic thrust follows its riding direction while moving and repeats on hold', () => {
  for (const inLane of [true, false]) {
    const state = Battle.create({ mode: 'duel', player: 'cavalry', opponent: 'spear' });
    const [rider, target] = state.units;
    Object.assign(rider, { x: 430, y: 370 });
    Object.assign(target, { x: 565, y: inLane ? 503 : 410, stagger: 3 });
    assert.ok(Battle.begin(state));
    assert.ok(Battle.act(state, 'attack'));
    assert.equal(rider.skillCooldown, 0);
    assert.equal(Battle.act(state, 'attack'), false);

    const thrust = rider.profile.attacks[0].shape;
    step(state, .25, { x: 1, y: 1, attack: true });
    assert.ok(rider.x > 480 && rider.y > 420);
    assert.equal(rider.action.kind, 'attack');
    assert.ok(rider.action.dx > .7 && rider.action.dy > .7);
    assert.equal(target.hp, target.maxHp - (inLane ? thrust.damage : 0));
    assert.equal(Battle.airHeight(target.reaction), 0);
    assert.equal(rider.combo, null);

    step(state, .75, { x: 1, attack: true });
    assert.equal(rider.action?.attackStage, 1);
    assert.equal(rider.action.hit, false);
  }
});

test('a cavalry charge launches once on contact, misses a sidestep and can be guarded', () => {
  for (const outcome of ['launch', 'sidestep', 'guard']) {
    const state = Battle.create({ mode: 'duel', player: 'cavalry', opponent: 'shield' });
    const [rider, target] = state.units;
    const { x: startX, y: startY } = rider;
    const { skill } = rider.profile;
    Object.assign(target, { x: startX + 218, y: startY, stagger: 3, guard: outcome === 'guard' ? 2 : 0 });
    assert.ok(Battle.begin(state));
    assert.ok(Battle.act(state, 'skill'));
    assert.equal(rider.skillCooldown, skill.cooldown);
    step(state, skill.windup, { x: -1, y: -1 });
    assert.ok(rider.x > startX + 25);
    assert.equal(rider.y, startY);
    assert.equal(rider.facing, 1);
    assert.equal(target.hp, target.maxHp);
    if (outcome === 'sidestep') target.y += 65;
    step(state, .29);
    assert.equal(target.hp, target.maxHp - (outcome === 'sidestep' ? 0 : outcome === 'guard' ? Math.round(skill.damage / 2) : skill.damage));
    assert.equal(Boolean(target.reaction?.tumble), outcome === 'launch');
    assert.equal(Battle.airHeight(target.reaction) > 15, outcome === 'launch');
    const hpAtContact = target.hp;
    step(state, .38);
    assert.ok(rider.x > startX + 290);
    assert.ok(!rider.action?.charge);
    assert.equal(target.hp, hpAtContact);
    assert.equal(Battle.act(state, 'skill'), false);
  }
});

test('AI cavalry turns directly at a new run or boundary and keeps the chosen direction through a brief target change', () => {
  for (const nearBoundary of [false, true]) {
    const state = Battle.create({ mode: 'duel', player: 'cavalry', opponent: 'spear' });
    const { field } = state.arena;
    const startX = nearBoundary ? field.right - 28 : state.arena.width / 2;
    const [rider, target] = state.units;
    Object.assign(rider, { x: startX, y: 420 });
    Object.assign(target, { x: startX - 400, y: 420, stagger: 2 });
    assert.ok(Battle.begin(state, { aiDuel: true }));
    if (nearBoundary) rider.skillCooldown = rider.profile.skill.cooldown;

    Battle.step(state, 1 / 60);
    assert.ok(rider.x < startX && rider.x <= field.right);
    assert.ok(rider.dx < -.8 && rider.moving);
    assert.equal(rider.facing, -1);
    if (!nearBoundary) {
      target.x = startX + 400;
      step(state, .10);
      assert.equal(rider.facing, -1);
      step(state, .16);
      assert.equal(rider.facing, 1);
      assert.ok(rider.moving);
    }
  }
});

test('AI cavalry keeps its stride by passing a blocking opponent while its charge cools down', () => {
  for (const nearBoundary of [false, true]) {
    const state = Battle.create({ mode: 'duel', player: 'cavalry', opponent: 'shield' });
    const { field } = state.arena;
    const y = nearBoundary ? field.bottom - 5 : 420;
    const [rider, target] = state.units;
    Object.assign(rider, { x: 550, y, skillCooldown: rider.profile.skill.cooldown });
    Object.assign(target, { x: 618, y, stagger: 2 });
    assert.ok(Battle.begin(state, { aiDuel: true }));

    for (let i = 0; i < 18; i++) {
      const { x, y } = rider;
      Battle.step(state, 1 / 60);
      assert.ok(Math.hypot(rider.x - x, rider.y - y) > 3);
      assert.ok(rider.y >= field.top && rider.y <= field.bottom);
    }
    assert.ok(Math.abs(rider.y - y) > 25);
    assert.equal(target.hp, target.maxHp);
    assert.ok(Math.abs(target.x - 618) < .01);
    assert.ok(!rider.action?.charge);
  }
});

test('AI cavalry opens a longer gap between charges in the field and near the boundary', () => {
  for (const nearBoundary of [false, true]) {
    const state = Battle.create({ mode: 'duel', player: 'cavalry', opponent: 'spear' });
    const { field } = state.arena;
    const [x, dx, dy] = nearBoundary ? [field.right - 44, 1, 0] : [628, 0, -1];
    const [rider, target] = state.units;
    Object.assign(rider, { x, y: 420, dx, dy, skillCooldown: rider.profile.skill.cooldown });
    Object.assign(target, { x: x - 88, y: 420, stagger: 3 });
    assert.ok(Battle.begin(state, { aiDuel: true }));

    const gap = () => Math.hypot(rider.x - target.x, rider.y - target.y);
    for (let i = 0; i < 105 && gap() < 172; i++) {
      Battle.step(state, 1 / 60);
      assert.equal(rider.action, null);
      assert.ok(rider.x >= field.left && rider.x <= field.right);
      assert.ok(rider.y >= field.top && rider.y <= field.bottom);
    }
    assert.ok(gap() >= 172);
    assert.ok(rider.skillCooldown > 0);
  }
});

test('an AI shield fighter can time a strike against an approaching rider', () => {
  for (const dx of [-1, 1]) {
    const state = Battle.create({ mode: 'duel', player: 'shield', opponent: 'cavalry' });
    const [shield, rider] = state.units;
    Object.assign(shield, { x: 600, y: 420, skillCooldown: 3 });
    Object.assign(rider, { x: 711, y: 420, dx, dy: 0, facing: dx, skillCooldown: 2 });
    if (dx > 0) rider.cavalryRetreat = { x: 920, y: 420 };
    assert.ok(Battle.begin(state, { aiDuel: true }));

    Battle.step(state, 1 / 60);
    assert.equal(shield.action?.kind, dx === -1 ? 'attack' : undefined);
  }
});

test('AI cavalry can use a basic thrust on a passing run during its charge cooldown', () => {
  const state = Battle.create({ mode: 'duel', player: 'cavalry', opponent: 'spear' });
  const [rider, target] = state.units;
  Object.assign(rider, { x: 500, y: 420, skillCooldown: 2.2 });
  Object.assign(target, { x: 623, y: 420, stagger: 3 });
  assert.ok(Battle.begin(state, { aiDuel: true }));

  Battle.step(state, 1 / 60);
  assert.equal(rider.action?.kind, 'attack');
  step(state, .25);
  assert.ok(rider.x > 540);
  assert.equal(target.hp, target.maxHp - rider.profile.attacks[0].shape.damage);
  assert.ok(rider.skillCooldown > 0);
});

test('AI cavalry gallops between repeated charges and finishes duels from either side', () => {
  for (const [player, opponent] of [['cavalry', 'spear'], ['shield', 'cavalry'], ['cavalry', 'bow'], ['cavalry', 'cavalry']]) {
    const state = Battle.create({ mode: 'duel', player, opponent });
    const rider = state.units.find(unit => unit.profile.role === 'cavalry');
    const hits = new Set();
    let movingFrames = 0;
    let frames = 0;
    assert.ok(Battle.begin(state, { aiDuel: true }));
    while (state.phase === 'fighting' && state.time < 75) {
      Battle.step(state, 1 / 60);
      frames++;
      if (rider.moving && !rider.action?.charge) movingFrames++;
      for (const effect of state.effects) {
        if (effect.type === 'impact' && effect.hits && effect.source === rider.index && effect.shape.type === 'charge') {
          hits.add(effect.id);
        }
      }
    }
    assert.ok(hits.size > 1);
    assert.ok(movingFrames > frames * .66);
    assert.ok(['victory', 'defeat', 'draw'].includes(state.phase));
  }
});

test('quick shots turn toward targets and track depth until release', () => {
  for (const offset of [-240, 0, 240]) {
    const state = Battle.create({ mode: 'duel', player: 'bow', opponent: 'bow' });
    const [archer, target] = state.units;
    target.x = archer.x + offset;
    target.y = archer.y - 65;
    target.stagger = 3;
    Battle.begin(state);
    assert.ok(Battle.act(state, 'attack', { x: offset < 0 ? 1 : -1 }));
    step(state, .20);
    target.y = archer.y + 83;
    step(state, .15, { x: offset < 0 ? 1 : -1 });
    const [arrow] = state.arrows;
    assert.equal(Math.sign(arrow.dx), Math.sign(offset));
    assert.ok(arrow.dy > 0);
    assert.equal(target.hp, target.maxHp);
    step(state, .35);
    assert.equal(target.hp, target.maxHp - archer.profile.damage);
  }
});

test('quick shots travel in a fixed direction after release and can be dodged', () => {
  for (const dodge of [false, true]) {
    const state = Battle.create({ mode: 'duel', player: 'bow', opponent: 'bow' });
    const [archer, target] = state.units;
    target.x = archer.x + 360;
    target.y = archer.y - 40;
    target.stagger = 3;
    Battle.begin(state);
    assert.ok(Battle.act(state, 'attack'));
    step(state, .38);
    assert.equal(state.arrows.length, 1);
    assert.ok(state.arrows[0].dy < 0);
    assert.equal(target.hp, target.maxHp);
    if (dodge) target.y += 55;
    step(state, .47);
    assert.equal(state.arrows.length, 0);
    assert.equal(target.hp, target.maxHp - (dodge ? 0 : archer.profile.damage));
    assert.equal(impacts(state).length, dodge ? 0 : 1);
  }
});

test('an aimed quick shot stops at the sloped ford bank', () => {
  const state = Battle.create({ mode: 'duel', player: 'bow', arena: 'ford' });
  const [archer, target] = state.units;
  const [[ax, ay], [bx, by]] = state.arena.field.outline.slice(3, 5);
  Object.assign(archer, { x: ax - 120, y: ay + 117 });
  target.x = archer.x + 130;
  target.y = archer.y - 62;
  target.stagger = 3;
  Battle.begin(state);
  assert.ok(Battle.act(state, 'attack'));
  step(state, .35);
  const [arrow] = state.arrows;
  const endX = arrow.x + arrow.dx * arrow.remaining;
  const endY = arrow.y + arrow.dy * arrow.remaining;
  const bankY = ay + (endX - ax) * (by - ay) / (bx - ax);
  assert.ok(endX > ax && endX < bx);
  assert.ok(Math.abs(endY - bankY) < 1e-7);
});

test('held quick shots reach a rival 450 units away and wait 1.5 seconds between shots', () => {
  const state = Battle.create({ mode: 'duel', player: 'bow', opponent: 'bow' });
  const [archer, target] = state.units;
  target.x = archer.x + 450;
  target.stagger = 3;
  Battle.begin(state);
  assert.ok(Battle.act(state, 'attack'));
  assert.equal(archer.attackCooldown, 1.5);
  step(state, 1.48, { attack: true });
  assert.equal(archer.action, null);
  assert.equal(target.hp, target.maxHp - archer.profile.damage);
  assert.equal(state.arrows.length, 0);
  step(state, .02, { attack: true });
  assert.equal(archer.action.kind, 'attack');
  assert.equal(archer.action.hit, false);
});

test('both arrow attacks deal twenty percent extra damage to a spearman', () => {
  for (const [kind, damage, time] of [['attack', 77, .70], ['skill', 168, .95]]) {
    const state = Battle.create({ mode: 'duel', player: 'bow', opponent: 'spear' });
    const [archer, target] = state.units;
    target.x = archer.x + 300;
    target.action = { hit: true, left: 2 };
    Battle.begin(state);
    assert.ok(Battle.act(state, kind));
    step(state, time);
    assert.equal(impacts(state).at(-1).contacts[0].amount, damage);
    assert.equal(target.hp, target.maxHp - damage);
  }
});

test('a shieldman passively reduces quick shots and active guard stacks before rounding', () => {
  for (const guarded of [false, true]) {
    const state = Battle.create({ mode: 'duel', player: 'bow', opponent: 'shield' });
    const [archer, target] = state.units;
    target.x = archer.x + 240;
    target.guard = guarded ? 1.45 : 0;
    target.action = { hit: true, left: 2 };
    Battle.begin(state);
    assert.ok(Battle.act(state, 'attack'));
    step(state, .65);
    const damage = guarded ? 26 : 51;
    assert.equal(impacts(state).at(-1).contacts[0].amount, damage);
    assert.equal(target.hp, target.maxHp - damage);
  }
});

test('a charged arrow deals reduced damage to a shieldman and only interrupts without active guard', () => {
  for (const guarded of [false, true]) {
    const state = Battle.create({ mode: 'duel', player: 'bow' });
    const [archer, target] = state.units;
    target.x = archer.x + 510;
    target.guard = guarded ? 2 : 0;
    target.action = { hit: true, left: 2 };
    Battle.begin(state);
    assert.ok(Battle.act(state, 'skill'));
    step(state, .71);
    assert.equal(target.hp, target.maxHp);
    assert.equal(state.arrows.length, 1);
    step(state, .39);
    const contact = impacts(state).at(-1).contacts[0];
    assert.equal(contact.guarded, guarded);
    assert.equal(contact.amount, guarded ? 56 : 112);
    assert.equal(Boolean(target.action), guarded);
    assert.equal(target.reaction.kind, guarded ? 'guard' : 'stagger');
  }
});

test('an AI archer approaches and fires left from outside melee range', () => {
  const state = Battle.create({ mode: 'duel', opponent: 'bow' });
  const [fighter, archer] = state.units;
  Battle.begin(state);
  step(state, 2.2);
  assert.ok(archer.x - fighter.x > fighter.profile.reach);
  assert.ok(fighter.hp < fighter.maxHp);
  assert.equal(impacts(state).at(-1).dx, -1);
});

test('an AI archer quick-shoots a rival off its horizontal line', () => {
  const state = Battle.create({ mode: 'duel', player: 'bow', opponent: 'bow' });
  const [fighter, archer] = state.units;
  archer.x = fighter.x + 280;
  archer.y = fighter.y + 70;
  Battle.begin(state);
  step(state, .72);
  const impact = impacts(state).at(-1);
  assert.equal(impact.kind, 'attack');
  assert.ok(impact.dx < 0 && impact.dy < 0);
  assert.equal(fighter.hp, fighter.maxHp - archer.profile.damage);
});

test('the archer skill still follows its horizontal facing', () => {
  const state = Battle.create({ mode: 'duel', player: 'bow' });
  const [archer, target] = state.units;
  target.x = archer.x + 350;
  target.y = archer.y - 75;
  target.stagger = 3;
  Battle.begin(state);
  assert.ok(Battle.act(state, 'skill', { x: 1 }));
  step(state, .71);
  const [arrow] = state.arrows;
  assert.equal(arrow.dx, 1);
  assert.equal(arrow.dy, 0);
  step(state, .50);
  assert.equal(target.hp, target.maxHp);
});

test('the archer can quick-shoot and charge a shot at a stationary wooden dummy', () => {
  for (const arena of ['plain', 'ford']) {
    const state = Battle.create({ mode: 'dummy', arena, player: 'bow' });
    const [archer, dummy] = state.units;
    const anchor = [dummy.x, dummy.y];
    assert.equal(archer.profile.weapon, 'bow');
    assert.equal(dummy.dummy, true);
    Battle.begin(state);

    assert.ok(Battle.act(state, 'attack'));
    step(state, .40);
    assert.equal(state.arrows.length, 1);
    step(state, .30);
    assert.equal(dummy.hp, dummy.maxHp - 51);

    assert.ok(Battle.act(state, 'skill'));
    step(state, 1.15);
    assert.equal(dummy.hp, dummy.maxHp - 51 - 112);
    assert.equal(impacts(state).at(-1).kind, 'skill');

    dummy.hp = 1;
    assert.ok(Battle.act(state, 'attack'));
    step(state, .70);
    assert.equal(dummy.hp, dummy.maxHp);
    assert.deepEqual([dummy.x, dummy.y], anchor);
    assert.equal(state.phase, 'fighting');
  }
});

test('the wooden dummy takes real hits, holds position and resets health without ending practice', () => {
  const state = Battle.create({ mode: 'dummy' });
  const [fighter, dummy] = state.units;
  const anchor = [dummy.x, dummy.y];
  Battle.begin(state);
  assert.equal(Battle.act(state, 'skill', { x: 1 }), true);
  step(state, fighter.action.left);
  assert.deepEqual([dummy.x, dummy.y, dummy.knockX, dummy.knockY], [...anchor, 0, 0]);
  assert.deepEqual(impacts(state)[0].contacts.map(contact => [contact.target, contact.amount]), [[1, 150]]);
  assert.equal(dummy.hp, dummy.maxHp - 150);
  assert.equal(dummy.reaction.kind, 'recoil');

  dummy.hp = 1;
  step(state, fighter.action.left + .01);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  step(state, fighter.action.left);
  assert.equal(dummy.hp, dummy.maxHp);
  assert.equal(impacts(state).at(-1).contacts[0].amount, fighter.profile.damage);

  step(state, 10, { x: 1, attack: true });
  assert.deepEqual([dummy.x, dummy.y], anchor);
  assert.equal(dummy.action, null);
  assert.equal(fighter.hp, fighter.maxHp);
  assert.equal(state.phase, 'fighting');
  assert.ok(state.effects.every(effect => effect.source !== dummy.index));
});

test('the duel opponent approaches, attacks and can win or lose before a clean restart', () => {
  const duel = Battle.create({ mode: 'duel' });
  const [fighter, rival] = duel.units;
  const rivalStart = rival.x;
  Battle.begin(duel);
  step(duel, 1);
  assert.ok(rival.x < rivalStart);
  step(duel, 25);
  assert.ok(fighter.hp > 0 && fighter.hp < fighter.maxHp);
  step(duel, 25);
  assert.equal(fighter.hp, 0);
  assert.equal(duel.phase, 'defeat');

  const rematch = Battle.create({ mode: 'duel' });
  assert.equal(rematch.phase, 'ready');
  assert.ok(rematch.units.every(unit => unit.hp === unit.maxHp));
  const [freshFighter, freshRival] = rematch.units;
  freshRival.x = freshFighter.x + 90;
  freshRival.stagger = 1;
  freshRival.hp = 10;
  Battle.begin(rematch);
  assert.equal(Battle.act(rematch, 'attack', { x: 1 }), true);
  step(rematch, .25);
  assert.equal(rematch.phase, 'victory');
});

function advanceSeconds(state, seconds, input = {}) {
  for (let left = seconds; left > 1e-9;) {
    const dt = Math.min(left, 1 / 60);
    Battle.step(state, dt, input);
    left -= dt;
  }
}

function swordPractice(offsets, mode = 'commander') {
  const state = Battle.create({ mode, player: 'tactician', opponent: 'shield' });
  const hero = Battle.player(state);
  Object.assign(hero, { x: 660, y: 430 });
  const foes = state.units.filter(unit => unit.side === 'enemy');
  for (const [i, target] of foes.entries()) {
    const [x, y = 0] = offsets[i] ?? [640, (i - 2) * 45];
    Object.assign(target, { x: hero.x + x, y: hero.y + y, dummy: true });
  }
  Battle.begin(state);
  return { state, hero, foes };
}

test('the commander registry supports both heroes across all five modes and leaves the standard lineup intact', () => {
  const { vanguard, tactician } = Battle.commanders;
  assert.equal(vanguard.commanderKey, 'vanguard');
  assert.deepEqual([tactician.name, tactician.role, tactician.commanderKey, tactician.weapon, tactician.hp,
    tactician.speed, tactician.interval, tactician.aiPause, tactician.arrowDamageScale],
  ['青衫剑帅', 'commander', 'tactician', 'sword', 1500, 346, .65, .72, 1]);
  const standard = Battle.create({ player: 'tactician', opponent: 'tactician' });
  assert.deepEqual(standard.units.map(unit => unit.profile.weapon), ['spear', 'shield', 'spear', 'shield']);
  assert.equal(standard.arrows, undefined);
  const ally = Battle.create({ lineup: 'ally', player: 'tactician' });
  assert.deepEqual(ally.units.map(unit => unit.profile.weapon), ['sword', 'shield', 'spear', 'shield']);
  const both = Battle.create({ lineup: 'both', player: 'tactician', opponent: 'vanguard', arena: 'ford' });
  assert.deepEqual(both.units.map(unit => unit.profile.commanderKey), ['tactician', undefined, 'vanguard', undefined]);
  for (const mode of ['dummy', 'commander', 'duel', 'frontier']) {
    const state = Battle.create({ mode, player: 'tactician', opponent: 'vanguard' });
    assert.equal(Battle.player(state).profile, tactician);
    assert.deepEqual(state.arrows, []);
    assert.deepEqual(state.waves, []);
  }
  assert.deepEqual(Battle.create({ mode: 'duel', player: 'commander', opponent: 'tactician' })
    .units.map(unit => unit.profile.commanderKey), ['vanguard', 'tactician']);
});

test('each comparable vanguard cut takes longer than the tactician cut on foot and in the saddle', () => {
  function durations(player, mounted) {
    const state = mounted ? mountedFrontier(player).state : Battle.create({ mode: 'dummy', player });
    if (!mounted) Battle.begin(state);
    const hero = Battle.player(state);
    const count = mounted || player === 'tactician' ? 3 : 5;
    return Array.from({ length: count }, (_, index) => {
      assert.equal(Battle.act(state, 'attack'), true);
      const { windup, recovery, attackStage } = hero.action;
      assert.equal(attackStage, index + 1);
      assert.equal(Boolean(hero.action.mounted), mounted);
      advanceSeconds(state, windup + recovery + .001);
      return windup + recovery;
    });
  }

  for (const mounted of [false, true]) {
    const spear = durations('vanguard', mounted);
    const sword = durations('tactician', mounted);
    assert.ok(sword.every((duration, stage) => spear[stage] > duration));
  }
});

test('惊鸿三剑 resolves each contact and its small wave hits new targets only once', () => {
  const { state, hero, foes: [blade, ranged] } = swordPractice([[91], [246]]);
  let damage = 0;
  for (const [i, hit] of [42, 54, 62].entries()) {
    assert.equal(Battle.act(state, 'attack'), true);
    assert.equal(hero.action.kind, 'attack');
    assert.equal(hero.action.attackStage, i + 1);
    advanceSeconds(state, hero.action.windup);
    damage += hit;
    assert.equal(blade.maxHp - blade.hp, damage);
    if (i < 2) {
      assert.equal(state.waves.length, 0);
      advanceSeconds(state, hero.action.recovery + .001);
    }
  }
  const [wave] = state.waves;
  assert.equal(wave.shape.range, 360);
  assert.ok(wave.hitIds.has(blade.index));
  advanceSeconds(state, .48);
  assert.equal(blade.maxHp - blade.hp, 158);
  assert.equal(ranged.maxHp - ranged.hp, 52);
  assert.equal(state.waves.length, 0);
});

test('a close shield stops the small wave without taking a second hit from the finishing cut', () => {
  for (const [gap, expected] of [[107, 31], [189, 26]]) {
    const { state, hero, foes: [shield, behind] } = swordPractice([[gap], [280]]);
    shield.guard = 3;
    hero.combo = { stage: 3, left: 1 };
    assert.equal(Battle.act(state, 'attack'), true);
    advanceSeconds(state, .61);
    assert.equal(shield.maxHp - shield.hp, expected);
    assert.equal(behind.hp, behind.maxHp);
    assert.equal(state.waves.length, 0);
    assert.ok(impacts(state).some(effect => effect.shape.type === 'sword_wave' &&
      effect.contacts.some(contact => contact.target === shield.index && contact.guarded)));
  }
});

test('破阵长虹 withdraws 36 units, covers a flanker and releases the shield-piercing wave after .08s', () => {
  const { state, hero, foes: [near, shield, behind, flank] } = swordPractice([[65, 78], [210], [332], [-65, -90]]);
  shield.guard = 2;
  const startX = hero.x;
  assert.equal(Battle.act(state, 'skill', { x: 1 }), true);
  assert.equal(hero.skillCooldown, 8.5);
  advanceSeconds(state, .36, { x: -1 });
  assert.equal(hero.action.dx, 1);
  assert.ok(Math.abs(hero.x - startX + 36) < 1e-7);
  assert.equal(near.maxHp - near.hp, 78);
  assert.equal(flank.maxHp - flank.hp, 78);
  assert.equal(flank.stagger, .48);
  advanceSeconds(state, .079);
  assert.equal(state.waves.length, 0);
  advanceSeconds(state, .001);
  assert.equal(state.waves[0].shape.name, '贯阵长虹');
  advanceSeconds(state, .38);
  assert.equal(shield.maxHp - shield.hp, 70);
  assert.equal(shield.reaction.kind, 'stagger');
  assert.equal(shield.reaction.duration, .30);
  assert.equal(behind.maxHp - behind.hp, 140);
});

test('sword waves stop at terrain and damage the first enemy fortification at the specified scale', () => {
  const state = Battle.create({ mode: 'frontier', player: 'tactician', aiCommander: false });
  const hero = Battle.player(state);
  const gate = state.units[state.frontier.armies.enemy.gate];
  for (const unit of state.units) if (unit !== hero && !unit.structure) unit.hp = 0;
  Object.assign(hero, { x: gate.x - 250, y: gate.y, facing: 1 });
  Battle.begin(state);
  hero.combo = { stage: 3, left: 1 };
  assert.equal(Battle.act(state, 'attack'), true);
  advanceSeconds(state, .8);
  assert.equal(gate.maxHp - gate.hp, 29);
  assert.equal(state.waves.length, 0);
  assert.equal(Battle.act(state, 'skill'), true);
  advanceSeconds(state, 1);
  assert.equal(gate.maxHp - gate.hp, 99);
  assert.equal(state.waves.length, 0);

  const rock = state.arena.obstacles.find(obstacle => obstacle.type === 'boulder');
  const foe = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  Object.assign(hero, { x: rock.x - 175, y: rock.y, facing: 1, attackCooldown: 0, combo: { stage: 3, left: 1 } });
  Object.assign(foe, { x: rock.x + 170, y: rock.y, hp: foe.maxHp, dummy: true });
  assert.equal(Frontier.canFight(hero, foe), false);
  assert.equal(Battle.act(state, 'attack'), true);
  advanceSeconds(state, .8);
  assert.equal(foe.hp, foe.maxHp);
  assert.equal(state.waves.length, 0);
});

test('a short L press raises the banner, buffs movement and damage, and halves allied AI pause', () => {
  const state = Battle.create({ lineup: 'ally', player: 'tactician' });
  const [hero, friend, foe, far] = state.units;
  Object.assign(hero, { x: 570, y: 420 });
  Object.assign(friend, { x: 475, y: 470, action: { hit: true, left: 50 }, aiPause: .8 });
  Object.assign(foe, { x: 755, y: 420, action: { hit: true, left: 50 } });
  far.action = { hit: true, left: 50 };
  Battle.begin(state);
  advanceSeconds(state, .219, { flourish: true });
  assert.equal(hero.crossbow, null);
  assert.equal(hero.action, null);
  Battle.step(state, .02, { x: 1 });
  assert.equal(hero.action.kind, 'banner');
  assert.equal(hero.bannerCooldown, 9);
  assert.ok(Math.abs(hero.x - (570 + .02 * 346 * .60)) < 1e-8);
  advanceSeconds(state, .14);
  assert.ok(Battle.hasBannerBuff(state, hero));
  assert.deepEqual(friend.bannerBuff, hero.bannerBuff);
  assert.equal(hero.bannerBuff.source, hero.index);
  assert.equal(friend.aiPause, .4);
  assert.equal(foe.bannerBuff, undefined);
  advanceSeconds(state, .15);
  const before = hero.x;
  advanceSeconds(state, .10, { x: 1 });
  assert.ok(Math.abs(hero.x - before - .10 * 346 * 1.15) < 1e-8);
  foe.x = hero.x + 85;
  assert.equal(Battle.act(state, 'attack'), true);
  advanceSeconds(state, .14);
  assert.equal(foe.maxHp - foe.hp, 48);
  foe.stagger = 0;
  foe.x = hero.x + 87;
  foe.action = { kind: 'attack', attackStage: 1, left: 0, recovery: .2, hit: false, dx: -1, dy: 0 };
  advanceSeconds(state, 1 / 60);
  assert.equal(hero.maxHp - hero.hp, 55);
  advanceSeconds(state, 5);
  assert.equal(Battle.hasBannerBuff(state, hero), false);
  assert.equal(friend.bannerBuff, null);
});

test('frontier banners accelerate nearby rallying soldiers and only advance uncontested capture', () => {
  const state = Battle.create({ mode: 'frontier', player: 'tactician', aiCommander: false });
  const hero = Battle.player(state);
  const post = state.frontier.points[state.arena.camps[0].supplyPost];
  const rally = state.units.find(unit => unit !== hero && unit.side === 'ally' && !unit.structure);
  const foe = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  for (const unit of state.units) if (unit !== hero && !unit.structure) unit.action = { hit: true, left: 60 };
  Object.assign(hero, { x: post.x, y: post.y });
  Object.assign(rally, { x: post.x + 55, y: post.y, squadRole: 'RALLYING', rallyJoinedAt: 0 });
  Battle.begin(state);
  advanceSeconds(state, .1, { flourish: true });
  advanceSeconds(state, .16);
  assert.equal(rally.rallyJoinedAt, -4);
  assert.equal(rally.bannerBuff.source, hero.index);
  const progress = post.held;
  advanceSeconds(state, .1);
  assert.ok(Math.abs(post.held - progress - .135) < 1e-8);
  Object.assign(foe, { x: post.x + 58, y: post.y + 35 });
  const contested = post.held;
  advanceSeconds(state, .1);
  assert.equal(post.contested, true);
  assert.equal(post.held, contested);
});

test('holding L for .22 seconds locks facing and fires after .24 seconds, then every .52 seconds', () => {
  const { state, hero, foes: [target] } = swordPractice([[240, -30]], 'duel');
  advanceSeconds(state, .22, { flourish: true });
  assert.equal(hero.crossbow.shots, 0);
  assert.ok(Math.abs(hero.crossbow.warmupLeft - .24) < 1e-8);
  assert.equal(hero.action, null);
  const x = hero.x;
  advanceSeconds(state, .10, { flourish: true, x: -1 });
  assert.ok(Math.abs(hero.x - x + .10 * 346 * .64) < 1e-8);
  assert.equal(hero.facing, 1);
  advanceSeconds(state, .139, { flourish: true });
  assert.equal(state.arrows.length, 0);
  advanceSeconds(state, .001, { flourish: true });
  assert.equal(hero.crossbow.shots, 1);
  assert.ok(state.arrows[0].dy < 0, 'the bolt aims slightly upward');
  assert.equal(state.arrows[0].shape.color, '#a8f2d8');
  advanceSeconds(state, .519, { flourish: true });
  assert.equal(hero.crossbow.shots, 1);
  assert.equal(target.maxHp - target.hp, 37);
  target.guard = 2;
  advanceSeconds(state, .001, { flourish: true });
  assert.equal(hero.crossbow.shots, 2);
  advanceSeconds(state, .30);
  assert.equal(target.maxHp - target.hp, 55);
  assert.equal(hero.crossbow, null);
  assert.equal(hero.bannerCooldown, 0);
});

test('crossbow bolts receive the arrow matchup modifier against spears and remain blocked by fortifications', () => {
  const first = Battle.create({ mode: 'duel', player: 'tactician', opponent: 'spear' });
  const [hero, spear] = first.units;
  Object.assign(spear, { x: hero.x + 205, y: hero.y, dummy: true });
  Battle.begin(first);
  advanceSeconds(first, .70, { flourish: true });
  assert.equal(spear.maxHp - spear.hp, 55);

  const state = Battle.create({ mode: 'frontier', player: 'tactician', aiCommander: false });
  const sword = Battle.player(state);
  const gate = state.units[state.frontier.armies.enemy.gate];
  const target = state.units.find(unit => unit.side === 'enemy' && !unit.structure);
  for (const unit of state.units) if (unit !== sword && unit !== target && !unit.structure) unit.hp = 0;
  Object.assign(sword, { x: gate.x - 150, y: gate.y, facing: 1 });
  Object.assign(target, { x: gate.x + 150, y: gate.y, dummy: true });
  Battle.begin(state);
  advanceSeconds(state, .85, { flourish: true });
  assert.equal(sword.crossbow.shots, 1);
  assert.equal(state.arrows.length, 0);
  assert.equal(target.hp, target.maxHp);
  assert.equal(gate.hp, gate.maxHp - sword.profile.crossbow.damage);
});

test('dash, jump and heavy hits interrupt a crossbow hold and preserve the exit pose', () => {
  for (const kind of ['dash', 'jump', 'heavy hit']) {
    const { state, hero, foes: [foe] } = swordPractice([[97]], 'duel');
    advanceSeconds(state, .25, { flourish: true });
    assert.ok(hero.crossbow);
    if (kind === 'heavy hit') {
      foe.action = { kind: 'skill', x: foe.x, y: foe.y, left: 0, recovery: .2, hit: false, dx: -1, dy: 0 };
      advanceSeconds(state, 1 / 60, { flourish: true });
      assert.ok(hero.stagger > 0);
    } else {
      assert.equal(Battle.act(state, kind), true);
    }
    assert.equal(hero.crossbow, null);
    assert.ok(hero.crossbowExit.weight > 0);
    advanceSeconds(state, .8, { flourish: true });
    assert.equal(hero.crossbow, null, kind);
    assert.equal(hero.crossbowExit, null);
    advanceSeconds(state, .01);
    assert.equal(hero.bannerCooldown, 0);
  }
});

test('落燕返射 immediately vaults away, sweeps the pursuer once and leaves .14s of landing recovery', () => {
  for (const frames of [0, 1, 3]) {
    const { state, hero, foes: [pursuer, ranged] } = swordPractice([[86], [210]]);
    Object.assign(pursuer, { dummy: false, action: { hit: true, left: 30 } });
    advanceSeconds(state, .23, { flourish: true });
    assert.ok(hero.crossbow);
    assert.equal(Battle.act(state, 'jump'), true);
    assert.equal(hero.crossbow, null);
    advanceSeconds(state, frames / 60);
    const origin = { x: hero.x, y: hero.y };
    const initialHeight = Battle.jumpHeight(hero.jump);
    assert.equal(Battle.act(state, 'attack'), true);
    assert.equal(hero.action.kind, 'aerial');
    Battle.step(state, 1 / 60);
    assert.ok(origin.x - hero.x > 6);
    assert.ok(Battle.jumpHeight(hero.jump) > initialHeight);
    assert.equal(pursuer.maxHp - pursuer.hp, 34);
    assert.equal(pursuer.knockX, 220);
    assert.equal(pursuer.stagger, .36);

    advanceSeconds(state, .12 - 1 / 60);
    const [wave] = state.waves;
    assert.equal(wave.shape.name, '落燕返射');
    assert.equal(wave.shape.range, 265);
    assert.equal(wave.shape.slam, undefined);
    assert.deepEqual({ x: wave.x, y: wave.y }, origin);
    assert.ok(wave.hitIds.has(pursuer.index));
    advanceSeconds(state, .23);
    assert.ok(hero.jump && origin.x - hero.x > 115);
    assert.ok(wave.height < wave.launchHeight);
    advanceSeconds(state, .03);
    assert.equal(hero.jump, null);
    assert.ok(Math.abs(origin.x - hero.x - 144.4) < 1e-7);
    assert.ok(Math.abs(hero.action.left - .14) < 1e-8);
    assert.equal(pursuer.maxHp - pursuer.hp, 34);
    assert.equal(ranged.maxHp - ranged.hp, 82);
    advanceSeconds(state, .05);
    assert.equal(Battle.act(state, 'dash'), true, 'dash can buffer late in the landing recovery');
    advanceSeconds(state, .10);
    assert.ok(hero.dash > 0);
  }
});

test('an aerial retreat stays on the ford bank and accepts depth input during the leap', () => {
  const state = Battle.create({ mode: 'dummy', player: 'tactician', arena: 'ford' });
  const hero = Battle.player(state);
  Object.assign(hero, { x: 262, y: 409 });
  Battle.begin(state);
  assert.equal(Battle.act(state, 'jump'), true);
  assert.equal(Battle.act(state, 'attack'), true);
  for (let i = 0; i < 24; i++) {
    Battle.step(state, 1 / 60, { x: -1, y: 1 });
    assert.ok(onDrySand(hero, state.arena.field.outline));
    assert.equal(hero.action.dx, 1);
    if (i === 11) assert.ok(hero.y > 425);
  }
  assert.ok(hero.x < 180 && hero.y > 409);
});

test('a quick J after a buffered jump starts the aerial move when the previous strike recovers', () => {
  const state = Battle.create({ mode: 'dummy', player: 'tactician' });
  const hero = Battle.player(state);
  Battle.begin(state);
  assert.equal(Battle.act(state, 'attack'), true);
  advanceSeconds(state, .16);
  assert.equal(Battle.act(state, 'jump'), true);
  assert.equal(Battle.act(state, 'attack'), true);
  advanceSeconds(state, .12);
  assert.equal(hero.action.kind, 'aerial');
  assert.equal(hero.jump.retreatDirection, -1);
});

test('the mounted tactician uses three sword cuts, normal mounted speed, and a 260-unit finishing wave', () => {
  const state = Battle.create({ mode: 'frontier', player: 'tactician', aiCommander: false });
  const hero = Battle.player(state);
  const horse = state.frontier.horse;
  const foes = state.units.filter(unit => unit.side === 'enemy' && !unit.structure);
  for (const unit of state.units) if (unit !== hero && !unit.structure) unit.hp = 0;
  Object.assign(hero, { x: horse.x, y: horse.y });
  Battle.begin(state);
  assert.equal(Battle.toggleMount(state), true);
  const start = hero.x;
  advanceSeconds(state, .1, { x: 1 });
  assert.ok(Math.abs(hero.x - start - 42.5) < 1e-8);
  const [close, far] = foes;
  Object.assign(close, { x: hero.x + 83, y: hero.y, hp: 500, maxHp: 500, dummy: true });
  Object.assign(far, { x: hero.x + 220, y: hero.y, hp: 500, maxHp: 500, dummy: true });
  for (const [i, expected] of [52, 116, 208].entries()) {
    assert.equal(Battle.act(state, 'attack'), true);
    const { windup, recovery, attackStage, kind } = hero.action;
    assert.equal(kind, 'mounted');
    assert.equal(attackStage, i + 1);
    advanceSeconds(state, windup);
    assert.equal(close.maxHp - close.hp, expected);
    if (i < 2) advanceSeconds(state, recovery + .001);
  }
  assert.equal(state.waves[0].shape.range, 260);
  advanceSeconds(state, .3);
  assert.equal(far.maxHp - far.hp, 64);
  assert.equal(close.maxHp - close.hp, 208);
});

test('a commander AI duel completes with the revised sword and crossbow tactics', () => {
  const state = Battle.create({ mode: 'duel', player: 'vanguard', opponent: 'tactician' });
  Battle.begin(state, { aiDuel: true });
  for (let i = 0; i < 5400 && state.phase === 'fighting'; i++) Battle.step(state, 1 / 60);
  assert.ok(['victory', 'defeat', 'draw'].includes(state.phase));
  assert.deepEqual([state.arrows.length, state.waves.length], [0, 0]);
});

test('the tactician AI sheathes its crossbow against a close enemy and saves its leap for pressure', () => {
  const state = Battle.create({ mode: 'duel', player: 'vanguard', opponent: 'tactician' });
  const [foe, tactician] = state.units;
  Object.assign(tactician, { x: 740, skillCooldown: 10 });
  Object.assign(foe, { x: tactician.x - 295, y: tactician.y, stagger: 10 });
  Battle.begin(state, { aiDuel: true });
  Battle.step(state, .05);
  assert.ok(tactician.crossbow);
  foe.x = tactician.x - 147;
  Battle.step(state, .05);
  assert.equal(tactician.crossbow, null);
  assert.equal(tactician.aiCrossbowReady, state.time + 4.5);
  assert.equal(tactician.jump, null);
  tactician.action = null;
  tactician.hp = Math.floor(tactician.maxHp * .44);
  Battle.step(state, .05);
  assert.equal(tactician.action?.kind, 'aerial');
  assert.equal(tactician.aiBackLeapReady, state.time + 8);
  assert.ok(tactician.aiCrossbowReady > state.time);
});

test('all four frontier armies get one commander with medicine outside the 18 soldiers', () => {
  const keys = Object.keys(Battle.commanders);
  const armies = ['ally', 'enemy', 'third', 'fourth'];
  const choices = Object.fromEntries(armies.slice(1).map(side => [side, new Set()]));
  let mixed = false;
  for (const seed of [.05, .10, .20, .25, .40, .65, .70, .80]) {
    const options = { mode: 'frontier', player: 'tactician', random: () => seed };
    const state = Battle.create(options);
    const leaders = armies.map(side => state.units[state.frontier.armies[side].commander]);
    assert.deepEqual(leaders.map(unit => unit.side), armies);
    assert.equal(leaders[0], Battle.player(state));
    assert.equal(leaders[0].profile.commanderKey, 'tactician');
    assert.equal(state.units.filter(unit => unit.profile.role === 'commander').length, 4);
    assert.ok(leaders.every(unit => unit.medicine.carried && keys.includes(unit.profile.commanderKey)));
    assert.deepEqual(armies.map(side => Frontier.soldierCount(state, side)), [18, 18, 18, 18]);
    const replay = Battle.create(options);
    assert.deepEqual(replay.units.filter(unit => unit.profile.commanderKey).map(unit => unit.profile.commanderKey),
      leaders.map(unit => unit.profile.commanderKey));
    const aiKeys = leaders.slice(1).map(unit => unit.profile.commanderKey);
    mixed ||= new Set(aiKeys).size > 1;
    aiKeys.forEach((key, i) => choices[armies[i + 1]].add(key));
  }
  assert.ok(mixed && Object.values(choices).every(keysForSide => keysForSide.size === keys.length));
});

test('the bow commander can be selected in battles and training', () => {
  for (const mode of ['battle', 'dummy', 'duel', 'commander', 'frontier']) {
    const state = Battle.create({ mode, player: 'bowmaster', opponent: 'bowmaster', lineup: 'both', random: () => .87 });
    assert.equal(Battle.player(state).profile, Battle.commanders.bowmaster);
    if (mode === 'battle' || mode === 'duel') assert.ok(state.units.some(unit => unit.side === 'enemy' &&
      unit.profile === Battle.commanders.bowmaster));
  }
});

test('the bow commander pierces in contact order and a frontal shield intercepts the arrow', () => {
  for (const [shieldFacing, guard, shieldDamage, lastDamage] of [[-1, 0, 44, 0], [-1, 2, 22, 0], [1, 2, 146, 218]]) {
    const state = Battle.create({ mode: 'commander', player: 'bowmaster' });
    const [source, last, shield, first, ...others] = state.units;
    Object.assign(source, { x: 210, y: 420 });
    for (const target of state.units.slice(1)) Object.assign(target, { dummy: true, hp: 2000, maxHp: 2000 });
    Object.assign(first, { x: 410, y: 420 });
    Object.assign(shield, { x: 610, y: 420, facing: shieldFacing, guard });
    Object.assign(last, { x: 1190, y: 420 });
    others.forEach((unit, index) => Object.assign(unit, { x: 450 + index * 100, y: 520 }));
    Battle.begin(state);
    assert.ok(Battle.act(state, 'skill', { x: 1 }));
    step(state, 1.2);
    assert.deepEqual([first, shield, last].map(unit => 2000 - unit.hp), [336, shieldDamage, lastDamage]);
    assert.ok(others.every(unit => unit.hp === 2000));
  }
});

test('the bow commander releases three widening fans and halves only repeat hits in each round', () => {
  const state = Battle.create({ mode: 'dummy', player: 'bowmaster' });
  const [source, target] = state.units;
  Object.assign(target, { x: source.x + 80, y: source.y, profile: Battle.commanders.bowmaster });
  Battle.begin(state);
  assert.ok(Battle.act(state, 'volley', { x: 1 }));
  const rounds = new Map();
  const hits = new Map();
  for (let i = 0; i < 48; i++) {
    Battle.step(state, 1 / 60);
    for (const arrow of state.arrows) {
      if (!rounds.has(arrow.roundHits)) rounds.set(arrow.roundHits, new Set());
      rounds.get(arrow.roundHits).add(arrow.dy);
    }
    for (const effect of impacts(state)) hits.set(effect.id, effect.contacts[0].amount);
  }
  assert.deepEqual([...rounds.values()].map(angles => angles.size), [5, 5, 5]);
  const widest = [...rounds.values()].map(angles => Math.max(...angles));
  assert.ok(widest[0] < widest[1] && widest[1] < widest[2]);
  const amounts = [...hits.values()];
  assert.equal(amounts.filter(amount => amount === 36).length, 3);
  assert.equal(amounts.filter(amount => amount === 18).length, 12);
  assert.equal(target.maxHp - target.hp, 324);
  assert.equal(Battle.act(state, 'volley'), false);
});

test('the bow commander fans out to hit enemies on separate lanes', () => {
  const state = Battle.create({ mode: 'commander', player: 'bowmaster' });
  const [source, north, , south] = state.units;
  for (const unit of state.units.slice(1)) Object.assign(unit, { x: 1280, dummy: true });
  Object.assign(north, { x: source.x + 300, y: source.y - 54 });
  Object.assign(south, { x: source.x + 300, y: source.y + 54 });
  Battle.begin(state);
  assert.ok(Battle.act(state, 'volley', { x: 1 }));
  step(state, 1);
  assert.ok(north.hp < north.maxHp);
  assert.ok(south.hp < south.maxHp);
});

test('the bow commander can walk through a draw and roll out of recovery once the arrow is loose', () => {
  const state = Battle.create({ mode: 'dummy', player: 'bowmaster' });
  const source = Battle.player(state);
  Battle.begin(state);
  assert.ok(Battle.act(state, 'attack'));
  const startY = source.y;
  step(state, .08, { y: 1 });
  assert.ok(source.y > startY && source.y - startY < source.profile.speed * .08);
  assert.equal(Battle.act(state, 'dash', { y: 1 }), false);
  step(state, .11);
  assert.ok(source.action.hit && state.arrows.length === 1);
  const rollY = source.y;
  assert.ok(Battle.act(state, 'dash', { y: 1 }));
  assert.equal(source.action, null);
  assert.equal(source.dashCooldown, Battle.DASH_COOLDOWN * .75);
  step(state, .25);
  assert.ok(source.y - rollY > 70);
  assert.ok(Battle.act(state, 'attack'));
});

test('the bow commander buffs arrows at release, including individual volley rounds', () => {
  for (const kind of ['attack', 'skill', 'volley']) {
    const state = Battle.create({ mode: 'duel', player: 'bowmaster' });
    const [source, target] = state.units;
    target.dummy = true;
    Battle.begin(state);
    assert.ok(Battle.act(state, 'jump'));
    if (kind === 'volley') step(state, .15);
    assert.ok(Battle.act(state, kind, { x: 1 }));
    step(state, .49);
    assert.equal(state.arrows.length, kind === 'volley' ? 15 : 1);
    const shape = kind === 'attack' ? source.profile.attacks[0].shape : source.profile[kind];
    const boosted = state.arrows.filter(arrow => arrow.elevation > 0);
    assert.equal(boosted.length, kind === 'volley' ? 10 : 1);
    for (const arrow of boosted) {
      assert.equal(arrow.shape.damage, (shape.damage ?? source.profile.damage) * 1.15);
      assert.equal(arrow.shape.knock, shape.knock * 1.25);
    }
    const grounded = state.arrows.filter(arrow => !arrow.elevation);
    assert.ok(grounded.every(arrow => arrow.shape.damage === shape.damage && arrow.shape.knock === shape.knock));
  }
});

test('the bow commander buffers a jump shot during the last part of quick shot cooldown', () => {
  const state = Battle.create({ mode: 'dummy', player: 'bowmaster' });
  const source = Battle.player(state);
  Battle.begin(state);
  assert.ok(Battle.act(state, 'attack'));
  step(state, .48);
  assert.ok(!source.action && source.attackCooldown > 0);
  assert.ok(Battle.act(state, 'jump'));
  assert.ok(Battle.act(state, 'attack'));
  step(state, .32);
  assert.ok(state.arrows.some(arrow => arrow.elevation > 0));
});

test('frontier AI overrides and recruitment preserve commander slots in combat and spectator modes', () => {
  const spectator = Battle.create({ mode: 'frontier', spectator: true });
  assert.equal(spectator.units.filter(unit => unit.profile.commanderKey).length, 4);
  const cavalryTest = Battle.create({ mode: 'frontier', cavalryTest: true });
  assert.ok(!cavalryTest.units.some(unit => unit.profile.commanderKey || unit.special === 'strategist'));
  assert.equal(Battle.create({ mode: 'frontier', aiCommander: false }).units.filter(unit => unit.profile.commanderKey).length, 1);
  const aiCommanders = { enemy: 'tactician', third: 'vanguard', fourth: 'tactician' };
  const state = Battle.create({ mode: 'frontier', aiCommanders });
  assert.deepEqual(Object.fromEntries(Object.keys(aiCommanders).map(side =>
    [side, state.units[state.frontier.armies[side].commander].profile.commanderKey])), aiCommanders);
  const legacy = Battle.create({ mode: 'frontier', aiCommander: { side: 'fourth', commanderKey: 'vanguard' } });
  assert.equal(legacy.units[legacy.frontier.armies.fourth.commander].profile.commanderKey, 'vanguard');
  Battle.begin(state);
  for (const side of Object.keys(aiCommanders)) {
    const leader = state.units[state.frontier.armies[side].commander];
    leader.hp = 0;
    assert.equal(Battle.reinforce(state, side), true);
    assert.equal(Frontier.soldierCount(state, side), 21);
    assert.deepEqual(state.units.filter(unit => unit.side === side && unit.profile.commanderKey), [leader]);
    assert.equal(leader.hp, 0);
  }
});

function isolatedFrontierCommander(side = 'enemy', commanderKey = 'tactician') {
  const state = Battle.create({ mode: 'frontier', random: () => .5, aiCommanders: { [side]: commanderKey } });
  const leader = state.units[state.frontier.armies[side].commander];
  for (const unit of state.units) if (unit !== leader && !unit.structure) unit.hp = 0;
  for (const army of Object.values(state.frontier.armies)) {
    army.recruitAt = Infinity;
    army.decisionAt = Infinity;
  }
  Battle.begin(state);
  return { state, leader, post: state.frontier.points[leader.camp.supplyPost] };
}

test('a wounded enemy commander waits .8 seconds for medicine, then continues to camp until 62% health', () => {
  const { state, leader, post } = isolatedFrontierCommander();
  Object.assign(post, { owner: leader.side, claimant: null });
  Object.assign(leader, { x: post.x - 280, y: post.y, hp: 300 });
  const { medicine } = leader;
  medicine.carried = false;
  const x = leader.x;
  advanceSeconds(state, .36);
  assert.ok(leader.retreating && leader.x > x + 110 && leader.x < x + 125);
  assert.equal(Frontier.inPost(post, leader), false);
  for (let frame = 0; frame < 60 && !Frontier.inPost(post, leader); frame++) Battle.step(state, 1 / 60);
  assert.ok(Frontier.inPost(post, leader));
  advanceSeconds(state, .79);
  assert.equal(medicine.carried, false);
  advanceSeconds(state, .01);
  assert.equal(medicine.carried, true);
  assert.ok(post.medicineRestockAt > state.time);
  advanceSeconds(state, 1.25);
  assert.equal(leader.hp, 675);
  assert.ok(leader.retreating && medicine.returnToAidStation);
  for (let frame = 0; frame < 360 && leader.retreating; frame++) Battle.step(state, .05);
  assert.ok(leader.hp >= leader.maxHp * .62);
  assert.equal(leader.retreating, false);
  assert.equal(medicine.carried, true);
});

test('all frontier commanders take the gate route out to their own infantry', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .66,
    aiCommanders: { enemy: 'tactician', third: 'vanguard', fourth: 'tactician' } });
  const leaders = state.units.filter(unit => unit.profile.commanderKey);
  const leftCamp = new Set();
  const accompanied = new Set();
  Battle.begin(state);
  for (let i = 0; i < 320; i++) {
    Battle.step(state, .05, { auto: true });
    for (const unit of leaders) {
      const { camp } = unit;
      const outside = camp.facing * (unit.x - camp.x);
      if (outside > 120) leftCamp.add(unit.side);
      if (outside > 440 && state.units.some(soldier => soldier.side === unit.side && soldier.hp > 0 &&
          !soldier.structure && soldier.profile.role !== 'commander' &&
          Math.hypot(soldier.x - unit.x, soldier.y - unit.y) < 400)) accompanied.add(unit.side);
    }
  }
  assert.deepEqual([...leftCamp].sort(), ['ally', 'enemy', 'fourth', 'third']);
  assert.deepEqual(accompanied, leftCamp);
});

test('each AI commander can cross its own gate inward and replenish medicine at its aid station', () => {
  const aiCommanders = { enemy: 'tactician', third: 'vanguard', fourth: 'tactician' };
  for (const [side, key] of Object.entries(aiCommanders)) {
    const { state, leader } = isolatedFrontierCommander(side, key);
    const camp = leader.camp;
    const station = Frontier.commanderAidStation(leader);
    const hp = Math.floor(leader.maxHp * .21);
    Object.assign(leader, { x: camp.x + camp.facing * 410, y: camp.y + 100, hp });
    const { medicine } = leader;
    medicine.carried = false;
    let passedGate = false;
    for (let i = 0; i < 360 && Math.hypot(leader.x - station.x, leader.y - station.y) > station.radius; i++) {
      Battle.step(state, .025, { auto: true });
      passedGate ||= Math.hypot(leader.x - camp.x, leader.y - camp.y) < 65;
    }
    assert.ok(passedGate, side);
    assert.ok(Math.hypot(leader.x - station.x, leader.y - station.y) < station.radius, side);
    advanceSeconds(state, 1.99);
    assert.equal(leader.hp, hp, side);
    assert.equal(medicine.carried, false, side);
    advanceSeconds(state, .01);
    assert.equal(medicine.carried, true, side);
    advanceSeconds(state, 1);
    assert.equal(leader.hp - hp, leader.maxHp * .09, side);
    assert.ok(leader.retreating, side);
    for (let i = 0; i < 200 && leader.retreating; i++) Battle.step(state, .05);
    assert.ok(leader.hp >= leader.maxHp * .62 && leader.hp < leader.maxHp * .626, side);
    assert.equal(leader.retreating, false, side);
  }
});

test('AI retreat enters below 35% and retains the 62% recovery threshold', () => {
  const { state, leader, post } = isolatedFrontierCommander();
  Object.assign(leader, { x: post.x - 300, y: post.y });
  for (const [hp, expected] of [[525, false], [524, true], [825, true], [929, true], [930, false], [600, false]]) {
    leader.hp = hp;
    Battle.step(state, 1 / 60);
    assert.equal(leader.retreating, expected, String(hp));
  }
});

test('a damaging hit interrupts AI treatment and slows a retreat for .75 seconds without a banner speed bonus', () => {
  const { state, leader, post } = isolatedFrontierCommander();
  Object.assign(leader, { x: post.x - 530, y: post.y, hp: 300, bannerBuff: { until: 10, source: leader.index } });
  function speed(dt) {
    const { x, y } = leader;
    Battle.step(state, dt);
    return Math.hypot(leader.x - x, leader.y - y) / dt;
  }
  const pace = leader.profile.speed * .96;
  assert.ok(Math.abs(speed(.05) - pace) < 1e-7);
  const attacker = state.units.find(unit => unit.side === 'ally' && unit.profile.role === 'warrior');
  Object.assign(attacker, { hp: attacker.maxHp, x: leader.x - 75, y: leader.y,
    action: { kind: 'attack', attackStage: 1, dx: 1, dy: 0, left: 0, recovery: .16, hit: false } });
  Object.assign(leader.medicine, { bandageLeft: .4, postTime: .8 });
  Battle.step(state, 1 / 60);
  assert.ok(leader.hp < 300);
  assert.equal(leader.retreatSlowUntil, state.time + .75);
  assert.equal(leader.medicine.bandageLeft, 0);
  assert.equal(leader.medicine.postTime, 0);
  attacker.hp = 0;
  leader.knockX = leader.knockY = 0;
  assert.ok(Math.abs(speed(.02) - pace * .85) < 1e-7);
  advanceSeconds(state, .70);
  assert.ok(state.time < leader.retreatSlowUntil);
  leader.sprint = null;
  assert.ok(Math.abs(speed(.05) - pace) < 1e-7);
});

test('a tactical retreat cannot leap while slowed and waits eight seconds for another escape leap', () => {
  const { state, leader, post } = isolatedFrontierCommander();
  Object.assign(leader, { x: post.x - 530, y: post.y, hp: 300, retreatSlowUntil: .75 });
  const pursuer = state.units.find(unit => unit.side === 'ally' && unit.profile.role === 'warrior');
  function closeIn() {
    leader.x = post.x - 530;
    Object.assign(pursuer, { hp: pursuer.maxHp, x: leader.x - 130, y: leader.y, action: { hit: true, left: 90 } });
  }
  closeIn();
  Battle.step(state, .05);
  assert.ok(leader.retreating && !leader.jump);
  state.time = leader.retreatSlowUntil;
  closeIn();
  Battle.step(state, .05);
  assert.equal(leader.action.kind, 'aerial');
  const ready = leader.aiBackLeapReady;
  assert.equal(ready, state.time + 8);
  advanceSeconds(state, .60);
  closeIn();
  Battle.step(state, .05);
  assert.equal(leader.action, null);
  state.time = ready;
  closeIn();
  Battle.step(state, .05);
  assert.equal(leader.action.kind, 'aerial');
});

test('rear cavalry does not turn a withdrawing vanguard into a spear brace', () => {
  for (const wounded of [false, true]) {
    const { state, leader, post } = isolatedFrontierCommander('enemy', 'vanguard');
    assert.equal(leader.brace, 0);
    Object.assign(leader, { x: post.x - 280, y: post.y, facing: 1, dx: 1, hp: wounded ? 360 : leader.maxHp });
    if (wounded) Object.assign(leader, { brace: 1, braceUntil: state.time + 1 });
    const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
    Object.assign(rider, { hp: rider.maxHp, x: leader.x - 320, y: leader.y, dx: 1, dy: 0, facing: 1 });
    Object.assign(rider.cavalryRun, { stage: 'charge', heading: 0, speed: FrontierCavalry.CHARGE_SPEED, forward: 550 });
    Battle.step(state, 1 / 60);
    assert.equal(leader.retreating, wounded);
    assert.equal(leader.facing, wounded ? 1 : -1);
    if (wounded) {
      assert.equal(leader.brace, 0);
      assert.equal(leader.braceUntil, 0);
    } else assert.ok(leader.brace > 0);
  }
});

test('frontier riders prioritize a retreating or critically wounded commander beyond ordinary notice range', () => {
  const { state, leader } = isolatedFrontierCommander();
  state.frontier.passBattleStarted = true;
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  const soldier = state.units.find(unit => unit.side === leader.side && unit.profile.role === 'tank');
  Object.assign(soldier, { hp: soldier.maxHp, x: 640, y: 0, facing: -1 });
  for (const [gap, hp, retreating, expected] of [
    [1180, leader.maxHp, false, soldier], [1180, 350, false, leader],
    [1180, 700, true, leader], [1281, 350, true, soldier],
  ]) {
    Object.assign(rider, { hp: rider.maxHp, x: 0, y: 0, dx: 1, dy: 0, facing: 1 });
    Object.assign(rider.cavalryRun, FrontierCavalry.rider(1), { checkAt: 0, target: null, clearance: 0 });
    Object.assign(leader, { x: gap, y: 0, hp, retreating });
    walkOnOpenGround(state, rider, { x: 300, y: 0 });
    assert.equal(rider.cavalryRun.target, expected.index);
  }
});

test('frontier infantry accelerates after a retreating commander and still answers a point-blank threat', () => {
  for (const [retreating, gap] of [[true, 130], [true, 64], [false, 130]]) {
    const { state, leader, post } = isolatedFrontierCommander('enemy', 'vanguard');
    const soldier = state.units.find(unit => unit.side === 'enemy' && unit.profile.role === 'tank');
    const pursuer = state.units.find(unit => unit.side === 'ally' && unit.profile.role === 'warrior');
    Object.assign(pursuer, { hp: pursuer.maxHp, x: post.x - 440, y: post.y, skillCooldown: 20 });
    Object.assign(leader, { x: pursuer.x + 245, y: post.y, hp: retreating ? 360 : leader.maxHp,
      retreating, action: { hit: true, left: 100 } });
    Object.assign(soldier, { hp: soldier.maxHp, x: pursuer.x - gap, y: post.y, action: { hit: true, left: 100 } });
    const x = pursuer.x;
    Battle.step(state, .05, { auto: true });
    if (gap === 64) {
      assert.equal(pursuer.action?.dx, -1);
    } else {
      const expected = pursuer.profile.speed * .05 * (retreating ? .84 : -.73);
      assert.ok(Math.abs(pursuer.x - x - expected) < 1e-7);
    }
  }
});

test('AI pickup progress resets on leaving a post or starting an action', () => {
  const { state, leader, post } = isolatedFrontierCommander();
  post.owner = leader.side;
  Object.assign(leader, { hp: 300, x: post.x, y: post.y });
  const { medicine } = leader;
  medicine.carried = false;
  advanceSeconds(state, .50);
  assert.ok(medicine.postTime > .49 && !medicine.carried);
  leader.x = post.x - post.halfWidth - 70;
  Battle.step(state, 1 / 60);
  assert.equal(medicine.postTime, 0);
  leader.x = post.x;
  advanceSeconds(state, .50);
  assert.ok(medicine.postTime > .49 && !medicine.carried);
  leader.action = { hit: true, left: 1 };
  Battle.step(state, 1 / 60);
  assert.equal(medicine.postTime, 0);
  leader.action = null;
  advanceSeconds(state, .8);
  assert.equal(medicine.carried, true);
});

test('AI commanders can restock at their safe aid station repeatedly while the gate stands', () => {
  const { state, leader } = isolatedFrontierCommander();
  const station = Frontier.commanderAidStation(leader);
  const { medicine } = leader;
  for (let i = 0; i < 3; i++) {
    Object.assign(leader, { x: station.x, y: station.y, hp: 300 });
    Object.assign(medicine, { carried: false, campTime: 0 });
    Battle.step(state, .05);
    assert.equal(leader.retreating, true);
    advanceSeconds(state, 8);
    assert.equal(leader.retreating, false);
    assert.ok(leader.hp >= leader.maxHp * .62);
    assert.equal(medicine.carried, true);
  }
});

test('a retreating or fallen gate defender increases its enemy siege Execute score', () => {
  const { state, leader } = isolatedFrontierCommander();
  const camp = state.arena.camps[0];
  const home = Frontier.roadNodes.indexOf(camp);
  const gate = Frontier.roadNodes.indexOf(leader.camp);
  const minCost = Frontier.roadNodes.map(() => 5);
  const nodeStats = Frontier.roadNodes.map(() => ({ enemyPower: 2 }));
  const score = node => Frontier.evaluateTargetUtility(state, camp, node, minCost, nodeStats,
    state.units.filter(unit => unit.hp > 0 && !unit.structure));
  const normal = score(gate).execute;
  const own = score(home);
  assert.ok(normal > 0);
  leader.retreating = true;
  assert.equal(score(gate).execute, normal * 1.15);
  leader.hp = 0;
  assert.equal(score(gate).execute, normal * 1.35);
  assert.deepEqual(score(home), own);
});

test('a tap between frames works once and a light strike leaves an already raised crossbow in place', () => {
  const { state, hero, foes: [foe] } = swordPractice([[90]], 'commander');
  Battle.step(state, 1 / 60, { flourishReleased: true });
  assert.equal(hero.action.kind, 'banner');
  advanceSeconds(state, .31);
  const buff = hero.bannerBuff;
  Battle.step(state, 1 / 60, { flourishReleased: true });
  assert.equal(hero.action, null);
  assert.equal(hero.bannerBuff, buff);
  advanceSeconds(state, .23, { flourish: true });
  Object.assign(foe, { dummy: false, action: { kind: 'attack', attackStage: 1, left: 0, recovery: .25,
    hit: false, dx: -1, dy: 0 } });
  advanceSeconds(state, 1 / 60, { flourish: true });
  assert.ok(hero.hp < hero.maxHp);
  assert.ok(hero.crossbow);
});

test('the AI tactician raises a banner with an escort and prioritizes an emergency route over an assault', () => {
  const duelWithEscorts = Battle.create({ lineup: 'both', player: 'vanguard', opponent: 'tactician' });
  const [, , tactician, escort] = duelWithEscorts.units;
  Battle.begin(duelWithEscorts);
  advanceSeconds(duelWithEscorts, .17);
  assert.equal(tactician.action.kind, 'banner');
  assert.equal(escort.bannerBuff.source, tactician.index);

  const state = Battle.create({ mode: 'frontier', player: 'vanguard' });
  const leader = state.units.find(unit => unit.side === 'enemy' && unit.profile.commanderKey);
  const army = state.frontier.armies.enemy;
  const alive = state.units.filter(unit => !unit.structure);
  const [home, enemyHome] = [leader.camp, state.arena.camps[0]];
  const soldier = alive.find(unit => unit.side === leader.side && unit !== leader);
  const attackNode = Frontier.roadNodes.indexOf(enemyHome);
  Object.assign(soldier, { squadRole: 'FIELD_SQUAD', targetNode: attackNode, x: leader.x - 160, y: leader.y });
  army.attackCamp = enemyHome;
  Frontier.objective(state, leader);
  assert.equal(leader.targetNode, attackNode);
  army.criticalThreat = { node: home.forwardPost };
  Frontier.objective(state, leader);
  assert.equal(leader.targetNode, home.forwardPost);
});

function ecologyPractice(options = {}) {
  const state = Battle.create({ mode: 'frontier', player: 'tactician', random: () => .5, ...options });
  Battle.begin(state);
  const hero = Battle.player(state);
  for (const unit of state.units) if (unit !== hero && !unit.structure && !unit.neutral) unit.hp = 0;
  for (const army of Object.values(state.frontier.armies)) {
    army.recruitAt = army.decisionAt = army.economyAt = Infinity;
  }
  return { state, hero, army: state.frontier.armies.ally };
}

function ecologyFighter(state, side, role, position) {
  const unit = state.units.find(actor => actor.side === side && actor.profile.role === role);
  Object.assign(unit, position, { hp: unit.maxHp, action: { hit: true, left: 120 }, stagger: 0, flash: 0,
    knockX: 0, knockY: 0, combo: null });
  return unit;
}

function ecologyStrike(state, source, facing, attackStage = 1) {
  source.action = { kind: 'attack', attackStage, left: 0, recovery: .24, dx: facing, dy: 0, hit: false };
  Battle.step(state, .025);
}

function ecologyEngine(state, role, side = 'ally') {
  const army = state.frontier.armies[side];
  assert.equal(Battle.economyCommand(state, role, side, true), true);
  advanceSeconds(state, Ecology.WORK_ORDERS[role].duration);
  const unit = state.units[army.engineSlots[role]];
  assert.equal(unit?.special, role);
  Object.assign(unit, { march: null, siegeOrder: null, engineAim: null, engineScanAt: 0 });
  return unit;
}

function ecologyHunters(state, side = 'ally') {
  const before = new Set(state.units);
  assert.equal(Battle.economyCommand(state, 'hunter', side, true), true);
  const batch = state.units.filter(unit => !before.has(unit) && unit.special === 'hunter');
  assert.equal(batch.length, 3);
  return batch;
}

test('all four perimeter roads link adjacent camps while the intact border gates and their wings seal the lanes', () => {
  const { state, hero } = ecologyPractice();
  const { arena, frontier: war } = state;
  const roads = arena.roads.filter(road => road.perimeter);
  assert.deepEqual(war.borderPasses.map(pass => pass.name), ['断风关', '寒水关', '松谷关', '白苇关']);
  for (const [index, pass] of war.borderPasses.entries()) {
    const { a, b } = roads[index];
    assert.equal(a.x === b.x, pass.vertical);
    assert.equal(a.y === b.y, !pass.vertical);
    assert.equal(Frontier.onRoad(a, b), true);
    assert.equal(Frontier.dryRoute(a, b), true);
    assert.equal(pass.gate.hp, Frontier.BORDER_GATE_HP);
    for (const campIndex of pass.ends) {
      const camp = arena.camps[campIndex];
      const connectionX = pass.vertical ? pass.x : camp.facing > 0 ? Math.min(a.x, b.x) : Math.max(a.x, b.x);
      const junction = { x: connectionX, y: camp.y };
      assert.equal(Frontier.onRoad(camp, junction), true);
      assert.equal(Frontier.canWalk(camp, junction), true);
    }
    const bank = Frontier.alongPass(pass, -205);
    const otherBank = Frontier.alongPass(pass, 205);
    assert.equal(Frontier.terrainSpeedScale({ ...hero, ...bank }), 1);
    for (const side of arena.camps.map(camp => camp.side)) {
      const unit = { ...hero, ...bank, side };
      assert.notDeepEqual(Frontier.travel(unit, otherBank.x, otherBank.y, false), otherBank, pass.id);
      assert.equal(Frontier.canFight(unit, otherBank), false, pass.id);
      assert.equal(Frontier.canFight(unit, pass.gate), true);
    }
    for (let flank = -260; flank <= 260; flank += 13) {
      const start = { ...hero, ...Frontier.alongPass(pass, -170, flank) };
      const end = Frontier.alongPass(pass, 170, flank);
      assert.notDeepEqual(Frontier.travel(start, end.x, end.y, false), end, `${pass.id} ${flank}`);
    }
    pass.gate.hp = 0;
    assert.deepEqual(Frontier.travel({ ...hero, ...bank }, otherBank.x, otherBank.y, false), otherBank);
    for (const flank of [-175, 175]) {
      const start = { ...hero, ...Frontier.alongPass(pass, -170, flank) };
      const end = Frontier.alongPass(pass, 170, flank);
      assert.notDeepEqual(Frontier.travel(start, end.x, end.y, false), end, pass.id);
    }
  }
  const practice = Battle.create({ mode: 'frontier', cavalryTest: true });
  assert.deepEqual(practice.frontier.borderPasses, []);
  assert.ok(!practice.units.some(unit => unit.passGuard));
});

test('idle hunters claim the neutral border, which rebuilds for its owner without entering the strategic posts', () => {
  const { state, army } = ecologyPractice();
  const pass = state.frontier.borderPasses.find(site => site.id === 'west');
  const { gate } = pass;
  assert.equal(pass.owner, null);
  assert.equal(gate.hp, 3600);
  assert.equal(state.units.filter(unit => unit.side === 'garrison' && !unit.structure).length, 0);
  for (const den of state.frontier.wildDens) {
    if (['west', 'south'].includes(den.zoneId)) state.units[den.beast].hp = 0;
  }
  const crew = ecologyHunters(state);
  crew.forEach((hunter, i) => Object.assign(hunter, Frontier.alongPass(pass, 420, (i - 1) * 38)));
  const closed = gate.hp;
  for (let frame = 0; frame < 100 && gate.hp === closed; frame++) Battle.step(state, .05);
  assert.ok(crew.every(hunter => hunter.huntPass?.gate === gate));
  const shot = Math.round(crew[0].profile.attacks[0].shape.damage * 1.65);
  assert.ok(shot >= 50 && shot <= 60);
  assert.equal((closed - gate.hp) % shot, 0);
  assert.ok(gate.hp < closed);
  for (let frame = 0; frame < 950 && !pass.owner; frame++) Battle.step(state, .05);
  assert.deepEqual([pass.owner, gate.side, gate.hp, gate.maxHp], ['ally', 'ally', 2000, 2000]);
  assert.equal(state.frontier.points.length, 9);
  assert.ok(state.frontier.points.every(post => post.name !== pass.name));
  assert.equal(army.conqueredCamps.size, 0);
  assert.ok(state.effects.some(effect => effect.cue === 'border-capture' && effect.name === pass.name && effect.side === 'ally'));

  const challenger = ecologyFighter(state, 'fourth', 'warrior', Frontier.alongPass(pass, -65));
  const shield = ecologyFighter(state, 'fourth', 'tank', Frontier.alongPass(pass, -65, 42));
  const nearBank = Frontier.alongPass(pass, -200);
  const farBank = Frontier.alongPass(pass, 200);
  assert.deepEqual(Frontier.travel({ ...crew[0], ...nearBank }, farBank.x, farBank.y, false), farBank);
  assert.notDeepEqual(Frontier.travel({ ...challenger, ...nearBank }, farBank.x, farBank.y, false), farBank);
  assert.equal(Frontier.canFight({ ...challenger, ...nearBank }, farBank), false);
  const home = state.arena.camps[0];
  Frontier.onDecisionTick(state, home, [challenger, shield]);
  const passNode = Frontier.roadNodes.findIndex(node => node.id === pass.id);
  assert.ok(!army.scoredTargets.some(target => target.node === passNode));
  assert.equal(army.criticalThreat, null);
  advanceSeconds(state, Frontier.CAPTURE_TIME + .05);
  assert.equal(pass.owner, 'ally');
  assert.deepEqual(pass.guards.map(slot => slot.unit.profile.weapon), ['shield', 'bow']);
  assert.equal(Frontier.soldierCount(state, 'ally'), 0);
  Object.assign(challenger, { hp: challenger.maxHp, x: pass.x, y: pass.y - 105 });
  gate.hp = 1;
  Object.assign(shield, { x: pass.x + 300, y: pass.y, hp: shield.maxHp });
  challenger.action = { kind: 'attack', attackStage: 1, left: 0, recovery: .24, dx: 0, dy: 1, structureAim: true, hit: false };
  Battle.step(state, .025);
  assert.deepEqual([pass.owner, gate.hp], ['fourth', 2000]);
});

test('hunter territories follow camp adjacency and only the camp gate last hitter unlocks more dens', () => {
  const { state, hero } = ecologyPractice();
  assert.deepEqual(Object.fromEntries(state.arena.camps.map(camp =>
    [camp.side, [...Frontier.allowedWildZones(state, camp.side)]])), Frontier.CAMP_ADJACENT_ZONES);
  const far = state.frontier.wildDens.find(den => den.zoneId === 'east');
  const near = state.frontier.wildDens.find(den => den.zoneId === 'west');
  for (const den of state.frontier.wildDens) if (den !== near && den !== far) state.units[den.beast].hp = 0;
  const [hunter, ...rest] = ecologyHunters(state);
  for (const other of rest) other.stagger = 120;
  Battle.step(state, .05);
  assert.equal(hunter.huntDen, near);
  state.units[near.beast].hp = 0;
  Battle.step(state, .05);
  assert.equal(hunter.huntDen, null);
  assert.ok(['west', 'south'].includes(hunter.huntPass?.gate.borderPass.id));

  const enemyGate = state.units[state.frontier.armies.enemy.gate];
  Object.assign(enemyGate, { hp: 90 });
  Object.assign(hero, { x: enemyGate.x - 80, y: enemyGate.y });
  ecologyStrike(state, hero, 1);
  assert.ok(enemyGate.hp > 0 && enemyGate.hp < 90);
  assert.deepEqual([...Frontier.allowedWildZones(state, 'ally')], ['west', 'south']);
  ecologyStrike(state, hero, 1);
  ecologyStrike(state, hero, 1);
  assert.equal(enemyGate.hp, 0);
  assert.deepEqual([...state.frontier.armies.ally.conqueredCamps], ['enemy']);
  assert.equal(state.frontier.armies.fourth.conqueredCamps.size, 0);
  assert.deepEqual([...Frontier.allowedWildZones(state, 'ally')], ['west', 'south', 'north', 'east']);
  Object.assign(hunter, { x: far.center.x - 220, y: far.center.y, huntScanAt: 0, action: null });
  Battle.step(state, .05);
  assert.equal(hunter.huntDen, far);
  assert.ok(!hunter.huntPass);
});

test('idle hunters look beyond their home passes when those roads are already open', () => {
  const { state } = ecologyPractice();
  for (const den of state.frontier.wildDens) state.units[den.beast].hp = 0;
  for (const pass of state.frontier.borderPasses.filter(site => ['west', 'south'].includes(site.id))) {
    pass.gate.hp = 0;
    Frontier.breach(state, pass.gate, 'ally');
  }
  const [hunter] = ecologyHunters(state);
  Battle.step(state, .05);
  assert.ok(['north', 'east'].includes(hunter.huntPass?.gate.borderPass.id));
});



test('a border gate absorbs ordinary strikes and arrows but one ram hit claims its direct route', () => {
  const { state } = ecologyPractice();
  const { armies, borderPasses } = state.frontier;
  const pass = borderPasses.find(site => site.id === 'north');
  const { gate } = pass;
  const spear = ecologyFighter(state, 'fourth', 'warrior', Frontier.alongPass(pass, -108));
  ecologyStrike(state, spear, 1);
  assert.equal(gate.maxHp - gate.hp, Math.round(spear.profile.damage * .28));
  spear.hp = 0;
  const bow = ecologyFighter(state, 'fourth', 'archer', Frontier.alongPass(pass, -250));
  const oldHp = gate.hp;
  ecologyStrike(state, bow, 1);
  advanceSeconds(state, .40);
  assert.equal(oldHp - gate.hp, Math.round(bow.profile.damage * .28));
  bow.hp = 0;

  const [northWest, northEast] = [state.arena.camps[3], state.arena.camps[1]];
  const targetNode = Frontier.roadNodes.indexOf(northEast);
  state.frontier.passBattleStarted = true;
  state.frontier.points[0].owner = state.frontier.points[northWest.forwardPost].owner = 'fourth';
  const closedCost = Frontier.computeHostileDijkstra(state, northWest, [], [Frontier.roadNodes.indexOf(northWest)]);
  const army = armies.fourth;
  army.attackCamp = northEast;
  army.iron = 400;
  const ram = ecologyEngine(state, 'ram', 'fourth');
  Object.assign(ram, Frontier.alongPass(pass, -330));
  const ramCost = Frontier.computeHostileDijkstra(state, northWest, [], [Frontier.roadNodes.indexOf(northWest)]);
  assert.ok(closedCost.minCost[targetNode] >= ramCost.minCost[targetNode]);
  assert.equal(Frontier.siegeTarget(state, ram), gate);
  for (let frame = 0; frame < 100 && army.stats.ramSiegeHits === 0; frame++) Battle.step(state, .05);
  assert.ok(Math.round(ram.profile.damage * 1.45) >= Frontier.BORDER_GATE_HP);
  assert.equal(army.stats.ramSiegeHits, 1);
  assert.equal(gate.hp, 2000);
  assert.equal(pass.owner, 'fourth');
  assert.equal(Frontier.siegeTarget(state, ram), state.units[armies.enemy.gate]);
  const openCost = Frontier.computeHostileDijkstra(state, northWest, [], [Frontier.roadNodes.indexOf(northWest)]);
  assert.ok(openCost.minCost[targetNode] < ramCost.minCost[targetNode]);
  const otherBank = Frontier.alongPass(pass, 260);
  assert.deepEqual(Frontier.travel(ram, otherBank.x, otherBank.y, false), otherBank);
});

test('a screened catapult can bombard an intact border gate without opening it prematurely', () => {
  const { state } = ecologyPractice();
  const { armies, borderPasses } = state.frontier;
  const army = armies.fourth;
  const pass = borderPasses.find(site => site.id === 'north');
  state.frontier.passBattleStarted = true;
  state.frontier.points[0].owner = state.frontier.points[state.arena.camps[3].forwardPost].owner = 'fourth';
  army.attackCamp = state.arena.camps[1];
  army.iron = 800;
  ecologyEngine(state, 'ram', 'fourth').stagger = 20;
  const cart = ecologyEngine(state, 'catapult', 'fourth');
  Object.assign(cart, Frontier.alongPass(pass, -735));
  ecologyFighter(state, 'fourth', 'tank', Frontier.alongPass(pass, -394));
  for (let frame = 0; frame < 34 && state.frontier.stones.length === 0; frame++) Battle.step(state, .05);
  const [shot] = state.frontier.stones;
  assert.deepEqual([shot.x, shot.y], [pass.x, pass.y]);
  assert.equal(pass.gate.hp, Frontier.BORDER_GATE_HP);
  advanceSeconds(state, 1.2);
  assert.equal(pass.gate.hp, Frontier.BORDER_GATE_HP - 660);
  const from = { ...cart, ...Frontier.alongPass(pass, -202) };
  const to = Frontier.alongPass(pass, 202);
  assert.notDeepEqual(Frontier.travel(from, to.x, to.y, false), to);
});

test('owned border towers fire physical arrows and replace only their own two local guards', () => {
  const { state } = ecologyPractice();
  const pass = state.frontier.borderPasses.find(pass => pass.id === 'north');
  const { gate } = pass;
  gate.hp = 0;
  Frontier.breach(state, gate, 'fourth');
  const invader = ecologyFighter(state, 'enemy', 'tank', Frontier.alongPass(pass, -459));
  invader.guard = 120;
  advanceSeconds(state, 1.30);
  assert.equal(state.arrows.length, 0);
  Battle.step(state, .05);
  const shot = state.arrows.find(arrow => arrow.source === gate.index);
  assert.deepEqual([shot.shape.range, shot.shape.speed, shot.shape.damage], [480, 1150, 36]);
  assert.equal(shot.side, 'fourth');
  assert.equal(invader.hp, invader.maxHp);
  assert.ok(Math.abs(pass.shotAt - state.time - 1.35) < 1e-8);
  advanceSeconds(state, .50);
  const impact = impacts(state).find(effect => effect.source === gate.index);
  assert.equal(impact.contacts[0].target, invader.index);
  assert.equal(impact.contacts[0].guarded, true);
  assert.equal(invader.hp, invader.maxHp - Math.round(36 * .80 * .50));
  invader.hp = 0;
  const enemy = state.frontier.armies.enemy;
  enemy.grain = 36;
  const [hunter] = ecologyHunters(state, 'enemy');
  const obstruction = { x: gate.x, y: gate.y + pass.halfSpan + 35 };
  Object.assign(hunter, obstruction, { stagger: 100 });
  assert.equal(Frontier.canFight(gate, hunter), false);
  advanceSeconds(state, 1.30);
  assert.ok(!state.arrows.some(arrow => arrow.source === gate.index));
  Object.assign(hunter, Frontier.alongPass(pass, -459));
  Battle.step(state, .05);
  assert.ok(state.arrows.some(arrow => arrow.source === gate.index));
  advanceSeconds(state, .50);
  assert.equal(hunter.hp, hunter.maxHp - 36);
  hunter.hp = 0;

  const [shield, archer] = pass.guards;
  const original = shield.unit;
  original.hp = 0;
  Battle.step(state, .05);
  const due = shield.readyAt;
  assert.ok(Math.abs(due - state.time - 35) < 1e-8);
  state.time = due - .1;
  Battle.step(state, .05);
  assert.equal(shield.unit, original);
  state.time = due;
  Battle.step(state, .05);
  assert.notEqual(shield.unit, original);
  assert.equal(shield.unit.profile.weapon, 'shield');
  const homeGate = state.units[state.frontier.armies.fourth.gate];
  const lastArcher = archer.unit;
  lastArcher.hp = homeGate.hp = 0;
  Battle.step(state, .05);
  assert.equal(pass.owner, null);
  assert.equal(pass.guards.length, 0);
  assert.equal(gate.hp, 3600);
});

test('strategist formations inherit manual routes while a wounded AI commander retreats to use medicine', () => {
  const { state, hero, army } = ecologyPractice();
  const strategist = state.units[army.strategist];
  strategist.hp = strategist.maxHp;
  const home = state.arena.camps[0];
  assert.equal(Battle.player(state), hero);
  const medicine = hero.medicine;
  const before = { x: hero.x, y: hero.y, hp: hero.hp };
  hero.skillCooldown = 2.5;
  assert.equal(Battle.switchFrontierControl(state), true);
  assert.equal(Battle.player(state), strategist);
  assert.deepEqual({ x: hero.x, y: hero.y, hp: hero.hp }, before);
  assert.equal(hero.medicine, medicine);
  assert.equal(hero.skillCooldown, 2.5);
  assert.equal(Battle.act(state, 'attack'), false);
  const sentry = ecologyFighter(state, 'ally', 'tank', { x: home.x + 870, y: home.y + 72 });
  Object.assign(hero, { x: home.x + 850, y: home.y });
  const direction = { x: home.x + 2600, y: home.y };
  assert.equal(Battle.issueMovement(state, [hero.index, sentry.index, strategist.index], direction), false);
  assert.equal(Battle.issueMovement(state, [hero.index, sentry.index], direction), true);
  assert.equal(strategist.manualOrder, undefined);
  assert.notEqual(hero.manualOrder.point.x, sentry.manualOrder.point.x);
  assert.ok(state.effects.some(effect => effect.type === 'move-order'));
  advanceSeconds(state, .45);
  assert.ok(hero.x > home.x + 900);
  const forward = hero.x;
  const manualOrder = hero.manualOrder;
  hero.hp = Math.floor(hero.maxHp * .19);
  advanceSeconds(state, .40);
  assert.ok(hero.x < forward - 40);
  assert.equal(hero.retreating, true);
  assert.equal(hero.manualOrder, manualOrder);
  assert.equal(medicine.carried, true);
  advanceSeconds(state, 14);
  assert.ok(hero.hp >= hero.maxHp * .62);
  assert.equal(hero.retreating, false);
  assert.equal(hero.manualOrder, manualOrder);
  assert.equal(Battle.switchFrontierControl(state), true);
  assert.equal(Battle.player(state), hero);
  assert.equal(hero.medicine, medicine);
});

test('strategist orders affect only selected units, with shared stance cooldown and protected camp', () => {
  const { state, army } = ecologyPractice();
  const unit = state.units[army.strategist];
  unit.hp = unit.maxHp;
  assert.equal(Battle.switchFrontierControl(state), true);
  const { camp } = unit;
  const soldier = ecologyFighter(state, 'ally', 'warrior', { x: camp.x + 750, y: camp.y });
  Object.assign(soldier, { squadRole: 'RALLYING', squadTactic: 'FORMATION_PUSH' });
  const reserve = ecologyFighter(state, 'ally', 'tank', { x: camp.x + 810, y: camp.y + 80 });
  const selection = [soldier.index];
  assert.equal(Battle.issueFieldOrder(state, 'hold', []), false);
  assert.equal(Battle.issueFieldOrder(state, 'hold', selection), true);
  assert.equal(soldier.tacticalOrder.kind, 'hold');
  assert.equal(reserve.tacticalOrder, undefined);
  assert.equal(Battle.issueFieldOrder(state, 'withdraw', selection), true);
  assert.equal(soldier.tacticalOrder.kind, 'withdraw');
  assert.equal(Battle.issueFieldOrder(state, 'advance', selection), true);
  assert.equal(soldier.squadRole, 'FIELD_SQUAD');
  assert.equal(soldier.advanceUntil, state.time + 5);
  assert.equal(army.chargeReadyAt, state.time + 15);
  assert.equal(Battle.issueFieldOrder(state, 'advance', selection), false);
  assert.equal(Ecology.speed(soldier), 1.35);
  assert.equal(Ecology.speed(reserve), 1);
  assert.equal(Battle.issueFieldOrder(state, 'auto', selection), true);
  assert.equal(soldier.tacticalOrder, null);
  assert.equal(Ecology.speed(soldier), 1);
  assert.equal(Battle.issueBattleStance(state, 'focus', selection), true);
  assert.equal(soldier.battleStance, 'focus');
  assert.notEqual(reserve.battleStance, 'focus');
  assert.equal(Battle.issueBattleStance(state, 'wall', []), false);
  const before = { x: unit.x, y: unit.y };
  advanceSeconds(state, 2.5, { x: camp.facing });
  assert.deepEqual({ x: unit.x, y: unit.y }, before);
  advanceSeconds(state, 3.5);
  assert.equal(Battle.issueBattleStance(state, 'wall', []), true);
  assert.equal(army.battleStance, 'wall');
  const assailant = ecologyFighter(state, 'enemy', 'warrior', { x: unit.x - 70, y: unit.y });
  ecologyStrike(state, assailant, 1);
  assert.equal(unit.hp, unit.maxHp);
  assert.equal(unit.stagger, 0);
  state.units[army.gate].hp = 0;
  Battle.step(state, .05);
  assert.equal(unit.hp, 0);
});

test('the strategist places orders and recruits immediately from the pavilion without materials for production', () => {
  const { state, army } = ecologyPractice();
  for (const home of state.arena.camps) {
    for (const [key, inside, depth] of [['smith', 245, -275], ['kitchen', 245, 275], ['workshop', 475, 0]]) {
      const building = state.arena.economyBuildings[home.side][key];
      assert.deepEqual([building.x, building.y], [home.x - home.facing * inside, home.y + depth]);
      assert.ok(Frontier.canWalk(Frontier.strategistStation(home), building.spawn));
    }
    const aid = Frontier.commanderAidStation(home);
    assert.deepEqual([aid.x, aid.y], [home.x - home.facing * 175, home.y - 120]);
  }
  const strategist = state.units[army.strategist];
  strategist.hp = strategist.maxHp;
  army.iron = 0;
  assert.equal(Battle.requestEconomy(state, 'smith-blood'), true);
  assert.equal(Battle.requestEconomy(state, 'smith-blood'), true);
  assert.equal(army.smithQueue[0].count, 2);
  assert.equal(army.iron, 0);
  assert.equal(Battle.switchFrontierControl(state), true);
  const before = { x: strategist.x, y: strategist.y };
  assert.equal(Battle.requestEconomy(state, 'cook-tiger'), true);
  assert.equal(Battle.requestEconomy(state, 'cook-tiger'), true);
  assert.equal(army.kitchenQueue[0].count, 2);
  assert.equal(strategist.commandAt, state.time);
  assert.equal(army.meat, 0);
  assert.deepEqual({ x: strategist.x, y: strategist.y }, before);
  assert.equal(Battle.requestEconomy(state, 'cook-tiger', 'remove'), true);
  assert.equal(army.kitchenQueue[0].count, 1);
  assert.equal(Battle.requestRecruits(state), true);
  assert.equal(Frontier.soldierCount(state, 'ally'), 3);

});

test('the 99-order limit remains in effect after switching control', () => {
  const { state, army } = ecologyPractice();
  const strategist = state.units[army.strategist];
  const key = 'cook-tiger';
  army.meat = 0;
  strategist.hp = strategist.maxHp;
  assert.equal(Battle.switchFrontierControl(state), true);
  for (let i = 0; i < Ecology.ORDER_LIMIT; i++) assert.equal(Battle.requestEconomy(state, key), true);
  assert.equal(army.kitchenQueue[0].count, 99);
  assert.equal(Battle.availableEconomy(state, key), false);
  assert.equal(Battle.switchFrontierControl(state), true);
  assert.equal(Battle.requestEconomy(state, key), false);
  assert.equal(Battle.requestEconomy(state, key, 'remove'), true);
  assert.equal(Battle.requestEconomy(state, key), true);
  assert.equal(Battle.requestEconomy(state, key), false);
  advanceSeconds(state, 2);
  assert.equal(army.kitchenQueue.find(entry => entry.key === key)?.count, 99);
});

test('a precise strategist target expires on death without clearing other units’ orders', () => {
  const { state, hero, army } = ecologyPractice();
  state.units[army.strategist].hp = state.units[army.strategist].maxHp;
  const point = state.frontier.points[0];
  Object.assign(hero, { x: point.x - 150, y: point.y });
  const foe = ecologyFighter(state, 'enemy', 'warrior', { x: point.x + 130, y: point.y });
  const spare = ecologyFighter(state, 'ally', 'tank', { x: point.x - 160, y: point.y + 180 });
  assert.equal(Battle.switchFrontierControl(state), true);
  assert.equal(Battle.issueMovement(state, [hero.index], { targetIndex: spare.index }), false);
  assert.equal(Battle.issueMovement(state, [spare.index], { x: spare.x + 160, y: spare.y }), true);
  assert.equal(Battle.issueMovement(state, [hero.index], { targetIndex: foe.index }), true);
  assert.deepEqual(hero.manualOrder, { type: 'target', targetIndex: foe.index });
  assert.equal(Frontier.commandedTarget(state, hero), foe);
  foe.hp = 0;
  Battle.step(state, .05);
  assert.equal(hero.manualOrder, null);
  assert.equal(spare.manualOrder.type, 'move');
});

test('a commander sprints after sustained movement and clears sprint when attacking', () => {
  const { state, hero } = ecologyPractice();
  const point = state.frontier.points[0];
  Object.assign(hero, { x: point.x - 420, y: point.y });
  advanceSeconds(state, .6, { x: 1 });
  assert.equal(hero.sprint.active, false);
  advanceSeconds(state, .1, { x: 1 });
  assert.equal(hero.sprint.active, true);
  const x = hero.x;
  Battle.step(state, .05, { x: 1 });
  assert.ok(Math.abs(hero.x - x - hero.profile.speed * 1.14 * .05) < 1e-6);
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  assert.equal(hero.sprint, null);
});

test('relics are one-time purchases and mount relics affect replacement horses', () => {
  const { state, hero, army } = ecologyPractice();
  const horse = state.frontier.horses.ally;
  const officer = state.units[army.strategist];
  officer.hp = officer.maxHp;
  army.iron = 150;
  assert.equal(Ecology.relicsFor(hero).length, 7);
  assert.equal(Battle.requestCommanderRelic(state, 'mirror'), false);
  assert.equal(Battle.requestCommanderRelic(state, 'silk'), true);
  assert.equal(army.iron, 126);
  assert.equal(hero.maxHp, 1710);
  assert.equal(hero.hp, 1710);
  assert.equal(officer.commandAt, state.time);
  assert.equal(Battle.requestCommanderRelic(state, 'silk'), false);
  assert.equal(Battle.requestCommanderRelic(state, 'blink'), true);
  assert.equal(horse.mountRelicBonus, 55);
  Object.assign(horse, { hp: 0, fallenAt: state.time, reviveAt: state.time + 38 });
  assert.equal(Battle.callWarhorse(state), false);
  state.time += 5;
  const iron = army.iron;
  assert.equal(Battle.callWarhorse(state), true);
  assert.equal(army.iron, iron - 40);
  assert.equal(horse.hp, 520);
  assert.equal(horse.reviveAt, null);
});

test('all three mounted commanders can use K and the sword and bow commanders retain their L actions', () => {
  for (const [player, secondary] of [['vanguard', null], ['tactician', 'banner'], ['bowmaster', 'volley']]) {
    const { state, hero } = ecologyPractice({ player });
    const horse = state.frontier.horses.ally;
    Object.assign(hero, { x: horse.x, y: horse.y });
    assert.equal(Battle.toggleMount(state), true, player);
    assert.equal(Battle.act(state, 'skill', { x: hero.facing }), true, player);
    assert.equal(hero.action.mounted, true);
    if (player === 'vanguard') assert.equal(Battle.area(hero).range, hero.profile.skill.range * .85);
    hero.action = null;
    if (secondary) {
      assert.equal(Battle.act(state, secondary), true, player);
      assert.equal(hero.action.mounted, true);
    }
  }
});

test('AI strategist personalities start before the pass battle and use distinct economy policies', () => {
  const strategists = { ally: 'granary', enemy: 'mechanist', third: 'berserker', fourth: 'ranger' };
  const state = Battle.create({ mode: 'frontier', spectator: true, random: () => .45, strategists });
  Battle.begin(state);
  const { armies } = state.frontier;
  state.time = 3.95;
  for (const [i, camp] of state.arena.camps.entries()) {
    const army = armies[camp.side];
    Object.assign(army, { grain: 72, iron: 800, meat: 80, recruitAt: Infinity, decisionAt: Infinity,
      attackCamp: state.arena.camps[(i + 1) % state.arena.camps.length] });
    assert.equal(army.strategistProfile, Strategists.STRATEGIST_PROFILES[strategists[camp.side]]);
  }
  Battle.step(state, .05);
  assert.equal(state.frontier.passBattleStarted, false);
  assert.ok(Object.values(armies).every(army => army.stats.hunter === 3 && army.smithQueue.length >= 1));
  assert.deepEqual(armies.ally.smithQueue.map(entry => entry.key), ['smith-pierce', 'smith-heavy']);
  assert.deepEqual(armies.third.smithQueue.map(entry => entry.key), ['smith-blade', 'smith-heart']);
  assert.equal(armies.ally.kitchenQueue[0].key, 'cook-broth');
  assert.equal(armies.third.kitchenQueue[0].key, 'cook-tiger');
  state.time = 85;
  Battle.step(state, .05);
  assert.equal(armies.enemy.workshopQueue[0].key, 'catapult');
  assert.ok(Object.values(armies).every(army => state.units[army.strategist].commandAt > 85));
  assert.equal(armies.fourth.stats.hunter, 6);
  assert.ok(armies.ally.weights.w2 > armies.third.weights.w2);
  assert.equal(armies.fourth.strategistProfile.hunters, 6);
  const seeds = Array.from({ length: 8 }, (_, index) => Strategists.assignProfile(index * 3213, index % 4).id);
  assert.ok(new Set(seeds).size >= 3);
});

test('mainline infantry and archers ignore nearby neutral borders unless directed to take them', () => {
  for (const [role, distance] of [['warrior', 185], ['archer', 400], ['archer', 470]]) {
    const { state } = ecologyPractice();
    const pass = state.frontier.borderPasses.find(site => site.id === 'north');
    const home = state.arena.camps.find(camp => camp.side === 'enemy');
    const attacker = ecologyFighter(state, 'fourth', role, Frontier.alongPass(pass, -distance));
    Object.assign(attacker, { action: null, skillCooldown: 0, aiPause: 0, marchToPass: false, attackingCamp: true,
      targetNode: Frontier.roadNodes.indexOf(home), facing: 1 });
    state.frontier.passBattleStarted = true;
    assert.equal(Frontier.unitTargetCampSide(state, attacker), 'enemy');
    Battle.step(state, .025);
    assert.equal(attacker.action, null, `${role} at ${distance} ignores the non-objective border`);
    attacker.manualOrder = { type: 'target', targetIndex: pass.gate.index };
    Battle.step(state, .025);
    assert.ok(attacker.action, `${role} at ${distance} can still attack under a direct order`);
    if (role === 'warrior') assert.equal(attacker.action.kind, 'skill');
    if (attacker.action.target !== undefined) assert.equal(attacker.action.target, pass.gate.index);
    const action = attacker.action;
    for (let i = 0; i < 50 && pass.gate.hp === pass.gate.maxHp; i++) Battle.step(state, .025);
    assert.equal(action.hit, true);
    assert.ok(pass.gate.hp < pass.gate.maxHp);
  }
});

test('an ordered spearman attacks the near end of a camp wall with a ready lunge', () => {
  const { state } = ecologyPractice();
  const wall = state.frontier.walls['enemy-0'];
  const { b } = wall.campWall;
  const attacker = ecologyFighter(state, 'ally', 'warrior', { x: b.x - 185, y: b.y - 45 });
  Object.assign(attacker, { action: null, skillCooldown: 1, aiPause: 0,
    manualOrder: { type: 'target', targetIndex: wall.index } });
  assert.ok(Math.hypot(attacker.x - wall.x, attacker.y - wall.y) > attacker.profile.skill.range);
  Battle.step(state, .025);
  assert.equal(attacker.action, null);
  attacker.skillCooldown = 0;
  Battle.step(state, .025);
  assert.equal(attacker.action?.kind, 'skill');
  const hp = wall.hp;
  for (let i = 0; i < 30 && wall.hp === hp; i++) Battle.step(state, .025);
  assert.ok(wall.hp < hp);
  assert.ok(impacts(state).some(impact => impact.contacts.some(contact => contact.target === wall.index)));
});

test('melee and arrow contacts identify the side of an unridden warhorse', () => {
  for (const [player, gap] of [['tactician', 100], ['bowmaster', 180]]) {
    const { state, hero } = ecologyPractice({ player });
    const horse = state.frontier.horses.enemy;
    Object.assign(hero, { x: horse.x - gap, y: horse.y, facing: 1 });
    assert.equal(horse.rider, null);
    assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
    for (let i = 0; i < 60 && horse.hp === horse.maxHp; i++) Battle.step(state, 1 / 60);
    const contact = impacts(state).flatMap(impact => impact.contacts).find(contact => contact.target === horse.index);
    assert.ok(horse.hp < horse.maxHp);
    assert.equal(contact?.targetSide, horse.side);
    assert.equal(state.units[horse.index], undefined);
  }
});

test('the four wild regions are walkable around their solid terrain and the twelve facilities leave camp exits clear', () => {
  const state = Battle.create({ mode: 'frontier', random: () => .5 });
  const hero = Battle.player(state);
  const { arena } = state;
  const main = arena.roads.find(road => road.main);
  assert.deepEqual([arena.width, arena.height, main.a.x, main.b.x, arena.posts.length], [10140, 4420, 3451, 6689, 9]);
  assert.deepEqual(arena.wildZones.map(zone => zone.id), ['north', 'south', 'west', 'east']);
  const crossings = [-400, 450].flatMap(offset => {
    const west = { x: main.a.x + 330, y: main.a.y + offset };
    const east = { x: main.b.x - 330, y: west.y };
    return [[main.a, west], [west, east], [east, main.b]];
  });
  for (const zone of arena.wildZones) {
    assert.equal(Frontier.inWildTerrain(zone.center.x, zone.center.y), true);
    assert.equal(zone.dens.length, 3);
    for (const den of zone.dens) {
      for (const [a, b] of crossings) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((den.center.x - a.x) * dx + (den.center.y - a.y) * dy) / (dx ** 2 + dy ** 2)));
        assert.ok(Math.hypot(den.center.x - a.x - t * dx, den.center.y - a.y - t * dy) > den.zoneRadius);
      }
      for (let n = 0; n < 24; n++) {
        const angle = n * Math.PI / 12;
        const p = { x: den.center.x + Math.cos(angle) * den.zoneRadius,
          y: den.center.y + Math.sin(angle) * den.zoneRadius };
        assert.equal(Frontier.wildZoneContains(zone, p.x, p.y), true, den.id);
        assert.ok(Frontier.canWalk(den.center, p), den.id);
      }
    }
    const terrain = arena.obstacles.filter(item => item.wild === zone.id);
    assert.ok(terrain.length >= 2);
    for (const item of terrain) {
      const from = { x: item.x - item.radius - 45, y: item.y };
      const across = { x: item.x + item.radius + 45, y: item.y };
      assert.equal(Frontier.canWalk(from, across), false, zone.id);
      assert.ok(Frontier.travel(from, across.x, across.y, false).x < item.x);
    }
    for (const role of ['commander', 'warrior', 'tank', 'archer', 'cavalry', 'ram', 'catapult', 'hunter', 'beast']) {
      const unit = { ...zone.center, field: arena.field, profile: { role }, special: role, neutral: role === 'beast' };
      assert.equal(Frontier.terrainSpeedScale(unit), role === 'hunter' || role === 'beast' ? 1 : .49);
    }
  }
  for (const camp of arena.camps) {
    const station = Frontier.commanderAidStation(camp);
    const gateExit = { x: camp.x + camp.facing * 180, y: camp.y };
    for (const item of Object.values(arena.economyBuildings[camp.side])) {
      assert.ok(item.spawn, `${camp.side} ${item.name}`);
      const person = { ...item.spawn, side: camp.side, frontierGates: state.frontier.gates, frontierArmy: state.frontier.armies[camp.side] };
      const threshold = { x: camp.x, y: camp.y };
      assert.deepEqual(Frontier.travel(person, camp.x, camp.y, false), threshold, `${camp.side} ${item.name}`);
      assert.deepEqual(Frontier.travel({ ...person, ...threshold }, gateExit.x, gateExit.y, false), gateExit, camp.side);
      assert.ok(!Frontier.canWalk(item.spawn, item), item.name);
      assert.ok(Math.hypot(station.x - item.x, station.y - item.y) > station.radius + item.depth / 2);
      if (item.ecologyKey !== 'workshop') {
        const stations = item.ecologyKey === 'smith' ? item.smithStations : item.cookStations;
        assert.equal(stations.length, 2);
        assert.ok(stations.every(point => Frontier.canWalk(point, camp)));
        assert.ok(stations.every(point => Math.abs(point.y - camp.y) > 85 || Math.abs(point.x - camp.x) > 110));
      }
    }
    assert.equal(Frontier.soldierCount(state, camp.side), 18);
  }
  const tent = arena.aidStation;
  assert.deepEqual(Frontier.travel(hero, tent.x, tent.y), { x: tent.x, y: tent.y });
  assert.equal(Battle.create({ mode: 'frontier', cavalryTest: true }).frontier.wildZones.length, 0);
});

test('commanders on foot and mounted run at full speed in the buffer and slow inside the actual grove', () => {
  for (const [y, pace] of [[1410, 1], [930, .49]]) {
    for (const mounted of [false, true]) {
      const { state, hero } = ecologyPractice();
      Object.assign(hero, { x: 4780, y });
      if (mounted) state.frontier.horse.rider = hero.index;
      Battle.step(state, .05, { x: 1 });
      const speed = mounted ? 425 : hero.profile.speed;
      assert.ok(Math.abs(hero.x - 4780 - speed * pace * .05) < 1e-7);
    }
  }
});

test('the four enlarged biomes leave dry shoulders between the X and the perimeter roads', () => {
  const { field, roads, wildZones } = Frontier.arena;
  const { a: west, b: east } = roads.find(road => road.main);
  const [north, south, western, eastern] = wildZones;
  const perimeter = roads.filter(road => road.perimeter);
  assert.ok(field.y - 606 - north.extent.bottom >= 240);
  assert.ok(south.extent.top - (field.y + 606) >= 240);
  assert.ok(west.x - western.extent.right >= 360);
  assert.ok(eastern.extent.left - east.x >= 360);
  assert.ok(western.extent.left - (perimeter[0].a.x + 87) >= 240);
  assert.ok(perimeter[1].a.x - 87 - eastern.extent.right >= 240);
  assert.ok(north.extent.top - (perimeter[2].a.y + 87) >= 240);
  assert.ok(perimeter[3].a.y - 87 - south.extent.bottom >= 240);
  for (const [index, zone] of wildZones.entries()) {
    const previousArea = [1144312.5, 1243925, 2211675, 2211675][index];
    const pixels = zone.outline.reduce((area, [x, y], i) => {
      const [nextX, nextY] = zone.outline[(i + 1) % zone.outline.length];
      return area + x * nextY - y * nextX;
    }, 0);
    const growth = Math.abs(pixels) / 2 / previousArea;
    assert.ok(growth >= 1.20 && growth <= 1.35, zone.id);
  }
  for (const box of [
    [4320, 5800, 1360, 1604], [4320, 5800, 2816, 3050], [3090, 3451, 1940, 2460], [6689, 7050, 1940, 2460],
    [1400, 2790, 815, 1035], [1400, 2790, 3385, 3600], [7350, 8720, 815, 1035], [7350, 8720, 3385, 3600],
  ]) {
    const [left, right, top, bottom] = box;
    for (let x = left; x <= right; x += 61) {
      for (let y = top; y <= bottom; y += 47) {
        assert.equal(Frontier.inWildTerrain(x, y), false, `${x}, ${y}`);
        assert.equal(Frontier.terrainSpeedScale({ x, y, field }), 1);
      }
    }
  }
  for (const { a, b } of roads) {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    for (const shoulder of [-239, 0, 239]) {
      const x = (b.y - a.y) * shoulder / length;
      const y = (a.x - b.x) * shoulder / length;
      assert.equal(Frontier.dryRoute({ x: a.x + x, y: a.y + y }, { x: b.x + x, y: b.y + y }), true);
    }
  }
  assert.equal(Frontier.dryRoute({ x: 5000, y: 360 }, { x: 5000, y: 1430 }), false);
  assert.equal(Frontier.dryRoute({ x: 4150, y: 1400 }, { x: 6000, y: 1400 }), true);
  const testMode = Battle.create({ mode: 'frontier', cavalryTest: true });
  const rider = testMode.units.find(unit => unit.cavalryRun);
  Object.assign(rider, north.center);
  assert.equal(Frontier.terrainSpeedScale(rider), 1);
});

test('rock wing footprints stay outside all four continuous woodland corridors', () => {
  const { arena } = Frontier;
  assert.equal(new Set(arena.wildDens.map(den => den.id)).size, 12);
  for (const rock of arena.obstacles.filter(item => item.type === 'pass-rock')) {
    for (let sample = 0; sample < 32; sample++) {
      const angle = sample * Math.PI / 16;
      const x = rock.x + Math.cos(angle) * rock.radius;
      const y = rock.y + Math.sin(angle) * rock.radius;
      assert.equal(Frontier.inWildTerrain(x, y), false, rock.pass);
    }
  }
  for (const [zone, ax, ay, bx, by] of [
    ['north', 4110, 1190, 6160, 1190], ['south', 4050, 3265, 6225, 3265],
    ['west', 2730, 1150, 2730, 3250], ['east', 7405, 1210, 7405, 3200],
  ]) {
    const habitat = arena.wildZones.find(entry => entry.id === zone);
    for (let i = 0; i <= 20; i++) {
      assert.equal(Frontier.wildZoneContains(habitat, ax + (bx - ax) * i / 20, ay + (by - ay) * i / 20), true, zone);
    }
    assert.ok(Frontier.canWalk({ x: ax, y: ay }, { x: bx, y: by }), zone);
  }
});

function hiddenHunter(state, x, y) {
  assert.equal(Battle.economyCommand(state, 'hunter', 'enemy', true), true);
  const hunter = state.units.at(-1);
  Object.assign(hunter, { x, y, stagger: 120 });
  return hunter;
}

test('spear, shield, bow and commander AI ignore hunters at range and prefer regular enemies even to a close hunter', () => {
  for (const role of ['warrior', 'tank', 'archer', 'commander']) {
    const { state } = ecologyPractice();
    const actor = ecologyFighter(state, 'ally', role, { x: 4790, y: 1440 });
    const hunter = hiddenHunter(state, 4790, 1240);
    assert.ok(Frontier.unitInWildTerrain(hunter) && Frontier.canFight(actor, hunter));
    actor.action = null;
    Battle.step(state, .05, { auto: true });
    assert.equal(actor.action?.attackStage, undefined, role);
    Object.assign(hunter, { x: actor.x - 160, y: actor.y });
    Battle.step(state, .05, { auto: true });
    assert.equal(actor.action?.attackStage, undefined, role);
    Object.assign(hunter, { x: actor.x - 64, y: actor.y });
    const enemy = ecologyFighter(state, 'enemy', 'warrior', { x: actor.x + 69, y: actor.y });
    actor.action = null;
    Battle.step(state, .05, { auto: true });
    assert.equal(actor.action?.dx, 1, role);
    if (role === 'archer') assert.equal(actor.action.target, enemy.index);
  }
});

test('archer windups retarget a combatant or cancel when a hunter reaches cover', () => {
  for (const replacement of [false, true]) {
    const { state } = ecologyPractice();
    const bow = ecologyFighter(state, 'ally', 'archer', { x: 4760, y: 1435 });
    const hunter = hiddenHunter(state, 4835, 1435);
    bow.action = null;
    Battle.step(state, .025);
    assert.equal(bow.action?.target, hunter.index);
    hunter.y = 1295;
    assert.equal(Frontier.unitInWildTerrain(hunter), true);
    const foe = replacement && ecologyFighter(state, 'enemy', 'tank', { x: 4940, y: 1470 });
    Battle.step(state, .025);
    assert.equal(bow.action?.target, foe ? foe.index : undefined);
    if (!foe) assert.equal(bow.action, null);
    assert.equal(state.arrows.length, 0);
  }
});

test('ordinary troops nudged inside a grove return to dry ground instead of following a distant combatant', () => {
  for (const role of ['warrior', 'archer']) {
    const { state } = ecologyPractice();
    const actor = ecologyFighter(state, 'ally', role, { x: 4820, y: 1290 });
    const foe = ecologyFighter(state, 'enemy', 'tank', { x: 4820, y: 1110 });
    foe.stagger = 30;
    actor.action = null;
    assert.ok(Frontier.unitInWildTerrain(actor) && Frontier.unitInWildTerrain(foe));
    advanceSeconds(state, 1.35);
    assert.equal(Frontier.unitInWildTerrain(actor), false, role);
    assert.equal(foe.hp, foe.maxHp);
    assert.equal(actor.action, null);
    assert.ok(actor.y > 1340);
  }
});

test('cavalry turns before the grove on a post-impact run, drops woodland locks and can escape from inside', () => {
  const { state } = ecologyPractice();
  state.frontier.passBattleStarted = true;
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  const enemy = ecologyFighter(state, 'enemy', 'warrior', { x: 4820, y: 1210 });
  enemy.stagger = 120;
  const hunter = hiddenHunter(state, 4640, 1490);
  Object.assign(rider, { x: 4820, y: 1450, hp: rider.maxHp, dx: 0, dy: -1 });
  const run = rider.cavalryRun;
  Object.assign(run, { stage: 'charge', heading: -Math.PI / 2, speed: 542, forward: 600, struck: true, target: enemy.index });
  Battle.step(state, .05);
  assert.equal(run.stage, 'return');
  for (let i = 0; i < 85; i++) {
    Battle.step(state, .025);
    assert.equal(Frontier.unitInWildTerrain(rider), false);
    assert.notEqual(run.target, enemy.index);
    assert.notEqual(run.target, hunter.index);
  }
  assert.ok(Math.hypot(rider.x - 4820, rider.y - 1450) > 65);
  assert.equal(enemy.hp, enemy.maxHp);
  Object.assign(rider, { x: 4820, y: 1220, dx: 0, dy: -1, stagger: 0 });
  Object.assign(run, { stage: 'return', heading: -Math.PI / 2, speed: 95, clearance: 100 });
  for (let i = 0; i < 120 && Frontier.unitInWildTerrain(rider); i++) Battle.step(state, .025);
  assert.equal(Frontier.unitInWildTerrain(rider), false);
  assert.ok(rider.y > 1300);
});

test('a passing soldier ignores wildlife until bitten, and a leashed beast heals gradually at its den', () => {
  const { state } = ecologyPractice();
  const zone = state.frontier.wildDens[0];
  const beast = state.units[zone.beast];
  const soldier = ecologyFighter(state, 'ally', 'warrior', { x: beast.x - 112, y: beast.y });
  soldier.action = null;
  Battle.step(state, .05);
  assert.equal(soldier.action, null);
  assert.equal(beast.wildAggro, null);
  Object.assign(soldier, { x: beast.x - 51, y: beast.y, action: { hit: true, left: 120 } });
  Battle.step(state, .05);
  assert.equal(beast.action?.wildTarget, soldier.index);
  assert.equal(soldier.wildThreat, undefined);
  advanceSeconds(state, .25);
  assert.ok(soldier.hp < soldier.maxHp);
  assert.equal(soldier.wildThreat.index, beast.index);
  advanceSeconds(state, .45);
  assert.ok(beast.hp < beast.maxHp || soldier.action?.kind === 'attack' || soldier.action?.kind === 'skill');
  Object.assign(beast, { x: zone.center.x + 110, y: zone.center.y, hp: 210, action: null, stagger: 0, knockX: 0, knockY: 0,
    lastHitAt: state.time });
  Object.assign(beast, { wildAggro: { index: soldier.index, until: state.time + 7 } });
  Object.assign(soldier, { x: zone.center.x + zone.leashRadius + 200, y: zone.center.y, action: { hit: true, left: 120 } });
  Battle.step(state, .05);
  assert.equal(beast.returning, true);
  assert.equal(beast.wildAggro, null);
  advanceSeconds(state, .6);
  assert.equal(beast.returning, false);
  assert.equal(beast.hp, 210);
  assert.ok(Math.hypot(beast.x - zone.center.x, beast.y - zone.center.y) <= 24);
  advanceSeconds(state, 1.10);
  assert.ok(beast.hp > 255 && beast.hp < 295);
});

test('each beast grants its own faction buff, meat, and respawn timer to the winning army', () => {
  for (const key of Object.keys(Ecology.BEASTS)) {
    const { state, hero, army } = ecologyPractice();
    const zone = state.frontier.wildDens.find(den => den.key === key);
    const beast = state.units[zone.beast];
    const profile = Ecology.BEASTS[key];
    Object.assign(hero, { x: beast.x - 85, y: beast.y });
    Object.assign(beast, { hp: 10, action: { hit: true, left: 120 } });
    ecologyStrike(state, hero, 1);
    assert.equal(beast.hp, 0, key);
    assert.equal(army.beastBuffs[key], state.time + 35, key);
    assert.equal(zone.respawnAt, state.time + profile.respawn, key);
    assert.equal(army.meat, profile.meat[0], key);
    assert.equal(Object.keys(state.frontier.armies.enemy.beastBuffs).length, 0, key);
    assert.ok(state.effects.some(effect => effect.text?.includes(profile.buff)), key);
    if (key === 'wolf') assert.equal(Ecology.speed(hero), 1.12);
    if (key === 'bear') assert.equal(Ecology.damageScale(null, hero, true), .86);
    if (key === 'tiger') assert.equal(Ecology.damageScale(hero, beast, true), 1.18);
    if (key === 'boar') {
      const foe = state.units.find(unit => unit.side === 'enemy' && unit.profile.role === 'warrior');
      assert.equal(Ecology.damageScale(hero, foe, true), 1.15);
      assert.equal(Ecology.damageScale(hero, foe, false), 1);
      assert.ok(army.grain > 16.99 && army.grain < 17.1);
    }
    Object.assign(hero, { x: 4450, y: 2295, action: null });
    state.time = zone.respawnAt - .025;
    Battle.step(state, .025);
    assert.equal(state.units[zone.beast].hp, profile.hp);
    assert.equal(state.units[zone.beast].wildAggro, null);
  }
});

test('battlefield iron comes from lethal blows and secure flags even outside the grain network', () => {
  const { state, hero, army } = ecologyPractice();
  Object.assign(hero, { x: 4470, y: 2300 });
  const enemy = ecologyFighter(state, 'enemy', 'warrior', { x: 4535, y: 2300 });
  enemy.hp = 1;
  ecologyStrike(state, hero, 1);
  assert.equal(enemy.hp, 0);
  assert.ok(army.iron >= 29 && army.iron < 29.01);
  assert.ok(state.effects.some(effect => effect.text === '+4 铁'));
  const before = army.iron;
  const far = state.frontier.points[state.arena.camps[2].supplyPost];
  far.owner = 'ally';
  Frontier.tick(state, 1);
  assert.ok(Math.abs(army.iron - before - .49) < 1e-8);
  assert.equal(army.income, 1);
  const rival = ecologyFighter(state, 'enemy', 'warrior', { x: far.x, y: far.y });
  Object.assign(hero, { x: far.x + 70, y: far.y });
  assert.ok(Frontier.inPost(far, rival));
  const baseline = army.iron;
  Frontier.tick(state, 1);
  assert.equal(far.contested, true);
  assert.ok(Math.abs(army.iron - baseline - .15) < 1e-8);
});

test('all three production queues defer spending, accelerate a priority batch and resume the reserved head', () => {
  for (const [group, firstKey, secondKey] of [
    ['smithQueue', 'smith-blade', 'smith-heavy'],
    ['kitchenQueue', 'cook-roast', 'cook-broth'],
    ['workshopQueue', 'ram', 'catapult'],
  ]) {
    const { state, army } = ecologyPractice();
    const firstSpec = Ecology.WORK_ORDERS[firstKey];
    const secondSpec = Ecology.WORK_ORDERS[secondKey];
    const { resource } = firstSpec;
    const order = (key, change = 'add') => Battle.economyCommand(state, key, 'ally', false, change);
    const output = (key, spec) => spec.stockKey ? army[spec.stockKey][spec.recipe] : Number(state.units[army.engineSlots[key]]?.hp > 0);
    const queue = army[group];
    army[resource] = 0;
    assert.equal(order(firstKey), true);
    assert.equal(order(firstKey), true);
    assert.equal(order(secondKey), true);
    assert.deepEqual(queue.map(entry => [entry.key, entry.count]), [[firstKey, 2], [secondKey, 1]]);
    assert.equal(order(firstKey, 'remove'), true);
    assert.equal(army[resource], 0);
    advanceSeconds(state, .2);
    const [first, second] = queue;
    assert.equal(Ecology.orderBlock(state, 'ally', first), resource);
    assert.equal(first.reserved || second.reserved, false);
    assert.equal(output(firstKey, firstSpec) + output(secondKey, secondSpec), 0);

    army[resource] = firstSpec.cost + secondSpec.cost + 5;
    advanceSeconds(state, .8);
    assert.equal(first.reserved, true);
    assert.equal(second.reserved, false);
    const left = first.workLeft;
    const balance = army[resource];
    assert.equal(order(secondKey, 'priority'), true);
    assert.deepEqual(queue, [second, first]);
    assert.equal(army[resource], balance);
    advanceSeconds(state, secondSpec.duration - .10);
    assert.equal(first.workLeft, left, group);
    assert.equal(second.reserved, true);
    assert.equal(output(secondKey, secondSpec), 0);
    advanceSeconds(state, .100001);
    assert.deepEqual(queue, [first]);
    assert.equal(output(secondKey, secondSpec), secondSpec.portions ?? 1);
    advanceSeconds(state, left + .05);
    assert.deepEqual(queue, []);
    assert.equal(output(firstKey, firstSpec), firstSpec.portions ?? 1);
    assert.ok(army[resource] >= 5 && army[resource] < 8, group);
    assert.ok(!state.units.some(unit => unit.special === 'smith' || unit.special === 'cook'));
  }
});

test('cancelling reserved and pending batches refunds only the reserved materials and full stock blocks production', () => {
  for (const [key, priority] of [['smith-blade', 'smith-heavy'], ['cook-roast', 'cook-broth'], ['ram', 'catapult']]) {
    const { state, army } = ecologyPractice();
    const { queue, cost, resource, stockKey, recipe, cap } = Ecology.WORK_ORDERS[key];
    const edit = (name, change = 'add') => Battle.economyCommand(state, name, 'ally', false, change);
    army[resource] = cost + 10;
    assert.ok(edit(key) && edit(key) && edit(priority));
    if (stockKey) {
      army[stockKey][recipe] = cap;
      Battle.step(state, .05);
      assert.equal(Ecology.orderBlock(state, 'ally', army[queue][0]), 'stock');
      assert.equal(army[queue][0].reserved, false);
      army[stockKey][recipe] = 0;
    }
    Battle.step(state, .05);
    const [active, pending] = army[queue];
    assert.ok(active.reserved && !pending.reserved);
    if (resource === 'iron') {
      Ecology.addIncome(army, 'ally', [], 18000);
      assert.equal(army.iron, Ecology.IRON_CAP - cost);
    }
    let before = army[resource];
    assert.ok(edit(priority, 'priority'));
    assert.ok(edit(key, 'remove'));
    assert.equal(army[resource], before);
    assert.ok(active.reserved && active.workLeft > 0);
    assert.ok(edit(key, 'remove'));
    assert.equal(army[resource], before + cost);
    assert.deepEqual(army[queue], [pending]);
    before = army[resource];
    assert.ok(edit(priority, 'remove'));
    assert.equal(army[resource], before);
    assert.ok(edit(key) && edit(key));
    Battle.step(state, .05);
    before = army[resource];
    const [running] = army[queue];
    assert.equal(running.count, 2);
    assert.ok(edit(key, 'cancel'));
    assert.deepEqual([running.count, running.reserved, running.workLeft], [1, false, 0]);
    assert.equal(army[resource], before + cost);
  }
});



test('manual and automatic recruits rotate stocked weapons, armor and meals without outfitting veterans or machines', () => {
  const { state, hero, army } = ecologyPractice();
  const veteran = ecologyFighter(state, 'ally', 'warrior', { x: 4320, y: 2340 });
  Object.assign(army, { iron: 400, grain: 48 });
  Object.assign(army.weaponStock, { blade: 2, blood: 2, pierce: 2 });
  Object.assign(army.armorStock, { heavy: 2, light: 2, heart: 2 });
  Object.assign(army.mealStock, { roast: 2, broth: 2, revive: 2 });
  const ram = ecologyEngine(state, 'ram');
  assert.equal(ram.outfit, undefined);
  assert.equal(ram.maxHp, ram.profile.hp);
  assert.equal(veteran.outfit, undefined);
  assert.equal(veteran.maxHp, veteran.profile.hp);
  assert.equal(hero.outfit, undefined);
  const expected = [
    { weapon: 'blade', armor: 'heavy', meal: 'roast' },
    { weapon: 'blood', armor: 'light', meal: 'broth' },
    { weapon: 'pierce', armor: 'heart', meal: 'revive' },
  ];
  assert.equal(Battle.reinforce(state), true);
  const recruits = state.units.slice(-3);
  assert.equal(recruits.filter(unit => unit.cavalryRun).length, 2);
  assert.deepEqual(recruits.map(unit => unit.outfit), expected);
  assert.equal(recruits[0].maxHp, Math.round(recruits[0].profile.hp * 1.33));
  assert.equal(recruits[0].hp, recruits[0].maxHp);
  assert.equal(recruits[2].reviveToken, 1);
  Ecology.serveOutfitting(recruits[0]);
  assert.equal(army.weaponStock.blade, 1);
  state.time = 18;
  army.recruitAt = 0;
  army.grain = 48;
  assert.equal(Battle.reinforce(state, 'ally', true), true);
  assert.deepEqual(state.units.slice(-3).map(unit => unit.outfit), expected);
  for (const stock of [army.weaponStock, army.armorStock, army.mealStock]) assert.ok(Object.values(stock).every(count => count === 0));
  assert.equal(army.stats.equipmentIssued, 12);
  assert.equal(army.stats.portionsServed, 6);
  assert.deepEqual([veteran.hp, veteran.maxHp, hero.maxHp], [veteran.profile.hp, veteran.profile.hp, hero.profile.hp]);
});

test('one hunter travels to each living den and defeats every species, then hunts again after respawn', () => {
  for (const key of Object.keys(Ecology.BEASTS)) {
    const { state, army } = ecologyPractice();
    const zone = state.frontier.wildDens.find(den => den.key === key && ['west', 'south'].includes(den.zoneId));
    const beast = state.units[zone.beast];
    for (const other of state.units) if (other.neutral && other !== beast) other.hp = 0;
    army.grain = 28;
    army.iron = 50;
    const [hunter, ...others] = ecologyHunters(state);
    for (const other of others) other.hp = 0;
    assert.equal(army.iron, 32);
    assert.equal(army.grain, 16);
    let longShot = false;
    for (let frame = 0; frame < 1400 && beast.hp > 0; frame++) {
      Battle.step(state, .05);
      if (hunter.action?.target === beast.index && Math.hypot(hunter.x - beast.x, hunter.y - beast.y) > 300) longShot = true;
    }
    assert.equal(longShot, true, key);
    assert.equal(beast.hp, 0, key);
    assert.ok(hunter.hp > 0, key);
    assert.equal(army.meat, Ecology.BEASTS[key].meat[1], key);
    state.time = zone.respawnAt;
    for (let frame = 0; frame < 720 && army.stats.hunterKills < 2; frame++) Battle.step(state, .05);
    assert.equal(army.stats.hunterKills, 2, key);
    assert.equal(army.stats.hunterWildDeaths, 0);
  }
});

test('a hunter takes half damage from a wolf, recovers out of combat, and heals on a hunting kill', () => {
  const { state, army } = ecologyPractice();
  const zone = state.frontier.wildDens.find(den => den.key === 'wolf' && den.zoneId === 'west');
  const wolf = state.units[zone.beast];
  const [hunter, ...others] = ecologyHunters(state);
  for (const other of others) other.hp = 0;
  Object.assign(hunter, { x: wolf.x - 65, y: wolf.y, action: { hit: true, left: 120 } });
  advanceSeconds(state, .3);
  const afterBite = hunter.maxHp - Math.round(wolf.profile.attacks[0].shape.damage * .50);
  assert.equal(hunter.hp, afterBite);
  Object.assign(hunter, { x: 4450, y: 2350, stagger: 4, knockX: 0, knockY: 0 });
  advanceSeconds(state, 2.70 - (state.time - hunter.huntFightAt));
  assert.equal(hunter.hp, afterBite);
  advanceSeconds(state, .55);
  assert.ok(Math.abs(hunter.hp - afterBite - hunter.maxHp * .09 * .5) <= hunter.maxHp * .09 / 60 + 1e-8);

  Object.assign(wolf, { hp: 15, action: null, returning: false, wildAggro: null, lastHitAt: state.time });
  Object.assign(hunter, { x: wolf.x - 270, y: wolf.y, hp: 150, action: null, stagger: 0,
    huntFightAt: state.time, huntScanAt: 0 });
  advanceSeconds(state, .65);
  assert.equal(wolf.hp, 0);
  assert.equal(army.stats.hunterKills, 1);
  assert.equal(hunter.hp, 150 + Math.round(hunter.maxHp * .35));
});

test('three hunters share one set of outfitting portions with independent health, revival and elite ranks', () => {
  const { state, army } = ecologyPractice();
  Object.assign(army, { iron: 80, grain: 48 });
  Object.assign(army.weaponStock, { blood: 2 });
  Object.assign(army.armorStock, { heavy: 2 });
  Object.assign(army.mealStock, { revive: 2 });
  const batch = ecologyHunters(state);
  assert.equal(new Set(batch.map(unit => `${unit.x}:${unit.y}`)).size, 3);
  assert.deepEqual([army.grain, army.iron, army.weaponStock.blood, army.armorStock.heavy, army.mealStock.revive], [36, 62, 1, 1, 1]);
  for (const hunter of batch) {
    assert.deepEqual(hunter.outfit, { weapon: 'blood', armor: 'heavy', meal: 'revive' });
    assert.equal(Ecology.outfittingCount(hunter), 3);
    assert.equal(hunter.hp, Math.round(hunter.profile.hp * 1.15));
    assert.equal(hunter.hp, hunter.maxHp);
    assert.equal(hunter.reviveToken, 1);
  }
  assert.equal(new Set(batch.map(unit => unit.outfit)).size, 3);
  assert.equal(Ecology.revive(state, batch[0]), true);
  assert.deepEqual(batch.map(unit => unit.reviveToken), [0, 1, 1]);
  assert.notEqual(batch[0].hp, batch[1].hp);
  assert.equal(army.stats.equipmentIssued, 2);
  assert.equal(army.stats.portionsServed, 1);
  assert.equal(Frontier.soldierCount(state, 'ally'), 0);
  ecologyHunters(state);
  const balance = [army.grain, army.iron];
  assert.equal(Battle.economyCommand(state, 'hunter'), false);
  assert.deepEqual([army.grain, army.iron], balance);
  batch[0].hp = 0;
  assert.equal(Battle.economyCommand(state, 'hunter'), false);
});

test('rival hunters shoot each other in woodland, and a blood weapon kill resets the hunter shot cooldown', () => {
  const { state, army } = ecologyPractice();
  army.weaponStock.blood = 1;
  const [attacker, ...allies] = ecologyHunters(state);
  const [rival, ...enemies] = ecologyHunters(state, 'fourth');
  for (const unit of [...allies, ...enemies]) unit.stagger = 120;
  const hill = state.frontier.wildDens.find(den => den.id === 'west-1').center;
  Object.assign(attacker, { x: hill.x - 35, y: hill.y - 195, facing: 1 });
  Object.assign(rival, { x: hill.x + 220, y: hill.y - 195, facing: -1 });
  assert.ok(Frontier.unitInWildTerrain(attacker) && Frontier.unitInWildTerrain(rival));
  Battle.step(state, .05);
  assert.equal(attacker.action?.target, rival.index);
  assert.equal(rival.action?.target, attacker.index);
  advanceSeconds(state, .55);
  assert.ok(attacker.hp < attacker.maxHp && rival.hp < rival.maxHp);
  Object.assign(rival, { hp: 10, action: null, stagger: 120 });
  Object.assign(attacker, { hp: 180, attackCooldown: 0, action: null, huntScanAt: state.time + 2, huntDen: null, huntPass: null });
  for (let frame = 0; frame < 25 && rival.hp > 0; frame++) Battle.step(state, .025);
  assert.equal(rival.hp, 0);
  assert.equal(attacker.attackCooldown, 0);
  assert.equal(attacker.hp, 181.6);
});

test('hunters can use their issued light armor and healing ration', () => {
  const { state, army } = ecologyPractice({ combatRandom: () => 0 });
  army.armorStock.light = 1;
  army.mealStock.broth = 1;
  const [hunter] = ecologyHunters(state);
  Object.assign(hunter, { x: 4460, y: 2350, stagger: 120 });
  const soldier = ecologyFighter(state, 'enemy', 'warrior', { x: 4530, y: 2350 });
  ecologyStrike(state, soldier, -1);
  assert.equal(hunter.hp, hunter.maxHp);
  assert.ok(state.effects.some(effect => effect.text === '闪避'));
  assert.equal(Ecology.speed(hunter), 1.1);
  Object.assign(hunter, { hp: 180, huntFightAt: state.time });
  advanceSeconds(state, .5);
  assert.ok(Math.abs(hunter.hp - 180 - hunter.maxHp * .022 * .5) < 1e-7);
});

test('dens of the same species respawn independently without moving their unit slots', () => {
  const { state, hero } = ecologyPractice();
  const [first, second] = state.frontier.wildDens.filter(den => den.key === 'wolf');
  const kill = den => {
    const wolf = state.units[den.beast];
    Object.assign(hero, { x: wolf.x - 73, y: wolf.y });
    Object.assign(wolf, { hp: 2, action: { hit: true, left: 120 } });
    ecologyStrike(state, hero, 1);
    assert.equal(wolf.hp, 0);
  };
  kill(first);
  state.time += 5;
  kill(second);
  assert.ok(second.respawnAt - first.respawnAt > 5);
  state.time = first.respawnAt - .025;
  Battle.step(state, .025);
  assert.equal(state.units[first.beast].index, first.beast);
  assert.equal(state.units[first.beast].wildDen, first);
  assert.equal(state.units[first.beast].hp, state.units[first.beast].maxHp);
  assert.equal(state.units[second.beast].hp, 0);
  state.time = second.respawnAt - .025;
  Battle.step(state, .025);
  assert.equal(state.units[second.beast].index, second.beast);
  assert.equal(state.units[second.beast].hp, state.units[second.beast].maxHp);
});


function kitchenPractice(recipe) {
  const { state, hero, army } = ecologyPractice();
  const dish = Ecology.MEALS[recipe];
  army.meat = dish.meat;
  army.iron = 110;
  army.grain = 35;
  assert.equal(Battle.economyCommand(state, `cook-${recipe}`), true);
  const [batch] = army.kitchenQueue;
  assert.equal(batch.key, `cook-${recipe}`);
  assert.equal(army.meat, dish.meat);
  Battle.step(state, .05);
  assert.equal(army.meat, 0);
  assert.equal(batch.workLeft, dish.duration - .05);
  advanceSeconds(state, dish.duration - .10);
  assert.equal(army.mealStock[recipe], 0);
  advanceSeconds(state, .05);
  assert.equal(army.kitchenQueue.length, 0);
  assert.equal(army.mealStock[recipe], dish.portions);
  return { state, hero, army };
}

function fedReinforcement(state) {
  const start = state.units.length;
  assert.equal(Battle.reinforce(state), true);
  const reinforcements = state.units.slice(start);
  assert.equal(reinforcements.length, 3);
  const foot = reinforcements.find(unit => !unit.cavalryRun);
  assert.equal(Battle.select(state, foot.index), true);
  Object.assign(foot, { x: 4440, y: 2350 });
  return foot;
}

function outfittingPractice({ weapon, armor, meal } = {}, options) {
  const { state, army } = ecologyPractice(options);
  const rider = state.units.find(unit => unit.side === 'ally' && unit.cavalryRun);
  Object.assign(rider, { hp: rider.maxHp, stagger: 120 });
  for (const [stock, recipe] of [[army.weaponStock, weapon], [army.armorStock, armor], [army.mealStock, meal]]) {
    if (recipe) stock[recipe] = 3;
  }
  const unit = fedReinforcement(state);
  const foe = ecologyFighter(state, 'enemy', 'warrior', { x: unit.x + 66, y: unit.y });
  return { state, unit, foe };
}

function basicDamage(unit) {
  return unit.profile.attacks[0].shape.damage ?? unit.profile.damage;
}

function resetTarget(source, target, gap = 66) {
  Object.assign(target, { x: source.x + gap, y: source.y, knockX: 0, knockY: 0, stagger: 0 });
}

test('the light armor dodges seeded ordinary melee and arrows without damage or hit reactions', () => {
  const rolls = [.179, .18, .02];
  const { state, unit, foe } = outfittingPractice({ armor: 'light' }, { combatRandom: () => rolls.shift() });
  const hp = unit.hp;
  assert.equal(Ecology.speed(unit), 1.10);
  ecologyStrike(state, foe, -1);
  assert.equal(unit.hp, hp);
  assert.deepEqual([unit.stagger, unit.flash, unit.knockX, unit.reaction], [0, 0, 0, null]);
  assert.ok(state.effects.some(effect => effect.text === '闪避'));
  ecologyStrike(state, foe, -1);
  assert.equal(unit.hp, hp - basicDamage(foe));
  foe.hp = 0;
  const bow = ecologyFighter(state, 'enemy', 'archer', { x: unit.x + 245, y: unit.y, facing: -1 });
  Object.assign(unit, { x: 4440, y: 2350, knockX: 0, knockY: 0, flash: 0, stagger: 0, reaction: null });
  resetTarget(unit, bow, 245);
  ecologyStrike(state, bow, -1);
  advanceSeconds(state, .35);
  assert.equal(unit.hp, hp - basicDamage(foe));
  assert.equal(unit.reaction, null);
  assert.deepEqual(rolls, []);
});

test('the blood blade heals from actual damage and refreshes the small skill only on a kill', () => {
  const { state, unit, foe } = outfittingPractice({ weapon: 'blood' });
  unit.hp = 100;
  unit.skillCooldown = 4;
  ecologyStrike(state, unit, 1);
  const damage = Math.round(basicDamage(unit) * 1.08);
  assert.equal(foe.hp, foe.maxHp - damage);
  assert.equal(unit.hp, 100 + damage * .16);
  assert.ok(unit.skillCooldown > 3);
  resetTarget(unit, foe);
  foe.hp = 7;
  ecologyStrike(state, unit, 1);
  assert.equal(foe.hp, 0);
  assert.ok(Math.abs(unit.hp - (100 + (damage + 7) * .16)) < 1e-8);
  assert.equal(unit.skillCooldown, 0);
});

test('the tempered blade gains capped damage and tempo stacks on basic hits and expires after 2.5 seconds', () => {
  const { state, unit, foe } = outfittingPractice({ weapon: 'blade' });
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  const normalWindup = unit.action.windup;
  foe.hp = foe.maxHp = 2000;
  for (let stack = 0; stack < 7; stack++) {
    const oldHp = foe.hp;
    resetTarget(unit, foe);
    ecologyStrike(state, unit, 1);
    assert.equal(oldHp - foe.hp, Math.round(basicDamage(unit) * (1.12 + Math.min(stack, 5) * .04)));
  }
  assert.equal(unit.edgeStacks, 5);
  Object.assign(unit, { action: null, attackCooldown: 0, combo: null });
  assert.equal(Battle.act(state, 'attack', { x: 1 }), true);
  assert.ok(Math.abs(unit.action.windup - normalWindup / 1.20) < 1e-8);
  unit.action = null;
  state.time = unit.edgeUntil;
  Battle.step(state, .025);
  assert.equal(unit.edgeStacks, 0);
  assert.equal(Ecology.attackTempo(unit), 1);
});

test('the tiger ration reduces the skill cooldown and grants a two-second burst on basic attack release', () => {
  const { state, unit, foe } = outfittingPractice({ meal: 'tiger' });
  unit.skillCooldown = 0;
  assert.equal(Battle.act(state, 'skill', { x: 1 }), true);
  assert.equal(unit.skillCooldown, unit.profile.skill.cooldown * .75);
  ecologyStrike(state, unit, 1);
  assert.equal(unit.tigerDrinkUntil, state.time + 2);
  assert.equal(Ecology.attackTempo(unit), 1 / 1.08);
  const x = unit.x;
  unit.action = null;
  Battle.step(state, .05, { x: -1 });
  assert.ok(Math.abs(x - unit.x - unit.profile.speed * 1.12 * .05) < 1e-8);
  const firstExpiry = unit.tigerDrinkUntil;
  resetTarget(unit, foe, 270);
  ecologyStrike(state, unit, 1);
  assert.ok(unit.tigerDrinkUntil > firstExpiry);
  state.time = unit.tigerDrinkUntil;
  Battle.step(state, .025);
  assert.equal(Ecology.speed(unit), 1);
  assert.equal(Ecology.attackTempo(unit), 1);
});

test('the piercing weapon penetrates a shield and increases damage to a closed border gate', () => {
  const { state, unit, foe } = outfittingPractice({ weapon: 'pierce' });
  foe.hp = 0;
  const shield = ecologyFighter(state, 'enemy', 'tank', { x: unit.x + 66, y: unit.y, guard: 4, facing: -1 });
  ecologyStrike(state, unit, 1);
  assert.equal(shield.maxHp - shield.hp, Math.round(basicDamage(unit) * 1.22 * .675));
  const pass = state.frontier.borderPasses.find(site => site.id === 'north');
  Object.assign(unit, Frontier.alongPass(pass, -90));
  ecologyStrike(state, unit, 1);
  assert.equal(pass.gate.maxHp - pass.gate.hp, Math.round(basicDamage(unit) * 1.22 * .28));
});

test('heavy armor reduces every hit while the heart guard triggers on a heavy hit, refreshes and regenerates out of combat', () => {
  const heavy = outfittingPractice({ armor: 'heavy' });
  ecologyStrike(heavy.state, heavy.foe, -1);
  assert.equal(heavy.unit.maxHp, Math.round(heavy.unit.profile.hp * 1.15));
  assert.equal(heavy.unit.maxHp - heavy.unit.hp, Math.round(basicDamage(heavy.foe) * .88));

  const { state, unit, foe } = outfittingPractice({ armor: 'heart' });
  const power = foe.profile.attacks[2].shape.damage;
  ecologyStrike(state, foe, -1, 3);
  assert.equal(unit.maxHp, Math.round(unit.profile.hp * 1.10));
  assert.equal(unit.maxHp - unit.hp, Math.round(power * .75));
  assert.equal(unit.heartGuardUntil, state.time + 1.5);
  const ready = unit.heartGuardReadyAt;
  let before = unit.hp;
  Object.assign(unit, { knockX: 0, knockY: 0 });
  resetTarget(unit, foe);
  ecologyStrike(state, foe, -1);
  assert.equal(before - unit.hp, Math.round(basicDamage(foe) * .75));
  state.time = unit.heartGuardUntil;
  Battle.step(state, .025);
  assert.equal(unit.heartGuardUntil, 0);
  before = unit.hp;
  Object.assign(unit, { knockX: 0, knockY: 0 });
  resetTarget(unit, foe);
  ecologyStrike(state, foe, -1, 3);
  assert.equal(before - unit.hp, power);
  assert.equal(unit.heartGuardReadyAt, ready);

  const wounded = unit.hp;
  foe.action = { hit: true, left: 120 };
  advanceSeconds(state, 2.9);
  assert.equal(unit.hp, wounded);
  advanceSeconds(state, 1.1);
  assert.ok(Math.abs(unit.hp - wounded - unit.maxHp * .025) <= unit.maxHp * .025 / 60 + 1e-8);
  state.time = Math.max(state.time, ready);
  resetTarget(unit, foe);
  ecologyStrike(state, foe, -1, 3);
  assert.ok(unit.heartGuardUntil > state.time);
});

test('the kitchen stocks ordered roast and strengthens only newly recruited soldiers', () => {
  const { state, hero, army } = kitchenPractice('roast');
  Object.assign(hero, { x: 4240, y: 2350, hp: 800 });
  const veteran = ecologyFighter(state, 'ally', 'warrior', { x: 4000, y: 2350 });
  const recruit = fedReinforcement(state);
  assert.equal(army.mealStock.roast, 3);
  assert.ok(Ecology.ration(recruit, 'roast') && !Ecology.ration(veteran, 'roast'));
  assert.equal(recruit.maxHp, Math.round(recruit.profile.hp * 1.18));
  assert.equal(recruit.hp, recruit.maxHp);
  const x = recruit.x;
  Battle.step(state, .05, { x: 1 });
  assert.ok(Math.abs(recruit.x - x - recruit.profile.speed * 1.12 * .05) < 1e-7);
  assert.equal(Battle.economyCommand(state, 'cook-broth'), true);
  assert.equal(Battle.economyCommand(state, 'cook-revive'), true);
  assert.deepEqual(army.kitchenQueue.map(entry => entry.key), ['cook-broth', 'cook-revive']);
  state.time += 75;
  Battle.step(state, .05);
  assert.equal(Ecology.speed(recruit), 1.12);
  assert.deepEqual([hero.maxHp, hero.hp], [1500, 800]);
});

test('stocked bone broth permanently restores 2.2% max HP per second for the next recruits', () => {
  const { state, hero, army } = kitchenPractice('broth');
  const recruit = fedReinforcement(state);
  assert.equal(army.mealStock.broth, 2);
  hero.hp = 600;
  recruit.hp = 110;
  advanceSeconds(state, 1);
  assert.ok(Math.abs(recruit.hp - 110 - recruit.maxHp * .022) < 1e-7);
  assert.equal(hero.hp, 600);
  state.time += 75;
  advanceSeconds(state, .5);
  assert.ok(Math.abs(recruit.hp - 110 - recruit.maxHp * .033) < 1e-7);
});

test('stocked dumplings give recruits one lethal-hit recovery, knockback and brief follow-up protection', () => {
  const { state, hero, army } = kitchenPractice('revive');
  const recruit = fedReinforcement(state);
  const foe = ecologyFighter(state, 'enemy', 'warrior', { x: 4510, y: 2350 });
  assert.equal(army.mealStock.revive, 0);
  assert.equal(hero.reviveToken ?? 0, 0);
  assert.equal(recruit.reviveToken, 1);
  Object.assign(recruit, { hp: 1, stagger: .2, retreatSlowUntil: 100, guard: .8, dash: .08 });
  ecologyStrike(state, foe, -1);
  assert.equal(recruit.hp, Math.round(recruit.maxHp * .40));
  assert.equal(recruit.reviveToken, 0);
  assert.deepEqual([recruit.stagger, recruit.guard, recruit.retreatSlowUntil, recruit.dash], [0, 0, 0, 0]);
  assert.ok(foe.knockX > 0);
  recruit.hp = 1;
  Object.assign(foe, { x: recruit.x + 68, y: recruit.y, knockX: 0, knockY: 0 });
  ecologyStrike(state, foe, -1);
  assert.equal(recruit.hp, 1);
  state.time = recruit.reviveProtectedUntil;
  Object.assign(foe, { x: recruit.x + 68, y: recruit.y, knockX: 0, knockY: 0 });
  ecologyStrike(state, foe, -1);
  assert.equal(recruit.hp, 0);
  assert.equal(recruit.reviveToken, 0);
});

test('workshop spends only iron, enforces engine quotas and cooldowns, and a covered ram destroys a full stockade', () => {
  const { state, army } = ecologyPractice();
  army.grain = 0;
  army.meat = 13;
  army.iron = 600;
  const ram = ecologyEngine(state, 'ram');
  assert.deepEqual([army.meat, ram.hp, ram.profile.arrowDamageScale], [13, 3450, .25]);
  assert.ok(Math.abs(army.grain - state.time) < 1e-7);
  assert.ok(Math.abs(army.iron - (600 - 260 + state.time * .15)) < 1e-7);
  Object.assign(army.mealStock, { roast: 1, broth: 1, revive: 1 });
  const cart = ecologyEngine(state, 'catapult');
  assert.deepEqual([army.meat, cart.hp, cart.profile.arrowDamageScale], [13, 1750, .40]);
  assert.ok(Math.abs(army.iron - (600 - 260 - 330 + state.time * .15)) < 1e-7);
  assert.deepEqual(army.mealStock, { roast: 1, broth: 1, revive: 1, tiger: 0 });
  assert.equal(cart.outfit, undefined);
  assert.equal(cart.reviveToken, undefined);
  const enemyCamp = state.arena.camps[1];
  army.attackCamp = enemyCamp;
  const gate = state.units[state.frontier.armies.enemy.gate];
  Object.assign(ram, { x: gate.x + enemyCamp.facing * 136, y: gate.y, march: null, siegeOrder: null });
  const guard = ecologyFighter(state, 'enemy', 'warrior', { x: gate.x + enemyCamp.facing * 60, y: gate.y + 35 });
  ecologyFighter(state, 'ally', 'tank', { x: gate.x + enemyCamp.facing * 62, y: gate.y - 45 });
  advanceSeconds(state, .7);
  assert.equal(gate.hp, gate.maxHp - 2550);
  assert.equal(guard.hp, guard.maxHp - 155);
  assert.ok(guard.reaction?.tumble);
  guard.stagger = 120;
  guard.action = { hit: true, left: 120 };
  advanceSeconds(state, 2.9 * Math.ceil(gate.maxHp / 2550));
  assert.equal(gate.hp, 0);
  assert.equal(army.stats.ramSiegeHits, Math.ceil(gate.maxHp / 2550));
  ram.hp = 0;
  army.iron = 400;
  assert.equal(Battle.economyCommand(state, 'ram'), true);
  const [next] = army.workshopQueue;
  assert.equal(Ecology.orderBlock(state, 'ally', next), 'cooldown');
  Battle.step(state, .05);
  assert.equal(next.reserved, false);
  state.time = army.workshopReady.ram;
  Battle.step(state, .05);
  assert.equal(next.reserved, true);
});

test('the catapult warns at extreme range, hurts only enemies on landing and waits 4.8 seconds between stones', () => {
  const { state, hero, army } = ecologyPractice();
  army.iron = 350;
  const cart = ecologyEngine(state, 'catapult');
  army.attackCamp = state.arena.camps[1];
  Object.assign(cart, { x: 3590, y: 2310 });
  ecologyFighter(state, 'ally', 'tank', { x: 3930, y: 2280 });
  Object.assign(hero, { x: 4450, y: 2370 });
  const foe = ecologyFighter(state, 'enemy', 'warrior', { x: 4460, y: 2310 });
  const knight = state.units.find(unit => unit.side === 'enemy' && unit.cavalryRun);
  Object.assign(knight, { x: 4450, y: 2358, hp: 650, stagger: 100 });
  foe.hp = 650;
  advanceSeconds(state, .65);
  const [stone] = state.frontier.stones;
  assert.ok(stone && Math.hypot(stone.x - stone.fromX, stone.y - stone.fromY) >= 850);
  assert.equal(stone.radius, 150);
  assert.ok(state.time < stone.lands);
  assert.equal(foe.hp, 650);
  advanceSeconds(state, 1.15);
  assert.equal(state.frontier.stones.length, 0);
  assert.equal(foe.hp, 250);
  assert.equal(knight.hp, 250);
  assert.equal(hero.hp, hero.maxHp);
  assert.ok(knight.knockX || knight.knockY);
  Object.assign(foe, { x: 4460, y: 2310, action: { hit: true, left: 120 }, knockX: 0, knockY: 0 });
  Object.assign(knight, { x: 4450, y: 2358, stagger: 100, knockX: 0, knockY: 0 });
  for (let frame = 0; frame < 120 && !state.frontier.stones.length; frame++) Battle.step(state, .05);
  const [second] = state.frontier.stones;
  assert.ok(second && second.started - stone.started >= 4.8 - 1e-8);
  assert.ok(second.started - stone.started <= 4.85 + 1e-8);
});

test('heavy engines resist actual arrows and the ram also absorbs forty percent of a spear thrust', () => {
  for (const engine of ['ram', 'catapult']) {
    const { state, army } = ecologyPractice();
    army.iron = 400;
    const vehicle = ecologyEngine(state, engine);
    Object.assign(vehicle, { x: 4420, y: 2340, stagger: 120 });
    const bow = ecologyFighter(state, 'enemy', 'archer', { x: 4690, y: 2340 });
    Object.assign(bow, { facing: -1, aiPause: 120 });
    ecologyStrike(state, bow, -1);
    advanceSeconds(state, .35);
    const shot = Math.round(bow.profile.damage * (engine === 'ram' ? .25 : .40));
    assert.equal(vehicle.maxHp - vehicle.hp, shot);

    const spear = ecologyFighter(state, 'enemy', 'warrior', { x: vehicle.x + 68, y: vehicle.y });
    const before = vehicle.hp;
    ecologyStrike(state, spear, -1);
    assert.equal(before - vehicle.hp, Math.round(spear.profile.damage * (engine === 'ram' ? .60 : 1)));
  }
});

test('an unscreened ram waits, nearby infantry prioritizes its attacker, and a catapult backs away from a flank', () => {
  const { state, army } = ecologyPractice();
  army.iron = 700;
  army.attackCamp = state.arena.camps[1];
  const ram = ecologyEngine(state, 'ram');
  const cart = ecologyEngine(state, 'catapult');
  Object.assign(ram, { x: 3690, y: 2310, march: null, siegeOrder: null });
  const foe = ecologyFighter(state, 'enemy', 'warrior', { x: 3960, y: 2310 });
  advanceSeconds(state, .3);
  assert.equal(ram.siegePosture, 'hold');
  assert.equal(ram.x, 3690);
  const shield = ecologyFighter(state, 'ally', 'tank', { x: 3850, y: 2330 });
  advanceSeconds(state, .3);
  assert.equal(ram.siegePosture, 'march');
  assert.ok(ram.x > 3710);
  const threat = ecologyFighter(state, 'enemy', 'tank', { x: 3891, y: 2330 });
  Object.assign(shield, { x: 3743, y: 2330, action: null, facing: -1, aiPause: 0 });
  Object.assign(foe, { x: 3648, y: 2330, hp: 0 });
  const decoy = state.units.find(unit => unit.side === 'enemy' && unit !== foe && unit.profile.role === 'warrior');
  Object.assign(decoy, { hp: decoy.maxHp, x: 3640, y: 2330, action: { hit: true, left: 120 } });
  Object.assign(ram, { x: 3970, y: 2330, stagger: 2 });
  advanceSeconds(state, .25);
  assert.ok(shield.action?.dx > 0 || shield.x > 3743);
  assert.equal(decoy.hp, decoy.maxHp);
  assert.ok(Ecology.threatens(ram, threat));
  assert.ok(!Ecology.threatens(ram, decoy));

  Object.assign(ram, { x: 4450, y: 2360 });
  Object.assign(cart, { x: 3850, y: 2280, march: null });
  Object.assign(shield, { hp: 0 });
  decoy.hp = 0;
  Object.assign(threat, { x: 4088, y: 2280 });
  advanceSeconds(state, .3);
  assert.equal(cart.siegePosture, 'retreat');
  assert.ok(cart.x < 3830, `cart at ${cart.x}, ${cart.y}`);
  Object.assign(threat, { x: cart.x - 220, y: cart.y });
  const x = cart.x;
  advanceSeconds(state, .3);
  assert.equal(cart.siegePosture, 'retreat');
  assert.ok(cart.x > x + 20);
  assert.equal(state.frontier.stones.length, 0);
});

test('an engine sticks with its marching escorts through brief changes in the army attack target', () => {
  const { state, army } = ecologyPractice();
  army.iron = 400;
  const ram = ecologyEngine(state, 'ram');
  const [, east, southeast] = state.arena.camps;
  army.attackCamp = east;
  const first = Frontier.siegeTarget(state, ram);
  army.attackCamp = southeast;
  state.time += 8;
  assert.equal(Frontier.siegeTarget(state, ram), first);

  const { x, y } = ram;
  const escorts = ['warrior', 'tank'].map(role => ecologyFighter(state, 'ally', role, { x: x + 120, y }));
  for (const soldier of escorts) soldier.targetNode = state.arena.posts.length + state.arena.camps.indexOf(east);
  state.time += 10;
  assert.equal(Frontier.siegeTarget(state, ram), first);
  escorts[0].hp = 0;
  assert.equal(Frontier.siegeTarget(state, ram).side, southeast.side);

  state.units[state.frontier.armies[southeast.side].gate].hp = 0;
  army.attackCamp = east;
  assert.equal(Frontier.siegeTarget(state, ram), first);
});

test('a dead slot stays pinned by a live effect and later gets reused by a reinforcement at the same index', () => {
  const { state, hero, army } = ecologyPractice();
  Object.assign(hero, { x: 4440, y: 2350 });
  const foe = ecologyFighter(state, 'enemy', 'warrior', { x: 4510, y: 2350 });
  foe.hp = 1;
  ecologyStrike(state, hero, 1);
  assert.equal(foe.hp, 0);
  assert.equal(foe.recycleAt, state.time + 8);
  state.time = foe.recycleAt;
  state.effects.push({ type: 'number', source: foe.index, life: 20, duration: 20 });
  army.grain = 45;
  assert.equal(Battle.reinforce(state), true);
  assert.equal(state.units[foe.index], foe);
  state.effects = [];
  state.time += 20;
  assert.equal(Battle.reinforce(state), true);
  const fresh = state.units[foe.index];
  assert.notEqual(fresh, foe);
  assert.deepEqual([fresh.index, fresh.side, fresh.hp > 0], [foe.index, 'ally', true]);
  assert.ok(state.units.every((unit, index) => unit.index === index));
});

test('spectator battles run all three queues within stock, hunter, engine and projectile limits', () => {
  for (const seed of [.17, .72, .96]) {
    const state = Battle.create({ mode: 'frontier', spectator: true, random: () => seed });
    Battle.begin(state);
    const sides = state.arena.camps.map(camp => camp.side);
    for (const army of Object.values(state.frontier.armies)) {
      army.iron = 650;
      army.meat = 38;
    }
    const worked = new Set();
    const forged = new Set();
    const sawSiege = new Set();
    let frames = 0;
    for (; frames < 8000 && state.phase === 'fighting'; frames++) {
      Battle.step(state, .05);
      if (frames % 100) continue;
      assert.ok(state.units.every(unit => Number.isFinite(unit.x + unit.y + unit.hp + unit.maxHp)));
      assert.ok(state.frontier.stones.length <= 4);
      for (const side of sides) {
        const army = state.frontier.armies[side];
        assert.ok(army.iron >= 0 && army.iron <= Ecology.IRON_CAP && army.meat >= 0 && army.meat <= Ecology.MEAT_CAP);
        assert.ok(Frontier.soldierCount(state, side) <= Frontier.ARMY_CAP);
        for (const [inventory, cap] of [[army.mealStock, Ecology.MEAL_STOCK_CAP],
          [army.weaponStock, Ecology.EQUIP_STOCK_CAP], [army.armorStock, Ecology.EQUIP_STOCK_CAP]]) {
          assert.ok(Object.values(inventory).every(stock => Number.isInteger(stock) && stock >= 0 && stock <= cap));
        }
        if (army.stats.batches) worked.add(side);
        if (army.stats.forgedBatches && army.stats.equipmentIssued) forged.add(side);
        if (army.stats.ram || army.stats.catapult) sawSiege.add(side);
        for (const key of ['hunter', 'ram', 'catapult']) {
          const deployed = state.units.filter(unit => unit.side === side && unit.special === key && unit.hp > 0);
          assert.ok(deployed.length <= Ecology.SPECIALS[key].limit);
        }
        for (const queue of Ecology.QUEUES) {
          assert.equal(new Set(army[queue].map(entry => entry.key)).size, army[queue].length);
          assert.ok(army[queue].every(entry => entry.count > 0 && entry.count <= 3 && Number.isFinite(entry.workLeft)));
        }
      }
    }
    assert.ok(frames > 2000);
    assert.ok(state.units.length <= Frontier.ARMY_CAP * 4 + 90);
    assert.ok(worked.size >= 2, `recipes at ${seed}`);
    assert.ok(forged.size >= 2, `outfitting at ${seed}`);
    const decisiveBorderSiege = sawSiege.has(state.winner) && state.frontier.borderPasses.some(pass => pass.owner === state.winner);
    assert.ok(sawSiege.size >= 2 || decisiveBorderSiege, `siege at ${seed}`);
  }
});
