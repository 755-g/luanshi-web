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
  const [SUPPLY, CENTER_LINE, FORWARD, MAIN_ATTACK, SECOND_ATTACK, GATE_GUARD] = [0, 1, 2, 3, 4, 5];
  const MARCH_SPEED_ESTIMATE = 180; // Map units per second for a mixed infantry wave.
  const isAssaultSquad = squad => squad === MAIN_ATTACK || squad === SECOND_ATTACK;
  const openingSquads = [GATE_GUARD, SUPPLY, GATE_GUARD, MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK,
    CENTER_LINE, CENTER_LINE, CENTER_LINE, CENTER_LINE, CENTER_LINE, SECOND_ATTACK,
    FORWARD, MAIN_ATTACK, SECOND_ATTACK, MAIN_ATTACK, MAIN_ATTACK, MAIN_ATTACK];
  const openingOrders = openingSquads.map((squad, index) => ({
    squad, member: openingSquads.slice(0, index).filter(other => isAssaultSquad(squad) ? isAssaultSquad(other) : other === squad).length,
  }));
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
    for (let index = 0; index < gates.length; index++) {
      const gate = gates[index];
      if (gate.hp > 0 && gate.side !== unit.side && target !== gate) mask |= 1 << index;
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

  const canFight = (from, to, unit = from, target = to) =>
    !firstBank(from, to) && !firstObstacle(from, to, 0, closedGates(unit, target));

  function projectileRange(unit, { dx, dy }, range) {
    const end = { x: unit.x + dx * range, y: unit.y + dy * range };
    const bank = firstBank(unit, end);
    const obstacle = firstObstacle(unit, end, 0, closedGates(unit));
    return range * Math.min(bank?.t ?? 1, obstacle?.t ?? 1);
  }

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
  const nodes = [...roadNodes, ...passLanes.flat(2), ...siegeCrossings.flat(), ...keepBypass, ...gateBypass, ...campPassages];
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
    return { x: camp.x - camp.facing * setback, y: camp.y - camp.facing * across * spacing,
      squad, member, post, assault, formationSlot, facing: camp.facing };
  }

  function gateOpen(state, gate) {
    const entrance = gate.building ?? gate.headquarters;
    return Boolean(entrance) && state.phase === 'fighting' && gate.hp > 0 && state.units.some(unit =>
      !unit.structure && unit.side === gate.side && unit.hp > 0 &&
      Math.abs(unit.x - gate.x) < 116 && Math.abs(unit.y - gate.y) < entrance.halfSpan - 19);
  }

  function create(random = Math.random) {
    return {
      horse: { x: camp.x + 245, y: camp.y - 24, facing: camp.facing, rider: null },
      points: posts.map(post => ({ ...post, owner: null, claimant: null, held: 0, contested: false,
        awaitingSupply: false, medicineRestockAt: 0 })),
      passArrivals: new Set(),
      passBattleStarted: false,
      armies: Object.fromEntries(camps.map(({ side }, index) => {
        const attackOrder = camps.filter(rival => rival.side !== side);
        for (let i = attackOrder.length - 1; i > 0; i--) {
          const next = Math.floor(random() * (i + 1));
          [attackOrder[i], attackOrder[next]] = [attackOrder[next], attackOrder[i]];
        }
        return [side, { gate: null, grain: 12, recruitAt: 8 + index * .3, waves: 0,
          lastRecruitTime: -Infinity, income: .8, gateThreat: 0, attackOrder, attackCamp: null, secondaryAttackCamp: null }];
      })),
    };
  }

  const secure = (post, side) => post.owner === side && !post.contested && !post.claimant;

  function yardWaypoint(unit, goal, index) {
    const { camp, member } = unit;
    const contesting = unit.attackingCamp || (index === 0 && member >= GARRISON_LIMIT);
    const columns = contesting ? 4 : 3;
    const slot = member % (contesting ? 12 : GARRISON_LIMIT);
    const rank = Math.floor(slot / columns);
    // Garrison slots alternate sides of the road through the capture yard.
    const depth = contesting ? rank - 1 : (slot % 2) * 2 - 1;
    const x = goal.x + (slot % columns - (columns - 1) / 2) * 71 * camp.facing;
    const y = goal.y + depth * 78;
    return waypoint(unit, { x, y }, index);
  }

  function marchStops(unit, destination, assemble) {
    const stops = roadPath(unit, destination).slice(0, -1);
    const crossing = destination >= posts.length ? stops.indexOf(0) : -1;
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

  function march(unit, destination, points, assemble = false) {
    if (unit.march?.destination !== destination || unit.march.assemble !== assemble) {
      unit.march = { destination, assemble, stops: marchStops(unit, destination, assemble), next: 0 };
    }
    const { stops } = unit.march;
    const targetCamp = camps[destination - posts.length];
    while (unit.march.next < stops.length) {
      const index = stops[unit.march.next];
      const post = points[index];
      if (post) {
        if (targetCamp && (index === targetCamp.forwardPost || index === targetCamp.supplyPost) && !secure(post, unit.side)) {
          return yardWaypoint(unit, post, index);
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
    return targetCamp ? waypoint(unit, nodes[destination], destination) : yardWaypoint(unit, points[destination], destination);
  }

  function updateAttackTargets(state, army) {
    const { armies } = state.frontier;
    const targets = army.attackOrder.filter(target => state.units[armies[target.side].gate].hp > 0);
    if (!targets.includes(army.attackCamp)) {
      army.attackCamp = targets.find(target => target !== army.secondaryAttackCamp) ?? targets[0] ?? null;
    }
    if (!targets.includes(army.secondaryAttackCamp) || army.secondaryAttackCamp === army.attackCamp) {
      army.secondaryAttackCamp = targets.find(target => target !== army.attackCamp) ?? army.attackCamp;
    }
  }

  function attackTarget(state, side, squad) {
    const army = state.frontier.armies[side];
    return squad === SECOND_ATTACK ? army.secondaryAttackCamp : army.attackCamp;
  }

  function attackObjective(state, unit) {
    const { points, armies } = state.frontier;
    const army = armies[unit.side];
    let target = attackTarget(state, unit.side, unit.squad);
    if (!target || state.units[armies[target.side].gate].hp <= 0) {
      updateAttackTargets(state, army);
      target = attackTarget(state, unit.side, unit.squad);
    }
    return target ? march(unit, posts.length + camps.indexOf(target), points) : yardWaypoint(unit, points[unit.post], unit.post);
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

  function objective(state, unit) {
    const { points, passBattleStarted } = state.frontier;
    if (unit.homeRelief) {
      if (state.frontier.armies[unit.side].gateThreat > 0) {
        return waypoint(unit, { x: unit.camp.x + unit.camp.facing * 145,
          y: unit.camp.y + (unit.member % 3 - 1) * 38 }, posts.length + camps.indexOf(unit.camp));
      }
      unit.homeRelief = false;
    }
    // With no enemy in range, opening archers follow their route into the pass.
    if (unit.profile.weapon === 'bow' && unit.marchToPass) {
      if (!passBattleStarted || !atPassApproach(unit)) return march(unit, 0, points, unit.attackingCamp && !passBattleStarted);
      unit.marchToPass = false;
    }
    if (unit.attackingCamp) {
      const fork = unit.camp.facing === 1 ? west : east;
      const pastFork = (unit.x - fork.x) * unit.camp.facing >= ASSEMBLY_START;
      if (!passBattleStarted || (unit.marchToPass && !pastFork)) return march(unit, 0, points, true);
      unit.marchToPass = false;
      return attackObjective(state, unit);
    }
    if (unit.squad === GATE_GUARD) return gateGuardWaypoint(unit);
    const post = points[unit.post];
    if (unit.post === 0 && unit.member >= GARRISON_LIMIT) {
      if (secure(post, unit.side) && unit.march?.destination === 0 && unit.march.next === unit.march.stops.length) {
        const x = post.x - unit.camp.facing * (250 + Math.floor((unit.member - 3) / 3) * 62);
        const y = post.y + ((unit.member - 3) % 3 - 1) * 68;
        return waypoint(unit, { x, y }, 0);
      }
    } else if (inPost(post, unit)) unit.guardPost = unit.post;
    return march(unit, unit.post, points);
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

  function bestAllocation(tasks, amount) {
    const gains = tasks.map(({ force, required, value, eta, capacity }) => {
      const completion = x => 1 / (1 + Math.exp((required - force - x) / 2));
      const discount = value * Math.exp(-eta / 30);
      return Array.from({ length: Math.min(amount, capacity) + 1 }, (_, x) => discount * (completion(x) - completion(0)));
    });
    const counts = tasks.map(() => 0);
    let best;
    let highest = -Infinity;
    function search(index, left, score) {
      if (index === tasks.length) {
        if (left === 0 && score > highest) {
          best = counts.slice();
          highest = score;
        }
        return;
      }
      for (let x = 0; x <= left && x < gains[index].length; x++) {
        counts[index] = x;
        search(index + 1, left - x, score + gains[index][x]);
      }
    }
    search(0, amount, 0);
    return best;
  }

  function reinforcementPlan(state, camp, amount) {
    const { points, armies, passBattleStarted } = state.frontier;
    const army = armies[camp.side];
    const home = posts.length + camps.indexOf(camp);
    const alive = state.units.filter(unit => unit.hp > 0 && !unit.structure);
    const targets = [army.attackCamp, army.secondaryAttackCamp];
    const merged = passBattleStarted && targets[0] && targets[0] === targets[1];
    const destinations = [camp.supplyPost, 0, camp.forwardPost, 0, 0, home];
    const values = [9, 55, 7, 55, 28, 6];
    const required = [1, 4, 1, 4, 2, 2];
    const occupied = values.map(() => new Set());
    occupied[SECOND_ATTACK] = occupied[MAIN_ATTACK];
    const rallies = values.map(() => null);
    for (const squad of [MAIN_ATTACK, SECOND_ATTACK]) {
      const target = targets[squad - MAIN_ATTACK];
      if (!passBattleStarted || !target) {
        destinations[squad] = camp.facing === 1 ? westNode : eastNode;
        continue;
      }
      const gate = state.units[armies[target.side].gate];
      const gateNode = posts.length + camps.indexOf(target);
      destinations[squad] = roadPaths[home][gateNode].find(node =>
        (node === target.forwardPost || node === target.supplyPost) && !secure(points[node], camp.side)) ?? gateNode;
      values[squad] *= 1 + 2 * (1 - gate.hp / gate.maxHp);
      rallies[squad] = rallyPost(state, camp, squad);
    }
    const tasks = destinations.map((node, squad) => {
      const origin = rallies[squad] ? points.indexOf(rallies[squad]) : home;
      const eta = roadLengths[origin][node] / MARCH_SPEED_ESTIMATE;
      const bySide = new Map();
      for (const unit of alive) {
        if (unit.side === camp.side) continue;
        const pressure = unit.hp / unit.maxHp * Math.max(0, 1 - distance(unit, roadNodes[node]) / 750);
        bySide.set(unit.side, (bySide.get(unit.side) ?? 0) + pressure);
      }
      const rivals = [...bySide.values()].sort((a, b) => b - a);
      const pressure = rivals.reduce((sum, n, i) => sum + n * (i ? .35 : 1), 0);
      const post = points[node];
      let control = 1;
      if (post && !isAssaultSquad(squad)) {
        if (secure(post, camp.side)) control = .65;
        else if (post.owner && post.owner !== camp.side) control = 1.7;
      }
      const value = values[squad] * control * (1 + Math.min(pressure, 8) / 4);
      return { force: 0, required: Math.max(required[squad], 1 + pressure), value: eta <= TIME_LIMIT - state.time ? value : 0,
        eta, capacity: amount };
    });

    let defenders = 0;
    for (const unit of alive) {
      if (unit.side !== camp.side) continue;
      const health = unit.hp / unit.maxHp;
      if (unit.squad === GATE_GUARD || unit.homeRelief) defenders += health * Math.max(0, 1 - distance(unit, camp) / 750);
      if (unit.profile.role === 'commander') continue;
      occupied[unit.squad].add(unit.member);
      const squad = merged && unit.squad === SECOND_ATTACK ? MAIN_ATTACK : unit.squad;
      if (unit.homeRelief && army.gateThreat > 0) continue;
      const eta = remainingRoadLength(unit, destinations[squad]) / (unit.profile.speed * .73);
      tasks[squad].force += health * Math.exp(-Math.max(0, eta - tasks[squad].eta) / 12);
    }
    for (const squad of [SUPPLY, FORWARD, GATE_GUARD]) tasks[squad].capacity = Math.max(0, GARRISON_LIMIT - occupied[squad].size);
    for (const squad of [MAIN_ATTACK, SECOND_ATTACK]) {
      if (passBattleStarted && !targets[squad - MAIN_ATTACK]) tasks[squad].capacity = 0;
    }
    if (merged) tasks[SECOND_ATTACK].capacity = 0;
    const relief = Math.min(amount, Math.max(0, Math.ceil(army.gateThreat - defenders)));
    tasks[GATE_GUARD].force += relief;
    const allocation = bestAllocation(tasks, amount - relief);
    const orders = [];
    function addOrder(squad, homeRelief) {
      let member = 0;
      while (occupied[squad].has(member)) member++;
      occupied[squad].add(member);
      const slot = [0, 1, 2, 0, 2, 0][squad] * SQUAD_SIZE + orders.length;
      orders.push({ slot, squad, member, rally: rallies[squad], homeRelief });
    }
    for (let i = 0; i < relief; i++) addOrder(CENTER_LINE, true);
    for (const [squad, count] of allocation.entries()) {
      for (let i = 0; i < count; i++) addOrder(squad, false);
    }
    return orders;
  }

  function rallyPost(state, camp, squad = MAIN_ATTACK) {
    const { points, armies } = state.frontier;
    const target = attackTarget(state, camp.side, squad);
    if (!target || state.units[armies[target.side].gate].hp <= 0) return null;
    const enemies = state.units.filter(unit => unit.hp > 0 && !unit.structure && unit.side !== camp.side);
    if (enemies.some(unit => distanceSquared(unit, camp) < 500 ** 2)) return null;
    const path = roadPaths[posts.length + camps.indexOf(camp)][posts.length + camps.indexOf(target)];
    let rally = null;
    for (const index of path) {
      const post = points[index];
      if (!post) continue;
      if (!secure(post, camp.side)) break;
      if (index !== camp.supplyPost && enemies.every(unit => distanceSquared(unit, post) > 260 ** 2)) rally = post;
    }
    return rally;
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
    const remaining = camps.filter(camp => state.units[armies[camp.side].gate].hp > 0);
    const sides = new Set(remaining.map(camp => camp.side));
    for (const unit of state.units) {
      if (unit.hp <= 0 || sides.has(unit.side)) continue;
      Object.assign(unit, { hp: 0, action: null, flourish: null, jump: null, dash: 0 });
    }
    if (remaining.length < 2) return remaining[0]?.side ?? null;
    const alive = state.units.filter(unit => unit.hp > 0 && !unit.structure);
    if (!war.passBattleStarted) {
      for (const unit of alive) {
        if ((unit.post === 0 || unit.attackingCamp) && unit.x >= west.x && unit.x <= east.x &&
            Math.abs(unit.y - CENTER.y) <= PASS_LANE_OFFSET + 90) passArrivals.add(unit.side);
      }
      war.passBattleStarted = remaining.every(({ side }) => passArrivals.has(side));
    }
    const grainBefore = Math.floor(armies.ally.grain + .0001);
    const newSuppliers = [];
    for (const [index, point] of points.entries()) {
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
        point.held += dt;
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
    if (war.passBattleStarted) {
      for (const home of remaining) {
        const army = armies[home.side];
        if (army.attackCamp && army.secondaryAttackCamp && sides.has(army.attackCamp.side) && sides.has(army.secondaryAttackCamp.side)) continue;
        updateAttackTargets(state, army);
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
    const count = Math.min(3, ARMY_CAP - soldierCount(state, side));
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

  const api = { arena, ARMY_SIZE, ARMY_CAP, GRAIN_CAP, GATE_HP, RECRUIT_COST, CAPTURE_TIME, CAPTURE_SALUTE_TIME, TIME_LIMIT, boundaryPoint,
    travel, canFight, projectileRange, fortificationContact, postOutline, inPost, medicineAvailable, deployment, gateOpen, create, objective, tick,
    soldierCount, availableRecruits, reserveRecruits, supplyIncome, bestAllocation, reinforcementPlan, rallyPost, attackTarget };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishFrontier = api;
})();
