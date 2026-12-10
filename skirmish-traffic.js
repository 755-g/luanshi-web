(() => {
  'use strict';

  const GAP = 43;
  const PASS_GAP = GAP + 4;
  const CELL = GAP * 2;
  const EPSILON = .001;
  const STALL_TIME = .65;
  const MIN_PROGRESS = 4;
  const gateTraffic = new WeakMap();
  const sidesteps = new WeakMap();
  const passing = new WeakMap();
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const point = (from, dx, dy) => ({ x: from.x + dx, y: from.y + dy });
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const difference = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const limit = (value, min, max) => Math.max(min, Math.min(max, value));

  function neighborhood(units) {
    const cells = new Map();
    const key = (x, y) => x * 65536 + y;
    const cellKey = unit => key(Math.floor(unit.x / CELL), Math.floor(unit.y / CELL));
    function add(unit) {
      const id = cellKey(unit);
      if (!cells.has(id)) cells.set(id, new Set());
      cells.get(id).add(unit);
    }
    function refresh(unit, from) {
      const id = cellKey(from);
      if (cellKey(unit) === id) return;
      cells.get(id).delete(unit);
      add(unit);
    }
    for (const unit of units) add(unit);
    return {
      around(from, to = from, reach = PASS_GAP) {
        const nearby = [];
        for (let x = Math.floor((Math.min(from.x, to.x) - reach) / CELL);
          x <= Math.floor((Math.max(from.x, to.x) + reach) / CELL); x++) {
          for (let y = Math.floor((Math.min(from.y, to.y) - reach) / CELL);
            y <= Math.floor((Math.max(from.y, to.y) + reach) / CELL); y++) {
            const units = cells.get(key(x, y));
            if (units) nearby.push(...units);
          }
        }
        return nearby;
      },
      move(unit, to, commit) {
        const from = { x: unit.x, y: unit.y };
        commit(unit, to.x - unit.x, to.y - unit.y);
        refresh(unit, from);
      },
      refresh,
    };
  }

  function firstContact(from, step, other, minimum = GAP) {
    const x = from.x - other.x;
    const y = from.y - other.y;
    const length = step.x * step.x + step.y * step.y;
    const approach = x * step.x + y * step.y;
    if (approach >= -EPSILON || length < EPSILON ** 2) return 1;
    const gap = x * x + y * y - minimum ** 2;
    if (gap <= EPSILON) return 0;
    const inside = approach ** 2 - length * gap;
    return inside > 0 ? Math.min(1, (-approach - Math.sqrt(inside)) / length) : 1;
  }

  function contactPoint(unit, to, neighbors, ops, permitsPriority, from = unit, exclude) {
    let fraction = 1;
    let blocker = null;
    const step = difference(to, from);
    for (const other of neighbors.around(from, to)) {
      if (other === unit || other === exclude || !ops.collides(unit, other) ||
          (permitsPriority && ops.priority.has(unit) && unit.side === other.side && !other.dummy)) continue;
      const time = firstContact(from, step, other);
      if (time >= fraction || !ops.connected(unit, other)) continue;
      fraction = time;
      blocker = other;
    }
    return { to: point(from, step.x * fraction, step.y * fraction), blocker };
  }

  function laneFor(a, b, axis, ops) {
    const across = { x: -axis.y, y: axis.x };
    const gap = dot(difference(a, b), across);
    for (const side of [Math.sign(gap) || 1, -(Math.sign(gap) || 1)]) {
      const needed = PASS_GAP - gap * side;
      const normal = { x: across.x * side, y: across.y * side };
      const room = (unit, sign) => {
        const end = point(unit, normal.x * needed * sign, normal.y * needed * sign);
        return dot(difference(ops.ground(unit, end, false), unit), normal) * sign;
      };
      const roomA = room(a, 1);
      const roomB = room(b, -1);
      if (roomA + roomB < needed - EPSILON) continue;
      const minA = Math.max(0, needed - roomB);
      const maxA = Math.min(needed, roomA);
      for (const offset of [limit(needed / 2, minA, maxA), maxA, minA]) {
        const startA = point(a, normal.x * offset, normal.y * offset);
        const startB = point(b, -normal.x * (needed - offset), -normal.y * (needed - offset));
        const endA = point(startA, axis.x * GAP * 1.5, axis.y * GAP * 1.5);
        const endB = point(startB, -axis.x * GAP * 1.5, -axis.y * GAP * 1.5);
        if (ops.reaches(a, startA, endA) && ops.reaches(b, startB, endB)) {
          return { across, laneA: dot(startA, across), laneB: dot(startB, across) };
        }
      }
    }
    return null;
  }

  function activePass(unit, requests) {
    const pass = passing.get(unit);
    if (!pass) return null;
    const { partner, axis } = pass;
    if (!requests.has(partner) || dot(difference(partner, unit), axis) <= -GAP ||
        dot(requests.get(unit).step, axis) < -EPSILON) {
      passing.delete(unit);
      if (passing.get(partner)?.partner === unit) passing.delete(partner);
      return null;
    }
    return pass;
  }

  function choosePasses(actors, requests, neighbors, ops, halls, queues) {
    for (const [unit, request] of requests) {
      if (request.dash || ops.priority.has(unit) || activePass(unit, requests) || queues.has(unit)) continue;
      for (const other of neighbors.around(unit, unit, GAP + 24)) {
        const crossing = requests.get(other);
        if (other.index <= unit.index || !crossing || crossing.dash || other.side !== unit.side || ops.priority.has(other) ||
            queues.has(other) || activePass(other, requests) || !ops.collides(unit, other)) continue;
        const relative = difference(request.step, crossing.step);
        const stride = Math.hypot(relative.x, relative.y);
        if (stride < EPSILON || dot(request.step, crossing.step) > -.5 * request.length * crossing.length ||
            firstContact(unit, relative, other, PASS_GAP) >= 1 || !ops.connected(unit, other)) continue;
        const axis = { x: relative.x / stride, y: relative.y / stride };
        const lanes = laneFor(unit, other, axis, ops);
        if (!lanes) {
          const from = point(unit, -axis.x * PASS_GAP, -axis.y * PASS_GAP);
          const to = point(other, axis.x * PASS_GAP, axis.y * PASS_GAP);
          const hall = passage(from, to);
          hall.side = unit.side;
          hall.entries = new Map();
          if (managePassage(hall, requests, actors, neighbors, ops, queues)) halls.set(hall, hall);
          break;
        }
        const { across, laneA, laneB } = lanes;
        passing.set(unit, { partner: other, axis, across, lane: laneA, lastProgress: ops.time, progress: dot(unit, axis) });
        const reverse = { x: -axis.x, y: -axis.y };
        passing.set(other, { partner: unit, axis: reverse, across, lane: laneB, lastProgress: ops.time, progress: dot(other, reverse) });
        break;
      }
    }
  }

  function passage(from, to, width = GAP) {
    const span = distance(from, to);
    return { from, to, span, width, axis: { x: (to.x - from.x) / span, y: (to.y - from.y) / span } };
  }

  function passagePosition(hall, unit) {
    const offset = difference(unit, hall.from);
    return { along: dot(offset, hall.axis), across: offset.y * hall.axis.x - offset.x * hall.axis.y };
  }

  function hallMouth(hall, side) {
    return side > 0 ? hall.from : hall.to;
  }

  function passingThrough(hall, unit, request, ops) {
    const { along, across } = passagePosition(hall, unit);
    if (!request || ops.priority.has(unit) || Math.abs(across) > hall.width + GAP || along < -GAP * 2 || along > hall.span + GAP * 2) return 0;
    const travel = dot(request.step, hall.axis);
    if (Math.abs(travel) < request.length * .3) return 0;
    const side = Math.sign(travel);
    const entry = hallMouth(hall, side);
    const exit = hallMouth(hall, -side);
    if (side > 0 ? along >= hall.span - EPSILON : along <= EPSILON) return 0;
    if (hall.gate ? hall.gate.hp > 0 && hall.gate.side !== unit.side : !ops.reaches(unit, entry, exit)) return 0;
    const progress = side > 0 ? along : hall.span - along;
    const goal = request.goal && passagePosition(hall, request.goal);
    if (goal && hall.gate) {
      const slope = (hall.gate.building ?? hall.gate.headquarters).wallSlope;
      const here = along - hall.span * .5 - slope * across;
      const there = goal.along - hall.span * .5 - slope * goal.across;
      if (here * there > 0 && Math.abs(there) > GAP * .5) return 0;
    }
    if (goal && (side > 0 ? goal.along : hall.span - goal.along) <= EPSILON && progress <= EPSILON) return 0;
    const next = progress >= GAP * .65 ? exit : entry;
    return ops.reaches(unit, unit, next) || (hall.gate && ops.reaches(unit, unit, hall.gate)) ? side : 0;
  }

  function holdingPoint(hall, unit, side, neighbors, ops) {
    const mouth = hallMouth(hall, side);
    const away = { x: -hall.axis.x * side, y: -hall.axis.y * side };
    const back = point(mouth, away.x * PASS_GAP, away.y * PASS_GAP);
    const across = { x: -away.y, y: away.x };
    const preferred = Math.sign(dot(difference(unit, mouth), across)) || 1;
    for (const lateral of [preferred, -preferred, 0]) {
      const to = point(back, lateral * across.x * PASS_GAP, lateral * across.y * PASS_GAP);
      if (neighbors.around(to).some(other => other !== unit && distance(other, to) < PASS_GAP && ops.collides(unit, other))) continue;
      if (ops.reaches(unit, unit, to) && !contactPoint(unit, to, neighbors, ops, false).blocker) return to;
      if (ops.reaches(unit, unit, mouth) && ops.reaches(unit, mouth, to) && distance(unit, mouth) > 2 &&
          !contactPoint(unit, mouth, neighbors, ops, false).blocker) return mouth;
    }
    return unit;
  }

  function toward(unit, request, goal) {
    const delta = difference(goal, unit);
    const gap = Math.hypot(delta.x, delta.y);
    const length = Math.min(request.length, gap);
    const scale = gap < EPSILON ? 0 : length / gap;
    return { ...request, step: { x: delta.x * scale, y: delta.y * scale }, length, goal, queued: true };
  }

  function followGateLane(hall, entry, request, ops) {
    const { unit, direction, progress } = entry;
    const mouth = hallMouth(hall, direction);
    const exit = hallMouth(hall, -direction);
    if (entry.lane === undefined) {
      const offset = Math.sign(unit.y - hall.gate.y) || (unit.index % 2 ? 1 : -1);
      const sides = [offset, -offset, 0];
      entry.lane = sides.map(side => side * GAP * .58).find(lane =>
        ops.reaches(unit, point(mouth, 0, lane), point(exit, 0, lane))) ?? 0;
    }
    const entryPoint = point(mouth, 0, entry.lane);
    const clear = point(exit, 3 * direction, entry.lane);
    if (progress >= GAP * .3 || distance(unit, entryPoint) < 3 ||
        (progress >= -GAP && ops.reaches(unit, unit, clear))) entry.entered = true;
    const step = toward(unit, request, entry.entered ? clear : entryPoint);
    step.order = progress;
    return step;
  }

  function managePassage(hall, requests, actors, neighbors, ops, queues) {
    const contenders = [];
    for (const unit of actors) {
      if (unit.side !== hall.side || queues.has(unit) || ops.priority.has(unit)) continue;
      const direction = passingThrough(hall, unit, requests.get(unit), ops);
      if (!direction && !hall.entries.has(unit)) continue;
      const { along, across } = passagePosition(hall, unit);
      if (!requests.has(unit) || Math.abs(across) > hall.width + GAP * 2 ||
          along < -GAP * 3 || along > hall.span + GAP * 3) continue;
      const entry = hall.entries.get(unit) ?? { unit, direction, since: ops.time };
      if (entry.direction > 0 ? along > hall.span + EPSILON : along < -EPSILON) continue;
      if (direction && direction !== entry.direction) continue;
      entry.progress = entry.direction > 0 ? along : hall.span - along;
      contenders.push(entry);
    }
    hall.entries = new Map(contenders.map(entry => [entry.unit, entry]));
    if (!hall.entries.has(hall.owner?.unit)) hall.owner = null;
    if (!contenders.length) return false;
    const inside = entry => entry.progress > GAP * .45 && entry.progress < hall.span;
    const oldest = (a, b) => a.since - b.since || b.progress - a.progress || a.unit.index - b.unit.index;
    if (!hall.owner) {
      const waitingOpposite = contenders.filter(entry => entry.direction !== hall.lastDirection);
      hall.owner = contenders.filter(inside).sort((a, b) => b.progress - a.progress || oldest(a, b))[0] ??
        (waitingOpposite.length ? waitingOpposite : contenders).sort(oldest)[0];
      hall.owner.best = hall.owner.progress;
      hall.owner.checkedAt = ops.time;
      hall.owner.retreating = false;
      hall.owner.entered = inside(hall.owner);
    }
    const owner = hall.owner;
    if (owner.progress > owner.best + MIN_PROGRESS) {
      owner.best = owner.progress;
      owner.checkedAt = ops.time;
    }
    const exit = hallMouth(hall, -owner.direction);
    const blockedExit = neighbors.around(exit).some(other => other !== owner.unit && !hall.entries.has(other) &&
      distance(other, exit) < GAP && ops.collides(owner.unit, other) && ops.connected(owner.unit, other));
    if (hall.gate && contenders.every(entry => entry.direction === owner.direction)) {
      for (const entry of contenders) {
        passing.delete(entry.unit);
        queues.set(entry.unit, followGateLane(hall, entry, requests.get(entry.unit), ops));
      }
      return true;
    }
    const otherInside = contenders.some(other => other !== owner && other.direction !== owner.direction && inside(other));
    if (!otherInside && ops.time - owner.checkedAt > STALL_TIME && (blockedExit || owner.entered)) owner.retreating = true;
    if (owner.retreating && owner.progress <= -GAP * .5 && !blockedExit) {
      hall.owner = null;
    }

    hall.lastDirection = owner.direction;
    const mouth = hallMouth(hall, owner.direction);
    if (owner.progress >= GAP * .4 || distance(owner.unit, mouth) < 2 ||
        (hall.gate && owner.progress >= -GAP * .35 && ops.reaches(owner.unit, owner.unit, hall.gate))) owner.entered = true;
    const crossing = hall.gate && owner.progress < hall.span * .5 - 1 ? hall.gate :
      point(exit, hall.axis.x * owner.direction * 3, hall.axis.y * owner.direction * 3);
    for (const entry of contenders) {
      const { unit, direction, progress } = entry;
      const request = requests.get(unit);
      passing.delete(unit);
      const waitingForExit = entry === owner && (blockedExit || otherInside);
      if (entry.hold && (distance(unit, entry.hold) < 2 && distance(entry.hold, hallMouth(hall, direction)) < 2 ||
          !ops.reaches(unit, unit, entry.hold))) entry.hold = null;
      const hold = () => {
        entry.hold ??= holdingPoint(hall, unit, direction, neighbors, ops);
        if (entry.hold === unit) entry.hold = null;
        return entry.hold ?? unit;
      };
      const goal = entry === owner && !owner.retreating
        ? waitingForExit ? unit : !owner.entered ? mouth : crossing
        : direction === owner.direction && entry !== owner && progress < 0 && distance(unit, mouth) > GAP ? unit :
          hold();
      queues.set(unit, toward(unit, request, goal));
    }
    return true;
  }

  function queuePassages(state, actors, requests, neighbors, ops, queues) {
    if (ops.queueCampGates === false) return new Map();
    if (!gateTraffic.has(state)) gateTraffic.set(state, new Map());
    const halls = gateTraffic.get(state);
    for (const [key, hall] of halls) {
      if (!managePassage(hall, requests, actors, neighbors, ops, queues)) halls.delete(key);
    }
    for (const camp of state.frontier ? state.arena.camps : []) {
      if (halls.has(camp)) continue;
      const hall = passage(point(camp, -110, 0), point(camp, 110, 0), (camp.gate ?? camp.headquarters).halfSpan - 20);
      hall.gate = state.units[state.frontier.armies[camp.side].gate];
      const approaching = neighbors.around(camp, camp, 200).filter(unit => !queues.has(unit))
        .map(unit => ({ unit, direction: passingThrough(hall, unit, requests.get(unit), ops) }))
        .filter(entry => entry.direction);
      const first = approaching.find(entry => approaching.some(other => other !== entry && other.unit.side === entry.unit.side));
      if (!first) continue;
      hall.side = first.unit.side;
      hall.entries = new Map();
      if (managePassage(hall, requests, actors, neighbors, ops, queues)) halls.set(camp, hall);
    }
    return halls;
  }

  function desiredStep(unit, request, ops, requests) {
    const pass = !request.queued && activePass(unit, requests);
    if (!pass) return request.step;
    const progress = dot(unit, pass.axis);
    if (progress > pass.progress + MIN_PROGRESS) {
      pass.progress = progress;
      pass.lastProgress = ops.time;
    } else if (ops.time - pass.lastProgress > STALL_TIME) {
      passing.delete(unit);
      passing.delete(pass.partner);
      return request.step;
    }
    const sideways = limit(pass.lane - dot(unit, pass.across), -request.length * .85, request.length * .85);
    const forward = Math.sqrt(Math.max(0, request.length ** 2 - sideways ** 2));
    return { x: pass.axis.x * forward + pass.across.x * sideways, y: pass.axis.y * forward + pass.across.y * sideways };
  }

  function findDetour(unit, blocker, forward, across, side, neighbors, ops) {
    let detour = null;
    let best = -Infinity;
    for (const [back, sideways] of [[.05, 1.1], [.55, 1.15], [1, .9], [1.55, .7], [1.15, 0]]) {
      for (const sign of [side, -side]) {
        const target = point(unit, GAP * (across.x * sideways * sign - forward.x * back),
          GAP * (across.y * sideways * sign - forward.y * back));
        if (!ops.reaches(unit, unit, target) || contactPoint(unit, target, neighbors, ops, false).blocker) continue;
        const ahead = point(target, 3 * GAP * forward.x, 3 * GAP * forward.y);
        const end = ops.ground(unit, ahead, false, target);
        const reach = distance(target, contactPoint(unit, end, neighbors, ops, false, target).to) - back * GAP;
        if (reach <= best) continue;
        best = reach;
        detour = target;
      }
    }
    sidesteps.set(unit, { blocker, side, detour, forward, retryAt: ops.time + .18 });
  }

  function solveWalk(unit, request, step, neighbors, ops) {
    const permitsPriority = !request.queued;
    const memory = sidesteps.get(unit);
    if (!request.dash && memory?.detour && dot(step, memory.forward) > 0) {
      const gap = distance(unit, memory.detour);
      if (gap > 2) {
        const order = toward(unit, request, memory.detour);
        const target = ops.ground(unit, point(unit, order.step.x, order.step.y), false);
        const route = contactPoint(unit, target, neighbors, ops, permitsPriority);
        if (!route.blocker && distance(unit, route.to) > EPSILON) return route.to;
      }
      sidesteps.delete(unit);
    }
    const destination = ops.ground(unit, point(unit, step.x, step.y), true);
    const initial = contactPoint(unit, destination, neighbors, ops, permitsPriority);
    if (request.dash) return initial.to;
    const blocker = initial.blocker;
    const stepLength = Math.hypot(step.x, step.y);
    if (stepLength < EPSILON) return initial.to;
    const forward = { x: step.x / stepLength, y: step.y / stepLength };
    const across = { x: -forward.y, y: forward.x };
    if (!blocker) {
      if (unit !== ops.controlled && distance(unit, initial.to) < stepLength * .3 && ops.time >= (memory?.retryAt ?? 0)) {
        findDetour(unit, null, forward, across, memory?.side ?? 1, neighbors, ops);
      }
      return initial.to;
    }
    if (blocker.side !== unit.side) {
      const left = difference(destination, initial.to);
      const offset = difference(initial.to, blocker);
      const length = Math.hypot(offset.x, offset.y);
      if (length <= EPSILON) return initial.to;
      const normal = { x: offset.x / length, y: offset.y / length };
      const inward = Math.min(0, dot(left, normal));
      const target = point(initial.to, left.x - inward * normal.x, left.y - inward * normal.y);
      const ground = ops.ground(unit, target, false, initial.to);
      return contactPoint(unit, ground, neighbors, ops, permitsPriority, initial.to).to;
    }
    if (ops.priority.has(unit)) return initial.to;
    const bypassRoom = sign => {
      const offset = PASS_GAP - dot(difference(unit, blocker), across) * sign;
      const flank = point(unit, across.x * offset * sign, across.y * offset * sign);
      const forwardDistance = Math.max(0, dot(difference(blocker, unit), forward)) + GAP;
      const exit = point(flank, forward.x * forwardDistance, forward.y * forwardDistance);
      const edge = ops.ground(unit, flank, false);
      if (distance(edge, flank) > EPSILON || contactPoint(unit, flank, neighbors, ops, false).blocker) return 0;
      const far = ops.ground(unit, exit, false, flank);
      return distance(flank, contactPoint(unit, far, neighbors, ops, false, flank).to);
    };
    let side = memory?.blocker === blocker ? memory.side : Math.sign(dot(difference(unit, blocker), across)) || 1;
    if (!passing.has(unit) && bypassRoom(-side) > bypassRoom(side) + GAP * .25) side = -side;
    for (const sign of [side, -side]) {
      for (const advance of [.55, 0]) {
        const lateral = stepLength * Math.sqrt(1 - advance ** 2) * sign;
        const target = point(unit, step.x * advance + across.x * lateral, step.y * advance + across.y * lateral);
        const ground = ops.ground(unit, target, false);
        if (distance(target, ground) > EPSILON) continue;
        const route = contactPoint(unit, ground, neighbors, ops, false);
        if (route.blocker || !ops.connected(unit, blocker)) continue;
        sidesteps.set(unit, { blocker, side: sign });
        return route.to;
      }
    }
    if (!passing.has(unit) && ops.time >= (memory?.retryAt ?? 0)) {
      findDetour(unit, blocker, forward, across, side, neighbors, ops);
    }
    return initial.to;
  }

  function resolve(state, actors, requests, ops) {
    const neighbors = neighborhood(actors);
    const queues = new Map();
    const halls = queuePassages(state, actors, requests, neighbors, ops, queues);
    choosePasses(actors, requests, neighbors, ops, halls, queues);
    const moving = new Map();
    for (const [unit, request] of requests) {
      const resolved = queues.get(unit) ?? request;
      moving.set(unit, { request: resolved, step: desiredStep(unit, resolved, ops, requests), fraction: 1 });
    }
    for (const [unit, movement] of moving) {
      const { step } = movement;
      if (!step.x && !step.y) continue;
      for (const other of neighbors.around(unit, point(unit, step.x, step.y), GAP + 8)) {
        if (other.index <= unit.index || other.side === unit.side || !ops.collides(unit, other)) continue;
        const opposing = moving.get(other);
        if (!opposing || (!opposing.step.x && !opposing.step.y)) continue;
        const span = difference(other, unit);
        if (dot(step, span) <= 0 || dot(opposing.step, span) >= 0) continue;
        const contact = firstContact(unit, difference(step, opposing.step), other);
        if (contact >= 1 || !ops.connected(unit, other)) continue;
        movement.fraction = Math.min(movement.fraction, contact);
        opposing.fraction = Math.min(opposing.fraction, contact);
      }
    }
    const trafficOrder = [...queues.keys()].sort((a, b) => (queues.get(b).order ?? 0) - (queues.get(a).order ?? 0));
    const order = trafficOrder.length ? [...trafficOrder, ...actors.filter(unit => !queues.has(unit))] : actors;
    for (const unit of order) {
      const movement = moving.get(unit);
      if (!movement) {
        passing.delete(unit);
        sidesteps.delete(unit);
        continue;
      }
      const { request, fraction } = movement;
      const step = { x: movement.step.x * fraction, y: movement.step.y * fraction };
      const to = solveWalk(unit, request, step, neighbors, ops);
      const stride = distance(unit, to);
      neighbors.move(unit, to, ops.move);
      unit.moving = stride > EPSILON;
      const memory = sidesteps.get(unit);
      if (memory?.blocker && !memory.detour && (memory.blocker.hp <= 0 || distance(unit, memory.blocker) > PASS_GAP * 1.5)) sidesteps.delete(unit);
    }
    return neighbors;
  }

  const api = { GAP, resolve, neighborhood, contactPoint };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishTraffic = api;
})();
