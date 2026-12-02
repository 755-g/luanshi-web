(() => {
  'use strict';

  const CENTER_Y = 495;
  const START_X = 390;
  const LINE_X = 1080;
  const CHARGE_SPEED = 600;
  const IMPACT_SPEED = 395;
  const MARCH_SPEED = 172;
  const BRACE_TIME = .52;
  const RIDER_NOSE = 48;
  const CONTACT_RADIUS = 29;
  const FORMATIONS = Object.freeze({
    loose: '散兵', shield: '密集盾阵', spear: '架枪阵',
  });
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function create(value) {
    const formation = Object.hasOwn(FORMATIONS, value) ? value : 'loose';
    const riders = [-77, 0, 77].map((offset, index) => ({
      role: 'rider', x: START_X - (index === 1 ? 0 : 28), y: CENTER_Y + offset,
    }));
    const infantry = [-28, 28].map(offset => ({ role: 'infantry', x: START_X - 187, y: CENTER_Y + offset }));
    const slots = formation === 'loose'
      ? [[-22, -93], [0, 1], [12, 89], [93, -58], [115, -8], [138, 66]]
      : [[0, -68], [0, 0], [0, 68], [68, -68], [68, 0], [68, 68]];
    const defenders = slots.map(([x, y]) => ({ role: 'defender', x: LINE_X + x, y: CENTER_Y + y }));
    return {
      formation, name: FORMATIONS[formation], stage: 'idle', speed: 0,
      elapsed: 0, attempt: 0, contact: 0, hits: new Set(), breach: false, following: false, followed: 0,
      report: null, deployment: [riders[1], riders[0], riders[2], ...infantry, ...defenders],
    };
  }

  function order(state, kind, input = {}) {
    const drill = state.drill;
    if (!drill || state.phase !== 'fighting') return false;
    if (kind === 'follow') {
      if (!drill.breach || drill.following) return false;
      drill.following = true;
      return true;
    }
    if (kind === 'rally') {
      if (drill.stage === 'running' || drill.stage === 'returning') return false;
      drill.stage = 'returning';
      return true;
    }
    if (kind !== 'charge' || drill.stage !== 'idle') return false;
    const lead = state.units[0];
    const heading = input.x || input.y ? Math.atan2(input.y || 0, input.x || 0) : Math.atan2(lead.dy, lead.dx);
    drill.stage = 'running';
    drill.elapsed = 0;
    drill.attempt++;
    drill.contact = 0;
    drill.hits.clear();
    drill.report = { broken: 0, shielded: 0, braced: 0, short: 0, missed: 0 };
    for (const rider of state.units.slice(0, 3)) {
      rider.drillRun = { heading, speed: rider.moving ? MARCH_SPEED : 95, phase: 'run', clearTime: 0, brakeTime: 0 };
    }
    return true;
  }

  function travel(unit, dx, dy, move) {
    const { x, y } = unit;
    move(unit, dx, dy);
    unit.moving = Math.hypot(unit.x - x, unit.y - y) > .01;
  }

  function moveToward(unit, point, speed, dt, move, face) {
    const x = point.x - unit.x;
    const y = point.y - unit.y;
    const remaining = Math.hypot(x, y);
    if (remaining < 1e-6) return true;
    const scale = Math.min(1, speed * dt / remaining);
    face(unit, x, y);
    travel(unit, x * scale, y * scale, move);
    return distance(unit, point) < 1e-6;
  }

  function contactDistance(rider, target, dx, dy) {
    const x = target.x - rider.x;
    const y = target.y - rider.y;
    const along = dx * x + dy * y;
    const across = -dy * x + dx * y;
    if (along <= 0 || Math.abs(across) > CONTACT_RADIUS) return Infinity;
    const half = Math.sqrt(CONTACT_RADIUS ** 2 - across ** 2);
    if (along < RIDER_NOSE - half && distance(rider, target) > RIDER_NOSE) return Infinity;
    return Math.max(0, along - RIDER_NOSE - half);
  }

  function outcomeFor(target, dx, speed, defenders) {
    if (speed < IMPACT_SPEED) return 'short';
    const front = -dx * target.facing >= .62;
    if (front && target.brace >= 1) return 'braced';
    if (front && target.guard > 0 && defenders.some(other => other !== target && other.hp > 0 && other.guard > 0 &&
        Math.abs(other.x - target.x) < 35 && Math.abs(other.y - target.y) < 81)) return 'shielded';
    return 'broken';
  }

  function runRider(drill, rider, defenders, dt, input, { move, face, impact }) {
    const run = rider.drillRun;
    if (run.phase === 'done') return;
    if (run.phase === 'brake') {
      run.brakeTime -= dt;
      run.speed = Math.max(0, run.speed - 275 * dt);
      travel(rider, rider.dx * run.speed * dt, rider.dy * run.speed * dt, move);
      if (run.brakeTime <= 0 || run.speed === 0) run.phase = 'done';
      return;
    }
    if (input.x || input.y) {
      const aim = Math.atan2(input.y || 0, input.x || 0);
      const difference = Math.atan2(Math.sin(aim - run.heading), Math.cos(aim - run.heading));
      const turn = (run.speed >= IMPACT_SPEED ? .58 : 1.65) * dt;
      run.heading += clamp(difference, -turn, turn);
    }
    const dx = Math.cos(run.heading);
    const dy = Math.sin(run.heading);
    face(rider, dx, dy);
    run.speed = Math.min(CHARGE_SPEED, run.speed + 475 * dt);
    const stride = run.speed * dt;
    let nearest = stride + 1;
    let target;
    for (const defender of defenders) {
      if (defender.hp <= 0 || drill.hits.has(defender.index)) continue;
      const contact = contactDistance(rider, defender, dx, dy);
      if (contact <= stride && contact < nearest) {
        target = defender;
        nearest = contact;
      }
    }
    if (target) {
      const outcome = outcomeFor(target, dx, run.speed, defenders);
      drill.hits.add(target.index);
      drill.contact++;
      drill.report[outcome]++;
      const step = outcome === 'broken' ? stride : nearest;
      travel(rider, dx * step, dy * step, move);
      impact(rider, target, outcome, { dx, dy });
      if (outcome === 'broken') run.clearTime = .60;
      else if (outcome === 'shielded') {
        run.speed = 118;
        run.brakeTime = .43;
        run.phase = 'brake';
      } else {
        run.speed = 0;
        run.phase = 'done';
      }
    } else {
      travel(rider, dx * stride, dy * stride, move);
      if (run.clearTime > 0) {
        run.clearTime -= dt;
        if (run.clearTime <= 0) startRecovery(run);
      } else if (!rider.moving || drill.elapsed >= 2.65) {
        if (!rider.moving) run.phase = 'done';
        else startRecovery(run);
      }
    }
  }

  function startRecovery(run) {
    run.speed = 152;
    run.brakeTime = .43;
    run.phase = 'brake';
  }

  function marchRiders(riders, input, dt, move, face, defenders) {
    const { x = 0, y = 0 } = input;
    const length = Math.hypot(x, y);
    if (!length) return;
    for (const rider of riders) {
      const dx = x / length;
      const dy = y / length;
      face(rider, dx, dy);
      const stride = MARCH_SPEED * dt;
      if (defenders.some(target => target.hp > 0 && contactDistance(rider, target, dx, dy) <= stride)) continue;
      travel(rider, dx * stride, dy * stride, move);
    }
  }

  function step(state, dt, input, { move, face, impact }) {
    const drill = state.drill;
    const riders = state.units.slice(0, 3);
    const infantry = state.units.slice(3, 5);
    const defenders = state.units.slice(5);
    for (const defender of defenders) {
      if (defender.hp <= 0 || defender.drillDisplaced) continue;
      if (drill.formation === 'shield') defender.guard = 1;
      if (drill.formation === 'spear' && drill.stage === 'running') {
        defender.brace = clamp(drill.elapsed / BRACE_TIME, 0, 1);
      }
    }

    if (drill.stage === 'running') {
      drill.elapsed += dt;
      for (const rider of riders) runRider(drill, rider, defenders, dt, input, { move, face, impact });
      drill.speed = Math.max(...riders.map(rider => rider.drillRun.speed));
      if (riders.every(rider => rider.drillRun.phase === 'done')) {
        drill.stage = 'spent';
        drill.speed = 0;
        if (!drill.contact) drill.report.missed = 1;
      }
    } else if (drill.stage === 'returning') {
      let ready = true;
      for (const [i, rider] of riders.entries()) {
        if (!moveToward(rider, drill.deployment[i], 285, dt, move, face)) ready = false;
      }
      if (ready) {
        for (const rider of riders) face(rider, 1, 0);
        drill.stage = 'idle';
      }
    } else {
      marchRiders(riders, input, dt, move, face, defenders);
    }
    if (!drill.breach && drill.report?.broken > 0 &&
        defenders.every(unit => unit.hp <= 0 || Math.abs(unit.y - CENTER_Y) > 36 || unit.x > LINE_X + 195)) {
      drill.breach = true;
    }
    if (drill.following) {
      for (const [i, unit] of infantry.entries()) {
        const point = { x: LINE_X + 183, y: CENTER_Y + (i ? 17 : -17) };
        if (moveToward(unit, point, 236, dt, move, face) && !unit.drillArrived) {
          unit.drillArrived = true;
          drill.followed++;
        }
      }
    }
  }

  const api = { create, order, step, FORMATIONS, IMPACT_SPEED, CHARGE_SPEED, LINE_X, CENTER_Y };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishChargeDrill = api;
})();
