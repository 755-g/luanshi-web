(() => {
  'use strict';

  const CELL_WIDTH = 512;
  const FINISH_SETTLE = .63;
  const STRIDE_LENGTH = 112;
  const STIRRUP_DEPTH = 38;
  const TAU = Math.PI * 2;
  const sheets = [
    ['ground', 360, 2.70], ['cuts-a', 360, 2.70], ['cuts-b', 360, 2.70],
    ['extras', 360, 2.70], ['rider', 360, 2.52], ['links', 528, 2.95], ['rider-links', 528, 3.25],
    ['turn', 528, 3.12], ['finish', 528, 2.96], ['swing-links', 528, 3.26],
  ];

  // Each cell is one cutout. The anchor is under the hips on foot and at the seat
  // on horseback. A second point, when present, marks the spearhead or rein hand.
  function cels(sheet, marks, scales = {}) {
    const [, height, defaultScale] = sheets[sheet];
    return marks.map(([x, y, pointX, pointY], index) => {
      const scale = scales[index] ?? defaultScale;
      return {
        sheet,
        crop: [index % 4 * CELL_WIDTH, Math.floor(index / 4) * height, CELL_WIDTH, height],
        x: -(x + 64) / scale,
        y: -(y + 8) / scale,
        scale,
        point: pointX === undefined ? null : [(pointX - x) / scale, (pointY - y) / scale],
      };
    });
  }

  const ground = cels(0, [
    [233, 314], [235, 314],
    [233, 312], [237, 310], [231, 313], [236, 302], [221, 307], [222, 307],
    [224, 307], [228, 236], [216, 300], [216, 307],
  ]);
  const a = cels(1, [
    [176, 318], [188, 319, 34, 20], [178, 319, 363, 298], [181, 319, 374, 284],
    [148, 304], [155, 303, 366, 276], [165, 304, 387, 260], [231, 305, 23, 255],
    [209, 308], [221, 304, -6, 160], [175, 303, 408, 133], [175, 317, 365, 9],
  ]);
  const b = cels(2, [
    [151, 327], [198, 272, 351, 7], [181, 326, 359, 324], [176, 324, 347, 323],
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
    [160, 439, 365, 66], [177, 432, 374, 389], [187, 436, 379, 260], [172, 400, 363, 363],
    [187, 432, 405, 278], [177, 436, 383, 84], [142, 439, 387, 234], [165, 362, 363, 229],
  ]);
  const riderLink = cels(6, [
    [163, 274], [169, 274, 372, 171], [153, 274, 382, 325], [256, 277, 10, 198],
    [174, 272, 368, 95], [173, 271, 380, 356], [176, 263], [220, 278, 357, 217],
  ]);
  const turn = cels(7, [
    [232, 444], [213, 443], [235, 445], [232, 444],
    [165, 436], [142, 431], [157, 432, 410, 243], [174, 438],
  ]);
  // Register the whole finishing cels to the lead sole and eye line of the slam.
  // The small shear keeps the eye line steady while the shoulder carries the sweep.
  const finishShear = [.15, .12, .072, .072, .035, 0, .029, -.049];
  const finish = cels(8, [
    [189, 431], [188, 431], [188, 431], [189, 431],
    [188, 431, 389, 248], [185, 431], [187, 431], [216, 431],
  ], { 0: 3.09, 1: 3.10, 2: 3.10, 3: 3.10, 4: 3.27, 6: 3.10, 7: 2.94 })
    .map((frame, index) => ({ ...frame, shear: finishShear[index] }));
  const swingLink = cels(9, [
    [218, 459], [199, 464], [190, 458], [174, 461],
    [222, 454], [215, 456], [190, 459], [242, 461],
  ], { 4: 3.74, 5: 3.79, 6: 3.44 });

  // Trace the far thigh and boot in each original cel. Both passes still use
  // the same full sprite and saddle anchor, with the horse between the passes.
  const riderLegs = [
      [[223, 137], [239, 145], [252, 164], [242, 178], [231, 212], [238, 235], [283, 245], [300, 183], [293, 131]],
      [[222, 134], [236, 144], [247, 160], [239, 172], [225, 211], [236, 233], [278, 245], [293, 180], [284, 128]],
      [[228, 133], [243, 143], [253, 157], [240, 174], [224, 202], [226, 228], [264, 240], [284, 145], [270, 122]],
      [[224, 120], [247, 124], [249, 141], [236, 153], [216, 168], [200, 182], [212, 187], [269, 169], [273, 122]],
      [[218, 135], [237, 145], [251, 166], [239, 180], [224, 215], [233, 236], [275, 245], [292, 176], [291, 128]],
      [[216, 137], [230, 146], [242, 165], [232, 178], [217, 215], [225, 236], [257, 245], [278, 176], [270, 126]],
      [[207, 137], [222, 148], [231, 166], [220, 180], [206, 211], [216, 234], [243, 237], [253, 172], [240, 145]],
      [[204, 139], [216, 151], [224, 166], [211, 179], [195, 210], [207, 228], [237, 244], [237, 180], [232, 153]],
      [[218, 149], [229, 157], [233, 166], [211, 184], [200, 214], [210, 233], [245, 241], [260, 156]],
      [[212, 136], [226, 147], [230, 160], [222, 174], [207, 212], [215, 232], [249, 243], [266, 171], [265, 128]],
      [[195, 135], [211, 145], [218, 163], [210, 177], [195, 214], [202, 234], [239, 243], [251, 171], [244, 128]],
      [[238, 137], [250, 146], [258, 161], [250, 174], [232, 215], [243, 235], [279, 243], [288, 173], [284, 131]],
      [[222, 140], [238, 150], [252, 167], [243, 180], [229, 215], [235, 236], [272, 244], [292, 173], [288, 134]],
      [[207, 137], [222, 149], [234, 163], [224, 178], [204, 216], [208, 234], [242, 244], [264, 171], [263, 125]],
      [[204, 148], [216, 155], [223, 169], [214, 184], [201, 218], [208, 237], [239, 245], [255, 176], [248, 151]],
      [[214, 136], [232, 147], [241, 166], [230, 181], [214, 215], [219, 236], [260, 246], [278, 176], [277, 128]],
  ];
  const linkedRiderLegs = [
      [[198, 275], [226, 291], [237, 314], [221, 335], [202, 372], [207, 395], [245, 415], [278, 318], [268, 265]],
      [[200, 268], [224, 285], [233, 313], [221, 335], [201, 373], [203, 390], [245, 415], [268, 313], [268, 259]],
      [[212, 315], [211, 343], [187, 377], [191, 391], [205, 409], [224, 409], [219, 372], [238, 325]],
      [[249, 336], [271, 333], [274, 353], [261, 374], [262, 393], [270, 410], [236, 410], [229, 362]],
      [[189, 268], [220, 281], [234, 303], [222, 324], [198, 365], [199, 386], [233, 411], [274, 308], [263, 256]],
      [[208, 284], [219, 298], [208, 320], [189, 357], [188, 374], [207, 396], [233, 397], [240, 299]],
      [[235, 263], [257, 278], [262, 302], [251, 313], [231, 313], [235, 337], [239, 346], [226, 363], [226, 387], [259, 401], [286, 325], [305, 268]],
      [[257, 275], [276, 299], [275, 320], [263, 342], [243, 369], [249, 396], [286, 414], [323, 322], [313, 265]],
  ];
  const farLegs = new Map([
    ...rider.map((frame, i) => [frame, riderLegs[i]]),
    ...riderLink.map((frame, i) => [frame, linkedRiderLegs[i]]),
  ]);

  // Windup and follow-through sample their own normalized clocks. Contact
  // always plays when the rules release the strike, including held combos and AI.
  const swings = [
    { wind: [[0, a[0]], [.29, a[1]], [.76, link[0]]], contact: a[2], follow: [[.46, a[3]]] },
    { wind: [[0, a[3]], [.25, a[5]], [.72, link[1]]], contact: a[6], follow: [[.49, a[7]]] },
    {
      lead: a[7],
      wind: [[0, turn[0]], [.16, turn[1]], [.29, turn[2]], [.42, turn[3]], [.55, swingLink[0]],
        [.68, swingLink[1]], [.85, swingLink[6]]],
      contact: turn[6], follow: [[.28, swingLink[2]], [.72, swingLink[3]]],
    },
    { wind: [[0, b[0]], [.16, turn[7]], [.32, b[1]], [.72, link[3]]], contact: b[2], follow: [[.42, b[3]]] },
    {
      lead: b[3],
      wind: [[0, finish[0]], [.23, finish[1]], [.50, finish[2]], [.78, finish[3]]],
      contact: finish[4], follow: [[.24, finish[6]], [FINISH_SETTLE, finish[7]]],
    },
  ];
  const skill = { wind: [[0, extra[0]], [.30, extra[1]], [.77, link[6]]], contact: extra[2],
    follow: [[.34, extra[3]], [.81, ground[0]]], from: extra[1], bend: 46, heavy: true };
  const spearCounter = { wind: [[0, extra[4]], [.22, link[0]], [.65, link[4]]], contact: extra[2],
    follow: [[.43, link[4]], [.77, extra[5]]], from: link[0], bend: -16 };
  const aerial = { wind: [[0, b[8]], [.29, link[7]], [.58, b[9]]], contact: b[10],
    follow: [[.32, b[11]], [.76, ground[0]]], from: link[7], bend: -22, heavy: true };
  const mountedSwings = [
    { wind: [[0, rider[4]], [.26, riderLink[0]], [.57, rider[5]], [.84, riderLink[1]]],
      contact: rider[6], follow: [[.55, rider[7]]], pitch: .10 },
    { wind: [[0, rider[8]], [.53, rider[9]]], contact: rider[10],
      follow: [[.28, riderLink[2]], [.53, riderLink[3]], [.78, rider[11]]], pitch: .045 },
    { wind: [[0, rider[12]], [.22, rider[13]], [.80, riderLink[4]]], contact: rider[14],
      follow: [[.28, riderLink[5]], [.67, rider[15]], [.88, rider[0]]], pitch: .16 },
  ];

  const fraction = (left, duration) => Math.max(0, Math.min(1, 1 - left / duration));
  const cycle = phase => phase - Math.floor(phase);
  const sample = (frames, t) => frames.findLast(([mark]) => t >= mark)?.[1];

  function saddlePitch(track, action) {
    if (action.hit) {
      const recovery = fraction(action.left, action.recovery);
      return track.pitch * (1 - recovery ** 2);
    }
    const windup = fraction(action.left, action.windup);
    return track.pitch * (windup ** 7 - .46 * Math.sin(Math.PI * windup));
  }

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
    if (!horseGait) return { frame: rider[0], reins: true };
    // The saddle peaks near the end of the stride. The knees give as it rises,
    // and the shoulders follow a little later while the boots stay near the irons.
    const stride = ((unit.horseCycle ?? 0) - .81) * TAU;
    const seatDrop = horseGait * (-.9 + 1.7 * Math.cos(stride));
    const carry = {
      seatDrop,
      stretch: 1 - seatDrop / STIRRUP_DEPTH,
      shear: -horseGait * (.105 + .044 * Math.sin(stride)),
    };
    return { frame: rider[0], reins: true, carry };
  }

  function swingFrame(track, action, reducedMotion) {
    if (!action.hit) {
      const progress = fraction(action.left, action.windup);
      const linked = track.lead && action.chain > .62 && progress < .075;
      const frame = reducedMotion ? track.wind[0][1] : linked ? track.lead : sample(track.wind, progress);
      return { frame, progress };
    }
    const age = Math.max(0, action.recovery - action.left);
    const frame = reducedMotion ? track.contact : sample(track.follow, fraction(action.left, action.recovery)) ?? track.contact;
    return { frame, trail: track.from ? track : null, age };
  }

  function selectFrame(unit, reducedMotion, mounted, horseGait, now) {
    if (!mounted && (unit.hp <= 0 || unit.falling)) return { frame: extra[11] };
    const { action, combo, jump, flourish, flourishExit, spearGuard, phase = 0, gait = 0 } = unit;
    const stage = action?.attackStage;
    if (!mounted && action?.kind === 'counter') {
      const pose = swingFrame(spearCounter, action, reducedMotion);
      if (!action.hit) pose.recoil = 1.5 * Math.max(0, 1 - pose.progress / .42) ** 2;
      return pose;
    }
    const track = mounted ? action?.mounted && mountedSwings[stage - 1]
      : action?.aerial ? aerial : action?.kind === 'skill' ? skill : swings[stage - 1];
    if (track) {
      const pose = swingFrame(track, action, reducedMotion);
      if (mounted && !reducedMotion) pose.pitch = saddlePitch(track, action);
      if (track === swings[3] && pose.progress > .18 && !reducedMotion) {
        pose.lift = 40 * Math.sin(Math.PI * (pose.progress - .18) / .82);
      }
      if (pose.frame === finish[7] && !reducedMotion) {
        const t = (fraction(action.left, action.recovery) - FINISH_SETTLE) / (1 - FINISH_SETTLE);
        pose.stretch = .94 + .16 * t * t * (3 - 2 * t);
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
    if (spearGuard) return { frame: !reducedMotion && spearGuard.age < .055 ? extra[5] : extra[4] };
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

    const legMasks = new Map();
    function legMask(frame) {
      if (legMasks.has(frame)) return legMasks.get(frame);
      const far = new Path2D();
      for (const [index, [x, y]] of farLegs.get(frame).entries()) {
        const px = frame.x + (x + 64) / frame.scale;
        const py = frame.y + (y + 8) / frame.scale;
        if (index === 0) far.moveTo(px, py);
        else far.lineTo(px, py);
      }
      far.closePath();
      const near = new Path2D(far);
      near.rect(frame.x, frame.y, frame.crop[2] / frame.scale, frame.crop[3] / frame.scale);
      const mask = { near, far };
      legMasks.set(frame, mask);
      return mask;
    }

    const saddle = () => globalThis.SkirmishHorse.saddle;
    const tilt = (reducedMotion, horseGait, jumpLean) => reducedMotion ? 0 : .035 * horseGait + .20 * jumpLean;

    function reinGrip(unit, reducedMotion, horseGait, jumpLean) {
      if (unit.action?.mounted) return null;
      const { frame, reins, carry } = mountedFrame(unit, reducedMotion, horseGait);
      if (!reins) return null;
      let [x, y] = frame.point;
      if (carry) {
        x += y * carry.shear;
        y = y * carry.stretch + carry.seatDrop;
      }
      const seat = saddle();
      const angle = tilt(reducedMotion, horseGait, jumpLean);
      return { x: seat.x + x * Math.cos(angle) - y * Math.sin(angle),
        y: seat.y + x * Math.sin(angle) + y * Math.cos(angle) };
    }

    function draw(ctx, unit, reducedMotion, elevation = 0, mounted = false, horseGait = 0, jumpLean = 0, behindHorse = false) {
      const { frame, lift = 0, trail, age, recoil = 0, pitch = 0, stretch = 1, carry } =
        selectFrame(unit, reducedMotion, mounted, horseGait, performance.now() / 1000);
      const air = elevation + lift;
      const image = images[frame.sheet];
      if (!image.naturalWidth) return air;
      const [, , width, height] = frame.crop;
      ctx.save();
      if (mounted) {
        const seat = saddle();
        ctx.translate(seat.x, seat.y - air);
        ctx.rotate(tilt(reducedMotion, horseGait, jumpLean) + pitch);
        if (carry) ctx.transform(1, 0, carry.shear, carry.stretch, 0, carry.seatDrop);
      } else {
        ctx.translate(reducedMotion ? 0 : -4 * recoil, -air);
        if (frame.shear || stretch !== 1) ctx.transform(1, 0, frame.shear ?? 0, stretch, 0, 0);
      }
      if (!mounted && trail && !reducedMotion) trace(ctx, trail, age);
      if (mounted) {
        const mask = legMask(frame);
        ctx.clip(behindHorse ? mask.far : mask.near, 'evenodd');
      }
      if (behindHorse) ctx.filter = unit.flash > 0 ? 'brightness(.98)' : 'brightness(.76)';
      else if (unit.flash > 0) ctx.filter = 'brightness(1.28)';
      ctx.drawImage(image, ...frame.crop, frame.x, frame.y, width / frame.scale, height / frame.scale);
      ctx.restore();
      return air;
    }

    function drawFarLeg(ctx, unit, reducedMotion, horseGait, jumpLean) {
      draw(ctx, unit, reducedMotion, 0, true, horseGait, jumpLean, true);
    }

    function slamPoint(diving) {
      return (diving ? aerial : swings[3]).contact.point[0];
    }

    function mountedTip(stage) {
      const { contact, pitch } = mountedSwings[stage - 1];
      const [x, y] = contact.point;
      const seat = saddle();
      return [seat.x + x * Math.cos(pitch) - y * Math.sin(pitch), seat.y + x * Math.sin(pitch) + y * Math.cos(pitch)];
    }

    function groundTip(stage) {
      const { point: [x, y], shear = 0 } = swings[stage - 1].contact;
      return [x + y * shear, y];
    }

    return { draw, drawFarLeg, reinGrip, strideLength: STRIDE_LENGTH, slamPoint, mountedTip, groundTip };
  }

  globalThis.SkirmishCommander = { create };
})();
