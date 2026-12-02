(() => {
  'use strict';

  const GALLOP = 258;
  const TURN_WALK = 94;
  const ACCELERATION = 350;
  const BRAKING = 470;
  const CHARGE_SPEED = 542;
  const IMPACT_SPEED = 394;
  const RUN_UP = 365;
  const RUN_OUT = 282;
  const NOSE = 47;
  const CONTACT = 34;
  const BRACE_TIME = .46;
  const ANGLES = [-1.05, -.72, -.36, 0, .36, .72, 1.05, -1.56, 1.56];
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const project = (point, dx, dy, length) => ({ x: point.x + dx * length, y: point.y + dy * length });
  const front = (unit, dx) => -unit.facing * dx > .56;
  const living = unit => unit.hp > 0 && !unit.structure;
  const angleBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  function rider(lane) {
    return { wing: lane, lane, stage: 'roam', checkAt: lane < 0 ? 0 : .24, readyAt: 0, speed: 0, heading: null,
      attempts: 0, breaks: 0, stops: 0 };
  }

  function lanePoint(unit, home, foes, clear) {
    const run = unit.cavalryRun;
    const y = run.lane * 200;
    const points = [[0, y], [220, y], [-220, y], [105, -y], [-220, -y], [0, 0]]
      .map(([x, offset]) => ({ x: home.x + x, y: home.y + offset }));
    return points.find(point => distance(unit, point) > 60 && clear(unit, unit, point) &&
      foes.every(foe => distance(foe, point) > 175));
  }

  function shot(unit, allies, foes, clear) {
    const threats = [];
    for (const target of foes) {
      const gap = distance(unit, target);
      if (gap > 960) continue;
      const engaged = allies.some(ally => distance(ally, target) < 295);
      if (!engaged && target.profile.weapon !== 'bow') continue;
      const priority = (engaged ? 150 : 0) + (target.profile.weapon === 'bow' ? 78 : 0) - gap * .22;
      threats.push({ target, priority });
    }
    threats.sort((a, b) => b.priority - a.priority);
    const direction = unit.camp.facing > 0 ? 0 : Math.PI;
    const lane = unit.cavalryRun.lane;
    let best;
    for (const { target, priority } of threats.slice(0, 6)) {
      for (const offset of ANGLES) {
        const heading = direction + offset;
        const dx = Math.cos(heading);
        const dy = Math.sin(heading);
        if (front(target, dx) && (target.brace > .25 || shieldLine(target, foes))) continue;
        const start = project(target, dx, dy, -RUN_UP);
        const exit = project(target, dx, dy, RUN_OUT);
        const approach = distance(unit, start);
        const score = priority - approach * .47 + (front(target, dx) ? 0 : 68) - lane * dy * 37;
        if (score <= (best?.score ?? -Infinity) || !clear(unit, unit, start) || !clear(unit, start, exit)) continue;
        if (foes.some(foe => foe !== target && distance(foe, start) < 157)) continue;
        best = { start, exit, target: target.index, contact: { x: target.x, y: target.y }, heading, score };
      }
    }
    return best;
  }

  function shieldLine(target, foes) {
    return target.profile.weapon === 'shield' && foes.some(other => other !== target && other.profile.weapon === 'shield' &&
      Math.abs(other.x - target.x) < 95 && distance(other, target) < 116);
  }

  function faceRider(unit, dx, dy, face) {
    const previous = unit.facing;
    face(unit, dx, dy);
    if (Math.abs(dx) < .19) unit.facing = previous;
  }

  function maneuver(unit, goal, dt, { move, face }) {
    const run = unit.cavalryRun;
    const heading = run.heading ?? Math.atan2(unit.dy, unit.dx);
    const gap = goal ? distance(unit, goal) : 0;
    const aim = gap > 1 ? Math.atan2(goal.y - unit.y, goal.x - unit.x) : heading;
    const turn = angleBetween(heading, aim);
    const corner = clamp((Math.abs(turn) - .23) / .94, 0, 1);
    const cornerSpeed = GALLOP - (GALLOP - TURN_WALK) * corner;
    const targetSpeed = Math.min(cornerSpeed, Math.sqrt(2 * BRAKING * gap));
    const speed = run.speed + clamp(targetSpeed - run.speed, -BRAKING * dt, ACCELERATION * dt);
    const turnRate = 4.9 - 2.45 * clamp((speed - TURN_WALK) / (GALLOP - TURN_WALK), 0, 1);
    run.heading = heading + clamp(turn, -turnRate * dt, turnRate * dt);
    const stride = (run.speed + speed) * .5 * dt;
    const { x, y } = unit;
    const dx = Math.cos(run.heading);
    const dy = Math.sin(run.heading);
    faceRider(unit, dx, dy, face);
    move(unit, dx * stride, dy * stride);
    const traveled = distance(unit, { x, y });
    run.speed = stride > .01 ? speed * Math.min(1, traveled / stride) : speed;
    unit.moving = traveled > .04;
  }

  function beginRun(run, exit, now) {
    run.stage = 'charge';
    run.plan.exit = exit;
    run.plan.heading = run.heading;
    run.attempts++;
    run.struck = false;
    run.until = now + 2.3;
  }

  function withdraw(run, now, goal, delay = 1.25) {
    run.stage = 'withdraw';
    run.next = goal;
    run.readyAt = now + delay;
    run.until = now + 2.6;
    run.plan = null;
  }

  function charge(unit, foes, now, dt, ops) {
    const run = unit.cavalryRun;
    const { heading, exit, start } = run.plan;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    const remaining = (exit.x - unit.x) * dx + (exit.y - unit.y) * dy;
    const speed = Math.min(CHARGE_SPEED, run.speed + 655 * dt);
    const stride = Math.min(Math.max(0, remaining), (run.speed + speed) * .5 * dt);
    run.speed = speed;
    faceRider(unit, dx, dy, ops.face);
    let contact = stride;
    let target;
    if (!run.struck) for (const foe of foes) {
      const x = foe.x - unit.x;
      const y = foe.y - unit.y;
      const ahead = x * dx + y * dy;
      const across = x * -dy + y * dx;
      if (ahead < 0 || Math.abs(across) >= CONTACT || !ops.clear(unit, unit, foe)) continue;
      const entry = Math.max(0, ahead - NOSE - Math.sqrt(CONTACT ** 2 - across ** 2));
      if (entry > contact) continue;
      contact = entry;
      target = foe;
    }
    if (target) {
      const outcome = run.speed < IMPACT_SPEED ? 'short' : front(target, dx) && target.brace >= 1 ? 'braced'
        : front(target, dx) && shieldLine(target, foes) ? 'shielded' : 'broken';
      run.struck = true;
      if (outcome === 'broken') run.breaks++;
      else run.stops++;
      ops.impact(unit, target, outcome, dx, dy);
      if (outcome !== 'broken') {
        ops.move(unit, dx * contact, dy * contact);
        withdraw(run, now, start, 1.8);
        run.speed = outcome === 'shielded' ? 109 : 0;
        run.brakeUntil = now + (outcome === 'shielded' ? .24 : .37);
        return;
      }
    }
    const { x, y } = unit;
    ops.move(unit, dx * stride, dy * stride);
    unit.moving = distance(unit, { x, y }) > .2;
    if (stride >= remaining || !unit.moving || now >= run.until) withdraw(run, now, exit);
  }

  function brace(state, unit, dt) {
    if (unit.profile.weapon !== 'spear' || unit.cavalryRun || unit.action || unit.stagger > 0 || unit.dash > 0) {
      unit.brace = 0;
      return false;
    }
    const threat = state.units.find(rider => rider.side !== unit.side && living(rider) && rider.cavalryRun?.stage === 'charge' &&
      Math.abs(rider.dx) > .56 && distance(rider, unit) < 485 &&
      (unit.x - rider.x) * rider.dx + (unit.y - rider.y) * rider.dy > 55 &&
      Math.abs((unit.x - rider.x) * rider.dy - (unit.y - rider.y) * rider.dx) < 67);
    if (threat) {
      unit.facing = Math.sign(threat.x - unit.x) || unit.facing;
      unit.dx = unit.facing;
      unit.dy = 0;
      unit.brace = Math.min(1, (unit.brace || 0) + dt / BRACE_TIME);
      unit.braceUntil = state.time + .24;
      return true;
    }
    if (state.time < (unit.braceUntil ?? 0)) return true;
    unit.brace = 0;
    return false;
  }

  function step(state, unit, dt, ops) {
    const run = unit.cavalryRun;
    const now = state.time;
    if (!living(unit)) return;
    if (unit.stagger > 0) {
      if (run.stage === 'charge') withdraw(run, now, run.plan.start, 1.8);
      run.speed = 0;
      return;
    }
    const foes = state.units.filter(other => living(other) && other.side !== unit.side);
    if (run.stage === 'charge') {
      charge(unit, foes, now, dt, ops);
      return;
    }
    if (run.stage === 'withdraw') {
      if (now < (run.brakeUntil ?? 0)) {
        if (run.speed > 0) {
          run.speed = Math.max(0, run.speed - dt * 390);
          ops.move(unit, unit.dx * run.speed * dt, unit.dy * run.speed * dt);
          unit.moving = run.speed > 6;
        }
        return;
      }
      if (distance(unit, run.next) > 55 && now < run.until) {
        maneuver(unit, run.next, dt, ops);
        ops.thrust(unit, foes);
        return;
      }
      run.stage = 'roam';
      run.lane *= -1;
      run.waypoint = null;
    }
    if (run.stage === 'approach') {
      const { start, contact, target, heading } = run.plan;
      const enemy = state.units[target];
      const gap = distance(unit, start);
      const dx = Math.cos(heading);
      const dy = Math.sin(heading);
      if (!living(enemy) || distance(enemy, contact) > 156 || now > run.until || (gap > 110 && !ops.clear(unit, unit, start))) {
        run.stage = 'roam';
        run.checkAt = now + .43;
        run.plan = null;
      } else {
        const course = run.heading ?? Math.atan2(unit.dy, unit.dx);
        const cross = (contact.y - unit.y) * Math.cos(course) - (contact.x - unit.x) * Math.sin(course);
        const ahead = (contact.x - unit.x) * Math.cos(course) + (contact.y - unit.y) * Math.sin(course);
        if (gap < 118 && Math.abs(angleBetween(course, heading)) < .25 && Math.abs(cross) < 27 && ahead > 235) {
          const exit = project(unit, Math.cos(course), Math.sin(course), ahead + RUN_OUT);
          if (ops.clear(unit, unit, exit) && !(front(enemy, Math.cos(course)) && enemy.brace > .25)) {
            beginRun(run, exit, now);
            charge(unit, foes, now, dt, ops);
          } else withdraw(run, now, start, .7);
        } else {
          const approach = gap < 108 && ahead > 255 ? project(start, dx, dy, 108) : start;
          maneuver(unit, approach, dt, ops);
        }
        return;
      }
    }
    if (now >= run.checkAt) {
      run.checkAt = now + .43;
      const friends = state.units.filter(other => living(other) && other.side === unit.side && !other.cavalryRun);
      if (now >= run.readyAt && !unit.action) {
        run.plan = shot(unit, friends, foes, ops.clear);
        if (run.plan) {
          run.stage = 'approach';
          run.until = now + 4.6;
          maneuver(unit, run.plan.start, dt, ops);
          return;
        }
      }
      if (!run.waypoint || distance(unit, run.waypoint) < 50 || !ops.clear(unit, unit, run.waypoint)) {
        const infantry = friends.filter(friend => (friend.post === 0 || friend.attackingCamp) && distance(unit, friend) < 710);
        const lead = infantry.sort((a, b) => (b.x - a.x) * unit.camp.facing)[0];
        const home = lead ? project(lead, -unit.camp.facing, 0, 155) : null;
        run.waypoint = home && lanePoint(unit, home, foes, ops.clear) || ops.objective(state, unit);
        if (home && distance(unit, run.waypoint) < 40) run.lane *= -1;
      }
    }
    maneuver(unit, run.waypoint, dt, ops);
    ops.thrust(unit, foes);
  }

  const api = { rider, step, brace, CHARGE_SPEED, IMPACT_SPEED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.FrontierCavalry = api;
})();
