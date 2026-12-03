(() => {
  'use strict';

  const CELL_WIDTH = 512;
  const STRIDE_LENGTH = 112;
  const TAU = Math.PI * 2;
  const sheets = [
    ['ground', 360, 2.70], ['cuts-a', 360, 2.70], ['cuts-b', 360, 2.70],
    ['extras', 360, 2.70], ['rider', 360, 2.52], ['links', 528, 2.95], ['rider-links', 528, 3.25],
  ];

  // Each cell is one cutout. The anchor is under the hips on foot and at the seat
  // on horseback. A second point, when present, marks the spearhead or rein hand.
  function cels(sheet, marks) {
    const [, height, scale] = sheets[sheet];
    return marks.map(([x, y, pointX, pointY], index) => ({
      sheet,
      crop: [index % 4 * CELL_WIDTH, Math.floor(index / 4) * height, CELL_WIDTH, height],
      x: -(x + 64) / scale,
      y: -(y + 8) / scale,
      scale,
      point: pointX === undefined ? null : [(pointX - x) / scale, (pointY - y) / scale],
    }));
  }

  const ground = cels(0, [
    [233, 314], [235, 314],
    [233, 312], [237, 310], [231, 313], [236, 302], [221, 307], [222, 307],
    [224, 307], [228, 236], [216, 300], [216, 307],
  ]);
  const a = cels(1, [
    [176, 318], [197, 319, 34, 20], [181, 319, 363, 298], [171, 319, 374, 284],
    [148, 304], [170, 303, 366, 276], [151, 304, 387, 260], [225, 305, 23, 255],
    [209, 308], [221, 304, -6, 160], [175, 303, 408, 133], [175, 317, 365, 9],
  ]);
  const b = cels(2, [
    [167, 327], [198, 272, 351, 7], [181, 326, 359, 324], [176, 324, 347, 323],
    [230, 311], [186, 309], [191, 306, 380, 141], [191, 302, 373, 80],
    [193, 236], [177, 287, 360, 286], [178, 314, 365, 313], [173, 313, 367, 193],
  ]);
  const extra = cels(3, [
    [222, 327], [208, 326, 28, 35], [177, 326, 441, 126], [215, 327, 361, 10],
    [192, 327, 350, 12], [188, 327, 383, 112], [174, 327, 363, 270], [196, 327, 10, 22],
    [217, 301], [169, 308], [174, 301], [180, 291],
  ]);
  const rider = cels(4, [
    [205, 143, 279, 118], [205, 141, 285, 108], [192, 132, 282, 101], [206, 129, 332, 86],
    [196, 140], [184, 142, 351, 18], [174, 142, 355, 204], [176, 141, 366, 219],
    [157, 139, 369, 181], [191, 142, 368, 118], [167, 143, 361, 84], [216, 142, 22, 48],
    [196, 148], [181, 142, 325, 9], [178, 149, 367, 213], [189, 144, 295, 101],
  ]);
  const link = cels(5, [
    [174, 439, 365, 66], [153, 432, 374, 389], [187, 436, 379, 260], [172, 400, 363, 363],
    [187, 432, 405, 278], [177, 436, 383, 84], [142, 439, 387, 234], [165, 362, 363, 229],
  ]);
  const riderLink = cels(6, [
    [163, 274], [169, 274, 372, 171], [153, 274, 382, 325], [256, 277, 10, 198],
    [174, 272, 368, 95], [173, 271, 380, 356], [176, 263], [220, 278, 357, 217],
  ]);

  // Windup and follow-through sample their own normalized clocks. Contact
  // always plays when the rules release the strike, including held combos and AI.
  const swings = [
    { wind: [[0, a[0]], [.29, a[1]], [.76, link[0]]], contact: a[2], follow: [[.46, a[3]]], from: link[0], bend: -25 },
    { wind: [[0, a[4]], [.25, a[5]], [.65, link[1]]], contact: a[6], follow: [[.49, a[7]]], from: a[5], bend: 27 },
    { wind: [[0, a[8]], [.33, a[9]], [.75, link[2]]], contact: a[10], follow: [[.64, a[11]]], from: a[9], bend: 38 },
    { wind: [[0, b[0]], [.26, b[1]], [.72, link[3]]], contact: b[2], follow: [[.42, b[3]]], from: b[1], bend: -22, heavy: true },
    { wind: [[0, b[4]], [.26, b[5]], [.75, link[4]]], contact: b[6],
      follow: [[.29, link[5]], [.56, b[7]], [.82, ground[0]]], from: link[4], bend: 48, heavy: true },
  ];
  const skill = { wind: [[0, extra[0]], [.30, extra[1]], [.77, link[6]]], contact: extra[2],
    follow: [[.34, extra[3]], [.81, ground[0]]], from: extra[1], bend: 46, heavy: true };
  const aerial = { wind: [[0, b[8]], [.29, link[7]], [.58, b[9]]], contact: b[10],
    follow: [[.32, b[11]], [.76, ground[0]]], from: link[7], bend: -22, heavy: true };
  const mountedSwings = [
    { wind: [[0, rider[4]], [.26, riderLink[0]], [.51, rider[5]], [.77, riderLink[1]]],
      contact: rider[6], follow: [[.43, rider[7]]], from: rider[5], bend: -26 },
    { wind: [[0, rider[8]], [.46, rider[9]]], contact: rider[10],
      follow: [[.32, riderLink[2]], [.59, riderLink[3]], [.83, rider[11]]], from: rider[8], bend: 24 },
    { wind: [[0, rider[12]], [.31, rider[13]], [.74, riderLink[4]]], contact: rider[14],
      follow: [[.23, riderLink[5]], [.60, rider[15]], [.84, rider[0]]], from: rider[13], bend: -25, heavy: true },
  ];

  const fraction = (left, duration) => Math.max(0, Math.min(1, 1 - left / duration));
  const cycle = phase => phase - Math.floor(phase);
  const sample = (frames, t) => frames.findLast(([mark]) => t >= mark)?.[1];

  function comboFrame(combo, tracks) {
    return combo?.left > .17 ? tracks[combo.stage - 2]?.follow.at(-1)[1] : null;
  }

  function mountedFrame(unit, reducedMotion, horseGait) {
    if (unit.stagger > 0) return { frame: riderLink[6] };
    const previous = unit.combo?.mounted && comboFrame(unit.combo, mountedSwings);
    if (previous) return { frame: previous };
    if (reducedMotion) return { frame: rider[0], reins: true };
    if (unit.jump?.mounted) {
      const t = fraction(unit.jump.left, unit.jump.duration);
      return { frame: t < .21 ? rider[2] : t < .71 ? rider[3] : riderLink[7], reins: true };
    }
    const step = Math.floor(cycle(unit.horseCycle || 0) * 4);
    return { frame: rider[horseGait > .58 ? [1, 2, 2, 1][step] : 0], reins: true };
  }

  function swingFrame(track, action, reducedMotion) {
    if (!action.hit) {
      const progress = fraction(action.left, action.windup);
      const frame = reducedMotion ? track.wind[0][1] : sample(track.wind, progress);
      return { frame, progress };
    }
    const age = Math.max(0, action.recovery - action.left);
    const frame = reducedMotion ? track.contact : sample(track.follow, fraction(action.left, action.recovery)) ?? track.contact;
    return { frame, trail: track, age };
  }

  function selectFrame(unit, reducedMotion, mounted, horseGait, now) {
    if (!mounted && (unit.hp <= 0 || unit.falling)) return { frame: extra[11] };
    const { action, combo, jump, flourish, flourishExit, phase = 0, gait = 0 } = unit;
    const stage = action?.attackStage;
    const track = mounted ? action?.mounted && mountedSwings[stage - 1]
      : action?.aerial ? aerial : action?.kind === 'skill' ? skill : swings[stage - 1];
    if (track) {
      const pose = swingFrame(track, action, reducedMotion);
      if (track === swings[3] && pose.progress > .18 && !reducedMotion) {
        pose.lift = 40 * Math.sin(Math.PI * (pose.progress - .18) / .82);
      }
      return pose;
    }
    if (mounted) return mountedFrame(unit, reducedMotion, horseGait);
    if (unit.stagger > 0) return { frame: extra[9] };
    if (unit.dash > 0) return { frame: extra[8] };
    if (jump) {
      const t = fraction(jump.left, jump.duration);
      return { frame: ground[t < .14 ? 8 : t < .51 ? 9 : t < .89 ? 10 : 11] };
    }
    if (flourish || flourishExit?.weight > .52) {
      const index = reducedMotion ? 1 : Math.floor(cycle((flourish ?? flourishExit).phase) * 4);
      return { frame: extra[4 + index], recoil: unit.flourishRecoil };
    }
    if (unit.medicine?.bandageLeft > 0) return { frame: extra[10] };
    const previous = !combo?.mounted && comboFrame(combo, swings);
    if (previous) return { frame: previous };
    if (gait > .18) {
      return { frame: ground[reducedMotion ? 2 : 2 + Math.floor(cycle(phase / TAU) * 6)] };
    }
    return { frame: ground[reducedMotion ? 0 : Math.floor(now * 1.85 + (unit.index || 0) * .2) % 2] };
  }

  function trace(ctx, { from, contact, bend, heavy }, age) {
    const fade = 1 - age / (heavy ? .17 : .115);
    if (fade <= 0) return;
    const [x, y] = from.point;
    const [tipX, tipY] = contact.point;
    const cx = (x + tipX) / 2 + Math.min(28, Math.abs(tipX - x) * .19);
    const cy = (y + tipY) / 2 + bend;
    const gradient = ctx.createLinearGradient(x, y, tipX, tipY);
    gradient.addColorStop(0, heavy ? '#ecc48200' : '#b4e9f700');
    gradient.addColorStop(.7, heavy ? '#eec38b95' : '#a7dfec8c');
    gradient.addColorStop(1, heavy ? '#fff0d1e6' : '#e7f9ffec');
    ctx.save();
    ctx.globalAlpha *= fade * fade * .88;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(cx, cy, tipX, tipY);
    ctx.quadraticCurveTo(cx - 7, cy - Math.sign(bend) * (heavy ? 15 : 10), x, y);
    ctx.fill();
    ctx.restore();
  }

  function create() {
    const images = sheets.map(([name]) => {
      const art = new Image();
      art.src = './art/vanguard-' + name + '.webp';
      return art;
    });

    const saddle = () => globalThis.SkirmishHorse.saddle;
    const tilt = (reducedMotion, horseGait, jumpLean) => reducedMotion ? 0 : .035 * horseGait + .20 * jumpLean;

    function reinGrip(unit, reducedMotion, horseGait, jumpLean) {
      if (unit.action?.mounted) return null;
      const { frame, reins } = mountedFrame(unit, reducedMotion, horseGait);
      if (!reins) return null;
      const [x, y] = frame.point;
      const seat = saddle();
      const angle = tilt(reducedMotion, horseGait, jumpLean);
      return { x: seat.x + x * Math.cos(angle) - y * Math.sin(angle),
        y: seat.y + x * Math.sin(angle) + y * Math.cos(angle) };
    }

    function draw(ctx, unit, reducedMotion, elevation = 0, mounted = false, horseGait = 0, jumpLean = 0) {
      const { frame, lift = 0, trail, age, recoil = 0 } =
        selectFrame(unit, reducedMotion, mounted, horseGait, performance.now() / 1000);
      const air = elevation + lift;
      const image = images[frame.sheet];
      if (!image.naturalWidth) return air;
      const [, , width, height] = frame.crop;
      ctx.save();
      if (mounted) {
        const seat = saddle();
        ctx.translate(seat.x, seat.y - air);
        ctx.rotate(tilt(reducedMotion, horseGait, jumpLean));
      } else {
        ctx.translate(reducedMotion ? 0 : -4 * recoil, -air);
      }
      if (trail && !reducedMotion) trace(ctx, trail, age);
      if (unit.flash > 0) ctx.filter = 'brightness(1.28)';
      ctx.drawImage(image, ...frame.crop, frame.x, frame.y, width / frame.scale, height / frame.scale);
      ctx.restore();
      return air;
    }

    function slamPoint(diving) {
      return (diving ? aerial : swings[3]).contact.point[0];
    }

    return { draw, reinGrip, strideLength: STRIDE_LENGTH, slamPoint };
  }

  globalThis.SkirmishCommander = { create };
})();
