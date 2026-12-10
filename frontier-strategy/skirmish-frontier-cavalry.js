(() => {
  'use strict';

  const GALLOP = 258;
  const TURN_WALK = 94;
  const ROAM_SPEED_SCALE = 1.08;
  const ACCELERATION = 350;
  const BRAKING = 470;
  const REIN_BRAKING = 3300;
  const REIN_STOP_TIME = .52;
  const CHARGE_SPEED = 542;
  const CHARGE_ACCELERATION = 1035;
  const IMPACT_SPEED = 394;
  const RUN_OUT = 600;
  const NOSE = 47;
  const CONTACT = 34;
  const BRACE_TIME = .46;
  const AVOID_ANGLES = [.48, .86, 1.24, 1.63, 2.14, Math.PI];
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const project = (point, dx, dy, length) => ({ x: point.x + dx * length, y: point.y + dy * length });
  const front = (unit, dx) => -unit.facing * dx > .56;
  const living = unit => unit.hp > 0 && !unit.structure;
  const angleBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

  function rider(lane) {
    return { wing: lane, stage: 'roam', checkAt: lane < 0 ? 0 : .24, speed: 0, heading: null,
      attempts: 0, breaks: 0, stops: 0 };
  }

  function shieldLine(target, foes) {
    return target.profile.weapon === 'shield' && foes.some(other => other !== target && other.profile.weapon === 'shield' &&
      Math.abs(other.x - target.x) < 95 && distance(other, target) < 116);
  }

  function chooseTarget(unit, foes, clear, roadClear) {
    const run = unit.cavalryRun;
    let best;
    let highest = -Infinity;
    for (const target of foes) {
      if (target.special === 'hunter') continue;
      const gap = distance(unit, target);
      const fleeing = target.profile.role === 'commander' && (target.retreating || target.hp < target.maxHp * .25);
      if (gap > (fleeing ? 1280 : 1060)) continue;
      const dx = (target.x - unit.x) / Math.max(1, gap);
      const dy = (target.y - unit.y) / Math.max(1, gap);
      const guarded = front(target, dx) && (target.brace > .25 || shieldLine(target, foes));
      const score = -gap * .22 + (target.profile.weapon === 'bow' ? 58 : 0) - (guarded ? 135 : 0) +
        (fleeing ? 210 : 0) + (target.index === run.target ? 44 : 0) +
        (unit.dx * dx + unit.dy * dy) * 40 - run.wing * dy * 15;
      if (score <= highest || roadClear && !roadClear(unit, target) || !clear(unit, unit, target)) continue;
      best = target;
      highest = score;
    }
    return best;
  }

  function faceRider(unit, dx, dy, face) {
    const previous = unit.facing;
    face(unit, dx, dy);
    if (Math.abs(dx) < .19) unit.facing = previous;
  }

  function stepReinStop(unit, dt, move) {
    const run = unit.cavalryRun;
    unit.moving = false;
    if (run.speed > 0) {
      const elapsed = Math.min(dt, run.speed / REIN_BRAKING);
      const speed = Math.max(0, run.speed - REIN_BRAKING * dt);
      const stride = (run.speed + speed) * .5 * elapsed;
      const { x, y } = unit;
      move(unit, unit.dx * stride, unit.dy * stride);
      unit.moving = distance(unit, { x, y }) > .04;
      run.speed = speed;
    }
    run.reinStop.progress += dt / REIN_STOP_TIME;
    if (run.reinStop.progress >= 1) run.reinStop = null;
  }

  function clearHeading(unit, heading, range, clear) {
    return clear(unit, unit, project(unit, Math.cos(heading), Math.sin(heading), range));
  }

  function clearCourse(unit, heading, range, { clear, terrainClear }) {
    return clearHeading(unit, heading, range, clear) &&
      (!terrainClear || clearHeading(unit, heading, range, terrainClear));
  }

  function steer(unit, aim, dt, ops, running) {
    const { move, face, terrainClear, speedScale } = ops;
    const run = unit.cavalryRun;
    const heading = run.heading ?? Math.atan2(unit.dy, unit.dx);
    let turn = angleBetween(heading, aim);
    const range = clamp(run.speed * .55, 98, 280);
    const probe = heading + clamp(turn, -.45, .45);
    const brushAhead = terrainClear && !clearHeading(unit, probe, range, terrainClear);
    if (brushAhead || !clearHeading(unit, probe, range, ops.clear)) {
      const side = run.turnSide || Math.sign(turn) || run.wing;
      for (const offset of AVOID_ANGLES) {
        const safe = [side, -side].find(sign => clearCourse(unit, heading + sign * offset, range, ops));
        if (safe) {
          turn = safe * offset;
          run.turnSide = safe;
          break;
        }
      }
    } else if (Math.abs(turn) > 2.65 && run.stage === 'return') {
      turn = Math.abs(turn) * run.turnSide;
    }
    const corner = running ? clamp((Math.abs(turn) - .25) / 1.44, 0, 1) : clamp((Math.abs(turn) - .23) / .94, 0, 1);
    const depth = running ? 1 : clamp((Math.abs(Math.sin(aim)) - .16) / .26, 0, 1);
    const minPace = running ? 176 : TURN_WALK;
    const targetSpeed = (minPace + ((running ? 288 : GALLOP) - minPace) * Math.min(1 - corner, depth)) *
      (running ? 1 : ROAM_SPEED_SCALE) * (speedScale?.(unit) ?? 1);
    const pace = brushAhead ? Math.min(targetSpeed, 135) : targetSpeed;
    const speed = run.speed + clamp(pace - run.speed, -(brushAhead ? REIN_BRAKING : BRAKING) * dt, ACCELERATION * dt);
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
    return traveled;
  }

  function beginRun(unit, gap) {
    const run = unit.cavalryRun;
    run.stage = 'charge';
    run.attempts++;
    run.struck = false;
    run.forward = gap + 205;
  }

  function startReturn(run, clearance = 0) {
    run.stage = 'return';
    run.clearance = clearance;
    run.turnSide = run.wing;
    run.checkAt = 0;
  }

  function charge(unit, foes, now, dt, ops) {
    const run = unit.cavalryRun;
    const heading = run.heading;
    const dx = Math.cos(heading);
    const dy = Math.sin(heading);
    const probe = clamp(run.speed * .52, 135, 280);
    const brushAhead = ops.terrainClear && !clearHeading(unit, heading, probe, ops.terrainClear);
    if (run.forward <= 0 || brushAhead || !clearHeading(unit, heading, probe, ops.clear)) {
      startReturn(run, brushAhead ? 125 : 0);
      steer(unit, heading + run.turnSide * 1.45, dt, ops, true);
      return;
    }
    const speed = Math.min(CHARGE_SPEED * (ops.speedScale?.(unit) ?? 1), run.speed + CHARGE_ACCELERATION * dt);
    const stride = (run.speed + speed) * .5 * dt;
    faceRider(unit, dx, dy, ops.face);
    const stoppingDistance = run.speed ** 2 / (2 * REIN_BRAKING);
    let contact = Math.max(stride, stoppingDistance + 92);
    let target;
    if (!run.struck) for (const foe of foes) {
      const x = foe.x - unit.x;
      const y = foe.y - unit.y;
      const ahead = x * dx + y * dy;
      const across = x * -dy + y * dx;
      if (ahead < 0 || Math.abs(across) >= CONTACT) continue;
      const entry = Math.max(0, ahead - NOSE - Math.sqrt(CONTACT ** 2 - across ** 2));
      if (entry > contact || !ops.clear(unit, unit, foe)) continue;
      contact = entry;
      target = foe;
    }
    const defended = target && contact > stoppingDistance + 16 && front(target, dx) &&
      (target.brace >= .75 || shieldLine(target, foes));
    if (!run.struck && run.speed >= IMPACT_SPEED && defended) {
      startReturn(run, 180);
      run.stops++;
      run.reinStop = { progress: 0 };
      stepReinStop(unit, dt, ops.move);
      return;
    }
    run.speed = speed;
    if (target && contact <= stride) {
      const outcome = run.speed < IMPACT_SPEED ? 'short' : front(target, dx) && target.brace >= 1 ? 'braced'
        : front(target, dx) && shieldLine(target, foes) ? 'shielded' : 'broken';
      run.struck = true;
      ops.impact(unit, target, outcome, dx, dy);
      if (outcome === 'braced' || outcome === 'shielded') {
        run.stops++;
        ops.move(unit, dx * contact, dy * contact);
        startReturn(run, 180);
        run.speed = outcome === 'shielded' ? 109 : 0;
        run.brakeUntil = now + (outcome === 'shielded' ? .24 : .37);
        return;
      }
      if (outcome === 'broken') run.breaks++;
      run.forward = RUN_OUT;
    }
    const { x, y } = unit;
    ops.move(unit, dx * stride, dy * stride);
    const traveled = distance(unit, { x, y });
    run.forward -= traveled;
    unit.moving = traveled > .04;
  }

  function brace(state, unit, dt, chargingRiders = state.units) {
    if (unit.retreating) {
      unit.brace = 0;
      unit.braceUntil = 0;
      return false;
    }
    if (unit.profile.weapon !== 'spear' || unit.cavalryRun || unit.action || unit.stagger > 0 || unit.dash > 0) {
      unit.brace = 0;
      return false;
    }
    const threat = chargingRiders.find(rider => rider.side !== unit.side && living(rider) && rider.cavalryRun?.stage === 'charge' &&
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

  function followObjective(state, unit, dt, ops) {
    const run = unit.cavalryRun;
    const onCampaign = state.frontier && !state.cavalryTest;
    const goal = ops.objective(state, unit);
    const gap = distance(unit, goal);
    run.stage = 'roam';
    if (onCampaign && gap <= 23) {
      run.speed = 0;
      return;
    }
    const heading = run.heading ?? Math.atan2(unit.dy, unit.dx);
    const aim = gap > 40 || onCampaign ? Math.atan2(goal.y - unit.y, goal.x - unit.x) : heading + run.wing * .85;
    steer(unit, aim, dt, ops, onCampaign && gap > 185);
  }

  function step(state, unit, dt, ops) {
    const run = unit.cavalryRun;
    const now = state.time;
    if (!living(unit)) return;
    if (unit.stagger > 0 && !(run.stage === 'charge' && run.speed >= IMPACT_SPEED)) {
      if (run.stage === 'charge') startReturn(run, 180);
      run.speed = 0;
      run.reinStop = null;
      return;
    }
    if (ops.inWild?.(unit)) {
      const exit = ops.escape(unit);
      if (run.stage !== 'return') startReturn(run);
      run.target = undefined;
      run.reinStop = null;
      run.speed = Math.min(run.speed, 150);
      if (exit && distance(unit, exit) > 3) steer(unit, Math.atan2(exit.y - unit.y, exit.x - unit.x), dt, ops, true);
      const beast = state.units[unit.wildThreat?.index];
      if (beast?.hp > 0 && !beast.returning && unit.wildThreat.until > now) ops.thrust(unit, [beast]);
      return;
    }
    if (run.reinStop) {
      stepReinStop(unit, dt, ops.move);
      return;
    }
    const priority = ops.priority?.(state, unit);
    if (state.frontier && !state.cavalryTest && !state.frontier.passBattleStarted && !unit.homeRelief && !priority && run.stage !== 'charge') {
      followObjective(state, unit, dt, ops);
      return;
    }
    const foes = state.units.filter(other => living(other) && other.side !== unit.side &&
      (!other.neutral || (unit.wildThreat?.index === other.index && unit.wildThreat.until > now && !other.returning)) &&
      (!ops.canEngage || ops.canEngage(unit, other)));
    if (run.stage === 'charge') {
      charge(unit, foes, now, dt, ops);
      return;
    }
    if (now < (run.brakeUntil ?? 0)) {
      if (run.speed > 0) {
        run.speed = Math.max(0, run.speed - dt * 390);
        ops.move(unit, unit.dx * run.speed * dt, unit.dy * run.speed * dt);
        unit.moving = run.speed > 6;
      }
      return;
    }
    if (now >= run.checkAt) {
      run.checkAt = now + .22;
      run.target = priority && ops.roadClear(unit, priority) ? priority.index : chooseTarget(unit, foes, ops.clear, ops.roadClear)?.index;
    }
    const heading = run.heading ?? Math.atan2(unit.dy, unit.dx);
    const target = state.units[run.target];
    if (!target || !living(target) || ops.roadClear && !ops.roadClear(unit, target)) {
      run.target = undefined;
      if (run.stage === 'return' && run.clearance > 0) {
        run.clearance -= steer(unit, heading + run.turnSide * .8, dt, ops, true);
        return;
      }
      ops.thrust(unit, foes.filter(foe => foe.special === 'hunter'));
      if (ops.siege?.(unit)) run.stage = 'approach';
      else followObjective(state, unit, dt, ops);
      return;
    }

    const gap = distance(unit, target);
    const bearing = Math.atan2(target.y - unit.y, target.x - unit.x);
    const guarded = front(target, Math.cos(bearing)) && (target.brace > .25 || shieldLine(target, foes));
    if (run.clearance > 0 || gap < 218) {
      if (!(run.clearance > 0)) startReturn(run, 255);
      // Keep moving past close enemies before committing to a turn back in.
      const away = angleBetween(heading, bearing);
      const aim = Math.abs(away) > .68 ? heading : bearing + run.turnSide * 1.2;
      run.clearance -= steer(unit, aim, dt, ops, true);
      return;
    }
    if (run.stage !== 'return') run.stage = 'approach';
    const alignment = Math.abs(angleBetween(heading, bearing));
    if (!guarded && !unit.action && gap >= 246 && gap < 650 && alignment < .11 &&
        Math.sin(alignment) * gap < 27 && clearCourse(unit, heading, gap + 150, ops)) {
      run.heading = heading;
      beginRun(unit, gap);
      charge(unit, foes, now, dt, ops);
      return;
    }
    const aim = guarded ? bearing + run.wing * .92 : bearing;
    steer(unit, aim, dt, ops, true);
    ops.thrust(unit, foes);
  }

  const api = { rider, step, brace, CHARGE_SPEED, IMPACT_SPEED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.FrontierCavalry = api;
})();
