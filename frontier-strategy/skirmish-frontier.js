(() => {
  'use strict';
  const ecology = typeof module !== 'undefined' && module.exports
    ? require('./skirmish-frontier-ecology.js') : globalThis.SkirmishFrontierEcology;
  const strategists = typeof module !== 'undefined' && module.exports
    ? require('./skirmish-frontier-strategist.js') : globalThis.SkirmishFrontierStrategist;

  const MAP_SCALE = 1.7;
  const CENTRAL_EXTENSION = 1300;
  const CENTRAL_BANK_LEFT = 2205;
  const CENTRAL_BANK_RIGHT = 2995;
  const CAMP_APPROACH_START = 1300;
  const CAMP_BEND = 1480;
  const CAMP_APPROACH_EXTENSION = 250;
  const WEST_FORK = 2030;
  const PASS_LANE_OFFSET = 175;
  const PASS_APPROACH_DISTANCE = 460;
  const ASSEMBLY_START = 240;
  const SIZE = { width: 5200 * MAP_SCALE + CENTRAL_EXTENSION, height: 2600 * MAP_SCALE };
  const CENTER = { x: SIZE.width / 2, y: SIZE.height / 2 };
  const ARMY_SIZE = 18;
  const ARMY_CAP = 60;
  const GRAIN_CAP = 72;
  const SOLDIER_COST = 4;
  const GATE_HP = 10500;
  const WALL_HP = 3600;
  const RECRUIT_COST = 12;
  const BODY_CLEARANCE = 12;
  const BORDER_GATE_HP = 3600;
  const OWNED_BORDER_GATE_HP = 2000;
  const CAPTURE_TIME = 1.5;
  const CAPTURE_SALUTE_TIME = .62;
  const SQUAD_SIZE = 6;
  const GARRISON_LIMIT = 3;
  const POST_STATION_GAP = 58;
  const POST_APPROACH_BUFFER = 95;
  const [SUPPLY, CENTER_LINE, FORWARD, MAIN_ATTACK, SECOND_ATTACK, GATE_GUARD] = [0, 1, 2, 3, 4, 5];
  const CAVALRY_OPENING_DURATION = 20;
  const MARCH_SPEED_ESTIMATE = 180; // Map units per second for a mixed infantry wave.
  const isAssaultSquad = squad => squad === MAIN_ATTACK || squad === SECOND_ATTACK;
  const openingSquads = [
    GATE_GUARD, SUPPLY, FORWARD, GATE_GUARD,
    CENTER_LINE, CENTER_LINE, CENTER_LINE, CENTER_LINE, CENTER_LINE, CENTER_LINE,
    MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK, SECOND_ATTACK, SECOND_ATTACK,
  ];
  const cavalryOpeningSquads = [GATE_GUARD, SUPPLY, GATE_GUARD, MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK,
    CENTER_LINE, CENTER_LINE, CENTER_LINE, CENTER_LINE, CENTER_LINE, SECOND_ATTACK,
    FORWARD, MAIN_ATTACK, SECOND_ATTACK, MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK];
  const ordersFor = squads => squads.map((squad, index) => ({
    squad,
    member: squads.slice(0, index).filter(other => isAssaultSquad(squad) ? isAssaultSquad(other) : other === squad).length,
  }));
  const openingOrders = ordersFor(openingSquads);
  const cavalryOpeningOrders = ordersFor(cavalryOpeningSquads);

  const DISPATCH_CONFIG = Object.freeze({
    decisionInterval: 2.0,
    earlyRallyMinSize: 6,
    standardRallyMinSize: 9,
    earlyPhaseDuration: 120,
    earlyPhaseWaves: 3,
    rallyIdleWait: 8.0,
    rallyMaxWait: 15.0,
    popCapRelease: ARMY_CAP - 3,
    alpha: 1.0,
    beta: 0.35,
    gamma: 0.08,
    lambdaDef: 0.09,
    lambdaExec: 0.082,
    lambdaEnt: 0.45,
    deltaGuard: 0.28,
    overkillRatio: 1.25,
    minEngageRatio: 0.70,
    crossBridgePenalty: 48.0,
    powerScale: 10.0,
    enemySenseRadius: 780,
    entangleSquadPower: 7.5,
    commitLockSec: 4.5,
  });

  const PERSONAS = Object.freeze({
    overlord: Object.freeze({ key: 'overlord', label: '霸主型', w1: 1.20, w2: 1.40, w3: 1.18, w4: 0.90, minEngageRatio: 0.70 }),
    warlord: Object.freeze({ key: 'warlord', label: '枭雄型', w1: 1.00, w2: 1.40, w3: 1.375, w4: 0.90, minEngageRatio: 0.65 }),
    strategist: Object.freeze({ key: 'strategist', label: '谋士型', w1: 1.00, w2: 1.61, w3: 1.15, w4: 1.125, minEngageRatio: 0.72 }),
  });
  const PERSONA_KEYS = Object.freeze(Object.keys(PERSONAS));

  const RECRUIT_TEMPLATES = Object.freeze({
    bastion: Object.freeze({ key: 'bastion', label: '磐石守关组', roles: Object.freeze(['shield', 'shield', 'bow']) }),
    breaker: Object.freeze({ key: 'breaker', label: '破阵斩首组', roles: Object.freeze(['shield', 'spear', 'spear']) }),
    balanced: Object.freeze({ key: 'balanced', label: '均衡推进组', roles: Object.freeze(['shield', 'spear', 'bow']) }),
  });

  const TIME_LIMIT = 15 * 60;
  const bounds = { left: 112, right: SIZE.width - 112, top: 110, bottom: SIZE.height - 110 };
  const WILD_SPEED = .49;
  const PASS_HALF_DEPTH = 606;

  function mapX(x) {
    // Push the bends and surrounding banks inward while keeping the camp and fork positions fixed.
    const westX = Math.min(x, 5200 - x);
    const extension = Math.max(0, Math.min(
      (westX - CAMP_APPROACH_START) / (CAMP_BEND - CAMP_APPROACH_START),
      (WEST_FORK - westX) / (WEST_FORK - CAMP_BEND),
    )) * CAMP_APPROACH_EXTENSION;
    const progress = (x - CENTRAL_BANK_LEFT) / (CENTRAL_BANK_RIGHT - CENTRAL_BANK_LEFT);
    return (x + (x < 2600 ? extension : -extension)) * MAP_SCALE +
      Math.max(0, Math.min(1, progress)) * CENTRAL_EXTENSION;
  }

  const point = (x, y) => ({ x: mapX(x), y: y * MAP_SCALE });
  function boulder(x, y, radius) {
    const center = point(x, y);
    // The sprite rises behind its base. Reserve ground space only around the base.
    const footprint = { x: center.x, y: center.y + radius * .37, width: radius * 2, depth: radius * .90 };
    return { ...center, radius, type: 'boulder', footprint };
  }

  const west = point(WEST_FORK, 1300);
  const east = point(5200 - WEST_FORK, 1300);
  const { left, right, top, bottom } = bounds;
  const outline = [[left, top], [right, top], [right, bottom], [left, bottom]];
  const branches = [
    [point(615, 2130), point(CAMP_BEND, 2130), west],
    [point(4585, 470), point(5200 - CAMP_BEND, 470), east],
    [point(4585, 2130), point(5200 - CAMP_BEND, 2130), east],
    [point(615, 470), point(CAMP_BEND, 470), west],
  ];

  const camps = [
    { side: 'ally', name: '青玉军', post: '西南营', ...point(730, 2130), facing: 1,
      gate: { theme: 'wood', width: 240, halfSpan: 92 } },
    { side: 'enemy', name: '赤旗军', post: '东北营', ...point(4470, 470), facing: -1,
      headquarters: { theme: 'red', width: 250, halfSpan: 106 } },
    { side: 'third', name: '玄甲军', post: '东南营', ...point(4470, 2130), facing: -1,
      headquarters: { theme: 'iron', width: 248, halfSpan: 106 } },
    { side: 'fourth', name: '金戈军', post: '西北营', ...point(730, 470), facing: 1,
      gate: { theme: 'wood', width: 240, halfSpan: 92 } },
  ].map((camp, index) => ({ ...camp, supplyPost: 1 + index * 2, forwardPost: 2 + index * 2 }));
  const northwest = camps[3];
  const westRoad = 1490;
  const eastRoad = SIZE.width - westRoad;
  const northRoad = 380;
  const southRoad = SIZE.height - northRoad;
  const corners = [
    { x: westRoad, y: southRoad }, { x: eastRoad, y: northRoad },
    { x: eastRoad, y: southRoad }, { x: westRoad, y: northRoad },
  ];
  const connections = camps.map((home, index) => ({ x: corners[index].x, y: home.y }));
  const borderPasses = [
    { id: 'west', name: '断风关', x: westRoad, y: CENTER.y, vertical: true, ends: [3, 0], wingEnds: [left, 1815] },
    { id: 'east', name: '寒水关', x: eastRoad, y: CENTER.y, vertical: true, ends: [1, 2], wingEnds: [SIZE.width - 1815, right] },
    { id: 'north', name: '松谷关', x: CENTER.x, y: northRoad, vertical: false, ends: [3, 1], wingEnds: [top, 707] },
    { id: 'south', name: '白苇关', x: CENTER.x, y: southRoad, vertical: false, ends: [0, 2], wingEnds: [3723, bottom] },
  ].map(pass => ({ ...pass, halfSpan: 138 }));
  const CAMP_ADJACENT_ZONES = Object.freeze({
    ally: Object.freeze(['west', 'south']),
    fourth: Object.freeze(['north', 'west']),
    enemy: Object.freeze(['north', 'east']),
    third: Object.freeze(['south', 'east']),
  });
  const acrossPass = (pass, across) => pass.vertical ? { x: across, y: pass.y } : { x: pass.x, y: across };
  const passAxis = pass => pass.vertical ? pass.x : pass.y;
  const alongPass = (pass, amount, flank = 0) => pass.vertical
    ? { x: pass.x + flank, y: pass.y + amount } : { x: pass.x + amount, y: pass.y + flank };

  const westGrove = [[1824, 1095], [1874, 1040], [2770, 1040], [2864, 1300], [2955, 1550],
    [3055, 1880], [3085, 2209], [3055, 2550], [2944, 2900], [2770, 3378],
    [1874, 3378], [1824, 3320]];
  const wildZones = [
    ['north', '北境松谷', [[4760, 935, 'wolf'], [6070, 1040, 'boar'], [4010, 1080, 'wolf']], '#40533c', 555,
      [[3645, 1030], [3790, 850], [4210, 754], [4660, 719], [5480, 719], [5990, 740], [6380, 850],
        [6500, 1020], [6310, 1195], [5920, 1314], [5550, 1355], [4890, 1345], [4295, 1305], [3885, 1180]]],
    ['south', '南境苇原', [[5320, 3295, 'tiger'], [3950, 3390, 'boar'], [6240, 3350, 'wolf']], '#485646', 555,
      [[3660, 3400], [3880, 3220], [4330, 3100], [4920, 3060], [5430, 3056], [5880, 3060], [6290, 3145],
        [6500, 3325], [6450, 3500], [6120, 3648], [5580, 3710], [4690, 3712], [4200, 3680], [3860, 3570]]],
    ['west', '西境断风岭', [[2670, 1835, 'boar'], [2610, 1180, 'wolf'], [2675, 3090, 'bear']], '#535d43', 585, westGrove],
    ['east', '东境寒水泊', [[7565, 2785, 'bear'], [8050, 1290, 'wolf'], [7480, 1920, 'tiger']], '#415b4b', 585,
      westGrove.map(([x, y]) => [SIZE.width - x, y]).reverse()],
  ].map(([id, name, dens, soil, leashRadius, outline]) => ({
    id, name, center: { x: dens[0][0], y: dens[0][1] }, soil, outline,
    dens: dens.map(([x, y, key], index) => ({ id: `${id}-${index + 1}`, zoneId: id, key, center: { x, y },
      zoneRadius: 112, aggroRadius: 155, leashRadius, respawn: ecology.BEASTS[key].respawn })),
    extent: { left: Math.min(...outline.map(([x]) => x)), right: Math.max(...outline.map(([x]) => x)),
      top: Math.min(...outline.map(([, y]) => y)), bottom: Math.max(...outline.map(([, y]) => y)) },
  }));

  const posts = [
    { name: '雁回关', ...CENTER, type: 'plaza', halfWidth: 180, halfDepth: 122, corner: 21, rate: 1.35 },
    ...camps.flatMap(({ x, y, facing, side, post }, index) => {
      const lookout = side === 'fourth';
      const [, bend] = branches[index];
      return [
        { name: ['白杨屯', '断辕驿', '芦谷仓', '北望台'][index], x: x + facing * 490 * MAP_SCALE, y,
          type: lookout ? 'lookout' : 'supply', halfWidth: lookout ? 142 : 147, halfDepth: 108,
          corner: lookout ? 17 : 21, rate: 1.1 },
        { name: `${post.slice(0, 2)}哨`, x: bend.x - facing * 365, y,
          type: 'checkpoint', halfWidth: 151, halfDepth: 104, corner: 23, rate: .55 },
      ];
    }),
  ].map(post => ({ ...post, marker: { x: post.x + post.halfWidth - 37, y: post.y - post.halfDepth + 17 } }));

  function postOutline({ x, y, halfWidth: w, halfDepth: d, corner: c }) {
    return [[x - w + c, y - d], [x + w - c, y - d], [x + w, y - d + c], [x + w, y + d - c],
      [x + w - c, y + d], [x - w + c, y + d], [x - w, y + d - c], [x - w, y - d + c]];
  }

  function inPost(post, unit, padding = 0) {
    const dx = Math.abs(unit.x - post.x);
    const dy = Math.abs(unit.y - post.y);
    return dx <= post.halfWidth + padding && dy <= post.halfDepth + padding &&
      dx + dy <= post.halfWidth + post.halfDepth - post.corner + padding * 2;
  }

  function medicineAvailable(state, post, side = 'ally') {
    return post.owner === side && !post.contested && !post.claimant && post.medicineRestockAt <= state.time + 1e-8;
  }
  const obstacles = [
    { x: 2300, y: 2210, radius: 329, type: 'ridge', name: '断风岭', wild: 'west' },
    { x: 7840, y: 2210, radius: 329, type: 'water', name: '寒水泊', wild: 'east' },
    { x: 4650, y: 3475, radius: 302, type: 'marsh', name: '白苇泽', wild: 'south',
      footprint: { x: 4650, y: 3475, width: 746, depth: 305 } },
    boulder(1110, 570, 58),
    boulder(2810, 1450, 69),
    boulder(3960, 2000, 62),
    { x: 4315, y: 915, radius: 138, type: 'ridge', wild: 'north' },
    { x: 5655, y: 862, radius: 144, type: 'water', wild: 'north' },
    { x: 4230, y: 3440, radius: 126, type: 'ridge', wild: 'south' },
    { x: 5800, y: 3500, radius: 120, type: 'marsh', wild: 'south' },
    { x: 2240, y: 1590, radius: 119, type: 'water', wild: 'west' },
    { x: 2405, y: 2745, radius: 138, type: 'ridge', wild: 'west' },
    { x: 7840, y: 1735, radius: 128, type: 'ridge', wild: 'east' },
    { x: 7890, y: 2790, radius: 129, type: 'marsh', wild: 'east' },
  ];
  const camp = camps[0];
  const commanderAidStations = Object.fromEntries(camps.map(home => [
    home.side, { x: home.x - home.facing * 175, y: home.y - 120, radius: home === camp ? 74 : 58 },
  ]));
  const aidStation = commanderAidStations.ally;
  const strategistStation = home => ({ x: home.x - home.facing * 290, y: home.y });
  const campEnclosures = camps.map(home => {
    const { x, y, facing, side, gate, headquarters } = home;
    const { halfSpan, theme } = gate ?? headquarters;
    const north = y < CENTER.y;
    const outerX = facing > 0 ? left : right;
    const northY = north ? top : y - 527;
    const southY = north ? y + 527 : bottom;
    const northFront = { x, y: northY };
    const southFront = { x, y: southY };
    const northRear = { x: outerX, y: northY };
    const southRear = { x: outerX, y: southY };
    const upperDoor = { x, y: y - halfSpan };
    const lowerDoor = { x, y: y + halfSpan };
    const line = (a, b, kind) => ({ a, b, side, theme, kind, approach: kind === 'front' });
    const walls = [
      line(northFront, upperDoor, 'front'), line(lowerDoor, southFront, 'front'),
      line(northRear, northFront, 'side'), line(southRear, southFront, 'side'),
      line(northRear, southRear, 'rear'),
    ].map((wall, index) => ({ ...wall, id: `${side}-${index}`,
      x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 }));
    const tower = ({ x, y }, index, gatePier = false) => ({
      kind: 'camp-bastion-tower', side, theme, x, y, gatePier, depth: 48, wallId: walls[index].id,
    });
    const towers = [tower(northFront, 2), tower(southFront, 3), tower(northRear, 4), tower(southRear, 4),
      tower(upperDoor, 0, true), tower(lowerDoor, 1, true)];
    return { walls, towers, polygon: [northRear, northFront, southFront, southRear], upperDoor, lowerDoor };
  });
  const campWalls = campEnclosures.flatMap(home => home.walls);

  function wallPoints({ a, b }, spacing) {
    const segments = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / spacing);
    return Array.from({ length: segments + 1 }, (_, i) => ({
      x: a.x + (b.x - a.x) * i / segments, y: a.y + (b.y - a.y) * i / segments,
    }));
  }

  const wallBarriers = line => wallPoints(line, 24)
    .map(point => ({ ...point, radius: 17, campSide: line.side, wallId: line.id }));
  const wallFootprints = [
    ...campWalls.flatMap(wallBarriers),
    ...campEnclosures.flatMap(({ towers }) => towers
      .map(({ x, y, side, gatePier, wallId }) => ({ x, y, radius: gatePier ? 23 : 34, campSide: side, wallId }))),
  ];
  const gateBarriers = camps.map(({ x, y, side, gate, headquarters }) => {
    const { halfSpan } = gate ?? headquarters;
    return wallBarriers({
      a: { x, y: y - halfSpan }, b: { x, y: y + halfSpan },
      side,
    });
  });
  const gateSamples = Object.fromEntries(camps.map(({ side }, index) => [side, gateBarriers[index]]));
  const wallSamples = Object.fromEntries(campWalls.map(wall => [wall.id, wallFootprints.filter(point => point.wallId === wall.id)]));
  const passBarriers = borderPasses.map(pass => {
    const center = passAxis(pass);
    return wallPoints({ a: acrossPass(pass, center - pass.halfSpan), b: acrossPass(pass, center + pass.halfSpan) }, 28)
      .map(point => ({ ...point, radius: 32, borderPass: pass.id }));
  });
  const passWings = borderPasses.flatMap(pass => {
    const center = passAxis(pass);
    return pass.wingEnds.flatMap((edge, index) => {
      const sign = index ? 1 : -1;
      const root = center + sign * (pass.halfSpan + 12);
      // The inner rock's footprint ends at the woodland, leaving the woodland itself connected.
      const end = [left, right, top, bottom].includes(edge) ? edge : edge - sign * 62;
      const line = { a: acrossPass(pass, root), b: acrossPass(pass, end) };
      return wallPoints(line, 103).map((point, i, points) => ({ ...point, type: 'pass-rock', pass: pass.id,
        radius: i === 0 ? 46 : i === points.length - 1 ? 62 : 60 + (i % 3) * 7 }));
    });
  });
  const wallPanels = campWalls.flatMap(line => {
    const horizontal = line.a.y === line.b.y;
    const points = wallPoints(line, horizontal ? 164 : 124);
    return points.slice(1).map((b, i) => ({
      kind: 'camp-wall-panel', a: points[i], b, horizontal, side: line.side, theme: line.theme,
      wallId: line.id,
      x: (points[i].x + b.x) / 2, y: (points[i].y + b.y) / 2,
      footY: Math.max(points[i].y, b.y) + 20,
    }));
  });
  const keep = posts[0];
  const keepY = keep.y - 185;
  const baiyangtun = posts[camp.supplyPost];
  const campDecorations = camps.flatMap(({ x, y, facing, headquarters }) => [
    { kind: headquarters ? `${headquarters.theme}-pavilion` : 'tent',
      x: x - 535 * facing, y: y - 315, width: 205, depth: 68 },
    { kind: headquarters ? `${headquarters.theme}-store` : 'camp-granary',
      x: x - 505 * facing, y: y + 315, width: 165, depth: 68 },
    { kind: 'camp-supplies', x: x - 485 * facing, y: y + 411, width: 104, depth: 46 },
  ]);
  const trees = [
    // Groves above the North Watch and along the northeast approach.
    ['pine', 29, [[554, 307, 148], [616, 255, 125], [704, 289, 151], [1058, 652, 121], [1138, 622, 147],
      [4024, 321, 149], [4102, 337, 130], [4171, 313, 159], [4435, 667, 128], [4520, 645, 151]]],
    // The main road's shoulders and the southeast approach.
    ['poplar', 28, [[2355, 1093, 88], [2409, 1043, 75], [2442, 1081, 94], [2735, 1509, 84], [2783, 1536, 68],
      [3901, 2302, 88], [3964, 2300, 71], [4042, 2275, 92], [4180, 1908, 84], [4210, 1970, 69]]],
    // Rocky slopes, the pond's high banks, and the edge of the reed beds.
    ['pine', 0, [[1320, 1139, 139], [1424, 1186, 160], [1469, 1244, 124]]],
    ['willow', 0, [[3894, 1086, 166], [3972, 1037, 191], [4389, 1504, 180], [4502, 1454, 149],
      [2310, 1828, 146], [2392, 1799, 172], [2737, 1838, 150]]],
  ].flatMap(([kind, depth, locations]) => locations.map(([x, y, width]) =>
    ({ kind, ...point(x, y), width, depth, footprintWidth: depth, tree: true })));
  for (const [kind, locations] of [
    ['pine', [[4630, 742], [4510, 770], [5410, 744], [5540, 745], [2460, 1870], [1940, 2780], [8120, 1590]]],
    ['willow', [[4660, 3475], [4615, 3560], [5520, 3355], [5660, 3415], [7335, 2000], [7465, 2590], [8015, 2700]]],
  ]) {
    for (const [x, y] of locations) trees.push({ kind, x, y, width: 149, depth: 50, footprintWidth: 50, tree: true });
  }
  const buildingOffsets = { smith: [245, -275], kitchen: [245, 275], workshop: [475, 0] };
  const economyBuildings = Object.fromEntries(camps.map(home => [home.side,
    Object.fromEntries(Object.entries(buildingOffsets).map(([key, [inside, depth]]) => {
      return [key, { kind: 'economy-building', ecologyKey: key, side: home.side, name: ecology.BUILDINGS[key],
        x: home.x - home.facing * inside, y: home.y + depth, width: 110, depth: 46, footprintWidth: 92 }];
    })),
  ]));
  const buildings = [
    { kind: 'keep', supplyPost: 0, x: keep.x, y: keepY, width: 418, depth: 84 },
    { kind: 'lookout-tower', supplyPost: northwest.supplyPost,
      x: posts[northwest.supplyPost].x - 38, y: northwest.y - 166, width: 168, depth: 51 },
    ...camps.map(({ forwardPost }) => {
      const { x, y } = posts[forwardPost];
      return { kind: 'checkpoint-shelter', supplyPost: forwardPost, x: x + 30, y: y - 165, width: 152, depth: 49 };
    }),
    { kind: 'baiyang-depot', supplyPost: camp.supplyPost, x: baiyangtun.x, y: baiyangtun.y - 216, width: 288, depth: 88 },
    { kind: 'baiyang-grain-cart', x: baiyangtun.x + 192, y: baiyangtun.y - 172, width: 94, depth: 38, footprintWidth: 62 },
    ...camps.filter(({ headquarters }) => headquarters).map(({ headquarters, supplyPost }) => {
      const { x, y } = posts[supplyPost];
      return { kind: `${headquarters.theme}-store`, supplyPost, x: x - 34, y: y - 185, width: 220, depth: 64 };
    }),
    ...[[228, -240, 86], [329, -225, 72], [414, -265, 61]].map(([dx, dy, width]) =>
      ({ kind: 'poplar', x: baiyangtun.x + dx, y: baiyangtun.y + dy, width, depth: 28, footprintWidth: 28, tree: true })),
    ...trees,
    ...campDecorations,
    ...wallPanels,
    ...campEnclosures.flatMap(({ towers }) => towers),
    { kind: 'garrison-standard', side: northwest.side, x: northwest.x - 365, y: northwest.y - 91, width: 0, depth: 0 },
    { kind: 'camp-banner', x: camp.x + 125, y: camp.y + 181, width: 138, depth: 0 },
    ...[-1, 1].map(side =>
      ({ kind: 'stone-wall', x: keep.x + side * 270, y: keepY, width: 145, depth: 50 })),
  ];
  function footprintBarriers({ x, y, width, depth, footprintWidth = width }) {
    if (!depth) return [];
    const radius = depth / 2;
    const span = footprintWidth - depth;
    if (span === 0) return [{ x, y, radius }];
    const segments = Math.ceil(span / (radius * 1.45));
    return Array.from({ length: segments + 1 }, (_, i) => ({ x: x + span * (i / segments - .5), y, radius }));
  }

  const barriers = [
    ...obstacles.flatMap(obstacle => obstacle.footprint ? footprintBarriers(obstacle.footprint) : [obstacle]),
    ...buildings.filter(building => !building.wallId).flatMap(footprintBarriers),
  ];
  const economicBarriers = Object.values(economyBuildings).flatMap(group => Object.values(group).flatMap(footprintBarriers));
  const economyMask = 1 << camps.length;
  const campMasks = Object.fromEntries(camps.map(({ side }, index) => [side, 1 << index]));
  const passMasks = Object.fromEntries(borderPasses.map(({ id }, index) => [id, 1 << (camps.length + 1 + index)]));
  const borderWingMask = 1 << (camps.length + 1 + borderPasses.length);
  const wallMasks = Object.fromEntries(campWalls.map((wall, index) =>
    [wall.id, borderWingMask << (index + 1)]));
  const allWalls = Object.values(wallMasks).reduce((mask, bit) => mask | bit, 0);
  const obstacleGroups = [[barriers, 0], [economicBarriers, economyMask], [passWings, borderWingMask],
    ...gateBarriers.map((rocks, index) => [rocks, 1 << index]),
    ...passBarriers.map((rocks, index) => [rocks, passMasks[borderPasses[index].id]]),
    ...Object.entries(wallSamples).map(([id, rocks]) => [rocks, wallMasks[id]])];
  const allObstacles = [];
  const cellSize = 480;
  const columns = Math.ceil(SIZE.width / cellSize);
  const rows = Math.ceil(SIZE.height / cellSize);
  const obstacleCells = Array.from({ length: columns * rows }, () => []);
  const col = x => Math.max(0, Math.min(columns - 1, Math.floor(x / cellSize)));
  const row = y => Math.max(0, Math.min(rows - 1, Math.floor(y / cellSize)));
  for (const [rocks, mask] of obstacleGroups) {
    for (const rock of rocks) {
      const { x, y, radius } = rock;
      const entry = { ...rock, mask };
      allObstacles.push(entry);
      for (let r = row(y - radius); r <= row(y + radius); r++) {
        for (let c = col(x - radius); c <= col(x + radius); c++) obstacleCells[r * columns + c].push(entry);
      }
    }
  }
  const field = { frontier: true, ...CENTER, ...bounds, outline };
  const roads = [
    { a: west, b: east, main: true, width: 210 * MAP_SCALE },
    ...branches.flatMap(([end, bend, junction]) => [
      { a: end, b: bend, width: 170 * MAP_SCALE }, { a: bend, b: junction, width: 170 * MAP_SCALE },
    ]),
    ...borderPasses.map(pass => ({ a: corners[pass.ends[0]], b: corners[pass.ends[1]], width: 174, perimeter: true })),
  ];
  const arena = { id: 'frontier', name: '雁回关', ...SIZE, camps, posts, aidStation,
    obstacles: [...obstacles, ...passWings], buildings, campWalls, field, roads,
    wildZones, wildDens: wildZones.flatMap(zone => zone.dens), economyBuildings, borderPasses,
    campYards: campEnclosures.map(home => home.polygon) };
  const cavalryArena = { ...arena, camps: camps.slice(0, 2), obstacles, roads: roads.filter(road => !road.perimeter),
    wildZones: [], wildDens: [], borderPasses: [] };
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const insideBanks = (x, y) => x >= left && x <= right && y >= top && y <= bottom;
  const boundaryPoint = (x, y) => ({ x: clamp(x, left, right), y: clamp(y, top, bottom) });

  const roadStrips = roads.map(({ a, b, main, perimeter }) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return { a, dx, dy, length2: dx * dx + dy * dy, width2: (main ? 360 : perimeter ? 118 : 270) ** 2 };
  });
  const onPass = (x, y) => x >= west.x - 220 && x <= east.x + 220 && Math.abs(y - CENTER.y) <= PASS_HALF_DEPTH;

  function wildZoneContains(zone, x, y) {
    const { extent, outline } = zone;
    if (x < extent.left || x > extent.right || y < extent.top || y > extent.bottom) return false;
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ax, ay] = outline[j];
      const [bx, by] = outline[i];
      const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
      if (Math.abs(cross) < 1e-7 && (x - ax) * (x - bx) + (y - ay) * (y - by) <= 0) return true;
      if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
    }
    return inside;
  }

  const wildZoneAt = (x, y) => wildZones.find(zone => wildZoneContains(zone, x, y));
  const inWildTerrain = (x, y) => Boolean(wildZoneAt(x, y));
  const unitInWildTerrain = unit => !unit.ignoresWildTerrain && inWildTerrain(unit.x, unit.y);

  function terrainSpeedScale(unit) {
    return unit.field?.frontier && !unit.neutral && unit.special !== 'hunter' && unitInWildTerrain(unit) ? WILD_SPEED : 1;
  }

  function dryRoute(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    for (const zone of wildZones) {
      const { left, right, top, bottom } = zone.extent;
      if (Math.max(from.x, to.x) < left || Math.min(from.x, to.x) > right ||
          Math.max(from.y, to.y) < top || Math.min(from.y, to.y) > bottom) continue;
      if (wildZoneContains(zone, from.x, from.y) || wildZoneContains(zone, to.x, to.y)) return false;
      const { outline } = zone;
      for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
        const [ax, ay] = outline[j];
        const [bx, by] = outline[i];
        const ex = bx - ax;
        const ey = by - ay;
        const cross = dx * ey - dy * ex;
        if (Math.abs(cross) < 1e-8) continue;
        const x = ax - from.x;
        const y = ay - from.y;
        const t = (x * ey - y * ex) / cross;
        const u = (x * dy - y * dx) / cross;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return false;
      }
    }
    return true;
  }

  function isRoadPoint(x, y) {
    if (!insideBanks(x, y)) return false;
    if (onPass(x, y)) return true;
    for (const { a, dx, dy, length2, width2 } of roadStrips) {
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / length2, 0, 1);
      if ((x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2 <= width2) return true;
    }
    for (const { polygon: [back, , front] } of campEnclosures) {
      if (y >= back.y && y <= front.y && x >= Math.min(back.x, front.x) && x <= Math.max(back.x, front.x)) return true;
    }
    return false;
  }

  function onRoad(from, to) {
    if (onPass(from.x, from.y) && onPass(to.x, to.y)) return true;
    const steps = Math.max(1, Math.ceil(distance(from, to) / 105));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (!isRoadPoint(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t)) return false;
    }
    return true;
  }

  function firstBank(from, to) {
    if (insideBanks(to.x, to.y)) return null;
    const x = clamp(to.x, left, right);
    const y = clamp(to.y, top, bottom);
    const tx = x === to.x ? Infinity : from.x === to.x ? 0 : (x - from.x) / (to.x - from.x);
    const ty = y === to.y ? Infinity : from.y === to.y ? 0 : (y - from.y) / (to.y - from.y);
    return tx <= ty ? { t: Math.max(0, tx), nx: Math.sign(to.x - x), ny: 0 }
      : { t: Math.max(0, ty), nx: 0, ny: Math.sign(to.y - y) };
  }

  function firstObstacle(from, to, clearance, closed = 0) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 1e-8) return null;
    let first = null;
    const left = Math.min(from.x, to.x) - clearance;
    const right = Math.max(from.x, to.x) + clearance;
    const top = Math.min(from.y, to.y) - clearance;
    const bottom = Math.max(from.y, to.y) + clearance;
    const c0 = col(left);
    const c1 = col(right);
    const r0 = row(top);
    const r1 = row(bottom);
    const cellCount = (c1 - c0 + 1) * (r1 - r0 + 1);
    function test(rocks) {
      for (const rock of rocks) {
        if (rock.mask && !(closed & rock.mask)) continue;
        if (rock.x + rock.radius < left || rock.x - rock.radius > right ||
            rock.y + rock.radius < top || rock.y - rock.radius > bottom) continue;
        const ox = from.x - rock.x;
        const oy = from.y - rock.y;
        const along = ox * dx + oy * dy;
        if (along >= 0) continue;
        const outside = ox * ox + oy * oy - (rock.radius + clearance) ** 2;
        const discriminant = along * along - lengthSquared * outside;
        if (discriminant <= 0) continue;
        const t = Math.max(0, (-along - Math.sqrt(discriminant)) / lengthSquared);
        if (t < (first?.t ?? 1)) first = { t, rock };
      }
    }
    if (cellCount > 20) test(allObstacles);
    else for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) test(obstacleCells[r * columns + c]);
    }
    return first;
  }

  function pointBefore(from, to, t) {
    const fraction = Math.max(0, t - .0001);
    return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction };
  }

  function firstBarrier(from, to, closed) {
    const bank = firstBank(from, to);
    const obstacle = firstObstacle(from, to, BODY_CLEARANCE, closed);
    if (!obstacle || (bank && bank.t <= obstacle.t)) return bank;
    const contact = pointBefore(from, to, obstacle.t);
    const length = distance(contact, obstacle.rock);
    return { t: obstacle.t, nx: (contact.x - obstacle.rock.x) / length, ny: (contact.y - obstacle.rock.y) / length };
  }

  function closedGates(unit, target) {
    const gates = unit.frontierGates;
    let mask = (unit.frontierArmy || unit.neutral ? economyMask : 0) |
      ((unit.frontierWallState?.active ?? allWalls) & ~(wallMasks[target?.campWall?.id] ?? 0));
    if (!unit.ignoresBorderPasses) mask |= borderWingMask;
    for (const gate of gates ?? []) {
      if (gate.hp <= 0 || target === gate || (gate.side === unit.side && (!gate.borderPass || gate.borderPass.owner))) continue;
      mask |= gate.borderPass ? passMasks[gate.borderPass.id] : campMasks[gate.side];
    }
    return mask;
  }

  function travel(from, x, y, slide = true, unit = from) {
    const end = { x, y };
    const closed = closedGates(unit);
    const impact = firstBarrier(from, end, closed);
    if (!impact) return end;
    const contact = pointBefore(from, end, impact.t);
    if (!slide) return contact;
    const { nx, ny } = impact;
    const outward = Math.max(0, (end.x - contact.x) * nx + (end.y - contact.y) * ny);
    const tangent = { x: end.x - nx * outward, y: end.y - ny * outward };
    const next = firstBarrier(contact, tangent, closed);
    return next ? pointBefore(contact, tangent, next.t) : tangent;
  }

  function canStand(unit, position) {
    const closed = closedGates(unit);
    return insideBanks(position.x, position.y) && allObstacles.every(rock =>
      (rock.mask && !(closed & rock.mask)) ||
      distanceSquared(position, rock) >= (rock.radius + BODY_CLEARANCE) ** 2);
  }

  const canFight = (from, to, unit = from, target = to) =>
    !firstBank(from, to) && !firstObstacle(from, to, 0, closedGates(unit, target));

  function projectileBarrier(from, { dx, dy }, range, unit = from) {
    const end = { x: from.x + dx * range, y: from.y + dy * range };
    const bank = firstBank(from, end);
    const obstacle = firstObstacle(from, end, 0, closedGates(unit));
    if (bank && (!obstacle || bank.t <= obstacle.t)) return { distance: range * bank.t };
    if (obstacle) return { distance: range * obstacle.t, side: obstacle.rock.campSide,
      wallId: obstacle.rock.wallId, borderPass: obstacle.rock.borderPass };
    return null;
  }

  const projectileRange = (unit, direction, range) => projectileBarrier(unit, direction, range)?.distance ?? range;

  function fortificationContact(from, unit, target, range, contains) {
    const closed = closedGates(unit);
    const pass = target.borderPass?.id;
    const wall = target.campWall?.id;
    const samples = pass ? passBarriers[borderPasses.findIndex(site => site.id === pass)]
      : wall ? wallSamples[wall] : gateSamples[target.side];
    const limit = (range + 34) ** 2;
    let nearest = null;
    let best = range ** 2;
    for (const sample of samples ?? []) {
      const distance = distanceSquared(from, sample);
      if (distance > limit) continue;
      // Resolve the first piece of solid scenery on this ray, including the wall's thickness.
      const hit = firstObstacle(from, sample, 0, closed);
      if (!hit || (pass ? hit.rock.borderPass !== pass : wall ? hit.rock.wallId !== wall
        : hit.rock.campSide !== target.side || hit.rock.wallId)) continue;
      const point = pointBefore(from, sample, hit.t);
      const length = distanceSquared(from, point);
      if (length > best || !contains(point) || firstBank(from, point)) continue;
      best = length;
      nearest = point;
    }
    return nearest;
  }

  function wallPoint(wall, point) {
    const { a, b } = wall;
    return { x: clamp(point.x, Math.min(a.x, b.x), Math.max(a.x, b.x)),
      y: clamp(point.y, Math.min(a.y, b.y), Math.max(a.y, b.y)) };
  }

  const canWalk = (from, to, economy = true) => !firstBank(from, to) &&
    !firstObstacle(from, to, BODY_CLEARANCE + 5, (economy ? economyMask : 0) |
      (from.ignoresBorderPasses ? 0 : borderWingMask) | (from.frontierWallState?.active ?? allWalls));
  const trailClear = (unit, from, to) => !firstBank(from, to) &&
    !firstObstacle(from, to, BODY_CLEARANCE + 2, closedGates(unit));

  function strategistCampPoint(home, point) {
    const [back, front, bottomCorner] = campEnclosures[camps.indexOf(home)].polygon;
    return { x: clamp(point.x, Math.min(back.x, front.x) + 31, Math.max(back.x, front.x) - 31),
      y: clamp(point.y, front.y + 31, bottomCorner.y - 31) };
  }

  function wildExit(unit) {
    const zone = !unit.ignoresWildTerrain && wildZoneAt(unit.x, unit.y);
    if (!zone) return null;
    const { outline } = zone;
    let exit = null;
    let nearest = Infinity;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ax, ay] = outline[j];
      const [bx, by] = outline[i];
      const dx = bx - ax;
      const dy = by - ay;
      const length = Math.hypot(dx, dy);
      const t = clamp(((unit.x - ax) * dx + (unit.y - ay) * dy) / length ** 2, .08, .92);
      const point = { x: ax + dx * t + dy * 45 / length, y: ay + dy * t - dx * 45 / length };
      const gap = distanceSquared(unit, point);
      if (gap >= nearest || inWildTerrain(point.x, point.y) || !trailClear(unit, unit, point)) continue;
      nearest = gap;
      exit = point;
    }
    return exit;
  }
  for (const home of camps) {
    for (const building of Object.values(economyBuildings[home.side])) {
      const sign = Math.sign(home.y - building.y);
      const candidates = [
        ...(sign ? [{ x: building.x, y: building.y + sign * 61 }] : []),
        { x: building.x + home.facing * 82, y: building.y },
        { x: building.x - home.facing * 82, y: building.y },
      ];
      building.spawn = candidates.find(point => insideBanks(point.x, point.y) && canWalk(point, home));
      if (building.ecologyKey !== 'workshop' && building.spawn) {
        const { spawn } = building;
        const second = [-50, 50].map(dx => ({ x: spawn.x + dx, y: spawn.y }))
          .find(point => canWalk(spawn, point) && canWalk(point, home));
        const stations = building.ecologyKey === 'smith' ? 'smithStations' : 'cookStations';
        building[stations] = second ? [spawn, second] : [spawn];
      }
    }
  }
  const postStations = posts.map(post => [-64, 0, 64].flatMap(dy => [-120, -60, 0, 60, 120]
    .map(dx => ({ x: post.x + dx, y: post.y + dy }))
    .filter(station => inPost(post, station) && canWalk(post, station))));

  const keepBypass = [-408, 408].map(offset => ({ x: keep.x + offset, y: keepY - 128 }));
  const gateBypass = [
    [-142, 0], [136, 0], [-230, -158], [150, -174], [-362, 205], [80, 212],
  ].map(([dx, dy]) => ({ x: camp.x + dx, y: camp.y + dy }));
  const campPassages = camps
    .flatMap(({ x, y }) => [{ x: x - 115, y }, { x: x + 115, y }]);
  const coreRoadNodes = [...posts, ...camps, ...branches.map(([, bend]) => bend), west, east];
  const roadNodes = [...coreRoadNodes, ...connections, ...corners, ...borderPasses];
  const passStatus = (pass, code) => pass ? (code >> (borderPasses.indexOf(pass) * 2)) & 3 : 1;
  const passLanes = [west, east].map(fork => [-1, 1].map(lane => {
    const y = CENTER.y + lane * PASS_LANE_OFFSET;
    return [{ x: fork.x, y }, { x: CENTER.x + Math.sign(fork.x - CENTER.x) * PASS_APPROACH_DISTANCE, y }];
  }));
  const siegeCrossings = [-400, 450].map(offset => [
    { x: west.x + 330, y: CENTER.y + offset }, { x: east.x - 330, y: CENTER.y + offset },
  ]);
  const facilityStops = Object.values(economyBuildings).flatMap(group => Object.values(group).map(building => building.spawn));
  const nodes = [...roadNodes, ...passLanes.flat(2), ...siegeCrossings.flat(), ...keepBypass, ...gateBypass,
    ...campPassages, ...Object.values(commanderAidStations)];
  const costs = nodes.map(a => nodes.map(b => canWalk(a, b) && onRoad(a, b) ? distance(a, b) : Infinity));
  for (let via = 0; via < nodes.length; via++) {
    for (let from = 0; from < nodes.length; from++) {
      for (let to = 0; to < nodes.length; to++) {
        costs[from][to] = Math.min(costs[from][to], costs[from][via] + costs[via][to]);
      }
    }
  }

  function waypoint(unit, goal, postIndex) {
    const comingFromWild = unitInWildTerrain(unit);
    if (comingFromWild) {
      const exit = wildExit(unit);
      if (exit) return exit;
    }
    if (canWalk(unit, goal) && (comingFromWild || dryRoute(unit, goal) && onRoad(unit, goal))) return goal;
    let next = nodes[postIndex];
    let best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const candidate = nodes[i];
      const gap = distance(unit, candidate);
      const cost = gap + costs[i][postIndex];
      if (gap < 14 || cost >= best || !canWalk(unit, candidate) ||
          (!comingFromWild && !(onRoad(unit, candidate) || !isRoadPoint(unit.x, unit.y) && dryRoute(unit, candidate)))) continue;
      best = cost;
      next = candidate;
    }
    return next;
  }

  // Road order is separate from obstacle avoidance. Bends keep all four approaches
  // on their branches as they turn toward the central road.
  const westNode = posts.length + camps.length + branches.length;
  const eastNode = westNode + 1;
  const coreRoadLinks = [[westNode, 0], [0, eastNode]];
  for (const [index, { supplyPost, forwardPost }] of camps.entries()) {
    const gate = posts.length + index;
    const bend = posts.length + camps.length + index;
    const junction = branches[index][2] === west ? westNode : eastNode;
    coreRoadLinks.push([gate, supplyPost], [supplyPost, forwardPost], [forwardPost, bend], [bend, junction]);
  }
  const roadLinks = [...coreRoadLinks];
  const connectionNode = index => coreRoadNodes.length + index;
  const cornerNode = index => coreRoadNodes.length + connections.length + index;
  for (const [index, home] of camps.entries()) {
    roadLinks.push([posts.length + index, connectionNode(index)], [connectionNode(index), home.supplyPost],
      [connectionNode(index), cornerNode(index)]);
  }
  for (const pass of borderPasses) {
    for (const end of pass.ends) roadLinks.push([pass.vertical ? connectionNode(end) : cornerNode(end), roadNodes.indexOf(pass), pass]);
  }

  const roadNeighbors = coreRoadNodes.map(() => []);
  for (const [a, b] of coreRoadLinks) {
    roadNeighbors[a].push(b);
    roadNeighbors[b].push(a);
  }
  const roadPaths = coreRoadNodes.map((_, start) => {
    const paths = [];
    paths[start] = [start];
    const queue = [start];
    for (const current of queue) {
      for (const next of roadNeighbors[current]) {
        if (paths[next]) continue;
        paths[next] = [...paths[current], next];
        queue.push(next);
      }
    }
    return paths;
  });

  const perimeterPaths = new Map();
  function perimeterRouteMap(code) {
    if (perimeterPaths.has(code)) return perimeterPaths.get(code);
    const links = roadNodes.map(() => []);
    for (const [a, b, pass] of roadLinks) {
      const status = passStatus(pass, code);
      if (!status) continue;
      const length = distance(roadNodes[a], roadNodes[b]) + (status === 2 ? 470 : 0);
      links[a].push([b, length]);
      links[b].push([a, length]);
    }
    const routes = links.map((_, start) => {
      const distances = links.map(() => Infinity);
      const previous = links.map(() => -1);
      const settled = new Set();
      distances[start] = 0;
      for (let i = 0; i < links.length; i++) {
        let best = -1;
        for (let j = 0; j < links.length; j++) {
          if (!settled.has(j) && distances[j] < (best < 0 ? Infinity : distances[best])) best = j;
        }
        if (best < 0) break;
        settled.add(best);
        for (const [next, gap] of links[best]) {
          if (distances[best] + gap >= distances[next]) continue;
          distances[next] = distances[best] + gap;
          previous[next] = best;
        }
      }
      const paths = distances.map((gap, end) => {
        const path = [];
        if (Number.isFinite(gap)) {
          for (let node = end; node >= 0; node = previous[node]) path.push(node);
        }
        return path.reverse();
      });
      return { distances, paths };
    });
    perimeterPaths.set(code, routes);
    return routes;
  }

  function ownedPassCode(war, side) {
    return war.borderPasses.reduce((code, pass, index) =>
      code | (pass.owner === side && pass.gate.hp > 0 ? 1 << (index * 2) : 0), 0);
  }

  function passRouteCode(state, side) {
    const { borderPasses, passBattleStarted, armies } = state.frontier;
    const army = armies[side];
    const home = camps.find(camp => camp.side === side);
    if (!home || !passBattleStarted || army.criticalThreat || !secure(state.frontier.points[0], side) ||
        !secure(state.frontier.points[home.forwardPost], side)) return 0;
    const ram = state.units[army.engineSlots.ram];
    const covered = ram?.side === side && ram.special === 'ram' && ram.hp > 0;
    return borderPasses.reduce((code, pass, index) =>
      code | ((pass.owner === side ? 1 : covered ? 2 : 0) << (index * 2)), 0);
  }

  function isAssaultRoutePass(state, unit, gate) {
    if (unit.retreating || !gate.borderPass || !unit.march) return false;
    const index = state.frontier.borderPasses.indexOf(gate.borderPass);
    if (index < 0 || ((passRouteCode(state, unit.side) >> (index * 2)) & 3) !== 2) return false;
    const { next, stops } = unit.march;
    return nodes[stops[next]]?.id === gate.borderPass.id;
  }

  function roadPath(unit, destination, code = 0) {
    const routes = code ? perimeterRouteMap(code) : null;
    const atPost = posts.findIndex(post => inPost(post, unit));
    if (atPost >= 0) return (routes ? routes[atPost].paths[destination] : roadPaths[atPost][destination]) ?? [];
    let nearest = Infinity;
    let entrance;
    for (const [a, b, pass] of (routes ? roadLinks : coreRoadLinks)) {
      const start = roadNodes[a];
      const end = roadNodes[b];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const fraction = Math.max(0, Math.min(1, ((unit.x - start.x) * dx + (unit.y - start.y) * dy) / (dx ** 2 + dy ** 2)));
      const gap = distanceSquared(unit, { x: start.x + dx * fraction, y: start.y + dy * fraction });
      if (gap >= nearest) continue;
      nearest = gap;
      if (!routes) entrance = (roadPaths[a][destination]?.length ?? Infinity) < (roadPaths[b][destination]?.length ?? Infinity) ? a : b;
      else {
        const length = Math.hypot(dx, dy);
        // A column already at a closed passage may plan from its own bank.
        const status = passStatus(pass, code);
        const cost = end => pass && !status && roadNodes[end] === pass ? Infinity
          : routes[end].distances[destination] + (end === a ? fraction : 1 - fraction) * length;
        entrance = cost(a) <= cost(b) ? a : b;
      }
    }
    return (routes ? routes[entrance]?.paths[destination] : roadPaths[entrance]?.[destination]) ?? [];
  }

  // Junctions and bends carry grain freely. Only flags on the road can cut it.
  const supplyRoutes = Object.fromEntries(camps.map((home, index) => [home.side,
    posts.map((_, destination) => roadPaths[posts.length + index][destination]?.filter(node => node < posts.length)),
  ]));

  function supplyIncome(home, points, receipts) {
    let income = 1;
    let external = 0;
    for (const [index, path] of supplyRoutes[home.side].entries()) {
      const post = points[index];
      if (!post || !secure(post, home.side)) continue;
      if (path.some(node => points[node].owner !== home.side)) continue;
      if (index === 0 || index === home.forwardPost || index === home.supplyPost) income += post.rate;
      else external += post.type === 'checkpoint' ? .35 : .75;
      if (post.awaitingSupply && receipts) receipts.push(post);
    }
    return income + Math.min(1.8, external);
  }

  function deployment(camp, slot, isCommander = false, order = openingOrders[slot]) {
    const formation = Math.floor(slot / SQUAD_SIZE);
    const formationSlot = slot % SQUAD_SIZE;
    const { squad, member } = order;
    const assault = isAssaultSquad(squad);
    const across = [0, -108, 108][formation] + [0, -49, 49][formationSlot % 3];
    const back = formationSlot < 3 ? 72 : 125;
    const post = [camp.supplyPost, 0, camp.forwardPost, camp.forwardPost, camp.forwardPost, -1][squad];
    const spacing = camp.gate ? .37 : .48;
    const setback = (isCommander ? 215 : back) + (camp.gate ? 88 : 45);
    // Start the southwest commander closer to the gate centre, clear of the outgoing field squad.
    const commanderStart = isCommander ? camp.side === 'ally' ? { x: camp.x - 318, y: camp.y + 12 }
      : commanderAidStations[camp.side] : null;
    const homeNode = posts.length + camps.indexOf(camp);
    const forkNode = camp.facing === 1 ? westNode : eastNode;
    const targetNode = order.targetNode ?? (squad === GATE_GUARD ? homeNode : assault ? forkNode : squad === CENTER_LINE ? 0 : undefined);
    const squadRole = order.squadRole ?? (
      squad === GATE_GUARD ? 'GATE_GUARD'
        : squad === SUPPLY ? 'SUPPLY_GARRISON'
        : squad === FORWARD ? 'FORWARD_GARRISON'
        : assault ? 'RESERVE_FORK'
        : 'FIELD_SQUAD'
    );
    const squadTactic = order.squadTactic ?? (
      squadRole === 'GATE_GUARD' || squadRole === 'SUPPLY_GARRISON' || squadRole === 'FORWARD_GARRISON'
        ? 'HOLD_CHOKEPOINT' : 'FORMATION_PUSH'
    );
    return {
      x: commanderStart?.x ?? camp.x - camp.facing * setback,
      y: commanderStart?.y ?? camp.y - camp.facing * across * spacing,
      squad, member, post, assault, formationSlot, facing: camp.facing,
      targetNode, squadRole, squadTactic, squadId: order.squadId ?? null,
      rallyNode: order.rallyNode ?? null,
    };
  }

  function gateOpen(state, gate) {
    if (gate.borderPass) {
      const { owner, vertical, halfSpan } = gate.borderPass;
      return owner && state.phase === 'fighting' && state.units.some(unit => unit.hp > 0 && !unit.structure && unit.side === owner &&
        Math.abs(vertical ? unit.y - gate.y : unit.x - gate.x) < 116 &&
        Math.abs(vertical ? unit.x - gate.x : unit.y - gate.y) < halfSpan - 19);
    }
    const entrance = gate.building ?? gate.headquarters;
    return Boolean(entrance) && state.phase === 'fighting' && gate.hp > 0 && state.units.some(unit =>
      !unit.structure && unit.side === gate.side && unit.hp > 0 &&
      Math.abs(unit.x - gate.x) < 116 && Math.abs(unit.y - gate.y) < entrance.halfSpan - 19);
  }

  const WARHORSE_HP = 520;
  const WARHORSE_REVIVE_TIME = 38;
  const WARHORSE_CALL_COST = 40;
  const MOUNT_SPECS = Object.freeze({
    foot: Object.freeze({ hp: WARHORSE_HP, baseSpeed: 425, revivesSeconds: WARHORSE_REVIVE_TIME, canDismount: true }),
    cavalry: Object.freeze({ hp: 800, baseSpeed: 480, revivesSeconds: WARHORSE_REVIVE_TIME, startsMounted: true, canDismount: true }),
    chariot: Object.freeze({ hp: 950, baseSpeed: 410, revivesSeconds: WARHORSE_REVIVE_TIME, startsMounted: true,
      canDismount: false, knockScale: 0, impactScale: 1.25 }),
  });

  function createWarhorse(home, index) {
    const { side, x, y, facing } = home;
    const spawn = { x: x + facing * 245, y: y + 48, facing };
    return { type: 'warhorse', index: -1 - index, profile: { role: 'mount' }, side, ...spawn, spawn,
      rider: null, hp: WARHORSE_HP, maxHp: WARHORSE_HP, mountBaseSpeed: MOUNT_SPECS.foot.baseSpeed, mountRelicBonus: 0,
      revivesSeconds: WARHORSE_REVIVE_TIME, fallenAt: null, reviveAt: null, lastHitAt: -Infinity, healCarry: 0 };
  }

  function create(random = Math.random, options = {}) {
    const activeCamps = options.cavalryTest ? cavalryArena.camps : camps;
    const pickPersona = side => {
      const forced = options.personas?.[side];
      if (forced && PERSONAS[forced]) return PERSONAS[forced];
      return PERSONAS[PERSONA_KEYS[Math.floor(random() * PERSONA_KEYS.length)]];
    };
    const seedBase = Math.floor(random() * 0xffffffff) >>> 0;
    const activeZones = options.cavalryTest || options.ecology === false ? [] :
      wildZones.map(zone => ({ ...zone, dens: zone.dens.map(den => ({ ...den, beast: null, respawnAt: Infinity })) }));
    const horses = options.cavalryTest ? null : Object.fromEntries(camps.map((home, index) => [home.side, createWarhorse(home, index)]));
    return {
      wildZones: activeZones,
      wildDens: activeZones.flatMap(zone => zone.dens),
      borderPasses: options.cavalryTest ? [] : borderPasses.map(site =>
        ({ ...site, gate: null, owner: null, guards: [], shotAt: 0 })),
      wallState: { active: allWalls },
      walls: {},
      stones: [],
      ...(horses ? { horses, horse: horses.ally } : {}),
      points: posts.map(post => ({ ...post, owner: null, claimant: null, held: 0, contested: false,
        awaitingSupply: false, medicineRestockAt: 0 })),
      passArrivals: new Set(),
      passBattleStarted: false,
      nextSquadId: 10,
      rngState: seedBase || 13579,
      combatRngState: (seedBase ^ 0x85ebca6b) >>> 0,
      combatRandom: options.combatRandom,
      armies: Object.fromEntries(activeCamps.map(({ side }, index) => {
        const persona = pickPersona(side);
        const strategistProfile = options.cavalryTest ? null : strategists.assignProfile(seedBase, index, options.strategists?.[side]);
        const openingRival = options.cavalryTest ? activeCamps.find(other => other.side !== side) : null;
        return [side, {
          ...ecology.createArmy(),
          gate: null,
          commander: null,
          strategist: null,
          strategistProfile,
          chargeReadyAt: 0,
          stanceReadyAt: 0,
          stanceThinkAt: 12 + ((seedBase >>> (index * 4)) & 15) / 4,
          battleStance: null,
          grain: 12,
          recruitAt: 8 + random() * .4,
          waves: 0,
          lastRecruitTime: -Infinity,
          income: 1,
          gateThreat: 0,
          persona,
          weights: { w1: persona.w1, w2: persona.w2 * (strategistProfile?.defense ?? 1),
            w3: persona.w3 * (strategistProfile?.attack ?? 1), w4: persona.w4 },
          minEngageRatio: persona.minEngageRatio,
          recruitTemplate: RECRUIT_TEMPLATES.balanced,
          decisionAt: options.cavalryTest ? CAVALRY_OPENING_DURATION : random() * .4,
          attackCamp: openingRival,
          secondaryAttackCamp: openingRival,
          topTarget: null,
          topScore: 0,
          criticalThreat: null,
          scoredTargets: [],
        }];
      })),
    };
  }

  function nextFrontierRandom(war) {
    war.rngState = (Math.imul(war.rngState || 13579, 1664525) + 1013904223) >>> 0;
    return war.rngState / 4294967296;
  }

  const secure = (post, side) => !post.inactive && post.owner === side && !post.contested && !post.claimant;
  const campIndexOf = camp => camps.indexOf(camp);
  const homeNodeOf = camp => posts.length + campIndexOf(camp);
  const neighborCampOf = camp => camps.find(other => other !== camp && other.facing === camp.facing);
  const isCampAlive = (state, camp) => Boolean(camp && state.units[state.frontier.armies[camp.side]?.gate]?.hp > 0);

  function allowedWildZones(state, side) {
    const zones = new Set(CAMP_ADJACENT_ZONES[side]);
    for (const opponent of state.frontier.armies[side]?.conqueredCamps ?? []) {
      for (const zone of CAMP_ADJACENT_ZONES[opponent]) zones.add(zone);
    }
    return zones;
  }

  function claimPost(state, point, index, side, cheered = false) {
    Object.assign(point, { owner: side, claimant: null, held: 0, awaitingSupply: side === 'ally' });
    const duration = 1.85;
    state.effects.push({ type: 'cue', cue: 'capture', id: ++state.cueId, x: point.x, y: point.y,
      name: point.name, side, post: index, cheered, life: duration, duration });
  }

  function breach(state, gate, side) {
    if (gate.campWall) {
      state.frontier.wallState.active &= ~wallMasks[gate.campWall.id];
      return;
    }
    const army = state.frontier.armies[side];
    if (!army || state.units[army.gate].hp <= 0) return;
    if (gate.borderPass) {
      const pass = gate.borderPass;
      if (side === pass.owner) return;
      resetBorderPass(state, pass, side);
      state.effects.push({ type: 'cue', cue: 'border-capture', id: ++state.cueId, x: pass.x, y: pass.y,
        name: pass.name, side, life: 1.85, duration: 1.85 });
    } else if (side !== gate.side) {
      army.conqueredCamps.add(gate.side);
    }
  }

  function resetBorderPass(state, pass, owner) {
    for (const { unit } of pass.guards) {
      if (unit?.hp > 0) {
        unit.hp = 0;
        ecology.recordDeath(state, unit);
      }
    }
    const hp = owner ? OWNED_BORDER_GATE_HP : BORDER_GATE_HP;
    Object.assign(pass.gate, { side: owner ?? 'garrison', hp, maxHp: hp });
    pass.owner = owner;
    pass.shotAt = state.time + 1.35;
    pass.guards = owner ? [{ unit: null, readyAt: state.time }, { unit: null, readyAt: state.time }] : [];
  }

  function unitBasePower(unit) {
    if (!unit || unit.hp <= 0 || unit.structure) return 0;
    const roleFactor = ecology.isEngine(unit) ? 2.6 : unit.profile.role === 'commander' ? 2.4
      : unit.profile.weapon === 'shield' ? 1.05
      : unit.profile.weapon === 'bow' ? 0.95 : 1.0;
    return roleFactor * (0.3 + 0.7 * (unit.hp / unit.maxHp));
  }

  function unitTargetCampSide(state, unit) {
    if (!unit || unit.marchToPass) return null;
    if (unit.targetNode >= posts.length && unit.targetNode < posts.length + camps.length) {
      const targetCamp = camps[unit.targetNode - posts.length];
      return targetCamp && targetCamp.side !== unit.side ? targetCamp.side : null;
    }
    if (unit.attackingCamp) return attackTarget(state, unit.side, unit.squad)?.side ?? null;
    return null;
  }

  function activeYardStation(unit, node) {
    const station = unit.yardStation;
    return station?.node === node && station.route === unit.march && station.stop === unit.march?.next ? station : null;
  }

  function freePostStation(state, unit, node, preferred, keepPreferred = false) {
    const post = state.frontier.points[node];
    const occupied = [];
    for (const other of state.units) {
      if (other === unit || other.hp <= 0 || other.structure) continue;
      if (inPost(post, other, POST_APPROACH_BUFFER)) occupied.push(other);
      if (other.side !== unit.side) continue;
      const yard = activeYardStation(other, node);
      if (yard?.point) occupied.push(yard.point);
      if (other.squadRole === 'RALLYING' && other.rallyNode === node && other.rallyStation?.node === node) {
        occupied.push(other.rallyStation);
      }
    }

    const free = position => !occupied.some(other => distanceSquared(position, other) < POST_STATION_GAP ** 2);
    if (keepPreferred && inPost(post, preferred) && free(preferred) && canWalk(post, preferred)) return preferred;
    let best = Infinity;
    let chosen = null;
    for (const station of postStations[node]) {
      const cost = distanceSquared(station, preferred);
      if (cost >= best || !free(station)) continue;
      best = cost;
      chosen = station;
    }
    return chosen;
  }

  function yardWaypoint(state, unit, goal, index) {
    const nearYard = inPost(goal, unit, POST_APPROACH_BUFFER);
    const station = activeYardStation(unit, index);
    if (nearYard && station?.point) return waypoint(unit, station.point, index);
    if (nearYard && station?.retryAt > state.time) return unit;

    const { camp, member } = unit;
    const contesting = unit.attackingCamp || unit.squadRole === 'FIELD_SQUAD' || (index === 0 && member >= GARRISON_LIMIT);
    const columns = contesting ? 4 : 3;
    const slot = member % (contesting ? 12 : GARRISON_LIMIT);
    const rank = Math.floor(slot / columns);
    let depth = contesting ? rank - 1 : (slot % 2) * 2 - 1;
    let xOffset = (slot % columns - (columns - 1) / 2) * 71 * camp.facing;
    if (contesting && unit.squadTactic === 'HOLD_CHOKEPOINT') {
      const frontDir = Math.sign(CENTER.x - goal.x) || camp.facing;
      if (unit.profile.weapon === 'shield') xOffset = frontDir * 68 + ((slot % 2) - 0.5) * 32;
      else if (unit.profile.weapon === 'bow') xOffset = -frontDir * 72 - (slot % 2) * 34;
    } else if (contesting && unit.profile.weapon === 'bow') {
      const approachDir = Math.sign(goal.x - unit.x) || camp.facing;
      xOffset -= approachDir * 56;
    }
    const maxXOffset = Math.max(24, goal.halfWidth - 36);
    const maxYOffset = Math.max(24, goal.halfDepth - 28);
    const clampedX = Math.max(-maxXOffset, Math.min(maxXOffset, xOffset));
    const clampedY = !secure(goal, unit.side)
      ? Math.max(-maxYOffset, Math.min(maxYOffset, depth * 78))
      : depth * 78;
    const preferred = { x: goal.x + clampedX, y: goal.y + clampedY };
    if (!nearYard) return waypoint(unit, preferred, index);
    const point = freePostStation(state, unit, index, preferred, true);
    unit.yardStation = { node: index, route: unit.march, stop: unit.march?.next, point, retryAt: state.time + .25 };
    return point ? waypoint(unit, point, index) : unit;
  }

  function marchStops(unit, destination, assemble, code) {
    const stops = roadPath(unit, destination, code).slice(0, -1);
    const crossing = destination > 0 ? stops.indexOf(0) : -1;
    if (crossing >= 0) {
      const eastbound = stops[crossing + 1] === eastNode;
      const entryFork = eastbound ? westNode : eastNode;
      const lane = siegeCrossings[eastbound ? 1 : 0];
      const entry = lane[eastbound ? 0 : 1];
      const exit = lane[eastbound ? 1 : 0];
      const entering = stops[crossing - 1] === entryFork;
      stops.splice(crossing, 1, ...(entering ? [entry, exit] : [exit]).map(point => nodes.indexOf(point)));
      if (crossing === 1 && entering && canWalk(unit, entry)) stops.shift();
    }
    if (destination !== 0 || !stops.length) return stops;
    // Keep the north and south branches on their own sides of the road until the pass.
    const fork = stops.pop();
    const branch = roadNodes[stops.at(-1)] ?? unit;
    const lane = passLanes[fork === westNode ? 0 : 1][branch.y < CENTER.y ? 0 : 1];
    return [...stops, ...lane.slice(0, assemble ? 1 : 2).map(point => nodes.indexOf(point))];
  }

  function assemblyWaypoint(unit) {
    const { camp, member } = unit;
    const [merge] = passLanes[camp.facing === 1 ? 0 : 1][camp.y < CENTER.y ? 0 : 1];
    const x = merge.x + camp.facing * (ASSEMBLY_START + 35 + member % 6 * 62);
    const y = merge.y + Math.sign(camp.y - CENTER.y) * (65 + Math.floor(member / 6) * 52);
    return waypoint(unit, { x, y }, nodes.indexOf(merge));
  }

  function march(state, unit, destination, assemble = false) {
    const { points } = state.frontier;
    const code = destination === 0 || assemble ? 0 : unit.retreating
      ? ownedPassCode(state.frontier, unit.side) : passRouteCode(state, unit.side);
    if (unit.march?.destination !== destination || unit.march.assemble !== assemble || unit.march.code !== code) {
      unit.march = { destination, assemble, code, stops: marchStops(unit, destination, assemble, code), next: 0 };
    }
    const { stops } = unit.march;
    const targetCamp = camps[destination - posts.length];
    while (unit.march.next < stops.length) {
      const index = stops[unit.march.next];
      const post = points[index];
      const pass = nodes[index];
      if (pass.ends && state.frontier.borderPasses.some(site => site.id === pass.id && site.owner !== unit.side && site.gate.hp > 0)) {
        return pass;
      } else if (post) {
        if (targetCamp && targetCamp.side !== unit.side && !ecology.isEngine(unit) &&
            (index === targetCamp.forwardPost || index === targetCamp.supplyPost) && !secure(post, unit.side)) {
          return yardWaypoint(state, unit, post, index);
        }
        if (!inPost(post, unit) || Math.abs(unit.y - post.y) > 29) {
          const passage = { x: post.x, y: post.y + (unit.member % 3 - 1) * 19 };
          return waypoint(unit, passage, index);
        }
      } else if (distanceSquared(unit, nodes[index]) > 45 ** 2) {
        return waypoint(unit, nodes[index], index);
      }
      unit.march.next++;
    }
    if (assemble) return assemblyWaypoint(unit);
    const post = points[destination];
    return post ? yardWaypoint(state, unit, post, destination) : waypoint(unit, nodes[destination], destination);
  }

  const trailNodes = [...nodes, ...facilityStops, ...camps.map(strategistStation), ...arena.wildDens.map(den => den.center)];
  const trailObstacles = [...barriers, ...economicBarriers, ...passWings];
  for (const zone of wildZones) {
    for (const [x, y] of zone.outline) {
      const gap = Math.hypot(x - zone.center.x, y - zone.center.y);
      const outside = { x: x + (x - zone.center.x) * 75 / gap, y: y + (y - zone.center.y) * 75 / gap };
      if (insideBanks(outside.x, outside.y)) trailNodes.push(outside);
    }
  }
  for (let y = 330; y < bottom - 75; y += 425) {
    for (let x = 375; x < right - 75; x += 460) {
      if (trailObstacles.some(rock => (rock.x - x) ** 2 + (rock.y - y) ** 2 < (rock.radius + 30) ** 2)) continue;
      trailNodes.push({ x, y });
    }
  }

  function hunterTrailCost(from, to, length) {
    let exposure = 0;
    for (const t of [.25, .5, .75]) {
      const x = from.x + (to.x - from.x) * t;
      const y = from.y + (to.y - from.y) * t;
      if (inWildTerrain(x, y)) continue;
      if (posts.some(post => !post.passId && (post.x - x) ** 2 + (post.y - y) ** 2 < (post.type === 'plaza' ? 690 : 315) ** 2)) exposure += 2;
      else if (isRoadPoint(x, y) && !campEnclosures.some(({ polygon: [a, , b] }) =>
        y >= a.y && y <= b.y && x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x))) exposure += .6;
    }
    return length * (1 + exposure / 3);
  }

  const trailLinks = trailNodes.map((a, i) => trailNodes.flatMap((b, j) =>
    i !== j && distanceSquared(a, b) < 1090 ** 2 && canWalk(a, b)
      ? [{ j, length: distance(a, b), hunterCost: hunterTrailCost(a, b, distance(a, b)) }] : []));

  function planTrail(unit, goal) {
    const open = new Set();
    const hunting = unit.special === 'hunter';
    const cost = (a, b, gap = distance(a, b)) => hunting ? hunterTrailCost(a, b, gap) : gap;
    let approach = Infinity;
    let final;
    const best = trailNodes.map((point, i) => {
      const gap = distance(unit, point);
      if (gap > 1050 || !trailClear(unit, unit, point)) return Infinity;
      open.add(i);
      return cost(unit, point, gap);
    });
    const predecessor = new Map();
    const closed = new Set();
    while (open.size) {
      let current;
      let estimate = Infinity;
      for (const index of open) {
        const length = best[index] + distance(trailNodes[index], goal);
        if (length >= estimate) continue;
        current = index;
        estimate = length;
      }
      if (estimate >= approach) break;
      open.delete(current);
      const point = trailNodes[current];
      if (distanceSquared(point, goal) < 1090 ** 2 && trailClear(unit, point, goal)) {
        const total = best[current] + cost(point, goal);
        if (total < approach) {
          approach = total;
          final = current;
        }
      }
      closed.add(current);
      for (const { j, length, hunterCost } of trailLinks[current]) {
        const next = best[current] + (hunting ? hunterCost : length);
        if (closed.has(j) || next >= best[j] || !trailClear(unit, point, trailNodes[j])) continue;
        best[j] = next;
        predecessor.set(j, current);
        open.add(j);
      }
    }
    if (final === undefined) return trailClear(unit, unit, goal) ? [goal] : [];
    const path = [goal];
    for (let index = final; index !== undefined; index = predecessor.get(index)) path.unshift(trailNodes[index]);
    return path;
  }

  function trailWaypoint(state, unit, goal) {
    if (trailClear(unit, unit, goal) && (unit.special !== 'hunter' || distanceSquared(unit, goal) <= 475 ** 2 ||
        hunterTrailCost(unit, goal, 1) === 1)) return goal;
    let route = unit.trailRoute;
    if (!route || distanceSquared(route.goal, goal) > 155 ** 2 || route.retryAt <= state.time) {
      const points = planTrail(unit, goal);
      route = unit.trailRoute = { goal: { x: goal.x, y: goal.y }, points, next: 0, retryAt: state.time + (points.length ? 2.2 : .65) };
    }
    while (route.points[route.next] && distanceSquared(route.points[route.next], unit) < 24 ** 2) route.next++;
    return route.points[route.next] ?? unit;
  }

  const wildWaypoint = (state, unit, zone) => trailWaypoint(state, unit, zone.center);

  function trailDistance(unit, goal) {
    if (trailClear(unit, unit, goal)) return hunterTrailCost(unit, goal, distance(unit, goal));
    const path = planTrail(unit, goal);
    return path.length ? path.reduce((total, point, index) => {
      const previous = path[index - 1] ?? unit;
      return total + hunterTrailCost(previous, point, distance(previous, point));
    }, 0) : Infinity;
  }

  function commandedTarget(state, unit) {
    if (unit.manualOrder?.type !== 'target') return null;
    const target = state.units[unit.manualOrder.targetIndex];
    return target?.hp > 0 && target.side !== unit.side && !target.neutral && target.special !== 'strategist' ? target : null;
  }

  function commandedFortification(state, unit) {
    const target = commandedTarget(state, unit);
    return target?.structure ? target : null;
  }

  function aimedFortification(state, side, point) {
    let selected = null;
    let nearest = 87;
    for (const gate of state.frontier.collisionGates) {
      if (gate.side === side || gate.hp <= 0) continue;
      const gap = distance(gate, point);
      if (gap >= nearest) continue;
      nearest = gap;
      selected = gate;
    }
    for (const wall of Object.values(state.frontier.walls)) {
      if (wall.side === side || wall.hp <= 0) continue;
      const gap = distance(wallPoint(wall.campWall, point), point);
      if (gap < 38 && gap < nearest) {
        nearest = gap;
        selected = wall;
      }
    }
    return selected;
  }

  function attackBank(unit, target) {
    if (target.borderPass) {
      const { borderPass: pass } = target;
      const side = Math.sign(pass.vertical ? unit.y - pass.y : unit.x - pass.x) || 1;
      return alongPass(pass, side * 111);
    }
    if (target.campWall) {
      const { campWall: wall } = target;
      const contact = wallPoint(wall, unit);
      const dx = wall.a.x === wall.b.x ? Math.sign(unit.x - contact.x) || unit.facing : 0;
      const dy = dx ? 0 : Math.sign(unit.y - contact.y) || 1;
      return boundaryPoint(contact.x + dx * 86, contact.y + dy * 86);
    }
    return { x: target.x + target.facing * 109, y: target.y };
  }

  function nearestSafeNode(state, unit) {
    const { points } = state.frontier;
    const { camp, side } = unit;
    let best = homeNodeOf(camp);
    let length = distance(unit, camp);
    for (const [i, point] of points.entries()) {
      if (!secure(point, side)) continue;
      const gap = distance(unit, point);
      if (gap >= length || state.units.some(foe =>
        foe.hp > 0 && foe.side !== side && ecology.combatant(foe) && distanceSquared(foe, point) <= 325 ** 2)) continue;
      best = i;
      length = gap;
    }
    return best;
  }

  function commandedGoal(state, unit) {
    const order = unit.tacticalOrder;
    if (order?.kind === 'withdraw') {
      const previous = state.frontier.points[order.node];
      if (order.node == null || previous && !secure(previous, unit.side)) order.node = nearestSafeNode(state, unit);
      if (order.node === homeNodeOf(unit.camp) && distanceSquared(unit, unit.camp) < 580 ** 2) {
        const { x, y, facing } = unit.camp;
        return trailWaypoint(state, unit, { x: x - facing * 135, y: y + ((unit.member ?? unit.index) % 5 - 2) * 40 });
      }
      const post = state.frontier.points[order.node];
      if (post && inPost(post, unit)) return unit;
      return march(state, unit, order.node);
    }
    if (order?.kind === 'hold') return trailWaypoint(state, unit, order.point);
    const target = commandedTarget(state, unit);
    if (target) {
      const goal = target.structure ? attackBank(unit, target) : target;
      const waypoint = trailWaypoint(state, unit, goal);
      if (waypoint !== unit || canFight(unit, target)) unit.orderLostAt = null;
      else if ((unit.orderLostAt ??= state.time) + 8 <= state.time) {
        unit.manualOrder = null;
        unit.orderLostAt = null;
        return null;
      }
      return waypoint;
    }
    if (unit.manualOrder?.type === 'move') {
      const { point } = unit.manualOrder;
      if (distanceSquared(unit, point) > 32 ** 2) return trailWaypoint(state, unit, point);
    }
    unit.manualOrder = null;
    return null;
  }

  function siegeTarget(state, unit) {
    if (unit.manualOrder) return commandedTarget(state, unit);
    const army = state.frontier.armies[unit.side];
    const { camp } = unit;
    const current = unit.siegeOrder;
    const obstacle = order => {
      march(state, unit, order.node);
      const { stops, next } = unit.march;
      for (let i = next; i < stops.length; i++) {
        const pass = nodes[stops[i]];
        if (!pass.ends) continue;
        const gate = state.frontier.borderPasses.find(site => site.id === pass.id)?.gate;
        if (gate?.hp > 0 && gate.side !== unit.side) return gate;
      }
      return order.gate;
    };
    if (current?.gate.hp > 0) {
      if (army.attackCamp?.side === current.gate.side) {
        current.confirmedAt = state.time;
        return obstacle(current);
      }
      if (state.time - current.confirmedAt < 15) return obstacle(current);
      let escorts = 0;
      for (const soldier of state.units) {
        if (soldier.side !== unit.side || soldier.hp <= 0 || soldier.targetNode !== current.node ||
            !['warrior', 'tank'].includes(soldier.profile.role) || distanceSquared(soldier, unit) > 650 ** 2) continue;
        if (++escorts >= 2) return obstacle(current);
      }
    }
    const target = isCampAlive(state, army.attackCamp) ? army.attackCamp
      : state.arena.camps.filter(other => other.side !== unit.side && isCampAlive(state, other))
        .sort((a, b) => distanceSquared(camp, a) - distanceSquared(camp, b))[0];
    if (!target) return null;
    const gate = state.units[state.frontier.armies[target.side].gate];
    unit.siegeOrder = { gate, node: homeNodeOf(target), confirmedAt: state.time };
    return obstacle(unit.siegeOrder);
  }

  function siegeWaypoint(state, unit, gate) {
    if (unit.manualOrder) return commandedGoal(state, unit);
    return march(state, unit, unit.siegeOrder.node);
  }

  function attackTarget(state, side, squad) {
    const army = state.frontier.armies[side];
    return squad === SECOND_ATTACK ? army.secondaryAttackCamp : army.attackCamp;
  }

  function atPassApproach({ x, y }) {
    return Math.abs(x - CENTER.x) <= PASS_APPROACH_DISTANCE && Math.abs(y - CENTER.y) <= PASS_LANE_OFFSET + 90;
  }

  function gateGuardWaypoint(unit) {
    const { camp, member } = unit;
    const { x, y, facing } = camp;
    const { halfSpan } = camp.gate ?? camp.headquarters;
    const wallDistance = point => facing * (point.x - x);
    const closed = closedGates(unit);
    const canReach = (from, to) => !firstBarrier(from, to, closed);
    // Leave the southwest gatehouse and south wall clear of this sentry's silhouette.
    const southwestSentry = camp.side === 'ally' && member === 1;
    const station = southwestSentry
      ? { x: x - 232, y: y - 110 }
      : { x: x - facing * (member === 2 ? 180 : 122), y: y + [-76, 76, 0][member] };
    if (unit.profile.role === 'commander') Object.assign(station, { x: x - facing * 215, y });
    const insideDoor = { x: x - facing * 110, y };
    const outsideDoor = { x: x + facing * 110, y };

    // Commit to the crossing or sidestep until it is reached or the route is blocked again.
    const next = unit.guardReturnWaypoint;
    if (next && distanceSquared(unit, next) > 12 ** 2 && canReach(unit, next)) return next;
    unit.guardReturnWaypoint = null;

    const inside = wallDistance(unit) < -BODY_CLEARANCE;
    if (!inside && Math.abs(unit.y - y) <= 22 && canReach(unit, insideDoor)) {
      unit.guardReturnWaypoint = insideDoor;
      return insideDoor;
    }
    const goal = inside ? station : outsideDoor;
    if (canReach(unit, goal)) {
      if (southwestSentry && inside && distanceSquared(unit, goal) <= 7 ** 2) unit.facing = facing;
      return goal;
    }

    // A soldier pressed against a wall may need clearance before turning toward the door.
    const side = inside ? -facing : facing;
    const detours = [65, 112, 158].map(gap => ({ x: unit.x + gap * side, y: unit.y }));
    if (inside) detours.unshift(insideDoor);
    else detours.unshift({ x: outsideDoor.x,
      y: y + (Math.sign(unit.y - y) || 1) * Math.max(Math.abs(unit.y - y) + 45, halfSpan + 75) });
    const detour = [...detours, ...nodes].find(point => distanceSquared(camp, point) < 480 ** 2 &&
      distanceSquared(unit, point) > 12 ** 2 && (wallDistance(point) < 0) === inside &&
      canReach(unit, point) && canReach(point, goal));
    unit.guardReturnWaypoint = detour ?? null;
    return detour ?? unit;
  }

  function reserveRallyStation(state, unit, node) {
    const post = state.frontier.points[node];
    const current = unit.rallyStation;
    if (current?.node === node) return current;

    // Keep the weapon ranks and use another space when an earlier wave is still there.
    const front = Math.sign(CENTER.x - post.x) || unit.camp.facing;
    const rank = unit.profile.weapon === 'shield' ? 68 : unit.profile.weapon === 'bow' ? -72 : 12;
    const preferred = { x: post.x + front * rank, y: post.y + ((unit.member % 3) - 1) * 64 };
    const reserved = freePostStation(state, unit, node, preferred);
    if (!reserved) return null;
    unit.rallyStation = { ...reserved, node };
    return unit.rallyStation;
  }

  function rallyWaypoint(state, unit) {
    const { points } = state.frontier;
    const node = unit.rallyNode ?? homeNodeOf(unit.camp);
    const { camp } = unit;
    if (node >= posts.length) {
      const stage = {
        x: camp.x + camp.facing * (235 + (unit.member % 3) * 44),
        y: camp.y + ((unit.member % 3) - 1) * 56,
      };
      return waypoint(unit, stage, node);
    }
    const post = points[node];
    if (!inPost(post, unit, POST_APPROACH_BUFFER)) return march(state, unit, node);
    const station = reserveRallyStation(state, unit, node);
    return station ? waypoint(unit, station, node) : unit;
  }

  function formationEscortWaypoint(state, unit, destNode) {
    if (unit.profile.weapon !== 'bow' || !unit.squadId) return null;
    const goalPos = roadNodes[destNode];
    const myDist = distance(unit, goalPos);
    let escort = null;
    let escortDist = Infinity;
    for (const ally of state.units) {
      if (ally === unit || ally.hp <= 0 || ally.structure || ally.side !== unit.side) continue;
      if (ally.squadId !== unit.squadId || ally.targetNode !== destNode) continue;
      if (ally.profile.weapon !== 'shield' && ally.profile.weapon !== 'spear') continue;
      if (distanceSquared(unit, ally) > 420 ** 2) continue;
      const d = distance(ally, goalPos);
      if (d > myDist + 36 && d < escortDist) {
        escort = ally;
        escortDist = d;
      }
    }
    if (!escort) return null;
    const backDirX = unit.x - goalPos.x;
    const backDirY = unit.y - goalPos.y;
    const len = Math.hypot(backDirX, backDirY) || 1;
    return {
      x: escort.x + (backDirX / len) * 90,
      y: escort.y + (backDirY / len) * 90 + ((unit.member % 3) - 1) * 28,
    };
  }

  function objective(state, unit) {
    if (unit.profile.role === 'commander' && unit.index !== (state.roomControls?.[unit.side] ?? state.selected)) {
      const alive = state.units.filter(ally => ally.hp > 0 && ecology.combatant(ally));
      const retreat = unit.retreating ? commanderRetreat(state, unit, alive) : null;
      return retreat?.goal ?? commandedGoal(state, unit) ?? commanderObjective(state, unit, alive);
    }
    const directed = commandedGoal(state, unit);
    if (directed) return directed;
    const { points, passBattleStarted } = state.frontier;
    if (unit.squadRole === 'GATE_GUARD' || unit.squad === GATE_GUARD) return gateGuardWaypoint(unit);

    if (unit.homeRelief) {
      const target = unit.targetNode ?? homeNodeOf(unit.camp);
      const army = state.frontier.armies[unit.side];
      const threatActive = army.gateThreat > 0 || army.criticalThreat?.node === target ||
        (target < posts.length && !secure(points[target], unit.side));
      if (threatActive) {
        if (target >= posts.length) {
          if (distanceSquared(unit, unit.camp) > 550 ** 2) return march(state, unit, target);
          return waypoint(unit, {
            x: unit.camp.x + unit.camp.facing * 155,
            y: unit.camp.y + (unit.member % 3 - 1) * 44,
          }, target);
        }
        return march(state, unit, target);
      }
      unit.homeRelief = false;
      unit.squadRole = 'FIELD_SQUAD';
      unit.targetNode = 0;
      unit.post = 0;
    }

    if (unit.squadRole === 'RALLYING') return rallyWaypoint(state, unit);

    // Phase 1 opening march & fork assembly before dynamic takeover.
    if (unit.profile.weapon === 'bow' && unit.marchToPass) {
      if (!passBattleStarted || !atPassApproach(unit)) return march(state, unit, 0, unit.attackingCamp && !passBattleStarted);
      unit.marchToPass = false;
    }
    if (unit.squadRole === 'RESERVE_FORK') {
      const fork = unit.camp.facing === 1 ? west : east;
      const pastFork = (unit.x - fork.x) * unit.camp.facing >= ASSEMBLY_START;
      if (!passBattleStarted || (unit.marchToPass && !pastFork)) return march(state, unit, 0, true);
      unit.marchToPass = false;
      const fallbackCamp = state.frontier.armies[unit.side].attackCamp;
      if (unit.attackingCamp && fallbackCamp && (unit.targetNode === westNode || unit.targetNode === eastNode)) {
        return march(state, unit, posts.length + camps.indexOf(fallbackCamp));
      }
    }

    const dest = unit.targetNode ?? unit.post;
    if (dest < posts.length) {
      const post = points[dest];
      if (dest === 0 && unit.member >= GARRISON_LIMIT && unit.squadRole !== 'FIELD_SQUAD') {
        if (secure(post, unit.side) && unit.march?.destination === 0 && unit.march.next === unit.march.stops.length) {
          const x = post.x - unit.camp.facing * (250 + Math.floor((unit.member - 3) / 3) * 62);
          const y = post.y + ((unit.member - 3) % 3 - 1) * 68;
          return waypoint(unit, { x, y }, 0);
        }
      } else if (inPost(post, unit)) {
        unit.guardPost = dest;
      }
    }

    const closeToPost = dest < posts.length && inPost(points[dest], unit, POST_APPROACH_BUFFER);
    const escortGoal = closeToPost ? null : formationEscortWaypoint(state, unit, dest);
    if (escortGoal) {
      if (unit.march?.destination !== dest) march(state, unit, dest);
      return waypoint(unit, escortGoal, dest);
    }
    return march(state, unit, dest);
  }

  const roadLengths = roadPaths.map(row => row.map(path => path.reduce((length, node, i) =>
    i ? length + distance(roadNodes[path[i - 1]], roadNodes[node]) : 0, 0)));

  // Units may be between two road nodes. Project onto the nearest segment,
  // then take the shorter remaining route through either end.
  function remainingRoadLength(unit, destination, code = 0) {
    const direct = distance(unit, roadNodes[destination]);
    if (direct < 260) return direct;
    const lengths = code ? perimeterRouteMap(code).map(route => route.distances) : roadLengths;
    let closest = Infinity;
    let remaining = direct;
    for (const [a, b, pass] of code ? roadLinks : coreRoadLinks) {
      if (!passStatus(pass, code)) continue;
      const start = roadNodes[a];
      const end = roadNodes[b];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const fraction = Math.max(0, Math.min(1, ((unit.x - start.x) * dx + (unit.y - start.y) * dy) / (dx * dx + dy * dy)));
      const offset = Math.hypot(unit.x - start.x - fraction * dx, unit.y - start.y - fraction * dy);
      if (offset >= closest) continue;
      closest = offset;
      const length = Math.hypot(dx, dy);
      remaining = offset + Math.min(fraction * length + (lengths[a][destination] ?? Infinity),
        (1 - fraction) * length + (lengths[b][destination] ?? Infinity));
    }
    return remaining;
  }

  function commanderAidStation(unit) {
    return commanderAidStations[unit.side];
  }

  function commanderCampSafe(state, unit, alive = state.units) {
    const station = commanderAidStation(unit);
    return state.units[state.frontier.armies[unit.side]?.gate]?.hp > 0 &&
      !alive.some(foe => foe.side !== unit.side && foe.hp > 0 && ecology.combatant(foe) &&
        distanceSquared(foe, station) < 300 ** 2 && canFight(foe, station));
  }

  function commanderRetreat(state, unit, alive) {
    const { points } = state.frontier;
    if (state.units[state.frontier.armies[unit.side]?.gate]?.hp <= 0) return null;
    const { medicine } = unit;
    const home = homeNodeOf(unit.camp);
    const station = commanderAidStation(unit);
    const safeCamp = commanderCampSafe(state, unit, alive);
    const atCamp = safeCamp && distanceSquared(unit, station) <= station.radius ** 2;
    if (atCamp) return { arrived: true, camp: true, goal: unit };
    let node = home;
    const code = ownedPassCode(state.frontier, unit.side);
    let shortest = !safeCamp ? Infinity : canWalk(unit, station) ? distance(unit, station)
      : remainingRoadLength(unit, home, code) + distance(unit.camp, station);
    if (!medicine.returnToAidStation || !safeCamp) {
      for (const [index, point] of points.entries()) {
        if (point.inactive || !secure(point, unit.side) ||
            (!medicine.carried && !medicineAvailable(state, point, unit.side)) ||
            alive.some(foe => foe.side !== unit.side && ecology.combatant(foe) && distanceSquared(foe, point) <= 360 ** 2)) continue;
        const length = remainingRoadLength(unit, index, code);
        if (length < shortest) {
          node = index;
          shortest = length;
        }
      }
    }
    if (node !== home) {
      const arrived = inPost(points[node], unit);
      return { arrived, goal: arrived ? unit : march(state, unit, node) };
    }
    if (!safeCamp) return { arrived: false, goal: commanderObjective(state, unit, alive, true) };
    const goal = distanceSquared(unit, unit.camp) <= 640 ** 2
      ? waypoint(unit, station, nodes.indexOf(station)) : march(state, unit, home);
    return { arrived: false, goal };
  }

  function commanderObjective(state, unit, alive, seekCover = false) {
    const { armies } = state.frontier;
    const army = armies[unit.side];
    const urgentNode = army.criticalThreat?.node;
    const attackNode = army.attackCamp ? homeNodeOf(army.attackCamp) : null;
    const { camp } = unit;
    const distanceFromGate = soldier => camp.facing * (soldier.x - camp.x);
    let escort;
    let bestPriority = 0;
    let bestDistance = Infinity;
    const squadSizes = seekCover ? new Map() : null;
    if (squadSizes) {
      for (const soldier of alive) {
        if (soldier.side !== unit.side || !ecology.regular(soldier) || soldier.cavalryRun || soldier.squadId == null) continue;
        squadSizes.set(soldier.squadId, (squadSizes.get(soldier.squadId) ?? 0) + 1);
      }
    }
    for (const soldier of alive) {
      if (soldier.side !== unit.side || !ecology.regular(soldier) ||
          (seekCover && soldier.cavalryRun)) continue;
      let priority = squadSizes ? squadSizes.get(soldier.squadId) ?? 1
        : urgentNode !== undefined && soldier.targetNode === urgentNode ? 4
        : soldier.squadRole === 'FIELD_SQUAD' ? (attackNode !== null && soldier.targetNode === attackNode ? 3 : 2)
        : soldier.squadRole === 'RESERVE_FORK' ? 1 : 0;
      if (!seekCover && priority > 0 && priority < 4 && distanceFromGate(unit) < 600 && distanceFromGate(soldier) > 145) priority += .5;
      const gap = distanceSquared(unit, soldier);
      if (!priority || priority < bestPriority || (priority === bestPriority && gap >= bestDistance)) continue;
      escort = soldier;
      bestPriority = priority;
      bestDistance = gap;
    }
    if (!seekCover && urgentNode !== undefined && bestPriority < 4) {
      unit.targetNode = urgentNode;
      if (urgentNode === homeNodeOf(unit.camp) && distanceSquared(unit, unit.camp) <= 550 ** 2) {
        return waypoint(unit, { x: unit.camp.x + unit.camp.facing * 144, y: unit.camp.y }, urgentNode);
      }
      return march(state, unit, urgentNode);
    }
    if (!escort) {
      if (seekCover) return unit;
      const home = homeNodeOf(unit.camp);
      const station = commanderAidStation(unit);
      unit.targetNode = home;
      return distanceSquared(unit, unit.camp) <= 640 ** 2
        ? waypoint(unit, station, nodes.indexOf(station)) : march(state, unit, home);
    }
    const destination = escort.targetNode ?? escort.rallyNode ?? escort.post;
    unit.targetNode = destination;
    const next = nodes[escort.march?.stops[escort.march.next]] ?? roadNodes[destination] ?? unit.camp;
    const dx = next.x - escort.x;
    const dy = next.y - escort.y;
    const length = Math.hypot(dx, dy);
    const goal = { x: escort.x - (length > 20 ? dx / length : unit.camp.facing) * 104,
      y: escort.y - (length > 20 ? dy / length : 0) * 104 };
    return waypoint(unit, goal, nodes.indexOf(next));
  }

  function getConnectedOwnedSpawns(state, camp, alive) {
    const { points } = state.frontier;
    const homeNode = homeNodeOf(camp);
    const spawns = [homeNode];
    const visited = new Set([homeNode]);
    const queue = [homeNode];
    for (const current of queue) {
      for (const next of roadNeighbors[current]) {
        if (visited.has(next)) continue;
        visited.add(next);
        if (next < posts.length) {
          if (secure(points[next], camp.side)) {
            spawns.push(next);
            queue.push(next);
          }
        } else if (next >= coreRoadNodes.length - 6) {
          // Road bends and forks do not block friendly spawn connectivity.
          queue.push(next);
        }
      }
    }
    // Never treat an isolated forward post as spawn if enemies are contesting its radius.
    return spawns.filter(node => {
      if (node === homeNode) return true;
      const p = roadNodes[node];
      return alive.every(u => u.side === camp.side || distanceSquared(u, p) > 360 ** 2);
    });
  }

  function getSafeRallyNode(state, camp, alive = state.units.filter(u => u.hp > 0 && ecology.combatant(u)), ownSpawns = null, targetNode = null) {
    const { points } = state.frontier;
    const homeNode = homeNodeOf(camp);
    if (alive.some(u => u.side !== camp.side && distanceSquared(u, camp) < 520 ** 2)) {
      return homeNode;
    }
    const spawns = ownSpawns ?? getConnectedOwnedSpawns(state, camp, alive);
    const forwardSpawns = spawns.filter(n => n !== homeNode);
    if (targetNode !== null && targetNode !== undefined && forwardSpawns.length > 0) {
      let best = forwardSpawns[0];
      let bestDist = Infinity;
      for (const s of forwardSpawns) {
        const d = roadLengths[s][targetNode];
        if (d < bestDist) {
          bestDist = d;
          best = s;
        }
      }
      return best;
    }
    let best = homeNode;
    for (const idx of [camp.supplyPost, camp.forwardPost, 0]) {
      const post = points[idx];
      if (!secure(post, camp.side)) break;
      const hasThreat = alive.some(u => u.side !== camp.side && distanceSquared(u, post) <= 360 ** 2);
      if (hasThreat) break;
      best = idx;
    }
    return best;
  }

  function rallyPost(state, camp) {
    const node = getSafeRallyNode(state, camp);
    return node < posts.length ? state.frontier.points[node] : null;
  }

  function computeHostileDijkstra(state, camp, alive, ownSpawns) {
    const cfg = DISPATCH_CONFIG;
    const { points } = state.frontier;
    const n = roadNodes.length;
    const code = passRouteCode(state, camp.side);
    const links = code ? roadLinks : coreRoadLinks;
    const linkThreat = new Float64Array(links.length);
    const nodeThreat = new Float64Array(n);

    for (const unit of alive) {
      if (unit.side === camp.side) continue;
      const pwr = unitBasePower(unit) * cfg.powerScale;
      let bestLink = -1;
      let bestDist2 = 680 ** 2;
      for (let i = 0; i < links.length; i++) {
        const [a, b] = links[i];
        const sa = roadNodes[a];
        const sb = roadNodes[b];
        const dx = sb.x - sa.x;
        const dy = sb.y - sa.y;
        const t = Math.max(0, Math.min(1, ((unit.x - sa.x) * dx + (unit.y - sa.y) * dy) / (dx * dx + dy * dy)));
        const d2 = (unit.x - sa.x - t * dx) ** 2 + (unit.y - sa.y - t * dy) ** 2;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          bestLink = i;
        }
      }
      if (bestLink >= 0) linkThreat[bestLink] += pwr;
      for (let v = 0; v < n; v++) {
        if (distanceSquared(unit, roadNodes[v]) <= 480 ** 2) nodeThreat[v] += pwr * 0.35;
      }
    }

    const neighbor = neighborCampOf(camp);
    const neighborAlive = isCampAlive(state, neighbor);
    const ownsKeep = secure(points[0], camp.side);
    const neighborSoldiers = neighborAlive
      ? alive.reduce((n, u) => n + Number(u.side === neighbor.side && u.profile.role !== 'commander'), 0)
      : 0;
    const crossBridgePenalty = !neighborAlive ? 0
      : !ownsKeep ? cfg.crossBridgePenalty
      : 18.0 * Math.min(1, neighborSoldiers / 16);
    const oppositeFork = camp.facing === 1 ? eastNode : westNode;

    const minCost = new Float64Array(n).fill(Infinity);
    const bestSpawn = new Int16Array(n).fill(-1);
    const visited = new Uint8Array(n);

    for (const s of ownSpawns) {
      minCost[s] = 0;
      bestSpawn[s] = s;
    }

    for (let iter = 0; iter < n; iter++) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && minCost[i] < best) {
          best = minCost[i];
          u = i;
        }
      }
      if (u < 0) break;
      visited[u] = 1;

      for (let i = 0; i < links.length; i++) {
        const [a, b, pass] = links[i];
        if (a !== u && b !== u) continue;
        const status = passStatus(pass, code);
        if (!status) continue;
        const v = a === u ? b : a;
        const travelTime = distance(roadNodes[a], roadNodes[b]) / MARCH_SPEED_ESTIMATE;
        const enemyPower = linkThreat[i] + 0.5 * (nodeThreat[a] + nodeThreat[b]);
        let weight = cfg.alpha * travelTime + cfg.beta * enemyPower;
        if (status === 2) weight += 7;
        if (crossBridgePenalty > 0 && ((a === 0 && b === oppositeFork) || (b === 0 && a === oppositeFork))) {
          weight += crossBridgePenalty;
        }
        const cand = minCost[u] + weight;
        if (cand < minCost[v]) {
          minCost[v] = cand;
          bestSpawn[v] = bestSpawn[u];
        }
      }
    }
    return { minCost, bestSpawn };
  }

  function analyzeNodeThreat(state, camp, nodeIndex, alive) {
    const center = roadNodes[nodeIndex];
    const radius2 = DISPATCH_CONFIG.enemySenseRadius ** 2;
    const bySide = new Map();
    let enemyPowerSum = 0;
    let enemyArchers = 0;
    let enemySpears = 0;
    let enemyShields = 0;
    let enemyCount = 0;
    let myPower = 0;

    for (const unit of alive) {
      const d2 = distanceSquared(unit, center);
      if (d2 > radius2) continue;
      const distFactor = 1 - 0.35 * (Math.sqrt(d2) / DISPATCH_CONFIG.enemySenseRadius);
      const p = unitBasePower(unit) * distFactor;
      if (unit.side === camp.side) {
        myPower += p;
      } else {
        enemyPowerSum += p;
        enemyCount++;
        if (unit.profile.weapon === 'bow') enemyArchers++;
        else if (unit.profile.weapon === 'spear') enemySpears++;
        else if (unit.profile.weapon === 'shield') enemyShields++;
        bySide.set(unit.side, (bySide.get(unit.side) ?? 0) + p);
      }
    }
    let maxEnemyPower = 0;
    let weightedEnemyPower = 0;
    const rivals = [...bySide.values()].sort((a, b) => b - a);
    for (let i = 0; i < rivals.length; i++) {
      if (i === 0) maxEnemyPower = rivals[i];
      weightedEnemyPower += rivals[i] * (i === 0 ? 1 : 0.45);
    }
    return {
      myPower,
      enemyPower: weightedEnemyPower,
      rawEnemyPower: enemyPowerSum,
      maxEnemyPower,
      enemyCount,
      archerShare: enemyCount ? enemyArchers / enemyCount : 0,
      spearShare: enemyCount ? enemySpears / enemyCount : 0,
      shieldShare: enemyCount ? enemyShields / enemyCount : 0,
    };
  }

  function senseNearbyEnemyComposition(state, camp, alive, ownSpawns) {
    const activeNodes = new Set(ownSpawns);
    for (const s of ownSpawns) {
      for (const n1 of roadNeighbors[s]) {
        activeNodes.add(n1);
        for (const n2 of roadNeighbors[n1]) activeNodes.add(n2);
      }
    }
    let total = 0;
    let archers = 0;
    let entangled = false;
    const { points } = state.frontier;
    for (const nodeIdx of activeNodes) {
      if (nodeIdx < posts.length && points[nodeIdx].contested) entangled = true;
    }
    for (const unit of alive) {
      if (unit.side === camp.side) continue;
      for (const nodeIdx of activeNodes) {
        if (distanceSquared(unit, roadNodes[nodeIdx]) <= 720 ** 2) {
          total++;
          if (unit.profile.weapon === 'bow') archers++;
          break;
        }
      }
    }
    return { total, archerRatio: total ? archers / total : 0, hasNearbyEntangled: entangled };
  }

  function updateRecruitTemplate(state, camp, alive, ownSpawns, bestExecScore = 0) {
    const army = state.frontier.armies[camp.side];
    const { points } = state.frontier;
    const comp = senseNearbyEnemyComposition(state, camp, alive, ownSpawns);
    let myTotal = 0;
    let myArchers = 0;
    for (const u of alive) {
      if (u.side !== camp.side || !ecology.regular(u)) continue;
      myTotal++;
      if (u.profile.weapon === 'bow') myArchers++;
    }
    const myArcherRatio = myTotal ? myArchers / myTotal : 0;
    const homeUnderPressure = army.gateThreat > 0.3 ||
      (points[camp.supplyPost].owner && points[camp.supplyPost].owner !== camp.side) ||
      points[camp.supplyPost].contested || points[camp.forwardPost].contested;

    // Maintain a healthy frontline (~72%+ melee) because archers survive behind shields.
    if (myArcherRatio >= 0.26 || comp.archerRatio > 0.40 || comp.hasNearbyEntangled || bestExecScore > 0.42) {
      army.recruitTemplate = RECRUIT_TEMPLATES.breaker;
    } else if (homeUnderPressure) {
      army.recruitTemplate = RECRUIT_TEMPLATES.bastion;
    } else {
      army.recruitTemplate = RECRUIT_TEMPLATES.balanced;
    }
    return army.recruitTemplate;
  }

  function evaluateTargetUtility(state, camp, nodeIndex, minCost, nodeStats, alive) {
    const cfg = DISPATCH_CONFIG;
    const { points, armies } = state.frontier;
    const army = armies[camp.side];
    const homeNode = homeNodeOf(camp);
    const w = army.weights;
    const cost = minCost[nodeIndex];
    const stats = nodeStats[nodeIndex];

    let econ = 0;
    let defend = 0;
    let execute = 0;
    let entangle = 0;

    if (nodeIndex < posts.length && !points[nodeIndex].inactive) {
      const post = points[nodeIndex];
      const baseRate = post.rate;
      const isHomeLane = nodeIndex === camp.supplyPost || nodeIndex === camp.forwardPost;
      const isSafeOwned = secure(post, camp.side) && stats.enemyPower === 0;
      const kappa = isSafeOwned ? (nodeIndex === 0 ? 0.25 : 0)
        : isHomeLane ? 1.65
        : post.owner === null ? 1.20 : 1.0;
      econ = (baseRate * kappa) / (1 + cfg.gamma * cost);

      if (post.owner === camp.side || isHomeLane) {
        const iBase = isHomeLane ? 1.4 : 1.0;
        if (stats.enemyPower > 0) {
          defend = cfg.lambdaDef * (stats.enemyPower / 1.0) * iBase;
        } else if (isHomeLane && !secure(post, camp.side) && state.time > 12) {
          defend = cfg.lambdaDef * 1.6 * iBase;
        }
      }

      if (post.contested || (post.claimant && post.claimant !== camp.side)) {
        if (Math.abs(stats.myPower - stats.maxEnemyPower) <= cfg.entangleSquadPower) {
          entangle = (cfg.lambdaEnt * baseRate) / (1 + 0.5 * cfg.gamma * cost);
        }
      }
    } else if (nodeIndex >= posts.length) {
      const targetCamp = camps[nodeIndex - posts.length];
      const defender = armies[targetCamp.side];
      const targetGate = state.units[defender?.gate];
      if (!targetGate || targetGate.hp <= 0) return { utility: 0, econ: 0, defend: 0, execute: 0, entangle: 0 };

      const hpRatio = targetGate.hp / targetGate.maxHp;
      if (nodeIndex === homeNode) {
        if (stats.enemyPower > 0 || army.gateThreat > 0) {
          const threat = Math.max(stats.enemyPower, army.gateThreat);
          defend = cfg.lambdaDef * (threat / Math.max(0.15, hpRatio)) * 2.5;
        }
      } else {
        const enemySoldiers = alive.reduce((n, u) => n + Number(u.side === targetCamp.side && u.profile.role !== 'commander'), 0);
        const openDoorBonus = (secure(points[targetCamp.supplyPost], camp.side) ? 10 : 0) +
          (secure(points[targetCamp.forwardPost], camp.side) ? 6 : 0);
        const finishBonus = 14 * (1 - hpRatio);
        const effWorth = Math.max(enemySoldiers, 12) + openDoorBonus + finishBonus;
        execute = (cfg.lambdaExec * effWorth) /
          (Math.max(0.20, hpRatio) * (1 + cfg.gamma * cost) * (1 + cfg.deltaGuard * stats.enemyPower));
        const commander = state.units[defender.commander];
        if (commander?.hp <= 0) execute *= 1.35;
        else if (commander?.retreating) execute *= 1.15;
      }
    }

    const utility = w.w1 * econ + w.w2 * defend + w.w3 * execute + w.w4 * entangle;
    return { utility, econ, defend, execute, entangle };
  }

  function detectCriticalHomeThreat(state, camp, nodeStats, alive) {
    const { points, armies } = state.frontier;
    const army = armies[camp.side];
    const homeNode = homeNodeOf(camp);
    const gate = state.units[army.gate];
    if (!gate || gate.hp <= 0) return null;

    // Sum total enemy force inside our home lane so defense matches full incoming waves.
    let branchThreat = 0;
    const homeSpots = [roadNodes[homeNode], points[camp.supplyPost], points[camp.forwardPost]];
    for (const u of alive) {
      if (u.side === camp.side) continue;
      if (homeSpots.some(p => distanceSquared(u, p) <= 780 ** 2)) {
        branchThreat += unitBasePower(u);
      }
    }

    const gateStats = nodeStats[homeNode];
    const gateThreat = Math.max(army.gateThreat, gateStats.enemyPower);
    if (gateThreat > 0.4 || (gate.hp < gate.maxHp * 0.85 && gateThreat > 0)) {
      return { node: homeNode, threat: Math.max(1.2, gateThreat, branchThreat), isGateEmergency: true, name: camp.post };
    }

    if (state.time > 10) {
      for (const idx of [camp.supplyPost, camp.forwardPost]) {
        const post = points[idx];
        const stats = nodeStats[idx];
        if ((post.contested || (post.owner && post.owner !== camp.side)) && stats.enemyPower > 0) {
          return { node: idx, threat: Math.max(stats.enemyPower, branchThreat), isGateEmergency: false, name: post.name };
        }
        if (post.owner === camp.side && stats.enemyPower >= 1.2) {
          return { node: idx, threat: Math.max(stats.enemyPower, branchThreat), isGateEmergency: false, name: post.name };
        }
      }
    }
    return null;
  }

  function dispatchEmergencyDefense(state, camp, threat, alive) {
    const war = state.frontier;
    const target = threat.node;
    const targetPos = roadNodes[target];
    const homeNode = homeNodeOf(camp);
    let defendersPower = 0;
    for (const u of alive) {
      if (u.side !== camp.side || u.profile.role === 'commander') continue;
      const isTargetGuard = (target === homeNode && u.squadRole === 'GATE_GUARD') ||
        (target === camp.supplyPost && u.squadRole === 'SUPPLY_GARRISON') ||
        (target === camp.forwardPost && u.squadRole === 'FORWARD_GARRISON');
      if (isTargetGuard || u.homeRelief || u.targetNode === target) {
        if (distanceSquared(u, targetPos) < 900 ** 2 || u.homeRelief) {
          defendersPower += unitBasePower(u);
        }
      }
    }
    const needed = Math.ceil(threat.threat * 1.35);
    if (defendersPower >= needed) return;

    // 1. Immediately break rally buffers (Emergency Bypass).
    const candidates = alive.filter(u => u.side === camp.side && ecology.regular(u) && !u.manualOrder && !u.tacticalOrder &&
      u.squadRole !== 'GATE_GUARD' && !u.homeRelief && u.targetNode !== target);
    candidates.sort((a, b) => {
      const aRally = a.squadRole === 'RALLYING' ? 0 : 1;
      const bRally = b.squadRole === 'RALLYING' ? 0 : 1;
      if (aRally !== bRally) return aRally - bRally;
      return distanceSquared(a, targetPos) - distanceSquared(b, targetPos);
    });

    const squadId = ++war.nextSquadId;
    for (const u of candidates) {
      if (defendersPower >= needed) break;
      // Do not recall troops currently deep inside an enemy base unless our own gate is threatened.
      if (!threat.isGateEmergency && u.targetNode >= posts.length && u.targetNode !== homeNodeOf(camp) &&
          distanceSquared(u, targetPos) > 3400 ** 2) continue;
      Object.assign(u, {
        homeRelief: true,
        squadRole: 'EMERGENCY_DEFENSE',
        squadTactic: 'HOLD_CHOKEPOINT',
        targetNode: target,
        post: target < posts.length ? target : -1,
        attackingCamp: false,
        marchToPass: false,
        squadId,
        assignedAt: state.time,
        rallyNode: null,
        march: null,
        guardPost: null,
      });
      defendersPower += unitBasePower(u);
    }
  }

  function calcCounterAdjustedPower(squad, targetStats, targetNode = 0) {
    const isGate = targetNode >= posts.length;
    let total = 0;
    for (const u of squad) {
      let mult = 1.0;
      if (isGate) {
        // Archers cannot damage gates; frontline melee delivers siege damage.
        mult = u.profile.weapon === 'bow' ? 0.30 : 1.25;
      } else if (u.profile.weapon === 'bow') {
        mult = 1 + 0.20 * targetStats.spearShare - 0.20 * targetStats.shieldShare;
      } else if (u.profile.weapon === 'spear' && targetStats.archerShare > 0.25) {
        mult = 1.15 + 0.10 * targetStats.archerShare;
      } else if (u.profile.weapon === 'shield' && targetStats.archerShare > 0.25) {
        mult = 1.12;
      }
      total += unitBasePower(u) * mult;
    }
    return total;
  }

  function isOppositeSideNode(camp, nodeIndex) {
    if (nodeIndex <= 0) return false;
    if (nodeIndex < posts.length) {
      const ownerCamp = camps.find(c => c.supplyPost === nodeIndex || c.forwardPost === nodeIndex);
      return Boolean(ownerCamp && ownerCamp.facing !== camp.facing);
    }
    if (nodeIndex < posts.length + camps.length) {
      return camps[nodeIndex - posts.length].facing !== camp.facing;
    }
    return false;
  }

  function needsCentralCrossing(state, camp, target) {
    if (!isOppositeSideNode(camp, target)) return false;
    const code = passRouteCode(state, camp.side);
    return !code || perimeterRouteMap(code)[homeNodeOf(camp)].paths[target].includes(0);
  }

  function estimateNeededPower(state, camp, targetNode, targetStats) {
    const { points, armies } = state.frontier;
    const army = armies[camp.side];
    if (targetNode >= posts.length) {
      const targetCamp = camps[targetNode - posts.length];
      if (targetCamp.side === camp.side) return Math.max(2.0, targetStats.enemyPower * 1.2 + 1.0);
      const gate = state.units[armies[targetCamp.side].gate];
      const hpRatio = gate ? gate.hp / gate.maxHp : 0;
      return Math.max(5.5, targetStats.enemyPower * 1.2 + 9.0 * Math.max(0.40, hpRatio));
    }
    const post = points[targetNode];
    const base = targetNode === 0 ? 3.5 : 1.5;
    if (secure(post, camp.side) && targetStats.enemyPower === 0) {
      return targetNode === 0 ? 2.5 : 1.2;
    }
    return Math.max(base, targetStats.enemyPower * 1.15 + 1.0);
  }

  function getAssignedPower(camp, targetNode, excludeSet, alive) {
    let power = 0;
    for (const u of alive) {
      if (u.side !== camp.side || u.profile.role === 'commander' || excludeSet.has(u)) continue;
      if (u.squadRole === 'RALLYING') continue;
      const dest = u.targetNode ?? u.post;
      if (dest === targetNode) power += unitBasePower(u);
    }
    return power;
  }

  function selectSquadTactic(state, camp, targetNode, targetStats) {
    const { points } = state.frontier;
    if (targetNode >= posts.length && targetNode !== homeNodeOf(camp)) return 'BASE_RUSH';
    const post = points[targetNode];
    if (post?.contested || targetStats.archerShare > 0.35) return 'DIVE_BACKLINE';
    if (post?.owner === camp.side || targetNode === homeNodeOf(camp)) return 'HOLD_CHOKEPOINT';
    return 'FORMATION_PUSH';
  }

  function assignSquad(state, squad, targetNode, tactic, camp) {
    const war = state.frontier;
    const squadId = ++war.nextSquadId;
    const attackingCamp = targetNode >= posts.length && targetNode !== homeNodeOf(camp);
    for (const [idx, u] of squad.entries()) {
      Object.assign(u, {
        squadRole: 'FIELD_SQUAD',
        squadTactic: tactic,
        squadId,
        targetNode,
        post: targetNode < posts.length ? targetNode : -1,
        attackingCamp,
        marchToPass: false,
        homeRelief: false,
        rallyNode: null,
        assignedAt: state.time,
        member: idx,
        march: null,
        guardPost: null,
      });
    }
  }

  function collectReadySquads(state, camp, alive, scoredTargets, nodeStats) {
    const cfg = DISPATCH_CONFIG;
    const army = state.frontier.armies[camp.side];
    const { points } = state.frontier;
    const squads = [];

    // 1. Check Rally Buffer waves.
    const available = alive.filter(u => u.side === camp.side && u.profile.role !== 'commander' && !u.manualOrder && !u.tacticalOrder);
    const rallying = available.filter(u => u.squadRole === 'RALLYING');
    if (rallying.length > 0) {
      const top = scoredTargets.find(t => t.utility > 0);
      const topThreat = top ? nodeStats[top.node].enemyPower : 0;
      const minSize = (state.time < cfg.earlyPhaseDuration || army.waves < cfg.earlyPhaseWaves || topThreat < 4.0)
        ? cfg.earlyRallyMinSize : cfg.standardRallyMinSize;
      const earliest = Math.min(...rallying.map(u => u.rallyJoinedAt ?? state.time));
      const latest = Math.max(...rallying.map(u => u.rallyJoinedAt ?? state.time));
      const popNearCap = soldierCount(state, camp.side) >= cfg.popCapRelease;
      const release = rallying.length >= minSize ||
        state.time - latest >= cfg.rallyIdleWait ||
        state.time - earliest >= cfg.rallyMaxWait ||
        popNearCap;
      if (release) {
        // If we have a big 9+ wave and the top target is a small post, allow splitting 6 + remainder.
        const top = scoredTargets.find(t => t.utility > 0);
        const topNeed = top ? estimateNeededPower(state, camp, top.node, nodeStats[top.node]) : 9;
        if (rallying.length >= 8 && top && top.node < posts.length && top.node !== 0 && topNeed <= 3.5) {
          squads.push({ units: rallying.slice(0, 6), isFromRally: true });
          squads.push({ units: rallying.slice(6), isFromRally: true });
        } else {
          squads.push({ units: rallying, isFromRally: true });
        }
      }
    }

    // 2. Opening fork reserve once pass battle begins.
    if (state.frontier.passBattleStarted) {
      const reserve = available.filter(u => u.squadRole === 'RESERVE_FORK');
      if (reserve.length > 0) {
        if (reserve.length >= 7) {
          squads.push({ units: reserve.slice(0, Math.ceil(reserve.length / 2)), isFromRally: false });
          squads.push({ units: reserve.slice(Math.ceil(reserve.length / 2)), isFromRally: false });
        } else {
          squads.push({ units: reserve, isFromRally: false });
        }
      }
    }

    // 3. Reassignable field units (dead target, safely captured excess, or anti-trickle abort).
    const byTarget = new Map();
    for (const u of available) {
      if (u.squadRole !== 'FIELD_SQUAD') continue;
      const t = u.targetNode;
      if (t === undefined || t === null) continue;
      const deadGate = t >= posts.length && !isCampAlive(state, camps[t - posts.length]);
      if (!deadGate && state.time - (u.assignedAt ?? 0) < cfg.commitLockSec) continue;
      if (!byTarget.has(t)) byTarget.set(t, []);
      byTarget.get(t).push(u);
    }

    const crossBridgeBlocked = !secure(points[0], camp.side) && isCampAlive(state, neighborCampOf(camp));
    for (const [t, group] of byTarget.entries()) {
      let releaseList = [];
      let releasedFromNode = null;
      if (crossBridgeBlocked && needsCentralCrossing(state, camp, t)) {
        releaseList = group.filter(u => (u.x - CENTER.x) * camp.facing <= 260);
        if (releaseList.length > 0) releasedFromNode = t;
      } else if (t >= posts.length) {
        const targetCamp = camps[t - posts.length];
        if (!isCampAlive(state, targetCamp)) {
          releaseList = group;
          releasedFromNode = t;
        }
      } else {
        const post = points[t];
        const stats = nodeStats[t];
        if (secure(post, camp.side) && stats.enemyPower === 0) {
          const keepCount = t === 0 ? 2 : 0;
          const sorted = group.slice().sort((a, b) => distanceSquared(a, post) - distanceSquared(b, post));
          releaseList = sorted.slice(keepCount);
          releasedFromNode = t;
        } else if (secure(post, camp.side) && stats.enemyPower > 0) {
          const groupPower = group.reduce((s, u) => s + unitBasePower(u), 0);
          if (groupPower > Math.max(4.5, stats.enemyPower * 2.4)) {
            const keepCount = Math.max(3, Math.ceil(stats.enemyPower * 1.5));
            const sorted = group.slice().sort((a, b) => distanceSquared(a, post) - distanceSquared(b, post));
            releaseList = sorted.slice(keepCount);
            releasedFromNode = t;
          }
        } else if (post.owner !== camp.side && stats.enemyPower > 0) {
          const totalAtTarget = group.reduce((s, u) => s + unitBasePower(u), 0);
          if (totalAtTarget < 0.65 * stats.enemyPower) {
            releaseList = group.filter(u => distanceSquared(u, roadNodes[t]) > 480 ** 2);
          }
        }
      }
      if (releaseList.length > 0) squads.push({ units: releaseList, isFromRally: false, releasedFromNode });
    }
    return squads;
  }

  function onDecisionTick(state, camp, alive) {
    alive = alive.filter(ecology.combatant);
    const cfg = DISPATCH_CONFIG;
    const war = state.frontier;
    const army = war.armies[camp.side];
    const homeNode = homeNodeOf(camp);
    const strategist = state.units[army.strategist];
    if (strategist?.hp > 0 && (strategist.index !== (state.roomControls?.[camp.side] ?? state.selected) || state.autoControl)) {
      army.strategistProfile?.onTacticTick?.({ state, army, camp, alive });
    }

    const nodeStats = Array.from({ length: posts.length + camps.length }, (_, i) =>
      analyzeNodeThreat(state, camp, i, alive));
    const criticalThreat = detectCriticalHomeThreat(state, camp, nodeStats, alive);
    army.criticalThreat = criticalThreat;

    if (!criticalThreat) {
      for (const u of alive) {
        if (u.side === camp.side && u.homeRelief) {
          u.homeRelief = false;
          u.squadRole = 'FIELD_SQUAD';
          if (u.targetNode >= posts.length) {
            u.targetNode = 0;
            u.post = 0;
          }
          u.assignedAt = state.time - cfg.commitLockSec;
        }
      }
    }

    const ownSpawns = getConnectedOwnedSpawns(state, camp, alive);
    const { minCost } = computeHostileDijkstra(state, camp, alive, ownSpawns);
    const neighbor = neighborCampOf(camp);
    const neighborAlive = isCampAlive(state, neighbor);
    const ownsKeep = secure(war.points[0], camp.side);
    const neighborSoldiers = neighborAlive
      ? alive.reduce((n, u) => n + Number(u.side === neighbor.side && u.profile.role !== 'commander'), 0)
      : 0;
    const crossBridgeBlocked = neighborAlive && !ownsKeep;

    const scoredTargets = [];
    let bestExecScore = 0;
    for (let node = 0; node < posts.length + camps.length; node++) {
      const evalRes = evaluateTargetUtility(state, camp, node, minCost, nodeStats, alive);
      if (!war.points[node]?.inactive) evalRes.utility *= 0.94 + nextFrontierRandom(war) * 0.12;
      if (evalRes.execute > bestExecScore) bestExecScore = evalRes.execute;
      scoredTargets.push({ node, ...evalRes });
    }
    scoredTargets.sort((a, b) => b.utility - a.utility);
    army.scoredTargets = scoredTargets;
    army.topTarget = scoredTargets[0]?.node ?? null;
    army.topScore = scoredTargets[0]?.utility ?? 0;

    updateRecruitTemplate(state, camp, alive, ownSpawns, bestExecScore);

    if (criticalThreat) {
      dispatchEmergencyDefense(state, camp, criticalThreat, alive);
      if (criticalThreat.isGateEmergency) return;
    }

    if (!war.passBattleStarted) {
      army.attackCamp = null;
      army.secondaryAttackCamp = null;
      return;
    }

    // Keep HUD attackCamp / secondaryAttackCamp synced to top offensive camp targets once pass battle begins.
    const offensiveCamps = scoredTargets
      .filter(t => t.node >= posts.length && t.node !== homeNode && t.utility > 0 &&
        !(crossBridgeBlocked && needsCentralCrossing(state, camp, t.node)))
      .map(t => camps[t.node - posts.length]);
    army.attackCamp = offensiveCamps[0] ?? null;
    army.secondaryAttackCamp = offensiveCamps[1] ?? offensiveCamps[0] ?? null;

    const readySquads = collectReadySquads(state, camp, alive, scoredTargets, nodeStats);
    const totalSoldiers = soldierCount(state, camp.side);
    const popNearCap = totalSoldiers >= cfg.popCapRelease;

    for (const { units: squad, isFromRally, releasedFromNode } of readySquads) {
      if (!squad.length) continue;
      const exclude = new Set(squad);
      const meleeCount = squad.reduce((n, u) => n + Number(u.profile.weapon !== 'bow'), 0);
      let assigned = false;

      for (const { utility, node: target } of scoredTargets) {
        if (utility <= 0 || target === releasedFromNode) continue;
        if (crossBridgeBlocked && needsCentralCrossing(state, camp, target)) continue;
        // Archer-only squads cannot break gates; require melee escort for gate siege.
        if (target >= posts.length && target !== homeNode && meleeCount < 2) continue;
        const stats = nodeStats[target];
        const neededPower = estimateNeededPower(state, camp, target, stats);
        const assignedPower = getAssignedPower(camp, target, exclude, alive);
        const squadEffPower = calcCounterAdjustedPower(squad, stats, target);

        // Gate 1: Anti-Overkill
        if (assignedPower >= cfg.overkillRatio * neededPower) continue;

        // Gate 2: Anti-Trickle (offensive / unowned contested nodes)
        const targetPost = target < posts.length ? war.points[target] : null;
        const isOwned = target === homeNode || (targetPost && targetPost.owner === camp.side);
        if (!isOwned && stats.enemyPower > 0) {
          if (assignedPower + squadEffPower < army.minEngageRatio * stats.enemyPower) continue;
        }

        const tactic = selectSquadTactic(state, camp, target, stats);
        assignSquad(state, squad, target, tactic, camp);
        assigned = true;
        break;
      }

      // Fallback pass when army grows large or nears cap so mid/late pushes keep pressing.
      if (!assigned && (popNearCap || (totalSoldiers >= 28 && squad.length >= 5))) {
        for (const { utility, node: target } of scoredTargets) {
          if (utility <= 0 || target === homeNode || target === releasedFromNode) continue;
          if (crossBridgeBlocked && needsCentralCrossing(state, camp, target)) continue;
          if (target >= posts.length && meleeCount < 2) continue;
          const stats = nodeStats[target];
          const targetPost = target < posts.length ? war.points[target] : null;
          const isOwned = targetPost && targetPost.owner === camp.side;
          if (isOwned && secure(targetPost, camp.side)) continue;
          const assignedPower = getAssignedPower(camp, target, exclude, alive);
          const squadEffPower = calcCounterAdjustedPower(squad, stats, target);
          if (!isOwned && stats.enemyPower > 0 &&
              assignedPower + squadEffPower < army.minEngageRatio * stats.enemyPower) continue;
          const tactic = selectSquadTactic(state, camp, target, stats);
          assignSquad(state, squad, target, tactic, camp);
          assigned = true;
          break;
        }
      }

      // If rejected by Anti-Trickle, hold/retreat into safe rally buffer to wait for backup.
      if (!assigned && !isFromRally) {
        const rallyNode = getSafeRallyNode(state, camp, alive, ownSpawns, army.topTarget);
        for (const [idx, u] of squad.entries()) {
          Object.assign(u, {
            squadRole: 'RALLYING',
            squadTactic: 'RALLY',
            rallyNode,
            targetNode: rallyNode,
            rallyJoinedAt: state.time,
            rallyStation: null,
            attackingCamp: false,
            member: idx,
            march: null,
            guardPost: null,
          });
        }
      }
    }
  }

  function reinforcementPlan(state, camp, amount) {
    const war = state.frontier;
    const army = war.armies[camp.side];
    const alive = state.units.filter(u => u.hp > 0 && ecology.combatant(u));
    const ownSpawns = getConnectedOwnedSpawns(state, camp, alive);
    const nodeStats = Array.from({ length: posts.length + camps.length }, (_, i) =>
      analyzeNodeThreat(state, camp, i, alive));
    const template = updateRecruitTemplate(state, camp, alive, ownSpawns);
    const criticalThreat = detectCriticalHomeThreat(state, camp, nodeStats, alive);
    const rallyNode = getSafeRallyNode(state, camp, alive, ownSpawns, army.topTarget);
    const rally = rallyNode < posts.length ? war.points[rallyNode] : null;
    const homeNode = homeNodeOf(camp);

    const orders = [];
    for (let i = 0; i < amount; i++) {
      const weapon = template.roles[i % template.roles.length];
      const homeRelief = Boolean(criticalThreat?.isGateEmergency);
      orders.push({
        slot: i,
        squad: homeRelief ? CENTER_LINE : SUPPLY,
        member: i,
        weapon,
        rally: homeRelief ? null : rally,
        rallyNode: homeRelief ? homeNode : rallyNode,
        targetNode: homeRelief ? criticalThreat.node : rallyNode,
        squadRole: homeRelief ? 'EMERGENCY_DEFENSE' : 'RALLYING',
        squadTactic: homeRelief ? 'HOLD_CHOKEPOINT' : 'RALLY',
        homeRelief,
      });
    }
    return orders;
  }

  function saluteCapture(state, point, alive) {
    const soldiers = alive.filter(unit => unit.side === 'ally' && unit.index !== state.selected &&
      ecology.regular(unit) && !unit.action && !unit.reaction && !unit.jump &&
      unit.stagger <= 0 && unit.guard <= 0 && unit.dash <= 0 && inPost(point, unit, 34) &&
      !alive.some(other => other.side !== unit.side && distanceSquared(unit, other) <= 240 ** 2));
    soldiers.sort((a, b) => distanceSquared(a, point.marker) - distanceSquared(b, point.marker));
    for (const unit of soldiers.slice(0, 2)) {
      unit.captureSalute = { until: state.time + CAPTURE_SALUTE_TIME, facing: Math.sign(unit.x - point.x) || unit.facing };
    }
    return soldiers.length > 0;
  }

  function tick(state, dt) {
    const war = state.frontier;
    const { points, armies, passArrivals } = war;
    const remaining = state.arena.camps.filter(camp => state.units[armies[camp.side].gate].hp > 0);
    const sides = new Set(remaining.map(camp => camp.side));
    for (const pass of war.borderPasses) {
      if (pass.owner && !sides.has(pass.owner)) resetBorderPass(state, pass, null);
    }
    for (const unit of state.units) {
      if (unit.hp <= 0 || unit.neutral || unit.borderPass || unit.campWall || sides.has(unit.side)) continue;
      ecology.recordDeath(state, unit);
      Object.assign(unit, { hp: 0, action: null, flourish: null, jump: null, dash: 0, bannerBuff: null });
      if (unit.crossbow) unit.crossbow = null;
    }
    if (remaining.length < 2) return remaining[0]?.side ?? null;
    const alive = state.units.filter(unit => unit.hp > 0 && ecology.combatant(unit));
    const wasPassStarted = war.passBattleStarted;
    if (!war.passBattleStarted) {
      for (const unit of alive) {
        if (unit.cavalryRun && !state.cavalryTest) continue;
        if ((unit.post === 0 || unit.attackingCamp) && unit.x >= west.x && unit.x <= east.x &&
            Math.abs(unit.y - CENTER.y) <= PASS_LANE_OFFSET + 90) passArrivals.add(unit.side);
      }
      war.passBattleStarted = remaining.every(({ side }) => passArrivals.has(side)) || state.time >= 35;
      if (war.passBattleStarted && !wasPassStarted && !state.cavalryTest) {
        for (const home of remaining) armies[home.side].decisionAt = state.time;
      }
    }
    const grainBefore = Math.floor(armies.ally.grain + .0001);
    const newSuppliers = [];
    for (const [index, point] of points.entries()) {
      if (point.inactive) continue;
      if (point.owner && !sides.has(point.owner)) {
        point.owner = null;
        point.awaitingSupply = false;
      }
      const occupants = new Set();
      for (const unit of alive) if (!unit.special && inPost(point, unit)) occupants.add(unit.side);
      point.contested = occupants.size > 1;
      if (point.contested) continue;
      const side = occupants.values().next().value ?? null;
      if (!side || side === point.owner) {
        point.claimant = null;
        point.held = 0;
      } else {
        if (point.claimant !== side) point.held = 0;
        point.claimant = side;
        point.held += dt * ((point.bannerCaptureUntil?.[side] ?? 0) > state.time ? 1.35 : 1);
        if (point.held >= CAPTURE_TIME - 1e-8) {
          const cheered = side === 'ally' && saluteCapture(state, point, alive);
          claimPost(state, point, index, side, cheered);
        }
      }
    }
    for (const home of remaining) {
      const army = armies[home.side];
      army.income = supplyIncome(home, points, home.side === 'ally' ? newSuppliers : null);
      army.grain = Math.min(GRAIN_CAP, army.grain + dt * army.income);
      if (war.wildZones.length) ecology.addIncome(army, home.side, points, dt);
      army.gateThreat = 0;
      for (const unit of alive) {
        if (unit.side === home.side || distanceSquared(unit, home) >= 750 ** 2) continue;
        army.gateThreat += unit.hp / unit.maxHp * (1 - distance(unit, home) / 750);
      }
    }
    for (const home of remaining) {
      const army = armies[home.side];
      if ((army.attackCamp && !isCampAlive(state, army.attackCamp)) ||
          (army.secondaryAttackCamp && !isCampAlive(state, army.secondaryAttackCamp))) {
        army.decisionAt = Math.min(army.decisionAt, state.time);
      }
      if (state.time + 1e-8 >= army.decisionAt) {
        onDecisionTick(state, home, alive);
        army.decisionAt = state.time + DISPATCH_CONFIG.decisionInterval;
      }
    }
    if (newSuppliers.length && Math.floor(armies.ally.grain + .0001) > grainBefore) {
      for (const point of newSuppliers) point.awaitingSupply = false;
      state.effects.push({ type: 'cue', cue: 'capture-supply', id: ++state.cueId, life: .3, duration: .3 });
    }
    if (state.time >= TIME_LIMIT - 1e-8) {
      state.time = TIME_LIMIT;
      const strength = camp => state.units[armies[camp.side].gate].hp;
      remaining.sort((a, b) => strength(b) - strength(a));
      return strength(remaining[0]) === strength(remaining[1]) ? null : remaining[0].side;
    }
    return undefined;
  }

  function soldierCount(state, side) {
    return state.units.reduce((n, unit) => n + Number(unit.side === side && unit.hp > 0 &&
      ecology.regular(unit)), 0);
  }

  function availableRecruits(state, side, automatic) {
    const army = state.frontier.armies[side];
    if (!army || state.phase !== 'fighting' || state.units[army.gate].hp <= 0 || army.grain < SOLDIER_COST ||
        (automatic && state.time < army.recruitAt)) return 0;
    const interval = 9 - .16 * Math.min(36, Math.max(0, army.grain - RECRUIT_COST));
    if (state.time - army.lastRecruitTime < interval) return 0;
    const population = soldierCount(state, side);
    const count = Math.min(3, ARMY_CAP - population);
    return army.grain >= count * SOLDIER_COST ? Math.max(0, count) : 0;
  }

  function reserveRecruits(state, side, automatic) {
    const count = availableRecruits(state, side, automatic);
    if (count <= 0) return 0;
    const army = state.frontier.armies[side];
    army.grain -= count * SOLDIER_COST;
    army.lastRecruitTime = state.time;
    army.waves++;
    return count;
  }

  const api = { arena, cavalryArena, cavalryOpeningOrders, ARMY_SIZE, ARMY_CAP, GRAIN_CAP, GATE_HP, RECRUIT_COST, CAPTURE_TIME, CAPTURE_SALUTE_TIME, TIME_LIMIT,
    DISPATCH_CONFIG, PERSONAS, RECRUIT_TEMPLATES, roadNodes,
    boundaryPoint, travel, canStand, canWalk, canFight, wildZoneContains, inWildTerrain, unitInWildTerrain, terrainSpeedScale,
    onRoad, dryRoute, wildExit, trailClear, trailWaypoint,
    projectileRange, projectileBarrier, fortificationContact, postOutline, inPost, medicineAvailable,
    BORDER_GATE_HP, OWNED_BORDER_GATE_HP, WALL_HP, WARHORSE_HP, WARHORSE_REVIVE_TIME, WARHORSE_CALL_COST, MOUNT_SPECS,
    CAMP_ADJACENT_ZONES, alongPass, allowedWildZones, breach, wallPoint,
    deployment, gateOpen, create, nextFrontierRandom, objective, commanderObjective, commanderRetreat, commanderAidStation, commanderCampSafe,
    strategistStation, strategistCampPoint, aimedFortification, commandedTarget, commandedFortification, commandedGoal, isAssaultRoutePass,
    tick, soldierCount, availableRecruits, reserveRecruits, supplyIncome,
    reinforcementPlan, rallyPost, reserveRallyStation, getSafeRallyNode, attackTarget, unitTargetCampSide, computeHostileDijkstra,
    evaluateTargetUtility, onDecisionTick, remainingRoadLength, wildWaypoint, trailDistance, siegeTarget, siegeWaypoint };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishFrontier = api;
})();
