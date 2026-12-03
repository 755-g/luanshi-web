(() => {
  'use strict';

  const artwork = new Image();
  artwork.src = './art/frontier-warhorse.webp';

  const WIDTH = 1536;
  const HEIGHT = 1024;
  const SCALE = .122;
  const ORIGIN_X = 856;
  const GROUND_Y = 1018;
  const SADDLE_X = -14;
  const SADDLE_Y = -88;
  const STRIDE_LENGTH = 220;
  const LAYER_SCALE = 1 / 3;

  // Each key gives the phase, forward hoof reach and hoof lift.
  const foreStride = [
    [0, 35, 0], [.11, 14, 0], [.28, -32, 0], [.39, -43, 14],
    [.56, -21, 39], [.72, 10, 43], [.87, 42, 24], [1, 35, 0],
  ];
  const hindStride = [
    [0, 31, 0], [.10, 7, 0], [.29, -36, 0], [.42, -47, 18],
    [.57, -25, 32], [.73, 12, 39], [.87, 35, 21], [1, 31, 0],
  ];
  const bodyStride = [
    [0, -4, -.035], [.12, -2, -.075], [.28, -7, -.115], [.39, -6, .035],
    [.52, -2, .08], [.66, -8, .035], [.81, -14, -.025], [1, -4, -.035],
  ];
  const walkStride = [
    [0, 19, 0], [.30, 1, 0], [.62, -19, 0], [.73, -13, 6],
    [.85, 6, 9], [.95, 17, 4], [1, 19, 0],
  ];
  const trotStride = [
    [0, 28, 0], [.21, 1, 0], [.46, -30, 0], [.60, -25, 18],
    [.74, -4, 24], [.89, 26, 15], [1, 28, 0],
  ];
  const walkBody = [
    [0, -1, .014], [.25, -3, -.016], [.50, -1, .012], [.75, -3, -.013], [1, -1, .014],
  ];
  const trotBody = [
    [0, -1, -.017], [.17, 2, .022], [.38, -8, -.025], [.50, -1, -.017],
    [.67, 2, .022], [.88, -8, -.025], [1, -1, -.017],
  ];
  const foreJump = [
    [0, 0, 0], [.055, 6, 0], [.12, -10, 18], [.23, -26, 44], [.38, -28, 47],
    [.54, -20, 43], [.64, 11, 28], [.72, 36, 9], [.77, 36, 0],
    [.86, 17, 0], [.94, -11, 4], [1, 0, 0],
  ];
  const hindJump = [
    [0, 0, 0], [.075, 16, 0], [.11, 10, 0], [.21, -27, 1], [.34, -42, 11],
    [.47, -44, 17], [.59, -26, 33], [.70, 8, 33], [.78, 26, 21],
    [.89, 21, 0], [.95, 0, 1], [1, 0, 0],
  ];
  // Saddle dip, body pitch and length change through the gather, push and landing.
  const bodyJump = [
    [0, 0, 0, 0], [.065, 7, -.10, -.05], [.12, 3, -.29, -.035], [.23, -4, -.31, .055],
    [.37, -7, -.13, .085], [.49, -6, -.01, .09], [.61, -4, .09, .07],
    [.77, 3, .24, .028], [.84, 9, .14, -.035], [.93, -2, -.045, .02], [1, 0, 0, 0],
  ];

  const tail = new Path2D('M120 447 H328 L331 596 L311 647 L290 688 L281 716 L272 776 L260 836 L231 890 H120 Z');
  const legs = [
    { cut: 'M456 596 H566 V660 L536 725 L525 819 L607 969 V992 H415 V717 L421 681 L436 633 Z',
      left: 415, right: 607, bottom: 992,
      root: { x: 513, y: 596 }, knee: { x: 461, y: 717 }, hoof: { x: 545, y: 963 },
      contact: 0, walkContact: 0, trotContact: 0, stride: hindStride, jump: hindJump, jumpLag: .07, bend: -1 },
    { cut: 'M1005 595 H1116 V654 L1092 728 L1131 1024 H986 V721 L990 660 Z',
      left: 986, right: 1131, bottom: 1024,
      root: { x: 1056, y: 595 }, knee: { x: 1024, y: 745 }, hoof: { x: 1070, y: 995 },
      contact: .34, walkContact: .25, trotContact: .5, stride: foreStride, jump: foreJump, jumpLag: .061, bend: 1 },
    { cut: 'M331 596 H456 L436 633 L421 681 L400 717 L392 1024 H231 V890 L260 836 L272 776 L281 716 L290 688 L311 647 Z',
      left: 231, right: 456, bottom: 1024,
      root: { x: 389, y: 596 }, knee: { x: 331, y: 705 }, hoof: { x: 305, y: 993 },
      contact: .11, walkContact: .5, trotContact: .5, stride: hindStride, jump: hindJump, jumpLag: 0, bend: -1 },
    { cut: 'M908 595 H1005 L990 660 L986 721 V1024 H833 V802 L871 725 Z',
      left: 833, right: 1005, bottom: 1024,
      root: { x: 961, y: 595 }, knee: { x: 926, y: 755 }, hoof: { x: 924, y: 1018 },
      contact: .46, walkContact: .75, trotContact: 0, stride: foreStride, jump: foreJump, jumpLag: 0, bend: 1 },
  ].map(leg => ({
    ...leg, mask: new Path2D(leg.cut),
    upper: Math.hypot(leg.knee.x - leg.root.x, leg.knee.y - leg.root.y),
    lower: Math.hypot(leg.hoof.x - leg.knee.x, leg.hoof.y - leg.knee.y),
  }));

  const body = new Path2D();
  body.rect(0, 0, WIDTH, HEIGHT);
  body.addPath(tail);
  for (const { mask } of legs) body.addPath(mask);
  let layers;

  function poseAt(frames, phase) {
    const end = frames.findIndex(([at]) => at > phase);
    if (end < 0) return frames.at(-1).slice(1);
    const previous = frames[end - 1];
    const next = frames[end];
    const weight = (phase - previous[0]) / (next[0] - previous[0]);
    return previous.slice(1).map((value, i) => value + (next[i + 1] - value) * weight);
  }

  function easeBetween(value, min, max) {
    const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
    return t * t * (3 - 2 * t);
  }

  function locomotionAt(speed) {
    const motion = easeBetween(speed, 8, 62);
    const trotBlend = easeBetween(speed, 108, 162);
    const gallop = easeBetween(speed, 200, 257);
    const walk = 1 - trotBlend;
    const trot = trotBlend - gallop;
    return { walk, trot, gallop, motion, effort: motion * (.30 * walk + .64 * trot + gallop),
      strideLength: 62 * walk + 126 * trot + 232 * gallop };
  }

  function reinPose(progress) {
    const amount = easeBetween(progress, 0, .43) * (1 - easeBetween(progress, .55, 1));
    const pitch = -.50 * amount;
    // Rotate the body around the hind feet and move the rider with the saddle.
    const saddleReach = SADDLE_X + 54;
    const sin = Math.sin(pitch);
    const cos = Math.cos(pitch);
    return { amount, pitch, shift: (cos - 1) * saddleReach - sin * SADDLE_Y,
      rise: -sin * saddleReach - (cos - 1) * SADDLE_Y, foreLift: 48 * amount, lean: -.48 * amount };
  }

  function blendStride(fast, walkFrames, trotFrames, walkPhase, trotPhase, { walk, trot, gallop }) {
    const slowPose = walk > 0 ? poseAt(walkFrames, walkPhase) : [0, 0];
    const trotPose = trot > 0 ? poseAt(trotFrames, trotPhase) : [0, 0];
    return [fast[0] * gallop + slowPose[0] * walk + trotPose[0] * trot,
      fast[1] * gallop + slowPose[1] * walk + trotPose[1] * trot];
  }

  function drawShadow(ctx, lift) {
    ctx.save();
    ctx.translate(-9, 0);
    ctx.scale(1 + lift * .004, .19);
    ctx.globalAlpha *= Math.exp(-lift * .023);
    const shade = ctx.createRadialGradient(0, 0, 7, 0, 0, 67);
    shade.addColorStop(0, '#170e0ca1');
    shade.addColorStop(.62, '#170e0c5c');
    shade.addColorStop(1, '#170e0c00');
    ctx.fillStyle = shade;
    ctx.fillRect(-67, -67, 134, 134);
    ctx.restore();
  }

  function bakeLayer(mask, x, y, width, height, rule = 'nonzero') {
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * LAYER_SCALE);
    canvas.height = Math.ceil(height * LAYER_SCALE);
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / width, canvas.height / height);
    ctx.translate(-x, -y);
    ctx.clip(mask, rule);
    ctx.drawImage(artwork, 0, 0, WIDTH, HEIGHT);
    return { canvas, x, y, width, height };
  }

  function prepareLayers() {
    // Cache the texture cuts at sprite resolution for scenes with several riders.
    return {
      body: bakeLayer(body, 0, 0, WIDTH, HEIGHT, 'evenodd'),
      tail: bakeLayer(tail, 120, 447, 211, 443),
      legs: legs.map(({ mask, left, right, bottom, root, knee }) => ({
        upper: bakeLayer(mask, left, root.y, right - left, knee.y + 18 - root.y),
        lower: bakeLayer(mask, left, knee.y - 18, right - left, bottom - knee.y + 18),
      })),
    };
  }

  function drawLayer(ctx, { canvas, x, y, width, height }) {
    ctx.drawImage(canvas, x, y, width, height);
  }

  function drawBone(ctx, layer, start, end, targetStart, targetEnd) {
    const sourceX = end.x - start.x;
    const sourceY = end.y - start.y;
    const targetX = targetEnd.x - targetStart.x;
    const targetY = targetEnd.y - targetStart.y;
    ctx.save();
    ctx.translate(targetStart.x, targetStart.y);
    ctx.rotate(Math.atan2(targetY, targetX));
    ctx.scale(Math.hypot(targetX, targetY) / Math.hypot(sourceX, sourceY), 1);
    ctx.rotate(-Math.atan2(sourceY, sourceX));
    ctx.translate(-start.x, -start.y);
    drawLayer(ctx, layer);
    ctx.restore();
  }

  function drawLeg(ctx, leg, texture, cycle, gait, bob, pitch, length, jump, locomotion, rear) {
    const phase = (cycle + 1 - leg.contact) % 1;
    const stride = poseAt(leg.stride, phase);
    const [extension, hoofLift] = locomotion ? blendStride(stride, walkStride, trotStride,
      (cycle + 1 - leg.walkContact) % 1, (cycle + 1 - leg.trotContact) % 1, locomotion) : stride;
    const jumpPhase = jump?.progress;
    const jumpFrame = jumpPhase == null ? null : Math.max(0, jumpPhase - leg.jumpLag * Math.sin(jumpPhase * Math.PI));
    const [reach, tuck] = jumpFrame == null ? [0, 0] : poseAt(leg.jump, jumpFrame);
    const articulation = Math.min(1, gait + (jump?.blend || 0) + (rear?.amount || 0));
    const energy = jump?.energy ?? 1;
    const fore = rear && leg.bend > 0 ? rear : null;
    const foot = (leg.hoof.x - ORIGIN_X) * SCALE + extension * gait + reach * energy - SADDLE_X -
      (rear?.shift || 0) - 25 * (fore?.amount || 0);
    const height = (leg.hoof.y - GROUND_Y) * SCALE - hoofLift * gait - tuck * energy - bob - SADDLE_Y - (fore?.foreLift || 0);
    // Undo the saddle transform so a planted hoof stays on the ground through the pitch.
    const sin = Math.sin(pitch);
    const cos = Math.cos(pitch);
    const hoof = {
      x: ORIGIN_X + (SADDLE_X + (cos * foot + sin * height) / length) / SCALE,
      y: GROUND_Y + (SADDLE_Y - sin * foot + cos * height) / SCALE,
    };
    const root = { x: leg.root.x, y: leg.root.y - 14 * articulation };
    const joint = globalThis.SkirmishRig.joint(root, hoof, leg.upper, leg.lower, leg.bend);
    const knee = {
      x: leg.knee.x + (joint.x - leg.knee.x) * articulation,
      y: leg.knee.y + (joint.y - leg.knee.y) * articulation,
    };

    drawBone(ctx, texture.lower, leg.knee, leg.hoof, knee, hoof);
    drawBone(ctx, texture.upper, leg.root, leg.knee, root, knee);
  }

  function drawTail(ctx, phase, gait) {
    ctx.save();
    const trail = -(.48 + .10 * Math.sin(2 * Math.PI * phase)) * gait;
    const rise = .19 * gait;
    ctx.transform(1, 0, trail, 1 - rise, -447 * trail, 447 * rise);
    drawLayer(ctx, layers.tail);
    ctx.restore();
  }

  function drawReins(ctx, bit, hand) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#4a3124';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bit.x, bit.y);
    ctx.quadraticCurveTo((bit.x + hand.x) / 2, (bit.y + hand.y) / 2 + 4, hand.x, hand.y);
    ctx.stroke();
    ctx.strokeStyle = '#a38058';
    ctx.lineWidth = .55;
    ctx.stroke();
  }

  function drawHoofDust(ctx, phase, contact, duration, x, trail, strength) {
    const age = (phase - contact) / duration;
    if (age <= 0 || age >= 1) return;
    ctx.save();
    ctx.fillStyle = '#c5a575';
    for (let i = 0; i < 5; i++) {
      const spread = i - 2;
      ctx.globalAlpha = strength * (1 - age) ** 2 * Math.min(1, age * 11);
      ctx.beginPath();
      ctx.ellipse(x + spread * (5 + age * 13) - age * trail, 2 - age * (8 + i % 2 * 9),
        3 + age * 10, 1.5 + age * 3.5, spread * .12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function draw(ctx, cycle = 0, gait = 0, mounted = false, jump = null, locomotion = null,
    { rear = null, rider = null, farRider = null, grip = null } = {}) {
    if (!artwork.naturalWidth) return -(jump?.height || 0);
    const phase = cycle % 1;
    const bodyPose = poseAt(bodyStride, phase);
    const [lift, cant] = locomotion ? blendStride(bodyPose, walkBody, trotBody, phase, phase, locomotion) : bodyPose;
    const effort = (locomotion?.effort ?? gait) * (1 - (rear?.amount || 0));
    const [gather, jumpPitch, stretch] = jump?.progress == null ? [0, 0, 0] : poseAt(bodyJump, jump.progress);
    const energy = jump?.energy ?? 1;
    const bob = lift * gait + gather * energy - (rear?.rise || 0);
    const pitch = cant * gait + jumpPitch * energy + (rear?.pitch || 0);
    const length = 1 + stretch * energy;
    const elevation = (jump?.height || 0) - bob;
    drawShadow(ctx, rear ? 0 : Math.max(0, elevation));
    if (jump?.progress != null) {
      drawHoofDust(ctx, jump.progress, .10, .23, -62, 49 * energy, .45);
      drawHoofDust(ctx, jump.progress, .77, .23, 44, 52 * energy, .53);
      drawHoofDust(ctx, jump.progress, .89, .11, -47, 27 * energy, .36);
    }
    ctx.save();
    ctx.translate(rear?.shift || 0, -elevation);
    farRider?.();
    ctx.save();
    ctx.translate(SADDLE_X, SADDLE_Y);
    ctx.rotate(pitch);
    ctx.scale(length, 1);
    ctx.translate(-SADDLE_X, -SADDLE_Y);
    ctx.scale(SCALE, SCALE);
    ctx.translate(-ORIGIN_X, -GROUND_Y);
    if (gait > .03 || jump?.blend > 0 || rear?.amount > 0) {
      layers ??= prepareLayers();
      const trail = jump?.progress == null ? 0 : Math.sin(Math.PI * jump.progress) * jump.blend * energy;
      drawTail(ctx, phase, Math.max(effort, 1.17 * trail));
      for (let i = 0; i < legs.length; i++) {
        drawLeg(ctx, legs[i], layers.legs[i], phase, gait, bob, pitch, length, jump, locomotion, rear);
      }
      drawLayer(ctx, layers.body);
    } else {
      ctx.drawImage(artwork, 0, 0, WIDTH, HEIGHT);
    }
    ctx.restore();
    if (mounted || rider) {
      // Both the saddle and the bridle come from the same transform that moved the horse.
      const cos = Math.cos(pitch);
      const sin = Math.sin(pitch);
      const onHorse = (x, y) => ({
        x: SADDLE_X + x * length * cos - y * sin,
        y: SADDLE_Y + x * length * sin + y * cos,
      });
      const bit = onHorse(62, -2);
      if (rider) {
        rider({ saddle: onHorse(0, 0), stirrup: onHorse(3, 37), bit, pitch });
      } else {
        const lean = .22 + .32 * effort + (jump?.lean || 0) + (rear?.lean || 0);
        drawReins(ctx, bit, grip ?? { x: SADDLE_X + 27 * Math.cos(lean) + 12 * Math.sin(lean),
          y: SADDLE_Y + 27 * Math.sin(lean) - 12 * Math.cos(lean) });
      }
    }
    ctx.restore();
    return -elevation;
  }

  function hoofContact(from, to, locomotion) {
    for (const leg of legs) {
      const phase = locomotion.gallop >= locomotion.trot && locomotion.gallop >= locomotion.walk ? leg.contact
        : locomotion.trot >= locomotion.walk ? leg.trotContact : leg.walkContact;
      if (Math.floor(from - phase) === Math.floor(to - phase)) continue;
      const [reach] = blendStride(poseAt(leg.stride, (phase + 1 - leg.contact) % 1), walkStride, trotStride,
        (phase + 1 - leg.walkContact) % 1, (phase + 1 - leg.trotContact) % 1, locomotion);
      return (leg.hoof.x - ORIGIN_X) * SCALE + reach * locomotion.motion;
    }
    return null;
  }

  globalThis.SkirmishHorse = { draw, drawReins, drawHoofDust, hoofContact, strideLength: STRIDE_LENGTH, locomotionAt, reinPose,
    saddle: Object.freeze({ x: SADDLE_X, y: SADDLE_Y }),
    ready: () => Boolean(artwork.naturalWidth) };
})();
