(() => {
  'use strict';

  const rules = globalThis.CommanderSkirmish;
  const mountedCombo = globalThis.SkirmishMountedCombo;
  const spearman = globalThis.SkirmishSpearman;
  const shieldman = globalThis.SkirmishShieldman;
  const archer = globalThis.SkirmishArcher;
  const bowCommanderSprite = globalThis.SkirmishBowCommander;
  const { ARROW_HEIGHT } = archer;
  const { WIDTH, HEIGHT } = rules;
  const byId = id => document.getElementById(id);
  const canvas = byId('battle-canvas');
  const gameShell = document.querySelector('.skirmish-shell');
  const modeMenu = document.querySelector('.game-menu');
  const ctx = canvas.getContext('2d');
  const landscape = document.createElement('canvas');
  landscape.width = WIDTH;
  landscape.height = HEIGHT;
  const sky = landscape.getContext('2d');
  const allyCards = byId('skirmish-ally-team');
  const enemyCards = byId('skirmish-enemy-team');
  const ready = byId('skirmish-ready');
  const aiStart = byId('skirmish-ai-start');
  const result = byId('skirmish-result');
  const resultTitle = byId('skirmish-result-title');
  const allyCount = byId('skirmish-allies');
  const enemyCount = byId('skirmish-enemies');
  const clock = byId('skirmish-clock');
  const selected = byId('skirmish-selected');
  const jumpHint = byId('skirmish-jump-hint');
  const flourishHint = byId('skirmish-flourish-hint');
  const spearGuardHint = byId('skirmish-spear-guard-hint');
  const bannerButton = byId('skirmish-banner');
  const bannerStatus = bannerButton.querySelector('output');
  const mountHint = byId('skirmish-mount-hint');
  const horseStatus = byId('frontier-horse-status');
  const horseReadout = byId('frontier-horse-readout');
  const horseRevive = byId('frontier-horse-revive');
  const horseJumpHint = byId('skirmish-horse-jump-hint');
  const medicineButton = byId('skirmish-medicine');
  const medicineLabel = medicineButton.querySelector('b');
  const medicineDetail = medicineButton.querySelector('small');
  const medicineCount = medicineButton.querySelector('output');
  const soundToggle = byId('skirmish-sound');
  const buttons = Object.fromEntries(['attack', 'skill', 'dash'].map(kind => [kind, byId(`skirmish-${kind}`)]));
  const lan = globalThis.FrontierLan;
  const localSide = () => lan?.side() ?? 'ally';
  let renderedRound = '';
  const query = new URLSearchParams(location.search);
  const strategyPage = document.documentElement.dataset.frontierStrategy !== undefined;
  const trainingQuery = query.get('training');
  const cavalryTest = !strategyPage && query.get('level') === 'frontier-cavalry';
  const frontierMode = strategyPage || cavalryTest || query.get('level') === 'frontier';
  const spectatorMode = !lan && (cavalryTest || (frontierMode && query.get('spectator') === '1'));
  const frontier = globalThis.SkirmishFrontier;
  const ecology = globalThis.SkirmishFrontierEcology;
  const { STANCES } = globalThis.SkirmishFrontierStrategist;
  const frontierAssets = frontierMode && !cavalryTest ? globalThis.SkirmishFrontierAssets?.create() : null;
  const ecologyView = globalThis.SkirmishFrontierEcologyView.create(frontierAssets, ecology.BEASTS);
  let lastEconomy = '';
  frontierAssets?.load().then(() => { lastEconomy = ''; }).catch(() => {});
  const landScale = frontierMode ? .5 : 1;
  const commanderMode = frontierMode || trainingQuery === 'commander';
  const trainingMode = !frontierMode && ['dummy', 'duel', 'commander', 'charge'].includes(trainingQuery) ? trainingQuery : null;
  const drillMode = trainingMode === 'charge';
  const chargeDrill = globalThis.SkirmishChargeDrill;
  const formationChoice = byId('charge-formation');
  const drillButtons = { charge: byId('charge-launch'), rally: byId('charge-rally'), follow: byId('charge-follow') };
  const playerChoice = byId('training-player');
  const opponentChoice = byId('training-opponent');
  const lineupChoice = byId('skirmish-lineup');
  const commanderChoice = byId('skirmish-commander-player');
  const enemyCommanderChoice = byId('skirmish-commander-opponent');
  const arenaChoice = byId('skirmish-arena');
  const objective = byId('skirmish-objective');
  const frontierTools = byId('frontier-tools');
  const frontierEconomy = byId('frontier-economy');
  const fieldOrderKeys = { KeyZ: 'advance', KeyX: 'hold', KeyC: 'withdraw', KeyV: 'auto' };
  const stanceKeys = ['focus', 'wall', 'skirmish'];
  const economyButtons = frontierMode && !spectatorMode ? makeEconomyOrders() : [];
  const economyBuildings = frontierMode && !cavalryTest
    ? Object.values(frontier.arena.economyBuildings).flatMap(Object.values) : [];
  const frontierMapToggle = byId('frontier-map-toggle');
  const spectatorSpeedButton = byId('frontier-spectator-speed');
  const frontierRecruit = byId('frontier-recruit');
  const frontierSwitch = byId('frontier-switch-control');
  const fieldOrders = byId('frontier-field-orders');
  const fieldOrderButtons = [...fieldOrders.querySelectorAll('[data-field-order]')];
  const stanceButtons = [...fieldOrders.querySelectorAll('[data-stance]')];
  const stanceCooldown = byId('frontier-stance-cooldown');
  const orderHint = byId('frontier-order-hint');
  let orderHintUntil = 0;
  const combatActions = byId('skirmish-combat-actions');
  const strategistHint = byId('frontier-strategist-hint');
  const cavalryFollowButton = byId('frontier-follow-cavalry');
  const cavalrySlowButton = byId('frontier-slow-cavalry');
  arenaChoice.value = query.get('arena') === 'ford' ? 'ford' : 'plain';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SHAKE_DURATION = .18;
  const STOCKADE_SHAKE_DURATION = .30;
  const SPECTATOR_CAMERA_SPEED = 2600;
  const LARGE_FLAGPOLE_TOP = -230;
  const LARGE_FLAG_RAISED = LARGE_FLAGPOLE_TOP + 29;
  const FLAG_CLOTH = {
    ally: ['#274c40', '#548b73', '青'],
    enemy: ['#682f27', '#b65d46', '赤'],
    third: ['#423b54', '#807294', '玄'],
    fourth: ['#684417', '#b68a3d', '金'],
  };
  const COMMANDER_SCALE = 1.42;
  const CAVALRY_MAP_DRAW_INTERVAL = 1000 / 60;
  const TRAINING_CONTROLS = 'WASD 或方向键移动，J 普攻，K 技能，左 Shift 闪避';
  const CAVALRY_CONTROLS = '骑兵持续奔跑，WASD 或方向键转向，J 骑枪轻刺，K 纵马冲锋，空格骑马跳跃';
  const COMMANDER_CONTROLS = 'WASD 或方向键移动，空格跳跃，J 卷阵五枪，空中 J 下劈，K 横扫千军，长按 L 摇枪花，左 Shift 闪避';
  const TACTICIAN_CONTROLS = 'WASD 或方向键移动，空格跳跃，J 惊鸿三剑，空中 J 后跃返射，K 破阵长虹，L 短按举旗或长按连弩，左 Shift 闪避';
  const BOW_COMMANDER_CONTROLS = 'WASD 或方向键移动，J 四段连射，K 贯阵箭，L 连珠散射，左 Shift 翻滚，空格跳跃强化空中放出的箭';
  const MOUNTED_BOW_CONTROLS = 'WASD 或方向键骑行，空格骑马跳跃，J 四段连射，K 贯阵箭，L 连珠散射';
  const REAR_SHOT_OFFSET = { x: 48, y: 10 };
  const IRON_CONTROLS = 'WASD 或方向键移动，J 铁山六拳，K 合拳重震，L 铁衣（减伤、免控、出拳加快），左 Shift 短挪步';
  const MEDICINE_COLOR = '#a7edbf';
  const SPEAR_READY_TIP = 82;
  const SPEAR_THRUST_TIP = 59;
  const SPEAR_READY_HAND_SPACING = 46;
  const SPEAR_ATTACK_HAND_SPACING = 21;
  const SWEEP_DEPTH = .22;
  const SHIELD_ATTACK_GOLD = '#f5d795';
  const SHIELD_ATTACK_HIGHLIGHT = '#fff8e4';
  const WEAPON_BADGE = { spear: '枪', shield: '盾', bow: '弓', sword: '剑', fist: '拳' };
  const sides = {
    ally: { color: '#8ddbbb', dark: '#294940', cloth: '#50876f', armor: '#6f8471' },
    enemy: { color: '#f59c85', dark: '#58312c', cloth: '#a85546', armor: '#89675a' },
    third: { color: '#bdb2ed', dark: '#373252', cloth: '#6b5c98', armor: '#77708b' },
    fourth: { color: '#f3ca79', dark: '#573f20', cloth: '#ad813d', armor: '#958062' },
    garrison: { color: '#ded0ac', dark: '#3f3b36', cloth: '#746556', armor: '#736b5e' },
  };
  const keys = new Set();
  let bannerPointer = null;
  let flourishReleased = false;
  const movementKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
  const spearSounds = {
    swing: { volume: .46, voices: [] },
    hit: { volume: .68, voices: [] },
    block: { volume: .58, voices: [] },
  };
  const lungeSounds = {
    ready: { volume: .25, voices: [] },
    swing: { volume: .46, voices: [] },
    hit: { volume: .52, voices: [] },
    block: { volume: .47, voices: [] },
  };
  const swordSounds = {
    swing: { volume: .43, voices: [] },
    hit: { volume: .59, voices: [] },
    block: { volume: .51, voices: [] },
  };
  const shieldSounds = {
    ready: { volume: .34, voices: [] },
    swing: { volume: .47, voices: [] },
    hit: { volume: .65, voices: [] },
    block: { volume: .54, voices: [] },
  };
  const arrowSounds = {
    hit: { volume: .68, voices: [] },
    steady: { volume: .58, voices: [] },
    triple: { volume: .68, voices: [] },
    quick: { volume: .55, voices: [] },
    heavy: { volume: .73, voices: [] },
    volley: { volume: .63, voices: [] },
    pierce: { volume: .78, voices: [] },
  };
  const fistSounds = {
    light: { volume: .62, voices: [] },
    'light-alt': { volume: .62, voices: [] },
    heavy: { volume: .80, voices: [] },
    swing: { volume: .66, voices: [] },
    'swing-heavy': { volume: .66, voices: [] },
  };
  const fistRates = [1.06, .99, .98, 1.07, .91, .94];
  const fistSwingRates = [1.06, .99, 1.02, 1.07, .94, 1];
  const bowAttackSounds = [arrowSounds.steady, arrowSounds.triple, arrowSounds.quick, arrowSounds.heavy];
  const bowVolleyRates = [1.04, 1, .96];
  const dashSounds = { slide: { volume: .40, voices: [] } };
  const flourishSounds = {
    shoulder: { volume: .39, voices: [] },
    waist: { volume: .47, voices: [] },
  };
  const captureSounds = { cheer: { volume: .62, voices: [] } };
  const openingSounds = { drums: { volume: 1, voices: [] } };
  const soundSets = { spear: spearSounds, lunge: lungeSounds, sword: swordSounds, shield: shieldSounds, arrow: arrowSounds,
    fist: fistSounds, dash: dashSounds, flourish: flourishSounds,
    ...(frontierMode ? { capture: captureSounds, opening: openingSounds } : {}) };
  // Start each recording just before the blade accelerates through the shoulder and waist turns.
  const flourishSwings = [[.28, flourishSounds.shoulder], [1.34, flourishSounds.waist]];
  const launchedSpears = new Set();
  const cavalrySprites = globalThis.SkirmishCavalry;
  if (drillMode || frontierMode || trainingMode === 'duel') cavalrySprites.load();
  if (trainingMode === 'dummy' || trainingMode === 'duel') {
    for (const choice of trainingMode === 'duel' ? [playerChoice, opponentChoice] : [playerChoice]) {
      choice.add(new Option('白袍小将', 'commander'));
      choice.add(new Option('青衫剑帅', 'tactician'));
      choice.add(new Option(rules.commanders.bowmaster.name, 'bowmaster'));
      choice.add(new Option('铁山', 'iron'));
      choice.add(new Option('弓兵', 'bow'));
      if (trainingMode === 'duel') choice.add(new Option('骑兵', 'cavalry'));
    }
  }
  if (!drillMode) archer.load();
  let commanderRig;
  let ironRig; // load his painted atlas only once the general appears
  const tacticianRig = globalThis.SkirmishTactician?.create({ lockStepFeet: !frontierMode });
  if (frontierMode) tacticianRig?.load();
  let battle = createBattle();
  const cameraHeight = frontierMode ? 810 : battle.arena.height ?? HEIGHT;
  const fordArt = new Image();
  fordArt.addEventListener('load', () => {
    if (!frontierMode && battle.arena.id !== 'plain') drawLand();
  }, { once: true });
  if (!frontierMode) fordArt.src = './art/reed-ford.webp';
  const frontierSprites = {};
  const frontierGroundArt = frontierMode ? new Image() : null;
  const frontierRoadArt = frontierMode ? new Image() : null;
  const frontierVergeArt = frontierMode ? new Image() : null;
  const frontierLowlandArt = frontierMode ? new Image() : null;
  const frontierBoulderArt = frontierMode ? new Image() : null;
  const frontierLookoutArt = frontierMode ? new Image() : null;
  const frontierWildArt = frontierMode ? Object.fromEntries(['ridge', 'water', 'marsh']
    .map(type => [type, new Image()])) : {};
  const frontierWildFrames = {
    ridge: [0, 91, 1586, 821, 2.70, 1.12, -12],
    water: [7, 140, 1499, 739, 2.70, 1.24, 0],
    marsh: [5, 82, 1581, 838, 2.84, 1.18, -64],
  };
  const frontierVergeFrames = {
    straw: [81, 80, 467, 410],
    sage: [674, 237, 509, 242],
    stones: [128, 832, 395, 218],
    mixed: [648, 749, 534, 336],
  };
  const baiyangVergePatches = [
    [-557, -170, 52, 'straw'], [-487, -190, 35, 'stones'], [-410, -203, 57, 'mixed'],
    [-376, -181, 29, 'sage'], [-278, -163, 48, 'stones'], [-234, -213, 46, 'straw'],
    [-182, -146, 34, 'stones'], [157, -204, 58, 'sage'], [251, -157, 41, 'stones'],
    [299, -183, 54, 'straw'], [352, -233, 68, 'mixed'], [404, -183, 37, 'stones'],
    [474, -207, 45, 'sage'],
    [-563, 204, 61, 'mixed'], [-511, 170, 41, 'stones'], [-464, 214, 51, 'sage'],
    [-405, 184, 69, 'straw'], [-371, 202, 26, 'stones'], [-286, 165, 58, 'mixed'],
    [-216, 218, 68, 'straw'], [-177, 224, 39, 'stones'], [-119, 244, 49, 'sage'],
    [-61, 177, 41, 'stones'], [6, 214, 66, 'mixed'], [72, 181, 55, 'straw'],
    [131, 234, 46, 'stones'], [182, 167, 55, 'mixed'], [250, 248, 58, 'sage'],
    [308, 207, 75, 'straw'], [343, 221, 37, 'stones'], [425, 236, 72, 'mixed'],
    [488, 206, 52, 'sage'], [528, 253, 48, 'stones'],
  ];
  const vergePatches = frontierMode ? makeFrontierVergePatches(battle.arena) : [];
  const campGateArt = frontierMode ? new Image() : null;
  const campGateFrames = {
    wood: { closed: [8, 8, 310, 360], open: [8, 424, 310, 360], height: 385, foot: 88 },
    red: { closed: [419, 8, 320, 360], open: [419, 424, 320, 360], height: 397, foot: 89 },
    iron: { closed: [830, 8, 314, 360], open: [830, 424, 314, 360], height: 386, foot: 84 },
    vertical: { closed: [8, 840, 228, 192], breached: [256, 840, 732, 125] },
    horizontal: { closed: [496, 976, 180, 240], breached: [1024, 840, 211, 361] },
  };
  const campWallArt = frontierMode ? new Image() : null;
  // The horizontal cels use the straight central bays so the tapered end caps do not repeat at joins.
  const campWallFrames = {
    wood: { horizontal: [31, 8, 491, 271], vertical: [576, 8, 169, 413], bastion: [784, 8, 301, 367] },
    red: { horizontal: [52, 448, 456, 278], vertical: [576, 448, 182, 417], bastion: [784, 448, 298, 383] },
    iron: { horizontal: [39, 888, 482, 274], vertical: [576, 888, 185, 371], bastion: [784, 888, 310, 350] },
  };
  if (frontierMode) {
    const keepArt = new Image();
    const depotArt = new Image();
    const poplarArt = new Image();
    const pineArt = new Image();
    const willowArt = new Image();
    const grainCartArt = new Image();
    const easternCampArt = new Image();
    Object.assign(frontierSprites, {
      keep: [keepArt, 21, 88, 637, 548, .8],
      'baiyang-depot': [depotArt, 34, 61, 1621, 823, 1.4],
      poplar: [poplarArt, 83, 33, 579, 1978, .8, .49],
      pine: [pineArt, 23, 80, 982, 1395, 1.08, .46],
      willow: [willowArt, 40, 71, 1117, 1160, 1.14, .41],
      'baiyang-grain-cart': [grainCartArt, 80, 161, 1381, 752, 1.1, .44],
      'red-pavilion': [easternCampArt, 22, 44, 623, 507, 1.13],
      'iron-pavilion': [easternCampArt, 667, 148, 624, 363, 1.48],
      'red-store': [easternCampArt, 37, 723, 603, 416, 1.38],
      'iron-store': [easternCampArt, 679, 619, 576, 520, 1.12],
      'stone-wall': [keepArt, 733, 311, 464, 219],
    });
    keepArt.src = './art/frontier-keep-atlas.png';
    depotArt.src = './art/frontier-baiyang-depot.png';
    poplarArt.src = './art/frontier-baiyang-poplar.png';
    pineArt.src = './art/frontier-pine.png';
    willowArt.src = './art/frontier-willow.png';
    grainCartArt.src = './art/frontier-baiyang-grain-cart.png';
    easternCampArt.src = './art/frontier-eastern-camp-atlas.png';
    campWallArt.src = './frontier-strategy/art/frontier-camp-walls-atlas.png';
    campGateArt.src = './frontier-strategy/art/frontier-camp-gates-atlas.png';
    for (const [kind, file, ...frame] of [
      ['tent', 'command-tent', 69, 122, 1471, 732, 1.92],
      ['camp-banner', 'standard', 67, 12, 930, 1513, 1, .11],
      ['camp-granary', 'granary', 62, 12, 1388, 984, 1.35],
      ['camp-supplies', 'supplies', 185, 76, 1416, 778],
    ]) {
      const art = new Image();
      art.src = `./art/frontier-camp-${file}.png`;
      frontierSprites[kind] = [art, ...frame];
    }
    frontierSprites['checkpoint-shelter'] = frontierSprites.tent;
  }
  let viewWidth = 1;
  let viewHeight = 1;
  let cameraX = 0;
  let cameraY = 0;
  let cameraWidth = WIDTH;
  let cameraDrag = null;
  let selectionDrag = null;
  const selectedSquad = new Set();
  let cavalryFollow = null;
  let playbackRate = 1;
  let showOverview = false;
  let paintedArena;
  let sx = 1;
  let sy = 1;
  let spriteScale = 1;
  let pixelRatio = 1;
  let previousTime = performance.now();
  let nextCavalryMapDraw = 0;
  let lastHUD = '';
  let lastCue = 0;
  let lastImpact = 0;
  let nextHoofbeat = 0;
  let hitPause = 0;
  let shake = 0;
  let shakeTime = 0;
  let shakeX = 1;
  let shakeY = 0;
  let finishTime = 0;
  let grainArrival;
  let soundEnabled = true;
  let audio;
  let audioBus;
  let noise;

  function random(seed) {
    const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return value - Math.floor(value);
  }

  function ellipse(context, x, y, rx, ry, color) {
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }

  function path(context, fill, ...points) {
    context.beginPath();
    context.moveTo(points[0][0], points[0][1]);
    for (const [x, y] of points.slice(1)) context.lineTo(x, y);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  }

  function createBattle() {
    const mode = frontierMode ? 'frontier' : trainingMode;
    const usesCommanderChoice = frontierMode || !trainingMode || trainingMode === 'commander';
    return rules.create({ arena: arenaChoice.value, mode, spectator: spectatorMode, cavalryTest,
      player: usesCommanderChoice ? commanderChoice.value : playerChoice.value,
      opponent: !mode ? enemyCommanderChoice.value : opponentChoice.value,
      lineup: lineupChoice.value, formation: formationChoice.value });
  }

  function vanguardRig() {
    return commanderRig ??= globalThis.SkirmishCommander.create();
  }

  function drawLand() {
    const { id, field, width = WIDTH, height = HEIGHT, groundStart } = battle.arena;
    const landWidth = width * landScale;
    if (landscape.width !== landWidth) landscape.width = landWidth;
    if (frontierMode) {
      if (paintedArena === battle.arena) return;
      landscape.height = battle.arena.height * landScale;
      sky.setTransform(landScale, 0, 0, landScale, 0, 0);
      drawFrontierLand(battle.arena);
      paintedArena = battle.arena;
      return;
    }
    if (landscape.height !== height) landscape.height = height;
    if (id === 'ford') {
      if (fordArt.naturalWidth && groundStart) {
        sky.drawImage(fordArt, 0, 0, WIDTH, groundStart, 0, 0, width, groundStart);
        sky.drawImage(fordArt, 0, groundStart, WIDTH, HEIGHT - groundStart,
          0, groundStart, width, height - groundStart);
      } else if (fordArt.naturalWidth) {
        sky.drawImage(fordArt, 0, 0, width, height);
      } else {
        sky.fillStyle = '#395b59';
        sky.fillRect(0, 0, width, height);
        path(sky, '#bf965e', ...field.outline);
      }
      return;
    }
    const practice = trainingMode === 'dummy' || commanderMode;
    const evening = sky.createLinearGradient(0, 0, 0, 350);
    evening.addColorStop(0, practice ? '#253740' : '#373039');
    evening.addColorStop(.55, practice ? '#587773' : '#a76550');
    evening.addColorStop(1, practice ? '#a4ad85' : '#d59359');
    sky.fillStyle = evening;
    sky.fillRect(0, 0, width, height);
    const sunX = 1064 * width / WIDTH;
    const sun = sky.createRadialGradient(sunX, 157, 20, sunX, 157, 215);
    sun.addColorStop(0, '#ffe7ad9e');
    sun.addColorStop(1, '#ffb97500');
    sky.fillStyle = sun;
    sky.fillRect(sunX - 264, 0, 520, 400);
    ellipse(sky, sunX, 157, 47, 47, '#f4c888');

    for (let layer = 0; layer < 4; layer++) {
      const line = 252 + layer * 19;
      const points = [[0, height], [0, line]];
      for (let x = 0; x <= width; x += 37) {
        points.push([x, line - random(x + layer * 111) * (layer < 2 ? 74 : 42)]);
      }
      points.push([width, line], [width, height]);
      const hills = practice ? ['#58695d99', '#485f55bd', '#3f554b', '#33463b'] : ['#68505a99', '#604645bd', '#56403d', '#493630'];
      path(sky, hills[layer], ...points);
    }

    const earth = sky.createLinearGradient(0, 284, 0, height);
    earth.addColorStop(0, practice ? '#666748' : '#75513a');
    earth.addColorStop(.44, practice ? '#535741' : '#68513a');
    earth.addColorStop(1, practice ? '#353a31' : '#372a24');
    sky.beginPath();
    sky.moveTo(0, 314);
    sky.bezierCurveTo(385 * width / WIDTH, 287, 910 * width / WIDTH, 340, width, 300);
    sky.lineTo(width, height);
    sky.lineTo(0, height);
    sky.closePath();
    sky.fillStyle = earth;
    sky.fill();

    sky.fillStyle = '#d1a46814';
    sky.fillRect(field.left - 35, field.top, field.right - field.left + 70, field.bottom - field.top + 14);
    sky.lineWidth = 1.5;
    sky.strokeStyle = '#c9a36a58';
    sky.strokeRect(field.left - 35, field.top, field.right - field.left + 70, field.bottom - field.top + 14);
    const groundDepth = height - 350;
    for (let i = 0; i < 260 * width / WIDTH * groundDepth / 270; i++) {
      const x = random(i + 18) * width;
      const y = 323 + random(i * 3 + 5) * groundDepth;
      sky.fillStyle = i % 2 ? '#dab97c2b' : '#28221c33';
      sky.fillRect(x, y, 3 + random(i + 8) * 23, 1 + random(i + 12) * 2);
    }
    for (const [x, facing, color] of [[field.left + 20, 1, '#65a78b'], [field.right - 20, -1, '#b65e4a']]) {
      sky.fillStyle = '#3b251e';
      sky.fillRect(x - 2, 209, 4, 110);
      path(sky, color, [x, 211], [x + facing * 50, 217], [x + facing * 38, 237], [x, 232]);
      path(sky, '#f0cf9458', [x + facing * 6, 215], [x + facing * 12, 216], [x + facing * 12, 232], [x + facing * 6, 231]);
    }
  }

  function drawFrontierRoads(roads, packedSoil) {
    const lanes = roads.map(({ a, b, width }, index) => {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const count = Math.ceil(length / 26);
      const phase = (index + 1) * 2.17;
      const samples = Array.from({ length: count + 1 }, (_, i) => {
        const x = length * i / count;
        const taper = Math.min(1, x / 120, (length - x) / 120);
        const drift = Math.sin(x / 91 + phase) * 7 + Math.sin(x / 37 + phase) * 4;
        const spread = Math.sin(x / 104 - phase) * 11 + Math.sin(x / 29 + phase) * 5;
        return { x, y: drift * taper, half: width / 2 + spread * taper };
      });
      return { a, angle, length, width, phase, samples };
    });

    // Fill each layer as a single shape so both forks share the same dirt surface.
    const roadLayers = packedSoil
      ? [[1.13, '#aa946833'], [1.04, '#aa94684f'], [.97, '#bda57469'], [.91, packedSoil]]
      : [[1.13, '#aa946829'], [1.04, '#aa94684f'], [.97, '#a48e64'], [.90, '#ac9569'], [.79, '#b29a6f'], [.63, '#b69e7377']];
    for (const [size, fill] of roadLayers) {
      sky.beginPath();
      for (const { a, angle, samples, length, width } of lanes) {
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const cap = width / 2 * size;
        sky.moveTo(a.x + cap * dy, a.y - cap * dx);
        for (const { x, y, half } of samples) {
          const edge = y - half * size;
          sky.lineTo(a.x + x * dx - edge * dy, a.y + x * dy + edge * dx);
        }
        sky.ellipse(a.x + length * dx, a.y + length * dy, cap * .86, cap, angle, -Math.PI / 2, Math.PI / 2);
        for (let i = samples.length - 1; i >= 0; i--) {
          const { x, y, half } = samples[i];
          const edge = y + half * size;
          sky.lineTo(a.x + x * dx - edge * dy, a.y + x * dy + edge * dx);
        }
        sky.ellipse(a.x, a.y, cap * .86, cap, angle, Math.PI / 2, Math.PI * 1.5);
        sky.closePath();
      }
      sky.fillStyle = fill;
      sky.fill();
    }

    if (packedSoil) drawFrontierRoadStrips(lanes);
    else for (const lane of lanes) drawFrontierRoadWear(lane);
  }

  function drawFrontierRoadWear({ a, angle, length, width, phase }) {
    sky.save();
    sky.translate(a.x, a.y);
    sky.rotate(angle);
    sky.lineCap = 'round';

    const trackY = (x, side) => side * width * .168 + Math.sin(x / 77 + phase) * 4 + Math.sin(x / 26) * 2;
    for (const side of [-1, 1]) {
      for (let x = 78; x < length - 78;) {
        const seed = x + phase + side * 80;
        const end = Math.min(length - 76, x + 45 + random(seed) * 143);
        const middle = (x + end) / 2;
        const fade = Math.min(1, x / 205, (length - end) / 205);
        sky.globalAlpha = fade;
        sky.beginPath();
        sky.moveTo(x, trackY(x, side));
        sky.quadraticCurveTo(middle, trackY(middle, side), end, trackY(end, side));
        sky.strokeStyle = '#755b4229';
        sky.lineWidth = 11 + random(seed + 19) * 15;
        sky.stroke();
        sky.strokeStyle = '#6e563322';
        sky.lineWidth = 3 + random(seed + 23) * 4;
        sky.stroke();
        x = end + 8 + random(seed + 50) * 30;
      }
    }
    sky.globalAlpha = 1;

    const textureCount = Math.ceil(length * width / 860);
    for (let i = 0; i < textureCount; i++) {
      const seed = i * 13.17 + phase;
      const x = random(seed) * length;
      const y = (random(seed + 47) - .5) * width * .95;
      const radius = 1 + random(seed + 60) * 3.4;
      ellipse(sky, x, y, radius * (1.6 + random(seed + 67)), radius,
        i % 3 ? '#d9bc8635' : '#5c493324');
      sky.fillStyle = i % 2 ? '#e5c99355' : '#7d65433c';
      sky.fillRect(x + random(seed + 3) * 27, y + (random(seed + 31) - .5) * 13, 2.6, 1.8);
    }

    for (let i = 0; i < length / 7; i++) {
      const seed = i * 23.17 - phase;
      const x = 28 + random(seed) * (length - 56);
      const shoulder = .72 + random(seed + 2) * .40;
      const y = (i % 2 ? 1 : -1) * width / 2 * shoulder;
      const radius = 1.8 + random(seed + 5) * 4.8;
      ellipse(sky, x + 1, y + 1.5, radius * 1.25, radius * .56, '#4e44324e');
      path(sky, i % 3 ? '#b5a17b73' : '#d0b58b88', [x - radius, y + radius * .12],
        [x - radius * .35, y - radius * .62], [x + radius * .63, y - radius * .47],
        [x + radius, y + radius * .11], [x + radius * .23, y + radius * .49], [x - radius * .58, y + radius * .41]);
      if (shoulder > .94 && i % 4 === 0) {
        path(sky, '#5c644154', [x - 4, y + 2], [x - 7, y - 7], [x, y - 2],
          [x + 2, y - 11], [x + 4, y - 2], [x + 9, y - 6], [x + 5, y + 3]);
      }
    }
    sky.restore();
  }

  function mirroredTerrainTile(art, width, height) {
    const tile = document.createElement('canvas');
    tile.width = width * 2;
    tile.height = height * 2;
    const brush = tile.getContext('2d');
    // Reflect the tile at its edges for continuous texture between neighboring cells.
    for (const x of [0, 1]) {
      for (const y of [0, 1]) {
        brush.save();
        brush.translate(x * 2 * width, y * 2 * height);
        brush.scale(x ? -1 : 1, y ? -1 : 1);
        brush.drawImage(art, 0, 0, width, height);
        brush.restore();
      }
    }
    return tile;
  }

  function frontierSoilPatterns() {
    if (!frontierGroundArt.naturalWidth || !frontierRoadArt.naturalWidth) return null;
    const tile = mirroredTerrainTile(frontierGroundArt, 740, 590);
    const packedTile = document.createElement('canvas');
    packedTile.width = tile.width;
    packedTile.height = tile.height;
    const packedBrush = packedTile.getContext('2d');
    packedBrush.drawImage(tile, 0, 0);
    packedBrush.fillStyle = '#ddc08b85';
    packedBrush.fillRect(0, 0, packedTile.width, packedTile.height);
    return { ground: sky.createPattern(tile, 'repeat'), packed: sky.createPattern(packedTile, 'repeat') };
  }

  function drawFrontierRoadStrips(lanes) {
    const strip = document.createElement('canvas');
    const sourceWidth = frontierRoadArt.naturalWidth;
    const sourceHeight = frontierRoadArt.naturalHeight;
    for (const { a, angle, length, width, phase } of lanes) {
      strip.width = Math.ceil(length);
      strip.height = Math.ceil(width / .36);
      const brush = strip.getContext('2d');
      brush.globalCompositeOperation = 'source-over';

      // Vary the patch along each route. The broad avenue uses the full strip.
      const crop = length > 2200 ? 1 : .69 + random(phase) * .26;
      const left = random(phase + 16) * sourceWidth * (1 - crop);
      brush.drawImage(frontierRoadArt, left, 0, sourceWidth * crop, sourceHeight, 0, 0, strip.width, strip.height);

      brush.globalCompositeOperation = 'destination-in';
      const shoulders = brush.createLinearGradient(0, 0, 0, strip.height);
      shoulders.addColorStop(0, '#0000');
      shoulders.addColorStop(.25, '#000');
      shoulders.addColorStop(.75, '#000');
      shoulders.addColorStop(1, '#0000');
      brush.fillStyle = shoulders;
      brush.fillRect(0, 0, strip.width, strip.height);

      // Let the common bed show through at junctions so one branch's verge
      // never runs across another branch as if it were the outside shoulder.
      const fade = Math.min(.24, 255 / length);
      const ends = brush.createLinearGradient(0, 0, strip.width, 0);
      ends.addColorStop(0, '#0000');
      ends.addColorStop(fade, '#000');
      ends.addColorStop(1 - fade, '#000');
      ends.addColorStop(1, '#0000');
      brush.fillStyle = ends;
      brush.fillRect(0, 0, strip.width, strip.height);

      sky.save();
      sky.translate(a.x, a.y);
      sky.rotate(angle);
      sky.drawImage(strip, 0, -strip.height / 2, length, strip.height);
      sky.restore();
    }
  }

  function drawBaiyangRoadside(post, depot, paintedSurface) {
    const porch = depot.y + depot.depth / 2;
    sky.save();
    sky.translate(post.x, post.y);
    const apronTop = porch - post.y;
    path(sky, '#ae956e6b', [-119, apronTop - 30], [-101, apronTop + 10], [-76, -135],
      [22, -118], [96, -129], [138, -151], [121, apronTop - 30]);
    ellipse(sky, 11, apronTop + 9, 144, 43, '#b19a724a');
    ellipse(sky, 3, apronTop + 13, 105, 35, '#bfaa805b');
    for (let i = 0; i < 95; i++) {
      const seed = i * 12.67;
      const x = (random(seed) - .5) * 220;
      const y = apronTop + (random(seed + 29) - .38) * 65;
      ellipse(sky, x, y, 1.5 + random(seed + 3) * 4, 1.2,
        i % 3 ? '#e4c79738' : '#806a4b42');
    }
    if (paintedSurface) {
      sky.restore();
      return;
    }

    for (const [start, end, offset] of [[-472, -325, 170], [-257, -64, 186], [24, 209, 177], [293, 493, 195]]) {
      const points = Array.from({ length: 17 }, (_, i) => {
        const progress = i / 16;
        const x = start + (end - start) * progress;
        return { x, y: offset + Math.sin(x / 28) * 6, bank: Math.sin(progress * Math.PI) * (8 + 5 * random(x)) };
      });
      for (const [size, shift, color] of [[1.9, 1, '#ad96664a'], [1, 0, '#64553d78'], [.40, 2, '#907a546c']]) {
        const north = points.map(({ x, y, bank }) => [x, y + shift - bank * size]);
        const south = points.map(({ x, y, bank }) => [x, y + shift + bank * size]).reverse();
        path(sky, color, ...north, ...south);
      }
    }

    for (let i = 0; i < 110; i++) {
      const seed = i * 28.17 + 58;
      const x = (random(seed) - .5) * 1080;
      const y = i % 5 ? 156 + random(seed + 18) ** 1.55 * 122 : -151 - random(seed + 18) * 94;
      const width = 1.6 + random(seed + 32) * 4.8;
      ellipse(sky, x + 1, y + 2, width * 1.25, width * .52, '#5047325f');
      path(sky, i % 3 ? '#ab977267' : '#d5ba9098', [x - width, y + 1], [x - width * .31, y - width * .60],
        [x + width * .58, y - width * .42], [x + width, y + .3], [x + width * .16, y + width * .48]);
    }
    sky.restore();
  }

  function makeFrontierVergePatches({ roads, camps, posts }) {
    const baiyangtun = posts[camps[0].supplyPost];
    const kinds = Object.keys(frontierVergeFrames);
    const patches = baiyangVergePatches.map(([x, y, width, kind]) =>
      ({ x: baiyangtun.x + x, y: baiyangtun.y + y, width, kind }));
    for (const [index, { a, b, width }] of roads.entries()) {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const dx = (b.x - a.x) / length;
      const dy = (b.y - a.y) / length;
      for (const side of [-1, 1]) {
        for (let along = 205; along < length - 215; along += 145) {
          const seed = index * 1025.21 + along * 2.65 + side * 86;
          const distance = along + random(seed) * 90 - 45;
          const verge = side * width * (.64 + random(seed + 11) * .24);
          const x = a.x + dx * distance - dy * verge;
          const y = a.y + dy * distance + dx * verge;
          if (Math.abs(x - baiyangtun.x) < 600 && Math.abs(y - baiyangtun.y) < 285) continue;
          const bounds = frontier.boundaryPoint(x, y);
          if (bounds.x !== x || bounds.y !== y) continue;
          patches.push({ x, y, width: 28 + random(seed + 27) * 34,
            kind: kinds[Math.floor(random(seed + 43) * kinds.length)] });
        }
      }
    }
    return patches;
  }

  function drawFrontierVerge(scaleX, scaleY, offsetX = 0, offsetY = 0, full = false) {
    if (!frontierVergeArt.naturalWidth) return;
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scaleX, scaleY);
    for (const patch of vergePatches) {
      if (!full && !onCamera(patch, 68)) continue;
      const { x, y, width, kind } = patch;
      const [left, top, sourceWidth, sourceHeight] = frontierVergeFrames[kind];
      const height = width * sourceHeight / sourceWidth;
      ellipse(ctx, x + width * .08, y - 2, width * .52, width * .12, '#6a583a38');
      ctx.drawImage(frontierVergeArt, left, top, sourceWidth, sourceHeight,
        x - width / 2, y - height, width, height);
    }
    ctx.restore();
  }

  function drawFrontierBankDebris(outline) {
    if (!frontierVergeArt.naturalWidth) return;
    for (const [index, [ax, ay]] of outline.entries()) {
      const [bx, by] = outline[(index + 1) % outline.length];
      const length = Math.hypot(bx - ax, by - ay);
      const dx = (bx - ax) / length;
      const dy = (by - ay) / length;
      for (let step = 26; step < length; step += 58) {
        const seed = index * 317 + step * 3.71;
        if (random(seed + 81) < .25) continue;
        const along = step + (random(seed) - .5) * 45;
        const outward = 15 + random(seed + 7) * 133;
        const x = ax + along * dx + outward * dy;
        const y = ay + along * dy - outward * dx;
        const kind = ['stones', 'sage', 'mixed'][Math.floor(random(seed + 22) * 3)];
        const width = 36 + random(seed + 16) ** 2 * 116;
        drawFrontierBankPatch(x, y, width, kind);
      }
    }
  }

  function drawFrontierBankPatch(x, y, width, kind) {
    if (!frontierVergeArt.naturalWidth) return;
    const [left, top, sw, sh] = frontierVergeFrames[kind];
    const height = width * sh / sw;
    ellipse(sky, x + width * .12, y - 2, width * .55, width * .14, '#322e233c');
    sky.drawImage(frontierVergeArt, left, top, sw, sh, x - width / 2, y - height, width, height);
  }

  function drawFrontierLand({ width, height, field, roads, camps, buildings, obstacles, posts, campWalls, campYards, wildZones }) {
    const { outline } = field;
    const lowlands = sky.createLinearGradient(0, 0, 0, height);
    lowlands.addColorStop(0, '#25382f');
    lowlands.addColorStop(.47, '#304943');
    lowlands.addColorStop(1, '#222f2c');
    sky.fillStyle = lowlands;
    sky.fillRect(0, 0, width, height);

    const moss = frontierLowlandArt.naturalWidth
      ? sky.createPattern(mirroredTerrainTile(frontierLowlandArt, 1140, 850), 'repeat') : null;
    if (moss) {
      sky.save();
      sky.globalAlpha = .86;
      sky.fillStyle = moss;
      sky.fillRect(0, 0, width, height);
      sky.restore();
    } else {
      for (let i = 0; i < 2500; i++) {
        const px = random(i * 2.91 + 91) * width;
        const py = random(i * 11.34 + 19) * height;
        sky.fillStyle = i % 2 ? '#9cbb9a20' : '#13241d35';
        sky.fillRect(px, py, 7 + random(i + 57) * 34, 1 + random(i + 276) * 3);
      }
    }

    const earth = sky.createLinearGradient(0, field.top, 0, field.bottom);
    earth.addColorStop(0, '#817450');
    earth.addColorStop(.5, '#94805a');
    earth.addColorStop(1, '#746344');
    const soil = frontierSoilPatterns();
    sky.save();
    path(sky, earth, ...outline);
    sky.clip();
    sky.fillStyle = soil?.ground ?? earth;
    sky.fillRect(field.left, field.top, field.right - field.left, field.bottom - field.top);
    for (const yard of campYards) path(sky, '#6f583d24', ...yard.map(point => [point.x, point.y]));
    sky.lineCap = 'round';
    for (const { a, b, main, perimeter } of roads) {
      sky.beginPath();
      sky.moveTo(a.x, a.y);
      sky.lineTo(b.x, b.y);
      sky.lineWidth = main ? 880 : perimeter ? 237 : 465;
      sky.strokeStyle = '#92845a58';
      sky.stroke();
      sky.lineWidth = main ? 710 : perimeter ? 207 : 410;
      sky.strokeStyle = soil?.ground ?? earth;
      sky.stroke();
    }
    drawFrontierRoads(roads, soil?.packed);
    const activeWild = new Set(wildZones.map(zone => zone.id));
    for (const zone of wildZones) drawWildGround(zone, moss, obstacles);
    for (const obstacle of obstacles) {
      if (!frontierRock(obstacle) && !activeWild.has(obstacle.wild)) drawFrontierObstacle(obstacle);
    }
    const baiyangtun = posts[camps[0].supplyPost];
    drawBaiyangRoadside(baiyangtun, buildings.find(({ kind }) => kind === 'baiyang-depot'), Boolean(soil));
    const plazaHalfDepthExtension = 44;
    for (const post of posts) {
      const ground = post.type === 'plaza' ? {
        ...post,
        y: post.y + plazaHalfDepthExtension,
        halfWidth: post.halfWidth + 252,
        halfDepth: post.halfDepth + plazaHalfDepthExtension,
      } : post;
      drawPostGround(ground, soil?.packed);
    }
    for (const { a, b } of campWalls) {
      path(sky, '#2d241942', [a.x, a.y], [b.x, b.y], [b.x + 16, b.y + 8], [a.x + 16, a.y + 8]);
    }
    sky.restore();
    drawFrontierBankDebris(outline);

    for (const { x: cx, y: cy, facing, gate } of camps) {
      const yardX = cx - (gate ? 51 : 94) * facing;
      ellipse(sky, yardX, cy, 328, 302, '#5e50373d');
      ellipse(sky, yardX, cy, 302, 276, '#bba16c38');
    }
  }

  function drawWildGround(zone, moss, obstacles) {
    const { extent, outline, soil } = zone;
    const { left, right, top, bottom } = extent;
    sky.save();
    path(sky, soil, ...outline);
    sky.clip();
    if (moss) {
      sky.globalAlpha = .65;
      sky.fillStyle = moss;
      sky.fillRect(left, top, right - left, bottom - top);
      sky.globalAlpha = 1;
    }
    path(sky, soil + '80', ...outline);
    sky.strokeStyle = '#98885d70';
    sky.lineWidth = 42;
    sky.stroke();
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ax, ay] = outline[j];
      const [bx, by] = outline[i];
      const length = Math.hypot(bx - ax, by - ay);
      for (let step = 28; step < length; step += 66) {
        const t = step / length;
        const x = ax + (bx - ax) * t - (by - ay) * 28 / length;
        const y = ay + (by - ay) * t + (bx - ax) * 28 / length;
        const seed = x * .37 + y;
        drawFrontierBankPatch(x, y, 26 + random(seed) * 32, random(seed + 19) < .35 ? 'stones' : 'sage');
      }
    }
    for (const obstacle of obstacles) if (obstacle.wild === zone.id) drawFrontierObstacle(obstacle);
    sky.restore();
  }

  function drawPostGround(post, packedSoil) {
    const { x, y, halfWidth: width, halfDepth: depth, type } = post;
    const outline = frontier.postOutline(post);
    const paved = type === 'plaza' || type === 'lookout';
    sky.save();
    path(sky, paved ? '#6c6253' : '#b093647d', ...outline);
    sky.clip();
    if (paved) {
      const tileWidth = type === 'plaza' ? 42 : 36;
      for (let row = 0; row < depth * 2 / 22 + 1; row++) {
        for (let col = -1; col < width * 2 / tileWidth + 1; col++) {
          const seed = x + row * 19 + col * 7.3;
          const px = x - width + col * tileWidth + row % 2 * tileWidth / 2;
          const py = y - depth + row * 22;
          const tone = ['#8b7e68', '#90816d', '#857965', '#958570'][Math.floor(random(seed) * 4)];
          const chip = 1 + random(seed + 5) * 3;
          path(sky, tone, [px + chip, py], [px + tileWidth - 3, py + chip * .3],
            [px + tileWidth - 2, py + 19 - chip], [px + tileWidth - 5, py + 20],
            [px + 2, py + 19], [px, py + chip]);
        }
      }
      if (packedSoil) {
        sky.globalAlpha = .18;
        path(sky, packedSoil, ...outline);
        sky.globalAlpha = 1;
      }
    } else if (packedSoil) {
      sky.globalAlpha = type === 'supply' ? .61 : .38;
      path(sky, packedSoil, ...outline);
      sky.globalAlpha = 1;
    }
    for (let i = 0; i < 90; i++) {
      const seed = x + i * 13.7;
      const px = x + (random(seed) * 2 - 1) * width;
      const py = y + (random(seed + 41) * 2 - 1) * depth;
      ellipse(sky, px, py, 1 + random(seed + 7) * 3.2, .7, i % 3 ? '#ddc79d38' : '#63503637');
    }
    sky.restore();

    const edges = type === 'checkpoint' ? [0, 4] : [0, 2, 4, 6];
    for (const edge of edges) {
      const [ax, ay] = outline[edge];
      const [bx, by] = outline[edge + 1];
      const count = Math.ceil(Math.hypot(bx - ax, by - ay) / 21);
      for (let i = 0; i < count; i++) {
        const t = (i + .5) / count;
        if ((edge === 0 || edge === 4) && t > .26 && t < .74) continue;
        const seed = x * .13 + edge * 41 + i * 13;
        const px = ax + (bx - ax) * t + (random(seed) - .5) * 5;
        const py = ay + (by - ay) * t + (random(seed + 9) - .5) * 7;
        const size = 8 + random(seed + 16) * 6;
        ellipse(sky, px + 1, py + 2, size, 4.4, '#5143336b');
        path(sky, i % 3 ? '#a69a81' : '#887a63', [px - size, py], [px - size * .52, py - 6],
          [px + size * .49, py - 7], [px + size, py - 1], [px + size * .43, py + 4], [px - size * .47, py + 3]);
        path(sky, '#796c5792', [px + size * .49, py - 7], [px + size, py - 1],
          [px + size * .43, py + 4], [px - size * .47, py + 3]);
      }
    }
  }

  function drawFrontierObstacle({ x, y, radius, type, name }) {
    const art = frontierWildArt[type];
    if (art?.naturalWidth) {
      const [left, top, sw, sh, spread, depth, raise] = frontierWildFrames[type];
      const width = radius * spread;
      const height = width * sh / sw * depth;
      sky.drawImage(art, left, top, sw, sh, x - width / 2, y + raise - height / 2, width, height);
      return;
    }
    if (name) {
      sky.font = '600 32px "Microsoft YaHei", sans-serif';
      sky.textAlign = 'center';
      sky.fillStyle = '#ddc8a2';
      sky.fillText(name, x, y - radius - 22);
    }
    if (type === 'water' || type === 'marsh') {
      ellipse(sky, x, y, radius + 9, radius + 9, '#a28c59');
      ellipse(sky, x, y, radius, radius, type === 'water' ? '#304f4a' : '#485d4e');
      ellipse(sky, x + 8, y - 6, radius * .83, radius * .81, type === 'water' ? '#3a6060' : '#546b54');
      for (let i = 0; i < 26; i++) {
        const angle = i * 2.4;
        const span = radius * (.15 + random(i + 319) * .71);
        ellipse(sky, x + Math.cos(angle) * span, y + Math.sin(angle) * span,
          5 + random(i + 515) * 15, 1.5, '#a2c6a457');
      }
      return;
    }
    ellipse(sky, x, y, radius + 7, radius + 7, '#4d4940');
    ellipse(sky, x, y, radius - 1, radius - 1, '#696052');
    for (let i = 0; i < 22; i++) {
      const angle = i * 2.4;
      const span = radius * (.12 + random(i + 121) * .73);
      const px = x + Math.cos(angle) * span;
      const py = y + Math.sin(angle) * span;
      const w = radius * (.12 + .13 * random(i + 158));
      path(sky, i % 2 ? '#8b7b67' : '#756653', [px - w, py + w * .40], [px - w * .36, py - w * .60],
        [px + w * .36, py - w], [px + w, py + w * .32]);
      path(sky, '#544a40', [px + w * .36, py - w], [px + w, py + w * .32], [px - w * .16, py + w * .40]);
    }
  }

  function updateProjection() {
    sx = viewWidth / cameraWidth;
    sy = viewHeight / cameraHeight;
    spriteScale = Math.min(1.2, Math.max(frontierMode ? .30 : .48, Math.min(sx, sy) * 1.15));
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    pixelRatio = Math.min(devicePixelRatio || 1, 2);
    viewWidth = width;
    viewHeight = height;
    updateProjection();
    if (frontierMode) tacticianRig?.setDisplayScale(spriteScale * COMMANDER_SCALE * pixelRatio);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
  }

  function strokeSegment(x, y, endX, endY, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
  }

  function drawWarning(unit, shape, progress) {
    const action = unit.action;
    const tint = frontierMode ? sides[unit.side].color : unit.side === 'enemy' ? '#ff9877' : '#ffe49e';
    const spread = shape.spreads?.[action.round];
    const line = shape.type === 'lunge' || shape.type === 'pierce' || shape.type === 'arrow' || shape.type === 'charge';
    ctx.save();
    ctx.scale(sx, sy);
    ctx.translate(unit.x, unit.y);
    ctx.rotate(Math.atan2(action.dy, action.dx));
    ctx.beginPath();
    if (spread) {
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, shape.range, -spread, spread);
      ctx.closePath();
    } else if (line) ctx.rect(0, -shape.width, shape.range, shape.width * 2);
    else {
      const angle = shape.type === 'sector' || shape.width >= shape.range ? shape.angle
        : Math.min(shape.angle, Math.asin(shape.width / shape.range));
      ctx.moveTo(0, 0);
      if (angle < shape.angle) ctx.lineTo(shape.width / Math.tan(shape.angle), -shape.width);
      ctx.arc(0, 0, shape.range, -angle, angle);
      if (angle < shape.angle) ctx.lineTo(shape.width / Math.tan(shape.angle), shape.width);
      ctx.closePath();
    }
    ctx.fillStyle = tint;
    ctx.globalAlpha = .09 + progress * .12;
    ctx.fill();
    ctx.strokeStyle = tint;
    ctx.lineWidth = 2 + progress * 2;
    ctx.globalAlpha = .52 + progress * .44;
    ctx.setLineDash(progress < .68 ? [8, 6] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    if (spread) {
      const front = shape.range * (.45 + progress * .55);
      for (const angle of [-spread, -spread / 2, 0, spread / 2, spread]) {
        strokeSegment(0, 0, Math.cos(angle) * front, Math.sin(angle) * front, tint, 1.7);
      }
    } else if (line) {
      const front = shape.range * Math.max(.08, progress);
      strokeSegment(0, 0, front, 0, tint, 3);
      for (let i = 1; i < 4; i++) {
        const lead = front * i / 3;
        strokeSegment(lead - 12, -10, lead, 0, tint, 2);
        strokeSegment(lead - 12, 10, lead, 0, tint, 2);
      }
    } else if (shape.type === 'shield_bash') {
      const front = shape.range * (.46 + .44 * progress);
      const width = Math.min(front * Math.sin(shape.angle) * .48, 26);
      strokeSegment(front - 16, -width, front, 0, tint, 3);
      strokeSegment(front, 0, front - 16, width, tint, 3);
    } else {
      ctx.beginPath();
      if (shape.wave) {
        const span = .55 + .45 * progress;
        ctx.ellipse(0, 0, shape.range * span, shape.width * span, 0, -1.28, 1.28);
      } else {
        ctx.arc(0, 0, shape.range * (.47 + .53 * progress), -shape.angle, shape.angle);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRush(effect, progress) {
    const { shape } = effect;
    const tint = sides[battle.units[effect.source].side].color;
    const reach = shape.range;
    const traveled = Math.hypot(shape.endX - effect.x, shape.endY - effect.y);
    ctx.globalAlpha = progress * .68;
    for (let echo = 1; echo <= (reducedMotion ? 1 : 3); echo++) {
      const at = traveled * echo / 5;
      ctx.save();
      ctx.translate(at, -22);
      ctx.globalAlpha *= echo / 5;
      path(ctx, tint, [-24, -11], [-3, -33], [14, -24], [22, 0], [2, 16], [-24, 18], [-3, 1]);
      strokeSegment(9, -7, 68, -7, '#ffe1a4', 4);
      ctx.restore();
    }
    const trail = ctx.createLinearGradient(0, 0, reach, 0);
    trail.addColorStop(0, '#c0742f00');
    trail.addColorStop(.48, '#ffbf607f');
    trail.addColorStop(.84, '#ffe6ac');
    trail.addColorStop(1, '#fff9e3');
    const breadth = 8 + progress * 12;
    path(ctx, trail, [0, 0], [reach * .66, -breadth], [reach, 0], [reach * .66, breadth]);
    ctx.globalAlpha = progress * .88;
    path(ctx, '#fff7e0', [reach * .24, 0], [reach * .84, -4], [reach, 0], [reach * .84, 4]);
    for (const offset of [-24, 23]) {
      ctx.globalAlpha = progress * .48;
      strokeSegment(reach * .06, offset, reach * .86, offset * .42, '#ffbc67', 2.6);
    }
  }

  function shieldAttackGradient(x, y, endX, endY) {
    const glow = ctx.createLinearGradient(x, y, endX, endY);
    glow.addColorStop(0, '#e5a65600');
    glow.addColorStop(.40, '#f4b65d80');
    glow.addColorStop(.68, SHIELD_ATTACK_GOLD);
    glow.addColorStop(1, SHIELD_ATTACK_HIGHLIGHT);
    return glow;
  }

  function drawShieldBurst(shape, progress) {
    const age = 1 - progress;
    const front = shape.range * (.83 + age * .17);
    const span = shape.range * (.25 + age * .11);
    const spread = shape.range * Math.sin(shape.angle) * (.41 + age * .16);
    const glow = shieldAttackGradient(front - span, 0, front, 0);
    ctx.globalAlpha = progress ** 1.5 * .8;
    path(ctx, glow, [front - span, -spread * .56], [front - span * .38, -spread * .38],
      [front - span * .14, -spread * .79], [front, -spread * .16], [front - span * .16, spread * .22],
      [front - span * .07, spread * .72], [front - span * .56, spread * .47], [front - span, spread * .86]);
    path(ctx, SHIELD_ATTACK_HIGHLIGHT, [front - span * .38, -spread * .38], [front - span * .14, -spread * .79],
      [front, -spread * .16], [front - span * .18, -spread * .44]);
    path(ctx, glow, [front - span * .81, -spread * .52], [front - span * .28, -spread * 1.03],
      [front - span * .65, -spread], [front - span, -spread * .71]);
    if (reducedMotion) return;
    ctx.globalAlpha = progress ** 2 * .8;
    for (let shard = 0; shard < 6; shard++) {
      const x = front - span * (random(shard + 5) * .87 - .06 * age);
      const y = (shard + .5 - 3) * spread * .43 * (1 + age * .45);
      const size = 2 + random(shard + 19) * 4;
      path(ctx, SHIELD_ATTACK_GOLD, [x - size * 2, y], [x, y - size], [x - size * .45, y + size * .52]);
    }
  }

  function drawContact(contact, color, progress, heavy, height = 34) {
    const x = contact.x * sx;
    const y = contact.y * sy - height * spriteScale;
    const rise = (1 - progress) * (heavy ? 38 : 22) * spriteScale;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = progress * (reducedMotion ? .55 : .92);
    const size = (heavy ? 18 : 12) * spriteScale;
    path(ctx, color, [-size, 0], [-3, -3], [0, -size], [3, -3], [size, 0], [3, 3], [0, size], [-3, 3]);
    const rays = reducedMotion ? 4 : (heavy ? 9 : 5);
    for (let i = 0; i < rays; i++) {
      ctx.rotate(Math.PI * 2 / rays);
      const length = size + rise * (.4 + random(i + 55) * .65);
      strokeSegment(length * .67, 0, length, 0, color, heavy ? 2.4 : 1.5);
    }
    ctx.restore();
  }

  function drawSpearTrail(effect, progress) {
    const { shape } = effect;
    const range = shape.range;
    ctx.globalAlpha = progress * .85;
    const trail = ctx.createLinearGradient(20, 0, range, 0);
    trail.addColorStop(0, '#d68b4900');
    trail.addColorStop(.7, shape.color);
    trail.addColorStop(1, '#fff7d8');
    path(ctx, trail, [20, 0], [range * .77, -4], [range, 0], [range * .77, 4]);
  }

  function drawSpearSweep(effect, progress) {
    const { shape, dx, dy } = effect;
    const facing = Math.abs(dx) > .1 ? Math.sign(dx) : battle.units[effect.source].facing;
    ctx.translate(0, -45 * spriteScale / sy);
    ctx.scale(facing, SWEEP_DEPTH);
    ctx.rotate(Math.atan2(dy, Math.abs(dx)));

    const end = shape.angle * Math.min(1, (1 - progress) * 4);
    const glow = ctx.createLinearGradient(0, -shape.range, 0, shape.range);
    glow.addColorStop(0, '#f0bb6800');
    glow.addColorStop(.49, shape.color);
    glow.addColorStop(1, '#fff4ce');
    ctx.globalAlpha = progress * .92;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, shape.range, -shape.angle, end);
    ctx.arc(0, 0, shape.range * .79, end, -shape.angle, true);
    ctx.closePath();
    ctx.fill();
  }

  function drawSpearChop(effect, progress) {
    const { shape, dx, dy } = effect;
    const facing = Math.abs(dx) > .1 ? Math.sign(dx) : battle.units[effect.source].facing;
    const unitX = facing * spriteScale / sx;
    const unitY = spriteScale / sy;
    const tipX = dx * shape.range;
    const tipY = dy * shape.range - 23 * unitY;
    const startX = -22 * unitX;
    const startY = -131 * unitY;
    const glow = ctx.createLinearGradient(startX, startY, tipX, tipY);
    glow.addColorStop(0, '#f0b45d00');
    glow.addColorStop(.55, shape.color);
    glow.addColorStop(1, '#fff4ce');
    ctx.globalAlpha = progress * .91;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.bezierCurveTo(tipX * .56 + 15 * unitX, startY, tipX + 12 * unitX, tipY - 53 * unitY, tipX, tipY);
    ctx.bezierCurveTo(tipX - 7 * unitX, tipY - 50 * unitY, tipX * .45, startY + 15 * unitY, startX, startY);
    ctx.closePath();
    ctx.fill();
  }

  function drawSwordCut(effect, progress) {
    const { shape, dx, dy } = effect;
    const facing = Math.abs(dx) > .1 ? Math.sign(dx) : battle.units[effect.source].facing;
    const age = 1 - progress;
    const reach = shape.range * Math.hypot(dx * sx, dy * sy) / spriteScale;
    ctx.scale(facing * spriteScale / sx, spriteScale / sy);
    ctx.translate(age * 9, dy * 11 + age * 4);
    ctx.scale(Math.max(.68, Math.min(1.18, reach / 102)), 1);

    const trail = shieldAttackGradient(12, -102, 88, -26);
    const fade = progress ** 2;
    ctx.globalAlpha = fade;
    ctx.fillStyle = trail;
    ctx.beginPath();
    ctx.moveTo(9, -106);
    ctx.bezierCurveTo(52, -99, 98, -63, 103, -17);
    ctx.bezierCurveTo(81, -48, 44, -85, 9, -106);
    ctx.fill();

    ctx.globalAlpha = fade * .95;
    ctx.fillStyle = SHIELD_ATTACK_HIGHLIGHT;
    ctx.beginPath();
    ctx.moveTo(35, -95);
    ctx.quadraticCurveTo(94, -69, 103, -17);
    ctx.quadraticCurveTo(86, -64, 35, -95);
    ctx.fill();

    if (!reducedMotion) {
      ctx.globalAlpha = fade * .58;
      path(ctx, trail, [48, -91], [70, -87], [100, -62], [112, -38], [91, -64]);
      path(ctx, trail, [42, -78], [64, -63], [82, -37], [67, -50]);
    }
  }

  function drawSlam(effect, progress, facing) {
    const tipX = vanguardRig().slamPoint(effect.shape.aerial);
    const scale = spriteScale * COMMANDER_SCALE;
    const age = 1 - progress;
    const radius = 16 + 46 * age;
    ctx.save();
    ctx.translate(effect.x * sx + facing * tipX * scale, effect.y * sy);
    ctx.scale(scale, scale);
    ellipse(ctx, 0, 2, radius, radius * .24, `rgba(222, 172, 103, ${.18 * progress})`);
    ctx.globalAlpha *= progress * progress;
    ctx.strokeStyle = effect.shape.color;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 1, radius, radius * .20, 0, 0, 2 * Math.PI);
    ctx.stroke();
    for (const [dx, dy] of [[-1, -.15], [-.72, .25], [-.32, -.31], [.42, .22], [.75, -.2], [1, .06]]) {
      const x = dx * radius;
      const y = dy * radius - Math.sin(age * Math.PI) * 13;
      path(ctx, '#f4cc9a', [x, y], [x - 7 * dx, y + 3], [x - 3 * dx, y + 5]);
    }
    ctx.restore();
  }

  function sweepBand(radius, depth, width, color) {
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, depth, 0, -1.3, 1.3);
    ctx.ellipse(width * .5, 0, radius - width, depth - width * .32, 0, 1.3, -1.3, true);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawCommanderSweep(effect, age) {
    const { shape } = effect;
    ctx.save();
    ctx.translate(effect.x * sx, effect.y * sy);
    ctx.scale(effect.dx * sx, sy);
    if (age < .19) {
      const fade = (1 - age / .19) ** 2;
      ctx.save();
      ctx.translate(0, -60 * spriteScale / sy);
      sweepBand(shape.range, shape.width, 37, `rgba(255, 205, 123, ${fade * .48})`);
      sweepBand(shape.range + 5, shape.width + 4, 10, `rgba(255, 240, 194, ${fade * .91})`);
      ctx.restore();
    }
    const flight = Math.min(1, age / (shape.waveDelay * 1.88));
    const distance = 1 - (1 - flight) ** 2;
    const radius = shape.range * .78 + (shape.wave.range - shape.range * .78) * distance;
    const depth = shape.width * .67 + (shape.wave.width - shape.width * .67) * distance;
    const fade = Math.min(1, age / .067) * (1 - Math.max(0, (age - shape.waveDelay) / (effect.duration - shape.waveDelay))) ** 2;
    if (!reducedMotion) {
      ctx.translate(0, 5);
      sweepBand(radius, depth, 27, `rgba(139, 91, 63, ${fade * .34})`);
      ctx.translate(0, -8);
    }
    sweepBand(radius, depth, 22, `rgba(246, 205, 143, ${fade * .50})`);
    sweepBand(radius + 6, depth + 2, 5.5, `rgba(255, 234, 180, ${fade * .86})`);
    if (!reducedMotion && fade > 0) {
      ctx.globalAlpha *= fade * .64;
      for (let i = 0; i < 23; i++) {
        const angle = -1.25 + 2.5 * random(i + 81);
        const setback = 8 + 34 * random(i + 21);
        const x = Math.cos(angle) * (radius - setback);
        const y = Math.sin(angle) * (depth + 11) - 9 * random(i + 45);
        const size = 1.8 + 4 * random(i + 32);
        ellipse(ctx, x, y, size * 1.9, size * .54, '#e9bb7b');
      }
    }
    ctx.restore();
  }

  const MOUNTED_SPEAR_ARCS = [
    { from: -.73, to: 1, high: 108, low: 51, depth: .88, width: 20, duration: .21, join: .77 },
    { from: -.79, to: 1, high: 78, low: 73, depth: .55, width: 22, duration: .23, join: .48 },
    { from: -.78, to: .92, high: 155, low: 29, depth: .93, width: 31, duration: .29, join: .77 },
  ];
  const GROUND_SPEAR_ARCS = [
    { high: 72, low: 22, depth: .55, width: 8.5, duration: .135, join: .57 },
    { high: 25, low: 14, depth: .48, width: 8, duration: .14, join: .53 },
    { high: 64, low: 56, depth: .53, width: 10, duration: .15, join: .54 },
    { high: 93, low: 5, depth: .35, width: 7.5, duration: .135, join: .66 },
    { high: 74, low: 67, depth: .58, width: 11, duration: .15, join: .52 },
  ];

  function drawVanguardSpearSweep(effect, age) {
    const { shape, attackStage, dx, mounted } = effect;
    const arc = (mounted ? MOUNTED_SPEAR_ARCS : GROUND_SPEAR_ARCS)[attackStage - 1];
    if (!arc || age >= arc.duration) return;
    const life = 1 - age / arc.duration;
    const fade = life ** (mounted ? 1.6 : 1.42) * (reducedMotion ? .60 : 1) * (mounted ? 1 : .83);
    const tail = reducedMotion ? 0 : (1 - life) * .29;
    const count = 24;
    const edge = [];
    const core = [];
    const ribbon = [];
    const facing = Math.sign(dx);
    // Convert the combat angle to the arc's parameter before projecting depth.
    const depthRadius = shape.type === 'sector' ? shape.range : shape.width;
    const angleOnEllipse = angle => Math.atan2(shape.range * Math.sin(angle), depthRadius * Math.cos(angle));
    const start = angleOnEllipse(shape.angle * (arc.from ?? -1));
    const end = angleOnEllipse(shape.angle * (arc.to ?? 1));
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const t = tail + (1 - tail) * u;
      const angle = start + (end - start) * t;
      const x = Math.cos(angle) * facing * sx;
      const y = Math.sin(angle) * sy * arc.depth;
      const height = (arc.high + (arc.low - arc.high) * t ** 1.35) * spriteScale;
      const weight = Math.sin(Math.PI * u) ** 1.18 * arc.width * (.65 + .35 * life);
      edge.push([x * shape.range, y * depthRadius - height]);
      core.push([x * (shape.range - weight * .21), y * (depthRadius - weight * .17) - height + weight * .17 * spriteScale]);
      ribbon.push([x * (shape.range - weight), y * (depthRadius - weight * .58) - height + weight * .66 * spriteScale]);
    }

    function band(inner, paint) {
      ctx.beginPath();
      ctx.moveTo(...edge[0]);
      for (let i = 1; i <= count; i++) ctx.lineTo(...edge[i]);
      for (let i = count; i >= 0; i--) ctx.lineTo(...inner[i]);
      ctx.closePath();
      ctx.fillStyle = paint;
      ctx.fill();
    }

    function strokeArc(points, first, last, paint, weight) {
      ctx.beginPath();
      ctx.moveTo(...points[first]);
      for (let i = first + 1; i <= last; i++) ctx.lineTo(...points[i]);
      ctx.strokeStyle = paint;
      ctx.lineWidth = weight * spriteScale;
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(effect.x * sx, effect.y * sy);
    ctx.globalAlpha *= fade;
    if (!reducedMotion) {
      const scale = spriteScale * COMMANDER_SCALE;
      const rig = vanguardRig();
      const [spearX, spearY] = mounted ? rig.mountedTip(attackStage) : rig.groundTip(attackStage);
      const x = spearX * scale * facing;
      const y = spearY * scale;
      const [toX, toY] = ribbon[Math.round(count * arc.join)];
      const bendX = x + (toX - x) * .60 + 12 * facing * spriteScale;
      const bendY = y + (toY - y) * .15 - (mounted && attackStage === 2 ? 13 : 5) * spriteScale;
      const strand = ctx.createLinearGradient(x, y, toX, toY);
      strand.addColorStop(0, '#ffffffbb');
      strand.addColorStop(.54, '#eaf4ff7f');
      strand.addColorStop(1, '#edf6ff00');
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(bendX, bendY, toX, toY);
      const taper = (mounted ? 1 : .27) * spriteScale;
      ctx.quadraticCurveTo(bendX - 17 * facing * taper, bendY + 21 * taper, x, y);
      ctx.fillStyle = strand;
      ctx.fill();
    }
    const glare = ctx.createLinearGradient(...edge[0], ...edge[count]);
    glare.addColorStop(0, '#f2f8ff00');
    glare.addColorStop(.23, '#eff6ff75');
    glare.addColorStop(.64, '#f8fcffd6');
    glare.addColorStop(1, '#ffffff38');
    const cuttingEdge = ctx.createLinearGradient(...edge[0], ...edge[count]);
    cuttingEdge.addColorStop(0, '#ffffff34');
    cuttingEdge.addColorStop(.43, '#ffffffff');
    cuttingEdge.addColorStop(.84, '#ffffffee');
    cuttingEdge.addColorStop(1, '#ffffff50');
    band(ribbon, glare);
    band(core, cuttingEdge);
    strokeArc(edge, 3, count - 2, cuttingEdge, mounted ? 1.15 : 1.24);
    if (!mounted && !reducedMotion) {
      ctx.lineCap = 'round';
      strokeArc(ribbon, 7, 17, '#d8ecff88', .62);
      const glint = Math.round(count * (.47 + .20 * (1 - life)));
      strokeArc(edge, glint - 1, glint + 1, '#ffffffec', 1.74);
    }
    ctx.restore();
  }

  function isBowSkillArrow(effect) {
    return effect.kind === 'skill' && effect.shape.type === 'arrow' && Boolean(battle.units[effect.source].profile.volley);
  }

  function drawPiercingArrowBurst(point, effect, height, progress) {
    const spread = reducedMotion ? .25 : 1 - progress;
    const rear = effect.rearShot ? COMMANDER_SCALE * spriteScale : 0;
    ctx.save();
    ctx.translate(point.x * sx + Math.sign(effect.dx) * REAR_SHOT_OFFSET.x * rear,
      point.y * sy - height * spriteScale - REAR_SHOT_OFFSET.y * rear);
    ctx.rotate(Math.atan2(effect.dy * sy, effect.dx * sx));
    ctx.scale(spriteScale, spriteScale);
    ctx.globalAlpha *= progress ** 2;
    ctx.strokeStyle = '#ffc268';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8 + spread * 18, 14 + spread * 25, 0, 0, Math.PI * 2);
    ctx.stroke();
    path(ctx, '#fff1bf', [-42, 0], [-8, -5], [0, -13], [8, -5], [50, 0], [8, 5], [0, 13], [-8, 5]);
    if (!reducedMotion) {
      for (const side of [-1, 1]) {
        const reach = 16 + spread * 26;
        strokeSegment(5, side * reach, 33 + spread * 25, side * (reach + 12), '#ffc268', 2);
      }
    }
    ctx.restore();
  }

  function drawImpact(effect) {
    const { shape } = effect;
    if (shape.type === 'siege') {
      ecologyView.blast(ctx, effect, Math.max(0, (effect.life - finishTime) / effect.duration), sx, sy);
      return;
    }
    const source = battle.units[effect.source];
    const vanguard = source.profile.commanderKey === 'vanguard';
    const tactician = source.profile.commanderKey === 'tactician';
    const spearAttack = effect.weapon === 'spear' && effect.kind === 'attack';
    const spearChop = !vanguard && spearAttack && effect.attackStage === 3;
    const progress = Math.max(0, Math.min(1, (effect.life - finishTime) / effect.duration));
    if (progress <= 0) return;
    if (isBowSkillArrow(effect)) {
      for (const contact of effect.contacts) drawPiercingArrowBurst(contact, effect, ARROW_HEIGHT, progress);
      return;
    }
    if (effect.weapon === 'fist') {
      if (shape.type === 'iron_shock') {
        globalThis.SkirmishIron.drawShockGround(ctx, effect, shape.range, effect.duration * (1 - progress),
          { sx, sy, scale: spriteScale * COMMANDER_SCALE, reduced: reducedMotion });
      }
    } else if (vanguard) {
      if (effect.mounted || (spearAttack && effect.attackStage > 0)) {
        drawVanguardSpearSweep(effect, effect.duration * (1 - progress));
      }
      if (shape.wave) drawCommanderSweep(effect, effect.duration * (1 - progress));
      if (shape.slam && !reducedMotion) {
        const facing = Math.abs(effect.dx) > .1 ? Math.sign(effect.dx) : source.facing;
        drawSlam(effect, progress, facing);
      }
    } else if (tactician && shape.type === 'cleave') {
      ctx.save();
      const mounted = effect.kind === 'mounted';
      ctx.translate(effect.x * sx, effect.y * sy - (mounted ? 63 : 44) * spriteScale);
      ctx.scale(Math.sign(effect.dx) * sx, sy);
      const radius = shape.range * (.78 + .22 * (1 - progress));
      const arc = shape.angle * .92;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, shape.width * .67, 0, -arc, arc);
      ctx.lineWidth = 4 * progress + 1;
      ctx.globalAlpha = progress * .78;
      ctx.strokeStyle = shape.color;
      ctx.stroke();
      ctx.restore();
    } else if (shape.type !== 'sword_wave' && shape.type !== 'arrow' && shape.type !== 'charge' && !shape.mountedThrust) {
      ctx.save();
      ctx.scale(sx, sy);
      ctx.translate(effect.x, effect.y);
      ctx.lineCap = 'round';
      if (spearChop) {
        drawSpearChop(effect, progress);
      } else if (spearAttack && effect.attackStage === 2) {
        drawSpearSweep(effect, progress);
      } else if (effect.weapon === 'shield' && effect.kind === 'attack' && effect.attackStage === 2) {
        drawSwordCut(effect, progress);
      } else {
        if (effect.kind === 'attack' || shape.type === 'shield_bash') ctx.translate(0, -38 * spriteScale / sy);
        ctx.rotate(Math.atan2(effect.dy, effect.dx));
        if (shape.type === 'lunge') drawRush(effect, progress);
        else if (shape.type === 'shield_bash') drawShieldBurst(shape, progress);
        else if (spearAttack) drawSpearTrail(effect, progress);
        else {
          ctx.globalAlpha = progress * .64;
          ctx.beginPath();
          ctx.arc(0, 0, shape.range, -shape.angle, shape.angle);
          ctx.strokeStyle = shape.color;
          ctx.lineWidth = 4;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    for (const contact of effect.contacts) {
      const heavy = (effect.kind === 'skill' && shape.type !== 'commander_wave') ||
        spearChop || shape.lift || shape.slam || shape.type === 'shield_bash';
      if (contact.parried) {
        const clash = { x: contact.x - contact.dx * 36, y: contact.y - contact.dy * 18 };
        drawContact(clash, '#fff0b6', progress, true, 58);
      } else if (contact.flourishBlock) {
        const clash = { x: contact.x + (effect.x - contact.x) * .42, y: contact.y + (effect.y - contact.y) * .42 };
        drawContact(clash, '#c9f4ff', progress, false);
      } else {
        const spark = shape.type === 'sword_wave' && contact.guarded ? '#dcfff1' : contact.guarded ? '#a8f0d1' : '#fff0bf';
        drawContact(contact, spark, progress * (contact.guarded ? .73 : 1),
          heavy && !contact.guarded, shape.type === 'arrow' ? ARROW_HEIGHT : 34);
      }
    }
  }

  function drawSword(pose, shift) {
    ctx.save();
    ctx.translate(17 + shift, -48);
    ctx.rotate(pose);
    strokeSegment(-7, 0, 12, 0, '#a97b51', 4);
    strokeSegment(10, -6, 10, 6, '#cbaa73', 3);
    path(ctx, '#e1d5b8', [12, -5], [35, -8], [52, -10], [46, -2], [29, 3], [12, 4]);
    ctx.restore();
  }

  function drawShield(x, y, angle, guarded, flashing) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const rim = flashing ? '#e4fff2' : guarded ? '#f2de9b' : '#c5a870';
    path(ctx, rim, [-14, -19], [2, -24], [18, -19], [17, 10], [2, 24], [-13, 10]);
    path(ctx, '#6b5742', [-11, -16], [2, -20], [14, -16], [13, 9], [2, 20], [-9, 9]);
    path(ctx, '#8c7754', [2, -19], [14, -16], [13, 8], [2, 19]);
    strokeSegment(2, -17, 2, 14, '#d1af7177', 1.4);
    ellipse(ctx, 2, -3, 5, 5, '#f1d29c');
    ellipse(ctx, 3, -2, 2.4, 2.4, '#9c7c48');
    ctx.restore();
  }

  // Frames carry the weight shift, front foot and two-handed grip together.
  const spearReady = { lean: .12, step: 0, drop: 3, toe: 0, pull: 0, thrust: 0, ready: 1 };
  const spearExtended = { lean: .32, step: 32, drop: 10, toe: 0, pull: 0, thrust: 1 };
  const spearWindup = [
    [0, spearReady],
    [.31, { lean: -.18, step: -7, drop: 5, toe: 3, pull: .72, thrust: 0 }],
    [.59, { lean: -.24, step: 10, drop: 10, toe: 11, pull: 1, thrust: 0 }],
    [.80, { lean: -.08, step: 26, drop: 12, toe: 3, pull: .68, thrust: .19 }],
    [1, spearExtended],
  ];
  const spearRecovery = [
    [0, spearExtended],
    // Keep full extension on the hit frame even if a frame runs long.
    [.34, spearExtended],
    [.73, { lean: .06, step: 17, drop: 5, toe: 4, pull: .23, thrust: .24 }],
    [1, spearReady],
  ];
  const sweepCenter = { lean: .16, step: 19, drop: 6, toe: 0, pull: 0, thrust: 1, sweep: 0 };
  const sweepWindup = [
    [0, spearReady],
    [.61, { lean: -.06, step: 5, drop: 6, toe: 2, pull: .26, thrust: .56, sweep: -.62 }],
    [.80, { ...sweepCenter, lean: .03, step: 10, thrust: .8, sweep: -.51 }],
    [1, sweepCenter],
  ];
  const sweepRecovery = [
    [0, sweepCenter],
    [.32, { ...sweepCenter, lean: .22, drop: 7, sweep: .62 }],
    [.62, { ...sweepCenter, lean: .11, step: 9, thrust: .46, sweep: .47 }],
    [1, spearReady],
  ];
  const chopContact = { lean: .41, step: 39, drop: 14, toe: 0, pull: 0, thrust: .93, lift: 2, chop: .47 };
  const chopWindup = [
    [0, spearReady],
    [.42, { lean: -.16, step: -5, drop: 4, toe: 4, pull: .17, thrust: .06, lift: 27, chop: -.94 }],
    [.76, { lean: -.24, step: 11, drop: 4, toe: 13, pull: .12, thrust: .06, lift: 37, chop: -1.85 }],
    [.89, { lean: .02, step: 27, drop: 7, toe: 6, pull: .06, thrust: .26, lift: 27, chop: -1.31 }],
    [1, chopContact],
  ];
  const chopRecovery = [
    [0, chopContact],
    [.30, { ...chopContact, lean: .47, drop: 17, thrust: .70, lift: -4, chop: .78 }],
    [.65, { lean: .17, step: 22, drop: 8, toe: 0, pull: .18, thrust: .32, lift: 0, chop: .37 }],
    [1, spearReady],
  ];
  const spearFrames = [[spearWindup, spearRecovery], [sweepWindup, sweepRecovery], [chopWindup, chopRecovery]];

  function spearAttackPose(action) {
    const frames = spearFrames[action.attackStage - 1][Number(action.hit)];
    const position = action.hit ? 1 - (action.left - finishTime) / action.recovery : 1 - action.left / action.windup;
    const progress = Math.max(0, Math.min(1, position));
    const index = frames.findIndex(([time], i) => i > 0 && progress <= time);
    const [fromTime, from] = frames[index - 1];
    const [time, to] = frames[index];
    const blend = (progress - fromTime) / (time - fromTime);
    const lerp = (a, b) => a + (b - a) * blend;
    return {
      lean: lerp(from.lean, to.lean), step: lerp(from.step, to.step), drop: lerp(from.drop, to.drop),
      toe: lerp(from.toe, to.toe), pull: lerp(from.pull, to.pull), thrust: lerp(from.thrust, to.thrust),
      sweep: lerp(from.sweep ?? 0, to.sweep ?? 0),
      lift: lerp(from.lift ?? 0, to.lift ?? 0), chop: lerp(from.chop ?? 0, to.chop ?? 0),
      ready: lerp(from.ready ?? 0, to.ready ?? 0),
    };
  }

  function basicSpearGrip(unit, pose) {
    const action = unit.action;
    const sweeping = action?.attackStage === 2;
    const direction = Math.atan2(action?.dy ?? 0, Math.abs(action?.dx ?? 1)) + (pose.sweep ?? 0);
    const aimX = Math.cos(direction) * sx;
    // Sweep through depth in the arena plane and keep the shaft near waist height.
    const aimY = Math.sin(direction) * sy * (sweeping ? SWEEP_DEPTH : 1);
    const aim = Math.atan2(aimY, aimX);
    const range = (action ? rules.area(unit).range : unit.profile.reach) * Math.hypot(aimX, aimY) / spriteScale;
    const lengthScale = sweeping
      ? pose.ready + (1 - pose.ready) * Math.hypot(Math.cos(direction), SWEEP_DEPTH * Math.sin(direction))
      : 1;
    const strikeTip = SPEAR_THRUST_TIP + (action?.attackStage === 3 ? 12 : 0);
    // Slide the shaft through the grip to bring the point back to the strike's reach.
    const tip = SPEAR_READY_TIP + (strikeTip - SPEAR_READY_TIP) * pose.thrust;
    const gripDistance = range - strikeTip * lengthScale;
    const angle = -.35 - .04 * pose.ready + .49 * pose.pull + (aim + .35) * pose.thrust + (pose.chop ?? 0);
    const x = 17 + 17 * pose.ready - 32 * pose.pull + (Math.cos(aim) * gripDistance - 17) * pose.thrust;
    const gripDepth = Math.sin(aim) * gripDistance * pose.thrust;
    const y = sweeping
      ? -45 - 12 * pose.ready + Math.max(-6, Math.min(6, gripDepth))
      : -48 - 9 * pose.ready + 2 * pose.pull + 10 * pose.thrust + gripDepth - (pose.lift ?? 0);
    return { x, y, angle, tip, lengthScale };
  }

  function drawBasicSpear(unit, grip, pose, torsoY, tilt) {
    const { x, y, angle, spacing, lengthScale } = grip;
    const rearX = x - Math.cos(angle) * spacing * lengthScale;
    const rearY = y - Math.sin(angle) * spacing * lengthScale;
    const shoulder = (x, y) => ({
      x: x * Math.cos(tilt) - (y + 26) * Math.sin(tilt),
      y: torsoY + x * Math.sin(tilt) + (y + 26) * Math.cos(tilt),
    });
    const arm = (shoulder, x, y, elbowOffset, color) => {
      const elbowX = (shoulder.x + x) * .5 - elbowOffset * 1.45;
      const elbowY = (shoulder.y + y) * .5 + elbowOffset;
      strokeSegment(shoulder.x, shoulder.y, elbowX, elbowY, color, 8);
      strokeSegment(elbowX, elbowY, x, y, '#c6a078', 6);
    };
    arm(shoulder(-9, -48), rearX, rearY, 5 + 4 * pose.pull, sides[unit.side].dark);
    arm(shoulder(10, -48), x, y, 3 + 3 * pose.pull, sides[unit.side].cloth);
    spearman?.drawWeapon(ctx, grip, unit.side);
    ellipse(ctx, rearX, rearY, 3.7, 3.2, '#bd9671');
    ellipse(ctx, x, y, 4, 3.5, '#e1bd91');
  }

  function strikePose(unit, spear, axis) {
    const action = unit.action;
    const pose = { lean: 0, step: 0, drop: 0, angle: -.35, reach: 0, shield: 0, lift: 0, glint: 0 };
    if (!action) return pose;
    const skill = action.kind === 'skill';
    const phase = action.hit ? 1 : Math.max(0, Math.min(1, 1 - action.left / action.windup));
    const acceleration = (Math.max(0, phase - .76) / .24) ** 2;
    const charge = action.hit ? 0 : Math.max(.12, Math.min(1, phase / .78)) * (1 - acceleration);
    const extension = action.hit
      ? Math.max(0, Math.min(1, (action.left - finishTime) / action.recovery))
      : acceleration;
    const aim = Math.atan2(action.dy * sy, Math.max(Math.abs(action.dx) * sx, .02));
    pose.glint = !action.hit && skill
      ? Math.max(.18, Math.min(1, phase * 1.55 + .10))
      : 0;
    if (spear) {
      pose.ready = Math.max(0, 1 - charge - extension);
      pose.lean = spearReady.lean * pose.ready - .22 * charge + .35 * extension;
      pose.drop = spearReady.drop * pose.ready + 6 * charge + 2 * extension;
      pose.step = -5 * charge + (skill ? 22 : 10) * extension;
      pose.reach = -(skill ? 25 : 12) * charge + (skill ? 31 : 17) * extension;
      pose.angle = -.35 + .32 * charge + (.35 + aim) * extension;
    } else if (skill) {
      pose.lean = -.09 * charge + .28 * extension;
      pose.step = 3 * charge + 19 * extension;
      pose.drop = 5 * charge + 8 * extension;
      pose.shield = 6 * charge + 28 * extension;
      pose.lift = 8 * charge - (3 + aim * 14) * extension;
      pose.angle = -.35 - .47 * charge - .13 * extension;
    } else if (action.attackStage === 1) {
      pose.lean = -.10 * charge + .30 * extension;
      pose.step = -3 * charge + 19 * extension;
      pose.drop = 5 * charge + 9 * extension;
      pose.shield = -5 * charge + 31 * extension;
      pose.lift = 8 * charge + (11 - aim * 12) * extension;
      pose.reach = -13 * (charge + extension);
      pose.angle = -.35 + .61 * charge + .73 * extension;
    } else {
      pose.lean = -.20 * charge + .29 * extension;
      pose.step = 14 * extension;
      pose.drop = 8 * extension;
      // Open the shield toward the shield shoulder while the sword arm swings through.
      pose.shield = 18 * charge + 20 * extension;
      pose.lift = 7 * charge + 9 * extension;
      pose.shieldOpen = charge + extension;
      pose.reach = -10 * charge + 16 * extension;
      pose.angle = -.35 - 1.22 * charge + (1.05 + aim * .72) * extension;
    }
    // For vertical attacks the planted feet stay under the torso instead of taking a lateral stride.
    pose.step *= Math.max(.28, Math.abs(action.dx));
    pose.reach *= Math.max(.45, Math.abs(action.dx));
    pose.lean *= Math.max(.4, action.dx * axis);
    return pose;
  }

  function impactPose(unit, axis) {
    const reaction = unit.reaction;
    const remaining = reaction ? Math.max(0, Math.min(1, (reaction.left - finishTime) / reaction.duration)) : 0;
    if (!remaining) return { lean: 0, drop: 0, step: 0, shield: 0 };
    const backward = reaction.dx * axis;
    if (reaction.kind === 'guard') {
      return { lean: 0, drop: 2 * remaining, step: 0, shield: 7 * backward * remaining };
    }
    const stagger = reaction.kind === 'stagger';
    const catchStep = stagger ? Math.sin(Math.PI * remaining) : 0;
    return {
      lean: backward * (stagger ? .37 : .27) * remaining,
      drop: (stagger ? 12 : 4) * remaining,
      step: backward * (13 * remaining + 12 * catchStep),
      shield: 0,
    };
  }

  function drawFlyingArrow(arrow) {
    const strong = arrow.kind === 'skill' || arrow.shape.heavy;
    const crossbow = arrow.kind === 'crossbow';
    const commander = battle.units[arrow.source].profile.volley;
    const commanderSkill = isBowSkillArrow(arrow);
    const tail = commanderSkill ? 208 : arrow.shape.pierceScale ? 128 : strong ? 84 : crossbow ? 58 : 43;
    const height = commander ? bowCommanderSprite.arrowHeight(arrow) * COMMANDER_SCALE : ARROW_HEIGHT;
    const lift = reducedMotion ? 0 : (arrow.elevation ?? 0) * COMMANDER_SCALE * Math.min(1, arrow.remaining / 290);
    // Start at the extended bow and ease into the projectile's world position.
    const travel = arrow.shape.range - arrow.remaining;
    const release = arrow.rearShot ? Math.max(0, Math.min(1, (160 - travel) / 124)) * COMMANDER_SCALE : 0;
    ctx.save();
    ctx.translate(arrow.x * sx + Math.sign(arrow.dx) * REAR_SHOT_OFFSET.x * release * spriteScale,
      arrow.y * sy - (height + lift + REAR_SHOT_OFFSET.y * release) * spriteScale);
    ctx.rotate(Math.atan2(arrow.dy * sy, arrow.dx * sx));
    ctx.scale(spriteScale, spriteScale);
    const trail = ctx.createLinearGradient(-tail, 0, 0, 0);
    trail.addColorStop(0, crossbow ? '#a8f2d800' : '#f5d3a000');
    trail.addColorStop(1, crossbow ? '#a8f2d8c5' : strong || arrow.elevation ? '#ffcb75d9' : '#ffebbd8c');
    if (commanderSkill) {
      ctx.save();
      ctx.globalAlpha *= .26;
      strokeSegment(-tail, 0, 0, 0, trail, 24);
      ctx.restore();
    }
    strokeSegment(-tail, 0, 0, 0, trail, commanderSkill ? 10 : arrow.shape.pierceScale ? 5 : strong ? 3.4 : 2);
    if (commanderSkill) ctx.scale(1.5, 2.1);
    else if (commander && arrow.kind === 'attack') ctx.scale(1.15, 1.15);
    archer.drawArrow(ctx, 0, 0, arrow.shape.pierceScale ? 64 : crossbow ? 35 : 44,
      crossbow || commander ? arrow.shape.color : strong ? '#f6d18e' : '#dce2d8');
    ctx.restore();
  }

  function drawFlyingWave(wave) {
    const { shape, x, y, dx, dy, height, remaining } = wave;
    const tail = shape.unbalance ? 118 : 68;
    const width = shape.width * .67;
    ctx.save();
    ctx.translate(x * sx, y * sy - height * spriteScale);
    ctx.rotate(Math.atan2(dy * sy, dx * sx));
    ctx.scale(spriteScale, spriteScale);
    ctx.globalAlpha = Math.min(1, .25 + remaining / shape.range);
    const trail = ctx.createLinearGradient(-tail, 0, 26, 0);
    trail.addColorStop(0, `${shape.color}00`);
    trail.addColorStop(.72, `${shape.color}70`);
    trail.addColorStop(1, '#eafff4');
    ctx.fillStyle = trail;
    ctx.beginPath();
    ctx.moveTo(-tail, -width);
    ctx.quadraticCurveTo(38, -width * .85, 26, 0);
    ctx.quadraticCurveTo(38, width * .85, -tail, width);
    ctx.quadraticCurveTo(5, width * .52, 8, 0);
    ctx.quadraticCurveTo(5, -width * .52, -tail, -width);
    ctx.fill();
    ctx.restore();
  }

  function drawBannerPulse(effect) {
    const life = (effect.life - finishTime) / effect.duration;
    if (life <= 0) return;
    const radius = effect.radius * (reducedMotion ? .8 : .15 + .85 * (1 - life));
    ctx.save();
    ctx.translate(effect.x * sx, effect.y * sy);
    ctx.strokeStyle = sides[effect.side].color;
    ctx.fillStyle = sides[effect.side].color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * sx, radius * sy, 0, 0, Math.PI * 2);
    ctx.globalAlpha = life * .10;
    ctx.fill();
    ctx.globalAlpha = life * .75;
    ctx.stroke();
    ctx.restore();
  }

  function drawBannerAura(unit) {
    if (unit.hp <= 0 || !rules.hasBannerBuff(battle, unit) || battle.phase !== 'fighting') return;
    const { color } = sides[unit.side];
    ctx.save();
    ctx.translate(unit.x * sx, unit.y * sy);
    ctx.scale(spriteScale, spriteScale);
    const level = reducedMotion ? .65 : .58 + .23 * Math.sin(battle.time * 8 - unit.index * .22);
    ctx.globalAlpha = level;
    ellipse(ctx, 0, 2, 36, 12, `${color}45`);
    ctx.beginPath();
    ctx.ellipse(0, 2, 36, 12, 0, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  function drawCommanderRing(unit, active, mounted) {
    const { color } = sides[unit.side];
    const width = mounted ? 62 : 46;
    ctx.save();
    ctx.translate(unit.x * sx, unit.y * sy);
    ctx.scale(spriteScale, spriteScale);
    ellipse(ctx, 0, 3, width, 13, `${color}30`);
    ctx.strokeStyle = '#161b1bd9';
    ctx.lineWidth = 5.5;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.8;
    ctx.stroke();
    if (active) {
      ctx.beginPath();
      ctx.ellipse(0, 3, width + 8, 17, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff2b8';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      const distantHit = frontierMode && unit.profile.volley && battle.effects.findLast(effect =>
        effect.type === 'impact' && effect.source === unit.index && effect.hits && isBowSkillArrow(effect) && !onCamera(effect, 0));
      if (distantHit) {
        const flash = distantHit.life / distantHit.duration;
        ctx.globalAlpha *= flash ** 2;
        ctx.beginPath();
        ctx.ellipse(0, 3, width + 13, 21, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffc268';
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawTactician(unit, elevation, mounted, horseGait, lean) {
    tacticianRig?.load();
    if (tacticianRig?.ready) return tacticianRig.draw(ctx, unit, reducedMotion, elevation, mounted, horseGait, lean);
    const standing = { ...unit, action: null, combo: null };
    return vanguardRig().draw(ctx, standing, reducedMotion, elevation, mounted, horseGait, lean);
  }

  const eliteScale = unit => [1, 1.10, 1.21, 1.34][ecology.outfittingCount(unit)];

  function drawArcher(unit, axis) {
    const { action } = unit;
    return archer.draw(ctx, unit.side, {
      action, elapsed: finishTime, flash: unit.flash > finishTime,
      aim: action ? Math.atan2(action.dy * sy, action.dx * sx * axis) : 0,
      gait: battle.time * 16 + unit.index * .8, moving: unit.moving, dashing: unit.dash > 0,
      recoil: impactPose(unit, axis), reducedMotion,
    });
  }

  function drawUnit(unit, active, opacity = 1) {
    drawBannerAura(unit);
    const x = unit.x * sx;
    const mounted = rules.isMounted(battle, unit);
    const cavalry = unit.profile.role === 'cavalry';
    if (unit.profile.role === 'commander' && unit.hp > 0 && opacity === 1) drawCommanderRing(unit, active, mounted);
    const lift = reducedMotion || (mounted && !cavalry) ? 0 : rules.airHeight(unit.reaction);
    const y = unit.y * sy - (mounted ? 0 : lift) * spriteScale;
    const elite = eliteScale(unit);
    if (unit.neutral || unit.special) {
      return elite * ecologyView.drawUnit(ctx, unit, battle.time, x, y, spriteScale * elite, sides[unit.side]?.cloth, reducedMotion);
    }
    const action = unit.action;
    const axis = mounted ? unit.facing : action?.facing ?? action?.dx ?? unit.facing;
    if (cavalry) {
      const scale = spriteScale * COMMANDER_SCALE * elite;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      let labelHeight = 148;
      if (unit.hp > 0) {
        labelHeight = cavalrySprites.draw(ctx, unit, { xScale: sx / scale, yScale: sy / scale, showContact: opacity === 1 });
      } else {
        ctx.scale(unit.facing, 1);
        globalThis.SkirmishHorse.draw(ctx);
      }
      ctx.restore();
      return labelHeight * COMMANDER_SCALE * elite;
    }
    if (unit.profile.ironCoat) {
      ctx.save();
      ctx.translate(x, y);
      const scale = spriteScale * COMMANDER_SCALE;
      ctx.scale(axis * scale, scale);
      ellipse(ctx, 0, 3 + lift / COMMANDER_SCALE, 31, 8, '#170e0ca8');
      if (unit.hp > 0) {
        ironRig ??= globalThis.SkirmishIron.create();
        ironRig.draw(ctx, unit, battle.time, reducedMotion, battle.phase === 'ready');
      }
      ctx.restore();
      return 172 + lift;
    }
    if (unit.profile.role === 'commander') {
      const bowCommander = Boolean(unit.profile.volley);
      const commanderSprite = bowCommander ? bowCommanderSprite : unit.profile.commanderKey === 'tactician' ? tacticianRig : vanguardRig();
      const scale = spriteScale * COMMANDER_SCALE;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(axis * scale, scale);
      const height = rules.jumpHeight(unit.jump);
      const jumpProgress = mounted && unit.jump?.mounted && !reducedMotion ? 1 - unit.jump.left / unit.jump.duration : null;
      const blend = jumpProgress == null ? 0 : Math.min(1, jumpProgress / .085, (1 - jumpProgress) / .11);
      const energy = unit.jump?.moveX || unit.jump?.moveY ? 1 : .72;
      const arch = jumpProgress == null ? 0 : Math.sin(Math.PI * jumpProgress);
      const lean = .52 * arch * (1 + .45 * Math.cos(Math.PI * jumpProgress)) * energy;
      const horse = globalThis.SkirmishHorse;
      const horseGait = mounted && !reducedMotion ? (unit.gait ?? 0) * (1 - blend) : 0;
      let pose = action?.hit && finishTime > 0
        ? { ...unit, action: { ...action, left: Math.max(0, action.left - finishTime) } }
        : unit;
      let horseOffset = 0;
      if (mounted) {
        const holdingReins = !action?.mounted && !unit.combo?.mounted;
        const jump = unit.jump?.mounted ? { progress: jumpProgress, blend, lean, energy, height } : null;
        const grip = holdingReins ? commanderSprite?.reinGrip(unit, reducedMotion, horseGait, lean) : null;
        const farRider = commanderSprite?.drawFarLeg
          ? () => commanderSprite.drawFarLeg(ctx, pose, reducedMotion, horseGait, lean) : null;
        horseOffset = horse.draw(ctx, unit.horseCycle || 0, horseGait, holdingReins, jump, null, { grip, farRider });
        ctx.translate(0, horseOffset);
      } else {
        ellipse(ctx, 0, 3, 30, 8, '#170e0ca8');
      }
      let air = 0;
      if (unit.hp > 0 || unit.profile.commanderKey === 'vanguard') {
        if (unit.flourish && !reducedMotion) {
          const clash = battle.effects.findLast(effect => effect.type === 'impact' &&
            effect.contacts.some(contact => contact.target === unit.index && contact.flourishBlock));
          if (clash) {
            const recoil = Math.max(0, 1 - (clash.duration - clash.life) / .12);
            pose = { ...pose, flourishRecoil: recoil * recoil };
          }
        }
        if (bowCommander) {
          const elevation = mounted || reducedMotion ? 0 : height;
          air = bowCommanderSprite.draw(ctx, pose, reducedMotion, elevation, mounted, horseGait, battle.time);
        } else {
          air = unit.profile.commanderKey === 'tactician' ? drawTactician(pose, mounted ? 0 : height, mounted, horseGait, lean)
            : commanderSprite.draw(ctx, pose, reducedMotion, mounted ? 0 : height, mounted, horseGait, lean);
        }
      }
      ctx.restore();
      const warhorse = battle.frontier?.horses?.[unit.side];
      if (mounted && warhorse?.rider === unit.index) drawWarhorseReadout(warhorse, x, y + 9 * scale);
      return (mounted ? 219 : 172) + lift + (air - horseOffset) * COMMANDER_SCALE;
    }
    const paint = sides[unit.side];
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(spriteScale * elite, spriteScale * elite);
    ellipse(ctx, 0, 3 + lift / elite, 31, 9, '#170e0cb8');
    if (lift && unit.reaction?.tumble) ctx.rotate(Math.sign(unit.reaction.dx) * .58 * lift / unit.reaction.lift);
    if (unit.dummy) {
      drawDummy(unit);
      ctx.restore();
      return;
    }
    if (unit.hp <= 0) {
      ctx.rotate(axis * .13);
      ellipse(ctx, -5, -2, 24, 6, paint.dark);
      ctx.restore();
      return;
    }
    ctx.strokeStyle = active ? '#f5d58d' : paint.color;
    ctx.globalAlpha = (active ? 1 : .46) * opacity;
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 2, 30, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = opacity;
    if (unit.guard > 0) {
      ctx.strokeStyle = '#ffe0a4';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, 35, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.scale(axis, 1);
    const stride = !reducedMotion && unit.moving ? Math.sin(battle.time * 16 + unit.index * .8) * 8 : 0;
    const bob = Math.abs(stride) * .28;
    if (unit.profile.weapon === 'bow') {
      const height = drawArcher(unit, axis);
      ctx.restore();
      return height * elite;
    }
    const saluteAge = !active && !reducedMotion && unit.captureSalute
      ? frontier.CAPTURE_SALUTE_TIME - (unit.captureSalute.until - battle.time) : .46;
    const raise = Math.max(0, Math.min(1, saluteAge / .12, (.46 - saluteAge) / .16));
    const salute = raise * raise * (3 - 2 * raise);
    const spear = unit.profile.weapon === 'spear';
    const basicSpear = spear && action?.kind === 'attack';
    const useSpearRig = spear && (!action || basicSpear);
    const pose = basicSpear ? spearAttackPose(action) : useSpearRig ? spearReady : strikePose(unit, spear, axis);
    const recoil = impactPose(unit, axis);
    if (unit.dash > 0) {
      ctx.globalAlpha = .35;
      ellipse(ctx, -34, -15, 26, 5, paint.color);
      ctx.globalAlpha = 1;
    }
    const strideWidth = basicSpear ? pose.step * Math.max(.34, Math.abs(action.dx)) : pose.step;
    const toeY = basicSpear ? action.dy * pose.step * .4 - pose.toe : 0;
    const backFoot = stride + Math.min(0, recoil.step) - Math.max(0, strideWidth * .22);
    const frontFoot = -stride + Math.max(0, recoil.step) + strideWidth;
    const brace = unit.brace || 0;
    const crouch = pose.drop + recoil.drop - 3 * salute + 8 * brace;
    const flashing = unit.flash > finishTime;
    const guardHit = unit.reaction?.kind === 'guard';
    let spearGrip;
    if (useSpearRig) {
      spearGrip = basicSpearGrip(unit, pose);
    } else if (spear) {
      const extension = Math.max(0, pose.reach) / 31;
      spearGrip = {
        x: 17 + 17 * pose.ready + pose.reach, y: -48 - 9 * pose.ready + pose.drop * .38,
        angle: pose.angle - .04 * pose.ready, glint: pose.glint,
        tip: SPEAR_READY_TIP + (SPEAR_THRUST_TIP - SPEAR_READY_TIP) * extension,
      };
    }
    if (spearGrip) {
      spearGrip.x -= 10 * salute;
      spearGrip.y -= 26 * salute;
      spearGrip.angle -= 1.05 * salute;
      spearGrip.spacing = SPEAR_ATTACK_HAND_SPACING + (SPEAR_READY_HAND_SPACING - SPEAR_ATTACK_HAND_SPACING) * pose.ready;
      if (brace) {
        spearGrip.angle += (.21 - spearGrip.angle) * brace;
        spearGrip.x += 17 * brace;
        spearGrip.y += 13 * brace;
      }
    }
    if (spear && spearman?.ready) {
      const dashing = unit.dash > 0;
      const run = !action && unit.moving && !dashing && !reducedMotion;
      const lift = run ? Math.cos(battle.time * 16 + unit.index * .8) * 6 : 0;
      const breath = !reducedMotion && battle.phase === 'fighting' && !action
        ? Math.sin(battle.time * 5 + unit.index) : 0;
      const footing = pose.ready * (dashing ? 0 : run ? .45 : 1);
      const hipX = strideWidth * .31 + recoil.step * .24 + (dashing ? 5 : 4 * footing);
      const hipY = -42 + crouch - bob - breath * .65 + (dashing ? 6 : 0);
      const tilt = pose.lean + recoil.lean - .09 * salute + (dashing ? .16 : run ? .05 : 0) + .16 * brace;
      const rearAnkle = { x: -11 - 8 * footing - 12 * brace + (dashing ? -13 : backFoot), y: -8 - Math.max(0, lift) };
      const frontAnkle = { x: 10 + 10 * footing + (dashing ? 15 : frontFoot), y: -8 + toeY - Math.max(0, -lift) };
      const grip = { ...spearGrip, y: spearGrip.y - bob - breath };
      const labelHeight = spearman.draw(ctx, unit.side, {
        hipX, hipY, tilt, rearAnkle, frontAnkle, flash: flashing && !guardHit,
        wind: (dashing ? 11 : unit.moving ? 6 : 0) + Math.abs(tilt) * 11 + breath * 1.1,
      }, grip);
      ctx.restore();
      return labelHeight * elite;
    }
    if (!spear && shieldman?.ready) {
      const dashing = unit.dash > 0;
      const moving = unit.moving && !reducedMotion && !dashing;
      const lift = moving ? Math.cos(battle.time * 16 + unit.index * .8) * 5 : 0;
      const hipX = strideWidth * .27 + recoil.step * .22 + (dashing ? 5 : 2);
      const hipY = -40 + crouch - bob + (dashing ? 5 : 0);
      const tilt = .06 + pose.lean + recoil.lean - .08 * salute + (dashing ? .23 : moving ? .07 : 0);
      const guarded = unit.guard > finishTime;
      const sword = {
        x: 7 + pose.reach + hipX * .45 + 6 * salute,
        y: -50 + crouch * .56 - bob - 29 * salute,
        angle: (action?.attackStage === 1 ? -.57 + pose.shield * .004 : pose.angle - .22) - 1.15 * salute,
      };
      const shield = {
        x: 29 + pose.shield * .84 + recoil.shield + (guarded ? 4 : 0),
        y: (guarded ? -53 : -42) - pose.lift - bob,
        angle: -.11 + pose.shield * .009 + recoil.shield * .02,
        open: pose.shieldOpen ?? 0,
      };
      const labelHeight = shieldman.draw(ctx, unit.side, {
        hipX, hipY, tilt, guarded, flash: flashing, blocked: flashing && guardHit,
        rearAnkle: { x: -15 + (dashing ? -11 : backFoot), y: -9 - Math.max(0, lift) },
        frontAnkle: { x: 15 + (dashing ? 12 : frontFoot), y: -9 - Math.max(0, -lift) },
      }, sword, shield);
      ctx.restore();
      return labelHeight * elite;
    }
    path(ctx, paint.dark, [-13, -48], [-29 - Math.abs(stride), -28], [-24, -12], [-4, -23], [5, -49]);
    ctx.lineCap = 'round';
    strokeSegment(-8, -25 + crouch, -10 + backFoot, -6, '#231d1b', 10);
    strokeSegment(8, -25 + crouch, 9 + frontFoot, -5 + toeY, '#31251f', 10);
    strokeSegment(-13 + backFoot, -3, -4 + backFoot, -3, '#ad8662', 5);
    strokeSegment(7 + frontFoot, -3 + toeY, 15 + frontFoot, -3 + toeY, '#ad8662', 5);
    const torsoY = -bob + crouch - 26;
    const tilt = pose.lean + recoil.lean;
    ctx.save();
    ctx.translate(0, torsoY);
    ctx.rotate(tilt);
    ctx.translate(0, 26);
    const shoulders = spear ? 15 : 20;
    path(ctx, paint.cloth, [-shoulders, -48], [shoulders, -48], [shoulders + 5, -20], [4, -23], [-shoulders, -18], [-shoulders - 6, -24]);
    path(ctx, flashing && !guardHit ? '#fff4dc' : paint.armor, [-shoulders, -54], [shoulders - 3, -54], [shoulders + 2, -36], [7, -27], [-10, -30], [-shoulders - 2, -38]);
    strokeSegment(-11, -44, 12, -44, '#e1c39888', 1.5);
    strokeSegment(-12, -39, 13, -39, '#ebc99c55', 1.5);
    strokeSegment(-13, -31, 13, -31, '#2c241e', 3);
    ellipse(ctx, 1, -62, 9.5, 11, '#d1a880');
    path(ctx, paint.dark, [-12, -65], [-9, -73], [2, -79], [10, -74], [12, -65], [7, -61], [6, -66], [-7, -65], [-7, -56], [-11, -58]);
    strokeSegment(-8, -69, 10, -69, '#dfc184', 1.5);
    if (spear) path(ctx, paint.color, [-3, -77], [-11, -86], [-1, -83], [5, -77]);
    if (useSpearRig) {
      ctx.restore();
      drawBasicSpear(unit, spearGrip, pose, torsoY, tilt);
      ctx.restore();
      return 99 * elite;
    }
    strokeSegment(8, -47, 19 + pose.reach, -43, '#c6a078', 7);
    if (spear) {
      spearman?.drawWeapon(ctx, spearGrip, unit.side);
    } else {
      drawSword(pose.angle, pose.reach);
      const raised = unit.guard > finishTime;
      const shieldX = 20 + pose.shield + recoil.shield + (raised ? 5 : 0);
      const shieldY = (raised ? -48 : -35) - pose.lift;
      strokeSegment(-6, -44, shieldX - 3, shieldY + 4, '#bd9872', 7);
      drawShield(shieldX, shieldY, -.10 + pose.shield * .010 + recoil.shield * .022, raised, guardHit && flashing);
    }
    ctx.restore();
    ctx.restore();
    return 99 * elite;
  }

  function stackLabel(labels, x, y, width, above, below) {
    const left = x - width / 2;
    const right = x + width / 2;
    for (const label of labels) {
      if (left >= label.right || right <= label.left) continue;
      if (y - above < label.bottom && y + below > label.top) {
        y = label.top - below - 3;
      }
    }
    labels.push({ left, right, top: y - above, bottom: y + below });
    labels.sort((a, b) => b.top - a.top);
    return y;
  }

  function drawDummy(unit) {
    ctx.fillStyle = '#4a3121';
    ctx.fillRect(-19, -7, 38, 9);
    ctx.fillRect(-5, -50, 10, 45);
    const reaction = unit.reaction;
    if (reaction && !reducedMotion) ctx.rotate(reaction.dx * .12 * reaction.left / reaction.duration);
    strokeSegment(-28, -49, 28, -49, '#825739', 9);
    path(ctx, unit.flash > 0 ? '#fff1c7' : '#a5754e', [-17, -61], [17, -61], [19, -39], [13, -23], [-13, -23], [-19, -39]);
    ellipse(ctx, 0, -72, 11, 13, unit.flash > 0 ? '#fff1c7' : '#cb9f67');
    strokeSegment(-9, -69, 9, -69, '#795532', 2);
    ellipse(ctx, 0, -43, 10, 10, '#efc784');
    ellipse(ctx, 0, -43, 6, 6, '#a85339');
    ellipse(ctx, 0, -43, 2, 2, '#efc784');
  }

  function drawLabel(unit, active, labels, modelHeight = 99) {
    const team = sides[unit.side] ?? { color: ecology.BEASTS[unit.beastKey].color };
    const action = unit.action;
    const casting = (action?.kind === 'skill' || action?.kind === 'volley') && !action.hit;
    const medicine = unit.medicine;
    const bandaging = medicine?.bandageLeft > 0;
    const resting = medicine?.campTime > 0;
    const treatment = bandaging || resting;
    const text = unit.brace >= 1 ? '已架枪' : unit.brace > 0 ? '架枪中' : bandaging ? '正在包扎' : resting ? '营帐养伤'
      : casting ? unit.profile[action.kind].name : unit.stagger > 0 && !unit.dummy ? '踉跄' : unit.profile.name;
    const fontSize = Math.max(11, Math.round(15 * spriteScale));
    // Slide the nameplate behind the raised spear while it crosses overhead.
    const overhead = action?.aerial && !action.hit ? Math.sin(Math.PI * action.left / action.windup) ** 4 : 0;
    const x = unit.x * sx - (action?.dx ?? 0) * overhead * 64 * spriteScale;
    const bar = Math.max(34, 66 * spriteScale);
    ctx.save();
    ctx.fillStyle = '#171310ed';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${fontSize}px "Microsoft YaHei", system-ui, sans-serif`;
    const stars = ecology.outfittingCount(unit);
    const width = ctx.measureText(text).width + 13 + stars * 11;
    const y = stackLabel(labels, x, unit.y * sy - modelHeight * spriteScale,
      Math.max(width, bar) + 4, fontSize / 2 + 3, fontSize / 2 + (treatment ? 15 : 10));
    ctx.fillRect(x - width / 2, y - fontSize / 2 - 3, width, fontSize + 6);
    ctx.fillStyle = treatment ? MEDICINE_COLOR : casting ? unit.profile.skill.color : active ? '#ffe6a1' : team.color;
    ctx.fillText(text, x - stars * 5.5, y);
    drawEliteStars(x + width / 2 - stars * 11 - 3, y, stars);
    ctx.fillStyle = '#1d1510';
    ctx.fillRect(x - bar / 2, y + fontSize / 2 + 5, bar, 5);
    ctx.fillStyle = team.color;
    ctx.fillRect(x - bar / 2, y + fontSize / 2 + 5, bar * unit.hp / unit.maxHp, 4);
    if (treatment) {
      const delay = unit.retreating ? rules.AI_CAMP_TREATMENT_DELAY : rules.CAMP_TREATMENT_DELAY;
      const progress = bandaging ? 1 - medicine.bandageLeft / rules.BANDAGE_TIME
        : Math.min(1, medicine.campTime / delay);
      ctx.fillStyle = '#1d1510';
      ctx.fillRect(x - bar / 2, y + fontSize / 2 + 11, bar, 3);
      ctx.fillStyle = MEDICINE_COLOR;
      ctx.fillRect(x - bar / 2, y + fontSize / 2 + 11, bar * progress, 3);
    }
    ctx.restore();
  }

  function drawEliteStars(x, y, count) {
    for (let star = 0; star < count; star++) {
      const points = Array.from({ length: 10 }, (_, i) => {
        const angle = i * Math.PI / 5 - Math.PI / 2;
        const radius = i % 2 ? 2.4 : 5.2;
        return [x + star * 11 + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
      });
      path(ctx, count === 3 ? '#ffdc82' : '#e6bd6d', ...points);
    }
  }

  function drawAidIcon(x, y, size, available) {
    ctx.fillStyle = '#1e2a23';
    ctx.fillRect(x - size / 2 - 1, y - size / 2 - 1, size + 2, size + 2);
    ctx.fillStyle = available ? MEDICINE_COLOR : '#b2a58b';
    const stroke = Math.max(1.5, size / 4);
    ctx.fillRect(x - size / 2, y - stroke / 2, size, stroke);
    ctx.fillRect(x - stroke / 2, y - size / 2, stroke, size);
  }

  function drawMedicineStations(unit) {
    if (!unit.medicine || unit.hp <= 0 || battle.phase !== 'fighting') return;
    const marker = (point, label, available) => {
      if (!onCamera(point, 50)) return;
      const x = point.x * sx;
      const y = point.y * sy;
      drawAidIcon(x, y - 8, 12, available);
      drawMapLabel(label, x, y + 15, available ? MEDICINE_COLOR : '#e1d0af');
    };
    marker(frontier.commanderAidStation({ side: localSide() }), '养伤营帐', true);
    for (const point of battle.frontier.points) {
      if (point.inactive) continue;
      if (point.owner !== unit.side) continue;
      const available = frontier.medicineAvailable(battle, point, unit.side);
      const seconds = Math.ceil(point.medicineRestockAt - battle.time);
      const label = point.contested || point.claimant ? '补给暂停' : available ? '伤药补给' : `补药 ${seconds} 秒`;
      marker(point, label, available);
    }
  }

  function extendLandscapeEdges(dx, dy) {
    // Stretch the outermost pixels into any strip the translated landscape leaves exposed.
    const edgeX = (cameraX + (dx > 0 ? 0 : cameraWidth - 2)) * landScale;
    const edgeY = (cameraY + (dy > 0 ? 0 : cameraHeight - 2)) * landScale;
    const x = dx > 0 ? 0 : viewWidth + dx - 1;
    const y = dy > 0 ? 0 : viewHeight + dy - 1;
    const width = Math.abs(dx) + 1;
    const height = Math.abs(dy) + 1;
    if (dx) ctx.drawImage(landscape, edgeX, cameraY * landScale, 1, cameraHeight * landScale, x, dy, width, viewHeight);
    if (dy) ctx.drawImage(landscape, cameraX * landScale, edgeY, cameraWidth * landScale, 1, dx, y, viewWidth, height);
    if (dx && dy) ctx.drawImage(landscape, edgeX, edgeY, 1, 1, x, y, width, height);
  }

  function onCamera({ x, y }, margin) {
    return x >= cameraX - margin && x <= cameraX + WIDTH + margin &&
      y >= cameraY - margin && y <= cameraY + cameraHeight + margin;
  }

  function postColor(point) {
    return sides[point.owner]?.color ?? '#ddcbac';
  }

  function drawFrontierSprite(kind, x, bottom, width, verticalScale) {
    const [atlas, left, top, sourceWidth, sourceHeight, projection = 1, groundAnchor = .5] = frontierSprites[kind];
    if (!atlas.naturalWidth) return 0;
    const height = width * sourceHeight / sourceWidth * verticalScale * projection;
    ctx.drawImage(atlas, left, top, sourceWidth, sourceHeight, x - width * groundAnchor, bottom - height, width, height);
    return height;
  }

  function campModuleBounds(building) {
    if (building.kind === 'camp-bastion-tower') {
      const { x, y, gatePier } = building;
      const width = gatePier ? 107 : 126;
      const height = gatePier ? 139 : 172;
      return { x: x - width / 2, y: y + 24 - height, width, height };
    }
    const { a, b, horizontal, footY } = building;
    const x = horizontal ? Math.min(a.x, b.x) - 2 : a.x - 39;
    const width = horizontal ? Math.abs(b.x - a.x) + 4 : 78;
    const height = horizontal ? 113 : Math.abs(b.y - a.y) + 89;
    return { x, y: footY - height, width, height };
  }

  function drawCampModule(theme, frame, x, y, width, height, scaleX, scaleY, offsetX, offsetY) {
    const screenX = x * scaleX + offsetX;
    const screenY = y * scaleY + offsetY;
    if (campWallArt.naturalWidth) {
      ctx.drawImage(campWallArt, ...frame, screenX, screenY, width * scaleX, height * scaleY);
    } else {
      ctx.fillStyle = theme === 'iron' ? '#57544e' : theme === 'red' ? '#795142' : '#64523c';
      ctx.fillRect(screenX, screenY + 19 * scaleY, width * scaleX, (height - 19) * scaleY);
      ctx.fillStyle = '#91816a';
      ctx.fillRect(screenX, screenY + 9 * scaleY, width * scaleX, 16 * scaleY);
    }
  }

  function stockadeOffset(gate) {
    if (reducedMotion || showOverview || !gate?.shake) return { x: 0, y: 0 };
    const { time, dx, dy } = gate.shake;
    const age = battle.time + finishTime - time;
    if (age >= STOCKADE_SHAKE_DURATION) return { x: 0, y: 0 };
    const fade = (1 - age / STOCKADE_SHAKE_DURATION) ** 2;
    const recoil = Math.cos(age * 67) * fade;
    return { x: recoil * (dx * 9 || 3), y: recoil * dy * 6 + Math.sin(age * 74) * fade * 2 };
  }

  function drawFrontierBuilding(building, scaleX = sx, scaleY = sy, offsetX = 0, offsetY = 0) {
    const { kind, x, y, width, depth, footprintWidth = width, tree } = building;
    const wall = battle.frontier.walls[building.wallId];
    if (kind === 'camp-wall-panel' || kind === 'camp-bastion-tower') {
      if (wall?.hp <= 0) {
        ellipse(ctx, x * scaleX + offsetX, y * scaleY + offsetY, 32 * scaleX, 17 * scaleY, '#59493b83');
        return;
      }
      const offset = stockadeOffset(wall);
      offsetX += .42 * offset.x * scaleX;
      offsetY += .42 * offset.y * scaleY;
      if (wall?.flash > 0) ellipse(ctx, x * scaleX + offsetX, y * scaleY + offsetY, 47 * scaleX, 25 * scaleY, '#e2bd7855');
      const { theme, horizontal } = building;
      const module = kind === 'camp-bastion-tower' ? 'bastion' : horizontal ? 'horizontal' : 'vertical';
      const bounds = campModuleBounds(building);
      drawCampModule(theme, campWallFrames[theme][module], bounds.x, bounds.y, bounds.width, bounds.height,
        scaleX, scaleY, offsetX, offsetY);
      return;
    }
    const screenX = x * scaleX + offsetX;
    const screenY = y * scaleY + offsetY;
    if (kind === 'economy-building') {
      ecologyView.building(ctx, building, screenX, screenY, Math.min(scaleX, scaleY), sides[building.side].cloth);
      if (scaleX === sx && scaleY === sy) drawMapLabel(building.name, screenX, screenY + 14, sides[building.side].color);
      return;
    }
    if (kind === 'garrison-standard') {
      const gate = battle.units[battle.frontier.armies[building.side]?.gate];
      if (!gate || gate.hp <= 0) return;
      ctx.save();
      ctx.translate(screenX, screenY);
      ctx.scale(scaleX, scaleY);
      drawLargeFlagpole();
      drawLargeFlagCloth(building.side, LARGE_FLAG_RAISED);
      ctx.restore();
      return;
    }
    const bottom = screenY + depth * scaleY / 2;
    const drawnWidth = width * scaleX;
    if (tree) {
      if (!frontierSprites[kind][0].naturalWidth) return;
      ctx.save();
      ctx.translate(screenX, bottom - 2 * scaleY);
      ctx.scale(scaleX, scaleY);
      ctx.rotate(.18);
      ellipse(ctx, width * .35, 0, width * .57, width * .16, '#2d271d21');
      ellipse(ctx, width * .28, 0, width * .44, width * .12, '#2d271d22');
      ellipse(ctx, 0, 0, 11, 5, '#30291e56');
      ctx.restore();
    } else if (depth) {
      ellipse(ctx, screenX + 8 * scaleX, screenY + 4 * scaleY, footprintWidth * scaleX * .51, depth * scaleY * .55, '#29241f67');
    }
    if (kind === 'lookout-tower' && frontierLookoutArt.naturalWidth) {
      const height = width * frontierLookoutArt.naturalHeight / frontierLookoutArt.naturalWidth * scaleY;
      ctx.drawImage(frontierLookoutArt, screenX - drawnWidth / 2, bottom - height, drawnWidth, height);
      return;
    }
    if (!drawFrontierSprite(kind === 'lookout-tower' ? 'tent' : kind, screenX, bottom, drawnWidth, scaleY / scaleX) && depth) {
      ctx.fillStyle = '#635846';
      ctx.fillRect(screenX - drawnWidth / 2, bottom - depth * scaleY, drawnWidth, depth * scaleY);
    }
  }

  function drawPostCloth(side, y, snap = 0) {
    const [dark, light, name] = FLAG_CLOTH[side];
    const wind = reducedMotion ? 2 : Math.sin(battle.time * 4.3 + y * .08) * 4 +
      Math.sin((1 - snap) * Math.PI * 3) * snap * 17;
    const fabric = ctx.createLinearGradient(2, y, 58, y + 19);
    fabric.addColorStop(0, dark);
    fabric.addColorStop(.36, light);
    fabric.addColorStop(.68, dark);
    fabric.addColorStop(1, light);
    path(ctx, fabric, [2, y], [21, y + 3], [40, y - 1 + wind * .65], [61, y + 3 + wind],
      [53, y + 14 + wind], [60, y + 28 + wind], [39, y + 25 + wind * .65], [19, y + 30], [2, y + 25]);
    ctx.strokeStyle = '#c0a46b9e';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#f3d7a0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 16px serif';
    ctx.fillText(name, 24, y + 16);
  }

  function drawLargeFlagpole() {
    const top = LARGE_FLAGPOLE_TOP;
    ellipse(ctx, 16, 4, 37, 9, '#28211753');
    ellipse(ctx, 3, 3, 23, 6, '#2821177d');
    path(ctx, '#484237', [-19, -1], [18, -1], [18, 4], [-19, 4]);
    path(ctx, '#8d826b', [-19, -1], [-13, -7], [12, -7], [18, -1], [13, 1], [-14, 1]);
    path(ctx, '#5d5547', [-13, -6], [-10, -19], [10, -19], [13, -6]);
    path(ctx, '#a1977f', [-13, -6], [-10, -19], [-5, -17], [-7, -6]);
    path(ctx, '#42392d', [-10, -19], [-6, -22], [7, -22], [10, -19], [6, -16], [-7, -16]);

    const lacquer = ctx.createLinearGradient(-6, 0, 6, 0);
    lacquer.addColorStop(0, '#211913');
    lacquer.addColorStop(.27, '#81563b');
    lacquer.addColorStop(.48, '#61402d');
    lacquer.addColorStop(1, '#281d18');
    path(ctx, lacquer, [-5.5, -15], [-3.8, top + 16], [3.4, top + 16], [5.5, -15]);
    strokeSegment(-2.5, top + 24, -3.8, -29, '#d094592e', 1.1);

    const brass = ctx.createLinearGradient(-9, 0, 9, 0);
    brass.addColorStop(0, '#3c2719');
    brass.addColorStop(.30, '#bf9554');
    brass.addColorStop(.47, '#f6d995');
    brass.addColorStop(.68, '#937044');
    brass.addColorStop(1, '#49331e');
    for (const [y, width, height] of [[top + 14, 12, 7], [top + 25, 10, 4], [-34, 13, 5], [-20, 14, 7]]) {
      ctx.fillStyle = brass;
      ctx.fillRect(-width / 2, y, width, height);
      strokeSegment(-width / 2 + 1, y + 1, width / 2 - 1, y + 1, '#ead19a77', 1);
    }
    path(ctx, brass, [0, top], [8, top + 10], [4, top + 16], [-4, top + 16], [-8, top + 10]);
    path(ctx, '#f6d995b3', [0, top + 2], [1, top + 11], [-4, top + 13], [-5, top + 10]);
    strokeSegment(4, top + 21, 8, -31, '#d4b486b0', 1.4);
    strokeSegment(8, -31, 5, -27, '#c2a475b0', 1.4);
  }

  function drawLargeFlagCloth(side, y, snap = 0) {
    const [dark, light, name] = FLAG_CLOTH[side];
    const wind = reducedMotion ? 1 : Math.sin(battle.time * 3.8) * 8 +
      Math.sin(battle.time * 7.1 + 1) * 3 + Math.sin((1 - snap) * Math.PI * 3) * snap * 15;
    const fold = wind * .38;
    for (const offset of [3, 53]) {
      strokeSegment(3, y + offset, 13, y + offset + 1, '#4c3021', 5);
      strokeSegment(3, y + offset - 1, 13, y + offset, '#debc7d', 1.4);
    }

    const fabric = ctx.createLinearGradient(8, y, 148, y + 40);
    fabric.addColorStop(0, dark);
    fabric.addColorStop(.19, light);
    fabric.addColorStop(.39, dark);
    fabric.addColorStop(.61, light);
    fabric.addColorStop(.82, dark);
    fabric.addColorStop(1, light);
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.bezierCurveTo(32, y + 6, 48, y + fold - 6, 74, y + fold - 4);
    ctx.bezierCurveTo(100, y + fold - 1, 126, y + wind + 7, 151, y + wind - 3);
    ctx.quadraticCurveTo(137, y + wind + 20, 119, y + wind + 29);
    ctx.quadraticCurveTo(136, y + wind + 37, 148, y + wind + 58);
    ctx.bezierCurveTo(122, y + wind + 66, 94, y + fold + 55, 71, y + fold + 58);
    ctx.bezierCurveTo(45, y + fold + 63, 28, y + 62, 8, y + 57);
    ctx.closePath();
    ctx.fillStyle = fabric;
    ctx.fill();
    ctx.strokeStyle = '#221e17';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = '#d9b574';
    ctx.lineWidth = 3.4;
    ctx.stroke();
    const shade = ctx.createLinearGradient(0, y - 5, 0, y + 65);
    shade.addColorStop(0, '#fff0c32e');
    shade.addColorStop(.4, '#fff0c300');
    shade.addColorStop(1, '#18111963');
    ctx.fillStyle = shade;
    ctx.fillRect(7, y - 24, 146, 112);
    ctx.beginPath();
    ctx.moveTo(15, y + 5);
    ctx.bezierCurveTo(42, y + 10, 57, y + fold, 76, y + fold + 1);
    ctx.bezierCurveTo(105, y + fold + 4, 126, y + wind + 12, 143, y + wind + 2);
    ctx.moveTo(15, y + 53);
    ctx.bezierCurveTo(37, y + 58, 51, y + fold + 58, 72, y + fold + 53);
    ctx.bezierCurveTo(96, y + fold + 49, 124, y + wind + 60, 141, y + wind + 55);
    ctx.strokeStyle = '#edd59a91';
    ctx.lineWidth = 1;
    ctx.stroke();
    ellipse(ctx, 56, y + 29 + fold * .65, 25, 24, '#241b1b42');
    ctx.strokeStyle = '#dbb773aa';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 37px KaiTi, "Microsoft YaHei", serif';
    ctx.strokeStyle = '#2b2018';
    ctx.lineWidth = 2.6;
    ctx.strokeText(name, 56, y + 31 + fold * .65);
    ctx.fillStyle = '#f4d592';
    ctx.fillText(name, 56, y + 31 + fold * .65);
    ctx.restore();
  }

  function drawKeepStandard(point, raising, progress, snap) {
    drawLargeFlagpole();
    const high = LARGE_FLAG_RAISED;
    const low = -89;
    if (!raising) {
      if (point.owner) drawLargeFlagCloth(point.owner, high, snap);
      return;
    }
    const handover = point.owner ? .32 : 0;
    if (progress < handover) {
      drawLargeFlagCloth(point.owner, high + (low - high) * progress / handover);
    } else {
      drawLargeFlagCloth(point.claimant, low + (high - low) * (progress - handover) / (1 - handover));
    }
  }

  function drawRegularPostStandard(point, raising, progress, snap) {
    ellipse(ctx, 7, 1, 17, 6, '#32281a56');
    path(ctx, '#70634f', [-8, 0], [-5, -8], [6, -8], [10, -1], [7, 3], [-6, 4]);
    const wood = ctx.createLinearGradient(-3, 0, 3, 0);
    wood.addColorStop(0, '#3d3022');
    wood.addColorStop(.46, '#af8d5e');
    wood.addColorStop(1, '#4d3a27');
    ctx.fillStyle = wood;
    ctx.fillRect(-3, -132, 6, 130);
    ellipse(ctx, 0, -132, 4.2, 5, '#b28b50');
    ctx.strokeStyle = '#bea57b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-1, -130);
    ctx.lineTo(-6, -20);
    ctx.stroke();

    if (point.owner && !raising) drawPostCloth(point.owner, -124, snap);
    if (raising) {
      if (point.owner && progress < .30) drawPostCloth(point.owner, -124 + progress * 125);
      drawPostCloth(point.claimant, -42 - progress * 82);
    }
  }

  function drawPostFlag(point, active, capture) {
    const { x, y } = point.marker;
    ctx.save();
    ctx.translate(x * sx, y * sy);
    ctx.scale(spriteScale, spriteScale);
    const raising = !point.contested && point.claimant && point.held > 0;
    const progress = point.held / frontier.CAPTURE_TIME;
    const snap = capture?.side === point.owner ? Math.max(0, 1 - (capture.duration - capture.life + finishTime) / .43) : 0;
    if (point.type === 'plaza') drawKeepStandard(point, raising, progress, snap);
    else drawRegularPostStandard(point, raising, progress, snap);
    ctx.font = '600 13px "Microsoft YaHei", sans-serif';
    const label = point.contested && (!active || Math.hypot(active.x - point.x, active.y - point.y) < 286)
      ? `${point.name} · 争夺中` : point.name;
    const width = ctx.measureText(label).width + 14;
    ctx.fillStyle = '#533c27';
    ctx.fillRect(-width - 1, -34, width, 23);
    ctx.strokeStyle = '#8f6e42';
    ctx.strokeRect(-width, -33, width - 2, 21);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = point.contested ? '#f0ca7e' : '#f0dcb0';
    ctx.fillText(label, -width / 2 - 1, -22.5);
    ctx.restore();
  }

  function drawCaptureLabels(captures) {
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    for (const capture of captures.values()) {
      const remaining = capture.life - finishTime;
      if ((!spectatorMode && capture.side !== localSide()) || remaining <= 0) continue;
      const point = battle.frontier.points[capture.post];
      if (point.owner !== capture.side) continue;
      const { marker } = point;
      const age = capture.duration - remaining;
      if (onCamera(marker, 30)) {
        ctx.globalAlpha = Math.min(1, remaining / .32);
        const flagTop = point.type === 'plaza' ? LARGE_FLAGPOLE_TOP - 20 : -152;
        drawMapLabel(`${point.name}已拿下`, marker.x * sx + 15 * spriteScale, marker.y * sy + flagTop * spriteScale,
          sides[capture.side].color);
      }
      const depot = battle.arena.buildings.find(building => building.supplyPost === capture.post);
      if (depot && age >= .26 && !point.contested && !point.claimant && onCamera(depot, 30)) {
        const rise = reducedMotion ? 0 : Math.min(1, (age - .26) / .30) * 12;
        ctx.globalAlpha = Math.min(1, (age - .26) / .12, remaining / .32);
        drawMapLabel('开始供粮', depot.x * sx, depot.y * sy - 16 * spriteScale - rise, '#f4dda0');
      }
    }
    ctx.restore();
  }

  function drawFrontierGate(unit) {
    const color = sides[unit.side];
    const offset = stockadeOffset(unit);
    ctx.save();
    ctx.translate((unit.x + offset.x) * sx, (unit.y + offset.y) * sy);
    ctx.scale(spriteScale, spriteScale);
    const pass = unit.borderPass;
    const owned = pass && unit.side !== 'garrison' && unit.hp > 0;
    if (owned) drawCampModule('iron', campWallFrames.iron.bastion,
      pass.vertical ? -181 : 42, pass.vertical ? -122 : -246, 89, 122, sx / spriteScale, sy / spriteScale, 0, 0);
    const height = drawCampGate(unit, 0, 0, sx / spriteScale, sy / spriteScale);
    if (height || unit.hp <= 0) {
      if (unit.hp > 0) {
        if (unit.flash > 0) ellipse(ctx, 0, 5, 55, 10, '#f2bd7155');
        drawFrontierGateReadout(unit, color, -height - 10);
      }
      ctx.restore();
      return;
    }
    ellipse(ctx, 6, 5, 77, 19, '#201b1884');
    ctx.fillStyle = unit.flash > 0 ? '#bfa685' : '#8a7864';
    ctx.fillRect(-71, -48, 142, 55);
    ctx.fillStyle = '#5d4c40';
    ctx.fillRect(-24, -34, 48, 41);
    ctx.fillStyle = '#372a23';
    ctx.fillRect(-19, -30, 38, 37);
    for (const x of [-63, 63]) {
      ctx.fillStyle = '#75634f';
      ctx.fillRect(x - 13, -64, 26, 69);
      path(ctx, color.dark, [x - 22, -61], [x - 11, -71], [x, -77], [x + 11, -71], [x + 22, -61]);
    }
    path(ctx, color.dark, [-53, -48], [-30, -65], [-23, -76], [23, -76], [30, -65], [53, -48]);
    strokeSegment(-38, -56, 38, -56, color.color, 3);
    drawFrontierGateReadout(unit, color, -101);
    ctx.restore();
  }

  function drawCampGate(unit, x, y, scaleX, scaleY) {
    const camp = unit.building ?? unit.headquarters;
    const pass = unit.borderPass;
    if (!pass && unit.hp <= 0) {
      path(ctx, '#68594c', ...[[-69, 5], [-45, -16], [-29, -7], [-4, -21], [24, -12], [37, -22], [65, 4]]
        .map(([dx, dy]) => [x + dx * scaleX, y + dy * scaleY]));
      return 0;
    }
    if (!campGateArt.naturalWidth) return 0;
    const breached = unit.hp <= 0;
    const theme = camp?.theme ?? (pass.vertical ? 'vertical' : 'horizontal');
    const open = !breached && frontier.gateOpen(battle, unit);
    const pose = pass ? breached ? 'breached' : 'closed' : open ? 'open' : 'closed';
    const frame = campGateFrames[theme];
    const width = (camp?.width ?? (pass.vertical ? (breached ? 320 : 272) : (breached ? 138 : 200))) * scaleX;
    const height = (frame.height ?? (pass.vertical ? breached ? 99 : 238 : breached ? 288 : 320)) * scaleY;
    const bottom = y + gateFoot(unit) * scaleY;
    ctx.save();
    ctx.translate(x, bottom);
    if (camp && unit.facing < 0) ctx.scale(-1, 1);
    if (!breached) ellipse(ctx, 0, -12 * scaleY, width * .34, 22 * scaleY, '#29231a57');
    if (pass?.vertical && open) {
      // Leave the passage visible while keeping the tower and its piers above it.
      ctx.beginPath();
      ctx.rect(-width / 2 - 1, -height - 1, width + 2, height + 2);
      ctx.rect(-width * .15, -height * .34, width * .30, height * .33);
      ctx.clip('evenodd');
    }
    // Align the tower ridge to the rampart and face the side doorway toward the battlefield.
    ctx.drawImage(campGateArt, ...frame[pose], -width / 2, -height, width, height);
    if (pass && !pass.vertical && open) {
      // Shade the recessed doorway while retaining the painted sill and foreground stonework.
      const shadow = ctx.createLinearGradient(0, -height * .48, 0, -height * .11);
      shadow.addColorStop(0, '#191918');
      shadow.addColorStop(.72, '#302a21');
      shadow.addColorStop(1, '#665749');
      path(ctx, shadow, [.182 * width, -.404 * height], [.360 * width, -.532 * height],
        [.365 * width, -.243 * height], [.186 * width, -.108 * height]);
    }
    ctx.restore();
    return height + y - bottom;
  }

  function drawDoorwayTraffic(gate, units, active, hiddenLabels) {
    const camp = gate.building ?? gate.headquarters;
    if (!camp || !campGateArt.naturalWidth || !frontier.gateOpen(battle, gate)) return;
    const inside = units.filter(unit => unit.hp > 0 && !unit.structure && unit.side === gate.side &&
      (unit.x - gate.x) * gate.facing >= -20 && (unit.x - gate.x) * gate.facing < camp.width / 2 &&
      Math.abs(unit.y - gate.y) < camp.halfSpan - 19);
    if (!inside.length) return;
    const frame = campGateFrames[camp.theme];
    const offset = stockadeOffset(gate);
    const x = gate.x + offset.x;
    const top = gate.y + offset.y + gateFoot(gate) - frame.height;
    ctx.save();
    // Draw crossing feet and bodies through the opening after the stone piers have occluded them.
    path(ctx, 'transparent', ...[[.61, .64], [.83, .54], [.89, .57], [.89, .77], [.64, .92]]
      .map(([u, v]) => [(x + (u - .5) * camp.width * gate.facing) * sx, (top + v * frame.height) * sy]));
    ctx.clip();
    for (const unit of inside) {
      hiddenLabels.add(unit.index);
      drawUnit(unit, unit === active);
    }
    ctx.restore();
  }

  function drawFrontierGateReadout(unit, color, y) {
    ctx.fillStyle = '#2a241e';
    ctx.fillRect(-53, y, 106, 7);
    ctx.fillStyle = color.color;
    ctx.fillRect(-53, y, 106 * unit.hp / unit.maxHp, 7);
    ctx.fillStyle = '#f6e0b6';
    ctx.font = '600 15px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    const faction = unit.borderPass && unit.side !== 'garrison' ? battle.arena.camps.find(camp => camp.side === unit.side).name : '';
    ctx.fillText(unit.borderPass ? faction ? `${unit.profile.name} · ${faction}箭塔` : unit.profile.name
      : `${unit.profile.name} · 主寨`, 0, y - 9);
  }

  const frontierRock = object => object.type === 'boulder' || object.type === 'pass-rock';

  function gateFoot(unit) {
    const camp = unit.building ?? unit.headquarters;
    if (camp) {
      if (unit.hp <= 0) return 0;
      const frame = campGateFrames[camp.theme];
      // The painted open sill sits at 81–82% of its cel height.
      // Align that sill to the east-west centerline used by troops; keep the closed cel unchanged.
      return frontier.gateOpen(battle, unit) ? frame.height * (camp.theme === 'iron' ? .18 : .19) : frame.foot;
    }
    if (unit.borderPass.vertical) return 43;
    return unit.hp > 0 ? 118 : 135;
  }

  function byFrontierFoot(a, b) {
    const foot = object => object.footY ?? object.y + (frontierRock(object) ? object.radius * .82
      : object.structure ? gateFoot(object) : (object.depth ?? 0) / 2);
    return foot(a) - foot(b);
  }

  function drawFrontierBoulder({ x, y, radius }, scaleX = sx, scaleY = sy, offsetX = 0, offsetY = 0) {
    ctx.save();
    ctx.translate(x * scaleX + offsetX, y * scaleY + offsetY);
    ctx.scale(scaleX, scaleY);
    const width = radius * 2.25;
    const bottom = radius * .82;
    ellipse(ctx, radius * .16, radius * .16, radius * 1.03, radius * .79, '#29241f43');
    if (frontierBoulderArt.naturalWidth) {
      const height = width * frontierBoulderArt.naturalHeight / frontierBoulderArt.naturalWidth;
      ctx.drawImage(frontierBoulderArt, -width / 2, bottom - height, width, height);
    } else {
      ctx.scale(radius, radius);
      path(ctx, '#625a4f', [-1.05, .48], [-.78, -.38], [-.38, -.76], [.42, -.63], [.96, -.08], [1.05, .53], [.65, .80], [-.66, .82]);
      path(ctx, '#918577', [-.78, -.38], [-.38, -.76], [.42, -.63], [.74, -.31], [.18, -.16], [-.45, -.19]);
      path(ctx, '#50493f', [.74, -.31], [.96, -.08], [1.05, .53], [.65, .80], [.18, .70], [.18, -.16]);
    }
    ctx.restore();
  }

  function frontierHorses() {
    const { horses, horse } = battle.frontier;
    return horses ? Object.values(horses) : [horse];
  }

  function drawWarhorseReadout(horse, x, y, canMount = false) {
    const color = sides[horse.side].color;
    const width = Math.max(42, 66 * spriteScale);
    const label = (canMount ? 'E 上马 · ' : '战马 ') + horse.hp + '/' + horse.maxHp;
    drawMapLabel(label, x, y - 9, color);
    ctx.fillStyle = '#211916';
    ctx.fillRect(x - width / 2, y, width, 5);
    ctx.fillStyle = color;
    ctx.fillRect(x - width / 2, y, width * horse.hp / horse.maxHp, 4);
  }

  function drawParkedHorse(horse) {
    const x = horse.x * sx;
    const y = horse.y * sy;
    const scale = spriteScale * COMMANDER_SCALE;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(horse.facing * scale, scale);
    if (horse.hp === 0) {
      const fall = Math.min(1, (battle.time + finishTime - horse.fallenAt) / .8);
      ctx.globalAlpha = 1 - fall;
      ctx.rotate(reducedMotion ? 0 : -.9 * Math.min(1, fall * 3));
    }
    globalThis.SkirmishHorse.draw(ctx);
    ctx.restore();
    if (horse.hp === 0) return;
    const nearby = (!horse.side || horse.side === localSide()) && rules.canMount(battle);
    if (horse.type === 'warhorse') drawWarhorseReadout(horse, x, y - 129 * scale, nearby);
    else drawMapLabel(nearby ? 'E 上马' : '坐骑', x, y - 140 * scale, '#f8dfa2');
  }

  function frontierMapLayout(full) {
    const { width, height } = battle.arena;
    const overviewTop = spectatorMode ? 32 : 44;
    const overviewBottom = spectatorMode ? 56 : 18;
    const overviewHeight = viewHeight - overviewTop - overviewBottom;
    const mapWidth = full ? Math.min(viewWidth - 32, overviewHeight * width / height)
      : Math.min(171, viewWidth * .34, viewHeight * .30 * width / height);
    const mapHeight = mapWidth * height / width;
    const x = full ? (viewWidth - mapWidth) / 2 : viewWidth - mapWidth - 14;
    const y = full ? overviewTop + (overviewHeight - mapHeight) / 2 : viewHeight - mapHeight - 14;
    const inset = full ? 0 : 7;
    const scale = (mapHeight - 2 * inset) / height;
    return { x, y, mapWidth, mapHeight, scale, insetX: (mapWidth - width * scale) / 2, insetY: inset };
  }

  function drawFrontierMap(active, full, captures) {
    const { field, roads, camps, buildings, obstacles } = battle.arena;
    const { x, y, mapWidth, mapHeight, scale, insetX, insetY } = frontierMapLayout(full);
    const px = worldX => insetX + worldX * scale;
    const py = worldY => insetY + worldY * scale;
    ctx.save();
    if (full) {
      ctx.fillStyle = '#1c211c';
      ctx.fillRect(0, 0, viewWidth, viewHeight);
      ctx.font = '600 16px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#f6e4c1';
      ctx.textAlign = 'center';
      ctx.fillText(spectatorMode ? '雁回关全图 · 点击跳转并继续观战' : lan ? '雁回关全图 · 战斗继续' : '雁回关全图 · 战斗暂停', viewWidth / 2, 25);
    }
    ctx.translate(x, y);
    ctx.fillStyle = '#201a21eb';
    ctx.fillRect(0, 0, mapWidth, mapHeight);
    ctx.strokeStyle = '#aa927578';
    ctx.lineWidth = 1;
    ctx.strokeRect(.5, .5, mapWidth - 1, mapHeight - 1);
    if (full) {
      ctx.drawImage(landscape, 0, 0, mapWidth, mapHeight);
      drawFrontierVerge(scale, scale, px(0), py(0), true);
      for (const { x, y, name } of obstacles) {
        if (name) drawMapLabel(name, px(x), py(y) + 5, '#e5d1a8');
      }
      const gates = battle.frontier.collisionGates;
      const boulders = obstacles.filter(frontierRock);
      for (const item of [...buildings, ...economyBuildings, ...gates, ...boulders].sort(byFrontierFoot)) {
        if (frontierRock(item)) drawFrontierBoulder(item, scale, scale, px(0), py(0));
        else if (item.kind) drawFrontierBuilding(item, scale, scale, px(0), py(0));
        else drawCampGate(item, px(item.x), py(item.y), scale, scale);
      }
    } else {
      path(ctx, '#b39160', ...field.outline.map(([worldX, worldY]) => [px(worldX), py(worldY)]));
      for (const zone of battle.frontier.wildZones) {
        path(ctx, zone.soil, ...zone.outline.map(([worldX, worldY]) => [px(worldX), py(worldY)]));
      }
      for (const obstacle of obstacles) {
        if (obstacle.type !== 'boulder') ellipse(ctx, px(obstacle.x), py(obstacle.y),
          obstacle.radius * scale, obstacle.radius * scale * .78, frontierRock(obstacle) || obstacle.type === 'ridge' ? '#736955' : '#32494b');
      }
      for (const { a, b } of roads) strokeSegment(px(a.x), py(a.y), px(b.x), py(b.y), '#c5a674', 1.5);
      for (const { a, b, side, id } of battle.arena.campWalls) {
        if (battle.frontier.walls[id]?.hp > 0) strokeSegment(px(a.x), py(a.y), px(b.x), py(b.y), sides[side].color, .85);
      }
    }
    ctx.fillStyle = '#d4bb8c18';
    ctx.fillRect(px(cameraX), py(cameraY), WIDTH * scale, cameraHeight * scale);
    ctx.strokeStyle = '#ded1a28a';
    ctx.strokeRect(px(cameraX), py(cameraY), WIDTH * scale, cameraHeight * scale);
    if (full) for (const zone of battle.frontier.wildZones) {
      drawMapLabel(zone.name, px((zone.extent.left + zone.extent.right) / 2), py(zone.extent.top) + 4, '#eddeb7');
    }
    for (const den of battle.frontier.wildDens) {
      const beast = battle.units[den.beast];
      const { color, name } = ecology.BEASTS[den.key];
      const x = px(den.center.x);
      const y = py(den.center.y);
      const r = full ? 5 : 2.2;
      ctx.save();
      ctx.globalAlpha = beast.hp > 0 ? 1 : .42;
      path(ctx, color, [x, y - r], [x + r, y], [x, y + r], [x - r, y]);
      ctx.restore();
      if (full) {
        const respawn = Math.max(0, Math.ceil(den.respawnAt - battle.time));
        drawMapLabel(beast.hp > 0 ? name : `${name} ${respawn}秒`, x, y + 17, color);
      }
    }
    for (const building of economyBuildings) {
      const x = px(building.x);
      const y = py(building.y);
      const r = full ? 3 : 1.2;
      const color = sides[building.side].color;
      path(ctx, color, [x-r, y+r], [x-r, y], [x, y-r], [x+r, y], [x+r, y+r]);
      if (full) drawMapLabel(building.name, x, y + 12, color);
    }
    for (const point of battle.frontier.points) {
      if (point.inactive) continue;
      const size = (point.type === 'plaza' ? 7 : 5) + (full ? 3 : 0);
      const flagX = px(point.x);
      const flagY = py(point.y);
      const capture = captures.get(point.name);
      if (capture?.side === point.owner && (spectatorMode || point.owner === localSide())) {
        const age = (capture.duration - capture.life + finishTime) / .60;
        if (age < 1) {
          const radius = size * (reducedMotion ? .9 : .75 + age * .8);
          ctx.strokeStyle = postColor(point);
          ctx.globalAlpha = 1 - age;
          ctx.strokeRect(flagX - radius, flagY - size / 2 - radius, radius * 2, radius * 2);
          ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = point.contested ? '#f4d28e' : '#6a5942';
      ctx.fillRect(flagX - size / 2 - 1, flagY - size, 1.5, size * 1.25);
      path(ctx, postColor(point), [flagX - size / 2, flagY - size], [flagX + size * .70, flagY - size * .8],
        [flagX + size * .43, flagY - size * .58], [flagX + size * .66, flagY - size * .34],
        [flagX - size / 2, flagY - size * .45]);
      if (full) drawMapLabel(point.name, flagX, flagY - 21, postColor(point));
      if (active?.medicine && active.hp > 0 && frontier.medicineAvailable(battle, point, active.side)) {
        drawAidIcon(flagX + (full ? 13 : 6), flagY + (full ? 8 : 3), full ? 8 : 4, true);
      }
    }
    for (const camp of camps) {
      const gate = battle.units[battle.frontier.armies[camp.side].gate];
      const color = gate.hp > 0 ? sides[camp.side].color : '#816f5a';
      ellipse(ctx, px(camp.x), py(camp.y), full ? 7 : 4, full ? 7 : 4, color);
      if (full) drawMapLabel(`${camp.name} ${Math.ceil(gate.hp / gate.maxHp * 100)}%`, px(camp.x), py(camp.y) - 14, color);
    }
    for (const pass of battle.frontier.borderPasses) {
      const x = px(pass.x);
      const y = py(pass.y);
      if (pass.gate.hp <= 0) continue;
      const color = pass.owner ? sides[pass.owner].color : '#f2d395';
      const radius = full ? 5 : 3;
      ctx.fillStyle = color;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      if (full) drawMapLabel(pass.owner ? `${pass.name} · 箭塔` : pass.name, x, y + 19, color);
    }
    if (full && active?.medicine && active.hp > 0) {
      const station = frontier.commanderAidStation(active);
      drawAidIcon(px(station.x), py(station.y), 8, true);
    }
    for (const unit of battle.units) {
      if (unit.hp <= 0 || unit.structure || unit.neutral || unit === active) continue;
      ctx.fillStyle = sides[unit.side].color;
      const size = full ? 4 : 2.5;
      if (ecology.isEngine(unit)) {
        const x = px(unit.x);
        const y = py(unit.y);
        const r = size * 1.5;
        ctx.fillRect(x - r, y - size / 2, 2 * r, size);
        path(ctx, sides[unit.side].color, [x-r,y], [x,y-r], [x+r,y]);
        if (full) drawMapLabel(unit.profile.name, x, y + 13, sides[unit.side].color);
      } else if (unit.cavalryRun) {
        const x = px(unit.x);
        const y = py(unit.y);
        const radius = size * (unit.index === cavalryFollow ? 2 : 1.4);
        path(ctx, sides[unit.side].color, [x, y - radius], [x + radius, y], [x, y + radius], [x - radius, y]);
      } else ctx.fillRect(px(unit.x) - size / 2, py(unit.y) - size / 2, size, size);
    }
    if (!spectatorMode) for (const horse of frontierHorses()) {
      if (horse.hp === 0 || (horse.rider !== null && !horse.side)) continue;
      const position = battle.units[horse.rider] ?? horse;
      const x = px(position.x);
      const y = py(position.y) + (horse.rider === null ? 0 : 4);
      const color = horse.side ? sides[horse.side].color : '#dbaf70';
      ellipse(ctx, x, y, full ? 4 : 2.2, full ? 4 : 2.2, color);
      if (full && horse.rider === null) {
        const label = horse.side ? '战马 ' + horse.hp + '/' + horse.maxHp : '坐骑';
        drawMapLabel(label, x, y + 19, color);
      }
    }
    if (active?.hp > 0) ellipse(ctx, px(active.x), py(active.y), 3.5, 3.5, '#fff0ae');
    ctx.restore();
  }

  function drawMapLabel(label, x, y, color) {
    ctx.font = '600 13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    const width = ctx.measureText(label).width + 10;
    ctx.fillStyle = '#27261fdf';
    ctx.fillRect(x - width / 2, y - 12, width, 17);
    ctx.fillStyle = color;
    ctx.fillText(label, x, y);
  }

  function drawEcologyAura(unit, labelHeight) {
    const army = unit.frontierArmy;
    if (!army || unit.hp <= 0 || unit.structure) return;
    const buffs = Object.keys(army.beastBuffs);
    const revival = (unit.reviveProtectedUntil ?? 0) > battle.time;
    const x = unit.x * sx;
    const y = unit.y * sy;
    if (frontier.terrainSpeedScale(unit) < 1) ellipse(ctx, x, y + 4, 20 * spriteScale, 5 * spriteScale, '#56604875');
    if (buffs.length || revival || unit.heartGuardUntil) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(x, y + 4, 28 * spriteScale, 8 * spriteScale, 0, 0, Math.PI * 2);
      ctx.strokeStyle = revival ? '#ffe9a0' : unit.heartGuardUntil ? '#c6bce4' : sides[unit.side].color;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = revival ? 11 : 4;
      ctx.globalAlpha = revival ? .94 : .48;
      ctx.lineWidth = revival ? 2.6 : 1.4;
      ctx.stroke();
      ctx.restore();
    }
    if (unit.outfit?.meal && unit.index % 2 === 0) {
      const phase = reducedMotion ? .45 : (battle.time * .8 + unit.index * .17) % 1;
      ellipse(ctx, x + (10 + phase * 6) * spriteScale, y - (36 + phase * 22) * spriteScale,
        (4 + phase * 4) * spriteScale, (2 + phase * 2) * spriteScale, `rgba(245,210,152,${.3 * (1 - phase)})`);
    }
    if (unit.reviveToken) {
      const iconY = y - ((labelHeight ?? 100) + 31) * spriteScale;
      if (!ecologyView.icon(ctx, 'buff_revival', x, iconY, 16)) {
        path(ctx, '#e8bd67', [x, iconY - 5], [x + 4, iconY], [x, iconY + 5], [x - 4, iconY]);
      }
    }
    drawOutfitEffects(unit, x, y);
  }

  function drawEliteGround(unit) {
    const level = ecology.outfittingCount(unit);
    if (!level || unit.hp <= 0) return;
    const scale = spriteScale * eliteScale(unit);
    const spin = reducedMotion ? .8 : battle.time * 1.9 + unit.index * .7;
    ctx.save();
    ctx.translate(unit.x * sx, unit.y * sy + 4);
    ctx.scale(scale, scale);
    ellipse(ctx, 0, 0, 33 + level * 4, 11, '#d1a75123');
    ctx.strokeStyle = ['#cfb287', '#eec36b', '#ffe28b'][level - 1];
    ctx.lineWidth = level === 3 ? 2.7 : 1.6;
    for (let ring = 0; ring < level; ring++) {
      const start = spin * (ring === 1 ? -1 : 1) + ring * 2.1;
      ctx.beginPath();
      const width = 33 + ring * 7;
      const depth = 9 + ring * 2.8;
      ctx.ellipse(0, 0, width, depth, 0, start, start + Math.PI * 1.55);
      ctx.stroke();
      if (level >= 2) {
        const x = width * Math.cos(start);
        const y = depth * Math.sin(start);
        path(ctx, '#ffdf96', [x - 4, y], [x, y - 3], [x + 4, y], [x, y + 3]);
      }
    }
    ctx.restore();
  }

  function drawOutfitEffects(unit, x, y) {
    const { weapon, armor } = unit.outfit ?? {};
    const ward = unit.heartGuardUntil > battle.time;
    const action = unit.action;
    const light = armor === 'light' && unit.moving && !reducedMotion;
    if (!(weapon && action) && !light && !ward) return;
    const scale = spriteScale * eliteScale(unit);
    const height = unit.cavalryRun ? 1.35 : 1;
    ctx.save();
    ctx.translate(x, y - rules.airHeight(unit.reaction) * spriteScale);
    ctx.scale(scale * (action?.facing ?? unit.facing), scale);
    if (light) {
      for (let i = 1; i <= 3; i++) {
        const offset = i * 14 + (battle.time * 37 % 14);
        ellipse(ctx, -offset, -36 * height + i * 7, 19, 9, `rgba(133,218,190,${.26 - i * .05})`);
      }
    }
    if (weapon && action && (action.kind === 'attack' || action.kind === 'skill')) {
      const stacks = unit.edgeStacks ?? 0;
      const shade = { blade: '#ffb457', blood: '#e75e66', pierce: '#92e5d9' }[weapon];
      const pulse = reducedMotion ? 1 : .65 + .35 * Math.sin(battle.time * 18) ** 2;
      ctx.globalAlpha = action.hit ? .93 : .58;
      ctx.lineCap = 'round';
      ctx.strokeStyle = shade;
      ctx.lineWidth = (weapon === 'blade' ? 3 + stacks * .8 : 3.7) * pulse;
      const reach = unit.profile.weapon === 'spear' ? 96 : 77;
      const bow = unit.profile.weapon === 'bow';
      const guardY = -59 * height;
      ctx.beginPath();
      ctx.moveTo(23, guardY + (bow ? 2 : 13));
      ctx.quadraticCurveTo(reach * .66, guardY + (bow ? 8 : 19), reach, guardY - (bow ? 0 : 16));
      ctx.stroke();
      ctx.strokeStyle = weapon === 'blood' ? '#ffada3' : '#fff3c3';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      if (weapon === 'blade' && stacks) {
        for (let i = 0; i < stacks; i++) {
          const px = reach - 9 - i * 11;
          const py = guardY + Math.sin(pulse * 4 + i) * 9;
          ellipse(ctx, px, py, 2.5, 1.8, i % 2 ? '#fff0a3' : shade);
        }
      }
      ctx.globalAlpha = 1;
    }
    if (ward) {
      const center = -52 * height;
      const shield = ctx.createRadialGradient(-14, center - 18, 3, 0, center, 68);
      shield.addColorStop(0, '#bfa2eb17');
      shield.addColorStop(.8, '#9875dc36');
      shield.addColorStop(1, '#e9ca7a97');
      ellipse(ctx, 0, center, 36 * height, 53 * height, shield);
      ctx.beginPath();
      ctx.ellipse(0, center, 36 * height, 53 * height, 0, -Math.PI * .78, Math.PI * .70);
      ctx.strokeStyle = '#d4aeefba';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  function residentWorkers(visibleBuildings) {
    return visibleBuildings.flatMap(building => {
      const key = building.ecologyKey;
      if (key !== 'smith' && key !== 'kitchen') return [];
      const army = battle.frontier.armies[building.side];
      if (!(battle.units[army.gate]?.hp > 0)) return [];
      const smith = key === 'smith';
      const station = (smith ? building.smithStations : building.cookStations)?.[0];
      if (!station) return [];
      const head = army[smith ? 'smithQueue' : 'kitchenQueue'][0];
      const working = head?.reserved && !ecology.orderBlock(battle, building.side, head);
      const facing = battle.arena.camps.find(camp => camp.side === building.side).facing;
      return [{ ...station, side: building.side, facing, resident: true, special: smith ? 'smith' : 'cook',
        workOrder: working ? ecology.WORK_ORDERS[head.key] : null, workLeft: working ? head.workLeft : 0 }];
    });
  }

  function draw() {
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const captures = frontierMode
      ? new Map(battle.effects.filter(effect => effect.cue === 'capture').map(effect => [effect.name, effect])) : null;
    if (showOverview) {
      drawFrontierMap(rules.player(battle), true, captures);
      return;
    }
    ctx.save();
    if (shakeTime > 0 && !reducedMotion) {
      const force = shake * (shakeTime / SHAKE_DURATION);
      const elapsed = SHAKE_DURATION - shakeTime;
      const along = Math.cos(elapsed * 92) * force;
      const across = Math.sin(elapsed * 78) * force * .24;
      const dx = shakeX * along - shakeY * across;
      const dy = shakeY * along + shakeX * across;
      extendLandscapeEdges(dx, dy);
      ctx.translate(dx, dy);
    }
    ctx.drawImage(landscape, cameraX * landScale, cameraY * landScale, cameraWidth * landScale, cameraHeight * landScale, 0, 0, viewWidth, viewHeight);
    ctx.translate(-cameraX * sx, -cameraY * sy);
    if (drillMode) drawDrillLines();
    if (frontierMode) {
      drawFrontierVerge(sx, sy);
      if (cavalryTest) drawCavalryRoute();
      for (const den of battle.frontier.wildDens) {
        if (!onCamera(den.center, 320)) continue;
        const x = den.center.x * sx;
        const y = den.center.y * sy;
        const sleeping = battle.units[den.beast].hp <= 0;
        ecologyView.den(ctx, den, battle.time, x, y, sx, sy, sleeping);
        if (sleeping) drawMapLabel(`重生 ${Math.max(0, Math.ceil(den.respawnAt - battle.time))} 秒`, x, y + 39 * sy, ecology.BEASTS[den.key].color);
      }
      for (const stone of battle.frontier.stones) {
        if (onCamera(stone, 220)) ecologyView.shot(ctx, stone, battle.time, sx, sy, true, reducedMotion);
      }
    }
    const active = battle.aiDuel ? null : rules.player(battle);
    if (active) drawMedicineStations(active);
    const units = frontierMode ? battle.units.filter(unit => !unit.campWall && onCamera(unit, unit.structure ? 480 : 265)) : [...battle.units];
    const ordered = units.sort((a, b) => a.y - b.y);
    for (const unit of ordered) {
      const action = unit.action;
      if (action?.charge) {
        if (action.left > action.rush) {
          drawWarning(unit, rules.area(unit), 1 - (action.left - action.rush) / action.windup);
        }
      } else if (action?.kind === 'skill' && unit.profile.ironCoat && !action.hit) {
        globalThis.SkirmishIron.drawShockGround(ctx, unit, rules.area(unit).range, 1 - action.left / action.windup,
          { sx, sy, scale: spriteScale * COMMANDER_SCALE, reduced: reducedMotion }, true);
      } else if (action && !action.hit && (action.kind === 'skill' || action.kind === 'volley')) {
        drawWarning(unit, rules.area(unit), Math.max(0, Math.min(1, 1 - action.left / action.windup)));
      }
    }
    for (const effect of battle.effects) {
      if (effect.type === 'cue' && effect.cue === 'banner' && (!frontierMode || onCamera(effect, effect.radius))) drawBannerPulse(effect);
      if (effect.type === 'impact' && effect.shape.type !== 'shield_bash' && !isBowSkillArrow(effect) &&
          (!frontierMode || onCamera(effect, 370))) drawImpact(effect);
      if (effect.type === 'move-order' && (spectatorMode || effect.side === localSide())) drawMovementArrow(effect);
      if (effect.type === 'relic-resonance' && onCamera(effect, 80)) drawRelicResonance(effect);
    }
    const labelHeights = [];
    const hiddenLabels = new Set();
    const visibleBuildings = frontierMode ? [...battle.arena.buildings, ...economyBuildings].filter(building => onCamera(building, 480)) : [];
    const visibleBoulders = frontierMode ? battle.arena.obstacles.filter(obstacle =>
      frontierRock(obstacle) && onCamera(obstacle, 200)) : [];
    const visibleFlags = frontierMode ? battle.frontier.points.filter(point => !point.inactive && onCamera(point.marker,
      point.type === 'plaza' ? Math.max(170, -LARGE_FLAGPOLE_TOP * spriteScale / sy) : 170))
      .map(point => ({ ...point.marker, capturePost: point })) : [];
    const scenery = frontierMode ? [...ordered, ...visibleBuildings, ...visibleBoulders, ...visibleFlags,
      ...residentWorkers(visibleBuildings)] : ordered;
    if (frontierMode && !spectatorMode) for (const horse of frontierHorses()) {
      const visible = horse.hp !== 0 || battle.time + finishTime - horse.fallenAt < .8;
      if (visible && horse.rider === null && onCamera(horse, 200)) scenery.push(horse);
    }
    if (frontierMode) scenery.sort(byFrontierFoot);
    for (const unit of scenery) {
      if (unit.capturePost) {
        drawPostFlag(unit.capturePost, active, captures.get(unit.capturePost.name));
        continue;
      }
      if (unit.type === 'warhorse' || unit === battle.frontier?.horse) {
        drawParkedHorse(unit);
        continue;
      }
      if (frontierRock(unit)) {
        drawFrontierBoulder(unit);
        continue;
      }
      if (unit.resident) {
        ecologyView.drawUnit(ctx, unit, battle.time, unit.x * sx, unit.y * sy, spriteScale, sides[unit.side].cloth, reducedMotion);
        continue;
      }
      if (unit.kind) {
        drawFrontierBuilding(unit);
        continue;
      }
      if (unit.structure) {
        drawFrontierGate(unit);
        drawDoorwayTraffic(unit, ordered, active, hiddenLabels);
        continue;
      }
      if (unit.hp <= 0 && (frontierMode || (commanderMode && unit.side === 'enemy') ||
          ((trainingMode === 'duel' || drillMode) && unit.reaction?.tumble))) {
        const impact = battle.effects.findLast(e => e.type === 'impact' && e.contacts.some(c => c.target === unit.index));
        if (!impact) continue;
        const contact = impact.contacts.find(c => c.target === unit.index);
        const t = Math.min(1, 1 - (impact.life - finishTime) / impact.duration);
        const slam = impact.shape.slam;
        ctx.save();
        const sweep = impact.shape.type === 'commander_sweep';
        const launch = (!contact.guarded || sweep) && impact.shape.lift;
        const wave = impact.shape.type === 'commander_wave';
        let lift = 0;
        if (!reducedMotion) {
          lift = slam ? rules.airHeight(unit.reaction, t * impact.duration)
            : wave ? 0 : Math.sin(Math.PI * t) * (launch || 25) * (sweep && contact.guarded ? .55 : 1);
        }
        ctx.translate(unit.x * sx, unit.y * sy);
        const travel = sweep ? (contact.guarded ? 88 : 162) * t * (2 - t)
          : launch && (impact.shape.finisher || impact.shape.type === 'charge') ? 105 * t * (2 - t) : 45 * t;
        ctx.translate(contact.dx * travel * sx, contact.dy * travel * sy - lift * spriteScale);
        ctx.rotate(reducedMotion ? 0 : contact.dx * t * .65);
        ctx.globalAlpha = 1 - t;
        drawUnit({ ...unit, x: 0, y: 0, hp: 1, falling: true, action: null,
          reaction: launch || slam ? null : unit.reaction }, false, 1 - t);
        ctx.restore();
      } else {
        if (frontierMode) drawEliteGround(unit);
        if (strategistView() && selectedSquad.has(unit) && unit.hp > 0) {
          ellipse(ctx, unit.x * sx, unit.y * sy + 4 * spriteScale, 33 * spriteScale, 10 * spriteScale, '#7cfcae');
          ellipse(ctx, unit.x * sx, unit.y * sy + 4 * spriteScale, 29 * spriteScale, 7 * spriteScale, '#344d36');
        }
        labelHeights[unit.index] = drawUnit(unit, unit === active);
        if (frontierMode) {
          drawEcologyAura(unit, labelHeights[unit.index]);
          drawTacticalEffects(unit, labelHeights[unit.index]);
        }
      }
    }
    for (const stone of battle.frontier?.stones ?? []) ecologyView.shot(ctx, stone, battle.time, sx, sy, false, reducedMotion);
    for (const arrow of battle.arrows ?? []) {
      if (!frontierMode || onCamera(arrow, isBowSkillArrow(arrow) ? 220 : 160)) drawFlyingArrow(arrow);
    }
    for (const wave of battle.waves) if (!frontierMode || onCamera(wave, 170)) drawFlyingWave(wave);
    for (const effect of battle.effects) {
      if (effect.type === 'cue' && effect.launch && (!frontierMode || onCamera(effect, 160))) {
        const height = (bowCommanderSprite.arrowHeight(effect) + effect.elevation) * COMMANDER_SCALE;
        drawPiercingArrowBurst(effect.launch, effect, height, Math.max(0, (effect.life - finishTime) / effect.duration));
      } else if (effect.type === 'impact' && (effect.shape.type === 'shield_bash' || isBowSkillArrow(effect)) &&
          (!frontierMode || onCamera(effect, 160))) drawImpact(effect);
    }
    for (const effect of battle.effects) {
      if (effect.type !== 'impact' || effect.weapon !== 'fist' ||
          (frontierMode && !onCamera(effect, 200))) continue;
      const age = effect.duration - effect.life + finishTime;
      if (age < effect.duration) globalThis.SkirmishIron.drawPunchWind(ctx, effect, age,
        { sx, sy, scale: spriteScale * COMMANDER_SCALE, reduced: reducedMotion });
    }
    const labels = [];
    const ironPractice = trainingMode === 'dummy' && active?.profile.ironCoat;
    if (active?.hp > 0 && !hiddenLabels.has(active.index)) drawLabel(active, true, labels, labelHeights[active.index]);
    for (const unit of ordered) {
      if (unit === active || unit.hp <= 0 || unit.structure || hiddenLabels.has(unit.index)) continue;
      if (drillMode && unit.index !== 6) continue;
      if (unit.cavalryRun) {
        const armyName = battle.arena.camps.find(camp => camp.side === unit.side).name;
        const label = `${armyName[0]}骑 · ${cavalryStage(unit.cavalryRun)}`;
        const x = unit.x * sx;
        const y = unit.y * sy - (labelHeights[unit.index] || 140) * spriteScale;
        const color = sides[unit.side].color;
        drawMapLabel(label, x, y - 12, color);
        ctx.fillStyle = '#39282a';
        ctx.fillRect(x - 15, y, 30, 3);
        ctx.fillStyle = color;
        ctx.fillRect(x - 15, y, 30 * unit.hp / unit.maxHp, 3);
        drawEliteStars(x + 19, y + 1, ecology.outfittingCount(unit));
      } else if (commanderMode && unit.profile.role !== 'commander' && !unit.neutral && !unit.special) {
        const x = unit.x * sx - 19 * spriteScale;
        const y = unit.y * sy - (labelHeights[unit.index] || 99) * spriteScale;
        ctx.fillStyle = '#39282a';
        ctx.fillRect(x, y, 38 * spriteScale, 3);
        ctx.fillStyle = frontierMode ? sides[unit.side].color : '#ee9d88';
        ctx.fillRect(x, y, 38 * spriteScale * unit.hp / unit.maxHp, 3);
        drawEliteStars(x + 38 * spriteScale + 6, y + 1, ecology.outfittingCount(unit));
      } else {
        const height = ironPractice && unit.dummy ? labelHeights[active.index] : labelHeights[unit.index];
        drawLabel(unit, false, labels, height);
      }
    }
    ctx.textAlign = 'center';
    ctx.font = '700 17px system-ui, sans-serif';
    for (const effect of battle.effects) {
      const remaining = effect.life - finishTime;
      if (effect.type !== 'number' || remaining <= 0 || (frontierMode && !onCamera(effect, 155))) continue;
      ctx.globalAlpha = Math.min(1, remaining / .32);
      ctx.fillStyle = effect.color;
      const amount = effect.text ?? (effect.amount > 0 ? `+${Math.round(effect.amount)}` : String(Math.round(effect.amount)));
      const rise = reducedMotion ? 0 : 28 * (1 - remaining / effect.duration);
      const x = effect.x * sx;
      const y = stackLabel(labels, x, effect.y * sy - (ironPractice ? 164 : 120) * spriteScale - rise,
        ctx.measureText(amount).width + 8, 15, 4);
      ctx.fillText(amount, x, y);
    }
    ctx.globalAlpha = 1;
    if (frontierMode) for (const effect of battle.effects) {
      if (!effect.cavalryOutcome || !onCamera(effect, 120)) continue;
      const labels = { broken: '冲散', braced: '架枪截停', shielded: '盾阵减速', short: '助跑受阻' };
      drawMapLabel(labels[effect.cavalryOutcome], effect.x * sx, effect.y * sy - 52, '#f9dfa6');
    }
    if (frontierMode) {
      drawCaptureLabels(captures);
      for (const effect of battle.effects) {
        if (effect.cue === 'border-capture' && onCamera(effect, 420)) {
          drawMapLabel(`${effect.name} · 夺关`, effect.x * sx, effect.y * sy - 200 * spriteScale, sides[effect.side].color);
        }
      }
    }
    ctx.restore();
    if (selectionDrag && !selectionDrag.map && strategistView()) {
      const { x, y, width, height } = selectionBounds(selectionDrag);
      ctx.strokeStyle = '#a0f7a1';
      ctx.fillStyle = '#97f99126';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, y, width, height);
      ctx.strokeRect(x, y, width, height);
    }
    if (frontierMode) drawFrontierMap(active, false, captures);
  }

  function drawMovementArrow(effect) {
    const x = effect.x * sx;
    const y = effect.y * sy;
    const angle = Math.atan2((effect.y - effect.fromY) * sy, (effect.x - effect.fromX) * sx);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = Math.min(1, effect.life / .45);
    path(ctx, effect.target ? '#f3aa7c' : '#b2f0a4', [18, 0], [0, -11], [0, -5], [-27, -5], [-27, 5], [0, 5], [0, 11]);
    ctx.restore();
  }

  function drawRelicResonance({ x, y, life, duration, radius, color }) {
    const fading = Math.max(0, life / duration);
    const expansion = reducedMotion ? 1 : .45 + .55 * (1 - fading);
    ctx.save();
    ctx.globalAlpha = fading * .75;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(x * sx, y * sy, radius * sx * expansion, radius * sy * expansion, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawTacticalEffects(unit, labelHeight) {
    const stance = STANCES[unit.battleStance];
    const x = unit.x * sx;
    const y = unit.y * sy;
    if (unit.advanceUntil > battle.time) {
      ctx.save();
      ctx.translate(x, y + 4 * spriteScale);
      ctx.scale(spriteScale, spriteScale);
      ctx.rotate(Math.atan2(unit.dy * sy, unit.dx * sx));
      ctx.globalAlpha = .70;
      for (const n of [-8, 0, 8]) strokeSegment(-39 - Math.abs(n), n, -17, n, '#dceeb2', 1.7);
      ctx.restore();
    }
    if (!stance || (unit !== rules.player(battle) && !selectedSquad.has(unit) && !unit.squadTactic && unit.index % 3 !== 0)) return;
    const px = x - 21 * spriteScale;
    const py = y - ((labelHeight ?? 100) + 2) * spriteScale;
    const size = Math.max(7, 10 * spriteScale);
    path(ctx, '#221d18e8', [px, py - size], [px + size, py], [px, py + size], [px - size, py]);
    ctx.save();
    ctx.fillStyle = stance.color;
    ctx.font = `700 ${Math.max(9, 11 * spriteScale)}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stance.mark, px, py);
    ctx.restore();
  }

  function createCard(unit) {
    const ally = unit.side === 'ally';
    const selectable = ally && !trainingMode;
    const card = document.createElement(selectable ? 'button' : 'div');
    card.className = 'skirmish-card';
    card.setAttribute('data-weapon', unit.profile.weapon);
    if (selectable) {
      card.type = 'button';
      card.addEventListener('click', () => rules.select(battle, unit.index));
    }
    const top = document.createElement('span');
    top.className = 'skirmish-card-top';
    const name = document.createElement('b');
    const weapon = document.createElement('span');
    weapon.className = 'weapon-badge';
    weapon.setAttribute('aria-hidden', 'true');
    weapon.textContent = unit.dummy ? '靶' : unit.profile.role === 'cavalry' ? '骑' : WEAPON_BADGE[unit.profile.weapon];
    name.append(weapon, unit.profile.name);
    top.append(name);
    if (selectable) {
      const key = document.createElement('kbd');
      key.textContent = String(unit.index + 1);
      top.append(key);
    }
    const meta = document.createElement('span');
    meta.className = 'skirmish-card-meta';
    const skillName = document.createElement('span');
    skillName.textContent = unit.dummy ? '击倒后恢复满血' : unit.profile.skill.name;
    const cooldown = document.createElement('span');
    cooldown.className = 'skirmish-card-cd';
    meta.append(skillName, cooldown);
    const bar = document.createElement('span');
    bar.className = 'skirmish-card-hp';
    const hp = document.createElement('span');
    bar.append(hp);
    card.append(top, meta, bar);
    (ally ? allyCards : enemyCards).append(card);
    return { card, cooldown, bar, hp, selectable };
  }

  function drawDrillLines() {
    const { drill, arena } = battle;
    const y = chargeDrill.CENTER_Y;
    const start = drill.deployment[0].x;
    const front = chargeDrill.LINE_X;
    ctx.save();
    ctx.setLineDash([6, 7]);
    strokeSegment(start * sx, (arena.field.top + 25) * sy, start * sx, (arena.field.bottom - 25) * sy, '#a2d5bc73', 1.6);
    strokeSegment(front * sx, (y - 119) * sy, front * sx, (y + 114) * sy, '#e3b69070', 1.6);
    ctx.setLineDash([]);
    if (drill.breach) {
      ctx.fillStyle = '#8ad8ad25';
      ctx.fillRect((front - 40) * sx, (y - 33) * sy, 235 * sx, 66 * sy);
      strokeSegment((front - 40) * sx, (y - 33) * sy, (front + 195) * sx, (y - 33) * sy, '#83d3a473', 1.2);
      strokeSegment((front - 40) * sx, (y + 33) * sy, (front + 195) * sx, (y + 33) * sy, '#83d3a473', 1.2);
    }
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d9eee0';
    ctx.fillText('集结线', start * sx, (arena.field.bottom - 10) * sy);
    ctx.fillStyle = '#f3dfbd';
    ctx.fillText(drill.breach ? '步兵通道' : drill.name, front * sx, (y + 131) * sy);
    ctx.restore();
  }

  function cavalryStage(run) {
    if (run.reinStop) return '勒马急停';
    if (run.stage === 'charge') return run.struck ? '冲出阵线' : run.speed < globalThis.FrontierCavalry.IMPACT_SPEED ? '助跑' : '冲锋';
    if (run.stage === 'return') return '勒马折返';
    return { roam: '游走', approach: '接近敌阵' }[run.stage];
  }

  function drawCavalryRoute() {
    const unit = battle.units[cavalryFollow];
    const run = unit?.cavalryRun;
    if (!run || unit.hp <= 0 || run.reinStop) return;
    if (run.stage === 'roam' || run.speed < 25) return;
    const length = 95 + run.speed * .32;
    ctx.save();
    ctx.setLineDash([5, 7]);
    const color = sides[unit.side].color;
    strokeSegment(unit.x * sx, unit.y * sy, (unit.x + unit.dx * length) * sx, (unit.y + unit.dy * length) * sy, color, 1.4);
    ctx.restore();
  }

  function buildCards() {
    allyCards.replaceChildren();
    enemyCards.replaceChildren();
    return frontierMode || drillMode ? [] : battle.units.map(createCard);
  }

  let cards = buildCards();

  const cooldownText = time => time > 0 ? `${Math.ceil(time)}s` : '';

  function syncDrillHUD() {
    const { drill } = battle;
    const playing = battle.phase === 'fighting';
    const report = drill.report;
    const speed = Math.round(drill.speed);
    const reportText = [
      report?.broken && `撞散 ${report.broken} 人`,
      report?.shielded && `盾阵减速 ${report.shielded} 骑`,
      report?.braced && `架枪截停 ${report.braced} 骑`,
      report?.short && '速度不足 · 普通撞击',
      report?.missed && '冲锋落空',
    ].filter(Boolean).join(' · ');
    const status = !playing ? '列阵待发' : drill.stage === 'returning' ? '回旗集结中'
      : drill.stage === 'running' ? reportText || (speed >= chargeDrill.IMPACT_SPEED ? '冲锋' : '助跑')
      : drill.stage === 'spent' ? reportText || '收队' : '待命';
    const follow = drill.followed ? `步兵通过 ${drill.followed}/2`
      : drill.following ? '步兵跟进中' : drill.breach ? '缺口已打开 · J 步兵跟进' : '';
    const summary = [drill.name, status, follow].filter(Boolean).join(' · ');
    ready.hidden = playing;
    objective.hidden = !playing;
    if (objective.textContent !== summary) objective.textContent = summary;
    selected.textContent = playing ? `骑兵速度 ${speed} / ${chargeDrill.CHARGE_SPEED}` : '三骑列阵';
    clock.textContent = drill.attempt ? `第 ${drill.attempt} 次冲锋` : '起跑待命';
    allyCount.textContent = rules.count(battle, 'ally');
    enemyCount.textContent = rules.count(battle, 'enemy');
    drillButtons.charge.disabled = !playing || drill.stage !== 'idle';
    drillButtons.rally.disabled = !playing || ['running', 'returning'].includes(drill.stage);
    drillButtons.follow.disabled = !playing || !drill.breach || drill.following;
  }

  function syncHUD() {
    if (drillMode) {
      syncDrillHUD();
      return;
    }
    if (cavalryTest) syncCavalryHUD();
    if (battle.frontier?.wildZones.length) {
      syncEconomyHUD();
      const fighter = rules.player(battle);
      byId('frontier-terrain').hidden = showOverview || battle.phase !== 'fighting' ||
        !fighter?.hp || frontier.terrainSpeedScale(fighter) === 1;
    }
    const second = frontierMode ? Math.max(0, Math.ceil(frontier.TIME_LIMIT - battle.time)) : Math.floor(battle.time);
    const finished = battle.phase !== 'ready' && battle.phase !== 'fighting';
    const showResult = finished && finishTime >= .30;
    const aiDuel = battle.aiDuel;
    const fighter = rules.player(battle);
    const attackStage = fighter?.action?.attackStage || 0;
    const aerial = Boolean(fighter?.action?.aerial);
    const mounted = rules.isMounted(battle, fighter);
    const cavalry = fighter?.profile.role === 'cavalry';
    const tactician = fighter?.profile.commanderKey === 'tactician';
    const bowCommander = Boolean(fighter?.profile.volley);
    const iron = !!fighter?.profile.ironCoat;
    const ironActive = rules.ironActive(battle, fighter);
    const ironLeft = ironActive ? (fighter.ironUntil - battle.time).toFixed(1) : '';
    const ironReady = rules.canIron(battle, fighter);
    const bannerCooldown = cooldownText(iron ? Math.max(0, fighter.ironReadyAt - battle.time) : fighter?.bannerCooldown);
    const volleyCooldown = cooldownText(fighter?.volleyCooldown);
    const bannerActive = battle.phase === 'fighting' && rules.hasBannerBuff(battle, fighter);
    const crossbow = Boolean(fighter?.crossbow);
    const mountedJumping = Boolean(fighter?.jump?.mounted);
    const medicine = fighter?.hp > 0 ? fighter.medicine : null;
    const canBandage = rules.canBandage(battle) && !showOverview;
    const bandaging = medicine?.bandageLeft > 0;
    const resting = medicine?.campTime > 0;
    const readyForMedicine = medicine?.carried ? '1/1' : '0/1';
    const armyCounts = frontierMode ? battle.arena.camps.map(({ side }) => frontier.soldierCount(battle, side)) : null;
    const supplies = frontierMode ? battle.arena.camps.map(({ side }) => Math.floor(battle.frontier.armies[side].grain + .0001)) : [];
    const gateHealth = frontierMode ? battle.arena.camps.map(({ side }) => battle.units[battle.frontier.armies[side].gate].hp) : [];
    const leaders = frontierMode ? battle.arena.camps.map(({ side }) => battle.units[battle.frontier.armies[side].commander]) : [];
    const roster = armyCounts ? armyCounts.map((count, i) => `${count}/${leaders[i]?.profile.commanderKey ?? ''}/${leaders[i]?.hp > 0}`).join('|')
      : battle.units.map(unit => `${unit.hp}/${cooldownText(unit.skillCooldown)}`).join('|');
    const sideOfPlayer = localSide();
    const ownHorse = battle.frontier?.horses?.[sideOfPlayer];
    const horseSeconds = Math.max(0, Math.ceil((ownHorse?.reviveAt ?? 0) - battle.time));
    const horseCallable = rules.canCallWarhorse(battle, sideOfPlayer);
    const selectedUnits = strategistView() ? selectionIndices().map(index => battle.units[index]) : [];
    const orderSummary = selectedUnits.map(unit =>
      `${unit.index}/${unit.battleStance}/${unit.tacticalOrder?.kind}/${Boolean(unit.advanceUntil)}${Boolean(unit.manualOrder)}`).join(';');
    const recruitReady = frontierMode && !spectatorMode && frontier.availableRecruits(battle, sideOfPlayer, false) > 0;
    const allyArmy = frontierMode ? battle.frontier.armies[sideOfPlayer] : null;
    const allyRallying = frontierMode ? battle.units.filter(u => u.side === sideOfPlayer && u.hp > 0 && u.squadRole === 'RALLYING').length : 0;
    const secondsLeft = at => Math.max(0, Math.ceil((at ?? 0) - battle.time));
    const frontierMeta = frontierMode ? [battle.frontier.passBattleStarted, allyArmy.topTarget, allyArmy.criticalThreat?.node,
      allyArmy.recruitTemplate?.key, allyRallying, allyArmy.battleStance, secondsLeft(allyArmy.chargeReadyAt),
      secondsLeft(allyArmy.stanceReadyAt), orderSummary, orderHintUntil > battle.time, Object.keys(allyArmy.commanderRelics)].join('|') : '';
    const medicineState = `${Boolean(medicine)}|${canBandage}|${bandaging}|${resting}|${readyForMedicine}|${fighter?.hp === fighter?.maxHp}`;
    const snapshot = [battle.phase, showResult, showOverview, battle.selected, second, roster, recruitReady, frontierMeta, supplies,
      gateHealth, cooldownText(fighter?.skillCooldown), cooldownText(fighter?.dashCooldown), cooldownText(fighter?.attackCooldown),
      attackStage, aerial, mounted, mountedJumping, medicineState, ownHorse?.hp, ownHorse?.maxHp, horseSeconds, horseCallable,
      fighter?.sweepCharges, secondsLeft(fighter?.sweepRechargeAt), bannerCooldown, volleyCooldown, bannerActive, crossbow, ironLeft, ironReady,
      Boolean(fighter?.spearGuard), fighter?.action?.kind].join('|');
    if (snapshot === lastHUD) return;
    lastHUD = snapshot;
    const playing = battle.phase === 'fighting';
    ready.hidden = battle.phase !== 'ready';
    result.hidden = !showResult;
    if (showResult) resultTitle.textContent = aiDuel
      ? { victory: `青方${battle.units[0].profile.name}获胜`, defeat: `赤方${battle.units[1].profile.name}获胜`, draw: '平局' }[battle.phase]
      : frontierMode
      ? battle.winner ? `${battle.arena.camps.find(camp => camp.side === battle.winner).name}获胜` : '雁回关 · 未分胜负'
      : (trainingMode
      ? { victory: '挑战获胜', defeat: '对手获胜', draw: '平局' }
      : { victory: '青玉军获胜', defeat: '赤旗军获胜', draw: '平局' })[battle.phase];
    clock.textContent = battle.phase === 'ready' ? '列阵待发' : `${String(Math.floor(second / 60)).padStart(2, '0')}:${String(second % 60).padStart(2, '0')}`;
    const observing = aiDuel || (frontierMode && !fighter?.hp);
    if (trainingMode === 'duel') {
      gameShell.toggleAttribute('data-ai-duel', aiDuel);
      byId('skirmish-ally-name').textContent = aiDuel ? '青方' : '我方';
      byId('skirmish-enemy-name').textContent = aiDuel ? '赤方' : '对手';
    }
    if (frontierMode) {
      for (const [i, { side, name }] of battle.arena.camps.entries()) {
        const army = battle.frontier.armies[side];
        const leader = leaders[i];
        const detail = [army.persona?.label, leader && `${leader.profile.name} ${leader.hp > 0 ? '在阵' : '阵亡'}`,
          army.strategistProfile && `军师 · ${army.strategistProfile.name}`].filter(Boolean);
        const strength = byId(`frontier-${side}`);
        strength.textContent = armyCounts[i];
        strength.title = `${name}（${detail.join(' · ')}）\n士兵 ${armyCounts[i]} / ${frontier.ARMY_CAP}`;
        strength.closest('.frontier-faction').title = strength.title;
        const grain = byId(`frontier-${side}-grain`);
        grain.textContent = gateHealth[i] ? `粮 ${supplies[i]}` : '寨破';
        grain.title = gateHealth[i] ? `每秒产粮 ${army.income.toFixed(1)}，库存上限 ${frontier.GRAIN_CAP}` : '寨破';
      }
      if (spectatorMode) return;
      const strategist = fighter?.special === 'strategist';
      horseStatus.hidden = !ownHorse;
      if (ownHorse) {
        horseReadout.textContent = ownHorse.hp > 0 ? `战马 ${ownHorse.hp}/${ownHorse.maxHp}`
          : horseSeconds ? `战马重整 ${horseSeconds} 秒` : '战马已倒下';
        horseRevive.hidden = ownHorse.hp > 0 || ownHorse.reviveAt == null;
        horseRevive.disabled = !horseCallable;
      }
      const other = battle.units[strategist ? allyArmy.commander : allyArmy.strategist];
      const relief = strategist && !other?.hp && battle.units.some(unit => unit.hp > 0 && unit.side === sideOfPlayer &&
        ecology.regular(unit) && !unit.cavalryRun);
      frontierSwitch.disabled = !playing || !(other?.hp || relief);
      frontierSwitch.querySelector('span').textContent = strategist ? relief ? '切换士兵' : '切换主将' : '切换军师';
      fieldOrders.hidden = !strategist;
      strategistHint.hidden = !strategist;
      combatActions.hidden = strategist;
      frontierRecruit.disabled = !playing || showOverview || !recruitReady;
      const tplLabel = allyArmy.recruitTemplate?.label ?? '均衡推进组';
      frontierRecruit.title = `每兵 4 军粮 · 下一批：${tplLabel}`;
      objective.hidden = !playing;
      const home = battle.arena.camps.find(camp => camp.side === sideOfPlayer);
      const { points, armies, passBattleStarted } = battle.frontier;
      const nextHome = [points[home.supplyPost], points[home.forwardPost]].find(post => post.owner !== sideOfPlayer);
      let orders = nextHome ? `夺取${nextHome.name} · 争夺雁回关` : '争夺雁回关';
      if (allyArmy.criticalThreat) {
        orders = `急援${allyArmy.criticalThreat.name}`;
      } else if (passBattleStarted && allyArmy.topTarget !== null) {
        const top = allyArmy.topTarget;
        if (top < points.length) {
          const post = points[top];
          const verb = post.contested ? '破局' : post.owner === sideOfPlayer ? '固守' : '夺取';
          orders = `${verb}${post.name}`;
        } else {
          const targetCamp = battle.arena.camps[top - points.length];
          if (targetCamp && targetCamp.side !== sideOfPlayer && battle.units[armies[targetCamp.side].gate].hp > 0) {
            orders = `突袭${targetCamp.post}`;
          }
        }
      }
      if (allyRallying > 0 && !allyArmy.criticalThreat) {
        const cfg = frontier.DISPATCH_CONFIG;
        const minSize = (battle.time < cfg.earlyPhaseDuration || allyArmy.waves < cfg.earlyPhaseWaves)
          ? cfg.earlyRallyMinSize : cfg.standardRallyMinSize;
        orders += ` · 集结 ${allyRallying}/${minSize}`;
      }
      const text = battle.units[allyArmy.gate].hp <= 0 ? home.name + '主寨已破 · 观战中'
        : observing ? '等待援军' : orders;
      if (objective.textContent !== text) objective.textContent = text;
      if (strategist) {
        const cooldown = Math.max(0, Math.ceil(allyArmy.chargeReadyAt - battle.time));
        const changing = Math.max(0, Math.ceil(allyArmy.stanceReadyAt - battle.time));
        const inactive = !playing || showOverview || !fighter.hp;
        orderHint.textContent = orderHintUntil > battle.time ? '请先右键选兵' : selectedUnits.length ? `已选 ${selectedUnits.length}` : '';
        stanceCooldown.textContent = changing ? `${changing} 秒` : selectedUnits.length ? '选中部队' : '野战全军';
        for (const button of fieldOrderButtons) {
          const kind = button.dataset.fieldOrder;
          button.disabled = inactive || (kind === 'advance' && cooldown > 0);
          button.setAttribute('aria-pressed', String(Boolean(selectedUnits.length) && selectedUnits.every(unit =>
            kind === 'advance' ? unit.advanceUntil > battle.time : kind === 'auto' ? !unit.manualOrder && !unit.tacticalOrder
              : unit.tacticalOrder?.kind === kind)));
          if (kind === 'advance') button.querySelector('output').textContent = cooldown ? `${cooldown}s` : '';
        }
        for (const button of stanceButtons) {
          const stance = button.dataset.stance;
          button.disabled = inactive || changing > 0;
          button.setAttribute('aria-pressed', String(selectedUnits.length ? selectedUnits.every(unit => unit.battleStance === stance)
            : allyArmy.battleStance === stance));
        }
        selected.textContent = fighter.hp > 0 ? `操控 · ${fighter.profile.name}` : '观战';
        byId('skirmish-move-label').textContent = '移动视野';
        for (const hint of [jumpHint, horseJumpHint, flourishHint, mountHint]) hint.hidden = true;
        canvas.setAttribute('aria-label', '军师视角，WASD 移动视野，空格回营，左键拖动视野，点击小地图跳转，右键选兵并下令');
        return;
      }
    } else {
      allyCount.textContent = rules.count(battle, 'ally');
      enemyCount.textContent = rules.count(battle, 'enemy');
    }
    for (const unit of battle.units) {
      const view = cards[unit.index];
      if (!view) continue;
      view.card.classList.toggle('is-out', unit.hp === 0);
      view.cooldown.textContent = unit.hp === 0 ? '败' : cooldownText(unit.skillCooldown);
      view.hp.style.transform = `scaleX(${unit.hp / unit.maxHp})`;
      view.bar.title = `生命 ${unit.hp} / ${unit.maxHp}`;
      if (view.selectable) {
        view.card.disabled = unit.hp === 0 || finished;
        view.card.setAttribute('aria-pressed', String(battle.selected === unit.index));
      }
    }
    selected.textContent = aiDuel ? 'AI 对练 · 观战' : observing ? '观战' : `操控 · ${fighter.profile.name}${mounted ? '（骑乘）' : ''}`;
    byId('skirmish-move-label').textContent = cavalry ? '转向 · 持续奔跑' : '移动';
    jumpHint.hidden = observing || mounted || (!fighter.profile.airAttack && !bowCommander);
    jumpHint.lastElementChild.textContent = bowCommander ? '重射' : tactician ? '后跃返射' : '下劈';
    horseJumpHint.hidden = observing || !mounted;
    flourishHint.hidden = observing || mounted || (!fighter.profile.flourish && !tactician && !iron);
    flourishHint.lastElementChild.textContent = iron ? '铁衣 · 普攻提速' : tactician ? '短按举旗 / 长按连弩' : '长按摇枪花';
    spearGuardHint.hidden = observing || mounted || !fighter.profile.spearCounter;
    const spearGuardText = fighter.action?.kind === 'counter' ? '拨枪反刺'
      : fighter.spearGuard ? '架枪防御中' : '长按防御 · 近战弹反';
    if (spearGuardHint.lastElementChild.textContent !== spearGuardText) {
      spearGuardHint.lastElementChild.textContent = spearGuardText;
    }
    bannerButton.hidden = observing || (!bowCommander && (mounted || (!tactician && !iron)));
    bannerButton.disabled = !playing || showOverview || bannerButton.hidden || mountedJumping || (iron && !ironReady);
    bannerButton.classList.toggle('is-rallied', iron ? ironActive : bannerActive);
    bannerButton.querySelector('small').textContent = iron ? '2.5 秒减伤 65% · 免控 · 快拳' : bowCommander
      ? ecology.hasRelic(fighter, 'sunset') ? '四轮散射，可半速走射' : fighter.profile.volley.description
      : mounted ? '短按举旗' : '短按举旗 / 长按连弩';
    bannerButton.querySelector('b').textContent = iron ? '铁衣' : bowCommander ? fighter.profile.volley.name : crossbow ? fighter.profile.crossbow.name : '扬旗督战';
    bannerStatus.textContent = bowCommander ? volleyCooldown : ironLeft ? `生效 ${ironLeft}s` : bannerCooldown || (!iron && bannerActive ? '战意' : '');
    mountHint.hidden = !frontierMode || observing || iron || ownHorse?.hp === 0 || fighter.profile.role !== 'commander';
    mountHint.lastElementChild.textContent = mounted ? '下马' : '上下马';
    medicineButton.hidden = !medicine;
    medicineButton.disabled = !canBandage;
    medicineLabel.textContent = bandaging ? '包扎中' : resting ? '养伤中' : '伤药';
    medicineDetail.textContent = bandaging ? '可慢走，受击中断' : resting ? '营帐恢复生命'
      : !medicine?.carried ? '靠近补给处领药' : mounted ? '下马后可包扎'
      : playing && fighter.hp === fighter.maxHp ? '生命已满' : '包扎恢复 25% 生命';
    medicineCount.textContent = readyForMedicine;
    const controls = iron ? IRON_CONTROLS : bowCommander ? (mounted ? MOUNTED_BOW_CONTROLS : BOW_COMMANDER_CONTROLS)
      : tactician ? TACTICIAN_CONTROLS : fighter?.profile.spearCounter
        ? `${COMMANDER_CONTROLS}${mounted ? '' : '，长按 I 防御与弹反'}`
      : cavalry ? CAVALRY_CONTROLS : TRAINING_CONTROLS;
    canvas.setAttribute('aria-label', aiDuel ? 'AI 对练，青方和赤方自动交手'
      : frontierMode ? `四军争关，${controls}${iron ? '' : '，E 上下马'}，H 使用伤药，M 全图，R 征兵`
      : trainingMode ? controls : `${controls}，数字 1 或 2 换将`);
    if (!fighter) {
      for (const button of Object.values(buttons)) button.disabled = true;
      return;
    }
    const rideCombo = fighter.profile.mountedCombo ?? mountedCombo;
    const attackCount = mounted && !cavalry && !bowCommander ? rideCombo.attacks.length : fighter.profile.attacks.length;
    const bow = fighter.profile.weapon === 'bow';
    const attackName = attackStage && fighter.action?.ironPunch && attackStage < 6
      ? (attackStage % 2 ? '左拳' : '右拳') : attackStage ? rules.area(fighter).name : '';
    buttons.attack.querySelector('b').textContent = bowCommander ? (attackStage ? `${rules.area(fighter).name} · ${attackStage}/${attackCount}` : '四段连射')
      : bow || cavalry ? fighter.profile.attacks[0].shape.name : aerial ? rules.area(fighter).name
      : attackStage ? `${attackName} · ${attackStage}/${attackCount}` : mounted ? rideCombo.NAME : iron ? '铁山六拳' : tactician ? '惊鸿三剑' : '普攻';
    buttons.attack.querySelector('small').textContent = bowCommander ? (mounted ? '按住连射，自动回身' : '点按接段，长按连射')
      : iron ? (ironActive ? '铁衣 · 左右交替快拳' : '按住或连按 · 五记轻拳后蓄力重击') : bow ? '自动瞄准对手，可按住连射'
      : cavalry ? '沿骑行方向轻刺，按住 J 可连续出枪' : '按住 J 或补按接招';
    const skill = mounted && !cavalry ? rules.mountedSkill(fighter) : fighter.profile.skill;
    buttons.skill.querySelector('b').textContent = skill.name;
    buttons.skill.querySelector('small').textContent = skill.description;
    buttons.dash.hidden = cavalry;
    const blink = ecology.hasRelic(fighter, 'blink');
    buttons.dash.querySelector('b').textContent = blink ? '缩地' : iron ? '挪步' : bowCommander ? '翻滚' : '闪避';
    buttons.dash.querySelector('small').textContent = blink ? '穿阵后留下剑风' : iron ? '短距移身 · 冷却 4 秒' : bowCommander ? '可取消普攻后摇' : '快速位移';
    for (const [kind, button] of Object.entries(buttons)) {
      button.disabled = !playing || observing || showOverview || fighter.spearGuard ||
        (crossbow && kind !== 'dash') ||
        (mounted && (mountedJumping || kind === 'dash'));
      button.querySelector('output').textContent = kind === 'skill' && fighter.sweepCharges != null
        ? `${fighter.sweepCharges}/2${fighter.sweepRechargeAt ? ' · ' + Math.max(0, Math.ceil(fighter.sweepRechargeAt - battle.time)) + 's' : ''}`
        : cooldownText(fighter[`${kind}Cooldown`]);
    }
  }

  function buffBadge(mark, label, icon) {
    const badge = document.createElement('span');
    badge.className = 'frontier-buff';
    badge.title = label;
    badge.setAttribute('aria-label', label);
    if (icon) {
      const image = document.createElement('canvas');
      image.width = image.height = 24;
      if (ecologyView.icon(image.getContext('2d'), icon, 12, 12, 20)) {
        image.setAttribute('aria-hidden', 'true');
        badge.append(image);
        return badge;
      }
    }
    badge.textContent = mark;
    return badge;
  }

  function makeEconomyOrders() {
    const orders = Object.entries(ecology.WORK_ORDERS);
    const groups = [
      ['frontier-weapon-orders', orders.filter(([, order]) => order.stockKey === 'weaponStock')],
      ['frontier-armor-orders', orders.filter(([, order]) => order.stockKey === 'armorStock')],
      ['frontier-hunter-order', [['hunter', { name: '招募猎户 ×3', detail: '三人共领一份武器、防具与料理' }]]],
      ['frontier-kitchen-orders', orders.filter(([, order]) => order.stockKey === 'mealStock')],
      ['frontier-siege-orders', orders.filter(([, order]) => order.queue === 'workshopQueue')],
    ];
    return groups.flatMap(([id, entries]) => entries.map(([key, spec]) => {
      const order = ecology.WORK_ORDERS[key];
      const card = document.createElement('div');
      card.className = 'frontier-order-card';
      card.dataset.key = key;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'frontier-order-button';
      button.dataset.order = key;
      const label = document.createElement('strong');
      label.textContent = spec.name;
      const price = document.createElement('small');
      price.textContent = order ? `${order.cost} ${order.resource === 'iron' ? '铁' : '肉'}/批`
        : `${ecology.SPECIALS.hunter.grain} 粮 ${ecology.SPECIALS.hunter.iron} 铁`;
      const stock = document.createElement('span');
      stock.dataset.stock = key;
      stock.className = 'frontier-stock-status';
      const details = document.createElement('span');
      details.className = 'frontier-order-details';
      details.append(price, stock);
      button.append(label, details);
      const description = [spec.detail, price.textContent, order?.stockKey && `每批 ${order.portions} 份`,
        order && '左键追加，右键减少'].filter(Boolean).join(' · ');
      button.title = description;
      const slot = document.createElement('div');
      slot.className = 'frontier-order-slot';
      const status = document.createElement('span');
      status.className = 'frontier-order-status';
      const actions = document.createElement('div');
      actions.className = 'frontier-order-actions';
      const amount = document.createElement('output');
      amount.className = 'frontier-order-amount';
      actions.append(amount);
      const tools = Object.fromEntries([
        ['add', '+', '追加一批'],
        ['remove', '−', '减少一批'],
        ['priority', '顶', '置顶加急，保留已扣材料与进度'],
        ['cancel', '退', '取消正在制作的一批并退料'],
      ].map(([change, icon, title]) => {
        const tool = document.createElement('button');
        tool.type = 'button';
        tool.textContent = icon;
        tool.title = title;
        tool.setAttribute('aria-label', `${spec.name} · ${title}`);
        tool.dataset.change = change;
        tool.addEventListener('click', () => issueEconomyOrder(key, change));
        actions.append(tool);
        return [change, tool];
      }));
      const progress = document.createElement('progress');
      progress.className = 'frontier-stock-progress';
      progress.max = order?.duration ?? 1;
      progress.setAttribute('aria-label', `${spec.name}制作进度`);
      progress.hidden = true;
      actions.hidden = true;
      slot.append(status, actions);
      card.append(button, slot, progress);
      byId(id).append(card);
      return { card, button, key, order, stock, description, slot, status, actions, amount, progress, tools };
    }));
  }

  let relicCommander;
  let relicButtons = [];

  function syncRelics(side, army, commander) {
    const key = commander?.profile.commanderKey;
    if (key !== relicCommander) {
      relicCommander = key;
      relicButtons = ecology.relicsFor(commander).map(([relic, spec]) => {
        const button = document.createElement('button');
        const name = document.createElement('strong');
        const tag = document.createElement('small');
        const price = document.createElement('span');
        button.type = 'button';
        button.dataset.relic = relic;
        button.title = spec.detail;
        name.textContent = spec.name;
        tag.textContent = spec.tag;
        button.append(name, tag, price);
        button.addEventListener('click', () => {
          if (lan) lan.action('commander-relic', { key: relic });
          else rules.requestCommanderRelic(battle, relic, side);
          syncHUD();
        });
        return { button, price, relic, spec };
      });
      byId('frontier-relic-orders').replaceChildren(...relicButtons.map(({ button }) => button));
    }
    for (const { button, price, relic, spec } of relicButtons) {
      const bought = !!army.commanderRelics[relic];
      button.disabled = !ecology.canBuyRelic(battle, side, relic);
      button.toggleAttribute('data-purchased', bought);
      price.textContent = bought ? '已购' : `${spec.price} 铁`;
    }
  }

  function syncEconomyHUD() {
    const { armies } = battle.frontier;
    const sideOfPlayer = localSide();
    const timer = value => Math.max(0, Math.ceil(value - battle.time));
    const own = armies[sideOfPlayer];
    const commander = battle.units[own.commander];
    const hunters = battle.units.filter(unit => unit.special === 'hunter' && unit.side === sideOfPlayer && unit.hp > 0).length;
    const queueSignature = ecology.QUEUES.flatMap(queue => own[queue].map(entry =>
      [entry.key, entry.count, entry.reserved, Math.ceil(entry.workLeft * 4), ecology.orderBlock(battle, sideOfPlayer, entry)]));
    const signature = [battle.phase, showOverview, sideOfPlayer, hunters, commander?.profile.commanderKey,
      commander?.hp > 0, Object.keys(own.commanderRelics).join(','), ...queueSignature, ...Object.values(own.workshopReady).map(timer),
      ...Object.values(own.engineSlots).map(index => battle.units[index]?.hp > 0),
      ...Object.values(armies).flatMap(army => [Math.floor(army.iron + .0001), Math.floor(army.grain + .0001), Math.floor(army.meat),
        ...Object.values(army.weaponStock), ...Object.values(army.armorStock), ...Object.values(army.mealStock),
        battle.units[army.gate].hp > 0, ...Object.entries(army.beastBuffs).map(([key, until]) => key + timer(until))])].join('|');
    if (signature === lastEconomy) return;
    lastEconomy = signature;
    const total = inventory => Object.values(inventory).reduce((sum, count) => sum + count, 0);
    for (const [side, army] of Object.entries(armies)) {
      const resources = document.querySelector(`[data-eco="${side}"]`);
      const badges = document.querySelector(`[data-buffs="${side}"]`);
      const alive = battle.units[army.gate].hp > 0;
      resources.textContent = alive ? `铁 ${Math.floor(army.iron + .0001)} · 肉 ${Math.floor(army.meat)}` : '';
      resources.title = `武器 ${total(army.weaponStock)} 件 · 防具 ${total(army.armorStock)} 件 · 备餐 ${total(army.mealStock)} 份`;
      const list = [];
      if (alive) {
        for (const [key, until] of Object.entries(army.beastBuffs)) {
          const buff = ecology.BEASTS[key];
          list.push(buffBadge(buff.mark, `${buff.buff} · ${timer(until)} 秒`));
        }
        for (const [key, stock] of Object.entries(army.mealStock)) {
          if (!stock) continue;
          const dish = ecology.MEALS[key];
          list.push(buffBadge(dish.mark, `${dish.name} · ${stock} 份 · ${dish.detail}`,
            { roast: 'buff_max_health', broth: 'buff_regeneration', revive: 'buff_revival', tiger: 'buff_move_speed' }[key]));
        }
      }
      badges.replaceChildren(...list);
      badges.hidden = !list.length;
    }
    if (spectatorMode) return;

    syncRelics(sideOfPlayer, own, commander);
    const operating = battle.phase === 'fighting' && battle.units[own.gate].hp > 0 && !showOverview;
    for (const { card, button, key, order, stock, description, slot, status, actions, amount, progress, tools } of economyButtons) {
      const queue = order ? own[order.queue] : [];
      const index = queue.findIndex(entry => entry.key === key);
      const entry = queue[index];
      const count = entry?.count ?? 0;
      const addable = operating && rules.availableEconomy(battle, key, sideOfPlayer);
      button.disabled = !operating || (!order && !addable);
      button.setAttribute('aria-disabled', String(!addable));
      button.toggleAttribute('data-at-cap', count >= ecology.ORDER_LIMIT);
      if (!order) stock.textContent = `在队 ${hunters}/${ecology.SPECIALS.hunter.limit}`;
      else if (order.stockKey) stock.textContent = `库存 ${own[order.stockKey][order.recipe]}`;
      else {
        const present = battle.units[own.engineSlots[key]]?.hp > 0;
        const cooldown = timer(own.workshopReady[key] ?? 0);
        stock.textContent = present ? '在阵 1/1' : cooldown ? `冷却 ${cooldown} 秒` : '可装配';
      }
      actions.hidden = !count;
      status.hidden = Boolean(count);
      status.textContent = order ? '可订' : '';
      if (count) {
        const block = index === 0 ? ecology.orderBlock(battle, sideOfPlayer, entry) : null;
        const info = block ? { iron: '欠铁', meat: '欠肉', stock: '满库', limit: '已有器械', cooldown: '冷却中' }[block]
          : entry.reserved ? `${index ? '已暂停' : '制作中'} · ${Math.ceil(entry.workLeft)} 秒` : '待开工';
        slot.title = `排期第 ${index + 1} 项 · ${info}`;
        button.title = `${description} · ${slot.title}`;
        amount.textContent = `×${count}`;
        amount.setAttribute('aria-label', `排队 ${count} 批`);
        amount.toggleAttribute('data-waiting', Boolean(block));
        if (block) stock.textContent += ` · ${info}`;
      } else {
        slot.title = '';
        button.title = description;
      }
      const making = Boolean(index === 0 && entry?.reserved);
      card.toggleAttribute('data-making', making);
      progress.hidden = !making;
      if (making) progress.value = order.duration - entry.workLeft;
      tools.add.disabled = !addable;
      tools.remove.disabled = !operating || !count;
      tools.priority.disabled = !operating || index <= 0;
      tools.cancel.disabled = !operating || !entry?.reserved;
    }
  }

  function syncCavalryHUD() {
    const unit = battle.units[cavalryFollow];
    const run = unit?.cavalryRun;
    const following = Boolean(run && unit.hp > 0);
    const name = following ? battle.arena.camps.find(camp => camp.side === unit.side).name : '';
    const message = following ? `${name}骑兵 ${run.wing < 0 ? 1 : 2} · ${cavalryStage(run)} · 冲锋 ${run.attempts} / 撞散 ${run.breaks}`
      : 'Q 跟随骑兵';
    if (objective.textContent !== message) objective.textContent = message;
    objective.hidden = battle.phase !== 'fighting' || showOverview;
    const view = following ? `跟随${name}骑兵` : '自由镜头';
    if (selected.textContent !== view) selected.textContent = view;
    cavalryFollowButton.setAttribute('aria-pressed', String(following));
  }

  function followNextRider() {
    const riders = battle.units.filter(unit => unit.hp > 0 && unit.cavalryRun);
    const index = riders.findIndex(unit => unit.index === cavalryFollow);
    cavalryFollow = riders.length ? riders[(index + 1) % riders.length].index : null;
  }

  function inputDirection() {
    const x = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    const y = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'));
    return { x, y, attack: keys.has('KeyJ'), flourish: keys.has('KeyL') || bannerPointer !== null,
      spearGuard: keys.has('KeyI') };
  }

  function loadCombatSounds() {
    if (typeof globalThis.Audio !== 'function') return;
    for (const [family, clips] of Object.entries(soundSets)) {
      for (const [kind, clip] of Object.entries(clips)) {
        for (let i = 0; i < 2; i++) {
          const voice = new globalThis.Audio();
          voice.preload = 'auto';
          voice.volume = clip.volume;
          voice.src = `./audio/${family}-${kind}.wav`;
          clip.voices.push(voice);
        }
      }
    }
  }

  function playSample(clip, fallback, rate = 1, volume = clip.volume) {
    const voice = clip.voices.find(voice => voice.paused && voice.readyState >= 2 && !voice.error);
    if (!voice) {
      fallback();
      return;
    }
    voice.volume = volume;
    voice.preservesPitch = false;
    voice.playbackRate = rate;
    voice.currentTime = 0;
    voice.play().catch(fallback);
  }

  function playSpearSound(kind, stage = 1, commander = false) {
    if (!soundEnabled) return;
    const rates = commander ? [1.18, .95, .91, .99, .68] : [1, 1.17, .82];
    const rate = kind === 'block' ? 1 : (rates[stage - 1] ?? 1);
    const fallback = () => {
      if (!soundEnabled || audio?.state !== 'running') return;
      const now = audio.currentTime;
      if (kind === 'swing') {
        breath(now, 'bandpass', 2400 * rate, .075, .085 / rate);
      } else if (kind === 'hit') {
        tone(now, 'triangle', 255 * rate, 59 * rate, .10, .075 / rate);
        breath(now, 'highpass', 3600, .083, .052);
      } else {
        tone(now, 'triangle', 1370, 820, .10, .12);
        breath(now, 'highpass', 3500, .072, .073);
      }
    };
    playSample(spearSounds[kind], fallback, rate);
  }

  function playLungeSound(kind) {
    if (!soundEnabled) return;
    playSample(lungeSounds[kind], error => {
      if (kind !== 'ready' && error?.name !== 'AbortError') playSpearSound(kind);
    });
  }

  function stopCombatSounds() {
    for (const clips of Object.values(soundSets)) {
      for (const { voices } of Object.values(clips)) {
        for (const voice of voices) voice.pause();
      }
    }
  }

  function prepareAudio() {
    if (!soundEnabled) return;
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    if (!audio) {
      audio = new Audio();
      audioBus = audio.createDynamicsCompressor?.() ?? audio.destination;
      if (audioBus !== audio.destination) {
        audioBus.threshold.value = -14;
        audioBus.ratio.value = 8;
        audioBus.attack.value = .003;
        audioBus.release.value = .10;
        audioBus.connect(audio.destination);
      }
      noise = audio.createBuffer(1, Math.floor(audio.sampleRate * .24), audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = random(i + 41) * 2 - 1;
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }

  function tone(time, wave, high, low, volume, duration) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(high, time);
    oscillator.frequency.exponentialRampToValueAtTime(low, time + duration);
    gain.gain.setValueAtTime(.001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + .004);
    gain.gain.exponentialRampToValueAtTime(.001, time + duration);
    oscillator.connect(gain).connect(audioBus);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }

  function breath(time, filterType, frequency, volume, duration) {
    const source = audio.createBufferSource();
    const filter = audio.createBiquadFilter();
    const gain = audio.createGain();
    source.buffer = noise;
    filter.type = filterType;
    filter.frequency.value = frequency;
    gain.gain.setValueAtTime(.001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + .004);
    gain.gain.exponentialRampToValueAtTime(.001, time + duration);
    source.connect(filter).connect(gain).connect(audioBus);
    source.start(time);
    source.stop(time + duration);
  }

  function playArrowRelease(effect) {
    const bowCommander = Boolean(battle.units[effect.source].profile.volley);
    if (!soundEnabled || (!bowCommander && effect.kind !== 'crossbow')) return;
    const piercingSkill = isBowSkillArrow(effect);
    const volley = effect.kind === 'volley';
    const clip = piercingSkill ? arrowSounds.pierce : volley ? arrowSounds.volley : bowAttackSounds[effect.attackStage - 1];
    const fallback = error => {
      if (error?.name === 'AbortError' || !soundEnabled) return;
      if (bowCommander && !piercingSkill) {
        if (clip !== arrowSounds.steady) playSample(arrowSounds.steady, () => {});
        return;
      }
      if (audio?.state !== 'running') return;
      const now = audio.currentTime;
      if (piercingSkill) {
        tone(now, 'triangle', 335, 78, .18, .18);
        breath(now + .01, 'bandpass', 1150, .17, .18);
        tone(now + .024, 'sine', 920, 210, .078, .13);
        return;
      }
      const heavy = effect.shape.pierceScale;
      tone(now, 'triangle', heavy ? 440 : 680, heavy ? 102 : 205, .12, heavy ? .10 : .045);
      breath(now + .008, 'highpass', heavy ? 1470 : 2650, .12, heavy ? .13 : .054);
      tone(now + .035, 'sine', 925, 520, .045, .065);
    };
    if (bowCommander && clip) playSample(clip, fallback, volley ? bowVolleyRates[effect.round] ?? 1 : 1);
    else fallback();
  }

  function soundCue(effect) {
    if (effect.cue === 'capture') {
      if (soundEnabled && effect.cheered) playSample(captureSounds.cheer, () => {});
      return;
    }
    if (effect.cue === 'iron-on' || effect.cue === 'iron-off') {
      if (!soundEnabled || audio?.state !== 'running') return;
      const now = audio.currentTime, on = effect.cue === 'iron-on';
      tone(now, 'triangle', on ? 620 : 460, on ? 310 : 164, .14, on ? .13 : .07);
      if (on) {
        tone(now + .046, 'sine', 980, 570, .12, .07);
        breath(now, 'highpass', 2700, .035, .09);
      }
      return;
    }
    if (effect.cue === 'arrow') {
      playArrowRelease(effect);
      return;
    }
    if (effect.cue === 'banner' || effect.cue === 'sword-wave') {
      if (!soundEnabled || audio?.state !== 'running') return;
      const now = audio.currentTime;
      if (effect.cue === 'banner') {
        tone(now, 'sine', 128, 49, .23, .17);
        tone(now + .06, 'triangle', 330, 310, .075, .21);
        tone(now + .13, 'triangle', 440, 398, .083, .28);
        breath(now, 'lowpass', 840, .067, .10);
      } else {
        const heavy = effect.shape.unbalance;
        tone(now, 'triangle', heavy ? 1120 : 1370, heavy ? 330 : 610, heavy ? .085 : .054, .15);
        breath(now + .012, 'bandpass', heavy ? 1330 : 2570, heavy ? .14 : .095, heavy ? .22 : .12);
      }
      return;
    }
    if (effect.cue === 'dash') {
      if (!soundEnabled) return;
      playSample(dashSounds.slide, error => {
        if (error?.name === 'AbortError' || !soundEnabled || audio?.state !== 'running') return;
        const now = audio.currentTime;
        breath(now, 'bandpass', 640, .065, .16);
        breath(now + .014, 'bandpass', 1120, .025, .17);
      });
      return;
    }
    if (effect.weapon === 'spear' && (effect.kind === 'attack' || effect.shape.wave)) {
      launchedSpears.delete(effect.source);
      return;
    }
    if (effect.kind === 'skill' && effect.shape?.type === 'lunge') {
      playLungeSound('ready');
      return;
    }
    if (effect.shape?.type === 'charge') {
      if (soundEnabled && audio?.state === 'running') {
        const now = audio.currentTime;
        tone(now, 'triangle', 86, 49, .10, .14);
        tone(now + .12, 'triangle', 96, 47, .13, .17);
        breath(now + .12, 'lowpass', 720, .10, .24);
      }
      return;
    }
    if (effect.kind === 'skill' && effect.shape?.type === 'shield_bash') {
      playSwordAndShieldSound(shieldSounds, 'ready');
    }
  }

  function playSwordAndShieldSound(clips, kind) {
    if (!soundEnabled) return;
    playSample(clips[kind], error => {
      if (error?.name === 'AbortError' || !soundEnabled || audio?.state !== 'running') return;
      const now = audio.currentTime;
      const shield = clips === shieldSounds;
      switch (kind) {
        case 'ready':
          breath(now, 'bandpass', 900, .051, .10);
          tone(now, 'triangle', 216, 150, .052, .14);
          break;
        case 'swing':
          breath(now, 'bandpass', shield ? 560 : 1290, shield ? .12 : .08, shield ? .13 : .083);
          break;
        case 'hit':
          tone(now, shield ? 'sine' : 'triangle', shield ? 131 : 210, shield ? 42 : 66,
            shield ? .22 : .10, shield ? .17 : .09);
          breath(now, shield ? 'lowpass' : 'highpass', shield ? 860 : 2050, .08, shield ? .10 : .055);
          break;
        case 'block':
          tone(now, 'triangle', 1370, 820, .10, .12);
          breath(now, 'highpass', 3600, .072, .073);
          break;
      }
    });
  }

  function soundImpact(effect, solidHit, blocked) {
    if (isBowSkillArrow(effect)) {
      if (solidHit && soundEnabled && audio?.state === 'running') {
        const now = audio.currentTime;
        tone(now, 'sine', 142, 47, .20, .19);
        tone(now + .008, 'triangle', 670, 185, .082, .08);
        breath(now, 'lowpass', 850, .15, .095);
      }
      return;
    }
    if (effect.weapon === 'fist') {
      if (!soundEnabled) return;
      if (effect.shape.type === 'iron_shock') {
        if (audio?.state !== 'running') return;
        const now = audio.currentTime;
        breath(now, 'lowpass', 490, .19, .23);
        tone(now, 'sine', 103, 30, .28, solidHit ? .29 : .13);
        if (solidHit || blocked) tone(now, 'sine', 157, 63, .088, .23);
        return;
      }
      const stage = effect.attackStage - 1;
      const heavyFist = effect.shape.ironHeavy;
      const swing = heavyFist ? fistSounds['swing-heavy'] : fistSounds.swing;
      const contact = solidHit || blocked;
      playSample(swing, error => {
        if (error?.name === 'AbortError' || !soundEnabled || audio?.state !== 'running') return;
        const wind = [960, 865, 1050, 790, 1120, 550][stage];
        breath(audio.currentTime, 'bandpass', wind, heavyFist ? .133 : .071, heavyFist ? .21 : .104);
      }, fistSwingRates[stage], contact ? swing.volume * .58 : swing.volume);
      if (solidHit) {
        const clip = heavyFist ? fistSounds.heavy : stage % 2 ? fistSounds['light-alt'] : fistSounds.light;
        playSample(clip, error => {
          if (error?.name === 'AbortError' || !soundEnabled || audio?.state !== 'running') return;
          const now = audio.currentTime;
          tone(now, 'sine', heavyFist ? 121 : 157, heavyFist ? 34 : 63,
            heavyFist ? .22 : .088, heavyFist ? .23 : .15);
          breath(now, 'lowpass', heavyFist ? 730 : 1120, heavyFist ? .095 : .045, heavyFist ? .16 : .13);
        }, fistRates[stage]);
      } else if (blocked) {
        playSpearSound('block');
      }
      return;
    }
    if (effect.shape.type === 'charge') {
      if (blocked) playSwordAndShieldSound(shieldSounds, 'block');
      if (solidHit && soundEnabled && audio?.state === 'running') {
        const now = audio.currentTime;
        tone(now, 'sine', 112, 34, .30, .25);
        breath(now, 'lowpass', 720, .12, .20);
      }
      return;
    }
    if (effect.shape.type === 'arrow' || effect.shape.type === 'sword_wave') {
      if (blocked) playSwordAndShieldSound(shieldSounds, 'block');
      if (solidHit && soundEnabled) {
        const sword = effect.shape.type === 'sword_wave';
        const fallback = error => {
          if (error?.name === 'AbortError' || !soundEnabled || audio?.state !== 'running') return;
          const now = audio.currentTime;
          tone(now, sword ? 'triangle' : 'sine', sword ? 465 : 156, 62, .16, .11);
          breath(now, sword ? 'bandpass' : 'lowpass', sword ? 1650 : 780, .09, .10);
        };
        if (sword || effect.kind === 'crossbow') fallback();
        else playSample(arrowSounds.hit, fallback);
      }
      return;
    }
    if (effect.contacts.some(contact => contact.flourishBlock || contact.parried)) playSpearSound('block');
    if (effect.kind === 'counter') {
      playSpearSound('swing', 1, true);
      if (solidHit) playSpearSound('hit', 1, true);
      if (blocked) playSpearSound('block');
      return;
    }
    if (effect.kind === 'flourish') {
      if (solidHit) playSpearSound('hit', 1, true);
      if (blocked) playSpearSound('block');
      return;
    }
    const sweep = effect.shape.type === 'commander_sweep';
    if (sweep || effect.shape.type === 'commander_wave') {
      if (sweep) {
        if (!launchedSpears.delete(effect.source)) playSpearSound('swing', 5, true);
        if (solidHit) playSpearSound('hit', 5, true);
        if (blocked) playSpearSound('block');
      }
      if (soundEnabled && audio?.state === 'running') {
        const now = audio.currentTime;
        if (sweep && (solidHit || blocked)) tone(now, 'sine', 103, 29, .34, .24);
        breath(now, 'lowpass', sweep ? 1120 : 510, sweep ? .075 : .082, sweep ? .14 : .20);
        if (!sweep && solidHit) tone(now, 'sine', 92, 39, .12, .17);
      }
      return;
    }
    if (effect.shape.type === 'lunge') {
      playLungeSound('swing');
      if (solidHit) playLungeSound('hit');
      if (blocked) playLungeSound('block');
      return;
    }
    if (effect.kind === 'attack' && effect.weapon === 'spear') {
      const commander = battle.units[effect.source].profile.commanderKey === 'vanguard';
      const stage = effect.shape.aerial ? 3 : effect.attackStage;
      if (!launchedSpears.delete(effect.source)) playSpearSound('swing', stage, commander);
      if (solidHit) playSpearSound('hit', stage, commander);
      if (blocked) playSpearSound('block');
      if ((effect.shape.slam || (effect.shape.finisher && solidHit)) && soundEnabled && audio?.state === 'running') {
        const now = audio.currentTime;
        const finishing = effect.shape.finisher;
        tone(now, 'sine', finishing ? 104 : 133, finishing ? 32 : 42,
          finishing ? .30 : solidHit ? .23 : .13, finishing ? .22 : .16);
        breath(now, 'lowpass', finishing ? 580 : 820, .065, .12);
        const launched = finishing ? effect.contacts.filter(contact => {
          const target = battle.units[contact.target];
          return !contact.guarded && target && !target.dummy && !target.structure;
        }) : [];
        if (launched.length) {
          const match = battle;
          const flight = (launched.some(contact => battle.units[contact.target].hp > 0) ? effect.shape.flight : effect.duration) + .09;
          setTimeout(() => {
            if (battle !== match || !soundEnabled || audio?.state !== 'running') return;
            tone(audio.currentTime, 'sine', 87, 41, .095, .095);
            breath(audio.currentTime, 'lowpass', 610, .027, .080);
          }, flight * 1000);
        }
      }
      return;
    }
    const clips = effect.shape.type === 'shield_bash' ? shieldSounds : swordSounds;
    playSwordAndShieldSound(clips, 'swing');
    if (solidHit) playSwordAndShieldSound(clips, 'hit');
    if (blocked) playSwordAndShieldSound(clips, 'block');
  }

  function consumeFeedback(controlledAtImpact) {
    for (const effect of battle.effects) {
      if (effect.type === 'cue' && effect.id > lastCue) {
        lastCue = effect.id;
        if (effect.cue === 'capture-supply') {
          if (spectatorMode || localSide() !== 'ally') continue;
          grainArrival?.cancel();
          grainArrival = byId('frontier-ally-grain').animate([
            { color: '#fff0b5', transform: reducedMotion ? 'none' : 'translateY(-3px) scale(1.16)' },
            { color: '#dbccac', transform: 'none' },
          ], { duration: 520, easing: 'ease-out' });
        } else if (nearBattleAudio(effect.x === undefined ? battle.units[effect.source] : effect)) soundCue(effect);
      }
      if (effect.type !== 'impact' || effect.id <= lastImpact) continue;
      lastImpact = effect.id;
      const nearby = nearBattleAudio(effect);
      if (!nearby && !(effect.source === controlledAtImpact && isBowSkillArrow(effect))) {
        launchedSpears.delete(effect.source);
        continue;
      }
      const solid = effect.contacts.find(contact => !contact.guarded);
      const blocked = effect.contacts.find(contact => contact.guarded && !contact.flourishBlock && !contact.parried);
      soundImpact(effect, solid, blocked);
      if (effect.contacts.some(contact => contact.parried && contact.target === controlledAtImpact)) {
        hitPause = Math.max(hitPause, .047);
      }
      if (!nearby || effect.kind === 'flourish') continue;
      const contact = solid ?? blocked;
      const shock = effect.shape.type === 'iron_shock';
      const ironCombo = effect.weapon === 'fist' && effect.attackStage > 0;
      const slam = effect.shape.slam || shock;
      const sweep = effect.shape.type === 'commander_sweep';
      const wave = effect.shape.type === 'commander_wave' || effect.shape.type === 'sword_wave';
      const aerial = effect.shape.aerial;
      if (effect.source !== controlledAtImpact || (!contact && !slam && !sweep)) continue;
      const shield = effect.shape.type === 'shield_bash';
      const skill = effect.kind === 'skill';
      const commander = battle.units[effect.source].profile.commanderKey === 'vanguard' && effect.attackStage > 0;
      const heavy = shield || (effect.shape.type === 'arrow' ? effect.shape.heavy : effect.attackStage === 3);
      const mountedSpear = commander && effect.mounted;
      const pause = sweep ? .090 : wave ? .018 : aerial ? .066 : mountedSpear ? [.034, .047, .078][effect.attackStage - 1]
        : commander ? [.033, .047, .036, .074, .058][effect.attackStage - 1]
        : shock ? .075 : effect.ironPunch ? (effect.shape.ironHeavy ? .068 : .017)
        : ironCombo ? [.024, .026, .024, .028, .032, .085][effect.attackStage - 1]
        : skill ? (shield ? .080 : .061) : heavy ? .047 : .031;
      const force = sweep ? (solid ? 12 : contact ? 7 : 3.4) : wave ? (solid ? 4.8 : 2)
        : !solid ? (slam ? 3.2 : 2) : aerial ? 7.2 : mountedSpear ? [4, 5.1, 8.7][effect.attackStage - 1]
        : commander ? [1.8, 2.2, 2.8, 4.8, 4.2][effect.attackStage - 1]
        : shock ? 10.5 : ironCombo ? [0.9, 1.1, 1.0, 1.2, 1.5, 10.0][effect.attackStage - 1]
        : skill ? (shield ? 9.5 : 7.5) : heavy ? 6 : 4.5;
      if (!(effect.mounted && effect.shape.type === 'arrow')) {
        hitPause = Math.max(hitPause, solid ? pause : contact ? .023 : 0);
      }
      if (!reducedMotion && force >= shake * (shakeTime / SHAKE_DURATION)) {
        shakeTime = SHAKE_DURATION;
        shake = force;
        const direction = contact?.dx || contact?.dy ? contact : effect;
        const dx = slam ? 0 : direction.dx * sx;
        const dy = slam ? 1 : direction.dy * sy;
        const length = Math.hypot(dx, dy);
        shakeX = length ? dx / length : 1;
        shakeY = length ? dy / length : 0;
      }
    }
  }

  function nearBattleAudio({ x, y }) {
    if (!frontierMode) return true;
    const fighter = rules.player(battle);
    if (!fighter || fighter.hp <= 0) return onCamera({ x, y }, 0);
    return Math.hypot(x - fighter.x, y - fighter.y) < 530;
  }

  function playSpearLaunches() {
    if (!soundEnabled || battle.phase !== 'fighting') return;
    for (const unit of battle.units) {
      if (!nearBattleAudio(unit)) continue;
      const action = unit.action;
      const commander = unit.profile.commanderKey === 'vanguard';
      const sweeping = commander && action?.kind === 'skill';
      if (unit.profile.weapon !== 'spear' || (!action?.attackStage && !action?.aerial && !sweeping) || action.hit ||
          launchedSpears.has(unit.index)) continue;
      const lead = sweeping ? .23 : action.aerial ? .52
        : commander ? [.25, .28, .59, .33, .28][action.attackStage - 1] : .22;
      if (action.left > action.windup * lead) continue;
      launchedSpears.add(unit.index);
      playSpearSound('swing', sweeping ? 5 : action.aerial ? 3 : action.attackStage, commander);
    }
  }

  function playFlourishSwings(unit, previousPhase) {
    if (!soundEnabled || battle.phase !== 'fighting' || !unit?.flourish) return;
    const { phase } = unit.flourish;
    for (const [cue, clip] of flourishSwings) {
      if (Math.floor((phase - cue) / 2) > Math.floor((previousPhase - cue) / 2)) {
        playSample(clip, () => {});
      }
    }
  }

  function playDrillHoofbeats() {
    const { stage, speed } = battle.drill;
    if (!soundEnabled || audio?.state !== 'running' || stage !== 'running' ||
        speed < 90 || battle.time < nextHoofbeat) return;
    const ratio = Math.min(1, speed / chargeDrill.CHARGE_SPEED);
    nextHoofbeat = battle.time + .42 - .28 * ratio;
    const now = audio.currentTime;
    tone(now, 'triangle', 119 + ratio * 25, 45, .08 + ratio * .06, .075);
    breath(now + .015, 'lowpass', 620, .06, .085);
  }

  function beginBattle(aiDuel = false) {
    if (lan) return;
    if (!rules.begin(battle, { aiDuel }) || !frontierMode) return;
    if (cavalryTest && cavalryFollow === null) followNextRider();
    if (!soundEnabled) return;
    const [drums] = openingSounds.drums.voices;
    if (!drums) return;
    drums.currentTime = 0;
    drums.play().catch(() => {});
  }

  function restart(startNow) {
    if (lan) {
      if (startNow) lan.rematch();
      return;
    }
    const aiDuel = battle.aiDuel;
    clearControls();
    launchedSpears.clear();
    stopCombatSounds();
    grainArrival?.cancel();
    grainArrival = null;
    setOverview(false);
    cavalryFollow = null;
    selectedSquad.clear();
    battle = createBattle();
    cameraX = 0;
    cameraY = 0;
    updateCamera(0, true);
    syncArena();
    cards = buildCards();
    syncLoadout();
    lastHUD = '';
    lastCue = 0;
    lastImpact = 0;
    nextHoofbeat = 0;
    hitPause = shake = shakeTime = finishTime = 0;
    if (startNow) beginBattle(aiDuel);
    syncHUD();
  }

  function setOverview(open, keepStance = false) {
    if (!frontierMode || showOverview === open) return;
    showOverview = open;
    const shell = document.querySelector('.skirmish-shell');
    if (open) shell.dataset.overview = '';
    else delete shell.dataset.overview;
    frontierMapToggle.setAttribute('aria-pressed', String(open));
    canvas.style.cursor = '';
    if (keepStance) clearSceneInputs();
    else clearControls();
    syncHUD();
  }

  function strategistView() {
    return frontierMode && !spectatorMode && rules.player(battle)?.special === 'strategist';
  }

  function centerStrategist() {
    const unit = rules.player(battle);
    positionSpectatorCamera(unit.x - WIDTH / 2, unit.y - cameraHeight / 2);
  }

  function switchFrontierControl() {
    if (lan) {
      lan.action('switch-role');
      return;
    }
    if (!rules.switchFrontierControl(battle, localSide())) return;
    syncRoleChange();
  }

  function syncRoleChange() {
    setOverview(false, true);
    clearSceneInputs();
    if (strategistView()) centerStrategist();
    else updateCamera(0, true);
    syncHUD();
  }

  function sendAction(kind) {
    const direction = inputDirection();
    if (lan) lan.action(kind, direction);
    else if (kind === 'mount') rules.toggleMount(battle);
    else if (kind === 'medicine') rules.bandage(battle);
    else if (kind === 'recruit') rules.requestRecruits(battle);
    else if (kind === 'horse-revive') rules.callWarhorse(battle);
    else rules.act(battle, kind, direction);
  }

  const controlKeys = new Set([...movementKeys, 'Space', 'KeyI', 'KeyJ', 'KeyK', 'KeyL', 'ShiftLeft', 'Digit1', 'Digit2', 'Numpad1', 'Numpad2']);
  document.addEventListener('keydown', event => {
    if (modeMenu.open || event.target.closest?.('.game-menu')) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.('select, input, textarea, [contenteditable], #lan-room, #lan-leave')) return;
    if (drillMode) {
      if (movementKeys.includes(event.code)) {
        event.preventDefault();
        keys.add(event.code);
        return;
      }
      const order = { Space: 'charge', KeyR: 'rally', KeyJ: 'follow' }[event.code];
      if (!order || (event.code === 'Space' && event.target.closest?.('button, a'))) return;
      event.preventDefault();
      if (event.repeat) return;
      prepareAudio();
      if (battle.phase === 'ready' && order === 'charge') beginBattle();
      else rules.drillOrder(battle, order, inputDirection());
      return;
    }
    if (frontierMode && (event.code === 'KeyM' || (showOverview && event.code === 'Escape'))) {
      event.preventDefault();
      if (!event.repeat) setOverview(!showOverview);
      return;
    }
    if (frontierMode && !spectatorMode && battle.phase === 'fighting' && event.code === 'Tab' &&
        !frontierSwitch.disabled && !event.shiftKey) {
      if (!event.repeat) switchFrontierControl();
      event.preventDefault();
      return;
    }
    if (strategistView() && event.code === 'Space' && battle.phase === 'fighting') {
      event.preventDefault();
      if (!event.repeat) {
        setOverview(false, true);
        centerStrategist();
      }
      return;
    }
    if (!showOverview && strategistView() && fieldOrderKeys[event.code]) {
      event.preventDefault();
      if (!event.repeat) sendFieldOrder(fieldOrderKeys[event.code]);
      return;
    }
    if (!showOverview && strategistView() && !event.shiftKey && /^(Digit|Numpad)[1-3]$/.test(event.code)) {
      event.preventDefault();
      if (!event.repeat) sendBattleStance(stanceKeys[Number(event.code.at(-1)) - 1]);
      return;
    }
    if (cavalryTest && event.code === 'KeyQ') {
      event.preventDefault();
      if (!event.repeat) {
        followNextRider();
        if (showOverview) setOverview(false);
      }
      return;
    }
    if (frontierMode && !spectatorMode && event.code === 'KeyR') {
      event.preventDefault();
      if (!event.repeat && !showOverview) sendAction('recruit');
      return;
    }
    if (frontierMode && !spectatorMode && event.code === 'KeyE') {
      event.preventDefault();
      if (!event.repeat && !showOverview) sendAction('mount');
      return;
    }
    if (frontierMode && !spectatorMode && event.code === 'KeyH') {
      event.preventDefault();
      if (!event.repeat && !showOverview) sendAction('medicine');
      return;
    }
    if (frontierMode && !spectatorMode && !showOverview) {
      if (event.code === 'KeyB') {
        event.preventDefault();
        if (!event.repeat) frontierEconomy.open = !frontierEconomy.open;
        return;
      }
    }
    if (showOverview || !controlKeys.has(event.code)) return;
    if (spectatorMode && event.code !== 'Space') {
      if (movementKeys.includes(event.code)) {
        event.preventDefault();
        if (cavalryTest) cavalryFollow = null;
        keys.add(event.code);
      }
      return;
    }
    if (strategistView() && battle.phase === 'fighting') {
      if (movementKeys.includes(event.code)) {
        event.preventDefault();
        keys.add(event.code);
      }
      return;
    }
    if (battle.aiDuel && (battle.phase === 'fighting' || event.code !== 'Space')) return;
    const profile = rules.player(battle)?.profile;
    if (event.code === 'KeyI' && !profile?.spearCounter) return;
    if (event.code === 'KeyL') {
      if ((!profile?.flourish && !profile?.crossbow && !profile?.volley && !profile?.ironCoat) || (event.repeat && !keys.has('KeyL'))) return;
    }
    if (event.code === 'Space' && ['skirmish-start', 'skirmish-ai-start', 'skirmish-retry', 'skirmish-banner', 'frontier-spectator-speed'].includes(event.target.id)) return;
    if (event.code === 'Space' && battle.phase === 'fighting' && !profile?.airAttack && !profile?.volley &&
        !rules.isMounted(battle) && event.target.closest?.('button, a')) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    prepareAudio();
    if (event.code === 'Space') {
      if (battle.phase === 'ready') beginBattle();
      else if (battle.phase === 'fighting') sendAction('jump');
      else if (!result.hidden) restart(true);
    } else if (event.code === 'KeyI') {
      if (!lan) rules.setSpearGuard(battle, true);
    } else if (event.code === 'KeyJ') sendAction('attack');
    else if (event.code === 'KeyK') sendAction('skill');
    else if (event.code === 'KeyL') {
      if (profile?.ironCoat) sendAction('iron');
      else if (profile?.volley) sendAction('volley');
      else if (!lan) rules.setFlourish(battle, true);
    }
    else if (event.code === 'ShiftLeft') sendAction('dash');
    else if (!lan && (event.code === 'KeyA' || event.code === 'ArrowLeft')) rules.turn(battle, -1);
    else if (!lan && (event.code === 'KeyD' || event.code === 'ArrowRight')) rules.turn(battle, 1);
    else if (!frontierMode && /^(Digit|Numpad)[12]$/.test(event.code)) rules.select(battle, Number(event.code.at(-1)) - 1);
  });
  document.addEventListener('keyup', event => {
    const held = keys.delete(event.code);
    if (!lan && held && event.code === 'KeyI') rules.setSpearGuard(battle, false);
    if (held && event.code === 'KeyL' && bannerPointer === null) {
      if (rules.player(battle)?.profile.crossbow) flourishReleased = true;
      else if (!lan) rules.setFlourish(battle, false);
    }
  });
  function clearSceneInputs() {
    keys.clear();
    bannerPointer = null;
    flourishReleased = false;
    stopSpectatorDrag();
    selectionDrag = null;
  }

  function clearControls() {
    clearSceneInputs();
    if (lan) lan.clear();
    else rules.clearInput(battle);
  }
  window.addEventListener('blur', clearControls);
  modeMenu.addEventListener('toggle', () => {
    if (modeMenu.open) clearControls();
  });
  byId('skirmish-start').addEventListener('click', () => {
    prepareAudio();
    beginBattle();
  });
  aiStart.addEventListener('click', () => {
    prepareAudio();
    beginBattle(true);
  });
  byId('skirmish-retry').addEventListener('click', () => {
    prepareAudio();
    restart(true);
  });
  byId('skirmish-restart').addEventListener('click', () => restart(false));
  frontierMapToggle.addEventListener('click', () => setOverview(!showOverview));
  spectatorSpeedButton.addEventListener('click', () => {
    playbackRate = playbackRate === 4 ? 1 : playbackRate * 2;
    spectatorSpeedButton.textContent = `倍速 ${playbackRate}×`;
  });
  cavalryFollowButton.addEventListener('click', () => {
    followNextRider();
    if (showOverview) setOverview(false);
  });
  cavalrySlowButton.addEventListener('click', () => {
    playbackRate = playbackRate === 1 ? .5 : 1;
    cavalrySlowButton.setAttribute('aria-pressed', String(playbackRate < 1));
    cavalrySlowButton.firstElementChild.textContent = `速度 ${playbackRate}×`;
  });
  frontierSwitch.addEventListener('click', switchFrontierControl);
  for (const button of fieldOrderButtons) {
    button.addEventListener('click', () => sendFieldOrder(button.dataset.fieldOrder));
  }
  for (const button of stanceButtons) button.addEventListener('click', () => sendBattleStance(button.dataset.stance));
  horseRevive.addEventListener('click', () => sendAction('horse-revive'));
  frontierRecruit.addEventListener('click', () => sendAction('recruit'));
  function issueEconomyOrder(order, change = 'add') {
    if (showOverview || spectatorMode || !battle.frontier?.wildDens.length) return;
    if (lan) {
      lan.economy(order, change);
      return;
    }
    rules.requestEconomy(battle, order, change);
    syncEconomyHUD();
  }
  for (const { button, key, order } of economyButtons) {
    button.addEventListener('click', () => issueEconomyOrder(key));
    if (order) button.addEventListener('contextmenu', event => {
      event.preventDefault();
      issueEconomyOrder(key, 'remove');
    });
  }
  medicineButton.addEventListener('click', () => sendAction('medicine'));
  bannerButton.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || bannerButton.disabled || bannerPointer !== null ||
        rules.player(battle)?.profile.volley) return;
    prepareAudio();
    if (rules.player(battle)?.profile.ironCoat) {
      sendAction('iron');
      return;
    }
    bannerPointer = event.pointerId;
    bannerButton.setPointerCapture(event.pointerId);
  });
  bannerButton.addEventListener('pointerup', event => {
    if (bannerPointer !== event.pointerId) return;
    bannerPointer = null;
    if (!keys.has('KeyL')) flourishReleased = true;
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    bannerButton.addEventListener(type, event => {
      if (bannerPointer === event.pointerId) clearControls();
    });
  }
  bannerButton.addEventListener('click', event => {
    if (bannerButton.disabled) return;
    const volley = rules.player(battle)?.profile.volley;
    if (!volley && event.detail !== 0) return;
    prepareAudio();
    sendAction(rules.player(battle)?.profile.ironCoat ? 'iron' : volley ? 'volley' : 'banner');
  });
  soundToggle.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    soundToggle.setAttribute('aria-pressed', String(soundEnabled));
    soundToggle.querySelector('span').textContent = soundEnabled ? '音效开' : '音效关';
    if (soundEnabled) prepareAudio();
    else stopCombatSounds();
  });
  for (const [kind, button] of Object.entries(buttons)) {
    button.addEventListener('click', () => {
      prepareAudio();
      sendAction(kind);
    });
  }

  for (const [kind, button] of Object.entries(drillButtons)) {
    button.addEventListener('click', () => {
      prepareAudio();
      rules.drillOrder(battle, kind, inputDirection());
    });
  }

  function setupTraining() {
    if (!trainingMode) return;
    const dummyMode = trainingMode === 'dummy';
    const title = drillMode ? '铁骑冲锋' : commanderMode ? '将领练习' : dummyMode ? '木桩练习' : '1v1 对练';
    gameShell.dataset.training = trainingMode;
    gameShell.setAttribute('aria-label', `乱世先锋 训练场 ${title}`);
    canvas.setAttribute('aria-label', TRAINING_CONTROLS);
    document.title = `乱世先锋：训练场 · ${title}`;
    byId('skirmish-mode').textContent = '训练场';
    byId('skirmish-title').textContent = title;
    byId('skirmish-ally-name').textContent = '我方';
    byId('skirmish-enemy-name').textContent = dummyMode ? '木桩' : '对手';
    byId('skirmish-description').textContent = dummyMode ? '木桩固定站位，击倒后自动恢复。' : '选好双方出战角色，可以自己上场，也可以观看 AI 交手。';
    byId('skirmish-start').firstChild.textContent = dummyMode ? '开始练习 ' : '开始对练 ';
    aiStart.hidden = trainingMode !== 'duel';
    playerChoice.closest('label').hidden = commanderMode || drillMode;
    opponentChoice.closest('label').hidden = dummyMode || commanderMode || drillMode;
    if (drillMode) {
      canvas.setAttribute('aria-label', '铁骑冲锋训练，方向键调整队列，空格冲锋，R 集结，J 步兵跟进');
      arenaChoice.closest('label').hidden = true;
      formationChoice.closest('label').hidden = false;
      byId('skirmish-description').textContent = '选好阵型，进入训练后按空格冲锋。三种阵型使用同一队骑兵和同一个起跑点。';
      byId('skirmish-start').firstChild.textContent = '进入训练 ';
      byId('skirmish-enemy-name').textContent = '守方';
      buttons.attack.closest('.command-actions').hidden = true;
      drillButtons.charge.closest('.charge-actions').hidden = false;
    }
    if (commanderMode) {
      byId('skirmish-start').firstChild.textContent = '开始破阵 ';
      byId('skirmish-enemy-name').textContent = '步卒';
    }
  }

  function syncLoadout() {
    const standardBattle = !frontierMode && !trainingMode;
    lineupChoice.closest('label').hidden = !standardBattle;
    commanderChoice.closest('label').hidden = spectatorMode ||
      !(frontierMode || trainingMode === 'commander' || (standardBattle && lineupChoice.value !== 'standard'));
    enemyCommanderChoice.closest('label').hidden = !standardBattle || lineupChoice.value !== 'both';
    if (trainingMode === 'commander') {
      const { skill, attacks } = rules.player(battle).profile;
      byId('skirmish-description').textContent = `按 K 释放${skill.name}，连按或按住 J 打出${attacks.map(({ shape }) => shape.name).join(' → ')}。`;
    }
  }

  function setupFrontier() {
    if (!frontierMode) return;
    const mode = lan ? '四军争关 · 局域网' : cavalryTest ? '雁回关 · 骑兵测试'
      : spectatorMode ? '军师版 · 观察者' : '四军争关 · 军师版';
    gameShell.dataset.frontier = '';
    gameShell.setAttribute('aria-label', `乱世先锋 ${mode}`);
    document.title = `乱世先锋：${mode}`;
    byId('skirmish-armies').hidden = true;
    byId('frontier-armies').hidden = false;
    frontierTools.hidden = false;
    frontierEconomy.hidden = spectatorMode;
    frontierRecruit.setAttribute('aria-label', '每名士兵花费 4 军粮，每批最多 3 人');
    byId('skirmish-mode').textContent = mode;
    byId('skirmish-title').textContent = battle.arena.name;
    byId('skirmish-description').textContent = lan ? '两人各领一军，其余两军由 AI 指挥。' : '带主将出关夺旗，或在军师幕府调兵、锻造兵装与备餐。按 Tab 切换操控。';
    byId('skirmish-start').firstChild.textContent = '出关迎战 ';
    byId('skirmish-retry').firstChild.textContent = '再战雁回关 ';
    arenaChoice.closest('label').hidden = true;
    arenaChoice.closest('.training-loadout').hidden = spectatorMode;
    canvas.setAttribute('aria-label', `四军争关，${COMMANDER_CONTROLS}，E 上下马，H 使用伤药，M 全图，R 征兵`);
    const modeLink = byId('frontier-mode-link');
    modeLink.hidden = false;
    frontierSwitch.hidden = spectatorMode;
    if (spectatorMode) {
      gameShell.dataset.spectator = '';
      modeLink.hidden = cavalryTest;
      modeLink.textContent = '选择出战主将';
      modeLink.href = './frontier-strategy/index.html';
      frontierRecruit.hidden = true;
      spectatorSpeedButton.hidden = cavalryTest;
      selected.textContent = '观察者';
      byId('skirmish-move-label').textContent = '快速移动镜头';
      byId('frontier-spectator-hint').hidden = false;
      byId('skirmish-description').textContent = '四军自动交战，每军配两名骑兵。按住鼠标左键拖动战场，或点击地图跳转。';
      byId('skirmish-start').firstChild.textContent = '开始观战 ';
      byId('skirmish-retry').firstChild.textContent = '再观一局 ';
      canvas.setAttribute('aria-label', '四军争关观察者，鼠标左键拖动战场，WASD 或方向键快速移动镜头，点击小地图跳转，M 打开全图');
    }
    if (cavalryTest) {
      for (const side of ['third', 'fourth']) byId(`frontier-${side}`).closest('.frontier-faction').hidden = true;
      cavalryFollowButton.hidden = cavalrySlowButton.hidden = false;
      byId('skirmish-title').textContent = '雁回关骑兵测试';
      byId('skirmish-description').textContent = '青玉军和赤旗军自动交战，各有两骑。按 Q 切换跟随的骑兵，拖动战场或按方向键可自由观察。';
      canvas.setAttribute('aria-label', '雁回关骑兵测试，Q 切换跟随骑兵，拖动战场或 WASD 自由观察，M 打开全图');
    }

    setupFrontierPointers();
  }

  function setupFrontierPointers() {
    let pressedMap = false;
    let panned = false;
    canvas.addEventListener('contextmenu', event => {
      if (strategistView()) event.preventDefault();
    });
    canvas.addEventListener('pointerdown', event => {
      if (!event.isPrimary) return;
      if (event.button === 2 && strategistView()) {
        event.preventDefault();
        const start = canvasPoint(event);
        selectionDrag = { pointerId: event.pointerId, start, end: start, map: Boolean(frontierMapPoint(event)) };
      }
      if (event.button !== 0) return;
      pressedMap = Boolean(frontierMapPoint(event));
      panned = false;
      if (pressedMap || showOverview || event.pointerType !== 'mouse' || !(spectatorMode || strategistView())) return;
      if (cavalryTest) cavalryFollow = null;
      event.preventDefault();
      cameraDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, start: canvasPoint(event) };
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', event => {
      if (!cameraDrag) canvas.style.cursor = frontierMapPoint(event) ? 'pointer' : '';
    });
    document.addEventListener('pointermove', event => {
      if (selectionDrag?.pointerId === event.pointerId && (event.buttons & 2)) selectionDrag.end = canvasPoint(event);
      if (cameraDrag?.pointerId !== event.pointerId) return;
      if (!(event.buttons & 1)) {
        stopSpectatorDrag();
        return;
      }
      const { clientX, clientY } = event;
      const point = canvasPoint(event);
      if (!panned && Math.hypot(point.x - cameraDrag.start.x, point.y - cameraDrag.start.y) < 5) return;
      panned = true;
      positionSpectatorCamera(cameraX - (clientX - cameraDrag.x) / sx, cameraY - (clientY - cameraDrag.y) / sy);
      cameraDrag.x = clientX;
      cameraDrag.y = clientY;
    });
    for (const type of ['pointerup', 'pointercancel']) {
      document.addEventListener(type, event => {
        if (cameraDrag?.pointerId === event.pointerId) stopSpectatorDrag();
        if (selectionDrag?.pointerId !== event.pointerId || (type === 'pointerup' && event.button !== 2)) return;
        const drag = selectionDrag;
        selectionDrag = null;
        if (type === 'pointerup' && strategistView()) finishSelection(event, drag);
      });
    }
    canvas.addEventListener('pointerleave', () => {
      if (!cameraDrag) canvas.style.cursor = '';
    });
    canvas.addEventListener('click', event => {
      if (pressedMap) {
        pressedMap = false;
        const point = frontierMapPoint(event);
        if (!point || !(spectatorMode || strategistView())) return;
        if (cavalryTest) cavalryFollow = null;
        positionSpectatorCamera(point.x - WIDTH / 2, point.y - cameraHeight / 2);
        if (showOverview) setOverview(false, strategistView());
      }
    });
  }

  function canvasPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  function worldPoint(point) {
    return { x: cameraX + point.x / sx, y: cameraY + point.y / sy };
  }

  function selectionIndices() {
    const side = localSide();
    for (const unit of selectedSquad) {
      if (!rules.orderable(unit, side) || battle.units[unit.index] !== unit) selectedSquad.delete(unit);
    }
    return Array.from(selectedSquad, unit => unit.index);
  }

  function requireSelection() {
    const selection = selectionIndices();
    if (!selection.length) {
      orderHintUntil = battle.time + 1.6;
      syncHUD();
      return null;
    }
    orderHintUntil = 0;
    return selection;
  }

  function sendFieldOrder(order) {
    if (!strategistView() || battle.phase !== 'fighting' || showOverview) return;
    const selection = requireSelection();
    if (!selection) return;
    if (lan) lan.action('unit-order', { order, selection });
    else rules.issueFieldOrder(battle, order, selection, localSide());
    syncHUD();
  }

  function sendBattleStance(stance) {
    if (!strategistView() || battle.phase !== 'fighting' || showOverview) return;
    const selection = selectionIndices();
    if (lan) lan.action('battle-stance', { stance, selection });
    else rules.issueBattleStance(battle, stance, selection, localSide());
    syncHUD();
  }

  function selectionBounds({ start, end }) {
    return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
      width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) };
  }

  function finishSelection(event, drag) {
    const end = canvasPoint(event);
    const side = localSide();
    const units = battle.units.filter(unit => rules.orderable(unit, side));
    const screen = unit => ({ x: (unit.x - cameraX) * sx, y: (unit.y - cameraY) * sy });
    const box = selectionBounds({ start: drag.start, end });
    if (box.width > 6 || box.height > 6) {
      if (drag.map || showOverview) return;
      selectedSquad.clear();
      for (const unit of units) {
        const point = screen(unit);
        if (point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height) selectedSquad.add(unit);
        if (selectedSquad.size >= rules.MAX_SELECTION) break;
      }
      orderHintUntil = 0;
      syncHUD();
      return;
    }
    const map = drag.map && frontierMapPoint(event);
    if (drag.map && !map) return;
    let target;
    if (!map && !showOverview) {
      const pick = candidates => {
        let nearest;
        let best = 24;
        for (const unit of candidates) {
          const point = screen(unit);
          const tall = unit.profile.role === 'commander' ? 97 : unit.special ? 74 : 58;
          const altitude = Math.max(point.y - end.y - tall * spriteScale, end.y - point.y, 0);
          const proximity = Math.hypot(end.x - point.x, altitude);
          if (proximity < best) {
            nearest = unit;
            best = proximity;
          }
        }
        return nearest;
      };
      const nearest = pick(units);
      if (nearest) {
        selectedSquad.clear();
        selectedSquad.add(nearest);
        orderHintUntil = 0;
        syncHUD();
        return;
      }
      const point = worldPoint(end);
      target = pick(battle.units.filter(unit => unit.hp > 0 && unit.side !== side && !unit.structure && !unit.neutral &&
        unit.special !== 'strategist')) ?? frontier.aimedFortification(battle, side, point);
      target ??= battle.frontier.collisionGates.find(gate => {
        const building = gate.building ?? gate.headquarters;
        const foot = gate.y + gateFoot(gate);
        return gate.hp > 0 && gate.side !== side && Math.abs(point.x - gate.x) < (building?.width ?? 180) * .40 &&
          point.y < foot && point.y > foot - (building ? campGateFrames[building.theme].height : 240);
      });
      if (!target) {
        const panel = battle.arena.buildings.findLast(item => {
          if (item.side === side || !item.wallId || !(battle.frontier.walls[item.wallId]?.hp > 0)) return false;
          const { x, y, width, height } = campModuleBounds(item);
          return point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height;
        });
        const wall = battle.frontier.walls[panel?.wallId];
        if (wall?.hp > 0) target = wall;
      }
    }
    if (!map && showOverview) return;
    const selection = requireSelection();
    if (!selection) return;
    const destination = target ? { targetIndex: target.index } : map || worldPoint(end);
    if (lan) lan.action('issue-movement', { selection, ...destination });
    else rules.issueMovement(battle, selection, destination, side);
    syncHUD();
  }

  function syncArena() {
    const { arena } = battle;
    const practice = trainingMode === 'dummy' || commanderMode;
    arenaChoice.options[0].textContent = practice ? '青竹校场' : '落日原';
    const name = arena.id === 'plain' && practice ? '青竹校场' : arena.name;
    const mode = cavalryTest ? '骑兵测试'
      : { dummy: '练招', commander: '破阵', duel: '一对一', battle: '武将演武', frontier: '四军争关', charge: '铁骑冲锋' }[battle.mode];
    byId('skirmish-location').textContent = `${name} · ${mode}`;
    drawLand();
  }

  function frontierMapPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    const { x, y, mapWidth, mapHeight, scale, insetX, insetY } = frontierMapLayout(showOverview);
    const localX = event.clientX - bounds.left - x;
    const localY = event.clientY - bounds.top - y;
    if (localX < 0 || localY < 0 || localX > mapWidth || localY > mapHeight) return null;
    return { x: (localX - insetX) / scale, y: (localY - insetY) / scale };
  }

  function positionSpectatorCamera(x, y) {
    cameraX = Math.max(0, Math.min(battle.arena.width - WIDTH, x));
    cameraY = Math.max(0, Math.min(battle.arena.height - cameraHeight, y));
  }

  function stopSpectatorDrag() {
    if (!cameraDrag) return;
    cameraDrag = null;
    canvas.style.cursor = '';
  }

  function updateCamera(dt, immediate = false) {
    if (drillMode) {
      cameraWidth = battle.arena.width;
      updateProjection();
      return;
    }
    if (trainingMode === 'duel') {
      const [ally, enemy] = battle.units;
      const left = Math.min(ally.x, enemy.x);
      const right = Math.max(ally.x, enemy.x);
      const margin = 145;
      const worldWidth = battle.arena.width;
      const required = Math.min(worldWidth, Math.max(WIDTH, right - left + 2 * margin));
      const follow = immediate || reducedMotion ? 1 : Math.min(1, dt * 7);
      cameraWidth = Math.max(required, cameraWidth + (required - cameraWidth) * follow);
      const maxX = worldWidth - cameraWidth;
      const center = (left + right) / 2 - cameraWidth / 2;
      const minLeft = Math.max(0, Math.min(maxX, right + margin - cameraWidth));
      const maxLeft = Math.max(0, Math.min(maxX, left - margin));
      cameraX = Math.max(minLeft, Math.min(maxLeft, cameraX + (center - cameraX) * follow));
      updateProjection();
      return;
    }
    if (!frontierMode) return;
    if (spectatorMode || strategistView()) {
      if (immediate && strategistView()) centerStrategist();
      else if (immediate) {
        const [pass] = battle.frontier.points;
        positionSpectatorCamera(pass.x - WIDTH / 2, pass.y - cameraHeight / 2 + (cavalryTest ? 160 : 0));
      } else if (cavalryFollow !== null) {
        if (battle.units[cavalryFollow]?.hp <= 0) followNextRider();
        const rider = battle.units[cavalryFollow];
        if (!rider) return;
        const t = reducedMotion ? 1 : Math.min(1, dt * 6);
        const x = rider.x - WIDTH / 2 + rider.dx * 135;
        const y = rider.y - cameraHeight * .60 + rider.dy * 95;
        positionSpectatorCamera(cameraX + (x - cameraX) * t, cameraY + (y - cameraY) * t);
      } else {
        const { x, y } = inputDirection();
        const step = dt * SPECTATOR_CAMERA_SPEED / Math.max(1, Math.hypot(x, y));
        positionSpectatorCamera(cameraX + x * step, cameraY + y * step);
      }
      return;
    }
    const fighter = rules.player(battle);
    const home = battle.units[battle.frontier.armies[localSide()].gate];
    let { x, y } = fighter ?? home;
    if (!fighter?.hp) {
      const survivors = home.hp > 0 ? [home] : battle.units.filter(unit => unit.hp > 0);
      if (survivors.length) {
        x = survivors.reduce((sum, unit) => sum + unit.x, 0) / survivors.length;
        y = survivors.reduce((sum, unit) => sum + unit.y, 0) / survivors.length;
      }
    }
    const targetX = Math.min(battle.arena.width - WIDTH, Math.max(0, x - WIDTH / 2));
    const targetY = Math.min(battle.arena.height - cameraHeight, Math.max(0, y - cameraHeight * .56));
    const follow = immediate || reducedMotion ? 1 : Math.min(1, dt * 9);
    cameraX += (targetX - cameraX) * follow;
    cameraY += (targetY - cameraY) * follow;
  }

  function frame(now) {
    const dt = Math.min(.05, Math.max(0, (now - previousTime) / 1000));
    previousTime = now;
    const nextRound = lan?.round() ?? '';
    const resetCamera = nextRound !== renderedRound;
    if (resetCamera) {
      renderedRound = nextRound;
      selectedSquad.clear();
      orderHintUntil = 0;
      lan.resetView();
      battle = createBattle();
      keys.clear();
      bannerPointer = null;
      flourishReleased = false;
      setOverview(false);
      lastHUD = '';
      lastCue = lastImpact = finishTime = hitPause = shakeTime = 0;
      launchedSpears.clear();
      lan.applySnapshot(battle, dt);
    }
    if (showOverview && !lan) {
      drawFrame(now);
      requestAnimationFrame(frame);
      return;
    }
    const frozen = Math.min(hitPause, dt);
    hitPause -= frozen;
    shakeTime = Math.max(0, shakeTime - dt);
    if (!shakeTime) shake = 0;
    const playing = battle.phase === 'fighting';
    // The rules may switch control after resolving this frame's hits.
    const controlledAtImpact = battle.aiDuel ? null : battle.selected;
    const commanders = battle.units.filter(unit => unit.hp > 0 && unit.profile.role === 'commander')
      .map(unit => ({ unit, x: unit.x, y: unit.y, phase: unit.flourish?.phase ?? 0 }));
    const riders = battle.units.filter(unit => unit.hp > 0 &&
      (unit.profile.role === 'cavalry' || (!reducedMotion && rules.isMounted(battle, unit))));
    const ridingPositions = riders.map(unit => ({ unit, x: unit.x, y: unit.y }));
    const simulationTime = (dt - frozen) * playbackRate;
    let advancedTime = 0;
    if (lan) {
      const wasStrategist = strategistView();
      lan.applySnapshot(battle, dt);
      if (wasStrategist !== strategistView()) syncRoleChange();
      if (lan.input(strategistView() ? { x: 0, y: 0, attack: false, flourish: false } : inputDirection(),
        flourishReleased, now)) flourishReleased = false;
      advancedTime = playing ? dt : 0;
    } else if (playing && simulationTime > 0) {
      const input = { ...inputDirection(), flourishReleased };
      flourishReleased = false;
      // Keep fast playback within the rules engine's per-step time limit.
      const steps = Math.ceil(playbackRate);
      const stepTime = simulationTime / steps;
      for (let step = 0; step < steps && battle.phase === 'fighting'; step++) {
        rules.step(battle, stepTime, input);
        input.flourishReleased = false;
        advancedTime += stepTime;
      }
    }
    if (battle.phase !== 'fighting' && battle.phase !== 'ready') {
      finishTime += commanderMode ? (playing ? 0 : dt - frozen) : dt;
    }
    for (const { unit, x, y } of ridingPositions) {
      const moved = playing && unit.moving;
      const dx = moved ? unit.x - x : 0;
      const dy = moved ? unit.y - y : 0;
      if (unit.profile.role === 'cavalry') {
        const scale = spriteScale * COMMANDER_SCALE;
        cavalrySprites.advance(unit, dx, dy, playing ? advancedTime : battle.phase === 'ready' ? 0 : simulationTime, {
          xScale: sx / scale, yScale: sy / scale, reactionScale: 1 / COMMANDER_SCALE, reducedMotion, finishTime,
          grounded: !unit.jump?.mounted && rules.airHeight(unit.reaction) < 1,
          targetMounted: trainingMode === 'duel' && rules.isMounted(battle, battle.units[1 - unit.index]),
        });
        continue;
      }
      const travel = Math.hypot(dx, dy);
      if (travel > .001) unit.horseCycle = ((unit.horseCycle || 0) + travel / globalThis.SkirmishHorse.strideLength) % 1;
      const gait = travel > .001 ? 1 : 0;
      unit.gait = (unit.gait || 0) + (gait - (unit.gait || 0)) * Math.min(1, dt * 14);
    }
    if (!reducedMotion) {
      for (const { unit, x, y } of commanders) {
        if (unit.flourish) {
          unit.flourishExit = { phase: unit.flourish.phase, facing: unit.facing, weight: 1 };
        } else if (unit.flourishExit) {
          unit.flourishExit.weight -= dt / .11;
          if (unit.flourishExit.weight <= 0) unit.flourishExit = null;
        }
        const dx = (unit.x - x) * sx;
        const dy = (unit.y - y) * sy;
        if (rules.isMounted(battle, unit)) continue;
        const vanguard = unit.profile.commanderKey === 'vanguard';
        const distance = !unit.moving ? 0 : vanguard && unit.action ? Math.abs(dy) : Math.hypot(dx, dy);
        const retreating = (unit.flourish || unit.crossbow) && dx * unit.facing < 0;
        const stride = unit.profile.volley ? bowCommanderSprite.strideLength
          : vanguard ? vanguardRig().strideLength : tacticianRig?.strideLength ?? 108;
        unit.phase = (unit.phase || 0) + 2 * Math.PI * (retreating ? -distance : distance) / (stride * spriteScale * COMMANDER_SCALE);
        const gait = distance > .001 ? (unit.action || unit.medicine?.bandageLeft > 0 ? .36 : unit.flourish || unit.crossbow ? .62 : 1) : 0;
        unit.gait = (unit.gait || 0) + (gait - (unit.gait || 0)) * Math.min(1, dt * 14);
      }
    }
    updateCamera(dt, resetCamera);
    if (playing && battle.phase !== 'fighting') clearControls();
    consumeFeedback(controlledAtImpact);
    if (drillMode) playDrillHoofbeats();
    playSpearLaunches();
    for (const { unit, phase } of commanders) {
      if (nearBattleAudio(unit)) playFlourishSwings(unit, phase);
    }
    syncHUD();
    drawFrame(now);
    requestAnimationFrame(frame);
  }

  function drawFrame(now) {
    // Leave time for animation updates when the large map runs on a high-refresh display.
    if (cavalryTest) {
      if (now < nextCavalryMapDraw) return;
      nextCavalryMapDraw = Math.max(now, nextCavalryMapDraw + CAVALRY_MAP_DRAW_INTERVAL);
    }
    draw();
  }

  if (lan) byId('lan-room').addEventListener('click', prepareAudio);
  setupTraining();
  setupFrontier();
  syncLoadout();
  for (const choice of [arenaChoice, playerChoice, opponentChoice, formationChoice, lineupChoice, commanderChoice, enemyCommanderChoice]) {
    choice.addEventListener('focus', clearControls);
    choice.addEventListener('change', () => restart(false));
  }
  if (frontierMode) {
    frontierBoulderArt.src = './art/frontier-boulder.webp';
    frontierLookoutArt.src = './art/frontier-lookout.webp';
    const images = [
      [frontierGroundArt, 'baiyang-ground'], [frontierRoadArt, 'baiyang-road'],
      [frontierVergeArt, 'baiyang-verge-atlas'], [frontierLowlandArt, 'lowland'],
      ...Object.entries(frontierWildArt).map(([name, image]) => [image, name]),
    ];
    let pending = images.length;
    const paintLoadedTerrain = () => {
      if (--pending) return;
      paintedArena = null;
      drawLand();
    };
    for (const [image, name] of images) {
      image.addEventListener('load', paintLoadedTerrain, { once: true });
      image.addEventListener('error', paintLoadedTerrain, { once: true });
      image.src = `./art/frontier-${name}.png`;
    }
  }
  syncArena();
  loadCombatSounds();
  resize();
  updateCamera(0, true);
  syncHUD();
  new ResizeObserver(resize).observe(canvas);
  requestAnimationFrame(frame);
})();
