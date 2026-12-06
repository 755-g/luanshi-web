(() => {
  'use strict';

  const IRON_CAP = 1800;
  const MEAT_CAP = 120;
  const MEAL_STOCK_CAP = 24;
  const EQUIP_STOCK_CAP = 24;
  const QUEUES = ['smithQueue', 'kitchenQueue', 'workshopQueue'];
  const ORDER_LIMIT = 99;
  const AI_ORDER_LIMIT = 3;
  const AI_HUNTER_GRAIN = 23;
  const COMMANDER_RELICS = Object.freeze({
    boots: { name: '灵步战靴', price: 22, tag: '手感 · 属性', detail: '步战移速 +6%，攻招中可转向并以 66% 步速垫步', speed: .06 },
    pendant: { name: '寻隙灵佩', price: 24, tag: '手感', detail: '手动普攻校准 145 距离内的近敌，自动贴近至多 26' },
    shock: { name: '震锋重匣', price: 28, tag: '手感', detail: '普攻判定放宽 18，命中或落矢处震荡半径 54，造成 35% 伤害' },
    mirror: { commander: 'vanguard', name: '精钢护心镜', price: 25, tag: '属性', detail: '生命 +240，来自普通兵与猎户的伤害 −14%', health: 240 },
    tide: { commander: 'vanguard', name: '叠浪枪诀', price: 35, tag: '触发', detail: '连招命中、枪花拨箭叠锐气，至多 4 层，满层击杀回 3% 生命' },
    thunder: { commander: 'vanguard', name: '双破惊雷卷', price: 52, tag: '质变', detail: '横扫千军两层充能，每层 9 秒，连放间隙 0.35 秒' },
    dragon: { commander: 'vanguard', name: '照夜龙驹鞍', price: 44, tag: '机动', detail: '战马生命 +280、马速 +95，24 秒复活，马战技能伤害 +12%',
      mount: { health: 280, speed: 95, revivesSeconds: 24, skillDamage: .12 } },
    silk: { commander: 'tactician', name: '云纹内甲', price: 24, tag: '属性', detail: '生命 +210，技能与扬旗冷却 −10%，剑招伤害 +10%', health: 210 },
    returnSword: { commander: 'tactician', name: '游剑归心诀', price: 35, tag: '触发', detail: '手弩命中主将或三段末击获得剑意护体，击杀敌兵减 1.2 秒长虹冷却' },
    sunSword: { commander: 'tactician', name: '青鸿贯日剑匣', price: 52, tag: '质变', detail: '前两剑附 30 伤短剑气，扬旗后双剑风，手弩发射双矢' },
    blink: { commander: 'tactician', name: '缩地成寸符', price: 44, tag: '机动', detail: '步战闪避穿阵 255、冷却 1.9 秒并留 32 伤剑风，战马移速 +55',
      mount: { speed: 55 } },
    string: { commander: 'bowmaster', name: '百步穿杨弦', price: 24, tag: '属性', detail: '生命 +200，射招前后摇 −10%，箭速 +15%', health: 200 },
    quiver: { commander: 'bowmaster', name: '猎风箭囊', price: 36, tag: '触发', detail: '翻滚后 2 秒穿刺 +25%、移速 +18%，交替命中叠伤，至多 5 层' },
    sunset: { commander: 'bowmaster', name: '落日连珠谱', price: 52, tag: '质变', detail: '四轮各六箭，可半速走射。贯阵箭穿盾保留 80% 伤害，击杀返还 35% 冷却' },
    swift: { commander: 'bowmaster', name: '汗血轻蹄镫', price: 44, tag: '机动', detail: '战马生命 +120、马速 +130，28 秒复活，骑射保持全速',
      mount: { health: 120, speed: 130, revivesSeconds: 28, mobileShot: true } },
  });

  const relicsFor = unit => unit?.profile.commanderKey
    ? Object.entries(COMMANDER_RELICS).filter(([, spec]) => !spec.commander || spec.commander === unit.profile.commanderKey)
    : [];
  const hasRelic = (unit, key) => unit?.profile.role === 'commander' && unit.frontierArmy?.commanderRelics?.[key] === true;

  function canBuyRelic(state, side, key) {
    const army = operatingArmy(state, side);
    const commander = state.units[army?.commander];
    const spec = Object.hasOwn(COMMANDER_RELICS, key) ? COMMANDER_RELICS[key] : null;
    return Boolean(spec && commander?.hp > 0 && !army.commanderRelics[key] && army.iron >= spec.price &&
      (!spec.commander || spec.commander === commander.profile.commanderKey));
  }

  function buyRelic(state, side, key) {
    if (!canBuyRelic(state, side, key)) return false;
    const army = state.frontier.armies[side];
    const unit = state.units[army.commander];
    const spec = COMMANDER_RELICS[key];
    army.iron -= spec.price;
    army.commanderRelics[key] = true;
    if (spec.health) {
      unit.maxHp += spec.health;
      unit.hp += spec.health;
    }
    if (key === 'thunder') {
      unit.sweepCharges = 2;
      unit.sweepRechargeAt = null;
      unit.skillCooldown = 0;
    }
    const horse = state.frontier.horses?.[side];
    if (horse && spec.mount) {
      const { health = 0, speed, revivesSeconds, skillDamage = 0, mobileShot = false } = spec.mount;
      horse.maxHp += health;
      if (horse.hp > 0) horse.hp += health;
      horse.mountRelicBonus = speed;
      horse.mountSkillDamage = skillDamage;
      horse.mobileShot = mobileShot;
      if (revivesSeconds) {
        horse.revivesSeconds = revivesSeconds;
        if (horse.hp === 0) horse.reviveAt = Math.min(horse.reviveAt, horse.fallenAt + revivesSeconds);
      }
    }
    return true;
  }
  const BEAST_BUFF_TIME = 35;
  const WILD_MEMORY = 7;
  const HUNTER_RECOVERY_DELAY = 2.75;
  const HUNTER_RECOVERY = .09;
  const BEASTS = Object.freeze({
    wolf: { name: '青狼', buff: '狼奔突袭', mark: '狼', color: '#9ac8a2', hp: 460, speed: 277, damage: 57, knock: 75,
      reach: 73, interval: .96, respawn: 35, meat: [4, 16] },
    boar: { name: '獠牙野豕', buff: '野豕狂冲', mark: '豕', color: '#d3a170', hp: 650, speed: 229, damage: 79, knock: 175,
      reach: 80, interval: 1.38, respawn: 38, meat: [6, 20] },
    bear: { name: '铁背黑熊', buff: '熊罴重护', mark: '熊', color: '#b2c1d2', hp: 1050, speed: 185, damage: 96, knock: 210,
      reach: 94, interval: 1.55, respawn: 43, meat: [7, 24] },
    tiger: { name: '斑斓猛虎', buff: '虎啸破阵', mark: '虎', color: '#ecc47d', hp: 925, speed: 255, damage: 103, knock: 165,
      reach: 94, interval: 1.27, respawn: 45, meat: [8, 28] },
  });
  const MEALS = Object.freeze({
    roast: { name: '炙烤肉', mark: '炙', meat: 18, portions: 6, duration: 4, color: '#e9a15b',
      health: .18, speed: .12, detail: '最大生命 +18%，移速 +12%' },
    broth: { name: '滋补骨汤', mark: '羹', meat: 22, portions: 5, duration: 4.5, color: '#a9d5b7',
      regeneration: .022, detail: '每秒恢复 2.2% 最大生命' },
    revive: { name: '长生饺', mark: '生', meat: 36, portions: 3, duration: 6, color: '#ecd69c',
      detail: '免死一次，恢复 40% 最大生命并震退周敌' },
    tiger: { name: '虎魄狂饮', mark: '虎', meat: 26, portions: 4, duration: 5.2, color: '#eca765',
      detail: '小技能冷却 −25%，普攻出手后 2 秒移速 +12%、攻速 +8%' },
  });
  const WEAPONS = Object.freeze({
    blade: { name: '百炼重锋', iron: 14, portions: 5, duration: 5, color: '#e4b879',
      damage: .12, detail: '伤害 +12%。普攻命中后每层额外 +4% 伤害与攻速，最多 5 层，2.5 秒无命中清空' },
    blood: { name: '饮血战刃', iron: 18, portions: 4, duration: 5.5, color: '#e9a087',
      damage: .08, detail: '伤害 +8%。对单位实际伤害的 16% 转化为生命，击杀重置小技能或猎户普攻' },
    pierce: { name: '破甲重镝', iron: 20, portions: 4, duration: 5.5, color: '#e3ce9a',
      detail: '削弱敌方格挡和减伤，对刀盾兵、主寨和边关伤害 +22%' },
  });
  const ARMORS = Object.freeze({
    heavy: { name: '玄铁重铠', iron: 16, portions: 5, duration: 5, color: '#adc4ca',
      health: .15, defense: .12, detail: '最大生命 +15%，承伤降低 12%' },
    light: { name: '踏风轻甲', iron: 14, portions: 5, duration: 5, color: '#a5cbb7',
      speed: .10, detail: '移速 +10%，18% 几率闪避普通近战与箭矢' },
    heart: { name: '百战护心甲', iron: 20, portions: 4, duration: 6, color: '#c6bce4',
      health: .10, detail: '最大生命 +10%。受重击后 1.5 秒减伤 25%，冷却 6 秒。脱战 3 秒后每秒回血 2.5%' },
  });
  const BUILDINGS = Object.freeze({ smith: '铁匠营', kitchen: '腌臜堂口', workshop: '工坊' });
  const HUNT_SHOT = { name: '狩猎箭', type: 'arrow', range: 435, width: 17, speed: 1190, damage: 34, knock: 35,
    stagger: .10, color: '#e1cb92', autoAim: true };
  const SPECIALS = Object.freeze({
    hunter: { name: '猎户', role: 'hunter', weapon: 'bow', hp: 260, speed: 292, iron: 18, grain: 12, limit: 6, batchCount: 3,
      building: 'kitchen', attacks: [{ windup: .19, recovery: .16, cooldown: .84, shape: HUNT_SHOT }] },
    cook: { name: '厨师', role: 'cook', building: 'kitchen' },
    smith: { name: '铁匠', role: 'smith', building: 'smith' },
    ram: { name: '攻城车', role: 'ram', weapon: 'ram', hp: 3450, speed: 117, arrowDamageScale: .25,
      iron: 260, duration: 8, lockout: 45, limit: 1, building: 'workshop', range: 156, interval: 2.9, damage: 2550 },
    catapult: { name: '投石车', role: 'catapult', weapon: 'stone', hp: 1750, speed: 105, arrowDamageScale: .40,
      iron: 330, duration: 10, lockout: 55, limit: 1, building: 'workshop', range: 910, interval: 4.8, damage: 400, radius: 150 },
  });
  const workOrders = (role, stockKey, recipes, resource, cap) => Object.entries(recipes).map(([recipe, spec]) =>
    [`${role}-${recipe}`, { ...spec, recipe, stockKey, resource, cost: spec[resource], cap,
      queue: role === 'smith' ? 'smithQueue' : 'kitchenQueue' }]);
  const WORK_ORDERS = Object.freeze(Object.fromEntries([
    ...workOrders('smith', 'weaponStock', WEAPONS, 'iron', EQUIP_STOCK_CAP),
    ...workOrders('smith', 'armorStock', ARMORS, 'iron', EQUIP_STOCK_CAP),
    ...workOrders('cook', 'mealStock', MEALS, 'meat', MEAL_STOCK_CAP),
    ...['ram', 'catapult'].map(key => {
      const { name, iron, duration, lockout, limit } = SPECIALS[key];
      return [key, { name, duration, lockout, limit, queue: 'workshopQueue', resource: 'iron', cost: iron }];
    }),
  ]));
  const BEAST_PROFILES = Object.fromEntries(Object.entries(BEASTS).map(([key, beast]) => [key, {
    ...beast, role: 'beast', weapon: 'claw', aiPause: 0,
    attacks: [{ windup: .24, recovery: .24, cooldown: beast.interval, shape: {
      name: '野兽撕咬', type: 'cleave', range: beast.reach, angle: .92, width: 53, targetOnly: true,
      damage: beast.damage, knock: beast.knock, stagger: .26, color: beast.color, unitOnly: true,
    } }],
  }]));
  const regular = unit => !unit.structure && !unit.special && !unit.neutral && !unit.borderGuard && unit.profile.role !== 'commander';
  const infantry = unit => unit.profile.role === 'warrior' || unit.profile.role === 'tank';
  const commander = unit => unit?.profile.role === 'commander';
  const combatant = unit => regular(unit) || unit.profile.role === 'commander' || isEngine(unit);
  const isEngine = unit => unit.special === 'ram' || unit.special === 'catapult';
  const owns = (object, key) => Object.hasOwn(object, key);
  const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

  const emptyStock = recipes => Object.fromEntries(Object.keys(recipes).map(key => [key, 0]));

  function createArmy() {
    return { iron: 25, meat: 0, beastBuffs: {}, weaponStock: emptyStock(WEAPONS), armorStock: emptyStock(ARMORS),
      mealStock: emptyStock(MEALS), nextPortion: {}, smithQueue: [], kitchenQueue: [], workshopQueue: [],
      workshopReady: {}, engineSlots: {}, conqueredCamps: new Set(),
      commanderRelics: {}, economyAt: 4, stats: { hunter: 0, hunterDeaths: 0, hunterWildDeaths: 0, hunterKills: 0,
        ram: 0, catapult: 0, beastKills: 0, batches: 0, forgedBatches: 0, portionsServed: 0, equipmentIssued: 0,
        ramSiegeHits: 0, stonesLanded: 0 } };
  }

  function addIncome(army, side, points, dt) {
    let rate = .15;
    for (const post of points) {
      if (post.inactive || post.contested || post.claimant || post.owner !== side) continue;
      rate += post.type === 'plaza' ? .72 : post.type === 'checkpoint' ? .22 : .34;
    }
    addMaterial(army, 'iron', rate * dt);
  }

  function addMaterial(army, resource, amount) {
    // Space held for work in progress guarantees that a cancelled batch can be refunded in full.
    let room = (resource === 'iron' ? IRON_CAP : MEAT_CAP) - army[resource];
    for (const queue of QUEUES) {
      for (const entry of army[queue]) {
        if (entry.reserved && WORK_ORDERS[entry.key].resource === resource) room -= WORK_ORDERS[entry.key].cost;
      }
    }
    const gain = Math.max(0, Math.min(amount, room));
    army[resource] += gain;
    return gain;
  }

  function operatingArmy(state, side) {
    const army = state.frontier?.armies[side];
    return state.phase === 'fighting' && state.frontier?.wildDens.length && state.units[army?.gate]?.hp > 0 ? army : null;
  }

  const activeSpecials = (state, side, role) => state.units.filter(unit => unit.special === role && unit.side === side && unit.hp > 0).length;

  function canRecruitHunters(state, side) {
    const army = operatingArmy(state, side);
    const { grain, iron, limit, batchCount } = SPECIALS.hunter;
    return Boolean(army && army.iron + 1e-8 >= iron && army.grain + 1e-8 >= grain &&
      activeSpecials(state, side, 'hunter') + batchCount <= limit);
  }

  function recruitHunters(state, side, spawn) {
    if (!canRecruitHunters(state, side)) return false;
    const army = state.frontier.armies[side];
    const { iron, grain, batchCount } = SPECIALS.hunter;
    const batch = spawn(batchCount);
    if (!batch) return false;
    army.iron = Math.max(0, army.iron - iron);
    army.grain = Math.max(0, army.grain - grain);
    army.stats.hunter += batch.length;
    serveOutfittingGroup(batch);
    return true;
  }

  function canAddOrder(state, side, key) {
    const army = operatingArmy(state, side);
    if (!army || !owns(WORK_ORDERS, key)) return false;
    const queued = army[WORK_ORDERS[key].queue].find(entry => entry.key === key)?.count ?? 0;
    return queued < ORDER_LIMIT;
  }

  function editOrder(state, side, key, change) {
    const army = operatingArmy(state, side);
    if (!army || !owns(WORK_ORDERS, key)) return false;
    const spec = WORK_ORDERS[key];
    const queue = army[spec.queue];
    const index = queue.findIndex(entry => entry.key === key);
    const entry = queue[index];
    if (change === 'add') {
      if (!canAddOrder(state, side, key)) return false;
      if (entry) entry.count++;
      else queue.push({ key, count: 1, reserved: false, workLeft: 0 });
    } else if (!entry) return false;
    else if (change === 'priority' && index > 0) {
      queue.unshift(...queue.splice(index, 1));
    } else if (change === 'remove' || change === 'cancel') {
      if (change === 'cancel' && !entry.reserved) return false;
      if (entry.reserved && (entry.count === 1 || change === 'cancel')) {
        Object.assign(entry, { reserved: false, workLeft: 0 });
        addMaterial(army, spec.resource, spec.cost);
      }
      if (--entry.count === 0) queue.splice(index, 1);
    } else return false;
    return true;
  }

  function orderBlock(state, side, entry) {
    const army = state.frontier.armies[side];
    const { key, reserved } = entry;
    const spec = WORK_ORDERS[key];
    if (spec.stockKey && army[spec.stockKey][spec.recipe] + spec.portions > spec.cap) return 'stock';
    if (!spec.stockKey) {
      if (state.units[army.engineSlots[key]]?.hp > 0) return 'limit';
      if ((army.workshopReady[key] ?? 0) > state.time) return 'cooldown';
    }
    return !reserved && army[spec.resource] + 1e-8 < spec.cost ? spec.resource : null;
  }

  function text(state, point, label, color) {
    state.effects.push({ type: 'number', x: point.x, y: point.y, text: label, color, life: 1.1, duration: 1.1 });
  }

  const ration = (unit, key) => unit.outfit?.meal === key;
  const attackTempo = unit => (unit.frontierArmy?.beastBuffs.wolf ? .92 : 1) /
    (1 + .04 * (unit.edgeStacks ?? 0) + (unit.tigerDrinkUntil > 0 ? .08 : 0));
  const skillCooldownScale = unit => ration(unit, 'tiger') ? .75 : 1;

  function takePortion(army, stockKey) {
    const stock = army[stockKey];
    const keys = Object.keys(stock);
    const start = army.nextPortion[stockKey] ?? 0;
    for (let i = 0; i < keys.length; i++) {
      const index = (start + i) % keys.length;
      const key = keys[index];
      if (stock[key] <= 0) continue;
      stock[key]--;
      army.nextPortion[stockKey] = (index + 1) % keys.length;
      return key;
    }
    return null;
  }

  function serveOutfittingGroup(batch) {
    const army = batch[0]?.frontierArmy;
    if (!army) return;
    const weapon = takePortion(army, 'weaponStock');
    const armor = takePortion(army, 'armorStock');
    const meal = takePortion(army, 'mealStock');
    const bonus = (ARMORS[armor]?.health ?? 0) + (MEALS[meal]?.health ?? 0);
    for (const unit of batch) {
      unit.outfit = { weapon, armor, meal };
      if (meal === 'revive') unit.reviveToken = 1;
      const hp = Math.round(unit.maxHp * (1 + bonus));
      unit.hp += hp - unit.maxHp;
      unit.maxHp = hp;
    }
    army.stats.equipmentIssued += Number(Boolean(weapon)) + Number(Boolean(armor));
    army.stats.portionsServed += Number(Boolean(meal));
  }

  function serveOutfitting(unit) {
    if (regular(unit) && !unit.outfit) serveOutfittingGroup([unit]);
  }

  function outfittingCount(unit) {
    const { weapon, armor, meal } = unit.outfit ?? {};
    return Number(Boolean(weapon)) + Number(Boolean(armor)) + Number(Boolean(meal));
  }

  function tickArmies(state, dt, launchEngine) {
    for (const [side, army] of Object.entries(state.frontier.armies)) {
      for (const key in army.beastBuffs) if (army.beastBuffs[key] <= state.time) delete army.beastBuffs[key];
      if (!operatingArmy(state, side)) continue;
      for (const queue of QUEUES) tickProduction(state, side, army[queue], dt, launchEngine);
    }
  }

  function tickProduction(state, side, queue, dt, launchEngine) {
    const entry = queue[0];
    if (!entry || orderBlock(state, side, entry)) return;
    const army = state.frontier.armies[side];
    const { recipe, stockKey, resource, cost, portions, duration, lockout, name, color } = WORK_ORDERS[entry.key];
    if (!entry.reserved) {
      army[resource] = Math.max(0, army[resource] - cost);
      Object.assign(entry, { reserved: true, workLeft: duration });
    }
    entry.workLeft = Math.max(0, entry.workLeft - dt);
    if (entry.workLeft > 1e-8) return;
    if (stockKey) {
      army[stockKey][recipe] += portions;
      army.stats[resource === 'iron' ? 'forgedBatches' : 'batches']++;
      const building = state.arena.economyBuildings[side][resource === 'iron' ? 'smith' : 'kitchen'];
      text(state, building, `${name} +${portions} 份`, color);
    } else {
      if (!launchEngine(state, side, entry.key)) return;
      army.stats[entry.key]++;
      army.workshopReady[entry.key] = state.time + lockout;
    }
    Object.assign(entry, { reserved: false, workLeft: 0 });
    if (--entry.count === 0) queue.shift();
  }

  function tickUnit(state, unit, dt) {
    if (!unit.frontierArmy) return;
    if (unit.edgeUntil > 0 && unit.edgeUntil <= state.time) unit.edgeStacks = unit.edgeUntil = 0;
    if (unit.tigerDrinkUntil > 0 && unit.tigerDrinkUntil <= state.time) unit.tigerDrinkUntil = 0;
    if (unit.heartGuardUntil > 0 && unit.heartGuardUntil <= state.time) unit.heartGuardUntil = 0;
    if (unit.hp >= unit.maxHp) return;
    let regeneration = MEALS[unit.outfit?.meal]?.regeneration ?? 0;
    if (unit.special === 'hunter' && state.time - (unit.huntFightAt ?? -Infinity) >= HUNTER_RECOVERY_DELAY) {
      regeneration += HUNTER_RECOVERY;
    }
    if (unit.outfit?.armor === 'heart' && state.time - (unit.lastFightAt ?? -Infinity) >= 3) regeneration += .025;
    if (regeneration) unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp * regeneration * dt);
  }

  function speed(unit) {
    const army = unit.frontierArmy;
    if (!army) return 1;
    const armor = ARMORS[unit.outfit?.armor]?.speed ?? 0;
    const meal = MEALS[unit.outfit?.meal]?.speed ?? 0;
    const charge = unit.advanceUntil > 0 && !unit.retreating ? 1.35 : 1;
    return charge * (army.beastBuffs.wolf ? 1.12 : 1) * (1 + armor) * (1 + meal) * (unit.tigerDrinkUntil > 0 ? 1.12 : 1);
  }

  const protectedScale = (source, scale) => source?.outfit?.weapon === 'pierce' && scale < 1 ? 1 - (1 - scale) * .65 : scale;

  function damageScale(source, target, melee, basic, penetration = 0) {
    const attack = source?.frontierArmy;
    const defense = target.frontierArmy;
    let dealt = 1;
    let taken = target.special === 'hunter' && source?.neutral ? .50 : target.special === 'ram' && melee && basic ? .60 : 1;
    if (attack) {
      dealt *= 1 + (WEAPONS[source.outfit?.weapon]?.damage ?? 0) + .04 * (source.edgeStacks ?? 0);
      if (source.outfit?.weapon === 'pierce' && (target.profile.role === 'tank' || target.structure)) dealt *= 1.22;
      if (attack.beastBuffs.tiger) dealt *= 1.18;
      if (melee && attack.beastBuffs.boar && infantry(target)) dealt *= 1.15;
      if (source.special === 'hunter' && target.neutral) dealt *= 6;
    }
    if (defense) {
      taken *= 1 - (ARMORS[target.outfit?.armor]?.defense ?? 0);
      if (target.heartGuardUntil > 0) taken *= .75;
      if (defense.beastBuffs.bear) taken *= .86;
    }
    return dealt * protectedScale(source, taken + (1 - taken) * penetration);
  }

  function dodge(state, unit) {
    if (unit.outfit?.armor !== 'light') return false;
    const war = state.frontier;
    let roll;
    if (war.combatRandom) roll = war.combatRandom();
    else {
      war.combatRngState = (Math.imul(war.combatRngState, 1664525) + 1013904223) >>> 0;
      roll = war.combatRngState / 0x100000000;
    }
    if (!(roll < .18)) return false;
    text(state, unit, '闪避', '#b9e4d4');
    return true;
  }

  function triggerHeartGuard(state, unit) {
    if (unit.outfit?.armor !== 'heart' || (unit.heartGuardReadyAt ?? 0) > state.time) return;
    unit.heartGuardUntil = state.time + 1.5;
    unit.heartGuardReadyAt = state.time + 6;
  }

  function onBasicAttack(state, unit) {
    if (ration(unit, 'tiger')) unit.tigerDrinkUntil = state.time + 2;
  }

  function onBasicHit(state, unit) {
    if (unit.hp <= 0 || unit.outfit?.weapon !== 'blade') return;
    unit.edgeStacks = Math.min(5, (unit.edgeStacks ?? 0) + 1);
    unit.edgeUntil = state.time + 2.5;
  }

  function onDamage(state, source, target, amount) {
    if (source?.special === 'hunter') source.huntFightAt = state.time;
    if (target.special === 'hunter') target.huntFightAt = state.time;
    if (source?.outfit?.armor === 'heart') source.lastFightAt = state.time;
    if (target.outfit?.armor === 'heart') target.lastFightAt = state.time;
    if (source?.outfit?.weapon === 'blood' && source.hp > 0 && !target.structure) {
      source.hp = Math.min(source.maxHp, source.hp + amount * .16);
    }
  }

  function provoke(state, source, target) {
    if (target.neutral && source?.frontierArmy && source.hp > 0) {
      if (!target.returning || distance2(target, target.wildDen.center) < 58 ** 2) {
        target.returning = false;
        target.wildAggro = { index: source.index, until: state.time + WILD_MEMORY };
      }
      target.lastHitAt = state.time;
      if (source.special === 'hunter') target.huntedBy[source.side] = state.time + 12;
      source.wildThreat = { index: target.index, until: state.time + WILD_MEMORY };
    } else if (source?.neutral) {
      target.wildThreat = { index: source.index, until: state.time + WILD_MEMORY };
    }
  }

  function canTargetWild(state, unit, target) {
    return !target.neutral || (unit.wildThreat?.index === target.index && unit.wildThreat.until > state.time && !target.returning);
  }

  function recordDeath(state, target, source) {
    if (!target.frontierArmy || target.structure || target.neutral || commander(target) || target.recycleAt !== undefined) return;
    target.recycleAt = state.time + 8;
    const army = target.frontierArmy;
    if (!army) return;
    if (target.special === 'hunter') {
      army.stats.hunterDeaths++;
      if (source?.neutral) army.stats.hunterWildDeaths++;
    } else if (isEngine(target)) {
      const { special } = target;
      if (army.engineSlots[special] === target.index) delete army.engineSlots[special];
      army.workshopReady[special] = Math.max(army.workshopReady[special] ?? 0, state.time + 24);
    }
  }

  function reward(state, source, target, grainCap) {
    recordDeath(state, target, source);
    if (target.neutral) {
      target.wildDen.respawnAt = state.time + target.wildDen.respawn;
      target.wildAggro = null;
    }
    const army = source?.frontierArmy;
    if (!army || source.side === target.side || state.units[army.gate]?.hp <= 0 || target.structure) return;
    if (target.neutral) {
      const { beastKey: key } = target;
      const beast = BEASTS[key];
      army.stats.beastKills++;
      const hunter = source.special === 'hunter';
      if (hunter) {
        army.stats.hunterKills++;
        if (source.hp > 0) source.hp = Math.min(source.maxHp, source.hp + Math.round(source.maxHp * .35));
      }
      army.beastBuffs[key] = state.time + BEAST_BUFF_TIME;
      const meat = addMaterial(army, 'meat', beast.meat[Number(hunter || (target.huntedBy[source.side] ?? 0) > state.time)]);
      if (key === 'boar') army.grain = Math.min(grainCap, army.grain + 5);
      text(state, target, meat ? `${beast.buff} · +${meat} 肉` : beast.buff, beast.color);
      return;
    }
    const bounty = target.profile.role === 'commander' ? 30 : isEngine(target) ? 32 : target.cavalryRun ? 9
      : target.special ? 6 : 4;
    const gain = addMaterial(army, 'iron', bounty);
    if (source.side === 'ally' && gain >= 1) text(state, target, `+${Math.floor(gain)} 铁`, '#cbdccd');
  }

  function revive(state, unit) {
    if (!unit.reviveToken) return false;
    unit.reviveToken = 0;
    unit.reviveProtectedUntil = state.time + .45;
    unit.hp = Math.round(unit.maxHp * .40);
    Object.assign(unit, { stagger: 0, flash: 0, aiPause: 0, knockX: 0, knockY: 0, reaction: null, action: null,
      combo: null, jump: null, dash: 0, guard: 0, brace: 0, braceUntil: 0, retreatSlowUntil: 0 });
    text(state, unit, '免死 · 长生羹', '#ffe19b');
    return true;
  }

  function savingForHunters(state, side) {
    const army = operatingArmy(state, side);
    const { hunter } = SPECIALS;
    return Boolean(army?.strategistProfile && army.iron >= hunter.iron &&
      activeSpecials(state, side, 'hunter') + hunter.batchCount <= Math.min(hunter.limit, army.strategistProfile.hunters));
  }

  function strategy(state, side, population, issue, buy) {
    const army = state.frontier.armies[side];
    const profile = army.strategistProfile;
    if (!profile || profile.onEconomyTick?.({ state, side, army, population, issue, buy })) return;
    const peril = army.criticalThreat?.isGateEmergency;
    const engine = profile.engines.find(key => isEngine({ special: key }) &&
      !army.workshopQueue.some(entry => entry.key === key) && !(state.units[army.engineSlots[key]]?.hp > 0) &&
      (army.workshopReady[key] ?? 0) <= state.time);
    const siege = engine && !peril && population >= 14 && state.time >= profile.siegeAt - 25 && army.attackCamp;
    const pendingCost = queue => army[queue].reduce((total, entry) =>
      total + (entry.count - Number(entry.reserved)) * WORK_ORDERS[entry.key].cost, 0);
    const hunt = savingForHunters(state, side);
    if (hunt && army.grain >= AI_HUNTER_GRAIN) issue('hunter');
    const hunterReserve = savingForHunters(state, side) && army.grain < AI_HUNTER_GRAIN ? SPECIALS.hunter.iron : 0;
    if (siege && state.time >= profile.siegeAt && !army.workshopQueue.length &&
        army.iron - hunterReserve - pendingCost('smithQueue') >= SPECIALS[engine].iron) issue(engine);
    const budget = () => army.iron - hunterReserve - pendingCost('smithQueue') - pendingCost('workshopQueue');
    const reserve = () => siege && !army.workshopQueue.length
      ? Math.min(SPECIALS[engine].iron * profile.reserveRatio, Math.max(0, budget() - 24) * profile.reserveRatio * .65) : 0;
    const stockOrder = (prefix, weights, available) => {
      for (const [recipe] of Object.entries(weights).sort((a, b) => b[1] - a[1])) {
        const key = `${prefix}-${recipe}`;
        const order = WORK_ORDERS[key];
        if (!order) continue;
        const { queue, stockKey, portions, cost } = order;
        const count = army[queue].find(entry => entry.key === key)?.count ?? 0;
        if (count < AI_ORDER_LIMIT && army[stockKey][recipe] + count * portions < portions * 2 &&
            available >= cost && issue(key)) return;
      }
    };
    const forgeBudget = () => budget() - reserve();
    const recovering = peril || population < 11;
    if (recovering) stockOrder('smith', { ...profile.armor, heavy: profile.armor.heavy + 3 }, forgeBudget());
    const commander = state.units[army.commander];
    const preferred = profile.relics ?? [];
    const relic = relicsFor(commander).sort(([a, specA], [b, specB]) => {
      const rank = key => preferred.includes(key) ? preferred.indexOf(key) : preferred.length;
      return rank(a) - rank(b) || specA.price - specB.price;
    }).find(([key, spec]) => spec.price <= forgeBudget() && canBuyRelic(state, side, key));
    if (relic && state.time >= 14 && (state.time >= 40 || army.stats.forgedBatches || recovering)) buy?.(relic[0]);
    stockOrder('smith', profile.weapons, forgeBudget());
    if (!recovering) stockOrder('smith', profile.armor, forgeBudget());
    const damaged = state.units.some(unit => unit.side === side && regular(unit) && unit.hp > 0 && unit.hp < unit.maxHp * .6);
    const meals = { ...profile.meals, broth: profile.meals.broth + (recovering ? 3 : Number(damaged) * .65),
      revive: profile.meals.revive + Number(state.time >= 155 && Boolean(army.attackCamp)) * 1.05 };
    stockOrder('cook', meals, army.meat - pendingCost('kitchenQueue'));
  }

  function decideBeast(state, unit, actors, dt, ops) {
    const { wildDen: den, profile } = unit;
    const leash = den.leashRadius ** 2;
    const known = unit.wildAggro?.until > state.time ? state.units[unit.wildAggro.index] : null;
    if (unit.returning || distance2(unit, den.center) > leash ||
        (known?.hp > 0 && distance2(known, den.center) > (den.leashRadius + 110) ** 2)) {
      unit.returning = true;
      unit.wildAggro = null;
      unit.action = null;
      if (distance2(unit, den.center) <= 24 ** 2) {
        unit.returning = false;
      } else if (!unit.stagger) ops.follow(unit, ops.frontier.wildWaypoint(state, unit, den), dt, 1.25);
      return;
    }
    if (unit.action || unit.stagger > 0) return;
    let target = known?.hp > 0 ? known : null;
    if (!target) {
      let nearest = Infinity;
      for (const foe of actors) {
        if (foe.neutral || !foe.frontierArmy) continue;
        const range = foe.special === 'hunter' ? den.aggroRadius : 60;
        const gap = distance2(unit, foe);
        if (gap > range ** 2 || gap >= nearest || distance2(foe, den.center) > den.aggroRadius ** 2 ||
            !ops.frontier.canFight(unit, foe)) continue;
        target = foe;
        nearest = gap;
      }
      if (target) unit.wildAggro = { index: target.index, until: state.time + WILD_MEMORY };
    }
    if (!target) {
      if (distance2(unit, den.center) > 24 ** 2) unit.returning = true;
      else if (state.time - (unit.lastHitAt ?? -Infinity) >= .85 + dt) {
        unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp * .16 * dt);
      }
      return;
    }
    const x = target.x - unit.x;
    const y = target.y - unit.y;
    if (!ops.frontier.canFight(unit, target)) {
      const next = ops.frontier.trailWaypoint(state, unit, target);
      if (distance2(next, den.center) <= (den.leashRadius + 15) ** 2) ops.follow(unit, next, dt, 1);
    } else if (Math.hypot(x, y) <= profile.reach * .98) {
      if (ops.attack(state, unit, 'attack', { x })) unit.action.wildTarget = target.index;
    } else {
      ops.walk(unit, x, y, profile.speed, dt);
    }
  }

  function chooseHunt(state, unit, actors, dens, frontier) {
    const candidates = dens.map(den => {
      const beast = state.units[den.beast];
      const danger = actors.filter(other => !other.neutral && other.side !== unit.side &&
        combatant(other) && distance2(other, den.center) < 500 ** 2).length;
      const peers = actors.filter(other => other !== unit && other.side === unit.side && other.huntDen === den).length;
      const pressure = danger * 980 + peers * 95 - (beast.wildAggro?.index === unit.index ? 590 : 0);
      return { den, pressure, estimate: Math.sqrt(distance2(unit, den.center)) + pressure };
    }).sort((a, b) => a.estimate - b.estimate);
    let best = Infinity;
    let target = null;
    for (const { den, pressure, estimate } of candidates) {
      if (estimate >= best) break;
      const score = frontier.trailDistance(unit, den.center) + pressure;
      if (score >= best) continue;
      best = score;
      target = den;
    }
    return target;
  }

  function choosePass(state, unit, allowed, frontier) {
    let best = Infinity;
    let bestRank = Infinity;
    let target = null;
    const adjacent = frontier.CAMP_ADJACENT_ZONES[unit.side];
    for (const pass of state.frontier.borderPasses) {
      if (!(pass.gate?.hp > 0) || pass.owner === unit.side) continue;
      const rank = adjacent.includes(pass.id) ? 0 : allowed.has(pass.id) ? 1 : 2;
      if (rank > bestRank) continue;
      for (const side of [-1, 1]) {
        const bank = frontier.alongPass(pass, side * 330);
        const score = frontier.trailDistance(unit, bank);
        if (!Number.isFinite(score) || (rank === bestRank && score >= best)) continue;
        best = score;
        bestRank = rank;
        target = { gate: pass.gate, bank };
      }
    }
    return target;
  }

  function evade(unit, foe, frontier, zone, escape, den = null) {
    const away = Math.atan2(unit.y - foe.y, unit.x - foe.x);
    const headings = [0, .57, -.57, 1.13, -1.13, 1.55, -1.55, 2.12, -2.12];
    let best = unit;
    let score = -Infinity;
    for (const offset of headings) {
      const point = { x: unit.x + Math.cos(away + offset) * 140, y: unit.y + Math.sin(away + offset) * 140 };
      if (!frontier.trailClear(unit, unit, point) || den && !escape && distance2(point, den.center) > (den.leashRadius - 85) ** 2) continue;
      const separation = distance2(foe, point);
      if (escape && separation < distance2(foe, unit)) continue;
      const shelter = escape && !foe.neutral && zone;
      const cover = shelter ? (frontier.wildZoneContains(zone, point.x, point.y) ? 21000 : 0) +
        (Math.sqrt(distance2(unit, zone.center)) - Math.sqrt(distance2(point, zone.center))) * 105 : 0;
      const value = separation + cover;
      if (value > score) {
        score = value;
        best = point;
      }
    }
    return best;
  }

  function decideHunter(state, unit, actors, dt, ops) {
    if (unit.stagger > 0) return;
    const { frontier } = ops;
    if (unit.manualOrder || unit.tacticalOrder) {
      if (unit.action) return;
      const goal = frontier.commandedGoal(state, unit);
      const target = frontier.commandedTarget(state, unit) ?? (unit.tacticalOrder?.kind === 'hold' ?
        actors.find(foe => foe.hp > 0 && foe.side !== unit.side && !foe.neutral && foe.special !== 'strategist' &&
          distance2(foe, unit.tacticalOrder.point) < 220 ** 2 && frontier.canFight(unit, foe)) : null);
      if (target && distance2(unit, target.campWall ? frontier.wallPoint(target.campWall, unit) : target) <= 410 ** 2 &&
          frontier.canFight(unit, target)) {
        if (unit.attackCooldown <= 0) ops.attack(state, unit, 'attack', { x: target.x - unit.x, target });
        return;
      }
      if (goal) {
        ops.follow(unit, goal, dt, 1);
        return;
      }
    }
    let threat = null;
    let nearest = 265 ** 2;
    let rival = null;
    let rivalScore = Infinity;
    for (const foe of actors) {
      if (foe.side === unit.side || foe.neutral) continue;
      const gap = distance2(foe, unit);
      if (foe.special === 'hunter') {
        const score = gap + foe.hp * 140 - Number(foe.index === unit.huntRival) * 18000;
        if (gap <= 427 ** 2 && score < rivalScore && frontier.canFight(unit, foe)) {
          rival = foe;
          rivalScore = score;
        }
        continue;
      }
      if (foe.special || gap >= nearest || !frontier.canFight(unit, foe)) continue;
      threat = foe;
      nearest = gap;
    }
    const shelter = () => state.frontier.wildZones.reduce((closest, zone) =>
      !closest || distance2(zone.center, unit) < distance2(closest.center, unit) ? zone : closest, null);
    if (threat) {
      unit.action = null;
      ops.follow(unit, evade(unit, threat, frontier, shelter(), true), dt, 1);
      unit.huntScanAt = state.time + .7;
      return;
    }
    unit.huntRival = rival?.index;
    if (rival) {
      if (unit.action && !unit.action.hit && unit.action.target !== rival.index) unit.action = null;
      if (!unit.action && unit.attackCooldown <= 0) ops.attack(state, unit, 'attack', { x: rival.x - unit.x, target: rival });
      else if (!unit.action && distance2(unit, rival) < 270 ** 2) {
        ops.follow(unit, evade(unit, rival, frontier, shelter(), true), dt, 1);
      }
      return;
    }
    if (unit.action) return;
    if ((unit.huntScanAt ?? 0) <= state.time ||
        unit.huntDen && state.units[unit.huntDen.beast].hp <= 0 || unit.huntPass?.gate.hp <= 0) {
      const allowed = frontier.allowedWildZones(state, unit.side);
      const live = state.frontier.wildDens.filter(den => allowed.has(den.zoneId) && state.units[den.beast].hp > 0);
      const gate = unit.huntPass?.gate;
      const finishing = gate?.hp > 0 && gate.side !== unit.side && gate.hp <= gate.maxHp * .18 && distance2(unit, gate) <= 450 ** 2;
      unit.huntDen = finishing ? null : chooseHunt(state, unit, actors, live, frontier);
      unit.huntPass = finishing ? unit.huntPass : !live.length ? choosePass(state, unit, allowed, frontier) : null;
      unit.huntScanAt = state.time + .95;
    }
    const den = unit.huntDen;
    const target = den ? state.units[den.beast] : unit.huntPass?.gate;
    if (!target) return;
    if (target.hp <= 0 || target.side === unit.side) {
      unit.huntScanAt = 0;
      return;
    }
    const squared = distance2(unit, target);
    if (unit.hp < unit.maxHp * .40) unit.huntRecovering = true;
    if (unit.huntRecovering) {
      if (unit.hp >= unit.maxHp * .85) unit.huntRecovering = false;
      else {
        if (squared < 540 ** 2 && den) ops.follow(unit, evade(unit, target, frontier, null, true), dt, 1);
        return;
      }
    }
    if (squared <= 410 ** 2 && frontier.canFight(unit, target)) {
      if (unit.attackCooldown <= 0) ops.attack(state, unit, 'attack', { x: target.x - unit.x, target });
      else if (den && squared < 220 ** 2) ops.follow(unit, evade(unit, target, frontier, null, false, den), dt, 1);
    } else {
      const goal = den ? den.center : unit.huntPass.bank;
      ops.follow(unit, frontier.trailWaypoint(state, unit, goal), dt, .94);
    }
  }

  function catapultAim(state, unit, actors, gate) {
    const range = unit.profile.range ** 2;
    const options = actors.filter(foe => foe.side !== unit.side && foe.hp > 0 &&
      distance2(foe, unit) <= range && distance2(foe, unit) >= 145 ** 2 &&
      (foe.x - unit.x) * unit.dx + (foe.y - unit.y) * unit.dy >= -100 &&
      (combatant(foe) || foe.neutral && canTargetWild(state, unit, foe)));
    let best = null;
    let bestCount = gate && distance2(gate, unit) <= range ? 1 : 0;
    for (const foe of options) {
      const count = options.reduce((sum, other) => sum + Number(distance2(foe, other) <= unit.profile.radius ** 2), 0);
      if (count < 2 || count <= bestCount) continue;
      bestCount = count;
      best = foe;
    }
    return best ?? (bestCount === 1 ? gate : null);
  }

  function emitSiege(state, unit, point, hit, radius) {
    const shape = { type: 'siege', color: '#e6bb8c', radius };
    const duration = .70;
    state.effects.push({ type: 'impact', id: ++state.impactId, source: unit.index, x: point.x, y: point.y,
      dx: unit.facing, dy: 0, shape, contacts: [], hits: hit, life: duration, duration });
  }

  function nearbyEngine(state, unit) {
    if (!unit.frontierArmy || !infantry(unit) && !commander(unit)) return null;
    let best = 300 ** 2;
    let nearest = null;
    for (const index of Object.values(unit.frontierArmy.engineSlots)) {
      const engine = state.units[index];
      if (!(engine?.hp > 0) || !isEngine(engine) || engine.side !== unit.side) continue;
      const distance = distance2(unit, engine);
      if (distance >= best) continue;
      nearest = engine;
      best = distance;
    }
    return nearest;
  }

  const threatens = (engine, foe) => engine && !foe.structure && !foe.neutral && distance2(engine, foe) <= 258 ** 2;

  function screenFor(unit, actors, { x: ax, y: ay }, frontier) {
    let nearestThreat = Infinity;
    let threat = null;
    let lead = -Infinity;
    let cover = 0;
    for (const actor of actors) {
      if (actor === unit || actor.neutral || actor.hp <= 0 || distance2(unit, actor) > 1120 ** 2) continue;
      const x = actor.x - unit.x;
      const y = actor.y - unit.y;
      const ahead = x * ax + y * ay;
      const offset = Math.abs(y * ax - x * ay);
      if (actor.side === unit.side) {
        if (!infantry(actor) || offset > 192 || ahead < -160 || !frontier.onRoad(unit, actor)) continue;
        lead = Math.max(lead, ahead);
        if (ahead > 44 && ahead < 540) cover += actor.profile.weapon === 'shield' ? 2 : 1;
      } else if (combatant(actor)) {
        const gap = Math.hypot(x, y);
        const blocksRoad = offset < 310 && ahead > -115 && ahead < 580;
        const flanksCart = unit.special === 'catapult' && gap < 285;
        if (gap < nearestThreat && (blocksRoad || flanksCart) && frontier.canFight(unit, actor)) {
          threat = actor;
          nearestThreat = gap;
        }
      }
    }
    return { lead, cover, nearestThreat, threat };
  }

  function backToScreen(unit, cover, axis, dt, ops) {
    const pace = unit.special === 'catapult' ? .94 : .70;
    const gap = unit.special === 'catapult' ? 330 : 125;
    const stride = Number.isFinite(cover.lead) ? Math.min(150, Math.max(35, gap - cover.lead)) : 110;
    const threat = cover.nearestThreat < 285 ? cover.threat : null;
    const away = Math.atan2(-axis.y, -axis.x);
    const flank = threat ? Math.atan2(unit.y - threat.y, unit.x - threat.x) : away;
    for (const heading of [away, flank, away + .65, away - .65]) {
      const point = { x: unit.x + Math.cos(heading) * stride, y: unit.y + Math.sin(heading) * stride };
      if (threat && distance2(point, threat) <= distance2(unit, threat)) continue;
      if (!ops.frontier.onRoad(unit, point) || !ops.frontier.trailClear(unit, unit, point)) continue;
      ops.follow(unit, point, dt, pace);
      ops.face(unit, axis.x, axis.y);
      return;
    }
  }

  function decideEngine(state, unit, actors, dt, ops) {
    if (unit.stagger > 0) {
      unit.engineWindup = null;
      return;
    }
    const now = state.time;
    const { frontier } = ops;
    const gate = frontier.siegeTarget(state, unit);
    const { profile } = unit;
    if (!gate || unit.tacticalOrder || unit.manualOrder?.type === 'move') {
      unit.engineWindup = null;
      const goal = frontier.commandedGoal(state, unit);
      if (goal) ops.follow(unit, goal, dt, 1);
      return;
    }
    const goal = frontier.siegeWaypoint(state, unit, gate) ?? unit;
    const deltaX = goal.x - unit.x;
    const deltaY = goal.y - unit.y;
    const gap = Math.hypot(deltaX, deltaY);
    const axis = gap > 14 ? { x: deltaX / gap, y: deltaY / gap } : { x: unit.dx, y: unit.dy };
    const screen = screenFor(unit, actors, axis, frontier);
    if (unit.special === 'ram') {
      if (screen.nearestThreat < 480 && screen.cover < 2) {
        unit.engineWindup = null;
        unit.siegePosture = 'hold';
        if (screen.nearestThreat < 160) backToScreen(unit, screen, axis, dt, ops);
        return;
      }
      const contact = gate.structure ? frontier.fortificationContact(unit, unit, gate, profile.range, () => true)
        : distance2(unit, gate) <= profile.range ** 2 && frontier.canFight(unit, gate) ? gate : null;
      if (contact) {
        unit.siegePosture = 'attack';
        ops.face(unit, contact.x - unit.x, contact.y - unit.y);
        if ((unit.engineReadyAt ?? 0) - .58 <= now + 1e-8) {
          if (!unit.engineWindup || unit.engineWindup.target !== gate.index) {
            unit.engineWindup = { target: gate.index, at: Math.max(now + .58, unit.engineReadyAt ?? 0) };
          }
          if (unit.engineWindup.at <= now + 1e-8) {
            unit.engineReadyAt = now + profile.interval;
            unit.engineWindup = null;
            unit.engineFiredAt = now;
            const amount = gate.structure ? ops.hit(state, gate,
              { source: unit, ...contact, dx: unit.dx, dy: unit.dy, damage: profile.damage }) : 0;
            if (amount > 0) unit.frontierArmy.stats.ramSiegeHits++;
            let hits = Number(amount > 0);
            for (const foe of actors) {
              if (foe.side === unit.side || foe.neutral || distance2(foe, contact) > 108 ** 2 ||
                  !frontier.canFight(unit, foe)) continue;
              const damage = ops.hit(state, foe, { source: unit, x: foe.x, y: foe.y, dx: unit.dx, dy: unit.dy,
                damage: 155, knock: 485, stagger: .55, reaction: 'stagger', guarded: foe.guard > 0, melee: true });
              if (damage && foe.reaction) Object.assign(foe.reaction, { lift: 44, flight: .48, tumble: true });
              hits += Number(damage > 0);
            }
            emitSiege(state, unit, contact, hits, 86);
          }
        }
        return;
      }
      unit.engineWindup = null;
    } else {
      if (screen.nearestThreat < 285 && (screen.cover < 2 || screen.lead < 255)) {
        unit.engineWindup = null;
        unit.siegePosture = 'retreat';
        backToScreen(unit, screen, axis, dt, ops);
        return;
      }
      if (screen.lead < 260 && (screen.nearestThreat < 570 || gap < 910 && distance2(unit, gate) < 1250 ** 2)) {
        unit.engineWindup = null;
        unit.siegePosture = 'hold';
        if (Number.isFinite(screen.lead) && screen.lead > 0) backToScreen(unit, screen, axis, dt, ops);
        return;
      }
      if ((unit.engineScanAt ?? 0) <= now) {
        ops.face(unit, axis.x, axis.y);
        unit.engineAim = frontier.commandedTarget(state, unit) ?? catapultAim(state, unit, actors, gate);
        unit.engineScanAt = now + .30;
      }
      const aim = unit.engineAim;
      if (aim?.hp > 0 && screen.lead >= 260 && screen.lead <= 450 && distance2(aim, unit) <= profile.range ** 2) {
        unit.siegePosture = 'attack';
        ops.face(unit, aim.x - unit.x, aim.y - unit.y);
        const ready = unit.engineReadyAt ?? 0;
        if (ready - .48 > now + 1e-8) return;
        unit.engineWindup ??= { at: Math.max(ready, now + .48) };
        if (unit.engineWindup.at <= now + 1e-8) {
          unit.engineReadyAt = now + profile.interval;
          unit.engineFiredAt = now;
          unit.engineWindup = null;
          state.frontier.stones.push({ source: unit.index, side: unit.side, fromX: unit.x, fromY: unit.y,
            x: aim.x, y: aim.y, started: now, lands: now + 1.15, radius: profile.radius });
        }
        return;
      }
      unit.engineWindup = null;
      if (screen.lead >= 260 && screen.lead < 325 && screen.nearestThreat < 580) {
        unit.siegePosture = 'hold';
        return;
      }
    }
    unit.siegePosture = 'march';
    ops.follow(unit, goal, dt, 1);
  }

  function stepStones(state, hit, wallPoint) {
    const { stones } = state.frontier;
    if (!stones.length) return;
    state.frontier.stones = stones.filter(stone => {
      if (stone.lands > state.time + 1e-8) return true;
      const unit = state.units[stone.source];
      unit.frontierArmy.stats.stonesLanded++;
      const { radius } = stone;
      let contacts = 0;
      for (const target of state.units) {
        const point = target.campWall ? wallPoint(target.campWall, stone) : target;
        if (target.side === stone.side || target.hp <= 0 || distance2(point, stone) > radius ** 2) continue;
        const x = point.x - stone.x;
        const y = point.y - stone.y;
        const distance = Math.hypot(x, y);
        const dx = distance > .01 ? x / distance : unit.facing;
        const dy = distance > .01 ? y / distance : 0;
        const damage = target.structure ? 660 : unit.profile.damage;
        const amount = hit(state, target, { source: unit, x: point.x, y: point.y, dx, dy, damage,
          knock: 575, stagger: .66, reaction: 'stagger', unbalance: true });
        if (amount <= 0) continue;
        if (target.reaction) Object.assign(target.reaction, { lift: 52, flight: .52, tumble: true });
        contacts++;
      }
      emitSiege(state, unit, stone, contacts, radius);
      return false;
    });
  }

  function decide(state, unit, actors, dt, ops) {
    if (unit.neutral) decideBeast(state, unit, actors, dt, ops);
    else if (unit.special === 'hunter') decideHunter(state, unit, actors, dt, ops);
    else decideEngine(state, unit, actors, dt, ops);
  }

  const api = { IRON_CAP, MEAT_CAP, MEAL_STOCK_CAP, EQUIP_STOCK_CAP, ORDER_LIMIT, QUEUES, BEASTS, MEALS, WEAPONS, ARMORS,
    BUILDINGS, SPECIALS, BEAST_PROFILES, WORK_ORDERS, createArmy, addIncome, regular, combatant, isEngine, nearbyEngine, threatens,
    canRecruitHunters, recruitHunters, canAddOrder, editOrder, orderBlock, serveOutfitting, outfittingCount,
    ration, tickArmies, tickUnit, speed, attackTempo,
    skillCooldownScale, protectedScale, damageScale, dodge, triggerHeartGuard, onBasicAttack, onBasicHit, onDamage,
    COMMANDER_RELICS, relicsFor, hasRelic, canBuyRelic, buyRelic, savingForHunters, AI_HUNTER_GRAIN,
    canTargetWild, provoke, recordDeath, reward, revive, strategy, decide, stepStones };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishFrontierEcology = api;
})();
