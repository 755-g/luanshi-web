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
  const traffic = typeof module !== 'undefined' && module.exports
    ? require('./skirmish-traffic.js') : globalThis.SkirmishTraffic;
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
  const BODY_GAP = traffic.GAP;
  const BODY_HEIGHT_CLEARANCE = 23;
  const walkingRequests = new WeakMap();
  const meleeStations = new WeakMap();
  const DASH_COOLDOWN = 2.7;
  const DASH_TIME = .18;
  const DASH_SPEED = 670;
  const ROLL_TIME = .24;
  const AIR_ARROW_DAMAGE_SCALE = 1.15;
  const AIR_ARROW_KNOCK_SCALE = 1.25;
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
  const HOLD_THRESHOLD = .22;
  const CROSSBOW_EXIT_TIME = .16;
  const TACTICIAN_CLOSE_RANGE = 155;
  const AI_RETREAT_HP = .32;
  const AI_RETURN_HP = .55;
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
  const practiceProfiles = { spear: profiles[0], shield: profiles[1], bow: archer };
  const duelProfiles = { ...practiceProfiles, cavalry };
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
  const hasBannerBuff = (state, unit) => (unit?.bannerBuff?.until ?? 0) > state.time;
  const moveBonus = unit => unit.bannerBuff ? tacticianCommander.banner.moveBonus : 1;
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
    ...profiles[0], name: '白袍小将', role: 'commander', commanderKey: 'vanguard', hp: 1800, speed: 315, interval: .68,
    spearCounter: Object.freeze({
      guardAngle: 1.02, windup: .18, recovery: .29, deflectStagger: .40,
      shape: Object.freeze({ name: '拨枪反刺', type: 'sector', range: 190, angle: 1.02,
        advance: 18, advanceStart: .42, damage: 75, knock: 95, stagger: .36, color: '#e5f8ff' }),
    }),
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
      { windup: .16, recovery: .12, shape: { name: '踏步斜扫', type: 'sector', range: 163, angle: .52, advance: 12, damage: 49, knock: 29, stagger: .43, color: '#b7eaf3' } },
      { windup: .17, recovery: .15, shape: { name: '贴地回枪', type: 'sector', range: 201, angle: .73, damage: 68, knock: 36, stagger: .64, color: '#b7eaf3' } },
      { windup: .41, recovery: .065, shape: { name: '回身旋扫', type: 'sector', range: 178, angle: .94, advance: 16, damage: 83, knock: 44, stagger: .65, color: '#a5e9fc' } },
      { windup: .39, recovery: .155, shape: { name: '腾空砸地', type: 'sector', range: 148, angle: 1.03, advance: 42, damage: 186, knock: 22, stagger: .75, slam: true, color: '#ffc986' } },
      { windup: .40, recovery: .36, shape: { name: '踏地横抡', type: 'sector', range: 215, angle: 1.05, damage: 74, knock: 360, stagger: .64, lift: 43, flight: .52, finisher: true, color: '#ffe0a6' } },
    ],
  };

  const swordWave = {
    name: '青鸿小剑气', type: 'sword_wave', range: 360, width: 44, speed: 860,
    damage: 52, knock: 110, stagger: .24, structureScale: .55, stopOnGuard: true, color: '#a8f2d8',
  };
  const tacticianCommander = {
    name: '青衫剑帅', role: 'commander', commanderKey: 'tactician', weapon: 'sword',
    hp: 1500, speed: 300, interval: .65, aiPause: .72, arrowDamageScale: 1, reach: 132,
    attacks: [
      { windup: .14, recovery: .11,
        shape: { name: '截风削', type: 'cleave', range: 132, angle: .68, width: 56,
          advance: 10, damage: 42, knock: 28, stagger: .36, color: '#a8f2d8' } },
      { windup: .16, recovery: .13,
        shape: { name: '回掠刺', type: 'cleave', range: 148, angle: .56, width: 52,
          advance: 14, damage: 54, knock: 38, stagger: .42, color: '#a8f2d8' } },
      { windup: .28, recovery: .24,
        shape: { name: '惊鸿剑气', type: 'cleave', range: 145, angle: .78, width: 64,
          advance: 8, damage: 62, knock: 90, stagger: .45, color: '#c6ffed', wave: swordWave } },
    ],
    skill: {
      name: '破阵长虹', description: '后撤振退近敌，随后发出贯穿盾阵的剑气', type: 'cleave',
      range: 148, angle: 2, width: 148, flank: true, damage: 78, knock: 310, stagger: .48, color: '#c6ffed',
      cooldown: 8.5, windup: .36, recovery: .34, lockFacing: true, advance: -36, waveDelay: .08,
      wave: { name: '贯阵长虹', type: 'sword_wave', range: 460, width: 72, speed: 980,
        damage: 140, knock: 210, stagger: .42, unbalance: true, structureScale: .50, color: '#c6ffed' },
    },
    banner: {
      name: '扬旗督战', type: 'banner', cooldown: 9, windup: .14, recovery: .14, moveScale: .60,
      radius: 400, duration: 5, moveBonus: 1.15, damageBonus: 1.15, damageTaken: .88, rallyBoost: 4,
    },
    crossbow: {
      name: '手弩连射', type: 'arrow', autoAim: true, range: 430, width: 18, speed: 1180,
      damage: 46, knock: 26, stagger: .14, color: '#a8f2d8', warmup: .24, interval: .52, moveScale: .64,
    },
    airAttack: {
      windup: .12, recovery: .14, retreatDuration: .38, retreatSpeed: 380, depthSpeed: 120,
      sweep: { name: '落燕振退', type: 'cleave', range: 105, width: 105, angle: 1.5,
        damage: 34, knock: 220, stagger: .36, unitOnly: true, color: '#a8f2d8' },
      shape: { ...swordWave, name: '落燕返射', range: 265, width: 52, damage: 82, knock: 155, stagger: .42, aerial: true },
    },
    mountedCombo: mountedCombo.tactician,
  };
  const BOW_COMMANDER_DAMAGE = 52;
  const commanderQuickShot = { ...quickShot, range: 490, width: 21, speed: 1120, knock: 54 };
  const bowCommander = {
    name: '游射弓将', role: 'commander', commanderKey: 'bowmaster', weapon: 'bow',
    hp: 1450, speed: 305, reach: 490, damage: BOW_COMMANDER_DAMAGE, interval: .60, aiPause: .28,
    roll: { duration: ROLL_TIME, cooldown: DASH_COOLDOWN * .75 },
    attacks: [
      { windup: .18, recovery: .33, shots: 2, interval: .50, moveScale: .58,
        shape: { ...commanderQuickShot, name: '稳射' } },
      { windup: .28, recovery: .44, moveScale: .58,
        shape: { ...commanderQuickShot, name: '三箭齐发', spread: 8 * Math.PI / 180, repeatScale: .50 } },
      { windup: .16, recovery: .24, shots: 2, interval: .25, moveScale: .58,
        shape: { ...commanderQuickShot, name: '快射', damage: BOW_COMMANDER_DAMAGE * .65 } },
      { windup: .46, recovery: .46, cooldown: 1.04, moveScale: .58,
        shape: { ...commanderQuickShot, name: '重箭', range: 650, width: 25, speed: 1370, knock: 145,
          damage: BOW_COMMANDER_DAMAGE * 1.90, heavy: true, pierceScale: .65, shieldScale: .30, color: '#ffda99' } },
    ],
    skill: {
      name: '贯阵箭', description: '无视格挡和减伤，全额贯穿', type: 'arrow', lockFacing: true,
      range: 2400, width: 50, speed: 1620, damage: 280, knock: 210, stagger: .34, heavy: true,
      pierceScale: 1, ignoreDefense: true, windup: .46, recovery: .32, moveScale: .36, cooldown: 20, color: '#ffd185',
    },
    volley: {
      name: '连珠散射', description: '三轮扇射，每轮五箭', type: 'arrow',
      range: 510, width: 21, speed: 1180, damage: 36, knock: 28, repeatScale: .50,
      spreads: [.10, .17, .24], windup: .19, interval: .145, recovery: .25, cooldown: 6.2, color: '#ffe3a6',
    },
  };

  // Unlike a shield stance this does not change facing, movement, attack or guard state.
  const ironGeneral = {
    name: '铁山', role: 'commander', commanderKey: 'iron', weapon: 'fist', hp: 2550, speed: 193,
    interval: .93, aiPause: .64, reach: 76, footOnly: true, dashSpeed: 275, dashDelay: 4,
    attacks: [
      { windup: .19, recovery: .16, shape: { name: '沉肩靠', type: 'cleave', range: 76, width: 31,
        angle: .66, damage: 102, knock: 16, stagger: .32, color: '#dfb376' } },
      { windup: .26, recovery: .38, shape: { name: '崩山拳', type: 'cleave', range: 80, width: 33,
        angle: .62, damage: 162, knock: 185, stagger: .42, heavy: true, color: '#ecc48a' } },
    ],
    skill: { name: '撼地摔', description: '正面贴身抓摔一人；落空不追身', type: 'grapple', unitOnly: true,
      range: 78, width: 32, angle: .66, damage: 295, knock: 80, stagger: .65, heavy: true,
      grabAt: .24, windup: .59, recovery: .38, cooldown: 8, lockFacing: true, color: '#e9bd82' },
    ironCoat: { name: '铁衣', duration: 2.5, cooldown: 15, damageTaken: .35 },
  };
  const commanders = Object.freeze({ vanguard: commander, tactician: tacticianCommander, bowmaster: bowCommander, iron: ironGeneral });
  const commanderKeys = Object.keys(commanders);
  const commanderProfile = key => key === 'commander' ? commander : Object.hasOwn(commanders, key) ? commanders[key] : null;

  function makeUnit(index, profile, side, x, y) {
    const facing = side === 'ally' ? 1 : -1;
    return {
      index, profile, side, x, y, facing, dx: facing, dy: 0,
      hp: profile.hp, maxHp: profile.hp, moving: false, action: null,
      attackCooldown: 0, skillCooldown: 0, dashCooldown: 0, dash: 0, jump: null, guard: 0, stagger: 0, flash: 0,
      knockX: 0, knockY: 0, reaction: null, combo: null, flourish: null, spearGuard: false,
      aiPause: 0, circleSide: profile.weapon === 'spear' ? 1 : -1,
      ...(profile.volley ? { volleyCooldown: 0 } : {}),
      ...(profile.ironCoat ? { ironUntil: 0, ironReadyAt: 0 } : {}),
      ...(profile.crossbow ? { tacticianHold: 0, tacticianLatched: false, crossbow: null, crossbowExit: null,
        bannerCooldown: 0, bannerBuff: null } : {}),
    };
  }

  function frontierSoldier(index, camp, slot, { leader, order, bow = FRONTIER_ARCHER_SLOTS.has(slot) } = {}) {
    const deploy = frontier.deployment(camp, slot, Boolean(leader), order);
    const { x, y, facing, squad, member, post, assault, formationSlot,
      targetNode, squadRole, squadTactic, squadId, rallyNode } = deploy;
    const weapon = order?.weapon;
    const profile = leader ?? (
      weapon === 'bow' || (!weapon && bow) ? frontierArcher
      : weapon === 'spear' ? frontierInfantry[0]
      : weapon === 'shield' ? frontierInfantry[1]
      : frontierInfantry[slot % 2]);
    const unit = makeUnit(index, profile, camp.side, x, y);
    Object.assign(unit, { facing, dx: facing, squad, member, post, camp, attackingCamp: assault,
      targetNode, squadRole, squadTactic, squadId, rallyNode,
      marchToPass: assault || (profile.weapon === 'bow' && post === 0),
      skillCooldown: leader ? 0 : 2.7 + formationSlot * .36 });
    if (leader) unit.medicine = { carried: true, bandageLeft: 0, campTime: 0 };
    unit.field = ARENAS.frontier.field;
    return unit;
  }

  function frontierRider(index, camp, { slot, wing, order, atGate }) {
    const unit = frontierSoldier(index, camp, slot, { order });
    unit.profile = frontierCavalry;
    unit.hp = unit.maxHp = frontierCavalry.hp;
    unit.cavalryRun = frontierCavalryAI.rider(wing);
    if (atGate) {
      unit.x = camp.x + camp.facing * (160 + wing * 32);
      unit.y = camp.y + wing * 54;
    }
    return unit;
  }

  function musterFrontier(war, arena, spectator, cavalryTest, playerCommander, options) {
    const units = [];
    const riderSlots = cavalryTest ? CAVALRY_TEST_RIDER_SLOTS : FRONTIER_RIDER_SLOTS;
    for (const camp of arena.camps) {
      let lineSlot = 0;
      for (let slot = 0; slot < frontier.ARMY_SIZE; slot++) {
        const riderSlot = riderSlots.indexOf(slot);
        const order = cavalryTest ? frontier.cavalryOpeningOrders[slot] : undefined;
        const leader = !spectator && camp.side === 'ally' && slot === 0 ? playerCommander : null;
        const unit = riderSlot >= 0 ? frontierRider(units.length, camp, { slot, wing: CAVALRY_WINGS[riderSlot], order, atGate: !cavalryTest })
          : frontierSoldier(units.length, camp, slot, { leader, order });
        if (leader) war.armies[camp.side].commander = unit.index;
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
    const { aiCommander, aiCommanders } = options;
    if (!spectator && aiCommander !== false) {
      for (const camp of arena.camps) {
        if (camp.side === 'ally') continue;
        const roll = frontier.nextFrontierRandom(war);
        const legacyKey = camp.side === (aiCommander?.side ?? 'enemy') ? aiCommander?.commanderKey ?? aiCommander : null;
        const leader = commanderProfile(aiCommanders?.[camp.side] ?? legacyKey) ??
          commanders[commanderKeys[Math.floor(roll * commanderKeys.length)]];
        const unit = frontierSoldier(units.length, camp, 0, { leader });
        Object.assign(unit, { squad: null, post: null, targetNode: null, squadRole: null });
        war.armies[camp.side].commander = unit.index;
        units.push(unit);
      }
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
    if (!cavalryTest) {
      const occupied = units.filter(unit => unit.structure || unit.cavalryRun || unit.profile.role === 'commander');
      for (const camp of arena.camps) {
        const infantry = units.filter(unit => unit.camp === camp && !occupied.includes(unit));
        const guards = infantry.filter(unit => unit.squadRole === 'GATE_GUARD');
        const marching = infantry.filter(unit => unit.squadRole !== 'GATE_GUARD');
        const startsClear = (unit, point) => {
          const ahead = { x: point.x + 15 * camp.facing, y: point.y };
          return distance(frontier.travel(point, ahead.x, ahead.y, false, unit), ahead) <= .001;
        };
        const lead = marching.find(unit => unit.post === 0);
        if (lead) marching.unshift(...marching.splice(marching.indexOf(lead), 1));
        for (const [row, unit] of marching.entries()) {
          const inYard = row < 8;
          const outsideRank = Math.floor((row - 8) / 2);
          const depth = inYard ? -128 - Math.floor(row / 2) * (BODY_GAP + 6) : 170 + outsideRank % 2 * (BODY_GAP + 6);
          const x = camp.x + camp.facing * depth;
          const y = camp.y + (row % 2 ? -1 : 1) * (inYard ? 26 : 84 + Math.floor(outsideRank / 2) * (BODY_GAP + 8));
          const point = freeSpawnPoint(occupied, { ...unit, x, y }, point => {
            const along = (point.x - camp.x) * camp.facing;
            return (inYard ? along > -300 && along <= -BODY_GAP * 2.5 : along > 125 && along < 225) && startsClear(unit, point);
          });
          if (point) Object.assign(unit, point);
          occupied.push(unit);
        }
        for (const [index, unit] of guards.entries()) {
          const x = camp.x - camp.facing * 215;
          const y = camp.y + (index % 2 ? 1 : -1) * 108;
          const point = freeSpawnPoint(occupied, { ...unit, x, y }, point =>
            (point.x - camp.x) * camp.facing > -300 && startsClear(unit, point));
          if (point) Object.assign(unit, point);
          occupied.push(unit);
        }
      }
    }
    return units;
  }

  function freeFootPosition(units, unit, point) {
    return units.every(other => other === unit || other.hp <= 0 || other.structure ||
      distance(other, point) >= BODY_GAP || !frontier.canFight(point, other, unit, other));
  }

  function freeSpawnPoint(units, unit, allowed = () => true, rings = 5) {
    if (allowed(unit) && frontier.canStand(unit, unit) && freeFootPosition(units, unit, unit)) return { x: unit.x, y: unit.y };
    for (let ring = 1; ring <= rings; ring++) {
      const offsets = [[0, -ring], [0, ring], [-ring, 0], [ring, 0]];
      for (let edge = 1; edge <= ring; edge++) {
        offsets.push([-ring, -edge], [-ring, edge], [ring, -edge], [ring, edge]);
        if (edge < ring) offsets.push([-edge, -ring], [-edge, ring], [edge, -ring], [edge, ring]);
      }
      for (const [dx, dy] of offsets) {
        const point = { x: unit.x + dx * unit.camp.facing * (BODY_GAP + 4),
          y: unit.y + dy * (BODY_GAP + 4) };
        if (!allowed(point) || !frontier.canStand(unit, point) ||
            distance(nextGroundPoint(unit, point.x, point.y, false), point) > .001 || !freeFootPosition(units, unit, point)) continue;
        return point;
      }
    }
    return null;
  }

  function placeRecruit(state, unit) {
    const rally = unit.rallyStation && state.frontier.points[unit.rallyStation.node];
    let point = freeSpawnPoint(state.units, unit, rally ? point => frontier.inPost(rally, point) : undefined, rally ? 3 : 5);
    if (!point && rally) {
      const { x, y } = frontier.deployment(unit.camp, 0);
      point = freeSpawnPoint(state.units, { ...unit, x, y });
    }
    if (!point) return false;
    unit.index = state.units.length;
    if (distance(unit, point) > .001) unit.rallyStation = null;
    Object.assign(unit, point);
    state.units.push(unit);
    return true;
  }

  function releaseRecruits(state, army) {
    if (!army.pendingRecruits?.length || state.time < army.nextSpawnCheck) return;
    if (state.units[army.gate].hp <= 0) {
      army.pendingRecruits.length = 0;
      return;
    }
    army.pendingRecruits = army.pendingRecruits.filter(unit => !placeRecruit(state, unit));
    army.nextSpawnCheck = state.time + .25;
  }

  function reinforce(state, side = 'ally', automatic = false) {
    if (!state.frontier || (state.spectator && !automatic)) return false;
    const amount = frontier.reserveRecruits(state, side, automatic);
    if (!amount) return false;
    const camp = state.arena.camps.find(army => army.side === side);
    const army = state.frontier.armies[side];
    const recruits = frontier.reinforcementPlan(state, camp, amount);
    const freeWings = CAVALRY_WINGS.filter(wing =>
      !state.units.some(unit => unit.side === side && unit.hp > 0 && unit.cavalryRun?.wing === wing) &&
      !army.pendingRecruits?.some(unit => unit.cavalryRun?.wing === wing));
    const riderSlots = state.cavalryTest ? CAVALRY_TEST_RIDER_SLOTS : FRONTIER_RIDER_SLOTS;
    for (const order of recruits) {
      let unit;
      if (freeWings.length && !order.homeRelief) {
        const wing = freeWings.shift();
        const slot = riderSlots[CAVALRY_WINGS.indexOf(wing)];
        const riderOrder = state.cavalryTest ? frontier.cavalryOpeningOrders[slot] : order;
        unit = frontierRider(state.units.length, camp, { slot, wing, order: riderOrder, atGate: !state.cavalryTest });
      } else {
        unit = frontierSoldier(state.units.length, camp, order.slot, { order });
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
      if (!unit.cavalryRun && !unit.homeRelief && !unit.rallyStation) {
        const forecourt = { x: camp.x + camp.facing * 156, y: camp.y + [-68, 68, 112][order.slot % 3] };
        if (frontier.canStand(unit, forecourt)) Object.assign(unit, forecourt);
      }
      if (!placeRecruit(state, unit)) {
        (army.pendingRecruits ??= []).push(unit);
        army.nextSpawnCheck ??= state.time + .25;
      }
    }
    if (state.frontier.passBattleStarted) {
      const alive = state.units.filter(u => u.hp > 0 && !u.structure);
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
    const playerCommander = commanderProfile(options.player);
    const opponentCommander = commanderProfile(options.opponent);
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
      units = musterFrontier(war, arena, spectator, cavalryTest, playerCommander ?? commander, options);
      if (cavalryTest) {
        const activePosts = new Set([0, ...arena.camps.flatMap(camp => [camp.supplyPost, camp.forwardPost])]);
        for (const [index, point] of war.points.entries()) if (!activePosts.has(index)) point.inactive = true;
      }
    } else if (mode === 'battle') {
      const half = WIDTH / 2;
      const line = arena === ARENAS.ford
        ? [[438, 369], [334, 439], [1002, 381], [1106, 443]]
        : [[half - 334, 384], [half - 440, 490], [half + 334, 384], [half + 440, 490]];
      const leaders = options.lineup === 'both' ? [playerCommander ?? commander, opponentCommander ?? tacticianCommander]
        : options.lineup === 'ally' ? [playerCommander ?? commander] : [];
      units = line.map(([x, y], index) => makeUnit(index,
        (index % 2 === 0 && leaders[index / 2]) || profiles[index % 2], index < 2 ? 'ally' : 'enemy', x, y));
    } else if (mode === 'commander') {
      units = [makeUnit(0, playerCommander ?? commander, 'ally', 610, 430)];
      for (const [i, [x, y]] of [[750, 398], [780, 461], [844, 354], [865, 500], [944, 414], [1000, 478]].entries()) {
        const profile = profiles[i % 2];
        const enemy = makeUnit(i + 1, { ...profile, hp: i % 2 ? 235 : 185 }, 'enemy', x, y);
        enemy.skillCooldown = 4 + i * .4;
        units.push(enemy);
      }
    } else {
      const duel = mode === 'duel';
      const choices = duel ? duelProfiles : practiceProfiles;
      const playerProfile = playerCommander ?? (Object.hasOwn(choices, options.player) ? choices[options.player] : profiles[0]);
      const opponentProfile = !duel ? dummyProfile
        : opponentCommander ?? (Object.hasOwn(duelProfiles, options.opponent) ? duelProfiles[options.opponent] : profiles[1]);
      const center = (arena.width ?? WIDTH) / 2;
      units = [
        makeUnit(0, playerProfile, 'ally', duel ? center - 330 : 590, duel ? 455 : 420),
        makeUnit(1, opponentProfile, 'enemy', duel ? center + 330 : 810, duel ? 455 : 420)
      ];
      if (mode === 'dummy') units[1].dummy = true;
    }
    for (const unit of units) {
      unit.field = arena.field;
      Object.assign(unit, groundPoint(unit.field, unit.x, unit.y));
    }
    return { mode, arena, frontier: war, spectator, ...(cavalryTest ? { cavalryTest } : {}), ...(drill ? { drill } : {}),
      ...(mode === 'duel' || war || units.some(unit => unit.profile.weapon === 'bow' || unit.profile.crossbow) ? { arrows: [] } : {}),
      ...(mode === 'duel' ? { aiDuel: false } : {}),
      phase: 'ready', winner: null, time: 0, selected: spectator ? null : 0, units, effects: [], waves: [],
      cueId: 0, impactId: 0, buffered: null };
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
    if (unit) {
      unit.flourish = null;
      unit.spearGuard = false;
      cancelTacticianControl(unit);
    }
  }

  function stopCrossbow(unit) {
    const stance = unit.crossbow;
    if (!stance) return;
    unit.crossbowExit = { left: CROSSBOW_EXIT_TIME, duration: CROSSBOW_EXIT_TIME, weight: 1,
      facing: unit.facing, recoil: stance.recoil, aimX: stance.aimX, aimY: stance.aimY };
    unit.crossbow = null;
  }

  function cancelTacticianControl(unit) {
    if (!unit.profile.crossbow) return;
    if (unit.crossbow || unit.tacticianHold > 0) unit.tacticianLatched = true;
    stopCrossbow(unit);
    unit.tacticianHold = 0;
  }

  function cancelTreatment(unit) {
    if (!unit?.medicine) return;
    unit.medicine.bandageLeft = 0;
    unit.medicine.campTime = 0;
  }

  function canTreat(state, unit) {
    return state.phase === 'fighting' && unit?.medicine?.carried === true && unit.medicine.bandageLeft === 0 &&
      unit.hp > 0 && !grabber(state, unit) && unit.hp < unit.maxHp && !isMounted(state, unit) && !unit.action && !unit.flourish && !unit.crossbow && !unit.spearGuard &&
      unit.dash <= 0 && !unit.jump && unit.stagger <= 0;
  }

  const canBandage = state => canTreat(state, player(state));

  function startBandage(state, unit) {
    if (!canTreat(state, unit)) return false;
    if (unit === player(state)) state.buffered = null;
    cancelTacticianControl(unit);
    unit.combo = null;
    unit.medicine.campTime = 0;
    unit.medicine.bandageLeft = BANDAGE_TIME;
    return true;
  }

  const bandage = state => startBandage(state, player(state));

  function stepMedicine(state, unit, dt, station) {
    const medicine = unit?.medicine;
    if (!medicine) return;
    if (isMounted(state, unit) || unit.jump || unit.hp <= 0) {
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

    if (!station || distance(unit, station) > station.radius || unit.moving || unit.action || unit.flourish || unit.crossbow || unit.spearGuard ||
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
    if (!horse || horse.rider !== null || unit?.profile.role !== 'commander' || unit.profile.footOnly || grabber(state, unit) || unit.hp <= 0 ||
        state.phase !== 'fighting' || unit.action || unit.spearGuard || unit.dash > 0 || unit.jump || unit.stagger > 0 ||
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
      let landing = null;
      for (const [dx, dy] of [[0, 1], [0, -1], [-unit.facing, 0], [unit.facing, 0]]) {
        const x = unit.x + dx * DISMOUNT_STEP;
        const y = unit.y + dy * DISMOUNT_STEP;
        const point = frontier.travel(unit, x, y, false);
        if (point.x === x && point.y === y && freeFootPosition(state.units, unit, point)) {
          landing = point;
          break;
        }
      }
      if (!landing) return false;
      parkHorse(horse, unit);
      Object.assign(unit, landing);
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
    if (!unit?.profile.flourish) return;
    if (!held) {
      unit.flourish = null;
      return;
    }
    if (unit.flourish || unit.spearGuard || !canUseStance(state, unit)) return;
    prepareStance(state, unit);
    unit.flourish = { phase: 0 };
  }

  function setSpearGuard(state, held) {
    const unit = player(state);
    if (!unit?.profile.spearCounter) return false;
    if (!held) {
      unit.spearGuard = false;
      return false;
    }
    if (state.aiDuel || !canUseStance(state, unit)) return false;
    if (!unit.spearGuard) {
      prepareStance(state, unit);
      unit.flourish = null;
      unit.combo = null;
      unit.moving = false;
      unit.spearGuard = { age: 0 };
    }
    return true;
  }

  // A grab belongs to one live action, not a timer on its victim. An interrupted
  // throw thus immediately releases its target, without clearing unrelated stun.
  function grabber(state, unit) {
    const holder = unit && state.units[unit.grabbedBy];
    return holder?.hp > 0 && !holder.action?.hit && holder.action?.grabbed === unit.index ? holder : null;
  }

  function grabHeight(state, unit) {
    const action = grabber(state, unit)?.action;
    if (!action) return 0;
    const t = clamp(1 - action.left / Math.max(.001, action.windup - ironGeneral.skill.grabAt), 0, 1);
    return 42 * Math.sin(Math.PI * t);
  }

  const ironActive = (state, unit) => !!unit?.profile.ironCoat && unit.hp > 0 &&
    unit.ironUntil > state.time + 1e-8;

  function canIron(state, unit) {
    return !!unit?.profile.ironCoat && state.phase === 'fighting' && unit.hp > 0 &&
      state.time + 1e-8 >= unit.ironReadyAt && unit.stagger <= 1e-8 && !grabber(state, unit) &&
      !unit.reaction && !unit.jump && unit.dash <= 0 && !isMounted(state, unit);
  }

  function startIron(state, unit) {
    if (!canIron(state, unit)) return false;
    cancelTreatment(unit);
    const coat = unit.profile.ironCoat;
    unit.ironUntil = state.time + coat.duration;
    unit.ironReadyAt = state.time + coat.cooldown;
    state.effects.push({ type: 'cue', cue: 'iron-on', source: unit.index, id: ++state.cueId,
      x: unit.x, y: unit.y, life: .28, duration: .28 });
    return true;
  }

  function canUseStance(state, unit) {
    return state.phase === 'fighting' && unit.hp > 0 && !isMounted(state, unit) && !grabber(state, unit) &&
      !unit.action && unit.dash <= 0 && !unit.jump && unit.stagger <= 0;
  }

  function prepareStance(state, unit) {
    cancelTreatment(unit);
    if (unit === player(state)) state.buffered = null;
    unit.combo = null;
  }

  function startCrossbow(state, unit, shotLimit) {
    prepareStance(state, unit);
    unit.crossbowExit = null;
    unit.crossbow = { warmupLeft: unit.profile.crossbow.warmup, shotTimer: 0, shots: 0, recoil: 0,
      aimX: unit.facing, aimY: 0, shotLimit };
    unit.tacticianLatched = true;
  }

  function stepTacticianInput(state, unit, dt, input) {
    if (!input.flourish || input.flourishReleased) {
      const tap = !unit.tacticianLatched && (unit.tacticianHold > 0 || input.flourishReleased);
      stopCrossbow(unit);
      unit.tacticianHold = 0;
      unit.tacticianLatched = false;
      if (tap) startAction(state, unit, 'banner');
      return 0;
    }
    if (unit.crossbow) return dt;
    if (unit.tacticianLatched) return 0;
    if (!canUseStance(state, unit)) {
      cancelTacticianControl(unit);
      return 0;
    }
    unit.tacticianHold += dt;
    if (unit.tacticianHold + 1e-8 < HOLD_THRESHOLD) return 0;
    startCrossbow(state, unit);
    return Math.max(0, unit.tacticianHold - HOLD_THRESHOLD);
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
    const noticeRange = ranged ? Math.max(source.profile.reach, source.profile.skill.range * .84)
      : source.profile.crossbow?.range ?? 240;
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
    if (!x || unit.flourish || unit.crossbow || action?.kind === 'counter' || unit.jump?.mounted || unit.jump?.retreatDirection) return;
    if (action?.mounted) {
      if (unit.profile === bowCommander) unit.facing = Math.sign(x);
      return;
    }
    if (action && !action.hit && (action.aerial || action.target !== undefined ||
        action.kind === 'volley' || (action.kind === 'skill' && unit.profile.skill.lockFacing))) return;
    unit.facing = Math.sign(x);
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
    const point = x || y ? nextGroundPoint(unit, unit.x + x, unit.y + y) : unit;
    commitPosition(unit, point.x - unit.x, point.y - unit.y);
  }

  function commitPosition(unit, x, y) {
    if (unit.dummy) return;
    unit.x += x;
    unit.y += y;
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
    const depth = clamp(y + direction * unit.profile.speed * COMMANDER_ATTACK_STEP_SCALE * moveBonus(unit) * dt, top, bottom);
    face(unit, 0, direction);
    move(unit, 0, depth - y);
    unit.moving = unit.y !== y;
  }

  const attackList = (unit, mounted = unit.action?.mounted) =>
    mounted && unit.profile.role === 'commander' && !unit.profile.volley
      ? (unit.profile.mountedCombo ?? mountedCombo).attacks : unit.profile.attacks;
  const mountedActionAllowed = (unit, kind) => kind === 'jump' || kind === 'attack' ||
    (kind === 'skill' && (unit.profile === cavalry || unit.profile === bowCommander)) ||
    (kind === 'volley' && unit.profile === bowCommander);

  function startAction(state, unit, kind, input) {
    const profile = unit.profile;
    const rollCancel = kind === 'dash' && profile.roll && unit.action?.kind === 'attack' && unit.action.hit;
    if (state.phase !== 'fighting' || unit.dummy || unit.hp <= 0 || (unit.action && !rollCancel) || unit.flourish || unit.spearGuard ||
        unit.dash > 0 || unit.stagger > 0 || grabber(state, unit)) return false;
    const mounted = isMounted(state, unit);
    if (unit.jump?.mounted || (mounted && !mountedActionAllowed(unit, kind))) return false;
    if ((kind === 'banner' && !profile.banner) || (kind === 'volley' && !profile.volley)) return false;
    if (unit.crossbow && kind !== 'dash' && kind !== 'jump') return false;
    const aerial = kind === 'attack' && Boolean(unit.jump) && !profile.volley;
    const airborneShot = profile.volley && (kind === 'attack' || kind === 'skill' || kind === 'volley');
    if (unit.jump && !aerial && !airborneShot) return false;
    if (kind === 'jump') {
      if (!mounted && !profile.airAttack && !profile.volley) return false;
      cancelTacticianControl(unit);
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
    cancelTacticianControl(unit);
    if (kind === 'banner') prepareStance(state, unit);
    else cancelTreatment(unit);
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
      else if (profile.roll) face(unit, unit.facing, 0);
      unit.dashCooldown = profile.roll?.cooldown ?? profile.dashDelay ?? DASH_COOLDOWN;
      unit.dash = profile.roll?.duration ?? DASH_TIME;
      if (rollCancel) {
        unit.action = null;
        unit.attackCooldown = Math.min(unit.attackCooldown, unit.dash);
      }
      state.effects.push({ type: 'cue', cue: 'dash', id: ++state.cueId, source: unit.index,
        kind, life: unit.dash, duration: unit.dash });
      return true;
    }
    if (!mounted) turnAttack(unit, profile.volley ? input?.x : unit.jump?.moveX || input?.x);
    const tactician = profile.commanderKey === 'tactician';
    const actionProfile = aerial ? profile.airAttack : attackStage ? attacks[attackStage - 1] : profile[kind];
    const jumpProgress = aerial ? 1 - unit.jump.left / unit.jump.duration : 0;
    const diveHeight = aerial ? jumpHeight(unit.jump) : 0;
    const backLeap = aerial && tactician;
    const diveRise = backLeap ? 54 - diveHeight * .30
      : aerial && jumpProgress < .5 ? Math.max(0, EARLY_DIVE_HOP - diveHeight) : 0;
    const durationScale = mounted || tactician || profile.volley ? 1 : ACTION_DURATION_SCALE;
    const windup = aerial && !backLeap ? .115 + .105 * diveHeight / JUMP_HEIGHT : actionProfile.windup * durationScale;
    // The sword releases mid-leap. Only the last .14 seconds of its recovery run on the ground.
    const recovery = actionProfile.recovery * durationScale + (backLeap ? actionProfile.retreatDuration - windup : 0);
    if (backLeap) {
      const { retreatDuration } = actionProfile;
      unit.jump = { left: retreatDuration, duration: retreatDuration, diveHeight, diveRise,
        retreatDirection: -unit.facing, moveY: input?.y ?? unit.jump.moveY };
    } else if (aerial) {
      const { moveX, moveY } = unit.jump;
      const speed = profile.speed * JUMP_MOVE_SCALE / Math.max(1, Math.hypot(moveX, moveY));
      unit.jump = { left: windup, duration: windup, diveHeight, diveRise, vx: moveX * speed, vy: moveY * speed };
    } else {
      unit[cooldown] = attackStage && attackStage < attacks.length ? 0
        : actionProfile.cooldown ?? (mounted && attackStage ? windup + recovery : profile.interval * durationScale);
    }
    if (actionProfile.guard) unit.guard = actionProfile.guard;
    const dx = profile.role === 'cavalry' ? unit.dx : unit.facing;
    const dy = profile.role === 'cavalry' ? unit.dy : 0;
    const actionKind = tactician && kind === 'attack' ? aerial ? 'aerial' : mounted ? 'mounted' : kind : kind;
    const shots = kind === 'volley' ? profile.volley.spreads.length : actionProfile.shots;
    unit.action = { kind: actionKind, attackStage, x: unit.x, y: unit.y, dx, dy,
      windup, left: windup, recovery, hit: false, chain,
      ...(shots ? { round: 0, shots, interval: actionProfile.interval } : {}),
      ...(backLeap ? { airOrigin: { x: unit.x, y: unit.y } } : {}),
      ...(mounted ? { mounted } : {}), ...(mounted && profile === bowCommander ? { facing: dx } : {}),
      ...(aerial ? { aerial, jumpProgress, diveHeight, diveRise } : {}) };
    if (actionProfile.shape?.autoAim) {
      const target = nearest(state, unit);
      if (target) {
        unit.action.target = target.index;
        aimArrow(unit, target);
      }
    }
    // Record the opening even if control changes hands before the attack finishes.
    if (kind !== 'banner') unit.aiPause = profile.aiPause + (kind === 'skill' ? .22 : 0);
    unit.circleSide *= -1;
    if (!mounted) unit.moving = false;
    const duration = .15;
    state.effects.push({ type: 'cue', cue: 'windup', id: ++state.cueId, source: unit.index, kind, weapon: profile.weapon,
      shape: area(unit), x: unit.x, y: unit.y, dx, dy, life: duration, duration });
    return true;
  }

  function act(state, kind, input) {
    if (state.drill || state.aiDuel || state.spectator) return false;
    if (kind === 'iron') return startIron(state, player(state)); // key-down, never buffered or auto-recast
    if (!['attack', 'skill', 'dash', 'jump', 'banner', 'volley'].includes(kind)) return false;
    const unit = player(state);
    if (!unit) return false;
    const mounted = isMounted(state, unit);
    if (unit.jump?.mounted || (mounted && !mountedActionAllowed(unit, kind))) return false;
    if ((kind === 'jump' && !mounted && !unit.profile.airAttack && !unit.profile.volley) ||
        (kind === 'volley' && !unit.profile.volley)) return false;
    if (startAction(state, unit, kind, input)) {
      clearInput(state);
      return true;
    }
    if (kind === 'banner' || state.phase !== 'fighting' || unit.hp <= 0 || unit.stagger > 0) return false;
    const action = unit.action;
    if (kind === 'attack' && unit.profile.volley && unit.jump && !action && !state.buffered &&
        unit.attackCooldown > 0 && unit.attackCooldown <= BUFFER_LIFETIME && unit.jump.left > unit.attackCooldown) {
      state.buffered = { index: unit.index, kind, until: state.time + BUFFER_LIFETIME, waitForCooldown: true };
      return true;
    }
    if (kind === 'attack' && unit.profile.commanderKey === 'tactician' && !mounted &&
        state.buffered?.kind === 'jump' && state.buffered.index === unit.index && state.buffered.until >= state.time) {
      state.buffered.followAttack = true;
      return true;
    }
    if (!action || unit[`${kind}Cooldown`] > 0 || state.buffered) return false;
    const followUp = kind === 'attack' && action.attackStage > 0 && action.attackStage < attackList(unit).length;
    if (!followUp && (!action.hit || action.left > BUFFER_RECOVERY)) return false;
    if (kind !== 'dash') turnAttack(unit, input?.x);
    const laterShots = action.shots ? action.shots - action.round - 1 : 0;
    const remaining = action.left + (action.hit ? 0 : action.recovery + laterShots * (action.interval ?? 0));
    state.buffered = { index: unit.index, kind, x: input?.x || 0, y: input?.y || 0,
      until: state.time + (followUp ? remaining + BUFFER_LIFETIME : BUFFER_LIFETIME) };
    return true;
  }

  function actionShape(unit) {
    const { profile, action } = unit;
    if (action.kind === 'counter') return profile.spearCounter.shape;
    if (action.aerial) return profile.airAttack.shape;
    if (action.kind === 'banner') return profile.banner;
    if (action.kind === 'volley') return profile.volley;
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
      return skill.spreads ? skill : { ...skill, range: arrowRange(unit, action, skill.range) };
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
    if (!shape.flank && along <= 0) return false;
    if (shape.type !== 'sector' && Math.abs(across) > (shape.width ?? SWEEP_WIDTH)) return false;
    if (shape.type === 'pierce' || shape.type === 'lunge' || shape.type === 'arrow') {
      return along <= shape.range;
    }
    const length = Math.hypot(x, y);
    return length > (shape.innerRange ?? 0) && length <= shape.range && along >= length * Math.cos(shape.angle);
  }

  const basicStrike = action => action.kind === 'attack' || action.kind === 'mounted';
  const lightAttack = (action, shape) => basicStrike(action) && !shape.heavy && !shape.slam && !shape.finisher;

  function hit(state, target, { source, x, y, dx, dy, damage, knock, stagger, guarded, reaction, unbalance, breakCrossbow, ignoreDefense }) {
    const banner = tacticianCommander.banner;
    if (hasBannerBuff(state, source)) damage *= banner.damageBonus;
    if (!ignoreDefense && hasBannerBuff(state, target)) damage *= banner.damageTaken;
    const armored = ironActive(state, target);
    if (armored) {
      damage *= target.profile.ironCoat.damageTaken;
      knock = undefined;
      stagger = 0;
      reaction = null;
      breakCrossbow = false;
    }
    const damageAfterGuard = Math.round(guarded ? damage * .5 : damage);
    const applied = target.dummy ? damageAfterGuard : Math.min(damageAfterGuard, target.hp);
    if (applied === 0) return 0;
    target.hp -= applied;
    cancelTreatment(target);
    target.spearGuard = false;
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
    if (target.hp === 0 || ((!guarded || unbalance) && (stagger >= .30 || breakCrossbow))) cancelTacticianControl(target);
    if (target.hp === 0) { target.bannerBuff = null; if (target.profile.ironCoat) target.ironUntil = 0; }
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
    const light = lightAttack(action, shape);
    const within = point => contains(shape, action, point.x - action.x, point.y - action.y);
    for (const target of state.units) {
      if (target.side === unit.side || target.hp <= 0 || (shape.unitOnly && target.structure) || excluded?.has(target.index)) continue;
      if (action.counterTarget !== undefined && action.counterTarget !== target.index) continue;
      const fortification = state.frontier && target.structure;
      const point = fortification
        ? frontier.fortificationContact(action, unit, target,
          shape.type === 'sector' ? shape.range : Math.hypot(shape.range, shape.width ?? SWEEP_WIDTH), within)
        : target;
      if (!point || (!fortification && (!within(point) || (state.frontier && !frontier.canFight(action, target, unit))))) continue;
      const x = point.x - action.x;
      const y = point.y - action.y;
      const length = Math.hypot(x, y);
      const flourishBlock = Boolean(target.flourish) && light &&
        contains(target.profile.flourish, { dx: target.facing }, -x, -y);
      targets.push({ target, x: point.x, y: point.y, guarded: target.guard > 0,
        parryable: target.spearGuard && shape.type !== 'commander_wave' &&
          -x * target.facing > 0 && -x * target.facing >= length * Math.cos(target.profile.spearCounter.guardAngle),
        flourishBlock, flourishBreak: Boolean(target.flourish && !light && action.kind !== 'flourish'),
        dx: length > 0 ? x / length : action.dx, dy: length > 0 ? y / length : action.dy });
    }
    return targets;
  }

  function startSpearCounter(state, unit, attacker, dx, dy) {
    const { windup, recovery, deflectStagger } = unit.profile.spearCounter;
    unit.spearGuard = false;
    unit.action = { kind: 'counter', counterTarget: attacker.index, x: unit.x, y: unit.y, dx: unit.facing, dy: 0,
      windup, left: windup, recovery, hit: false };
    if (attacker.hp <= 0 || ironActive(state, attacker)) return;
    attacker.action = null;
    attacker.combo = null;
    attacker.flourish = null;
    attacker.guard = 0;
    attacker.stagger = Math.max(attacker.stagger, deflectStagger);
    attacker.reaction = { kind: 'stagger', dx: -dx, dy: -dy, left: attacker.stagger, duration: attacker.stagger };
  }

  function catchForSlam(state, unit, action, shape) {
    action.grabChecked = true;
    const contacts = impactTargets(state, unit, action, shape).filter(({ target }) =>
      !grabber(state, target) && jumpHeight(target.jump) < 24 && airHeight(target.reaction) < 24);
    contacts.sort((a, b) => distance(a.target, unit) - distance(b.target, unit) || a.target.index - b.target.index);
    const victim = contacts[0]?.target;
    if (!victim) return;
    action.contactId = victim.index;
    // An armored enemy still takes mitigated damage if it stays in reach; neither it
    // nor a mounted target is lifted, rooted, or tracked out of the contact cone.
    if (victim.dummy || ironActive(state, victim) || isMounted(state, victim)) return;
    action.grabbed = victim.index;
    victim.grabbedBy = unit.index;
    victim.action = victim.combo = victim.jump = victim.flourish = null;
    victim.dash = victim.knockX = victim.knockY = 0;
    victim.moving = false;
    victim.spearGuard = false;
    cancelTacticianControl(victim);
    cancelTreatment(victim);
    if (victim === player(state)) state.buffered = null;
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
    const { action } = unit;
    const x = target.x - unit.x;
    const y = target.y - unit.y;
    const length = Math.hypot(x, y);
    if (!length) return;
    const facing = Math.sign(x) || unit.facing;
    if (!action.mounted) unit.facing = facing;
    Object.assign(action, { dx: x / length, dy: y / length, facing });
  }

  function arrowRange(unit, direction, range, origin = unit) {
    const { dx, dy } = direction;
    const { field } = unit;
    const { x, y } = origin;
    if (field.frontier) return frontier.projectileBarrier(origin, direction, range, unit)?.distance ?? range;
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
    const { dx, dy, kind, attackStage } = action;
    const target = state.units[action.target];
    const origin = target?.hp > 0 ? Math.min(ARROW_ORIGIN, distance(unit, target) * .9) : ARROW_ORIGIN;
    const rearShot = action.mounted && action.facing === -unit.facing;
    const elevation = unit.profile.volley ? jumpHeight(unit.jump) : 0;
    if (elevation > 0) {
      shape = { ...shape, damage: (shape.damage ?? unit.profile.damage) * AIR_ARROW_DAMAGE_SCALE,
        knock: shape.knock * AIR_ARROW_KNOCK_SCALE };
    }
    const roundHits = shape.repeatScale ? new Set() : null;
    const angles = shape.spreads ? [-1, -.5, 0, .5, 1] : shape.spread ? [0, -1, 1] : [0];
    const spread = shape.spreads?.[action.round] ?? shape.spread ?? 0;
    for (const angle of angles) {
      const offset = angle * spread;
      const shot = { dx: dx * Math.cos(offset) - dy * Math.sin(offset), dy: dy * Math.cos(offset) + dx * Math.sin(offset) };
      const range = roundHits ? arrowRange(unit, shot, shape.range) : shape.range;
      if (range <= origin) continue;
      state.arrows.push({ source: unit.index, kind, attackStage, shape, ...shot,
        x: x + shot.dx * origin, y: y + shot.dy * origin, remaining: range - origin,
        ...(action.mounted ? { mounted: true } : {}),
        ...(rearShot ? { rearShot: true } : {}),
        ...(elevation > 0 ? { elevation } : {}), ...(shape.pierceScale ? { hitIds: new Set() } : {}),
        ...(roundHits ? { roundHits } : {}) });
    }
    state.effects.push({ type: 'cue', cue: 'arrow', id: ++state.cueId, source: unit.index,
      kind, attackStage, round: action.round ?? 0, shape, x, y, life: .15, duration: .15,
      ...(kind === 'skill' && unit.profile === bowCommander
        ? { launch: { x: x + dx * origin, y: y + dy * origin }, dx, dy, elevation, mounted: action.mounted, rearShot } : {}) });
  }

  function crossbowTarget(state, unit, facing, candidates = state.units) {
    const shape = unit.profile.crossbow;
    let best = shape.range ** 2;
    let nearestTarget = null;
    for (const foe of candidates) {
      if (foe.hp <= 0 || foe.side === unit.side || foe.structure) continue;
      const dx = foe.x - unit.x;
      const dy = foe.y - unit.y;
      const square = dx * dx + dy * dy;
      if (dx * facing <= 0 || square > best || Math.abs(dy) > Math.abs(dx) * .30 + shape.width ||
          (state.frontier && !frontier.canFight(unit, foe))) continue;
      nearestTarget = foe;
      best = square;
    }
    return nearestTarget;
  }

  function stepCrossbow(state, unit, dt) {
    const stance = unit.crossbow;
    if (unit.hp <= 0 || unit.stagger > 0 || dt <= 0) return;
    const aim = crossbowTarget(state, unit, unit.facing);
    if (stance.shotLimit && (!aim || state.units.some(foe => foe.side !== unit.side && foe.hp > 0 && !foe.structure &&
        distance(unit, foe) < TACTICIAN_CLOSE_RANGE && (!state.frontier || frontier.canFight(unit, foe))))) {
      stopCrossbow(unit);
      return;
    }
    const shape = unit.profile.crossbow;
    const angle = aim ? clamp(Math.atan2(aim.y - unit.y, Math.abs(aim.x - unit.x)), -.28, .28) : 0;
    stance.aimX = unit.facing * Math.cos(angle);
    stance.aimY = Math.sin(angle);
    stance.recoil = decay(stance.recoil, dt / .14);
    const readyTime = Math.max(0, dt - stance.warmupLeft);
    stance.warmupLeft = decay(stance.warmupLeft, dt);
    if (stance.warmupLeft > 1e-8) return;
    stance.shotTimer -= readyTime;
    if (stance.shotTimer > 1e-8) return;
    const action = { kind: 'crossbow', target: aim?.index, dx: stance.aimX, dy: stance.aimY };
    looseArrow(state, unit, action, { ...shape, range: arrowRange(unit, action, shape.range) });
    stance.shotTimer += shape.interval;
    stance.shots++;
    stance.recoil = 1;
    if (stance.shots === stance.shotLimit) {
      unit.aiCrossbowReady = state.time + .65;
      stopCrossbow(unit);
    }
  }

  function projectileFraction(state, projectile, target, travel, flight, unit) {
    const { x, y, dx, dy, shape } = projectile;
    const previous = state.projectilePositions?.[target.index] ?? target;
    const rx = previous.x - x;
    const ry = previous.y - y;
    const mx = (target.x - previous.x) * flight;
    const my = (target.y - previous.y) * flight;
    const gap = rx * dx + ry * dy;
    const closing = travel - (mx * dx + my * dy);
    if (gap < 0 || gap > closing) return Infinity;
    // Check the target at the moment it crosses the projectile.
    const fraction = closing > 0 ? gap / closing : 0;
    const cross = (ry + my * fraction) * dx - (rx + mx * fraction) * dy;
    if (Math.abs(cross) > shape.width || (state.frontier && !frontier.canFight(
      { x: x + dx * travel * fraction, y: y + dy * travel * fraction },
      { x: previous.x + mx * fraction, y: previous.y + my * fraction }, unit))) return Infinity;
    return fraction;
  }

  function advanceArrows(state, dt, releases) {
    state.arrows = state.arrows.filter(arrow => {
      const { source, shape, dx, dy, hitIds, roundHits } = arrow;
      const unit = state.units[source];
      const travel = Math.min(arrow.remaining, shape.speed * dt);
      const flight = travel / (shape.speed * dt);
      let first = null;
      let firstFraction = Infinity;
      const intercepts = hitIds ? [] : null;
      for (const target of state.units) {
        if (target.hp <= 0 || target.side === unit.side || target.structure || hitIds?.has(target.index)) continue;
        const fraction = projectileFraction(state, arrow, target, travel, flight, unit);
        if (!Number.isFinite(fraction)) continue;
        if (intercepts) intercepts.push({ target, fraction });
        else if (fraction < firstFraction) {
          first = target;
          firstFraction = fraction;
        }
      }
      if (first) {
        releaseContact(first);
        return false;
      }
      if (intercepts?.length) {
        intercepts.sort((a, b) => a.fraction - b.fraction);
        for (const { target } of intercepts) {
          if (releaseContact(target)) return false;
        }
      }
      arrow.x += travel * dx;
      arrow.y += travel * dy;
      arrow.remaining -= travel;
      return arrow.remaining > 0;

      function releaseContact(target) {
        const flourishBlock = target.flourish && !shape.heavy && -dx * target.facing >= Math.cos(target.profile.flourish.angle);
        const shield = target.profile.weapon === 'shield';
        const shieldBlock = Boolean(!shape.ignoreDefense && hitIds && shield && -dx * target.facing > 0);
        const guarded = !shape.ignoreDefense && target.guard > 0 && (!hitIds || !shield || shieldBlock);
        const pierceScale = hitIds?.size ? shape.pierceScale : 1;
        const repeatScale = roundHits?.has(target.index) ? shape.repeatScale : 1;
        const damageScale = pierceScale * repeatScale * (shieldBlock ? shape.shieldScale : 1);
        hitIds?.add(target.index);
        if (!flourishBlock) roundHits?.add(target.index);
        const { x, y } = target;
        releases.push({ unit, action: { ...arrow, x, y }, shape,
          targets: [{ target, x, y, dx, dy, guarded, flourishBlock, shieldBlock, damageScale }] });
        return shieldBlock;
      }
    });
  }

  function launchWave(state, unit, action, shape, hitIds = new Set()) {
    const { kind, attackStage, dx, dy } = action;
    const { x, y } = action.airOrigin ?? action;
    const height = shape.aerial ? Math.max(18, jumpHeight(unit.jump), action.diveHeight || 0) : 34;
    state.waves.push({ source: unit.index, kind, attackStage, shape, x, y, dx, dy,
      height, launchHeight: height, remaining: shape.range, hitIds });
    state.effects.push({ type: 'cue', cue: 'sword-wave', id: ++state.cueId, source: unit.index,
      kind, shape, x, y, life: .16, duration: .16 });
  }

  function advanceWaves(state, dt, releases) {
    state.waves = state.waves.filter(wave => {
      const { shape, dx, dy, hitIds, source } = wave;
      const unit = state.units[source];
      const reach = Math.min(wave.remaining, shape.speed * dt);
      const barrier = state.frontier ? frontier.projectileBarrier(wave, wave, reach, unit) : null;
      const travel = barrier?.distance ?? (state.frontier ? reach : arrowRange(unit, wave, reach, wave));
      const flight = travel / (shape.speed * dt);
      const intercepts = [];
      for (const target of state.units) {
        if (target.hp <= 0 || target.side === unit.side || (target.structure && state.frontier)) continue;
        const guarded = target.guard > 0;
        if (hitIds.has(target.index) && !(guarded && shape.stopOnGuard)) continue;
        const fraction = projectileFraction(state, wave, target, travel, flight, unit);
        if (Number.isFinite(fraction)) intercepts.push({ target, fraction, guarded });
      }
      intercepts.sort((a, b) => a.fraction - b.fraction);
      const targets = [];
      for (const { target, guarded } of intercepts) {
        targets.push({ target, x: target.x, y: target.y, dx, dy, guarded, blockedOnly: hitIds.has(target.index) });
        hitIds.add(target.index);
        if (target.structure || (guarded && shape.stopOnGuard)) break;
      }
      const last = targets.at(-1);
      const stopped = last?.target.structure || (last?.guarded && shape.stopOnGuard);
      const x = wave.x + dx * travel;
      const y = wave.y + dy * travel;
      if (!stopped && barrier?.side && barrier.side !== unit.side) {
        const gate = state.units[state.frontier.armies[barrier.side]?.gate];
        if (gate?.hp > 0) targets.push({ target: gate, x, y, dx, dy, guarded: false });
      }
      if (targets.length) releases.push({ unit, action: { ...wave, x: targets[0].x, y: targets[0].y }, shape, targets });
      if (stopped) return false;
      Object.assign(wave, { x, y, remaining: wave.remaining - travel });
      if (shape.aerial) wave.height = wave.launchHeight * wave.remaining / shape.range;
      return !barrier && travel >= reach && wave.remaining > 1e-8;
    });
  }

  function applyBanner(state, unit, controlled) {
    const { radius, duration, rallyBoost } = unit.profile.banner;
    const until = state.time + duration;
    let rallied = false;
    for (const ally of state.units) {
      if (ally.hp <= 0 || ally.side !== unit.side || ally.structure || distance(unit, ally) > radius) continue;
      ally.bannerBuff = { until, source: unit.index };
      if (ally !== controlled) ally.aiPause *= .5;
      if (ally.squadRole === 'RALLYING') {
        ally.rallyJoinedAt = (ally.rallyJoinedAt ?? state.time) - rallyBoost;
        rallied = true;
      }
    }
    if (state.frontier) {
      for (const point of state.frontier.points) {
        if (point.inactive || distance(unit, point) > radius) continue;
        (point.bannerCaptureUntil ??= {})[unit.side] = until;
      }
      if (rallied && state.frontier.passBattleStarted) {
        const army = state.frontier.armies[unit.side];
        army.decisionAt = Math.min(army.decisionAt, state.time);
      }
    }
    state.effects.push({ type: 'cue', cue: 'banner', id: ++state.cueId, source: unit.index,
      x: unit.x, y: unit.y, side: unit.side, radius, life: .58, duration: .58 });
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

  function resolveReadyActions(state, dt, riderPositions, controlled, controlledCrossbowTime) {
    // Take all contacts before moving or damaging anyone so mirrored attacks can trade on the same frame.
    const releases = [];
    if (state.arrows?.length) advanceArrows(state, dt, releases);
    if (state.waves.length) advanceWaves(state, dt, releases);
    for (const effect of state.effects) {
      if (effect.type !== 'impact' || !effect.shape.wave || effect.waveReleased ||
          effect.duration - effect.life + 1e-8 < (effect.shape.waveDelay ?? 0)) continue;
      const unit = state.units[effect.source];
      const shape = effect.shape.wave;
      if (shape.type === 'sword_wave') {
        launchWave(state, unit, effect, shape);
      } else {
        const excluded = new Set(effect.contacts.map(contact => contact.target));
        releases.push({ unit, action: effect, shape, targets: impactTargets(state, unit, effect, shape, excluded) });
      }
      effect.waveReleased = true;
    }
    for (const unit of state.units) {
      if (unit.crossbow) stepCrossbow(state, unit, unit === controlled ? controlledCrossbowTime : dt);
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
      if (action.airOrigin && !action.airHitIds) {
        const origin = { ...action, ...action.airOrigin };
        const shape = unit.profile.airAttack.sweep;
        const targets = impactTargets(state, unit, origin, shape);
        action.airHitIds = new Set(targets.map(({ target }) => target.index));
        releases.push({ unit, action: origin, shape, targets });
      }
      if (action.charge) {
        const targets = chargeContacts(state, unit, action, riderPositions);
        if (targets.length) {
          action.struck = true;
          releases.push({ unit, action: { ...action, x: unit.x, y: unit.y }, shape: unit.profile.skill, targets });
        }
        if (action.left <= 0) unit.action = null;
        continue;
      }
      const mountedBowAttack = action.mounted && unit.profile === bowCommander && action.kind === 'attack';
      if (action.target !== undefined || (mountedBowAttack && action.left <= 1e-8)) {
        const locked = state.units[action.target];
        const target = locked?.hp > 0 ? locked : nearest(state, unit);
        if (target) {
          action.target = target.index;
          aimArrow(unit, target);
        } else if (mountedBowAttack) {
          Object.assign(action, { dx: unit.facing, dy: 0, facing: unit.facing });
        }
      }
      if (action.kind === 'skill' && unit.profile.skill.type === 'grapple' && !action.grabChecked &&
          action.windup - action.left + 1e-8 >= unit.profile.skill.grabAt) {
        catchForSlam(state, unit, action, unit.profile.skill);
      }
      if (action.left > 1e-8) continue;
      const shape = area(unit);
      if (shape.type === 'arrow') {
        looseArrow(state, unit, action, shape);
        if (action.shots && ++action.round < action.shots) {
          action.windup = action.interval;
          action.left += action.interval;
          continue;
        }
      } else if (shape.type === 'banner') applyBanner(state, unit, controlled);
      else if (shape.type === 'sword_wave') launchWave(state, unit, action, shape, action.airHitIds);
      else {
        let targets = impactTargets(state, unit, action, shape);
        if (shape.type === 'grapple') {
          const victim = state.units[action.grabbed];
          if (victim?.hp > 0 && grabber(state, victim) === unit) {
            targets = [{ target: victim, x: victim.x, y: victim.y, dx: action.dx, dy: 0, guarded: victim.guard > 0 }];
            delete victim.grabbedBy;
          } else targets = targets.filter(({ target }) => target.index === action.contactId);
        }
        if (unit.profile.ironCoat && action.attackStage === 1 && !targets.length) {
          action.missedShoulder = true;
          action.left += .18;
        }
        releases.push({ unit, action, shape, targets });
        const whiff = action.kind === 'skill' && !shape.wave && targets.length === 0;
        if (whiff) action.left += .18;
      }
      action.hit = true;
      action.left += action.recovery;
      if (!action.missedShoulder && action.attackStage > 0 && action.attackStage < attackList(unit).length) {
        unit.combo = { stage: action.attackStage + 1, left: action.left + COMBO_WINDOW,
          ...(action.mounted ? { mounted: true } : {}) };
      }
    }
    if (state.arrows?.length || state.waves.length ||
        releases.some(({ shape }) => shape.wave?.type === 'sword_wave' && !shape.waveDelay)) {
      state.projectilePositions = state.units.map(({ x, y }) => ({ x, y }));
    }
    for (const { unit, shape } of releases) {
      if (shape.type === 'lunge') move(unit, shape.endX - unit.x, shape.endY - unit.y);
    }
    for (const { unit, action, shape, targets } of releases) {
      const contacts = [];
      const damage = shape.damage ?? unit.profile.damage;
      const flourishing = action.kind === 'flourish';
      const knock = flourishing ? undefined : shape.knock ?? 115;
      for (const contact of targets) {
        const { target, x, y, dx, dy, guarded, parryable, flourishBlock, flourishBreak, blockedOnly,
          shieldBlock, damageScale = 1 } = contact;
        if (parryable && target.spearGuard) {
          startSpearCounter(state, target, unit, dx, dy);
          contacts.push({ target: target.index, x, y, dx, dy, amount: 0, guarded: true, parried: true });
          continue;
        }
        if (flourishBlock || blockedOnly) {
          contacts.push({ target: target.index, x, y, dx, dy, amount: 0, guarded: true, flourishBlock });
          continue;
        }
        const braced = target.profile.role === 'commander' && basicStrike(action) && shape.type !== 'sword_wave' &&
          (target.action?.attackStage || target.action?.aerial || target.action?.kind === 'skill');
        const unbalance = guarded && (shape.unbalance || shape.type === 'commander_sweep');
        const stagger = flourishBreak ? Math.max(.34, shape.stagger ?? 0) : braced || shieldBlock ? 0
          : unbalance ? (shape.unbalance ? .30 : .47) : shape.stagger ?? 0;
        const reaction = flourishing ? null : (guarded || shieldBlock) && !unbalance ? 'guard' : stagger > 0 ? 'stagger' : 'recoil';
        const drop = shape.slam && !guarded ? airHeight(target.reaction) : 0;
        const arrowScale = shape.type === 'arrow' && !shape.ignoreDefense ? target.profile.arrowDamageScale ?? 1 : 1;
        const structureScale = target.structure ? shape.structureScale ?? 1 : 1;
        const breakCrossbow = target.crossbow && shape.type !== 'arrow' && !lightAttack(action, shape) && distance(unit, target) < 150;
        const amount = hit(state, target, { source: unit, x, y, dx, dy, damage: damage * arrowScale * structureScale * damageScale,
          knock: braced ? 0 : shieldBlock ? knock * shape.shieldScale : knock, stagger, guarded, reaction, unbalance, breakCrossbow,
          ignoreDefense: shape.ignoreDefense });
        if (amount <= 0) continue;
        if (shape.lift && !ironActive(state, target) && (!guarded || unbalance) && !target.dummy && target.reaction) {
          target.reaction.lift = shape.lift * (unbalance ? .55 : 1);
          target.reaction.flight = unbalance ? .43 : shape.flight;
          if (shape.wave || shape.type === 'charge') target.reaction.tumble = true;
        }
        if (drop > 0 && target.reaction && !ironActive(state, target)) target.reaction.drop = drop;
        contacts.push({ target: target.index, x, y, dx, dy, amount, guarded: guarded || Boolean(shieldBlock), reaction });
      }
      const immediateWave = shape.wave?.type === 'sword_wave' && !shape.waveDelay;
      if (immediateWave) launchWave(state, unit, action, shape.wave, new Set(contacts.map(contact => contact.target)));
      const duration = shape.type === 'charge' ? shape.flight : shape.wave ? .57
        : action.kind === 'skill' ? .46 : action.attackStage >= 3 || action.aerial ? .30 : .24;
      state.effects.push({ type: 'impact', id: ++state.impactId, source: unit.index, kind: action.kind,
        weapon: unit.profile.weapon, attackStage: action.attackStage,
        hits: contacts.length, contacts, ...(action.mounted ? { mounted: true } : {}),
        ...(immediateWave ? { waveReleased: true } : {}),
        shape, x: action.x, y: action.y, dx: action.dx, dy: action.dy, life: duration, duration });
    }
  }

  function tick(unit, dt, depthInput, time, knockbackBodies) {
    if (unit.bannerBuff && unit.bannerBuff.until <= time) unit.bannerBuff = null;
    if (unit.flourish?.aiUntil <= time) unit.flourish = null;
    if (unit.spearGuard) unit.spearGuard.age += dt;
    if (unit.bannerCooldown > 0) unit.bannerCooldown = decay(unit.bannerCooldown, dt);
    if (unit.volleyCooldown > 0) unit.volleyCooldown = decay(unit.volleyCooldown, dt);
    if (unit.crossbowExit) {
      const exit = unit.crossbowExit;
      exit.left = decay(exit.left, dt);
      exit.weight = exit.left / exit.duration;
      if (!exit.left) unit.crossbowExit = null;
    }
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
      } else if (jump.retreatDirection) {
        const elapsed = Math.min(dt, jump.left);
        const { retreatSpeed, depthSpeed } = unit.profile.airAttack;
        const remaining = (jump.left - elapsed * .5) / jump.duration;
        const speed = retreatSpeed + 20 * (2 * remaining - 1);
        const { x, y } = unit;
        move(unit, jump.retreatDirection * speed * elapsed, (depthInput ?? jump.moveY) * depthSpeed * elapsed);
        unit.moving = unit.x !== x || unit.y !== y;
      } else if (jump.diveHeight !== undefined && (jump.vx || jump.vy)) {
        const start = 1 - jump.left / jump.duration;
        const end = Math.min(1, start + dt / jump.duration);
        // Integrate the carried velocity as it eases to zero on contact.
        const travel = jump.duration * (end - start - (end ** 4 - start ** 4) / 4);
        move(unit, jump.vx * travel, jump.vy * travel);
      }
      jump.left -= dt;
      if (jump.left <= 1e-8) unit.jump = null;
    }
    if (knockbackBodies && !unit.reaction?.lift && Math.hypot(unit.knockX, unit.knockY) * dt > .001) {
      const to = nextGroundPoint(unit, unit.x + unit.knockX * dt, unit.y + unit.knockY * dt);
      const contact = traffic.contactPoint(unit, to, knockbackBodies, { collides: bodyCollides, connected: bodyConnected }, false);
      commitPosition(unit, contact.to.x - unit.x, contact.to.y - unit.y);
    } else {
      move(unit, unit.knockX * dt, unit.knockY * dt);
    }
    unit.knockX *= Math.exp(-dt * 10);
    unit.knockY *= Math.exp(-dt * 10);
    const action = unit.action;
    if (!action || action.charge) return;
    // When recovery ends this frame, normal movement will run in decide.
    if (depthInput && !unit.profile.volley && action.attackStage && !action.mounted && unit.stagger <= 0 && (!action.hit || action.left > dt)) {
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

  function requestWalk(unit, dx, dy, goal, dash = false) {
    const length = Math.hypot(dx, dy);
    if (length < .001) return;
    const request = walkingRequests.get(unit);
    if (request) {
      Object.assign(request, { step: { x: dx, y: dy }, length, goal, dash });
      return;
    }
    const { x, y } = unit;
    move(unit, dx, dy);
    unit.moving = Math.hypot(unit.x - x, unit.y - y) > .001;
  }

  function walk(unit, dx, dy, speed, dt, goal) {
    const length = Math.hypot(dx, dy);
    if (!length) return;
    if (!unit.flourish && !unit.crossbow) face(unit, dx, dy);
    const step = speed * moveBonus(unit) * dt / Math.max(1, length);
    requestWalk(unit, dx * step, dy * step, goal);
  }

  function mountedHorizontalInput(unit, x) {
    return unit.action?.mounted && x * unit.facing < 0 ? 0 : x;
  }

  function ride(unit, input, dt) {
    if (unit.hp <= 0 || unit.stagger > 0) return;
    const x = input.x || 0;
    const steering = unit.profile === bowCommander ? x : mountedHorizontalInput(unit, x);
    walk(unit, steering, input.y || 0, unit.profile.speed * MOUNT_SPEED_SCALE, dt);
  }

  function gallop(unit, speed, dt) {
    const { x, y, dx, dy } = unit;
    const distance = speed * moveBonus(unit) * dt;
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
    const speed = unit.profile.speed * .46 * moveBonus(unit);
    const dx = tangentX * unit.circleSide - retreat * direction.x;
    const dy = tangentY * unit.circleSide - retreat * direction.y;
    const stride = speed * dt / Math.max(1, Math.hypot(dx, dy));
    const { x, y } = unit;
    move(unit, dx * stride, dy * stride);
    unit.moving = unit.x !== x || unit.y !== y;
    face(unit, direction.x, direction.y);
  }

  function followObjective(unit, goal, dt, moveScale = .73) {
    const x = goal.x - unit.x;
    const y = goal.y - unit.y;
    if (Math.hypot(x, y) > 7) walk(unit, x, y, unit.profile.speed * moveScale, dt, goal);
  }

  function tryAiBackLeap(state, unit, target, facing) {
    if (target.structure || target.profile.weapon === 'bow' || target.crossbow ||
        (unit.aiBackLeapReady ?? 0) > state.time) return false;
    const { retreatDuration, retreatSpeed, recovery, depthSpeed } = unit.profile.airAttack;
    const depth = Math.sign(unit.y - target.y);
    const landing = nextGroundPoint(unit, unit.x - facing * retreatSpeed * retreatDuration,
      unit.y + depth * depthSpeed * retreatDuration);
    if (Math.abs(landing.x - unit.x) < 70) return false;
    const direction = { x: facing, y: depth };
    if (!startAction(state, unit, 'jump', direction)) return false;
    startAction(state, unit, 'attack', direction);
    unit.aiBackLeapReady = state.time + 2.6;
    unit.aiCrossbowReady = Math.min(unit.aiCrossbowReady ?? state.time, state.time + retreatDuration + recovery);
    return true;
  }

  function decideCommander(state, unit, target, dt, activeUnits) {
    const range = target ? distance(unit, target) : Infinity;
    const facing = Math.sign((target?.x ?? unit.x) - unit.x) || unit.facing;
    const { profile } = unit;
    const closeRange = profile.crossbow ? TACTICIAN_CLOSE_RANGE : 150;
    if (unit.retreating) {
      const retreat = frontier.commanderRetreat(state, unit, activeUnits);
      if (retreat.arrived) {
        if (unit.flash <= 0) startBandage(state, unit);
      } else {
        if (profile.crossbow && range < closeRange && (retreat.goal.x - unit.x) * facing < -30 &&
            tryAiBackLeap(state, unit, target, facing)) return true;
        followObjective(unit, retreat.goal, dt, unit.medicine.bandageLeft > 0 ? BANDAGE_MOVE_SCALE : 1);
      }
      return true;
    }
    if (unit.flourish) return true;
    const alliesNearby = activeUnits.some(ally => ally !== unit && ally.side === unit.side && !ally.structure &&
      distance(unit, ally) <= 400);
    const urgent = state.frontier?.armies[unit.side].criticalThreat;
    if (urgent && range >= closeRange && distance(unit, frontier.roadNodes[urgent.node]) > 410) {
      stopCrossbow(unit);
      followObjective(unit, frontier.commanderObjective(state, unit, activeUnits), dt);
      return true;
    }
    if (profile.banner && !unit.crossbow && range >= closeRange && alliesNearby && startAction(state, unit, 'banner')) return true;
    const arrow = profile.flourish && state.arrows?.find(shot => state.units[shot.source].side !== unit.side && !shot.shape.heavy &&
      distance(unit, shot) < 218 && (unit.x - shot.x) * shot.dx + (unit.y - shot.y) * shot.dy > 0 &&
      Math.abs((unit.y - shot.y) * shot.dx - (unit.x - shot.x) * shot.dy) < 44);
    if (arrow && (unit.aiFlourishReady ?? 0) <= state.time && canUseStance(state, unit)) {
      startAiFlourish(state, unit, -Math.sign(arrow.dx));
      return true;
    }
    if (state.frontier && (!target || (!alliesNearby && range >= closeRange))) {
      stopCrossbow(unit);
      followObjective(unit, frontier.commanderObjective(state, unit, activeUnits), dt);
      return true;
    }
    if (!target) return false;

    const x = target.x - unit.x;
    const y = target.y - unit.y;
    const inReach = shape => contains(shape, { dx: facing }, x, y);
    if (profile.volley) {
      const aim = { dx: facing, dy: 0 };
      const input = { x: facing };
      if (unit.combo && range <= profile.attacks[unit.combo.stage - 1].shape.range * .89 &&
          startAction(state, unit, 'attack', input)) return true;
      if (inReach(profile.skill) && range <= arrowRange(unit, aim, profile.skill.range) &&
          startAction(state, unit, 'skill', input)) return true;
      if (range < profile.volley.range * .72 && Math.abs(y) < 22 + Math.abs(x) * .18 &&
          startAction(state, unit, 'volley', input)) return true;
      if (range < 155 && target.profile.weapon !== 'bow') {
        const direction = { x: -x / (range || 1), y: -y / (range || 1) };
        const room = nextGroundPoint(unit, unit.x + direction.x * 125, unit.y + direction.y * 125);
        if (distance(unit, room) >= 85 && startAction(state, unit, 'dash', direction)) return true;
      }
      return false;
    }
    if (profile.ironCoat) {
      if (!target.structure && (range <= 125 || (range <= 210 && target.action && !target.action.hit))) startIron(state, unit);
      if (!target.structure && inReach(profile.skill) && startAction(state, unit, 'skill', { x: facing })) return true;
      return false;
    }
    if (profile.crossbow) {
      if (unit.crossbow) {
        if (range < closeRange || range > profile.crossbow.range) stopCrossbow(unit);
        else {
          const pace = range < 230 ? -1 : range > 320 ? .55 : 0;
          walk(unit, pace * x / range, pace * y / range, profile.speed * profile.crossbow.moveScale, dt);
          return true;
        }
      }
      if (range < closeRange) {
        const pressured = unit.skillCooldown > 0 || (target.action?.kind === 'skill' && !target.action.hit) ||
          activeUnits.some(foe => foe !== target && foe.side !== unit.side && !foe.structure &&
            foe.profile.weapon !== 'bow' && distance(unit, foe) < closeRange);
        if (pressured && tryAiBackLeap(state, unit, target, facing)) return true;
        if (inReach(profile.skill) && startAction(state, unit, 'skill', { x: facing })) return true;
      }
      if (alliesNearby && startAction(state, unit, 'banner')) return true;
      if (range >= 195 && range <= 410 && (unit.aiCrossbowReady ?? 0) <= state.time &&
          canUseStance(state, unit) && crossbowTarget(state, unit, facing, activeUnits)) {
        face(unit, facing, 0);
        startCrossbow(state, unit, range > 320 ? 4 : range > 260 ? 3 : 2);
        return true;
      }
      if (range >= closeRange && range < 230 && !target.structure) {
        walk(unit, -x, -y, profile.speed * .90, dt);
        face(unit, facing, 0);
        return true;
      }
      return false;
    }

    const crowded = activeUnits.filter(foe => foe.side !== unit.side && !foe.structure && distance(unit, foe) <= 190).length > 1;
    if ((crowded || state.mode === 'duel') && inReach(profile.skill) &&
        startAction(state, unit, 'skill', { x: facing })) return true;
    if (crowded && unit.aiPause <= .15 && (unit.aiFlourishReady ?? 0) <= state.time && canUseStance(state, unit)) {
      startAiFlourish(state, unit, facing);
      return true;
    }
    return false;
  }

  function startAiFlourish(state, unit, facing) {
    prepareStance(state, unit);
    face(unit, facing, 0);
    unit.flourish = { phase: 0, aiUntil: state.time + .53 };
    unit.aiFlourishReady = state.time + 5.4;
  }

  function meleeApproach(state, unit, target, attack, activeUnits, dt) {
    if (!state.frontier || target.structure || unit.profile.weapon === 'bow' || unit.profile.role === 'commander' ||
        attack.autoAim || distance(unit, target) > attack.range + BODY_GAP * 2) return false;
    const reach = Math.max(BODY_GAP + 4, attack.range * .76);
    const allies = activeUnits.filter(ally => ally !== unit && !ally.structure && ally.side === unit.side &&
      distance(target, ally) < reach + BODY_GAP * 2);
    if (!allies.length) return false;
    const remembered = meleeStations.get(unit);
    const dx = unit.x - target.x;
    const dy = unit.y - target.y;
    const flank = Math.sign(dx) || -unit.facing;
    const side = Math.sign(dy) || unit.circleSide;
    const depths = [reach, Math.max(BODY_GAP + 4, reach - 35)];
    const choices = depths.flatMap(depth => {
      const width = Math.min(attack.width ?? depth * .5, depth * .58);
      return [0, .88 * side, -.88 * side, .46 * side, -.46 * side]
        .map(offset => ({ x: flank * depth, y: width * offset }));
    });
    if (remembered?.target === target) choices.unshift(remembered.offset);
    const reserved = allies.map(ally => {
      const station = meleeStations.get(ally);
      return station?.target === target && state.time < station.until
        ? { x: target.x + station.offset.x, y: target.y + station.offset.y } : null;
    });
    let goal = null;
    let next = null;
    for (const offset of choices) {
      const point = { x: target.x + offset.x, y: target.y + offset.y };
      if (!contains(attack, { dx: -Math.sign(offset.x) }, -offset.x, -offset.y) ||
          allies.some((ally, i) => distance(ally, point) < BODY_GAP - 1 || reserved[i] && distance(reserved[i], point) < BODY_GAP - 1) ||
          distance(nextGroundPoint(unit, point.x, point.y, false), point) > .001 ||
          !frontier.canFight(point, target, unit, target)) continue;
      if (goal && distance(unit, goal) <= distance(unit, point) + 8) continue;
      goal = point;
      next = offset;
      if (next === remembered?.offset) break;
    }
    if (goal) {
      meleeStations.set(unit, { target, offset: next, until: state.time + .65 });
      followObjective(unit, goal, dt);
      return true;
    }
    meleeStations.delete(unit);
    // Move into the rear of the line before waiting for an attack position.
    return distance(unit, target) <= reach + BODY_GAP * 1.35;
  }

  function decide(state, unit, input, dt, positions, activeUnits, chargingRiders) {
    if (unit.captureSalute && (unit.action || unit.reaction || unit.stagger > 0 || unit.guard > 0 || unit.dash > 0 ||
        state.time >= unit.captureSalute.until || unit === player(state))) unit.captureSalute = null;
    if (grabber(state, unit) || unit.profile.role === 'cavalry' || unit.dummy || unit.structure || unit.hp <= 0) return;
    const controlled = unit === player(state) && !input.auto;
    if (chargingRiders && !controlled && frontierCavalryAI.brace(state, unit, dt, chargingRiders)) return;
    if (state.frontier && unit.profile.role === 'commander' && !controlled) {
      unit.retreating = unit.hp < unit.maxHp * (unit.retreating ? AI_RETURN_HP : AI_RETREAT_HP);
      if (unit.retreating) {
        unit.flourish = null;
        stopCrossbow(unit);
      }
    }
    if (controlled && unit.action?.kind === 'banner' && unit.stagger <= 0) {
      walk(unit, input.x || 0, input.y || 0, unit.profile.speed * unit.profile.banner.moveScale, dt);
      return;
    }
    if (controlled && unit.profile.volley && unit.action && !unit.action.mounted && unit.stagger <= 0) {
      const { kind, hit } = unit.action;
      const pace = kind === 'attack' ? hit ? 1 : unit.profile.attacks[0].moveScale
        : kind === 'skill' && !hit ? unit.profile.skill.moveScale : 0;
      if (pace) {
        walk(unit, input.x || 0, input.y || 0, unit.profile.speed * pace * (unit.jump ? JUMP_MOVE_SCALE : 1), dt);
        return;
      }
    }
    if (unit.action || unit.stagger > 0 || unit.spearGuard) return;
    if (unit.dash > 0) {
      const duration = Math.min(dt, unit.dash);
      const travel = (unit.profile.dashSpeed ?? DASH_SPEED) * moveBonus(unit) * duration;
      requestWalk(unit, unit.dx * travel, unit.dy * travel, null, true);
      unit.dash -= duration;
      return;
    }
    if (controlled) {
      if (state.frontier) unit.guardPost = null;
      const x = input.x || 0;
      const y = input.y || 0;
      if (isMounted(state, unit)) {
        if (input.attack) startAction(state, unit, 'attack', input);
        return;
      }
      if (unit.flourish || unit.crossbow) {
        walk(unit, x, y, unit.profile.speed * (unit.crossbow ? unit.profile.crossbow : unit.profile.flourish).moveScale, dt);
        return;
      }
      if (unit.jump) {
        unit.jump.moveX = x;
        unit.jump.moveY = y;
      }
      const moveScale = unit.jump ? JUMP_MOVE_SCALE : unit.medicine?.bandageLeft > 0 ? BANDAGE_MOVE_SCALE : 1;
      walk(unit, x, y, unit.profile.speed * moveScale, dt);
      if (input.attack && (!unit.jump || unit.profile.crossbow || unit.profile.volley)) startAction(state, unit, 'attack', input);
      return;
    }
    if (unit.jump) return;
    const target = nearest(state, unit, positions, activeUnits);
    if (meleeStations.get(unit)?.target !== target) meleeStations.delete(unit);
    const commanderAI = unit.profile.role === 'commander';
    if (commanderAI && decideCommander(state, unit, target, dt, activeUnits)) return;
    if (unit.combo && (unit.profile.role === 'warrior' || unit.profile.role === 'tank' ||
        (commanderAI && target && distance(unit, target) < 185))) {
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
      if (state.frontier) followObjective(unit, frontier.objective(state, unit), dt);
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
    if (!commanderAI && range <= skill.range * .84 && contains(skill, aim, x, y) &&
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
    if (meleeApproach(state, unit, target, attack, activeUnits, dt)) return;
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

  function clearCavalryPaths(paths, units, commander, ops) {
    const neighbors = ops && traffic.neighborhood(units.filter(unit => !unit.structure && unit.hp > 0));
    for (const [rider, { x, y, dx, dy, reach }] of paths) {
      if (rider.hp <= 0) continue;
      const nx = -dy;
      const ny = dx;
      for (const ally of units) {
        if (ally === commander || ally.side !== rider.side || ally.hp <= 0 || ally.structure || ally.dummy || paths.has(ally)) continue;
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
          const target = nextGroundPoint(ally, ally.x + nx * offset, ally.y + ny * offset, false);
          return neighbors ? traffic.contactPoint(ally, target, neighbors, ops, false, ally, rider).to : target;
        };
        let point = sidestep(side);
        const room = space(point);
        if (room < clearance - .001) {
          const other = sidestep(-side);
          if (space(other) > room) point = other;
        }
        if (neighbors) neighbors.move(ally, point, commitPosition);
        else move(ally, point.x - ally.x, point.y - ally.y);
      }
      if (neighbors && rider.cavalryRun?.stage !== 'charge') {
        const start = { x, y };
        const safe = traffic.contactPoint(rider, rider, neighbors, ops, false, start).to;
        if (distance(safe, rider) > .001) {
          neighbors.move(rider, safe, commitPosition);
          rider.moving = distance(start, rider) > .001;
          if (rider.cavalryRun) rider.cavalryRun.speed *= distance(start, rider) / (reach - CAVALRY_NOSE);
        }
      }
    }
  }

  function clearCommanderSpace(commander, units, start, ops) {
    const travelX = commander.x - start.x;
    const travelY = commander.y - start.y;
    const stride = Math.hypot(travelX, travelY);
    const neighbors = traffic.neighborhood(units);
    for (const ally of units) {
      if (ally === commander || ally.side !== commander.side || ally.dummy) continue;
      const x = ally.x - commander.x;
      const y = ally.y - commander.y;
      const range = Math.hypot(x, y);
      if (range >= BODY_GAP || !bodyCollides(commander, ally) || !bodyConnected(commander, ally)) continue;

      const outwardX = range > .001 ? x / range : 1;
      const outwardY = range > .001 ? y / range : 0;
      const nx = stride > .001 ? -travelY / stride : outwardX;
      const ny = stride > .001 ? travelX / stride : outwardY;
      const across = x * nx + y * ny;
      // Clear the player's line of travel, using the other side when terrain blocks the push.
      const edge = Math.sqrt(BODY_GAP ** 2 - range ** 2 + across ** 2) * (Math.sign(across) || 1);
      const push = BODY_GAP - range;
      const choices = [(edge - across), (-edge - across)]
        .map(offset => nextGroundPoint(ally, ally.x + nx * offset, ally.y + ny * offset, false));
      choices.push(nextGroundPoint(ally, ally.x + outwardX * push, ally.y + outwardY * push, false));
      const open = choices.map(target => traffic.contactPoint(ally, target, neighbors, ops, false, ally, commander).to);
      let point = open.find(target => distance(commander, target) >= BODY_GAP - .001);
      // In a packed friendly column the immediate neighbor may pass the pressure sideways.
      point ??= choices.find(target => distance(commander, target) >= BODY_GAP - .001);
      point ??= open.reduce((best, target) => distance(commander, target) > distance(commander, best) ? target : best, ally);
      neighbors.move(ally, point, commitPosition);
    }
    if (stride < .001) return;
    const overlapping = neighbors.around(commander).some(ally => ally !== commander && !ally.dummy &&
      ally.side === commander.side && bodyCollides(commander, ally) && bodyConnected(commander, ally) &&
      distance(commander, ally) < BODY_GAP - .001);
    if (overlapping) {
      const safe = traffic.contactPoint(commander, commander, neighbors, ops, false, start).to;
      move(commander, safe.x - commander.x, safe.y - commander.y);
      commander.moving = distance(start, commander) > .001;
    }
  }

  const bodyHeight = unit => Math.max(jumpHeight(unit.jump), airHeight(unit.reaction));
  const bodyCollides = (a, b) => a.hp > 0 && b.hp > 0 && a.cavalryRun?.stage !== 'charge' &&
    b.cavalryRun?.stage !== 'charge' && Math.abs(bodyHeight(a) - bodyHeight(b)) <= BODY_HEIGHT_CLEARANCE;
  const bodyConnected = (a, b) => !a.field.frontier || frontier.canFight(a, b, a, b);

  function separate(units, riderPaths, ops, neighbors) {
    for (const a of units) {
      for (const b of neighbors.around(a)) {
        if (b.index <= a.index) continue;
        const x = b.x - a.x;
        const y = b.y - a.y;
        if (x * x + y * y >= (BODY_GAP - .001) ** 2 || !bodyCollides(a, b) || !bodyConnected(a, b)) continue;
        const range = Math.hypot(x, y);
        if (a.side === b.side && (ops.priority.has(a) || ops.priority.has(b) || riderPaths?.has(a) || riderPaths?.has(b))) continue;
        let share = .5;
        if (a.dummy || b.dummy) share = a.dummy ? 0 : 1;
        else if (a.side === b.side && a.moving !== b.moving) share = a.moving ? .8 : .2;
        const overlap = BODY_GAP - range;
        const nx = range > .001 ? x / range : 1;
        const ny = range > .001 ? y / range : 0;
        const room = (unit, amount) => {
          const point = ops.ground(unit, { x: unit.x + nx * amount, y: unit.y + ny * amount }, false);
          return traffic.contactPoint(unit, point, neighbors, ops, false).to;
        };
        const toA = room(a, -overlap * share);
        const toB = room(b, overlap * (1 - share));
        neighbors.move(a, toA, commitPosition);
        neighbors.move(b, toB, commitPosition);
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
    const playerStart = !input.auto && { x: controlled.x, y: controlled.y };
    state.time += dt;
    const flourishHeld = !input.auto && input.flourish;
    const spearGuardHeld = !input.auto && controlled.profile.spearCounter && input.spearGuard;
    if (!input.auto && !flourishHeld) setFlourish(state, false);
    if (!spearGuardHeld) setSpearGuard(state, false);
    if (!input.auto) turn(state, input.x);
    for (const effect of state.effects) effect.life -= dt;
    state.effects = state.effects.filter(effect => effect.life > 0);
    const rideTime = controlled?.jump?.mounted ? Math.max(0, dt - controlled.jump.left) : dt;
    const riders = state.mode === 'duel' ? state.units.filter(unit => unit.profile === cavalry)
      .map(unit => ({ unit, time: Math.max(0, dt - (unit.jump?.left ?? 0)) })) : [];
    const depthInput = !input.auto && controlled.profile.role === 'commander' ? Math.sign(input.y || 0) : undefined;
    const knockbackBodies = state.frontier && state.units.some(unit => unit.hp > 0 && Math.hypot(unit.knockX, unit.knockY) * dt > .001)
      ? traffic.neighborhood(state.units.filter(unit => unit.hp > 0 && !unit.structure)) : null;
    for (const unit of state.units) {
      unit.moving = false;
      if (unit.ironUntil && !ironActive(state, unit)) {
        unit.ironUntil = 0;
        if (unit.hp > 0) state.effects.push({ type: 'cue', cue: 'iron-off', source: unit.index,
          id: ++state.cueId, x: unit.x, y: unit.y, life: .16, duration: .16 });
      }
      if (unit.grabbedBy !== undefined && !grabber(state, unit)) delete unit.grabbedBy;
      if (unit.hp > 0) {
        const from = knockbackBodies && { x: unit.x, y: unit.y };
        tick(unit, dt, unit === controlled ? depthInput : undefined, state.time, knockbackBodies);
        if (knockbackBodies && !unit.structure) knockbackBodies.refresh(unit, from);
      }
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
    if (spearGuardHeld) setSpearGuard(state, true);
    else if (flourishHeld) setFlourish(state, true);
    const crossbowTime = !input.auto && controlled.profile.crossbow ? stepTacticianInput(state, controlled, dt, input) : dt;
    resolveReadyActions(state, dt, riderPositions, input.auto ? null : controlled, crossbowTime);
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
      state.waves.length = 0;
      for (const unit of state.units) {
        stopCrossbow(unit);
        cancelTreatment(unit);
      }
      return;
    }
    if (state.frontier) for (const { side } of state.arena.camps) {
      releaseRecruits(state, state.frontier.armies[side]);
      reinforce(state, side, true);
    }
    if (controlled?.hp === 0 && (allies > 0 || state.frontier)) {
      select(state, state.units.findIndex(unit => unit.side === 'ally' && unit.hp > 0 && !unit.structure && !unit.cavalryRun));
    }
    const buffered = state.buffered;
    if (buffered) {
      const unit = player(state);
      if (input.auto || buffered.until < state.time || buffered.index !== unit.index || unit.stagger > 0) {
        clearInput(state);
      } else if (!unit.action && !unit.dash && (!buffered.waitForCooldown || unit.attackCooldown <= 0)) {
        clearInput(state);
        if (startAction(state, unit, buffered.kind, buffered.kind === 'dash' ? buffered : input) && buffered.followAttack) {
          startAction(state, unit, 'attack', input);
        }
      }
    }
    const positions = state.units.map(({ x, y }) => ({ x, y }));
    const activeUnits = state.units.filter(unit => unit.hp > 0);
    const activeActors = activeUnits.filter(unit => !unit.structure);
    const selected = input.auto ? null : player(state);
    const playerCommander = selected?.profile.role === 'commander' ? selected : null;
    const priority = new Set();
    if (playerCommander) priority.add(playerCommander);
    const requests = new Map();
    for (const unit of activeActors) {
      const request = {};
      walkingRequests.set(unit, request);
      try {
        decide(state, unit, input, dt, positions, activeUnits, chargingRiders);
      } finally {
        walkingRequests.delete(unit);
      }
      if (request.step) {
        requests.set(unit, request);
        const camp = unit.camp;
        if (state.frontier && camp && unit.profile.role === 'commander' && !unit.retreating &&
            camp.facing * request.step.x > 0 && camp.facing * (unit.x - camp.x) < 120 && distance(unit, camp) < 420) {
          priority.add(unit);
        }
      }
    }
    const ground = (unit, point, slide, from = unit) => nextGroundPoint(unit, point.x, point.y, slide, from);
    const trafficOps = { move: commitPosition, ground, time: state.time, priority, controlled: selected,
      collides: bodyCollides, connected: bodyConnected,
      reaches: (unit, from, to) => distance(ground(unit, to, false, from), to) <= .001 };
    const neighbors = traffic.resolve(state, activeActors, requests, trafficOps);
    separate(activeActors, riderPaths, trafficOps, neighbors);
    if (riderPaths?.size) clearCavalryPaths(riderPaths, activeActors, playerCommander, trafficOps);
    for (const commander of priority) {
      const start = commander === controlled && playerStart ? playerStart : positions[commander.index];
      clearCommanderSpace(commander, activeActors, start, trafficOps);
    }
    if (state.frontier) {
      for (const unit of activeActors) {
        if (!unit.medicine) continue;
        const station = unit === player(state) && !input.auto ? state.arena.aidStation
          : unit.retreating ? frontier.commanderAidStation(unit) : null;
        stepMedicine(state, unit, dt, station);
      }
    }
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
      if (unit.hp > 0) tick(unit, dt, 0, state.time);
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
    const amount = hit(state, target, { source, x: target.x, y: target.y, dx: contactX, dy: contactY,
      damage, knock: stopped ? 510 : launched ? 680 : guarded ? 0 : 135, guarded,
      stagger: launched ? .63 : stopped ? .47 : 0,
      reaction: guarded ? 'guard' : launched || stopped ? 'stagger' : 'recoil' });
    const lift = launched ? 57 : 0;
    if (launched && target.reaction && !ironActive(state, target)) Object.assign(target.reaction, { lift, flight: .54, tumble: true });
    const duration = .68;
    state.effects.push({ type: 'impact', id: ++state.impactId, source: source.index,
      kind: 'skill', weapon: source.profile.weapon, shape: { type: 'charge', lift },
      x: target.x, y: target.y, dx: contactX, dy: contactY, life: duration, duration, hits: amount > 0 ? 1 : 0,
      ...(drill ? { drillOutcome: outcome } : { cavalryOutcome: outcome }),
      contacts: [{ target: target.index, x: target.x, y: target.y, amount, guarded, dx: contactX, dy: contactY }] });
  }

  const api = { WIDTH, HEIGHT, FIELD, DASH_COOLDOWN, HOLD_THRESHOLD, commanders, create, begin, select, player, count, area, airHeight, jumpHeight,
    BANDAGE_TIME, CAMP_TREATMENT_DELAY, canBandage, bandage, canIron, ironActive, grabHeight, act, turn, setFlourish, setSpearGuard, clearInput,
    reinforce, isMounted, canMount, toggleMount, hasBannerBuff, drillOrder: chargeDrill.order, step };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.CommanderSkirmish = api;
})();
