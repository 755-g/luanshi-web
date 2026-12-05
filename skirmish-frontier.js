(() => {
  'use strict';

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
  const GRAIN_CAP = 48;
  const SOLDIER_COST = 4;
  const GATE_HP = 11000;
  const RECRUIT_COST = 12;
  const BODY_CLEARANCE = 12;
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
  const SOUTHWEST_BANK_NORTH = 1820;
  const SOUTHWEST_BANK_SOUTH = 2440;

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
  const branches = [
    [point(615, 2130), point(CAMP_BEND, 2130), west],
    [point(4585, 470), point(5200 - CAMP_BEND, 470), east],
    [point(4585, 2130), point(5200 - CAMP_BEND, 2130), east],
    [point(615, 470), point(CAMP_BEND, 470), west],
  ];

  const camps = [
    { side: 'ally', name: '青玉军', post: '西南营', ...point(730, 2130), facing: 1,
      gate: { width: 360, depth: 96, halfSpan: 78, wallSlope: -.84 } },
    { side: 'enemy', name: '赤旗军', post: '东北营', ...point(4470, 470), facing: -1,
      headquarters: { theme: 'red', width: 340, depth: 75, wallSlope: .96, halfSpan: 106 } },
    { side: 'third', name: '玄甲军', post: '东南营', ...point(4470, 2130), facing: -1,
      headquarters: { theme: 'iron', width: 340, depth: 78, wallSlope: .96, halfSpan: 106 } },
    { side: 'fourth', name: '金戈军', post: '西北营', ...point(730, 470), facing: 1,
      gate: { width: 360, depth: 96, halfSpan: 78, wallSlope: -.84 } },
  ].map((camp, index) => ({ ...camp, supplyPost: 1 + index * 2, forwardPost: 2 + index * 2 }));
  const northwest = camps[3];

  const posts = [
    { name: '雁回关', ...CENTER, type: 'plaza', halfWidth: 180, halfDepth: 122, corner: 21, rate: .4 },
    ...camps.flatMap(({ x, y, facing, side, post }, index) => {
      const lookout = side === 'fourth';
      const [, bend] = branches[index];
      return [
        { name: ['白杨屯', '断辕驿', '芦谷仓', '北望台'][index], x: x + facing * 490 * MAP_SCALE, y,
          type: lookout ? 'lookout' : 'supply', halfWidth: lookout ? 142 : 147, halfDepth: 108,
          corner: lookout ? 17 : 21, rate: .4 },
        { name: `${post.slice(0, 2)}哨`, x: bend.x - facing * 365, y,
          type: 'checkpoint', halfWidth: 151, halfDepth: 104, corner: 23, rate: .2 },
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
    { ...point(1040, 1300), radius: 370 * MAP_SCALE, type: 'ridge', name: '断风岭' },
    { ...point(4190, 1290), radius: 392 * MAP_SCALE, type: 'water', name: '寒水泊' },
    { ...point(2600, 2100), radius: 340 * MAP_SCALE, type: 'marsh', name: '白苇泽' },
    boulder(1110, 570, 58),
    boulder(2810, 1450, 69),
    boulder(3960, 2000, 62),
  ];
  const camp = camps[0];
  const aidStation = { x: camp.x - 245, y: camp.y - 255, radius: 74 };
  const commanderAidStations = Object.fromEntries(camps.map(home => [
    home.side,
    home === camp ? aidStation : {
      // Keep eastern commanders in front of the store footprint and all three on the gate's clear axis.
      x: home.x - home.facing * (home.headquarters ? 215 : 265),
      y: home.y,
      radius: 58,
    },
  ]));
  const stockadePoint = y => ({ x: camp.x + (y - camp.y) * camp.gate.wallSlope, y });
  const northBank = stockadePoint(SOUTHWEST_BANK_NORTH * MAP_SCALE);
  const southBank = stockadePoint(SOUTHWEST_BANK_SOUTH * MAP_SCALE);
  const northJamb = stockadePoint(camp.y - camp.gate.halfSpan);
  const southJamb = stockadePoint(camp.y + camp.gate.halfSpan);
  const outline = [
    [420, 254], [511, 177], [752, 145], [1017, 175], [1328, 140], [1586, 187],
    [1741, 349], [1867, 561], [2045, 760], [CENTRAL_BANK_LEFT, 966],
    [2390, 958], [2600, 933], [2814, 967], [CENTRAL_BANK_RIGHT, 975],
    [3163, 732], [3301, 573], [3437, 350], [3594, 181],
    [3833, 152], [4088, 185], [4354, 142], [4616, 171], [4758, 249],
    [4819, 391], [4774, 580], [4795, 678], [4708, 768], [4498, 803], [4220, 763], [3912, 787],
    [3783, 947], [3696, 1119], [3552, 1250], [3546, 1337], [3704, 1506], [3768, 1662], [3928, 1818],
    [4162, 1851], [4450, 1790], [4698, 1826], [4770, 1909], [4824, 2074], [4791, 2230], [4742, 2388],
    [4662, 2450], [4386, 2461], [4140, 2418], [3890, 2450], [3618, 2414], [3450, 2230],
    [3315, 2022], [3150, 1818], [CENTRAL_BANK_RIGHT, 1629],
    [2814, 1637], [2605, 1672], [2384, 1633], [CENTRAL_BANK_LEFT, 1637],
    [2048, 1829], [1926, 2021], [1778, 2212], [1572, 2430],
    [1358, 2456], [1123, 2440], [847, 2458], [642, 2452], [584, SOUTHWEST_BANK_SOUTH],
    [southBank.x / MAP_SCALE, SOUTHWEST_BANK_SOUTH], [417, 2440],
    [386, 2347], [412, 2211], [394, 2034], [420, 1906], [500, 1849], [693, 1833],
    [northBank.x / MAP_SCALE, SOUTHWEST_BANK_NORTH], [1155, 1820], [1309, 1781],
    [1424, 1628], [1525, 1463], [1655, 1339], [1638, 1262], [1531, 1148], [1435, 943], [1293, 779],
    [1098, 766], [885, 797], [649, 766], [472, 785], [407, 702], [381, 529], [418, 413],
  ].map(([x, y]) => [mapX(x), y * MAP_SCALE]);
  const campWalls = [
    { a: southBank, b: southJamb, side: camp.side },
    { a: northJamb, b: northBank, side: camp.side },
    ...camps.slice(1).flatMap(bankBoundWalls),
  ];

  function bankBoundWalls({ x, y, side, gate, headquarters }) {
    const { wallSlope, halfSpan, theme } = gate ?? headquarters;
    const wallPoint = depth => ({ x: x + (depth - y) * wallSlope, y: depth });
    const crossings = [];
    for (const [index, [ax, ay]] of outline.entries()) {
      const [bx, by] = outline[(index + 1) % outline.length];
      const da = ax - wallPoint(ay).x;
      const db = bx - wallPoint(by).x;
      if ((da < 0) === (db < 0)) continue;
      crossings.push(ay + (by - ay) * da / (da - db));
    }
    const north = Math.max(...crossings.filter(value => value < y));
    const south = Math.min(...crossings.filter(value => value > y));
    return [
      { a: wallPoint(north), b: wallPoint(y - halfSpan), side, theme },
      { a: wallPoint(y + halfSpan), b: wallPoint(south), side, theme },
    ];
  }

  function wallPoints({ a, b }, spacing) {
    const segments = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / spacing);
    return Array.from({ length: segments + 1 }, (_, i) => ({
      x: a.x + (b.x - a.x) * i / segments, y: a.y + (b.y - a.y) * i / segments,
    }));
  }

  const wallBarriers = line => wallPoints(line, 24).map(point => ({ ...point, radius: 17, campSide: line.side }));
  const wallFootprints = campWalls.flatMap(wallBarriers);
  const gateBarriers = camps.map(({ x, y, side, gate, headquarters }) => {
    const { halfSpan, wallSlope } = gate ?? headquarters;
    return wallBarriers({
      a: { x: x - halfSpan * wallSlope, y: y - halfSpan },
      b: { x: x + halfSpan * wallSlope, y: y + halfSpan },
      side,
    });
  });
  const fortifications = Object.fromEntries(camps.map(({ side }, index) =>
    [side, [...wallFootprints.filter(point => point.campSide === side), ...gateBarriers[index]]]));
  const wallPanels = campWalls.flatMap(line => {
    const points = wallPoints(line, 128);
    return points.slice(1).map((b, i) => ({
      kind: 'camp-wall-panel', a: points[i], b, side: line.side, theme: line.theme,
      x: (points[i].x + b.x) / 2, y: (points[i].y + b.y) / 2,
    }));
  });
  const keep = posts[0];
  const keepY = keep.y - 185;
  const baiyangtun = posts[camp.supplyPost];
  const easternBuildings = camps.filter(({ headquarters }) => headquarters).flatMap(({ x, y, facing, headquarters }) => {
    const { theme } = headquarters;
    return [
      { kind: `${theme}-pavilion`, x: x - 146 * facing, y: y - 236, width: 200, depth: 68 },
      { kind: `${theme}-pavilion`, x: x - 351 * facing, y: y + 219, width: 173, depth: 62 },
      { kind: `${theme}-store`, x: x - 345 * facing, y: y + 18, width: 157, depth: 72 },
    ];
  });
  const trees = [
    // Groves above the North Watch and along the northeast approach.
    ['pine', 29, [[554, 307, 148], [616, 255, 125], [704, 289, 151], [1058, 652, 121], [1138, 622, 147],
      [4024, 265, 149], [4102, 304, 130], [4171, 239, 159], [4435, 667, 128], [4520, 645, 151]]],
    // The main road's shoulders and the southeast approach.
    ['poplar', 28, [[2355, 1093, 88], [2409, 1043, 75], [2442, 1081, 94], [2735, 1509, 84], [2783, 1536, 68],
      [3901, 2302, 88], [3964, 2334, 71], [4042, 2275, 92], [4310, 1908, 84], [4365, 1970, 69]]],
    // Rocky slopes, the pond's high banks, and the edge of the reed beds.
    ['pine', 0, [[1320, 1139, 139], [1424, 1186, 160], [1469, 1244, 124]]],
    ['willow', 0, [[3894, 1086, 166], [3972, 1037, 191], [4389, 1504, 180], [4502, 1454, 149],
      [2310, 1828, 146], [2392, 1799, 172], [2737, 1838, 150]]],
  ].flatMap(([kind, depth, locations]) => locations.map(([x, y, width]) =>
    ({ kind, ...point(x, y), width, depth, footprintWidth: depth, tree: true })));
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
    ...easternBuildings,
    ...wallPanels,
    ...[northBank, southBank, northJamb, southJamb].map(point =>
      ({ ...point, kind: 'camp-wall-cap', side: camp.side })),
    ...campWalls.filter(({ side }) => side === northwest.side).flatMap(({ a, b, side }) =>
      [a, b].map(end => ({ ...end, kind: 'camp-wall-cap', side }))),
    { kind: 'garrison-standard', side: northwest.side, x: northwest.x - 365, y: northwest.y - 91, width: 0, depth: 0 },
    { kind: 'tent', x: northwest.x - 250, y: northwest.y - 178, width: 198, depth: 70 },
    { kind: 'camp-granary', x: northwest.x - 236, y: northwest.y + 167, width: 146, depth: 66 },
    { kind: 'camp-supplies', x: northwest.x - 374, y: northwest.y + 144, width: 102, depth: 46 },
    { kind: 'camp-banner', x: camp.x + 125, y: camp.y + 181, width: 138, depth: 0 },
    { kind: 'tent', x: camp.x - 245, y: camp.y - 320, width: 225, depth: 88 },
    { kind: 'tent', x: camp.x - 363, y: camp.y + 180, width: 211, depth: 82 },
    { kind: 'camp-granary', x: camp.x - 442, y: camp.y - 235, width: 172, depth: 78 },
    { kind: 'camp-supplies', x: camp.x - 455, y: camp.y + 25, width: 112, depth: 50 },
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
    ...buildings.flatMap(footprintBarriers),
    ...wallFootprints,
  ];
  const barrierSets = Array.from({ length: 1 << camps.length }, (_, mask) =>
    mask ? [...barriers, ...gateBarriers.flatMap((gate, index) => mask & (1 << index) ? gate : [])] : barriers);
  const bankXs = outline.map(([x]) => x);
  const bankYs = outline.map(([, y]) => y);
  const field = {
    frontier: true, ...CENTER, outline,
    left: Math.min(...bankXs), right: Math.max(...bankXs), top: Math.min(...bankYs), bottom: Math.max(...bankYs),
  };
  const roads = [
    { a: west, b: east, main: true, width: 210 * MAP_SCALE },
    ...branches.flatMap(([end, bend, junction]) => [
      { a: end, b: bend, width: 170 * MAP_SCALE }, { a: bend, b: junction, width: 170 * MAP_SCALE },
    ]),
  ];
  const arena = { id: 'frontier', name: '雁回关', ...SIZE, camps, posts, aidStation, obstacles, buildings, campWalls, field, roads };
  const cavalryArena = { ...arena, camps: camps.slice(0, 2) };
  const campMasks = Object.fromEntries(camps.map(({ side }, index) => [side, 1 << index]));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const edges = outline.map(([x, y], index) => {
    const [nextX, nextY] = outline[(index + 1) % outline.length];
    const dx = nextX - x;
    const dy = nextY - y;
    const length = Math.hypot(dx, dy);
    return { x, y, dx, dy, length, nx: dy / length, ny: -dx / length };
  });

  function insideBanks(x, y) {
    let inside = false;
    for (const edge of edges) {
      const along = ((x - edge.x) * edge.dx + (y - edge.y) * edge.dy) / edge.length ** 2;
      const normal = (x - edge.x) * edge.nx + (y - edge.y) * edge.ny;
      if (Math.abs(normal) < 1e-7 && along >= 0 && along <= 1) return true;
      if ((edge.y > y) !== (edge.y + edge.dy > y) && x < edge.x + (y - edge.y) * edge.dx / edge.dy) inside = !inside;
    }
    return inside;
  }

  function boundaryPoint(x, y) {
    if (insideBanks(x, y)) return { x, y };
    let nearest;
    let best = Infinity;
    for (const edge of edges) {
      const fraction = Math.max(0, Math.min(1, ((x - edge.x) * edge.dx + (y - edge.y) * edge.dy) / edge.length ** 2));
      const point = { x: edge.x + edge.dx * fraction, y: edge.y + edge.dy * fraction };
      const gap = distanceSquared(point, { x, y });
      if (gap >= best) continue;
      best = gap;
      nearest = point;
    }
    return nearest;
  }

  function firstBank(from, to) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    let first = null;
    for (let index = 0; index < edges.length; index++) {
      const edge = edges[index];
      const outward = dx * edge.nx + dy * edge.ny;
      if (outward < 1e-8) continue;
      const t = ((edge.x - from.x) * edge.nx + (edge.y - from.y) * edge.ny) / outward;
      if (t < -1e-8 || t >= (first?.t ?? 1)) continue;
      const x = from.x + dx * t;
      const y = from.y + dy * t;
      const along = ((x - edge.x) * edge.dx + (y - edge.y) * edge.dy) / edge.length ** 2;
      if (along < -1e-8 || along > 1 + 1e-8) continue;
      // A concave corner is an exit only if the segment heads outside both banks.
      if (along <= 1e-8 || along >= 1 - 1e-8) {
        const atStart = along <= 1e-8;
        const neighbor = edges[(index + (atStart ? edges.length - 1 : 1)) % edges.length];
        const turn = edge.dx * neighbor.dy - edge.dy * neighbor.dx;
        const concave = atStart ? turn > 0 : turn < 0;
        if (concave && dx * neighbor.nx + dy * neighbor.ny <= 1e-8) continue;
      }
      first = { t: Math.max(0, t), nx: edge.nx, ny: edge.ny };
    }
    return first;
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
    for (const rock of barrierSets[closed]) {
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
    if (!gates) return 0;
    let mask = 0;
    for (const gate of gates) {
      if (gate.hp > 0 && gate.side !== unit.side && target !== gate) mask |= campMasks[gate.side];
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
    const land = boundaryPoint(position.x, position.y);
    return distanceSquared(land, position) <= .001 ** 2 && barrierSets[closedGates(unit)].every(obstacle =>
      distanceSquared(position, obstacle) >= (obstacle.radius + BODY_CLEARANCE) ** 2);
  }

  const canFight = (from, to, unit = from, target = to) =>
    !firstBank(from, to) && !firstObstacle(from, to, 0, closedGates(unit, target));

  function projectileBarrier(from, { dx, dy }, range, unit = from) {
    const end = { x: from.x + dx * range, y: from.y + dy * range };
    const bank = firstBank(from, end);
    const obstacle = firstObstacle(from, end, 0, closedGates(unit));
    if (bank && (!obstacle || bank.t <= obstacle.t)) return { distance: range * bank.t };
    if (obstacle) return { distance: range * obstacle.t, side: obstacle.rock.campSide };
    return null;
  }

  const projectileRange = (unit, direction, range) => projectileBarrier(unit, direction, range)?.distance ?? range;

  function fortificationContact(from, unit, target, range, contains) {
    const closed = closedGates(unit);
    const limit = (range + 17) ** 2;
    let nearest = null;
    let best = range ** 2;
    for (const sample of fortifications[target.side]) {
      const distance = distanceSquared(from, sample);
      if (distance > limit) continue;
      // Resolve the first piece of solid scenery on this ray, including the wall's thickness.
      const hit = firstObstacle(from, sample, 0, closed);
      if (hit?.rock.campSide !== target.side) continue;
      const point = pointBefore(from, sample, hit.t);
      const length = distanceSquared(from, point);
      if (length > best || !contains(point) || firstBank(from, point)) continue;
      best = length;
      nearest = point;
    }
    return nearest;
  }

  const canWalk = (from, to) => !firstBank(from, to) && !firstObstacle(from, to, BODY_CLEARANCE + 5);
  const postStations = posts.map(post => [-64, 0, 64].flatMap(dy => [-120, -60, 0, 60, 120]
    .map(dx => ({ x: post.x + dx, y: post.y + dy }))
    .filter(station => inPost(post, station) && canWalk(post, station))));

  const keepBypass = [-408, 408].map(offset => ({ x: keep.x + offset, y: keepY - 128 }));
  const gateBypass = [
    [-142, 0], [136, 0], [-230, -158], [150, -174], [-362, 205], [80, 212],
  ].map(([dx, dy]) => ({ x: camp.x + dx, y: camp.y + dy }));
  const campPassages = camps.slice(1)
    .flatMap(({ x, y }) => [{ x: x - 115, y }, { x: x + 115, y }]);
  const roadNodes = [...posts, ...camps, ...branches.map(([, bend]) => bend), west, east];
  const passLanes = [west, east].map(fork => [-1, 1].map(lane => {
    const y = CENTER.y + lane * PASS_LANE_OFFSET;
    return [{ x: fork.x, y }, { x: CENTER.x + Math.sign(fork.x - CENTER.x) * PASS_APPROACH_DISTANCE, y }];
  }));
  const siegeCrossings = [-400, 450].map(offset => [
    { x: west.x + 330, y: CENTER.y + offset }, { x: east.x - 330, y: CENTER.y + offset },
  ]);
  const nodes = [...roadNodes, ...passLanes.flat(2), ...siegeCrossings.flat(), ...keepBypass, ...gateBypass,
    ...campPassages, ...Object.values(commanderAidStations)];
  const costs = nodes.map(a => nodes.map(b => canWalk(a, b) ? distance(a, b) : Infinity));
  for (let via = 0; via < nodes.length; via++) {
    for (let from = 0; from < nodes.length; from++) {
      for (let to = 0; to < nodes.length; to++) {
        costs[from][to] = Math.min(costs[from][to], costs[from][via] + costs[via][to]);
      }
    }
  }

  function waypoint(unit, goal, postIndex) {
    if (canWalk(unit, goal)) return goal;
    let next = nodes[postIndex];
    let best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const candidate = nodes[i];
      const gap = distance(unit, candidate);
      const cost = gap + costs[i][postIndex];
      if (gap < 14 || cost >= best || !canWalk(unit, candidate)) continue;
      best = cost;
      next = candidate;
    }
    return next;
  }

  // Road order is separate from obstacle avoidance. Bends keep all four approaches
  // on their branches as they turn toward the central road.
  const westNode = posts.length + camps.length + branches.length;
  const eastNode = westNode + 1;
  const roadLinks = [[westNode, 0], [0, eastNode]];
  for (const [index, { supplyPost, forwardPost }] of camps.entries()) {
    const gate = posts.length + index;
    const bend = posts.length + camps.length + index;
    const junction = branches[index][2] === west ? westNode : eastNode;
    roadLinks.push([gate, supplyPost], [supplyPost, forwardPost], [forwardPost, bend], [bend, junction]);
  }
  const roadNeighbors = roadNodes.map(() => []);
  for (const [a, b] of roadLinks) {
    roadNeighbors[a].push(b);
    roadNeighbors[b].push(a);
  }
  const roadPaths = roadNodes.map((_, start) => {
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

  function roadPath(unit, destination) {
    const atPost = posts.findIndex(post => inPost(post, unit));
    if (atPost >= 0) return roadPaths[atPost][destination];
    let nearest = Infinity;
    let entrance;
    for (const [a, b] of roadLinks) {
      const start = roadNodes[a];
      const end = roadNodes[b];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const fraction = Math.max(0, Math.min(1, ((unit.x - start.x) * dx + (unit.y - start.y) * dy) / (dx ** 2 + dy ** 2)));
      const gap = distanceSquared(unit, { x: start.x + dx * fraction, y: start.y + dy * fraction });
      if (gap >= nearest) continue;
      nearest = gap;
      entrance = roadPaths[a][destination].length < roadPaths[b][destination].length ? a : b;
    }
    return roadPaths[entrance][destination];
  }

  // Junctions and bends carry grain freely. Only flags on the road can cut it.
  const supplyRoutes = Object.fromEntries(camps.map((home, index) => [home.side,
    posts.map((_, destination) => roadPaths[posts.length + index][destination].filter(node => node < posts.length)),
  ]));

  function supplyIncome(home, points, receipts) {
    let income = .8;
    let external = 0;
    for (const [index, path] of supplyRoutes[home.side].entries()) {
      const post = points[index];
      if (!secure(post, home.side) || path.some(node => points[node].owner !== home.side)) continue;
      if (index === 0 || index === home.forwardPost || index === home.supplyPost) income += post.rate;
      else external += .1;
      if (post.awaitingSupply && receipts) receipts.push(post);
    }
    return income + Math.min(.2, external);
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
    const commanderStart = isCommander && camp.side !== 'ally' ? commanderAidStations[camp.side] : null;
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
    const entrance = gate.building ?? gate.headquarters;
    return Boolean(entrance) && state.phase === 'fighting' && gate.hp > 0 && state.units.some(unit =>
      !unit.structure && unit.side === gate.side && unit.hp > 0 &&
      Math.abs(unit.x - gate.x) < 116 && Math.abs(unit.y - gate.y) < entrance.halfSpan - 19);
  }

  function create(random = Math.random, options = {}) {
    const activeCamps = options.cavalryTest ? cavalryArena.camps : camps;
    const pickPersona = side => {
      const forced = options.personas?.[side];
      if (forced && PERSONAS[forced]) return PERSONAS[forced];
      return PERSONAS[PERSONA_KEYS[Math.floor(random() * PERSONA_KEYS.length)]];
    };
    const seedBase = Math.floor(random() * 0xffffffff) >>> 0;
    return {
      horse: { x: camp.x + 245, y: camp.y - 24, facing: camp.facing, rider: null },
      points: posts.map(post => ({ ...post, owner: null, claimant: null, held: 0, contested: false,
        awaitingSupply: false, medicineRestockAt: 0 })),
      passArrivals: new Set(),
      passBattleStarted: false,
      nextSquadId: 10,
      rngState: seedBase || 13579,
      armies: Object.fromEntries(activeCamps.map(({ side }) => {
        const persona = pickPersona(side);
        const openingRival = options.cavalryTest ? activeCamps.find(other => other.side !== side) : null;
        return [side, {
          gate: null,
          commander: null,
          grain: 12,
          recruitAt: 8 + random() * .4,
          waves: 0,
          lastRecruitTime: -Infinity,
          income: .8,
          gateThreat: 0,
          persona,
          weights: { w1: persona.w1, w2: persona.w2, w3: persona.w3, w4: persona.w4 },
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

  const secure = (post, side) => post.owner === side && !post.contested && !post.claimant;
  const campIndexOf = camp => camps.indexOf(camp);
  const homeNodeOf = camp => posts.length + campIndexOf(camp);
  const neighborCampOf = camp => camps.find(other => other !== camp && other.facing === camp.facing);
  const isCampAlive = (state, camp) => Boolean(camp && state.units[state.frontier.armies[camp.side]?.gate]?.hp > 0);

  function unitBasePower(unit) {
    if (!unit || unit.hp <= 0 || unit.structure) return 0;
    const roleFactor = unit.profile.role === 'commander' ? 2.4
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

  function marchStops(unit, destination, assemble) {
    const stops = roadPath(unit, destination).slice(0, -1);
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
    if (unit.march?.destination !== destination || unit.march.assemble !== assemble) {
      unit.march = { destination, assemble, stops: marchStops(unit, destination, assemble), next: 0 };
    }
    const { stops } = unit.march;
    const targetCamp = camps[destination - posts.length];
    while (unit.march.next < stops.length) {
      const index = stops[unit.march.next];
      const post = points[index];
      if (post) {
        if (targetCamp && targetCamp.side !== unit.side &&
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
    const { wallSlope } = camp.gate ?? camp.headquarters;
    const normal = facing / Math.hypot(1, wallSlope);
    const wallDistance = point => normal * (point.x - x - wallSlope * (point.y - y));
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
    const detours = inside ? [insideDoor] : [60, 36, 90].map(gap => ({
      x: unit.x + gap * normal, y: unit.y - gap * normal * wallSlope,
    }));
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
    if (unit.profile.role === 'commander' && unit !== state.units[state.selected]) {
      const alive = state.units.filter(ally => ally.hp > 0 && !ally.structure);
      return unit.retreating ? commanderRetreat(state, unit, alive).goal : commanderObjective(state, unit, alive);
    }
    const { points, passBattleStarted } = state.frontier;
    if (unit.squadRole === 'GATE_GUARD' || unit.squad === GATE_GUARD) return gateGuardWaypoint(unit);

    if (unit.homeRelief) {
      const target = unit.targetNode ?? homeNodeOf(unit.camp);
      const threatActive = state.frontier.armies[unit.side].gateThreat > 0 ||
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
  function remainingRoadLength(unit, destination) {
    const direct = distance(unit, roadNodes[destination]);
    if (direct < 260) return direct;
    let closest = Infinity;
    let remaining = direct;
    for (const [a, b] of roadLinks) {
      const start = roadNodes[a];
      const end = roadNodes[b];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const fraction = Math.max(0, Math.min(1, ((unit.x - start.x) * dx + (unit.y - start.y) * dy) / (dx * dx + dy * dy)));
      const offset = Math.hypot(unit.x - start.x - fraction * dx, unit.y - start.y - fraction * dy);
      if (offset >= closest) continue;
      closest = offset;
      const length = roadLengths[a][b];
      remaining = offset + Math.min(fraction * length + roadLengths[a][destination],
        (1 - fraction) * length + roadLengths[b][destination]);
    }
    return remaining;
  }

  function commanderAidStation(unit) {
    return commanderAidStations[unit.side];
  }

  function commanderRetreat(state, unit, alive) {
    const { points } = state.frontier;
    const home = homeNodeOf(unit.camp);
    const station = commanderAidStation(unit);
    let node = home;
    let shortest = canWalk(unit, station) ? distance(unit, station)
      : remainingRoadLength(unit, home) + distance(unit.camp, station);
    for (const [index, point] of points.entries()) {
      if (point.inactive || !secure(point, unit.side) ||
          (!unit.medicine.carried && !medicineAvailable(state, point, unit.side)) ||
          alive.some(foe => foe.side !== unit.side && !foe.structure && distanceSquared(foe, point) <= 360 ** 2)) continue;
      const length = remainingRoadLength(unit, index);
      if (length < shortest) {
        node = index;
        shortest = length;
      }
    }
    if (node !== home) {
      const arrived = inPost(points[node], unit);
      return { arrived, goal: arrived ? unit : march(state, unit, node) };
    }
    const arrived = distanceSquared(unit, station) <= station.radius ** 2;
    const goal = arrived ? unit : distanceSquared(unit, unit.camp) <= 640 ** 2
      ? waypoint(unit, station, nodes.indexOf(station)) : march(state, unit, home);
    return { arrived, goal };
  }

  function commanderObjective(state, unit, alive) {
    const { armies } = state.frontier;
    const army = armies[unit.side];
    const urgentNode = army.criticalThreat?.node;
    const attackNode = army.attackCamp ? homeNodeOf(army.attackCamp) : null;
    const { camp } = unit;
    const { wallSlope } = camp.gate ?? camp.headquarters;
    const outside = soldier => camp.facing * (soldier.x - camp.x - wallSlope * (soldier.y - camp.y));
    const leavingCamp = outside(unit) < 600;
    let escort;
    let bestPriority = 0;
    let bestDistance = Infinity;
    for (const soldier of alive) {
      if (soldier.side !== unit.side || soldier.structure || soldier.profile.role === 'commander') continue;
      let priority = urgentNode !== undefined && soldier.targetNode === urgentNode ? 4
        : soldier.squadRole === 'FIELD_SQUAD' ? (attackNode !== null && soldier.targetNode === attackNode ? 3 : 2)
        : soldier.squadRole === 'RESERVE_FORK' ? 1 : 0;
      if (priority > 0 && priority < 4 && leavingCamp && outside(soldier) > 145) priority += .5;
      const gap = distanceSquared(unit, soldier);
      if (!priority || priority < bestPriority || (priority === bestPriority && gap >= bestDistance)) continue;
      escort = soldier;
      bestPriority = priority;
      bestDistance = gap;
    }
    if (urgentNode !== undefined && bestPriority < 4) {
      unit.targetNode = urgentNode;
      if (urgentNode === homeNodeOf(unit.camp) && distanceSquared(unit, unit.camp) <= 550 ** 2) {
        return waypoint(unit, { x: unit.camp.x + unit.camp.facing * 144, y: unit.camp.y }, urgentNode);
      }
      return march(state, unit, urgentNode);
    }
    if (!escort) {
      const home = homeNodeOf(unit.camp);
      const station = commanderAidStation(unit);
      unit.targetNode = home;
      return distanceSquared(unit, unit.camp) <= 640 ** 2
        ? waypoint(unit, station, nodes.indexOf(station)) : march(state, unit, home);
    }
    const destination = escort.targetNode ?? escort.post;
    unit.targetNode = destination;
    const next = nodes[escort.march?.stops[escort.march.next]] ?? roadNodes[destination];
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
        } else if (next >= roadNodes.length - 6) {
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

  function getSafeRallyNode(state, camp, alive = state.units.filter(u => u.hp > 0 && !u.structure), ownSpawns = null, targetNode = null) {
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
    const linkThreat = new Float64Array(roadLinks.length);
    const nodeThreat = new Float64Array(n);

    for (const unit of alive) {
      if (unit.side === camp.side) continue;
      const pwr = unitBasePower(unit) * cfg.powerScale;
      let bestLink = -1;
      let bestDist2 = 680 ** 2;
      for (let i = 0; i < roadLinks.length; i++) {
        const [a, b] = roadLinks[i];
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

      for (let i = 0; i < roadLinks.length; i++) {
        const [a, b] = roadLinks[i];
        if (a !== u && b !== u) continue;
        const v = a === u ? b : a;
        const travelTime = roadLengths[a][b] / MARCH_SPEED_ESTIMATE;
        const enemyPower = linkThreat[i] + 0.5 * (nodeThreat[a] + nodeThreat[b]);
        let weight = cfg.alpha * travelTime + cfg.beta * enemyPower;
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
      if (u.side !== camp.side || u.profile.role === 'commander') continue;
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
      const baseRate = nodeIndex === 0 ? 0.70 : post.rate;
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
      const targetGate = state.units[armies[targetCamp.side]?.gate];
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
    const candidates = alive.filter(u => u.side === camp.side && u.profile.role !== 'commander' &&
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
    const rallying = alive.filter(u => u.side === camp.side && u.profile.role !== 'commander' && u.squadRole === 'RALLYING');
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
      const reserve = alive.filter(u => u.side === camp.side && u.profile.role !== 'commander' && u.squadRole === 'RESERVE_FORK');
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
    for (const u of alive) {
      if (u.side !== camp.side || u.profile.role === 'commander' || u.squadRole !== 'FIELD_SQUAD') continue;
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
      if (crossBridgeBlocked && isOppositeSideNode(camp, t)) {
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
    const cfg = DISPATCH_CONFIG;
    const war = state.frontier;
    const army = war.armies[camp.side];
    const homeNode = homeNodeOf(camp);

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
      const jitter = 0.94 + nextFrontierRandom(war) * 0.12;
      evalRes.utility *= jitter;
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
        !(crossBridgeBlocked && isOppositeSideNode(camp, t.node)))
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
        if (crossBridgeBlocked && isOppositeSideNode(camp, target)) continue;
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
          if (crossBridgeBlocked && isOppositeSideNode(camp, target)) continue;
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
    const alive = state.units.filter(u => u.hp > 0 && !u.structure);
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
      unit.profile.role !== 'commander' && !unit.action && !unit.reaction && !unit.jump &&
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
    for (const unit of state.units) {
      if (unit.hp <= 0 || sides.has(unit.side)) continue;
      Object.assign(unit, { hp: 0, action: null, flourish: null, jump: null, dash: 0, bannerBuff: null });
      if (unit.crossbow) unit.crossbow = null;
    }
    if (remaining.length < 2) return remaining[0]?.side ?? null;
    const alive = state.units.filter(unit => unit.hp > 0 && !unit.structure);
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
      for (const unit of alive) if (inPost(point, unit)) occupants.add(unit.side);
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
          point.owner = side;
          point.claimant = null;
          point.held = 0;
          point.awaitingSupply = side === 'ally';
          const cheered = side === 'ally' && saluteCapture(state, point, alive);
          const duration = 1.85;
          state.effects.push({ type: 'cue', cue: 'capture', id: ++state.cueId, x: point.x, y: point.y,
            name: point.name, side, post: index, cheered, life: duration, duration });
        }
      }
    }
    for (const home of remaining) {
      const army = armies[home.side];
      army.income = supplyIncome(home, points, home.side === 'ally' ? newSuppliers : null);
      army.grain = Math.min(GRAIN_CAP, army.grain + dt * army.income);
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
      !unit.structure && unit.profile.role !== 'commander'), 0);
  }

  function availableRecruits(state, side, automatic) {
    const army = state.frontier.armies[side];
    if (!army || state.phase !== 'fighting' || state.units[army.gate].hp <= 0 || army.grain < SOLDIER_COST ||
        (automatic && state.time < army.recruitAt)) return 0;
    const interval = 15 - .375 * Math.min(24, Math.max(0, army.grain - RECRUIT_COST));
    if (state.time - army.lastRecruitTime < interval) return 0;
    const count = Math.min(3, ARMY_CAP - soldierCount(state, side) - (army.pendingRecruits?.length ?? 0));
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
    boundaryPoint, travel, canStand, canFight, projectileRange, projectileBarrier, fortificationContact, postOutline, inPost, medicineAvailable,
    deployment, gateOpen, create, nextFrontierRandom, objective, commanderObjective, commanderRetreat, commanderAidStation,
    tick, soldierCount, availableRecruits, reserveRecruits, supplyIncome,
    reinforcementPlan, rallyPost, reserveRallyStation, getSafeRallyNode, attackTarget, unitTargetCampSide, computeHostileDijkstra,
    evaluateTargetUtility, onDecisionTick, remainingRoadLength };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishFrontier = api;
})();
