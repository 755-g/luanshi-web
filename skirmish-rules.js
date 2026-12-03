(() => {
  'use strict';

  const frontier = typeof module !== 'undefined' && module.exports
    ? require('./skirmish-frontier.js') : globalThis.SkirmishFrontier;
  const mountedCombo = typeof module !== 'undefined' && module.exports
    ? require('./skirmish-mounted-combo.js') : globalThis.SkirmishMountedCombo;
  const chargeDrill = typeof module !== 'undefined' && module.exports
    ? require('./skirmish-charge-drill.js') : globalThis.SkirmishChargeDrill;
  const frontierCavalryAI = typeof module !== 'undefined' && module.exports
    ? require('./skirmish-frontier-cavalry.js') : globalThis.FrontierCavalry;
  const WIDTH = 1440;
  const HEIGHT = 620;
  const FIELD = Object.freeze({ left: 112, right: 1328, top: 322, bottom: 542 });
  // The dry sand, inset from the painted waterline at foot level.
  const FORD_BANK = Object.freeze([
    [150, 374], [170, 350], [228, 311], [507, 316], [799, 326],
    [1060, 337], [1195, 353], [1290, 373], [1325, 387], [1257, 416],
    [1132, 460], [1001, 496], [848, 517], [628, 524], [464, 510],
    [287, 473], [186, 441], [154, 410],
  ].map(point => Object.freeze(point)));
  const ARENAS = Object.freeze({
    plain: Object.freeze({ id: 'plain', name: '落日原', field: FIELD }),
    ford: Object.freeze({
      id: 'ford', name: '苇渡滩',
      field: Object.freeze({ outline: FORD_BANK, top: 311, bottom: 524 }),
    }),
    frontier: frontier.arena,
  });
  const DUEL_WIDTH = 1840;
  const DUEL_HEIGHT = 760;
  const FORD_GROUND_START = 280;
  const duelFordY = y => FORD_GROUND_START + (y - FORD_GROUND_START) *
    (DUEL_HEIGHT - FORD_GROUND_START) / (HEIGHT - FORD_GROUND_START);
  const DUEL_ARENAS = Object.freeze({
    plain: Object.freeze({
      ...ARENAS.plain, width: DUEL_WIDTH, height: DUEL_HEIGHT,
      field: Object.freeze({ ...FIELD, right: DUEL_WIDTH - FIELD.left, bottom: 672 }),
    }),
    ford: Object.freeze({
      ...ARENAS.ford, width: DUEL_WIDTH, height: DUEL_HEIGHT, groundStart: FORD_GROUND_START,
      field: Object.freeze({
        outline: Object.freeze(FORD_BANK.map(([x, y]) => Object.freeze([x * DUEL_WIDTH / WIDTH, duelFordY(y)]))),
        top: duelFordY(ARENAS.ford.field.top), bottom: duelFordY(ARENAS.ford.field.bottom),
      }),
    }),
  });
  const BODY_GAP = 43;
  const ALLY_YIELD_MEMORY = .18;
  const ALLY_YIELD_SCALE = .45;
  const ALLY_PASS_TIME = .95;
  const DASH_COOLDOWN = 2.7;
  const DASH_TIME = .18;
  const DASH_SPEED = 670;
  const MOUNT_RANGE = 82;
  const BANDAGE_TIME = 1.2;
  const BANDAGE_MOVE_SCALE = .40;
  const BANDAGE_HEAL_FRACTION = .25;
  const MEDICINE_RESTOCK_TIME = 120;
  const CAMP_TREATMENT_DELAY = 2;
  const CAMP_HEAL_FRACTION_PER_SECOND = .10;
  const MOUNT_SPEED_SCALE = 1.65;
  const MOUNT_JUMP_TIME = .74;
  const MOUNT_JUMP_HEIGHT = 64;
  const MOUNT_LANDING_PHASE = .77;
  const CAVALRY_NOSE = 51;
  const CAVALRY_AI_REVERSE_DELAY = .20;
  const CAVALRY_RETREAT_RANGE = 178;
  const DISMOUNT_STEP = 46;
  const JUMP_TIME = .58;
  const JUMP_HEIGHT = 52;
  const JUMP_MOVE_SCALE = .72;
  const EARLY_DIVE_HOP = 22;
  const BUFFER_RECOVERY = .11;
  const BUFFER_LIFETIME = .15;
  const COMBO_WINDOW = .30;
  const ACTION_DURATION_SCALE = 1.15;
  const COMMANDER_ATTACK_STEP_SCALE = .35;
  const SWEEP_WIDTH = 46;
  const ARROW_ORIGIN = 36;
  const REACTION_DURATION = { recoil: .20, guard: .17 };

  const spearStages = Object.freeze([
    { windup: .20, recovery: .16,
      shape: Object.freeze({ name: '直刺', type: 'pierce', range: 113, width: 33, knock: 66, color: '#f5e2b8' }) },
    { windup: .23, recovery: .17,
      shape: Object.freeze({ name: '横扫', type: 'cleave', range: 118, angle: .64, damage: 46, knock: 80, color: '#ffe0a1' }) },
    { windup: .30, recovery: .25,
      shape: Object.freeze({ name: '踏步重劈', type: 'cleave', range: 142, angle: .52, damage: 78, knock: 320, heavy: true, color: '#ffd083' }) },
  ]);

  const shieldStages = Object.freeze([
    { windup: .22, recovery: .14,
      shape: Object.freeze({ name: '盾顶', type: 'shield_bash', range: 84, angle: .58, damage: 28, knock: 48, stagger: .50, color: '#8de4da' }) },
    { windup: .23, recovery: .22,
      shape: Object.freeze({ name: '刀劈', type: 'cleave', range: 102, angle: .64, color: '#f5e2b8' }) },
  ]);

  const profiles = [
    Object.freeze({ name: '长枪兵', role: 'warrior', weapon: 'spear', hp: 950, speed: 265, reach: spearStages[0].shape.range, damage: 62, interval: .89, aiPause: .90, attacks: spearStages, arrowDamageScale: 1.20,
      skill: Object.freeze({ name: '贯虹枪', type: 'lunge', description: '蓄势突进，贯穿并击退一线敌人', range: 275, width: 38, travel: 168, damage: 150, knock: 310, windup: .38, recovery: .25, cooldown: 6.4, color: '#ffdf92' }) }),
    Object.freeze({ name: '刀盾兵', role: 'tank', weapon: 'shield', hp: 1200, speed: 233, reach: shieldStages[0].shape.range, damage: 56, interval: .81, aiPause: 1.10, attacks: shieldStages, arrowDamageScale: .80,
      skill: Object.freeze({ name: '震岳盾', type: 'shield_bash', description: '举盾减伤，盾击面前敌人并打断出招', range: 148, angle: .64, width: SWEEP_WIDTH, damage: 102, knock: 250, stagger: .32, guard: 1.45, windup: .46, recovery: .30, cooldown: 7.4, color: '#8de4da' }) })
  ];

  const quickShot = { name: '快射', type: 'arrow', autoAim: true, range: 470, width: 22, speed: 990, knock: 38, color: '#f5e2b8' };
  const FRONTIER_INFANTRY_NOTICE_RANGE = quickShot.range + 20;
  const archer = {
    name: '弓兵', role: 'archer', weapon: 'bow', hp: 780, speed: 243, reach: quickShot.range,
    damage: 64, aiPause: .36,
    attacks: [{ windup: .30, recovery: .25, cooldown: 1.5, shape: quickShot }],
    skill: { name: '穿云箭', type: 'arrow', description: '蓄力远射，命中使敌人踉跄', range: 570, width: 24,
      speed: 1300, damage: 140, knock: 140, stagger: .36, heavy: true, windup: .60, recovery: .34,
      cooldown: 6.4, color: '#ffd08b' },
  };
  const cavalry = Object.freeze({
    name: '骑兵', role: 'cavalry', weapon: 'spear', hp: 970, speed: 197,
    attacks: Object.freeze([Object.freeze({ windup: .22, recovery: .23, cooldown: .95,
      shape: Object.freeze({ name: '骑枪轻刺', type: 'pierce', mountedThrust: true,
        range: 128, width: 32, damage: 36, knock: 35, color: '#efdeb0' }) })]), aiPause: 0,
    skill: Object.freeze({
      name: '纵马冲锋', type: 'charge', description: '沿当前方向加速，撞到对手时将其撞飞',
      width: 34, damage: 150, knock: 680, stagger: .62, lift: 59, flight: .56,
      windup: .21, duration: .38, speed: 735, cooldown: 3.65, color: '#ffe0a1',
    }),
  });
  const duelProfiles = { spear: profiles[0], shield: profiles[1], bow: archer, cavalry };
  const FRONTIER_ARCHER_SLOTS = new Set([5, 10, 11, 16]);
  const frontierInfantry = [Object.freeze({ ...profiles[0], hp: 255 }), Object.freeze({ ...profiles[1], hp: 330 })];
  const frontierArcher = Object.freeze({ ...archer, hp: 210 });
  const frontierCavalry = Object.freeze({ ...cavalry, hp: 430 });
  const FRONTIER_RIDER_SLOTS = [13, 14];
  const CAVALRY_TEST_RIDER_SLOTS = [3, 4];
  const CAVALRY_WINGS = [-1, 1];

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const decay = (value, dt) => Math.max(0, value - dt);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const player = (state) => state.units[state.selected];
  const count = (state, side) => state.units.filter(unit => unit.side === side && unit.hp > 0 && !unit.structure).length;

  function outlineSpan(outline, axis, at) {
    let min = Infinity;
    let max = -Infinity;
    const cross = 1 - axis;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      if (at < Math.min(a[axis], b[axis]) || at > Math.max(a[axis], b[axis])) continue;
      if (a[axis] === b[axis]) {
        min = Math.min(min, a[cross], b[cross]);
        max = Math.max(max, a[cross], b[cross]);
      } else {
        const point = a[cross] + (b[cross] - a[cross]) * (at - a[axis]) / (b[axis] - a[axis]);
        min = Math.min(min, point);
        max = Math.max(max, point);
      }
    }
    return [min, max];
  }

  function fieldSpan(field, y) {
    if (field.frontier || !field.outline) return field;
    const [left, right] = outlineSpan(field.outline, 1, y);
    return { left, right };
  }

  function groundPoint(field, x, y) {
    if (field.frontier) return frontier.boundaryPoint(x, y);
    if (!field.outline) return { x: clamp(x, field.left, field.right), y: clamp(y, field.top, field.bottom) };
    if (y >= field.top && y <= field.bottom) {
      const span = fieldSpan(field, y);
      if (x >= span.left && x <= span.right) return { x, y };
    }
    // Project to the nearest bank segment so movement slides along a slope.
    let point;
    let nearestSquare = Infinity;
    for (let i = 0; i < field.outline.length; i++) {
      const [ax, ay] = field.outline[i];
      const [bx, by] = field.outline[(i + 1) % field.outline.length];
      const dx = bx - ax;
      const dy = by - ay;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      const bankX = ax + t * dx;
      const bankY = ay + t * dy;
      const square = (x - bankX) ** 2 + (y - bankY) ** 2;
      if (square < nearestSquare) {
        nearestSquare = square;
        point = { x: bankX, y: bankY };
      }
    }
    return point;
  }

  const dummyProfile = Object.freeze({ ...profiles[1], name: '练习木桩', hp: 2000 });
  const commander = {
    ...profiles[0], name: '白袍小将', role: 'commander', hp: 1800, speed: 315, interval: .68,
    flourish: Object.freeze({
      name: '摇枪花', type: 'spear_flourish', range: 116, width: 56, angle: 1.03,
      damage: 20, period: .42, moveScale: .62,
    }),
    airAttack: {
      recovery: .24,
      shape: { name: '空中下劈', type: 'cleave', range: 158, width: 75, angle: .93,
        damage: 106, knock: 130, stagger: .44, slam: true, aerial: true, color: '#ffc986' },
    },
    skill: Object.freeze({
      name: '横扫千军', description: '转身扫飞前排，余劲震退后排', type: 'commander_sweep',
      range: 218, width: 128, angle: 1.48, advance: 26, advanceStart: .56,
      damage: 210, knock: 720, stagger: .70, lift: 64, flight: .56, color: '#ffe4aa',
      windup: .59, recovery: .50, cooldown: 9.5, lockFacing: true, waveDelay: .16,
      wave: Object.freeze({
        type: 'commander_wave', range: 362, innerRange: 218, width: 178, angle: 1.48,
        damage: 82, knock: 285, stagger: .34, color: '#efc58a',
      }),
    }),
    attacks: [
      { windup: .16, recovery: .12, shape: { name: '踏步斜扫', type: 'cleave', range: 163, angle: .52, advance: 12, damage: 49, knock: 29, stagger: .43, color: '#b7eaf3' } },
      { windup: .17, recovery: .15, shape: { name: '贴地回枪', type: 'cleave', range: 201, angle: .73, width: 63, damage: 68, knock: 36, stagger: .64, color: '#b7eaf3' } },
      { windup: .36, recovery: .065, shape: { name: '回身旋扫', type: 'cleave', range: 178, angle: .94, width: 76, advance: 16, damage: 83, knock: 44, stagger: .65, color: '#a5e9fc' } },
      { windup: .39, recovery: .155, shape: { name: '腾空砸地', type: 'cleave', range: 148, angle: 1.03, width: 69, advance: 42, damage: 74, knock: 22, stagger: .75, slam: true, color: '#ffc986' } },
      { windup: .40, recovery: .36, shape: { name: '踏地横抡', type: 'cleave', range: 215, angle: 1.05, width: 98, damage: 186, knock: 360, stagger: .64, lift: 43, flight: .52, finisher: true, color: '#ffe0a6' } },
    ],
  };

  function makeUnit(index, profile, side, x, y) {
    const facing = side === 'ally' ? 1 : -1;
    return {
      index, profile, side, x, y, facing, dx: facing, dy: 0,
      hp: profile.hp, maxHp: profile.hp, moving: false, action: null,
      attackCooldown: 0, skillCooldown: 0, dashCooldown: 0, dash: 0, jump: null, guard: 0, stagger: 0, flash: 0,
      knockX: 0, knockY: 0, reaction: null, combo: null, flourish: null,
      aiPause: 0, circleSide: profile.weapon === 'spear' ? 1 : -1,
    };
  }

  function frontierSoldier(index, camp, slot, isPlayer = false, order, bow = FRONTIER_ARCHER_SLOTS.has(slot)) {
    const deploy = frontier.deployment(camp, slot, isPlayer, order);
    const { x, y, facing, squad, member, post, assault, formationSlot,
      targetNode, squadRole, squadTactic, squadId, rallyNode } = deploy;
    const weapon = order?.weapon;
    const profile = isPlayer ? commander
      : weapon === 'bow' || (!weapon && bow) ? frontierArcher
      : weapon === 'spear' ? frontierInfantry[0]
      : weapon === 'shield' ? frontierInfantry[1]
      : frontierInfantry[slot % 2];
    const unit = makeUnit(index, profile, camp.side, x, y);
    Object.assign(unit, { facing, dx: facing, squad, member, post, camp, attackingCamp: assault,
      targetNode, squadRole, squadTactic, squadId, rallyNode,
      marchToPass: assault || (profile.weapon === 'bow' && post === 0),
      skillCooldown: isPlayer ? 0 : 2.7 + formationSlot * .36 });
    unit.field = ARENAS.frontier.field;
    return unit;
  }

  function frontierRider(index, camp, { slot, wing, order, atGate }) {
    const unit = frontierSoldier(index, camp, slot, false, order);
    unit.profile = frontierCavalry;
    unit.hp = unit.maxHp = frontierCavalry.hp;
    unit.cavalryRun = frontierCavalryAI.rider(wing);
    if (atGate) {
      unit.x = camp.x + camp.facing * (160 + wing * 32);
      unit.y = camp.y + wing * 54;
    }
    return unit;
  }

  function musterFrontier(war, arena, spectator, cavalryTest) {
    const units = [];
    const riderSlots = cavalryTest ? CAVALRY_TEST_RIDER_SLOTS : FRONTIER_RIDER_SLOTS;
    for (const camp of arena.camps) {
      let lineSlot = 0;
      for (let slot = 0; slot < frontier.ARMY_SIZE; slot++) {
        const riderSlot = riderSlots.indexOf(slot);
        const order = cavalryTest ? frontier.cavalryOpeningOrders[slot] : undefined;
        const unit = riderSlot >= 0 ? frontierRider(units.length, camp, { slot, wing: CAVALRY_WINGS[riderSlot], order, atGate: !cavalryTest })
          : frontierSoldier(units.length, camp, slot, !spectator && camp.side === 'ally' && slot === 0, order);
        if (cavalryTest && (unit.attackingCamp || unit.post === 0)) {
          if (riderSlot >= 0) {
            unit.x = arena.field.x - camp.facing * (550 + riderSlot * 82);
            unit.y = arena.field.y + 245 + unit.cavalryRun.wing * 108;
          } else {
            unit.x = arena.field.x - camp.facing * (430 + (lineSlot % 4) * 62);
            unit.y = arena.field.y + 170 + Math.floor(lineSlot / 4) * 86 + (lineSlot % 2) * 24;
            lineSlot++;
          }
        }
        units.push(unit);
      }
      if (!spectator && camp.side === 'ally') units.push(frontierSoldier(units.length, camp, 0));
    }
    for (const camp of arena.camps) {
      const gate = makeUnit(units.length, { name: camp.post, hp: frontier.GATE_HP }, camp.side, camp.x, camp.y);
      gate.structure = true;
      if (camp.gate) gate.building = camp.gate;
      if (camp.headquarters) gate.headquarters = camp.headquarters;
      war.armies[camp.side].gate = gate.index;
      units.push(gate);
    }
    war.gates = arena.camps.map(({ side }) => units[war.armies[side].gate]);
    for (const unit of units) if (!unit.structure) unit.frontierGates = war.gates;
    return units;
  }

  function reinforce(state, side = 'ally', automatic = false) {
    if (!state.frontier || (state.spectator && !automatic)) return false;
    const amount = frontier.reserveRecruits(state, side, automatic);
    if (!amount) return false;
    const camp = state.arena.camps.find(army => army.side === side);
    const recruits = frontier.reinforcementPlan(state, camp, amount);
    const freeWings = CAVALRY_WINGS.filter(wing =>
      !state.units.some(unit => unit.side === side && unit.hp > 0 && unit.cavalryRun?.wing === wing));
    const riderSlots = state.cavalryTest ? CAVALRY_TEST_RIDER_SLOTS : FRONTIER_RIDER_SLOTS;
    for (const order of recruits) {
      let unit;
      if (freeWings.length && !order.homeRelief) {
        const wing = freeWings.shift();
        const slot = riderSlots[CAVALRY_WINGS.indexOf(wing)];
        const riderOrder = state.cavalryTest ? frontier.cavalryOpeningOrders[slot] : order;
        unit = frontierRider(state.units.length, camp, { slot, wing, order: riderOrder, atGate: !state.cavalryTest });
      } else {
        unit = frontierSoldier(state.units.length, camp, order.slot, false, order, order.weapon === 'bow');
      }
      if (!state.cavalryTest || !unit.cavalryRun) {
        unit.homeRelief = order.homeRelief;
        unit.rallyJoinedAt = unit.squadRole === 'RALLYING' ? state.time : null;
        unit.marchToPass = unit.marchToPass && !state.frontier.passBattleStarted && !order.homeRelief;
        if (order.rally && !unit.cavalryRun) {
          const station = frontier.reserveRallyStation(state, unit, order.rallyNode);
          if (station) Object.assign(unit, { x: station.x, y: station.y });
        }
      }
      unit.frontierGates = state.frontier.gates;
      state.units.push(unit);
    }
    if (state.frontier.passBattleStarted) {
      const alive = state.units.filter(u => u.hp > 0 && !u.structure);
      const army = state.frontier.armies[side];
      const rallyingCount = alive.filter(u => u.side === side && u.squadRole === 'RALLYING').length;
      const minSize = (state.time < frontier.DISPATCH_CONFIG.earlyPhaseDuration ||
        army.waves < frontier.DISPATCH_CONFIG.earlyPhaseWaves)
        ? frontier.DISPATCH_CONFIG.earlyRallyMinSize : frontier.DISPATCH_CONFIG.standardRallyMinSize;
      if (rallyingCount >= minSize || frontier.soldierCount(state, side) >= frontier.DISPATCH_CONFIG.popCapRelease) {
        frontier.onDecisionTick(state, camp, alive);
        army.decisionAt = state.time + frontier.DISPATCH_CONFIG.decisionInterval;
      }
    }
    return true;
  }

  function create(options = {}) {
    const mode = ['dummy', 'duel', 'commander', 'frontier', 'charge'].includes(options.mode) ? options.mode : 'battle';
    const cavalryTest = mode === 'frontier' && Boolean(options.cavalryTest);
    const arenas = mode === 'duel' ? DUEL_ARENAS : ARENAS;
    const drill = mode === 'charge' ? chargeDrill.create(options.formation) : null;
    const arena = drill ? DUEL_ARENAS.plain
      : cavalryTest ? frontier.cavalryArena : mode === 'frontier' ? ARENAS.frontier : arenas[options.arena === 'ford' ? 'ford' : 'plain'];
    const war = mode === 'frontier' ? frontier.create(options.random, options) : null;
    const spectator = Boolean(war && (options.spectator || cavalryTest));
    let units;
    if (drill) {
      const defender = drill.formation === 'shield' ? profiles[1] : profiles[0];
      units = drill.deployment.map(({ role, x, y }, index) => {
        const unit = makeUnit(index, role === 'rider' ? cavalry : role === 'infantry' ? profiles[0] : defender,
          role === 'defender' ? 'enemy' : 'ally', x, y);
        if (role === 'defender') {
          unit.hp = unit.maxHp = 250;
          if (drill.formation === 'shield') unit.guard = 1;
        }
        return unit;
      });
    } else if (mode === 'frontier') {
      units = musterFrontier(war, arena, spectator, cavalryTest);
      if (cavalryTest) {
        const activePosts = new Set([0, ...arena.camps.flatMap(camp => [camp.supplyPost, camp.forwardPost])]);
        for (const [index, point] of war.points.entries()) if (!activePosts.has(index)) point.inactive = true;
      }
    } else if (mode === 'battle') {
      const half = WIDTH / 2;
      const line = arena === ARENAS.ford
        ? [[438, 369], [334, 439], [1002, 381], [1106, 443]]
        : [[half - 334, 384], [half - 440, 490], [half + 334, 384], [half + 440, 490]];
      units = line.map(([x, y], index) => makeUnit(index, profiles[index % 2], index < 2 ? 'ally' : 'enemy', x, y));
    } else if (mode === 'commander') {
      units = [makeUnit(0, commander, 'ally', 610, 430)];
      for (const [i, [x, y]] of [[750, 398], [780, 461], [844, 354], [865, 500], [944, 414], [1000, 478]].entries()) {
        const profile = profiles[i % 2];
        const enemy = makeUnit(i + 1, { ...profile, hp: i % 2 ? 235 : 185 }, 'enemy', x, y);
        enemy.skillCooldown = 4 + i * .4;
        units.push(enemy);
      }
    } else {
      const duel = mode === 'duel';
      const playerProfile = duel
        ? (Object.hasOwn(duelProfiles, options.player) ? duelProfiles[options.player] : profiles[0])
        : options.player === 'commander' ? commander : options.player === 'shield' ? profiles[1] : profiles[0];
      const opponentProfile = !duel ? dummyProfile
        : Object.hasOwn(duelProfiles, options.opponent) ? duelProfiles[options.opponent] : profiles[1];
      const center = (arena.width ?? WIDTH) / 2;
      units = [
        makeUnit(0, playerProfile, 'ally', duel ? center - 330 : 590, duel ? 455 : 420),
        makeUnit(1, opponentProfile, 'enemy', duel ? center + 330 : 810, duel ? 455 : 420)
      ];
      if (mode === 'dummy') units[1].dummy = true;
    }
    if (war && !spectator) units[0].medicine = { carried: true, bandageLeft: 0, campTime: 0 };
    for (const unit of units) {
      unit.field = arena.field;
      Object.assign(unit, groundPoint(unit.field, unit.x, unit.y));
    }
    return { mode, arena, frontier: war, spectator, ...(cavalryTest ? { cavalryTest } : {}), ...(drill ? { drill } : {}),
      ...(mode === 'duel' || war ? { arrows: [] } : {}), ...(mode === 'duel' ? { aiDuel: false } : {}),
      phase: 'ready', winner: null, time: 0, selected: spectator ? null : 0, units, effects: [], cueId: 0, impactId: 0, buffered: null };
  }

  function begin(state, { aiDuel = false } = {}) {
    if (state.phase !== 'ready') return false;
    if (state.mode === 'duel') state.aiDuel = aiDuel;
    state.phase = 'fighting';
    return true;
  }

  function clearInput(state) {
    state.buffered = null;
    const unit = player(state);
    if (unit) unit.flourish = null;
  }

  function cancelTreatment(unit) {
    if (!unit?.medicine) return;
    unit.medicine.bandageLeft = 0;
    unit.medicine.campTime = 0;
  }

  function canBandage(state) {
    const unit = player(state);
    return state.phase === 'fighting' && unit?.medicine?.carried === true && unit.medicine.bandageLeft === 0 &&
      unit.hp > 0 && unit.hp < unit.maxHp && !isMounted(state, unit) && !unit.action && !unit.flourish &&
      unit.dash <= 0 && !unit.jump && unit.stagger <= 0;
  }

  function bandage(state) {
    if (!canBandage(state)) return false;
    const unit = player(state);
    state.buffered = null;
    unit.combo = null;
    unit.medicine.campTime = 0;
    unit.medicine.bandageLeft = BANDAGE_TIME;
    return true;
  }

  function stepMedicine(state, unit, dt, auto) {
    const medicine = unit?.medicine;
    if (!medicine) return;
    if (auto || isMounted(state, unit) || unit.jump || unit.hp <= 0) {
      cancelTreatment(unit);
      return;
    }

    if (medicine.bandageLeft > 0) {
      medicine.bandageLeft = Math.max(0, medicine.bandageLeft - dt);
      if (medicine.bandageLeft > 1e-8) return;
      medicine.bandageLeft = 0;
      medicine.carried = false;
      const amount = Math.min(unit.maxHp - unit.hp, Math.round(unit.maxHp * BANDAGE_HEAL_FRACTION));
      unit.hp += amount;
      state.effects.push({ type: 'number', x: unit.x, y: unit.y, amount, color: '#a7edbf', life: .9, duration: .9 });
    }

    if (!medicine.carried && unit.dash <= 0 && unit.stagger <= 0) {
      const supply = state.frontier.points.find(point =>
        frontier.medicineAvailable(state, point, unit.side) && frontier.inPost(point, unit));
      if (supply) {
        supply.medicineRestockAt = state.time + MEDICINE_RESTOCK_TIME;
        medicine.carried = true;
      }
    }

    const station = state.arena.aidStation;
    if (!station || distance(unit, station) > station.radius || unit.moving || unit.action || unit.flourish ||
        unit.dash > 0 || unit.stagger > 0 || unit.flash > 0 || (unit.hp === unit.maxHp && medicine.carried)) {
      medicine.campTime = 0;
      return;
    }
    const before = Math.max(0, medicine.campTime - CAMP_TREATMENT_DELAY);
    medicine.campTime += dt;
    if (medicine.campTime + 1e-8 < CAMP_TREATMENT_DELAY) return;
    medicine.carried = true;
    const rate = unit.maxHp * CAMP_HEAL_FRACTION_PER_SECOND;
    const after = Math.max(0, medicine.campTime - CAMP_TREATMENT_DELAY);
    const amount = Math.floor(after * rate + 1e-7) - Math.floor(before * rate + 1e-7);
    unit.hp = Math.min(unit.maxHp, unit.hp + amount);
  }

  function isMounted(state, unit = player(state)) {
    return Boolean(unit && (unit.profile.role === 'cavalry' || state.frontier?.horse.rider === unit.index));
  }

  function canMount(state) {
    const horse = state.frontier?.horse;
    const unit = player(state);
    if (!horse || horse.rider !== null || unit?.profile.role !== 'commander' || unit.hp <= 0 ||
        state.phase !== 'fighting' || unit.action || unit.dash > 0 || unit.jump || unit.stagger > 0 ||
        distance(unit, horse) > MOUNT_RANGE) return false;
    const point = frontier.travel(unit, horse.x, horse.y, false);
    return point.x === horse.x && point.y === horse.y;
  }

  function parkHorse(horse, unit) {
    Object.assign(horse, { x: unit.x, y: unit.y, facing: unit.facing, rider: null });
  }

  function toggleMount(state) {
    const horse = state.frontier?.horse;
    if (!horse) return false;
    const unit = player(state);
    if (isMounted(state)) {
      if (state.phase !== 'fighting' || unit.hp <= 0 || unit.action || unit.jump || unit.stagger > 0) return false;
      parkHorse(horse, unit);
      for (const [dx, dy] of [[0, 1], [0, -1], [-unit.facing, 0], [unit.facing, 0]]) {
        const x = horse.x + dx * DISMOUNT_STEP;
        const y = horse.y + dy * DISMOUNT_STEP;
        const point = frontier.travel(unit, x, y, false);
        if (point.x === x && point.y === y) {
          Object.assign(unit, point);
          break;
        }
      }
    } else {
      if (!canMount(state)) return false;
      Object.assign(unit, { x: horse.x, y: horse.y });
      face(unit, horse.facing, 0);
      horse.rider = unit.index;
    }
    clearInput(state);
    cancelTreatment(unit);
    unit.combo = null;
    unit.moving = false;
    return true;
  }

  function setFlourish(state, held) {
    const unit = player(state);
    if (!unit) return;
    if (!held) {
      unit.flourish = null;
      return;
    }
    if (state.phase !== 'fighting' || !unit.profile.flourish || unit.flourish || unit.hp <= 0 || isMounted(state, unit) ||
        unit.action || unit.dash > 0 || unit.jump || unit.stagger > 0) return;
    cancelTreatment(unit);
    state.buffered = null;
    unit.combo = null;
    unit.flourish = { phase: 0 };
  }

  function select(state, index) {
    const unit = state.units[index];
    if (state.drill || state.aiDuel || state.spectator || !unit || unit.side !== 'ally' || unit.structure || unit.cavalryRun || unit.hp <= 0 ||
        (state.phase !== 'ready' && state.phase !== 'fighting')) return false;
    if (index !== state.selected) {
      clearInput(state);
      cancelTreatment(player(state));
    }
    state.selected = index;
    return true;
  }

  function nearest(state, source, positions = state.units, candidates = state.units) {
    let target = null;
    let best = Infinity;
    let bestPriority = -1;
    const start = positions[source.index];
    const ranged = Boolean(state.frontier && source.profile.weapon === 'bow');
    const noticeRange = ranged ? Math.max(source.profile.reach, source.profile.skill.range * .84) : 240;
    const troopNoticeRange = frontierInfantry.includes(source.profile) ? FRONTIER_INFANTRY_NOTICE_RANGE : noticeRange;
    const siegeSide = state.frontier ? frontier.unitTargetCampSide(state, source) : null;
    const preferredGateSide = siegeSide;
    const diveBackline = Boolean(state.frontier && source.profile.weapon === 'spear' && source.squadTactic === 'DIVE_BACKLINE');
    const diveRange = source.skillCooldown <= 0 ? 290 : 190;
    for (const unit of candidates) {
      if (unit.side === source.side || unit.hp <= 0 || (ranged && unit.structure)) continue;
      const position = positions[unit.index];
      const range = distance(position, start);
      const rangeLimit = !unit.structure ? troopNoticeRange : siegeSide && unit.side !== siegeSide ? 105 : noticeRange;
      if (state.frontier && (range > rangeLimit || !frontier.canFight(start, position, source, unit))) continue;
      // Spear dive prioritizes reachable enemy archers when breaking entanglements or archer screens.
      const priority = diveBackline && !unit.structure && unit.profile.weapon === 'bow' && range <= diveRange ? 3
        : !unit.structure ? 2
        : unit.side === preferredGateSide ? 1 : 0;
      if (priority < bestPriority) continue;
      if (priority === bestPriority && range >= best) continue;
      target = unit;
      best = range;
      bestPriority = priority;
    }
    return target;
  }

  function face(unit, x, y) {
    const length = Math.hypot(x, y);
    if (length < .01) return;
    unit.dx = x / length;
    unit.dy = y / length;
    if (Math.abs(unit.dx) > .1) unit.facing = Math.sign(unit.dx);
    if (unit.profile === cavalry && unit.action?.kind === 'attack' && !unit.action.hit && !unit.action.fixedThrustDirection) {
      unit.action.dx = unit.dx;
      unit.action.dy = unit.dy;
    }
  }

  function turnAttack(unit, x) {
    const action = unit.action;
    if (!x || unit.flourish || unit.jump?.mounted || action?.mounted ||
        (action && !action.hit && (action.aerial || action.target !== undefined ||
          (action.kind === 'skill' && unit.profile.skill.lockFacing)))) return;
    const facing = Math.sign(x);
    if (unit.combo?.mounted && facing !== unit.facing) unit.combo = null;
    unit.facing = facing;
    if (action && !action.hit) action.dx = unit.facing;
  }

  function turn(state, x) {
    if (state.aiDuel || state.phase !== 'fighting' || !x) return;
    const unit = player(state);
    if (unit && unit.profile !== cavalry && unit.hp > 0 && unit.dash <= 0 && unit.stagger <= 0) turnAttack(unit, x);
  }

  function nextGroundPoint(unit, x, y, slide = true, from = unit) {
    return unit.field.frontier ? frontier.travel(from, x, y, slide, unit) : groundPoint(unit.field, x, y);
  }

  function move(unit, x, y) {
    if (unit.dummy) return;
    if (x || y) Object.assign(unit, nextGroundPoint(unit, unit.x + x, unit.y + y));
    const action = unit.action;
    if (action && !action.hit && !action.charge) {
      action.x = unit.x;
      action.y = unit.y;
    }
  }

  function moveAcross(unit, distance) {
    const span = fieldSpan(unit.field, unit.y);
    move(unit, clamp(unit.x + distance, span.left, span.right) - unit.x, 0);
  }

  function stepDuringAttack(unit, direction, dt) {
    const { field, x, y } = unit;
    const [top, bottom] = field.outline && !field.frontier ? outlineSpan(field.outline, 0, x) : [field.top, field.bottom];
    const depth = clamp(y + direction * unit.profile.speed * COMMANDER_ATTACK_STEP_SCALE * dt, top, bottom);
    face(unit, 0, direction);
    move(unit, 0, depth - y);
    unit.moving = unit.y !== y;
  }

  const attackList = (unit, mounted = unit.action?.mounted) =>
    mounted && unit.profile.role === 'commander' ? mountedCombo.attacks : unit.profile.attacks;
  const mountedActionAllowed = (unit, kind) => kind === 'jump' || kind === 'attack' ||
    (unit.profile === cavalry && kind === 'skill');

  function startAction(state, unit, kind, input) {
    if (state.phase !== 'fighting' || unit.dummy || unit.hp <= 0 || unit.action || unit.flourish ||
        unit.dash > 0 || unit.stagger > 0) return false;
    const mounted = isMounted(state, unit);
    if (unit.jump?.mounted || (mounted && !mountedActionAllowed(unit, kind))) return false;
    const profile = unit.profile;
    const aerial = kind === 'attack' && Boolean(unit.jump);
    if (unit.jump && !aerial) return false;
    if (kind === 'jump') {
      if (!mounted && !profile.airAttack) return false;
      cancelTreatment(unit);
      turnAttack(unit, input?.x);
      unit.combo = null;
      const duration = mounted ? MOUNT_JUMP_TIME : JUMP_TIME;
      if (profile === cavalry) face(unit, input?.x || 0, input?.y || 0);
      unit.jump = { left: duration, duration,
        moveX: profile === cavalry ? unit.dx : input?.x || 0, moveY: profile === cavalry ? unit.dy : input?.y || 0,
        ...(mounted ? { mounted: true } : {}) };
      return true;
    }
    const cooldown = `${kind}Cooldown`;
    if (unit[cooldown] > 0 && !aerial) return false;
    cancelTreatment(unit);
    if (profile === cavalry && kind === 'skill') {
      const { skill } = profile;
      face(unit, input?.x || 0, input?.y || 0);
      const { x, y, dx, dy } = unit;
      unit.skillCooldown = skill.cooldown;
      unit.action = { kind, mounted: true, charge: true, x, y, dx, dy, windup: skill.windup,
        left: skill.windup + skill.duration, rush: skill.duration, struck: false, sweep: null };
      state.effects.push({ type: 'cue', cue: 'windup', id: ++state.cueId, source: unit.index, kind,
        weapon: profile.weapon, shape: skill, x, y, dx, dy, life: .15, duration: .15 });
      return true;
    }
    if (mounted && profile.role !== 'cavalry') turnAttack(unit, input?.x);
    const attacks = attackList(unit, mounted);
    const attackStage = kind === 'attack' && !aerial ? unit.combo?.stage ?? 1 : 0;
    const chain = unit.combo && attackStage > 1 ? clamp(unit.combo.left / COMBO_WINDOW, 0, 1) : 0;
    unit.combo = null;
    if (kind === 'dash') {
      if (input?.x || input?.y) face(unit, input.x || 0, input.y || 0);
      unit.dashCooldown = DASH_COOLDOWN;
      unit.dash = DASH_TIME;
      state.effects.push({ type: 'cue', cue: 'dash', id: ++state.cueId, source: unit.index,
        kind, life: DASH_TIME, duration: DASH_TIME });
      return true;
    }
    if (!mounted) turnAttack(unit, unit.jump?.moveX || input?.x);
    const actionProfile = aerial ? profile.airAttack : attackStage ? attacks[attackStage - 1] : profile.skill;
    const jumpProgress = aerial ? 1 - unit.jump.left / unit.jump.duration : 0;
    const diveHeight = aerial ? jumpHeight(unit.jump) : 0;
    // An attack on the takeoff frame still needs a small lift before the chop.
    const diveRise = aerial && jumpProgress < .5 ? Math.max(0, EARLY_DIVE_HOP - diveHeight) : 0;
    const durationScale = mounted ? 1 : ACTION_DURATION_SCALE;
    const windup = aerial ? .115 + .105 * diveHeight / JUMP_HEIGHT : actionProfile.windup * durationScale;
    const recovery = actionProfile.recovery * durationScale;
    if (aerial) {
      const { moveX, moveY } = unit.jump;
      const speed = profile.speed * JUMP_MOVE_SCALE / Math.max(1, Math.hypot(moveX, moveY));
      unit.jump = { left: windup, duration: windup, diveHeight, diveRise, vx: moveX * speed, vy: moveY * speed };
    } else {
      unit[cooldown] = attackStage && attackStage < attacks.length ? 0
        : actionProfile.cooldown ?? (mounted && attackStage ? windup + recovery : profile.interval * ACTION_DURATION_SCALE);
    }
    if (actionProfile.guard) unit.guard = actionProfile.guard;
    const dx = profile.role === 'cavalry' ? unit.dx : unit.facing;
    const dy = profile.role === 'cavalry' ? unit.dy : 0;
    unit.action = { kind, attackStage, x: unit.x, y: unit.y, dx, dy,
      windup, left: windup, recovery, hit: false, chain,
      ...(mounted ? { mounted } : {}), ...(aerial ? { aerial, jumpProgress, diveHeight, diveRise } : {}) };
    if (actionProfile.shape?.autoAim) {
      const target = nearest(state, unit);
      if (target) {
        unit.action.target = target.index;
        aimArrow(unit, target);
      }
    }
    // Record the opening even if control changes hands before the attack finishes.
    unit.aiPause = profile.aiPause + (kind === 'skill' ? .22 : 0);
    unit.circleSide *= -1;
    if (!mounted || kind === 'skill') unit.moving = false;
    const duration = .15;
    state.effects.push({ type: 'cue', cue: 'windup', id: ++state.cueId, source: unit.index, kind, weapon: profile.weapon,
      shape: area(unit), x: unit.x, y: unit.y, dx, dy, life: duration, duration });
    return true;
  }

  function act(state, kind, input) {
    if (state.drill || state.aiDuel || !['attack', 'skill', 'dash', 'jump'].includes(kind)) return false;
    const unit = player(state);
    if (!unit) return false;
    const mounted = isMounted(state, unit);
    if (unit.jump?.mounted || (mounted && !mountedActionAllowed(unit, kind))) return false;
    if (kind === 'jump' && !mounted && !unit.profile.airAttack) return false;
    if (startAction(state, unit, kind, input)) {
      clearInput(state);
      return true;
    }
    const action = unit.action;
    if (state.phase !== 'fighting' || unit.hp <= 0 || unit.stagger > 0 || !action ||
        unit[`${kind}Cooldown`] > 0 || state.buffered) return false;
    const followUp = kind === 'attack' && action.attackStage > 0 && action.attackStage < attackList(unit).length;
    if (!followUp && (!action.hit || action.left > BUFFER_RECOVERY)) return false;
    if (kind !== 'dash') turnAttack(unit, input?.x);
    const remaining = action.left + (action.hit ? 0 : action.recovery);
    state.buffered = { index: unit.index, kind, x: input?.x || 0, y: input?.y || 0,
      until: state.time + (followUp ? remaining + BUFFER_LIFETIME : BUFFER_LIFETIME) };
    return true;
  }

  function actionShape(unit) {
    const { profile, action } = unit;
    if (action.aerial) return profile.airAttack.shape;
    return action.attackStage ? attackList(unit)[action.attackStage - 1].shape : profile.skill;
  }

  function area(unit) {
    const action = unit.action;
    const skill = actionShape(unit);
    if (skill.type === 'charge') {
      const distance = Math.max(0, action.left - action.rush) * unit.profile.speed * MOUNT_SPEED_SCALE +
        Math.min(action.rush, action.left) * skill.speed + CAVALRY_NOSE + skill.width;
      const end = nextGroundPoint(unit, unit.x + action.dx * distance, unit.y + action.dy * distance);
      return { ...skill, range: Math.max(0, (end.x - unit.x) * action.dx + (end.y - unit.y) * action.dy) };
    }
    if (skill.type === 'arrow') {
      return { ...skill, range: arrowRange(unit, action, skill.range) };
    }
    if (skill.type !== 'lunge') return skill;
    const span = fieldSpan(unit.field, action.y);
    const room = action.dx > 0 ? span.right - action.x : action.x - span.left;
    const stride = clamp(room, 0, skill.travel);
    const projected = action.x + action.dx * stride;
    const endX = unit.field.frontier ? frontier.travel(action, projected, action.y, false, unit).x : projected;
    const travel = Math.abs(endX - action.x);
    return { ...skill, range: travel + skill.range - skill.travel,
      endX, endY: action.y };
  }

  function contains(shape, direction, x, y) {
    const along = direction.dx * x + (shape.mountedThrust ? direction.dy * y : 0);
    const across = shape.mountedThrust ? direction.dx * y - direction.dy * x : y;
    if ((!shape.flank && along <= 0) || Math.abs(across) > (shape.width ?? SWEEP_WIDTH)) return false;
    if (shape.type === 'pierce' || shape.type === 'lunge' || shape.type === 'arrow') {
      return along <= shape.range;
    }
    const length = Math.hypot(x, y);
    return length > (shape.innerRange ?? 0) && length <= shape.range && along >= length * Math.cos(shape.angle);
  }

  function hit(state, target, { x, y, dx, dy, damage, knock, stagger, guarded, reaction, unbalance }) {
    const damageAfterGuard = Math.round(guarded ? damage * .5 : damage);
    const applied = target.dummy ? damageAfterGuard : Math.min(damageAfterGuard, target.hp);
    if (applied === 0) return 0;
    target.hp -= applied;
    cancelTreatment(target);
    if (target.structure) {
      target.flash = .2;
      target.shake = { time: state.time, dx, dy };
      state.effects.push({ type: 'number', x, y, amount: -applied, color: '#ffe3a7', life: .72, duration: .72 });
      return applied;
    }
    if (target.dummy && target.hp <= 0) target.hp = target.maxHp;
    target.flash = .14;
    if (!target.dummy && knock !== undefined) {
      target.knockX = dx * knock * (guarded ? .4 : 1);
      target.knockY = dy * knock * (guarded ? .4 : 1);
    }
    if ((!guarded || unbalance) && stagger > 0) target.stagger = Math.max(target.stagger, stagger);
    if (reaction && (target.reaction?.kind !== 'stagger' || reaction === 'stagger')) {
      const duration = reaction === 'stagger' ? target.stagger : REACTION_DURATION[reaction];
      target.reaction = { kind: reaction, dx, dy, left: duration, duration };
    }
    if (target.hp === 0 || target.stagger > 0) {
      target.action = null;
      target.combo = null;
      target.flourish = null;
      target.dash = 0;
      target.jump = null;
      target.moving = false;
    }
    state.effects.push({ type: 'number', x: target.x, y: target.y, amount: -applied, color: guarded ? '#a7e6df' : '#ffe3a7', life: .72, duration: .72 });
    return applied;
  }

  function impactTargets(state, unit, action, shape, excluded) {
    if (shape.mountedThrust && action.dx * unit.dx + action.dy * unit.dy <= 0) return [];
    const targets = [];
    const light = action.kind === 'attack' && !shape.heavy && !shape.slam && !shape.finisher;
    const within = point => contains(shape, action, point.x - action.x, point.y - action.y);
    for (const target of state.units) {
      if (target.side === unit.side || target.hp <= 0 || excluded?.has(target.index)) continue;
      const fortification = state.frontier && target.structure;
      const point = fortification
        ? frontier.fortificationContact(action, unit, target, Math.hypot(shape.range, shape.width ?? SWEEP_WIDTH), within)
        : target;
      if (!point || (!fortification && (!within(point) || (state.frontier && !frontier.canFight(action, target, unit))))) continue;
      const x = point.x - action.x;
      const y = point.y - action.y;
      const length = Math.hypot(x, y);
      const flourishBlock = Boolean(target.flourish) && light &&
        contains(target.profile.flourish, { dx: target.facing }, -x, -y);
      targets.push({ target, x: point.x, y: point.y, guarded: target.guard > 0,
        flourishBlock, flourishBreak: Boolean(target.flourish && !light && action.kind !== 'flourish'),
        dx: length > 0 ? x / length : action.dx, dy: length > 0 ? y / length : action.dy });
    }
    return targets;
  }

  function airHeight(reaction, elapsed) {
    if (reaction?.lift) {
      const age = elapsed ?? reaction.duration - reaction.left;
      const progress = clamp(age / (reaction.flight ?? reaction.duration), 0, 1);
      return progress < 1 ? reaction.lift * Math.sin(Math.PI * progress) : 0;
    }
    if (!reaction?.drop) return 0;
    const fall = clamp((elapsed ?? reaction.duration - reaction.left) / .13, 0, 1);
    return reaction.drop * (1 - fall * fall);
  }

  function jumpHeight(jump) {
    if (!jump) return 0;
    const t = clamp(1 - jump.left / jump.duration, 0, 1);
    if (jump.mounted) {
      // The horse gathers its legs before takeoff and absorbs the landing before the jump ends.
      const flight = clamp((t - .10) / (MOUNT_LANDING_PHASE - .10), 0, 1);
      const height = jump.moveX || jump.moveY ? MOUNT_JUMP_HEIGHT : MOUNT_JUMP_HEIGHT * .88;
      return height * 4 * flight * (1 - flight);
    }
    if (jump.diveHeight !== undefined) return jump.diveHeight * (1 - t * t) + 4 * (jump.diveRise ?? 0) * t * (1 - t);
    return JUMP_HEIGHT * 4 * t * (1 - t);
  }

  function aimArrow(unit, target) {
    const x = target.x - unit.x;
    const y = target.y - unit.y;
    const length = Math.hypot(x, y);
    if (!length) return;
    unit.facing = Math.sign(x) || unit.facing;
    Object.assign(unit.action, { dx: x / length, dy: y / length, facing: unit.facing });
  }

  function arrowRange(unit, direction, range) {
    const { dx, dy } = direction;
    const { field, x, y } = unit;
    if (field.frontier) return frontier.projectileRange(unit, direction, range);
    if (!field.outline) {
      const edgeX = dx > 0 ? field.right : field.left;
      const edgeY = dy > 0 ? field.bottom : field.top;
      return Math.min(range, dx ? (edgeX - x) / dx : Infinity, dy ? (edgeY - y) / dy : Infinity);
    }
    // The ford outline winds around the dry bank. Only count edges the arrow crosses outward.
    const epsilon = 1e-7;
    for (let i = 0; i < field.outline.length; i++) {
      const [ax, ay] = field.outline[i];
      const [bx, by] = field.outline[(i + 1) % field.outline.length];
      const ex = bx - ax;
      const ey = by - ay;
      const cross = dx * ey - dy * ex;
      if (cross <= epsilon) continue;
      const t = ((ax - x) * ey - (ay - y) * ex) / cross;
      const edge = ((ax - x) * dy - (ay - y) * dx) / cross;
      if (t >= -epsilon && edge >= -epsilon && edge <= 1 + epsilon) range = Math.min(range, Math.max(0, t));
    }
    return range;
  }

  function looseArrow(state, unit, action, shape) {
    const { x, y } = unit;
    const { dx, dy } = action;
    const target = state.units[action.target];
    const origin = target?.hp > 0 ? Math.min(ARROW_ORIGIN, distance(unit, target) * .9) : ARROW_ORIGIN;
    if (shape.range > origin) {
      state.arrows.push({ source: unit.index, kind: action.kind, attackStage: action.attackStage, shape,
        x: x + dx * origin, y: y + dy * origin, dx, dy, remaining: shape.range - origin });
    }
    state.effects.push({ type: 'cue', cue: 'arrow', id: ++state.cueId, source: unit.index,
      kind: action.kind, x, y, life: .15, duration: .15 });
  }

  function advanceArrows(state, dt, releases) {
    state.arrows = state.arrows.filter(arrow => {
      const { source, shape, x, y, dx, dy } = arrow;
      const unit = state.units[source];
      const travel = Math.min(arrow.remaining, shape.speed * dt);
      const flight = travel / (shape.speed * dt);
      let first = null;
      let firstFraction = Infinity;
      for (const target of state.units) {
        if (target.hp <= 0 || target.side === unit.side || target.structure) continue;
        const previous = state.arrowPositions[target.index] ?? target;
        const rx = previous.x - x;
        const ry = previous.y - y;
        const mx = (target.x - previous.x) * flight;
        const my = (target.y - previous.y) * flight;
        const gap = rx * dx + ry * dy;
        const closing = travel - (mx * dx + my * dy);
        if (gap < 0 || gap > closing) continue;
        // Check the target at the moment it crosses the arrow, rather than at either frame endpoint.
        const fraction = closing > 0 ? gap / closing : 0;
        const cross = (ry + my * fraction) * dx - (rx + mx * fraction) * dy;
        if (fraction >= firstFraction || Math.abs(cross) > shape.width) continue;
        if (state.frontier && !frontier.canFight({ x: x + dx * travel * fraction, y: y + dy * travel * fraction },
          { x: previous.x + mx * fraction, y: previous.y + my * fraction }, unit)) continue;
        first = target;
        firstFraction = fraction;
      }
      if (first) {
        releases.push({ unit, action: { ...arrow, x: first.x, y: first.y }, shape,
          targets: [{ target: first, x: first.x, y: first.y, dx, dy, guarded: first.guard > 0 }] });
        return false;
      }
      arrow.x += travel * dx;
      arrow.y += travel * dy;
      arrow.remaining -= travel;
      return arrow.remaining > 0;
    });
  }

  function chargeContacts(state, unit, action, positions) {
    const { dx, dy, sweep } = action;
    const { width } = unit.profile.skill;
    const contacts = [];
    if (!sweep || action.struck) return contacts;
    for (const target of state.units) {
      if (target.side === unit.side || target.hp <= 0 || jumpHeight(target.jump) > 23 || airHeight(target.reaction) > 23) continue;
      const before = positions[target.index];
      const x = before.x - sweep.x - dx * CAVALRY_NOSE;
      const y = before.y - sweep.y - dy * CAVALRY_NOSE;
      const stepX = target.x - before.x - (unit.x - sweep.x);
      const stepY = target.y - before.y - (unit.y - sweep.y);
      // Check the closest point between the moving horse's chest and the moving target.
      const t = clamp(-(x * stepX + y * stepY) / (stepX * stepX + stepY * stepY || 1), 0, 1);
      if (Math.hypot(x + stepX * t, y + stepY * t) <= width) {
        contacts.push({ target, x: target.x, y: target.y, dx, dy, guarded: target.guard > 0 });
      }
    }
    return contacts;
  }

  function resolveReadyActions(state, dt, riderPositions) {
    // Take all contacts before moving or damaging anyone so mirrored attacks can trade on the same frame.
    const releases = [];
    if (state.arrows?.length) advanceArrows(state, dt, releases);
    for (const effect of state.effects) {
      if (effect.type !== 'impact' || !effect.shape.wave || effect.waveReleased ||
          effect.duration - effect.life < effect.shape.waveDelay) continue;
      const unit = state.units[effect.source];
      const shape = effect.shape.wave;
      const excluded = new Set(effect.contacts.map(contact => contact.target));
      releases.push({ unit, action: effect, shape, targets: impactTargets(state, unit, effect, shape, excluded) });
      effect.waveReleased = true;
    }
    for (const unit of state.units) {
      if (unit.flourish) {
        const shape = unit.profile.flourish;
        const previousBeat = Math.floor(unit.flourish.phase);
        unit.flourish.phase += dt / shape.period;
        if (Math.floor(unit.flourish.phase) > previousBeat) {
          const action = { kind: 'flourish', x: unit.x, y: unit.y, dx: unit.facing, dy: 0 };
          const targets = impactTargets(state, unit, action, shape);
          if (targets.length) releases.push({ unit, action, shape, targets });
        }
      }
      const action = unit.action;
      if (unit.hp <= 0 || !action || action.hit) continue;
      if (action.charge) {
        const targets = chargeContacts(state, unit, action, riderPositions);
        if (targets.length) {
          action.struck = true;
          releases.push({ unit, action: { ...action, x: unit.x, y: unit.y }, shape: unit.profile.skill, targets });
        }
        if (action.left <= 0) unit.action = null;
        continue;
      }
      if (action.target !== undefined) {
        const locked = state.units[action.target];
        const target = locked.hp > 0 ? locked : nearest(state, unit);
        if (target) {
          action.target = target.index;
          aimArrow(unit, target);
        }
      }
      if (action.left > 0) continue;
      const shape = area(unit);
      if (shape.type === 'arrow') {
        looseArrow(state, unit, action, shape);
        action.hit = true;
        action.left += action.recovery;
        continue;
      }
      const targets = impactTargets(state, unit, action, shape);
      releases.push({ unit, action, shape, targets });
      action.hit = true;
      const whiff = action.kind === 'skill' && !shape.wave && targets.length === 0;
      action.left += action.recovery + (whiff ? .18 : 0);
      if (action.attackStage > 0 && action.attackStage < attackList(unit).length) {
        unit.combo = { stage: action.attackStage + 1, left: action.left + COMBO_WINDOW,
          ...(action.mounted ? { mounted: true } : {}) };
      }
    }
    if (state.arrows?.length) state.arrowPositions = state.units.map(({ x, y }) => ({ x, y }));
    for (const { unit, shape } of releases) {
      if (shape.type === 'lunge') move(unit, shape.endX - unit.x, shape.endY - unit.y);
    }
    for (const { unit, action, shape, targets } of releases) {
      const contacts = [];
      const damage = shape.damage ?? unit.profile.damage;
      const flourishing = action.kind === 'flourish';
      const knock = flourishing ? undefined : shape.knock ?? 115;
      for (const contact of targets) {
        const { target, x, y, dx, dy, guarded, flourishBlock, flourishBreak } = contact;
        if (flourishBlock) {
          contacts.push({ target: target.index, x, y, dx, dy, amount: 0, guarded: true, flourishBlock });
          continue;
        }
        const braced = target.profile.role === 'commander' && action.kind === 'attack' &&
          (target.action?.attackStage || target.action?.aerial || target.action?.kind === 'skill');
        const unbalance = guarded && shape.type === 'commander_sweep';
        const stagger = flourishBreak ? Math.max(.34, shape.stagger ?? 0) : braced ? 0 : unbalance ? .47 : shape.stagger ?? 0;
        const reaction = flourishing ? null : guarded && !unbalance ? 'guard' : stagger > 0 ? 'stagger' : 'recoil';
        const drop = shape.slam && !guarded ? airHeight(target.reaction) : 0;
        const arrowScale = shape.type === 'arrow' ? target.profile.arrowDamageScale ?? 1 : 1;
        const amount = hit(state, target, { x, y, dx, dy, damage: damage * arrowScale,
          knock: braced ? 0 : knock, stagger, guarded, reaction, unbalance });
        if (amount <= 0) continue;
        if (shape.lift && (!guarded || unbalance) && !target.dummy && target.reaction) {
          target.reaction.lift = shape.lift * (unbalance ? .55 : 1);
          target.reaction.flight = unbalance ? .43 : shape.flight;
          if (shape.wave || shape.type === 'charge') target.reaction.tumble = true;
        }
        if (drop > 0) target.reaction.drop = drop;
        contacts.push({ target: target.index, x, y, dx, dy, amount, guarded, reaction });
      }
      const duration = shape.type === 'charge' ? shape.flight : shape.wave ? .57
        : action.kind === 'skill' ? .46 : action.attackStage >= 3 || action.aerial ? .30 : .24;
      state.effects.push({ type: 'impact', id: ++state.impactId, source: unit.index, kind: action.kind,
        weapon: unit.profile.weapon, attackStage: action.attackStage,
        hits: contacts.length, contacts,
        shape, x: action.x, y: action.y, dx: action.dx, dy: action.dy, life: duration, duration });
    }
  }

  function tick(unit, dt, depthInput) {
    if (!unit.action) unit.aiPause = decay(unit.aiPause, dt);
    for (const timer of ['attackCooldown', 'skillCooldown', 'dashCooldown', 'guard', 'stagger', 'flash']) {
      unit[timer] = decay(unit[timer], dt);
    }
    if (unit.reaction) {
      unit.reaction.left -= dt;
      if (unit.reaction.left <= 0) unit.reaction = null;
    }
    if (unit.combo) {
      unit.combo.left -= dt;
      if (unit.combo.left <= 0) unit.combo = null;
    }
    if (unit.jump) {
      const jump = unit.jump;
      if (jump.mounted) {
        walk(unit, jump.moveX, jump.moveY, unit.profile.speed * MOUNT_SPEED_SCALE, Math.min(dt, jump.left));
      } else if (jump.diveHeight !== undefined && (jump.vx || jump.vy)) {
        const start = 1 - jump.left / jump.duration;
        const end = Math.min(1, start + dt / jump.duration);
        // Integrate the carried velocity as it eases to zero on contact.
        const travel = jump.duration * (end - start - (end ** 4 - start ** 4) / 4);
        move(unit, jump.vx * travel, jump.vy * travel);
      }
      jump.left -= dt;
      if (jump.left <= 0) unit.jump = null;
    }
    move(unit, unit.knockX * dt, unit.knockY * dt);
    unit.knockX *= Math.exp(-dt * 10);
    unit.knockY *= Math.exp(-dt * 10);
    const action = unit.action;
    if (!action || action.charge) return;
    // When recovery ends this frame, normal movement will run in decide.
    if (depthInput && action.attackStage && !action.mounted && unit.stagger <= 0 && (!action.hit || action.left > dt)) {
      stepDuringAttack(unit, depthInput, dt);
    }
    if (!action.hit) {
      const shape = actionShape(unit);
      const advance = shape.advance;
      if (advance) {
        // Transfer weight during the swing instead of teleporting on contact.
        const stride = t => {
          const start = shape.advanceStart ?? .20;
          const p = clamp((1 - t / action.windup - start) / (1 - start), 0, 1);
          return p * p * (3 - 2 * p);
        };
        const distance = advance * (stride(action.left - dt) - stride(action.left));
        moveAcross(unit, action.dx * distance);
      }
    }
    action.left -= dt;
    if (action.hit && action.left <= 0) unit.action = null;
  }

  function walk(unit, dx, dy, speed, dt, pass = unit.allyPass) {
    const length = Math.hypot(dx, dy);
    if (!length) return;
    if (!unit.flourish) face(unit, dx, dy);
    const step = speed * dt / Math.max(1, length);
    if (pass && dx * pass.dx + dy * pass.dy > length * .25) {
      const stride = length * step;
      const lane = unit.y * pass.dx - unit.x * pass.dy;
      const sideways = clamp(pass.lane - lane, -stride * .85, stride * .85);
      const forward = Math.sqrt(stride ** 2 - sideways ** 2);
      move(unit, pass.dx * forward - pass.dy * sideways, pass.dy * forward + pass.dx * sideways);
    } else {
      move(unit, dx * step, dy * step);
    }
    unit.moving = true;
  }

  function mountedHorizontalInput(unit, x) {
    if (!x || Math.sign(x) === unit.facing) return x;
    if (unit.action?.mounted) return 0;
    if (unit.combo?.mounted) unit.combo = null;
    return x;
  }

  function ride(unit, input, dt) {
    if (unit.hp <= 0 || unit.stagger > 0) return;
    walk(unit, mountedHorizontalInput(unit, input.x || 0), input.y || 0, unit.profile.speed * MOUNT_SPEED_SCALE, dt, null);
  }

  function gallop(unit, speed, dt) {
    const { x, y, dx, dy } = unit;
    const distance = speed * dt;
    move(unit, dx * distance, dy * distance);
    unit.moving = Math.hypot(unit.x - x, unit.y - y) > .001;
    return (unit.x - x) * dx + (unit.y - y) * dy >= distance * .65;
  }

  function ridingRoom(unit, dx, dy, distance) {
    const next = nextGroundPoint(unit, unit.x + dx * distance, unit.y + dy * distance);
    return (next.x - unit.x) * dx + (next.y - unit.y) * dy;
  }

  function faceAiCavalry(state, unit, x, y, forced = false) {
    const length = Math.hypot(x, y);
    const reversing = Math.abs(x) > length * .1 && Math.sign(x) !== unit.facing;
    if (reversing && !forced && state.time < (unit.cavalryTurnUntil ?? 0)) return false;
    face(unit, x, y);
    if (reversing) unit.cavalryTurnUntil = state.time + CAVALRY_AI_REVERSE_DELAY;
    return true;
  }

  function turnAtBoundary(state, unit, lookahead) {
    if (ridingRoom(unit, unit.dx, unit.dy, lookahead) >= lookahead * .9) return false;
    const { left, right } = fieldSpan(unit.field, unit.y);
    const x = (left + right) / 2 - unit.x;
    const y = (unit.field.top + unit.field.bottom) / 2 - unit.y;
    faceAiCavalry(state, unit, x, y, true);
    unit.chargeTargetPosition = null;
    return true;
  }

  function cavalryRetreatPoint(unit, target) {
    const away = Math.atan2(unit.y - target.y, unit.x - target.x);
    let best = null;
    let bestScore = -Infinity;
    // Use the length of the field when the direct way out ends at a bank.
    for (const turn of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const dx = Math.cos(away + turn);
      const dy = Math.sin(away + turn);
      const travel = Math.max(0, ridingRoom(unit, dx, dy, 232) - 36);
      const edge = nextGroundPoint(unit, unit.x + dx * travel, unit.y + dy * travel);
      const y = clamp(edge.y, unit.field.top + 34, unit.field.bottom - 34);
      const { left, right } = fieldSpan(unit.field, y);
      const inset = Math.min(34, (right - left) / 2);
      const point = { x: clamp(edge.x, left + inset, right - inset), y };
      const gap = distance(point, target);
      const score = Math.min(gap, CAVALRY_RETREAT_RANGE + 30) + travel * .25 +
        (unit.dx * dx + unit.dy * dy) * 24;
      if (score > bestScore) {
        best = point;
        bestScore = score;
      }
    }
    return best;
  }

  function steerAiCavalry(state, unit, target, positions, dt) {
    if (turnAtBoundary(state, unit, 34)) return;
    if (!target) return;
    const point = positions[target.index];
    const previous = unit.chargeTargetPosition ?? point;
    unit.chargeTargetPosition = point;
    const x = point.x - unit.x;
    const y = point.y - unit.y;
    const range = Math.hypot(x, y);
    const ready = unit.skillCooldown === 0;
    if (range >= CAVALRY_RETREAT_RANGE) unit.cavalryRetreat = null;
    else if (unit.cavalryRetreat || range < 84 ||
        unit.skillCooldown >= unit.profile.skill.cooldown - .8) {
      if (!unit.cavalryRetreat || distance(unit, unit.cavalryRetreat) < 45) {
        unit.cavalryRetreat = cavalryRetreatPoint(unit, point);
      }
      faceAiCavalry(state, unit, unit.cavalryRetreat.x - unit.x, unit.cavalryRetreat.y - unit.y);
      return;
    }
    if (ready && range >= 121 && range <= 230 && target.guard < .365) {
      const lead = .19 / dt;
      const aim = nextGroundPoint(target, point.x + (point.x - previous.x) * lead, point.y + (point.y - previous.y) * lead);
      const heading = { x: aim.x - unit.x, y: aim.y - unit.y };
      const reversing = unit.dx * heading.x + unit.dy * heading.y < -.04 * Math.hypot(heading.x, heading.y);
      if (faceAiCavalry(state, unit, heading.x, heading.y) && !reversing) {
        startAction(state, unit, 'skill');
      }
    } else if (ready && range > 230) {
      faceAiCavalry(state, unit, x, y);
    } else {
      const turn = unit.side === 'ally' ? 1 : -1;
      const inward = ready ? -1.45 : 1;
      const offset = ready ? 1 : .13;
      faceAiCavalry(state, unit, x * inward - y * turn * offset, y * inward + x * turn * offset);
    }
  }

  function passOpponent(state, unit, point, distance) {
    const x = point.x - unit.x;
    const y = point.y - unit.y;
    const ahead = x * unit.dx + y * unit.dy;
    if (ahead <= 0 || Math.hypot(x - unit.dx * distance, y - unit.dy * distance) >= BODY_GAP) {
      unit.passingSide = 0;
      return false;
    }
    const across = y * unit.dx - x * unit.dy;
    if (!unit.passingSide && Math.abs(across) > BODY_GAP / 2) return false;
    const advance = clamp(ahead - Math.sqrt(Math.max(0, BODY_GAP ** 2 - across ** 2)), 0, distance);
    const rx = unit.dx * advance - x;
    const ry = unit.dy * advance - y;
    const radius = Math.hypot(rx, ry);
    if (radius < .001) return false;
    const nx = rx / radius;
    const ny = ry / radius;
    let side = unit.passingSide || Math.sign(across) || (unit.side === 'ally' ? -1 : 1);
    const room = ridingRoom(unit, -ny * side, nx * side, 25);
    if (room < 12 && ridingRoom(unit, ny * side, -nx * side, 25) > room) side *= -1;
    unit.passingSide = side;
    // Spend the remaining stride along the edge of the opponent's collision circle.
    const angle = side * (distance - advance) * .86 / BODY_GAP;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const tx = point.x + BODY_GAP * (nx * cos - ny * sin);
    const ty = point.y + BODY_GAP * (ny * cos + nx * sin);
    const oldX = unit.x;
    const oldY = unit.y;
    move(unit, tx - oldX, ty - oldY);
    unit.moving = Math.hypot(unit.x - oldX, unit.y - oldY) > .001;
    if (unit.moving && !unit.action?.mounted) faceAiCavalry(state, unit, unit.x - oldX, unit.y - oldY);
    return unit.moving;
  }

  function rideCavalry(state, unit, input, dt, positions) {
    if (unit.hp <= 0 || unit.stagger > 0 || unit.jump || dt <= 0) return;
    const speed = unit.profile.speed * MOUNT_SPEED_SCALE * (input ? 1 : .86);
    if (!unit.action?.charge) {
      if (input) {
        const x = mountedHorizontalInput(unit, input.x || 0);
        const y = input.y || 0;
        const length = Math.hypot(x, y);
        if (length) {
          const distance = speed * dt / length;
          const next = nextGroundPoint(unit, unit.x + x * distance, unit.y + y * distance);
          if (Math.hypot(next.x - unit.x, next.y - unit.y) > distance * length * .65) face(unit, x, y);
        }
        if (input.attack && !unit.action) startAction(state, unit, 'attack');
      } else {
        const target = nearest(state, unit, positions);
        if (target && target.guard <= 0 && passOpponent(state, unit, positions[target.index], speed * dt)) return;
        if (!unit.action) steerAiCavalry(state, unit, target, positions, dt);
        if (target && !unit.action && unit.attackCooldown === 0 &&
            unit.skillCooldown > 1.9 && unit.skillCooldown <= 2.6) {
          const { windup, shape } = unit.profile.attacks[0];
          const point = positions[target.index];
          const x = point.x - unit.x;
          const y = point.y - unit.y;
          const travel = speed * windup;
          // Look for one opening on the passing run, between the retreat and the next charge.
          if (Math.hypot(x, y) <= shape.range &&
              contains(shape, unit, x - unit.dx * travel, y - unit.dy * travel)) {
            if (startAction(state, unit, 'attack')) unit.action.fixedThrustDirection = true;
          }
        }
      }
    }
    const action = unit.action;
    if (action?.charge) {
      const warmup = Math.min(dt, Math.max(0, action.left - action.rush));
      const rush = Math.min(dt - warmup, Math.min(action.rush, action.left));
      action.sweep = null;
      action.left -= dt;
      if (warmup && !gallop(unit, speed, warmup)) {
        action.left = 0;
        if (input) face(unit, -unit.dx, -unit.dy);
        return;
      }
      if (rush > 0) {
        const from = { x: unit.x, y: unit.y };
        if (!gallop(unit, unit.profile.skill.speed, rush)) {
          action.left = 0;
          if (input) face(unit, -unit.dx, -unit.dy);
        }
        if (unit.moving) action.sweep = from;
      }
      return;
    }
    if (!gallop(unit, speed, dt) && input && !action?.mounted) {
      face(unit, -unit.dx, -unit.dy);
      if (!unit.moving) gallop(unit, speed, dt);
    }
  }

  function circleTarget(unit, direction, range, dt) {
    // Mirror the lateral path with the formation, even when a fighter circles past its target.
    const mirror = unit.side === 'ally' ? 1 : -1;
    const tangentX = -direction.y * mirror;
    const tangentY = direction.x * mirror;
    const room = side => {
      const { x, y } = nextGroundPoint(unit, unit.x + tangentX * side * 18, unit.y + tangentY * side * 18);
      return Math.hypot(x - unit.x, y - unit.y);
    };
    const forwardRoom = room(unit.circleSide);
    if (forwardRoom < 11 && room(-unit.circleSide) > forwardRoom + 2) unit.circleSide *= -1;

    const retreat = range < unit.profile.reach * .80 ? .55 : .08;
    const speed = unit.profile.speed * .46;
    const dx = tangentX * unit.circleSide - retreat * direction.x;
    const dy = tangentY * unit.circleSide - retreat * direction.y;
    const stride = speed * dt / Math.max(1, Math.hypot(dx, dy));
    const { x, y } = unit;
    move(unit, dx * stride, dy * stride);
    unit.moving = unit.x !== x || unit.y !== y;
    face(unit, direction.x, direction.y);
  }

  function decide(state, unit, input, dt, positions, activeUnits, chargingRiders) {
    if (unit.captureSalute && (unit.action || unit.reaction || unit.stagger > 0 || unit.guard > 0 || unit.dash > 0 ||
        state.time >= unit.captureSalute.until || unit === player(state))) unit.captureSalute = null;
    if (unit.profile.role === 'cavalry' || unit.dummy || unit.structure || unit.hp <= 0) return;
    if (chargingRiders && (input.auto || unit !== player(state)) && frontierCavalryAI.brace(state, unit, dt, chargingRiders)) return;
    if (unit.action || unit.stagger > 0) return;
    if (unit.dash > 0) {
      const duration = Math.min(dt, unit.dash);
      move(unit, unit.dx * DASH_SPEED * duration, unit.dy * DASH_SPEED * duration);
      unit.dash -= duration;
      unit.moving = true;
      return;
    }
    if (unit === player(state) && !input.auto) {
      if (state.frontier) unit.guardPost = null;
      const x = input.x || 0;
      const y = input.y || 0;
      if (isMounted(state, unit)) {
        if (input.attack) startAction(state, unit, 'attack', input);
        return;
      }
      if (unit.flourish) {
        walk(unit, x, y, unit.profile.speed * unit.profile.flourish.moveScale, dt);
        return;
      }
      if (unit.jump) {
        unit.jump.moveX = x;
        unit.jump.moveY = y;
      }
      const moveScale = unit.jump ? JUMP_MOVE_SCALE : unit.medicine?.bandageLeft > 0 ? BANDAGE_MOVE_SCALE : 1;
      walk(unit, x, y, unit.profile.speed * moveScale, dt);
      if (input.attack && !unit.jump) startAction(state, unit, 'attack', input);
      return;
    }
    if (unit.jump) return;
    const target = nearest(state, unit, positions, activeUnits);
    if (unit.combo && (unit.profile.role === 'warrior' || unit.profile.role === 'tank')) {
      const x = target ? positions[target.index].x - unit.x : 0;
      if (startAction(state, unit, 'attack', { x })) return;
    }
    if (unit.captureSalute) {
      if (!target) {
        if (unit.captureSalute.until - state.time <= .16) face(unit, unit.captureSalute.facing, 0);
        return;
      }
      unit.captureSalute = null;
    }
    if (!target) {
      if (state.frontier) {
        const pass = unit.allyPass;
        if (pass) {
          walk(unit, pass.dx, pass.dy, unit.profile.speed * .73, dt);
          return;
        }
        const goal = frontier.objective(state, unit);
        const x = goal.x - unit.x;
        const y = goal.y - unit.y;
        if (Math.hypot(x, y) > 7) walk(unit, x, y, unit.profile.speed * .73, dt);
      }
      return;
    }
    const x = positions[target.index].x - unit.x;
    const y = positions[target.index].y - unit.y;
    const range = Math.hypot(x, y);
    const direction = { x: x / (range || 1), y: y / (range || 1) };
    if (unit.aiPause > 0) {
      if (state.frontier && unit.profile.weapon === 'bow' && !target.structure && target.profile.weapon !== 'bow' && range < 165) {
        // Keep frontier archers screened behind nearby shields when melee enemies close in.
        let bestShield = null;
        let bestD2 = 340 ** 2;
        for (const ally of activeUnits) {
          if (ally.side !== unit.side || ally.structure || ally.profile.weapon !== 'shield') continue;
          const d2 = (ally.x - unit.x) ** 2 + (ally.y - unit.y) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestShield = ally;
          }
        }
        if (bestShield) {
          const sx = bestShield.x - direction.x * 78 - unit.x;
          const sy = bestShield.y - direction.y * 52 - unit.y;
          if (Math.hypot(sx, sy) > 10) {
            walk(unit, sx, sy, unit.profile.speed * .65, dt);
            face(unit, direction.x, direction.y);
            return;
          }
        }
      }
      circleTarget(unit, direction, range, dt);
      return;
    }
    const aim = { dx: Math.sign(x) || unit.facing };
    const attack = unit.profile.attacks[(unit.combo?.stage ?? 1) - 1].shape;
    const skill = unit.profile.skill;
    if (range <= skill.range * .84 && contains(skill, aim, x, y) &&
        startAction(state, unit, 'skill', { x: aim.dx })) return;
    if (state.aiDuel && unit.profile.role === 'tank' && target.profile === cavalry &&
        !target.action?.charge && range < 145 && x * target.dx + y * target.dy < -35) {
      // Begin the shield strike while the rider is about to enter its short reach.
      const advance = target.profile.speed * MOUNT_SPEED_SCALE * .86 * .24;
      if (contains(attack, aim, x + target.dx * advance, y + target.dy * advance) &&
          startAction(state, unit, 'attack', { x: aim.dx })) return;
    }
    if (range <= attack.range * .89 && (attack.autoAim || contains(attack, aim, x, y))) {
      startAction(state, unit, 'attack', { x: aim.dx });
      return;
    }
    // If a target is directly to the side, make room on the horizontal axis while lining up.
    const horizontalGap = Math.abs(x);
    let alignX = x;
    if (horizontalGap < BODY_GAP) {
      const gap = BODY_GAP + 4;
      let room;
      if (state.frontier) {
        const sideStep = frontier.travel(unit, unit.x - aim.dx * (gap + 1), unit.y, false);
        room = Math.abs(sideStep.x - unit.x);
      } else {
        const span = fieldSpan(unit.field, unit.y);
        room = aim.dx > 0 ? unit.x - span.left : span.right - unit.x;
      }
      alignX = (room >= gap ? -aim.dx : aim.dx) * (gap - horizontalGap);
    }
    walk(unit, alignX, y, unit.profile.speed * .73, dt);
  }

  function startAllyPass(a, b, dx, dy, side, time) {
    if (a.allyPass || b.allyPass) return;
    const laneA = a.y * dx - a.x * dy;
    const laneB = b.y * dx - b.x * dy;
    const clearance = BODY_GAP + 4;
    for (const direction of [side, -side]) {
      const needed = clearance - (laneA - laneB) * direction;
      const nx = -dy * direction;
      const ny = dx * direction;
      const toA = nextGroundPoint(a, a.x + nx * needed, a.y + ny * needed, false);
      const toB = nextGroundPoint(b, b.x - nx * needed, b.y - ny * needed, false);
      const roomA = (toA.x - a.x) * nx + (toA.y - a.y) * ny;
      const roomB = (b.x - toB.x) * nx + (b.y - toB.y) * ny;
      if (roomA + roomB < needed - .001) continue;
      // If a bank takes one lane away, the fighter on the open side makes up the room.
      const minA = Math.max(0, needed - roomB);
      const maxA = Math.min(needed, roomA);
      const laneOpen = (unit, offset, heading) => {
        const from = { x: unit.x + nx * offset, y: unit.y + ny * offset };
        const end = { x: from.x + dx * heading * BODY_GAP * 1.5, y: from.y + dy * heading * BODY_GAP * 1.5 };
        return distance(nextGroundPoint(unit, end.x, end.y, false, from), end) < .001;
      };
      for (const offsetA of [clamp(needed / 2, minA, maxA), maxA, minA]) {
        const offsetB = needed - offsetA;
        if (!laneOpen(a, offsetA, 1) || !laneOpen(b, -offsetB, -1)) continue;
        a.allyPass = { partner: b.index, dx, dy, lane: laneA + offsetA * direction, until: time + ALLY_PASS_TIME };
        b.allyPass = { partner: a.index, dx: -dx, dy: -dy, lane: -laneB + offsetB * direction, until: time + ALLY_PASS_TIME };
        return;
      }
    }
  }

  function finishAllyPass(state, unit, positions, onFoot) {
    const pass = unit.allyPass;
    if (!pass) return;
    const partner = state.units[pass.partner];
    const from = positions[unit.index];
    const to = positions[pass.partner];
    if (!onFoot || state.time >= pass.until || partner.hp <= 0 || partner.allyPass?.partner !== unit.index ||
        (to.x - from.x) * pass.dx + (to.y - from.y) * pass.dy <= -BODY_GAP) {
      unit.allyPass = null;
      if (partner.allyPass?.partner === unit.index) partner.allyPass = null;
    }
  }

  function yieldToAlly(a, b, positions, strides, time) {
    if (a.allyPass?.partner === b.index) return;
    const aStride = strides[a.index];
    const bStride = strides[b.index];
    if (!aStride && !bStride) return;

    const relativeX = (aStride?.x ?? 0) - (bStride?.x ?? 0);
    const relativeY = (aStride?.y ?? 0) - (bStride?.y ?? 0);
    const stride = Math.hypot(relativeX, relativeY);
    if (stride < .001) return;

    const fromA = positions[a.index];
    const fromB = positions[b.index];
    const gapX = fromB.x - fromA.x;
    const gapY = fromB.y - fromA.y;
    const gap = Math.hypot(gapX, gapY);
    const coincident = gap < .001;
    const closing = coincident ? stride : (relativeX * gapX + relativeY * gapY) / gap;
    if (closing < .001) return;

    const aApproaches = aStride && (coincident || aStride.x * gapX + aStride.y * gapY > 0);
    const bApproaches = bStride && (coincident || bStride.x * gapX + bStride.y * gapY < 0);
    const share = aApproaches && bApproaches ? .5 : aApproaches ? .8 : .2;
    const sideX = -relativeY / stride;
    const sideY = relativeX / stride;
    const walker = aApproaches && bApproaches ? null : aApproaches ? a : b;
    // Widen the lane already between them. A head-on pair yields to its own right.
    const lane = (a.x - b.x) * sideX + (a.y - b.y) * sideY;
    let side = lane < -.001 ? -1 : 1;
    if (aApproaches && bApproaches && aStride.x * bStride.x + aStride.y * bStride.y <
        -.5 * Math.hypot(aStride.x, aStride.y) * Math.hypot(bStride.x, bStride.y)) {
      startAllyPass(a, b, relativeX / stride, relativeY / stride, side, time);
    }
    // Keep going around the same side when the next neighbor is part of the same crowd.
    if (walker?.allyYield?.until > time) side = walker.allyYield.side;
    const width = Math.min(closing * ALLY_YIELD_SCALE, BODY_GAP / 3);
    const available = direction => {
      const dx = sideX * direction;
      const dy = sideY * direction;
      const toA = nextGroundPoint(a, a.x + dx * width * share, a.y + dy * width * share, false);
      const toB = nextGroundPoint(b, b.x - dx * width * (1 - share), b.y - dy * width * (1 - share), false);
      const room = (toA.x - a.x + b.x - toB.x) * dx + (toA.y - a.y + b.y - toB.y) * dy;
      return { toA, toB, room };
    };
    let sidestep = available(side);
    if (sidestep.room < width - .001) {
      const other = available(-side);
      if (other.room > sidestep.room + .001) {
        sidestep = other;
        side = -side;
      }
    }
    if (sidestep.room <= .001) return;
    move(a, sidestep.toA.x - a.x, sidestep.toA.y - a.y);
    move(b, sidestep.toB.x - b.x, sidestep.toB.y - b.y);
    if (walker) walker.allyYield = { side, until: time + ALLY_YIELD_MEMORY };
    return true;
  }

  function cavalryStarts(units) {
    return units.filter(unit => unit.hp > 0 && unit.profile.role === 'cavalry')
      .map(unit => ({ unit, x: unit.x, y: unit.y }));
  }

  function cavalryPaths(starts) {
    const paths = new Map();
    for (const { unit, x, y } of starts) {
      const dx = unit.x - x;
      const dy = unit.y - y;
      const travel = Math.hypot(dx, dy);
      if (travel > .001 && jumpHeight(unit.jump) <= 23 && airHeight(unit.reaction) <= 23) {
        paths.set(unit, { x, y, dx: dx / travel, dy: dy / travel, reach: travel + CAVALRY_NOSE });
      }
    }
    return paths;
  }

  function clearCavalryPaths(paths, units) {
    for (const [rider, { x, y, dx, dy, reach }] of paths) {
      if (rider.hp <= 0) continue;
      const nx = -dy;
      const ny = dx;
      for (const ally of units) {
        if (ally.side !== rider.side || ally.hp <= 0 || ally.structure || ally.dummy || paths.has(ally)) continue;
        const along = (ally.x - x) * dx + (ally.y - y) * dy;
        if (along < 0 || along > reach + BODY_GAP) continue;
        const across = (ally.x - x) * nx + (ally.y - y) * ny;
        const closest = Math.min(along, reach);
        if (Math.hypot(along - closest, across) >= BODY_GAP ||
            jumpHeight(ally.jump) > 23 || airHeight(ally.reaction) > 23) continue;
        const onPath = { x: x + dx * closest, y: y + dy * closest };
        if (rider.field.frontier && !frontier.canFight(onPath, ally, rider)) continue;

        const side = Math.abs(across) < .001 ? 1 : Math.sign(across);
        const clearance = BODY_GAP + 1;
        const space = point => {
          let room = clearance;
          for (const [other, path] of paths) {
            if (other.side !== rider.side || other.hp <= 0) continue;
            const px = point.x - path.x;
            const py = point.y - path.y;
            const closest = clamp(px * path.dx + py * path.dy, 0, path.reach);
            room = Math.min(room, Math.hypot(px - path.dx * closest, py - path.dy * closest));
          }
          return room;
        };
        const sidestep = direction => {
          const offset = clearance * direction - across;
          return nextGroundPoint(ally, ally.x + nx * offset, ally.y + ny * offset, false);
        };
        let point = sidestep(side);
        const room = space(point);
        if (room < clearance - .001) {
          const other = sidestep(-side);
          if (space(other) > room) point = other;
        }
        move(ally, point.x - ally.x, point.y - ally.y);
      }
    }
  }

  function separate(units, positions, strides, time, riderPaths) {
    for (let first = 0; first < units.length - 1; first++) {
      const a = units[first];
      if (a.hp <= 0 || a.structure) continue;
      for (let second = first + 1; second < units.length; second++) {
        const b = units[second];
        if (b.hp <= 0 || b.structure || a.cavalryRun?.stage === 'charge' || b.cavalryRun?.stage === 'charge') continue;
        let x = b.x - a.x;
        if (x >= BODY_GAP || x <= -BODY_GAP) continue;
        let y = b.y - a.y;
        if (y >= BODY_GAP || y <= -BODY_GAP) continue;
        let range = Math.hypot(x, y);
        if (range >= BODY_GAP) continue;
        if (a.side === b.side && (riderPaths?.has(a) || riderPaths?.has(b))) continue;
        if (a.side === b.side && !a.dummy && !b.dummy && yieldToAlly(a, b, positions, strides, time)) {
          x = b.x - a.x;
          y = b.y - a.y;
          range = Math.hypot(x, y);
          if (range >= BODY_GAP) continue;
        }
        const push = (BODY_GAP - range) * (a.dummy || b.dummy ? 1 : .5);
        const dx = range > .001 ? x / range * push : push;
        const dy = range > .001 ? y / range * push : 0;
        move(a, -dx, -dy);
        move(b, dx, dy);
      }
    }
  }

  function step(state, dt, input = {}) {
    if (state.phase !== 'fighting') return;
    dt = clamp(dt, 0, .05);
    if (!dt) return;
    if (state.drill) {
      stepChargeDrill(state, dt, input);
      return;
    }
    const controlled = player(state);
    if (state.aiDuel || !controlled) input = { auto: true };
    state.time += dt;
    const flourishHeld = !input.auto && input.flourish;
    if (!flourishHeld) setFlourish(state, false);
    if (!input.auto) turn(state, input.x);
    for (const effect of state.effects) effect.life -= dt;
    state.effects = state.effects.filter(effect => effect.life > 0);
    const rideTime = controlled?.jump?.mounted ? Math.max(0, dt - controlled.jump.left) : dt;
    const riders = state.mode === 'duel' ? state.units.filter(unit => unit.profile === cavalry)
      .map(unit => ({ unit, time: Math.max(0, dt - (unit.jump?.left ?? 0)) })) : [];
    const depthInput = !input.auto && controlled.profile.role === 'commander' ? Math.sign(input.y || 0) : 0;
    for (const unit of state.units) {
      unit.moving = false;
      if (unit.hp > 0) tick(unit, dt, unit === controlled ? depthInput : 0);
    }
    if (rideTime > 0 && !input.auto && controlled.profile !== cavalry && isMounted(state, controlled)) ride(controlled, input, rideTime);
    const riderPositions = riders.length ? state.units.map(({ x, y }) => ({ x, y })) : null;
    const riderStarts = state.frontier ? cavalryStarts(state.units) : null;
    for (const { unit, time } of riders) {
      rideCavalry(state, unit, unit === controlled && !input.auto ? input : null, time, riderPositions);
    }
    if (riderStarts?.length) stepFrontierCavalry(state, riderStarts, dt);
    const riderPaths = riderStarts ? cavalryPaths(riderStarts) : null;
    const chargingRiders = riderStarts?.flatMap(({ unit }) => unit.cavalryRun.stage === 'charge' ? [unit] : []);
    if (flourishHeld) setFlourish(state, true);
    resolveReadyActions(state, dt, riderPositions);
    const allies = count(state, 'ally');
    const enemies = count(state, 'enemy');
    if (state.frontier) {
      const winner = frontier.tick(state, dt);
      const horse = state.frontier.horse;
      const rider = state.units[horse.rider];
      if (rider?.hp === 0) parkHorse(horse, rider);
      if (winner !== undefined) {
        state.winner = winner;
        state.phase = !state.winner ? 'draw' : state.winner === 'ally' ? 'victory' : 'defeat';
      }
    } else if (enemies === 0) state.phase = allies === 0 ? 'draw' : 'victory';
    else if (allies === 0) state.phase = 'defeat';
    if (state.phase !== 'fighting') {
      clearInput(state);
      if (state.arrows) state.arrows.length = 0;
      cancelTreatment(player(state));
      return;
    }
    if (state.frontier) for (const { side } of state.arena.camps) reinforce(state, side, true);
    if (controlled?.hp === 0 && (allies > 0 || state.frontier)) {
      select(state, state.units.findIndex(unit => unit.side === 'ally' && unit.hp > 0 && !unit.structure && !unit.cavalryRun));
    }
    const buffered = state.buffered;
    if (buffered) {
      const unit = player(state);
      if (input.auto || buffered.until < state.time || buffered.index !== unit.index || unit.stagger > 0) {
        clearInput(state);
      } else if (!unit.action && !unit.dash) {
        clearInput(state);
        startAction(state, unit, buffered.kind, buffered.kind === 'dash' ? buffered : input);
      }
    }
    const positions = state.units.map(({ x, y }) => ({ x, y }));
    const activeUnits = state.units.filter(unit => unit.hp > 0);
    const activeActors = activeUnits.filter(unit => !unit.structure);
    const strides = [];
    for (const unit of activeActors) {
      const onFoot = !unit.dash && !unit.jump && !isMounted(state, unit);
      finishAllyPass(state, unit, positions, onFoot);
      decide(state, unit, input, dt, positions, activeUnits, chargingRiders);
      if (onFoot && unit.moving) {
        const { x, y } = positions[unit.index];
        if (x !== unit.x || y !== unit.y) strides[unit.index] = { x: unit.x - x, y: unit.y - y };
      }
    }
    separate(activeActors, positions, strides, state.time, riderPaths);
    if (riderPaths?.size) clearCavalryPaths(riderPaths, activeActors);
    if (state.frontier) stepMedicine(state, player(state), dt, input.auto);
  }

  function stepFrontierCavalry(state, riders, dt) {
    const ops = {
      move, face, objective: frontier.objective,
      clear(rider, from, to) {
        return distance(frontier.travel(from, to.x, to.y, false, rider), to) < 1e-6;
      },
      thrust(rider, foes) {
        if (rider.action || rider.attackCooldown > 0) return;
        const shape = rider.profile.attacks[0].shape;
        const enemy = foes.find(target => contains(shape, rider, target.x - rider.x, target.y - rider.y) &&
          frontier.canFight(rider, target));
        if (enemy && startAction(state, rider, 'attack')) rider.action.fixedThrustDirection = true;
      },
      siege(rider) {
        const side = frontier.unitTargetCampSide(state, rider);
        const gate = state.units[state.frontier.armies[side]?.gate];
        if (!gate || gate.hp <= 0 || distance(rider, gate) > 460) return false;
        const shape = rider.profile.attacks[0].shape;
        const point = frontier.fortificationContact(rider, rider, gate, shape.range * .9, () => true);
        if (!point) return false;
        face(rider, point.x - rider.x, point.y - rider.y);
        rider.cavalryRun.heading = Math.atan2(rider.dy, rider.dx);
        rider.cavalryRun.speed = 0;
        startAction(state, rider, 'attack');
        return true;
      },
      impact(rider, defender, outcome, dx, dy) {
        const side = Math.sign((defender.x - rider.x) * -dy + (defender.y - rider.y) * dx) || rider.cavalryRun.wing;
        cavalryImpact(state, rider, defender, outcome, dx, dy, { x: -dy * side, y: dx * side });
      },
    };
    for (const { unit } of riders) frontierCavalryAI.step(state, unit, dt, ops);
  }

  function stepChargeDrill(state, dt, input) {
    state.time += dt;
    for (const effect of state.effects) effect.life -= dt;
    state.effects = state.effects.filter(effect => effect.life > 0);
    for (const unit of state.units) {
      unit.moving = false;
      if (unit.hp > 0) tick(unit, dt, 0);
    }
    const riderStarts = cavalryStarts(state.units);
    chargeDrill.step(state, dt, input, {
      move, face,
      impact(rider, defender, outcome, { dx, dy }) {
        const side = Math.sign(defender.y - chargeDrill.CENTER_Y) || 1;
        cavalryImpact(state, rider, defender, outcome, dx, dy, { x: 0, y: side });
      },
    });
    clearCavalryPaths(cavalryPaths(riderStarts), state.units);
  }

  function cavalryImpact(state, rider, defender, outcome, dx, dy, away) {
    const stopped = outcome === 'braced';
    const launched = outcome === 'broken';
    const guarded = outcome === 'shielded';
    const source = stopped ? defender : rider;
    const target = stopped ? rider : defender;
    const drill = Boolean(state.drill);
    if (launched) {
      if (drill) target.drillDisplaced = true;
      target.brace = target.guard = 0;
    }
    const contactX = stopped ? -dx : launched ? dx * .74 + away.x * .9 : dx;
    const contactY = stopped ? -dy : launched ? dy * (drill ? .4 : .74) + away.y * .9 : dy;
    const damage = stopped ? (drill ? Math.min(92, target.hp - 1) : 86)
      : launched ? (drill ? 128 : 95) : guarded ? 56 : 26;
    const amount = hit(state, target, { x: target.x, y: target.y, dx: contactX, dy: contactY,
      damage, knock: stopped ? 510 : launched ? 680 : guarded ? 0 : 135, guarded,
      stagger: launched ? .63 : stopped ? .47 : 0,
      reaction: guarded ? 'guard' : launched || stopped ? 'stagger' : 'recoil' });
    const lift = launched ? 57 : 0;
    if (launched && target.reaction) Object.assign(target.reaction, { lift, flight: .54, tumble: true });
    const duration = .68;
    state.effects.push({ type: 'impact', id: ++state.impactId, source: source.index,
      kind: 'skill', weapon: source.profile.weapon, shape: { type: 'charge', lift },
      x: target.x, y: target.y, dx: contactX, dy: contactY, life: duration, duration, hits: amount > 0 ? 1 : 0,
      ...(drill ? { drillOutcome: outcome } : { cavalryOutcome: outcome }),
      contacts: [{ target: target.index, x: target.x, y: target.y, amount, guarded, dx: contactX, dy: contactY }] });
  }

  const api = { WIDTH, HEIGHT, FIELD, DASH_COOLDOWN, create, begin, select, player, count, area, airHeight, jumpHeight,
    BANDAGE_TIME, CAMP_TREATMENT_DELAY, canBandage, bandage, act, turn, setFlourish, clearInput,
    reinforce, isMounted, canMount, toggleMount, drillOrder: chargeDrill.order, step };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.CommanderSkirmish = api;
})();
