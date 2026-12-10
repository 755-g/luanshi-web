(() => {
  'use strict';

  // BEGIN PACKED CEL COORDINATES
  // The origin is [footX, footY] on the ground and [seatX, seatY] on horseback.
  const sheets = ["ground", "blades", "skills", "crossbow", "mounted"];
  const pixelsPerUnit = 2.4;
  const gutter = 24;
  const cels = {
    idle: [
      {"sheet": 0, "crop": [877, 0, 212, 313], "origin": [136, 288], "crown": 24},
      {"sheet": 0, "crop": [1089, 0, 212, 313], "origin": [136, 288], "crown": 24},
      {"sheet": 0, "crop": [1301, 0, 213, 313], "origin": [137, 288], "crown": 24},
      {"sheet": 0, "crop": [1514, 0, 213, 313], "origin": [137, 288], "crown": 24},
      {"sheet": 0, "crop": [1727, 0, 213, 313], "origin": [138, 288], "crown": 24},
      {"sheet": 0, "crop": [0, 315, 213, 313], "origin": [138, 288], "crown": 24},
      {"sheet": 0, "crop": [213, 315, 213, 313], "origin": [138, 288], "crown": 24},
      {"sheet": 0, "crop": [426, 315, 213, 313], "origin": [138, 288], "crown": 24},
    ],
    walk: [
      {"sheet": 0, "crop": [531, 628, 256, 310], "origin": [149, 286], "support": [203, 285], "bodyX": 141, "crown": 24},
      {"sheet": 0, "crop": [1607, 315, 245, 311], "origin": [165, 286], "support": [197, 285], "bodyX": 142, "crown": 24},
      {"sheet": 0, "crop": [639, 315, 218, 313], "origin": [160, 288], "support": [171, 287], "bodyX": 140, "crown": 24},
      {"sheet": 0, "crop": [225, 0, 219, 314], "origin": [135, 289], "support": [124, 288], "bodyX": 138, "crown": 25},
      {"sheet": 0, "crop": [0, 0, 225, 315], "origin": [153, 290], "support": [121, 290], "bodyX": 145, "crown": 24},
      {"sheet": 0, "crop": [0, 628, 262, 311], "origin": [158, 286], "support": [104, 285], "bodyX": 138, "crown": 24},
      {"sheet": 0, "crop": [1108, 315, 256, 312], "origin": [151, 286], "support": [205, 286], "bodyX": 139, "crown": 25},
      {"sheet": 0, "crop": [1364, 315, 243, 312], "origin": [163, 286], "support": [195, 286], "bodyX": 145, "crown": 25},
      {"sheet": 0, "crop": [444, 0, 220, 314], "origin": [160, 288], "support": [171, 287], "bodyX": 145, "crown": 24},
      {"sheet": 0, "crop": [664, 0, 213, 314], "origin": [151, 288], "support": [140, 287], "bodyX": 141, "crown": 24},
      {"sheet": 0, "crop": [857, 315, 251, 313], "origin": [137, 288], "support": [105, 287], "bodyX": 138, "crown": 24},
      {"sheet": 0, "crop": [262, 628, 269, 311], "origin": [149, 286], "support": [95, 285], "bodyX": 140, "crown": 24},
    ],
    jump: [
      {"sheet": 0, "crop": [0, 939, 266, 292], "origin": [162, 266], "crown": 24},
      {"sheet": 0, "crop": [787, 628, 260, 310], "origin": [148, 286], "crown": 24},
      {"sheet": 0, "crop": [1311, 628, 252, 302], "origin": [154, 281], "crown": 24},
      {"sheet": 0, "crop": [266, 939, 269, 289], "origin": [149, 267], "crown": 25},
      {"sheet": 0, "crop": [1047, 628, 264, 308], "origin": [144, 283], "crown": 24},
      {"sheet": 0, "crop": [1563, 628, 255, 295], "origin": [151, 272], "crown": 25},
    ],
    attack1: [
      {"sheet": 1, "crop": [1248, 313, 302, 302], "origin": [182, 278], "grip": [116, 151], "tip": [28, 245], "crown": 26},
      {"sheet": 1, "crop": [1550, 313, 325, 302], "origin": [179, 277], "grip": [271, 138], "tip": [300, 274], "crown": 25},
      {"sheet": 1, "crop": [0, 618, 353, 302], "origin": [173, 277], "grip": [229, 131], "tip": [328, 194], "crown": 25},
      {"sheet": 1, "crop": [1163, 0, 362, 306], "origin": [176, 282], "grip": [241, 67], "tip": [336, 40], "crown": 25},
      {"sheet": 1, "crop": [0, 0, 373, 313], "origin": [182, 289], "grip": [256, 65], "tip": [349, 25], "crown": 32},
      {"sheet": 1, "crop": [269, 313, 346, 304], "origin": [153, 279], "grip": [208, 110], "tip": [317, 143], "crown": 25},
      {"sheet": 1, "crop": [1525, 0, 292, 306], "origin": [187, 281], "grip": [129, 150], "tip": [29, 239], "crown": 24},
    ],
    attack2: [
      {"sheet": 1, "crop": [1543, 618, 272, 297], "origin": [146, 272], "grip": [126, 143], "tip": [245, 135], "crown": 25},
      {"sheet": 1, "crop": [619, 920, 375, 294], "origin": [197, 269], "grip": [238, 104], "tip": [349, 102], "crown": 24},
      {"sheet": 1, "crop": [0, 1217, 361, 290], "origin": [167, 265], "grip": [218, 104], "tip": [336, 102], "crown": 25},
      {"sheet": 1, "crop": [0, 1507, 411, 280], "origin": [173, 255], "grip": [282, 86], "tip": [385, 83], "crown": 25},
      {"sheet": 1, "crop": [1564, 1217, 367, 287], "origin": [166, 262], "grip": [239, 99], "tip": [341, 96], "crown": 24},
      {"sheet": 1, "crop": [615, 313, 327, 304], "origin": [156, 279], "grip": [177, 120], "tip": [302, 141], "crown": 25},
      {"sheet": 1, "crop": [942, 313, 306, 304], "origin": [161, 278], "grip": [172, 153], "tip": [279, 231], "crown": 24},
    ],
    attack3: [
      {"sheet": 1, "crop": [685, 0, 238, 308], "origin": [108, 283], "grip": [175, 157], "tip": [86, 247], "crown": 26},
      {"sheet": 1, "crop": [923, 0, 240, 307], "origin": [136, 282], "grip": [183, 161], "tip": [95, 250], "crown": 25},
      {"sheet": 1, "crop": [373, 0, 312, 309], "origin": [119, 285], "grip": [203, 85], "tip": [286, 24], "crown": 30},
      {"sheet": 1, "crop": [353, 618, 336, 302], "origin": [135, 278], "grip": [218, 69], "tip": [310, 29], "crown": 26},
      {"sheet": 1, "crop": [296, 920, 323, 296], "origin": [139, 271], "grip": [197, 102], "tip": [298, 112], "crown": 24},
      {"sheet": 1, "crop": [970, 1217, 321, 288], "origin": [144, 263], "grip": [214, 156], "tip": [295, 217], "crown": 23},
      {"sheet": 1, "crop": [1313, 920, 296, 292], "origin": [137, 267], "grip": [192, 162], "tip": [272, 239], "crown": 25},
      {"sheet": 1, "crop": [689, 618, 297, 302], "origin": [123, 277], "grip": [172, 152], "tip": [272, 210], "crown": 25},
      {"sheet": 1, "crop": [0, 313, 269, 305], "origin": [123, 280], "grip": [165, 158], "tip": [245, 224], "crown": 26},
    ],
    aerial: [
      {"sheet": 1, "crop": [986, 618, 247, 301], "origin": [139, 276], "grip": [81, 67], "tip": [25, 144], "crown": 24},
      {"sheet": 1, "crop": [1291, 1217, 273, 288], "origin": [152, 267], "grip": [89, 64], "tip": [26, 118], "crown": 25},
      {"sheet": 1, "crop": [1609, 920, 308, 291], "origin": [187, 270], "grip": [100, 65], "tip": [24, 159], "crown": 25},
      {"sheet": 1, "crop": [994, 920, 319, 293], "origin": [146, 271], "grip": [185, 85], "tip": [293, 82], "crown": 24},
      {"sheet": 1, "crop": [361, 1217, 328, 290], "origin": [149, 270], "grip": [206, 115], "tip": [302, 183], "crown": 25},
      {"sheet": 1, "crop": [689, 1217, 281, 290], "origin": [138, 269], "grip": [176, 128], "tip": [255, 196], "crown": 24},
      {"sheet": 1, "crop": [1233, 618, 310, 299], "origin": [139, 277], "grip": [180, 129], "tip": [283, 195], "crown": 25},
      {"sheet": 1, "crop": [0, 920, 296, 297], "origin": [178, 272], "grip": [93, 134], "tip": [28, 192], "crown": 25},
    ],
    skill: [
      {"sheet": 2, "crop": [1519, 335, 295, 306], "origin": [169, 281], "grip": [101, 86], "tip": [25, 25], "crown": 27},
      {"sheet": 2, "crop": [1226, 335, 293, 311], "origin": [160, 286], "grip": [96, 86], "tip": [26, 25], "crown": 32},
      {"sheet": 2, "crop": [0, 955, 377, 292], "origin": [234, 267], "grip": [112, 101], "tip": [25, 25], "crown": 36},
      {"sheet": 2, "crop": [1709, 650, 339, 283], "origin": [216, 258], "grip": [119, 84], "tip": [24, 48], "crown": 25},
      {"sheet": 2, "crop": [903, 650, 382, 298], "origin": [171, 273], "grip": [242, 82], "tip": [357, 59], "crown": 26},
      {"sheet": 2, "crop": [1285, 650, 424, 297], "origin": [193, 272], "grip": [284, 81], "tip": [398, 79], "crown": 25},
      {"sheet": 2, "crop": [570, 650, 333, 300], "origin": [162, 274], "grip": [218, 114], "tip": [308, 137], "crown": 25},
      {"sheet": 2, "crop": [265, 650, 305, 304], "origin": [137, 278], "grip": [196, 141], "tip": [279, 208], "crown": 24},
      {"sheet": 2, "crop": [0, 650, 265, 305], "origin": [163, 279], "grip": [109, 163], "tip": [25, 257], "crown": 25},
    ],
    banner: [
      {"sheet": 2, "crop": [1623, 0, 396, 315], "origin": [114, 289], "crown": 27},
      {"sheet": 2, "crop": [0, 335, 393, 315], "origin": [112, 289], "crown": 27},
      {"sheet": 2, "crop": [1218, 0, 405, 323], "origin": [104, 297], "crown": 35},
      {"sheet": 2, "crop": [0, 0, 404, 335], "origin": [101, 309], "crown": 47},
      {"sheet": 2, "crop": [404, 0, 411, 335], "origin": [116, 310], "crown": 49},
      {"sheet": 2, "crop": [815, 0, 403, 333], "origin": [106, 308], "crown": 47},
      {"sheet": 2, "crop": [393, 335, 418, 315], "origin": [118, 290], "crown": 28},
      {"sheet": 2, "crop": [811, 335, 415, 314], "origin": [111, 289], "crown": 27},
    ],
    crossbow: [
      {"sheet": 3, "crop": [1390, 0, 215, 310], "origin": [100, 286], "muzzle": [188, 180], "crown": 24},
      {"sheet": 3, "crop": [1605, 0, 218, 310], "origin": [100, 286], "muzzle": [189, 116], "crown": 24},
      {"sheet": 3, "crop": [229, 0, 233, 311], "origin": [107, 286], "muzzle": [207, 71], "crown": 24},
      {"sheet": 3, "crop": [1823, 0, 217, 310], "origin": [105, 286], "muzzle": [188, 43], "crown": 24},
      {"sheet": 3, "crop": [0, 312, 239, 310], "origin": [119, 286], "muzzle": [210, 72], "crown": 24},
      {"sheet": 3, "crop": [462, 0, 238, 311], "origin": [117, 286], "muzzle": [210, 133], "crown": 25},
      {"sheet": 3, "crop": [699, 312, 224, 306], "origin": [132, 281], "muzzle": [184, 64], "support": [170, 280], "bodyX": 110, "crown": 24},
      {"sheet": 3, "crop": [239, 312, 232, 310], "origin": [157, 286], "muzzle": [194, 71], "support": [170, 285], "bodyX": 122, "crown": 24},
      {"sheet": 3, "crop": [471, 312, 228, 308], "origin": [154, 284], "muzzle": [186, 70], "support": [141, 283], "bodyX": 119, "crown": 25},
      {"sheet": 3, "crop": [700, 0, 228, 311], "origin": [117, 286], "muzzle": [187, 71], "support": [79, 286], "bodyX": 112, "crown": 25},
      {"sheet": 3, "crop": [0, 0, 229, 312], "origin": [125, 286], "muzzle": [188, 72], "support": [163, 286], "bodyX": 112, "crown": 25},
      {"sheet": 3, "crop": [923, 312, 228, 306], "origin": [143, 281], "muzzle": [187, 68], "support": [156, 281], "bodyX": 117, "crown": 25},
      {"sheet": 3, "crop": [928, 0, 231, 311], "origin": [106, 286], "muzzle": [191, 70], "support": [93, 286], "bodyX": 110, "crown": 25},
      {"sheet": 3, "crop": [1159, 0, 231, 311], "origin": [105, 286], "muzzle": [191, 70], "support": [67, 286], "bodyX": 110, "crown": 25},
    ],
    mounted_idle: [
      {"sheet": 4, "crop": [0, 618, 251, 281], "origin": [171, 156], "rein": [221, 123], "crown": 24},
      {"sheet": 4, "crop": [1133, 325, 259, 282], "origin": [180, 156], "rein": [227, 123], "crown": 24},
      {"sheet": 4, "crop": [251, 618, 278, 281], "origin": [183, 156], "rein": [246, 120], "crown": 24},
      {"sheet": 4, "crop": [1392, 325, 274, 282], "origin": [178, 157], "rein": [241, 118], "crown": 25},
      {"sheet": 4, "crop": [1394, 618, 276, 280], "origin": [179, 157], "rein": [244, 121], "crown": 25},
      {"sheet": 4, "crop": [529, 618, 269, 281], "origin": [190, 156], "rein": [238, 122], "crown": 24},
    ],
    mounted_attack1: [
      {"sheet": 4, "crop": [1670, 618, 256, 280], "origin": [183, 156], "grip": [97, 169], "tip": [26, 218], "crown": 24},
      {"sheet": 4, "crop": [798, 618, 297, 281], "origin": [212, 156], "grip": [80, 144], "tip": [25, 78], "crown": 24},
      {"sheet": 4, "crop": [869, 0, 286, 313], "origin": [208, 192], "grip": [96, 110], "tip": [124, 25], "crown": 60},
      {"sheet": 4, "crop": [0, 325, 272, 293], "origin": [149, 175], "grip": [190, 79], "tip": [246, 24], "crown": 43},
      {"sheet": 4, "crop": [629, 899, 262, 276], "origin": [155, 156], "grip": [180, 86], "tip": [236, 32], "crown": 24},
      {"sheet": 4, "crop": [1095, 618, 299, 281], "origin": [226, 155], "grip": [125, 147], "tip": [26, 211], "crown": 23},
    ],
    mounted_attack2: [
      {"sheet": 4, "crop": [0, 0, 288, 325], "origin": [200, 192], "grip": [98, 73], "tip": [165, 25], "crown": 60},
      {"sheet": 4, "crop": [583, 0, 286, 316], "origin": [204, 192], "grip": [97, 77], "tip": [182, 25], "crown": 60},
      {"sheet": 4, "crop": [1440, 0, 294, 297], "origin": [219, 174], "grip": [100, 75], "tip": [30, 27], "crown": 42},
      {"sheet": 4, "crop": [578, 325, 283, 286], "origin": [206, 164], "grip": [108, 63], "tip": [30, 25], "crown": 32},
      {"sheet": 4, "crop": [1666, 325, 315, 282], "origin": [237, 157], "grip": [105, 78], "tip": [26, 73], "crown": 25},
      {"sheet": 4, "crop": [861, 325, 272, 285], "origin": [202, 158], "grip": [93, 165], "tip": [28, 223], "crown": 26},
    ],
    mounted_attack3: [
      {"sheet": 4, "crop": [288, 0, 295, 322], "origin": [208, 199], "grip": [103, 103], "tip": [165, 24], "crown": 67},
      {"sheet": 4, "crop": [1155, 0, 285, 311], "origin": [203, 190], "grip": [115, 61], "tip": [230, 25], "crown": 58},
      {"sheet": 4, "crop": [0, 899, 321, 279], "origin": [197, 155], "grip": [225, 142], "tip": [295, 218], "crown": 23},
      {"sheet": 4, "crop": [321, 899, 308, 279], "origin": [195, 155], "grip": [226, 139], "tip": [277, 244], "crown": 23},
      {"sheet": 4, "crop": [272, 325, 306, 290], "origin": [222, 158], "grip": [130, 174], "tip": [101, 265], "crown": 26},
      {"sheet": 4, "crop": [1734, 0, 303, 295], "origin": [217, 157], "grip": [135, 169], "tip": [106, 269], "crown": 25},
    ],
  };
  // END PACKED CEL COORDINATES

  const strideLength = 108;
  const comboWindow = .30;
  const hitBrightness = 1.74;
  const tau = Math.PI * 2;
  const palette = {
    ally: '#69b491',
    enemy: '#c16555',
    third: '#5b506d',
    fourth: '#d3a555',
  };
  const edge = {
    ally: '#b5efd4', enemy: '#f2c2a9', third: '#dbd3ee', fourth: '#f6dfaa',
  };
  // Fractions below one run on the existing windup clock. One is contact;
  // fractions above one run on the separate recovery clock.
  const timelines = {
    attack1: [0, .19, .41, .69, 1, 1.26, 1.66],
    attack2: [0, .25, .59, 1, 1.19, 1.44, 1.73],
    attack3: [0, .16, .32, .49, .66, .85, 1, 1.30, 1.66],
    skill: [0, .17, .36, .59, .82, 1, 1.23, 1.48, 1.74],
    banner: [0, .18, .43, .73, 1, 1.22, 1.47, 1.73],
    aerial: [0, .20, .44, .72, 1, 1.28, 1.65, 1.86],
    mounted_attack1: [0, .23, .50, 1, 1.34, 1.65],
    mounted_attack2: [0, .20, .44, 1, 1.31, 1.64],
    mounted_attack3: [0, .24, .56, 1, 1.34, 1.63],
  };
  const jumpFrames = [0, .105, .25, .43, .67, .86];
  const bladeArcs = {
    attack1: { first: 2, width: .25 },
    attack2: { first: 3, width: .07 },
    attack3: { first: 4, width: .27 },
    skill: { first: 4, width: .31 },
    aerial: { first: 3, width: .22 },
    mounted_attack1: { first: 2, width: .23 },
    mounted_attack2: { first: 2, width: .24 },
    mounted_attack3: { first: 2, width: .26 },
  };
  const bow = { lower: 0, raise: 1, aim: 2, recoil: 3, rebound: 4, load: 5, walk: 6 };
  const bowStride = 84;
  const idleRate = 10;
  const movementThreshold = .13;

  const clamp = value => Math.max(0, Math.min(1, value));
  const cycle = phase => phase - Math.floor(phase);
  const fraction = (left, duration) => duration > 0 ? 1 - clamp((left ?? 0) / duration) : 1;
  const indexAt = (marks, progress) => marks.findLastIndex(mark => progress >= mark);
  const pose = (name, index) => ({ name, index });

  function actionFrame(name, action, reducedMotion, jump) {
    const marks = timelines[name];
    const recovery = action.hit ? fraction(action.left, action.recovery) : 0;
    const progress = action.hit ? 1 + recovery : fraction(action.left, action.windup);
    const contact = marks.indexOf(1);
    let index = reducedMotion ? (action.hit ? contact : 0) : indexAt(marks, progress);
    if (name === 'aerial' && jump?.retreatDirection) index = Math.min(index, 5);
    return { name, index, recovery };
  }

  function stepFrame(name, unit, stride, start = 0) {
    const count = cels[name].length - start;
    const travel = (unit.phase ?? 0) * strideLength / (tau * stride);
    const cursor = cycle(travel) * count;
    const index = Math.floor(cursor);
    // Hold the sampled support boot between cel changes. In a locked bow stance
    // the scene already reverses phase when the unit backs away.
    const forward = name === 'walk' ? Math.abs(unit.dx ?? 1) : 1;
    const offset = (.5 - (cursor - index)) * stride / count * clamp((unit.gait ?? 0) / .55) * forward;
    return { name, index: start + index, offset };
  }

  function crossbowFrame(unit, reducedMotion) {
    const { crossbow, crossbowExit: exit } = unit;
    if (crossbow) {
      const warmup = unit.profile?.crossbow?.warmup ?? .24;
      const ready = crossbow.weight ?? fraction(crossbow.warmupLeft, warmup);
      if (ready < .28) return pose('crossbow', bow.lower);
      if (ready < .68) return pose('crossbow', bow.raise);
      const kick = Math.max(crossbow.firePulse ?? 0, crossbow.recoil ?? 0);
      const flash = kick > .67;
      if (!reducedMotion && unit.gait > movementThreshold) {
        return { ...stepFrame('crossbow', unit, bowStride, bow.walk), flash };
      }
      if (flash) return { ...pose('crossbow', bow.recoil), flash };
      if (reducedMotion) return pose('crossbow', bow.aim);
      if (kick > .31) return pose('crossbow', bow.rebound);
      const sinceShot = (unit.profile?.crossbow?.interval ?? .52) - (crossbow.shotTimer ?? 0);
      if (kick > 0 || (crossbow.shots > 0 && sinceShot < .205)) return pose('crossbow', bow.load);
      return pose('crossbow', bow.aim);
    }
    if (exit) {
      const left = typeof exit === 'number' ? exit : exit.weight ?? 1 - fraction(exit.left, exit.duration || .16);
      if (left >= .78) return pose('crossbow', bow.aim);
      if (left >= .42) return pose('crossbow', bow.raise);
      if (left > 0) return pose('crossbow', bow.lower);
    }
    return null;
  }

  function selectFrame(unit, reducedMotion, mounted, now) {
    const { action, jump, combo } = unit;
    const stage = action?.mountedPoseStage ?? action?.attackStage ?? 1;
    const attack = action?.kind === 'attack';
    if (mounted) {
      const name = `mounted_attack${stage}`;
      if ((action?.mounted || action?.kind === 'mounted') && timelines[name]) {
        return actionFrame(name, action, reducedMotion);
      }
      const previous = `mounted_attack${combo?.stage - 1}`;
      if (combo?.mounted && combo.left > comboWindow * .76 && cels[previous]) {
        return pose(previous, cels[previous].length - 1);
      }
      const index = reducedMotion ? 0 : Math.floor(cycle(unit.horseCycle ?? 0) * cels.mounted_idle.length);
      return pose('mounted_idle', index);
    }
    if (action?.aerial || action?.kind === 'aerial') return actionFrame('aerial', action, reducedMotion, jump);
    if (action?.kind === 'skill' || action?.kind === 'banner') return actionFrame(action.kind, action, reducedMotion);
    if (attack && !action.mounted && timelines[`attack${stage}`]) return actionFrame(`attack${stage}`, action, reducedMotion);
    if (jump) {
      const t = fraction(jump.left, jump.duration);
      const index = reducedMotion ? [0, 3, 5][indexAt([0, .23, .80], t)] : indexAt(jumpFrames, t);
      return pose('jump', index);
    }

    const aiming = crossbowFrame(unit, reducedMotion);
    if (aiming) return aiming;
    const previous = `attack${combo?.stage - 1}`;
    if (!combo?.mounted && combo?.left > comboWindow * .76 && cels[previous]) {
      return pose(previous, cels[previous].length - 1);
    }
    if (!reducedMotion && unit.gait > movementThreshold) return stepFrame('walk', unit, strideLength);

    const end = cels.idle.length - 1;
    const beat = Math.floor(now * idleRate) % (2 * end);
    return pose('idle', reducedMotion ? 0 : Math.min(beat, 2 * end - beat));
  }


  function localPoint(cel, point) {
    return [(point[0] - cel.origin[0]) / pixelsPerUnit, (point[1] - cel.origin[1]) / pixelsPerUnit];
  }

  function mountedLean(reducedMotion, horseGait, jumpLean) {
    return reducedMotion ? 0 : Math.min(.12, .045 * horseGait + .16 * jumpLean);
  }

  // Limit the cubic handles when the painted blade changes speed between cels.
  function curve(ctx, points) {
    for (let index = 0; index < points.length - 1; index++) {
      const a = points[Math.max(0, index - 1)];
      const b = points[index];
      const c = points[index + 1];
      const d = points[Math.min(index + 2, points.length - 1)];
      const length = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const tension = (x, y) => Math.min(1 / 6, length * .48 / (Math.hypot(x, y) || 1));
      const enter = tension(c[0] - a[0], c[1] - a[1]);
      const leave = tension(d[0] - b[0], d[1] - b[1]);
      ctx.bezierCurveTo(b[0] + (c[0] - a[0]) * enter, b[1] + (c[1] - a[1]) * enter,
        c[0] - (d[0] - b[0]) * leave, c[1] - (d[1] - b[1]) * leave, ...c);
    }
  }

  function drawBladeArc(ctx, track, unit) {
    const arc = bladeArcs[track.name];
    const frames = cels[track.name];
    if (!arc || track.index < arc.first || track.index === frames.length - 1 || track.recovery == null) return;
    const opacity = clamp(1 - track.recovery / .53);
    if (!opacity) return;
    const trail = frames.slice(Math.max(arc.first - 2, track.index - 3), track.index + 1);
    const outer = trail.map(cel => localPoint(cel, cel.tip));
    const inner = trail.map((cel, i) => {
      const grip = localPoint(cel, cel.grip);
      const width = arc.width * Math.sin(Math.PI * i / (trail.length - 1));
      return outer[i].map((coordinate, axis) => coordinate + (grip[axis] - coordinate) * width);
    }).reverse();
    const [ax, ay] = outer[0];
    const [bx, by] = outer.at(-1);
    if (Math.hypot(bx - ax, by - ay) < 2) return;
    const tint = Object.hasOwn(edge, unit.side) ? edge[unit.side] : edge.ally;
    ctx.save();
    ctx.globalAlpha *= opacity;
    const paint = ctx.createLinearGradient(ax, ay, bx, by);
    paint.addColorStop(0, `${tint}00`);
    paint.addColorStop(.53, `${tint}82`);
    paint.addColorStop(1, '#f3fff5ed');
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    curve(ctx, outer);
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = paint;
    ctx.stroke();
    curve(ctx, inner);
    ctx.closePath();
    ctx.fillStyle = paint;
    ctx.globalAlpha *= .41;
    ctx.fill();
    ctx.restore();
  }


  function drawBoltGlint(ctx, cel, unit) {
    if (!cel.muzzle) return;
    const [x, y] = localPoint(cel, cel.muzzle);
    const kick = clamp(Math.max(unit.crossbow?.recoil ?? 0, unit.crossbow?.firePulse ?? 0));
    ctx.save();
    ctx.globalAlpha *= .30 + kick * .53;
    ctx.strokeStyle = '#fff0c8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x - 5, y + .6);
    ctx.lineTo(x + 12 * kick, y - 4 * kick);
    ctx.stroke();
    ctx.restore();
  }

  function create({ lockStepFeet = true } = {}) {
    if (!globalThis.SkirmishRig && typeof module !== 'undefined' && module.exports) require('../skirmish-rig.js');
    const bakeBrightness = globalThis.SkirmishRig?.bakeBrightness;
    const cache = new Map();
    const cacheLimit = 11_000_000;
    let cachedPixels = 0;
    let rasterScale = 1;
    let art;
    let loading = false;
    let tintLayer;

    function load() {
      if (loading || typeof Image === 'undefined') return;
      loading = true;
      const bitmaps = sheets.map(async name => {
        const image = new Image();
        const mask = new Image();
        image.src = `./art/tactician-${name}.webp`;
        mask.src = `./art/tactician-${name}-mask.png`;
        await Promise.all([image.decode(), mask.decode()]);
        if (image.naturalWidth !== mask.naturalWidth || image.naturalHeight !== mask.naturalHeight) {
          throw new Error(`Mismatched tactician atlas: ${name}`);
        }
        const [body, dye] = await Promise.all([createImageBitmap(image), createImageBitmap(mask)]);
        return { image: body, mask: dye };
      });
      // Hold the decoded bitmaps so the browser cannot defer decoding until an action is drawn.
      Promise.all(bitmaps).then(loaded => { art = loaded; }, () => {});
    }

    function setDisplayScale(scale) {
      const next = Math.min(1, scale / pixelsPerUnit);
      if (next <= 0 || Math.abs(next - rasterScale) < .004) return;
      rasterScale = next;
      cache.clear();
      cachedPixels = 0;
    }

    function colorCel(cel, faction) {
      const [x, y, width, height] = cel.crop;
      const { image, mask } = art[cel.sheet];
      const layer = document.createElement('canvas');
      const w = layer.width = Math.max(1, Math.round(width * rasterScale));
      const h = layer.height = Math.max(1, Math.round(height * rasterScale));
      const ctx = layer.getContext('2d');
      // Filter the reduction once. The live canvas samples this smaller cel for each moving pose.
      if (rasterScale < 1) ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(image, x, y, width, height, 0, 0, w, h);

      // The mask carries fold values in RGB and coverage in alpha.
      tintLayer ??= document.createElement('canvas');
      tintLayer.width = w;
      tintLayer.height = h;
      const tint = tintLayer.getContext('2d');
      if (rasterScale < 1) tint.imageSmoothingQuality = 'high';
      tint.fillStyle = palette[faction];
      tint.fillRect(0, 0, w, h);
      tint.globalCompositeOperation = 'multiply';
      tint.drawImage(mask, x, y, width, height, 0, 0, w, h);
      tint.globalCompositeOperation = 'destination-in';
      tint.drawImage(mask, x, y, width, height, 0, 0, w, h);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.drawImage(tintLayer, 0, 0);
      return layer;
    }

    function painted(cel, side, hit) {
      const faction = Object.hasOwn(palette, side) ? side : 'ally';
      const flash = Boolean(hit && bakeBrightness);
      const [x, y] = cel.crop;
      const key = `${cel.sheet}/${x}/${y}/${faction}/${flash}`;
      const previous = cache.get(key);
      if (previous) {
        cache.delete(key);
        cache.set(key, previous);
        return previous;
      }
      const base = flash ? painted(cel, faction, false) : null;
      const layer = base
        ? bakeBrightness(base, hitBrightness, [0, 0, base.width, base.height]) : colorCel(cel, faction);
      cache.set(key, layer);
      cachedPixels += layer.width * layer.height;
      while (cachedPixels > cacheLimit && cache.size > 1) {
        const [oldKey, evicted] = cache.entries().next().value;
        cachedPixels -= evicted.width * evicted.height;
        cache.delete(oldKey);
      }
      return layer;
    }

    function reinGrip(unit, reducedMotion, horseGait = 0, jumpLean = 0) {
      if (!art) return null;
      const pose = selectFrame(unit, reducedMotion, true, 0);
      const cel = cels[pose.name][pose.index];
      if (!cel.rein) return null;
      const saddle = globalThis.SkirmishHorse?.saddle ?? { x: -14, y: -88 };
      const [x, y] = localPoint(cel, cel.rein);
      const angle = mountedLean(reducedMotion, horseGait, jumpLean);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      return { x: saddle.x + x * cos - y * sin, y: saddle.y + x * sin + y * cos };
    }

    function draw(ctx, unit, reducedMotion, elevation = 0, mounted = false, horseGait = 0, jumpLean = 0) {
      if (unit.hp <= 0) return 0;
      const air = mounted ? elevation : elevation || globalThis.CommanderSkirmish?.jumpHeight?.(unit.jump) || 0;
      load();
      if (!art) return air;

      // drawUnit reflects the whole local coordinate space, including airborne effects and the horse.
      const time = globalThis.performance?.now() ?? Date.now();
      const pose = selectFrame(unit, reducedMotion, mounted, time / 1000);
      const cel = cels[pose.name][pose.index];
      const sprite = painted(cel, unit.side, unit.flash > 0);
      const [ox, oy] = cel.origin;
      const [, , width, height] = cel.crop;
      const tilt = mounted ? mountedLean(reducedMotion, horseGait, jumpLean) : 0;
      ctx.save();
      if (mounted) {
        const saddle = globalThis.SkirmishHorse?.saddle ?? { x: -14, y: -88 };
        ctx.translate(saddle.x, saddle.y - air);
        ctx.rotate(tilt);
      } else {
        // Keep the upper body registered to the moving world position in the wide map.
        // The support boot remains available for foot locking in the close-up modes.
        const offset = lockStepFeet ? pose.offset ?? 0 : (ox - (cel.bodyX ?? ox)) / pixelsPerUnit;
        ctx.translate(offset, -air);
      }
      if (!reducedMotion) drawBladeArc(ctx, pose, unit);
      // These cels are already filtered at screen resolution. Sample them directly
      // to avoid softening the outline again at fractional positions.
      if (rasterScale < 1 && !tilt) ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, -ox / pixelsPerUnit, -oy / pixelsPerUnit, width / pixelsPerUnit, height / pixelsPerUnit);
      if (!reducedMotion && pose.flash) drawBoltGlint(ctx, cel, unit);
      ctx.restore();
      return air;
    }

    return { load, draw, strideLength, reinGrip, setDisplayScale, get ready() { return Boolean(art); } };
  }

  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.SkirmishTactician = api;
})();
