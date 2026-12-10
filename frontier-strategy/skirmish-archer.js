(() => {
  'use strict';

  const ARROW_HEIGHT = 75;
  const STRING_HAND_REACH = 5.4;
  const HIT_BRIGHTNESS = 1.48;
  const atlas = new Image();
  const parts = {
    torso: { crop: [108, 4, 337, 500], top: [304, 478] },
    pauldron: { crop: [668, 111, 184, 142], top: [769, 184] },
    sleeve: { crop: [669, 245, 183, 189], top: [757, 250], bottom: [735, 402], width: .081 },
    bracer: { crop: [1186, 110, 163, 337], top: [1253, 152], bottom: [1306, 414], width: .077 },
    thigh: { crop: [139, 554, 245, 430], top: [280, 580], bottom: [254, 953], width: .074 },
    greave: { crop: [674, 532, 173, 379], top: [763, 557], bottom: [750, 889], width: .085 },
    boot: { crop: [681, 878, 214, 101], top: [750, 889] },
    quiver: { crop: [1144, 521, 240, 452], top: [1322, 892] },
  };
  // Keep the collar and harness, and leave the atlas's fixed shoulder pads out of the torso layer.
  const torsoOutline = [
    [108, 4], [445, 4], [445, 198], [363, 205], [379, 213], [387, 227], [395, 250],
    [402, 277], [408, 313], [408, 346], [420, 504], [175, 504], [170, 374], [169, 360],
    [193, 362], [214, 351], [231, 334], [244, 314], [251, 290], [251, 268], [244, 247],
    [237, 228], [224, 212], [208, 203], [108, 195],
  ];
  const fabrics = {
    ally: { shade: '#24433d', mid: '#486d5c', light: '#85ad8f' },
    enemy: { shade: '#592f30', mid: '#8d4d43', light: '#bf8b72' },
    third: { shade: '#373252', mid: '#6b5c98', light: '#bdb2ed' },
    fourth: { shade: '#573f20', mid: '#ad813d', light: '#f3ca79' },
    garrison: { shade: '#3f3b36', mid: '#746556', light: '#ded0ac' },
  };
  const { polygon, joint, createRig, bakeBrightness, brightnessPaint } = globalThis.SkirmishRig;
  const { part, segment, leg, bakeRearLeg } = createRig(atlas, parts, { thighLength: 19, shinLength: 17, bootScale: .084 });
  const hitPaint = brightnessPaint(HIT_BRIGHTNESS);
  const originalPaint = color => color;
  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = value => value * value * (3 - 2 * value);
  const blendPoint = (from, to, weight) => ({
    x: from.x + (to.x - from.x) * weight,
    y: from.y + (to.y - from.y) * weight,
  });
  let hitAtlas;

  function load() {
    atlas.addEventListener('load', () => {
      bakeRearLeg();
      hitAtlas = bakeBrightness(atlas, HIT_BRIGHTNESS);
    }, { once: true });
    atlas.src = './art/archer-atlas.png';
  }

  function line(ctx, start, end, color, width) {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawArrow(ctx, tip, y, length, color) {
    const tail = tip - length;
    line(ctx, { x: tail, y }, { x: tip - 5, y }, '#3e2920', 2.5);
    line(ctx, { x: tail, y: y - .35 }, { x: tip - 5, y: y - .35 }, '#d1a674', 1.2);
    polygon(ctx, '#765747', [tail, y], [tail - 4, y - 3], [tail + 4, y - 2.9], [tail + 11, y],
      [tail + 4, y + 3], [tail - 4, y + 3]);
    polygon(ctx, '#ead8b2', [tail - 3, y - 2.4], [tail + 4, y - 2.2], [tail + 10, y], [tail, y - .35]);
    polygon(ctx, '#443e37', [tip + 1, y], [tip - 8, y - 3.4], [tip - 6.7, y], [tip - 8, y + 3.4]);
    polygon(ctx, color, [tip, y], [tip - 7, y - 2.7], [tip - 6, y], [tip - 7, y + 2.1]);
  }

  function clothAndQuiver(ctx, source, colors, paint, wind) {
    ctx.save();
    ctx.translate(-17, -8);
    ctx.rotate(-.09 - wind * .014);
    ctx.scale(.144, .144);
    part(ctx, parts.quiver, source);
    ctx.restore();
    polygon(ctx, paint(colors.shade), [-16, -8], [-8, -5], [-8 - wind * .4, 9],
      [-18 - wind, 24], [-18 - wind * .7, 11], [-23 - wind, 16]);
    polygon(ctx, paint(colors.mid), [-16, -6], [-11, -4], [-13 - wind * .6, 10], [-18 - wind, 23], [-17 - wind * .6, 10]);
    polygon(ctx, paint(colors.light), [-16, -5], [-14, -4], [-19 - wind * .8, 11], [-22 - wind, 14]);
  }

  function tie(ctx, colors, paint, wind) {
    polygon(ctx, paint(colors.shade), [-4, -58], [-11, -59], [-19, -54],
      [-30 - wind, -52 - wind * .25], [-24 - wind, -56], [-27 - wind, -60], [-15, -63], [-7, -62]);
    polygon(ctx, paint(colors.mid), [-6, -60], [-13, -61], [-25 - wind, -59],
      [-22 - wind, -56], [-27 - wind, -53 - wind * .25], [-17, -56], [-11, -58]);
    polygon(ctx, paint(colors.light), [-7, -60.5], [-13, -61.6], [-24 - wind, -59.6], [-16, -59.4]);
  }

  function drawTorso(ctx, source) {
    const { top: [x, y] } = parts.torso;
    ctx.save();
    ctx.scale(.14, .14);
    ctx.beginPath();
    ctx.moveTo(torsoOutline[0][0] - x, torsoOutline[0][1] - y);
    for (const [px, py] of torsoOutline.slice(1)) ctx.lineTo(px - x, py - y);
    ctx.closePath();
    ctx.clip();
    part(ctx, parts.torso, source);
    ctx.restore();
  }

  function drawPauldron(ctx, shoulder, elbow, source, scale) {
    const dx = elbow.x - shoulder.x;
    const dy = elbow.y - shoulder.y;
    const angle = Math.atan2(-dx, Math.max(Math.hypot(dx, dy) * .30, dy));
    ctx.save();
    ctx.translate(shoulder.x, shoulder.y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    part(ctx, parts.pauldron, source);
    ctx.restore();
  }

  function hand(ctx, grip, angle, paint) {
    ctx.save();
    ctx.translate(grip.x, grip.y);
    ctx.rotate(angle);
    polygon(ctx, paint('#2b231e'), [-4.4, -2.5], [-2.4, -4.6], [2.6, -4.3], [4.1, -1.7], [3.9, 2.5],
      [1.8, 4.1], [-2.7, 3.6], [-4.7, 1.1]);
    polygon(ctx, paint('#d6ad84'), [-3.7, -2.3], [-1.8, -3.6], [2.5, -3.5],
      [3.4, -1.5], [1.4, 1.4], [-1.4, 2.2], [-3.5, .9]);
    polygon(ctx, paint('#785b45'), [-1.7, .2], [.3, -.8], [3.2, -.7], [2.7, .2], [.6, .6]);
    ctx.restore();
  }

  function drawStringHand(ctx, wrist, angle, curl, pinch, paint) {
    ctx.save();
    ctx.translate(wrist.x, wrist.y);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    polygon(ctx, paint('#30241c'), [-3, -2.2], [-.7, -3.5], [2.8, -3.1], [3.5, -.9],
      [3.1, 2.2], [1.2, 3.4], [-2, 2.7]);
    polygon(ctx, paint('#b48c68'), [-2.4, -1.8], [-.7, -2.8], [2.3, -2.2], [2.7, 1.6], [.5, 2.7], [-2, 1.8]);
    for (let finger = 0; finger < 3; finger++) {
      const y = -1.7 + finger * 1.65;
      const hookTip = STRING_HAND_REACH - finger * .55 + (1 - curl) * (3.1 - finger * .48);
      const pinchTip = STRING_HAND_REACH - finger * 1.35;
      const tip = hookTip + (pinchTip - hookTip) * pinch;
      const tipY = (y + curl * .65) * (1 - pinch) + (-.45 + finger * 1.55) * pinch;
      ctx.beginPath();
      ctx.moveTo(1.4, y + .35);
      ctx.quadraticCurveTo(tip + .25, y - .85, tip, tipY);
      ctx.quadraticCurveTo(tip - curl * .25, tipY + curl * .9, tip - curl * 1.6, tipY + curl * .83);
      ctx.strokeStyle = paint('#4b3226');
      ctx.lineWidth = 2.05;
      ctx.stroke();
      ctx.strokeStyle = paint(finger === 0 ? '#d4ad80' : '#bc926f');
      ctx.lineWidth = 1.15;
      ctx.stroke();
    }
    if (pinch > 0) {
      const thumb = blendPoint({ x: 2, y: 2.6 }, { x: STRING_HAND_REACH - .25, y: .48 }, pinch);
      line(ctx, { x: .3, y: 2 }, thumb, paint('#604231'), 2.2);
      line(ctx, { x: .5, y: 1.7 }, thumb, paint('#c49a73'), 1.25);
    }
    ctx.restore();
  }

  function drawBowLimb(ctx, span, tip, belly, wood) {
    const curve = tip - 4.2;
    const bellyY = span * .46;
    const capBase = span - 7;
    ctx.beginPath();
    ctx.moveTo(-3.4, 4);
    ctx.bezierCurveTo(.5, 9, belly - 2, bellyY - 5.5, belly - 4, bellyY + .5);
    ctx.bezierCurveTo(belly - 6, bellyY + 4, curve - 1.4, capBase - 5, curve - 1.4, capBase);
    ctx.quadraticCurveTo(curve - 1.5, span - 2.7, tip - 2.1, span + .2);
    ctx.quadraticCurveTo(tip + .4, span + 2.1, tip + 1.1, span + .6);
    ctx.quadraticCurveTo(tip + 1.9, span - .4, tip + .3, span - 1.3);
    ctx.quadraticCurveTo(curve + 2.2, span - 3.4, curve + 2.3, capBase);
    ctx.bezierCurveTo(curve + 2.7, capBase - 4.7, belly + 3.5, bellyY + 5.2, belly + 2.7, bellyY);
    ctx.bezierCurveTo(belly + 2, bellyY - 5.8, 5.5, 8.7, 2.4, 4);
    ctx.closePath();
    ctx.fillStyle = wood;
    ctx.fill();
    ctx.strokeStyle = '#251b18';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // The lighter lamination follows the belly as the limb bends.
    ctx.beginPath();
    ctx.moveTo(1.4, 7.7);
    ctx.bezierCurveTo(6.6, 12, belly + 1.8, bellyY - 4.4, belly + 1.4, bellyY);
    ctx.bezierCurveTo(belly + 2.7, bellyY + 4.5, curve + 2.8, capBase - 4.9, curve + 1.3, capBase);
    ctx.strokeStyle = '#d2a46c';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-2.2, 7.5);
    ctx.bezierCurveTo(2, 11.6, belly - 2.2, bellyY - 2.9, belly - 3.4, bellyY + 1.2);
    ctx.bezierCurveTo(belly - 5.7, bellyY + 4.1, curve, capBase - 4.8, curve - .7, capBase - .9);
    ctx.strokeStyle = '#502b25';
    ctx.lineWidth = .8;
    ctx.stroke();

    // Horn reinforces the recurved tip where it meets the bowstring.
    ctx.beginPath();
    ctx.moveTo(curve - 1.3, capBase - .8);
    ctx.quadraticCurveTo(curve - 1.6, span - 2.7, tip - 2.1, span + .2);
    ctx.quadraticCurveTo(tip + .4, span + 2.1, tip + 1.1, span + .6);
    ctx.quadraticCurveTo(tip + 1.9, span - .4, tip + .3, span - 1.3);
    ctx.quadraticCurveTo(curve + 2.2, span - 3.4, curve + 2.3, capBase + .15);
    ctx.closePath();
    ctx.fillStyle = '#393331';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(curve + .7, capBase + .3);
    ctx.quadraticCurveTo(curve + 1, span - 2.7, tip - .2, span + .35);
    ctx.strokeStyle = '#a99a80';
    ctx.lineWidth = .9;
    ctx.stroke();
    line(ctx, { x: curve - 1, y: capBase - 1 }, { x: curve + 2.3, y: capBase + .1 }, '#c0955e', 1.15);

    polygon(ctx, '#70503a', [-3.2, 8.7], [3.8, 8], [5.1, 10.9], [-1.7, 11.6]);
    line(ctx, { x: -2.2, y: 9.7 }, { x: 4.3, y: 9 }, '#dbb577', 1.4);
  }

  function drawBow(ctx, grip, nock, angle, tension) {
    const tipX = -7.5 - 10 * tension;
    const upperSpan = 36 - 3 * tension;
    const lowerSpan = 33 - 2.8 * tension;
    const belly = 10 - 5.5 * tension;
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    ctx.save();
    ctx.translate(grip.x, grip.y);
    ctx.rotate(angle);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const stringGrip = {
      x: (nock.x - grip.x) * cosine + (nock.y - grip.y) * sine,
      y: (nock.y - grip.y) * cosine - (nock.x - grip.x) * sine,
    };
    ctx.beginPath();
    ctx.moveTo(tipX, -upperSpan + .5);
    ctx.lineTo(stringGrip.x, stringGrip.y);
    ctx.lineTo(tipX, lowerSpan - .5);
    ctx.strokeStyle = '#3b2a1c';
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ctx.strokeStyle = '#e9d5ab';
    ctx.lineWidth = .85;
    ctx.stroke();

    const wood = ctx.createLinearGradient(-25, 0, 12, 0);
    wood.addColorStop(0, '#52352a');
    wood.addColorStop(.32, '#a26743');
    wood.addColorStop(.62, '#875237');
    wood.addColorStop(.81, '#a36b43');
    wood.addColorStop(1, '#633b2b');
    ctx.save();
    ctx.scale(1, -1);
    drawBowLimb(ctx, upperSpan, tipX, belly, wood);
    ctx.restore();
    drawBowLimb(ctx, lowerSpan, tipX, belly, wood);

    polygon(ctx, '#261e1a', [-4.7, -10], [3.6, -9.4], [1.5, -3.5], [1.5, 3.5],
      [3.6, 9.4], [-4.7, 10], [-3.4, 4], [-3.4, -4]);
    polygon(ctx, '#5f4535', [-3.7, -8.4], [2.3, -8.3], [.8, -3.6], [.8, 3.6],
      [2.3, 8.3], [-3.7, 8.4], [-2.7, 3.5], [-2.7, -3.5]);
    for (let y = -7; y <= 7; y += 2.3) {
      line(ctx, { x: -3.1, y: y + .9 }, { x: 1.35, y }, '#9c7752', .85);
    }
    ctx.restore();
  }

  function stringPoint(grip, angle, lift, tension, snap = 0) {
    const brace = 7 + 5 * lift + 7 * tension;
    return { x: grip.x - Math.cos(angle) * brace - 22 * tension + snap * 2,
      y: grip.y - Math.sin(angle) * brace - lift };
  }

  function draw(ctx, side, stance) {
    const { action, elapsed, flash, gait, moving, dashing, recoil, reducedMotion, aim = 0 } = stance;
    const colors = fabrics[side];
    const paint = flash ? hitPaint : originalPaint;
    const source = flash ? hitAtlas : atlas;
    const drawing = action && !action.hit;
    const phase = drawing ? clamp(1 - action.left / action.windup) : 0;
    const settle = action?.hit ? clamp(1 - (action.left - elapsed) / action.recovery) : 1;
    const reach = drawing ? smooth(clamp((phase - .035) / .255)) : 0;
    const raiseToAim = smooth(clamp((phase - .30) / .50));
    const lift = drawing ? .45 * reach + .55 * raiseToAim : 1 - smooth(clamp((settle - .24) / .76));
    const tension = drawing ? smooth(clamp((phase - .32) / .68)) : 0;
    const brace = drawing ? tension : 1 - smooth(clamp(settle / .65));
    const snap = action?.hit && !reducedMotion ? Math.sin(settle * 24) * (1 - settle) ** 4 : 0;
    const stride = moving && !reducedMotion ? Math.sin(gait) * 10 : 0;
    const footLift = moving && !reducedMotion ? Math.cos(gait) * 5 : 0;
    const wind = stride * .45 + (dashing ? 7 : 0);
    const hipX = recoil.step * .28 + (dashing ? 5 : 0);
    const hipY = -37 + recoil.drop - Math.abs(stride) * .17 + (dashing ? 4 : 0);
    const tilt = recoil.lean + .06 - brace * .13 + (dashing ? .24 : moving ? .075 : 0);
    const cosine = Math.cos(tilt);
    const sine = Math.sin(tilt);
    const attached = (x, y) => ({ x: hipX + x * cosine - y * sine, y: hipY + x * sine + y * cosine });
    const rearShoulder = attached(-12, -29);
    const frontShoulder = attached(13, -29);
    const fullDrawAngle = -.065;
    const bowAngle = .37 * (1 - lift) + fullDrawAngle * brace + .075 * snap;
    const raisedGrip = { x: hipX + 39 + (dashing ? 3 : 0), y: 1 - ARROW_HEIGHT + recoil.drop * .53 };
    const aimExtension = drawing ? 9 * lift * (1 - tension) : 0;
    const bowGrip = {
      x: raisedGrip.x - 16 * (1 - lift) - aimExtension,
      y: raisedGrip.y + (ARROW_HEIGHT - 35) * (1 - lift) + snap * 2,
    };
    const stringGrip = stringPoint(bowGrip, bowAngle, lift, tension, snap);
    const slope = aim * (drawing ? raiseToAim : lift);
    const aimCos = Math.cos(slope);
    const aimSin = Math.sin(slope);
    const align = ({ x, y }) => {
      const dx = x - frontShoulder.x;
      const dy = y - frontShoulder.y;
      return { x: frontShoulder.x + dx * aimCos - dy * aimSin,
        y: frontShoulder.y + dx * aimSin + dy * aimCos };
    };
    const grip = align(bowGrip);
    const nock = align(stringGrip);
    const idleWrist = { x: hipX - 9, y: -40 + recoil.drop * .5 };
    const followThrough = action?.hit ? smooth(clamp(settle / .25)) : 0;
    const lowering = smooth(clamp((settle - .28) / .72));
    const pinch = drawing ? 1 - smooth(clamp((phase - .30) / .36)) : 0;
    const pinchAngle = -.45 * pinch;
    // After release the wrist follows the former anchor, while the string springs forward on its own.
    const anchor = drawing ? stringGrip : stringPoint(raisedGrip, fullDrawAngle, 1, 1);
    const wristAtAnchor = align({ x: anchor.x - Math.cos(pinchAngle) * STRING_HAND_REACH - 8 * followThrough,
      y: anchor.y - Math.sin(pinchAngle) * STRING_HAND_REACH - 1.5 * followThrough });
    const wristLift = drawing ? reach : 1 - lowering;
    const rearGrip = blendPoint(idleWrist, wristAtAnchor, wristLift);
    const handAngle = (slope + pinchAngle) * wristLift - .25 * (1 - wristLift);
    const frontElbow = joint(frontShoulder, grip, 16, 16, -1);
    const relaxedElbow = joint(rearShoulder, rearGrip, 17, 17, -1);
    const bracedElbow = { x: rearGrip.x - 16 * aimCos + 2 * aimSin,
      y: rearGrip.y - 16 * aimSin - 2 * aimCos };
    const rearElbow = blendPoint(relaxedElbow, bracedElbow, drawing ? tension : 1 - lowering);
    const rearAnkle = { x: -13 + stride - (dashing ? 10 : 5 * lift), y: -7 - Math.max(0, footLift) };
    const frontAnkle = { x: 14 - stride + (dashing ? 13 : 4 * lift), y: -7 - Math.max(0, -footLift) };

    if (hitAtlas) {
      leg(ctx, attached(-8, 0), rearAnkle, true);
      leg(ctx, attached(8, 0), frontAnkle, false, source);
      ctx.save();
      ctx.translate(hipX, hipY);
      ctx.rotate(tilt);
      clothAndQuiver(ctx, source, colors, paint, wind);
      ctx.restore();
      segment(ctx, parts.sleeve, blendPoint(rearShoulder, rearElbow, .12), rearElbow, source);
      ctx.save();
      ctx.translate(hipX, hipY);
      ctx.rotate(tilt);
      drawTorso(ctx, source);
      tie(ctx, colors, paint, wind);
      ctx.restore();
      drawPauldron(ctx, rearShoulder, rearElbow, source, .098);
      segment(ctx, parts.bracer, rearElbow, rearGrip, source);
      segment(ctx, parts.sleeve, blendPoint(frontShoulder, frontElbow, .12), frontElbow, source);
      drawPauldron(ctx, frontShoulder, frontElbow, source, .087);
      segment(ctx, parts.bracer, frontElbow, grip, source);
    } else {
      line(ctx, attached(-8, 0), rearAnkle, '#282420', 10);
      line(ctx, attached(8, 0), frontAnkle, '#3c3128', 10);
      line(ctx, attached(0, -34), attached(0, -3), colors.shade, 25);
      line(ctx, attached(-1, -48), attached(2, -54), '#b89474', 14);
      line(ctx, frontShoulder, frontElbow, colors.mid, 9);
      line(ctx, frontElbow, grip, '#745a48', 7);
      line(ctx, rearShoulder, rearElbow, colors.shade, 9);
      line(ctx, rearElbow, rearGrip, '#745a48', 7);
    }
    drawBow(ctx, grip, nock, bowAngle + slope, tension);
    if (drawing && reach > .38) {
      ctx.save();
      ctx.translate(rearGrip.x + Math.cos(handAngle) * STRING_HAND_REACH,
        rearGrip.y + Math.sin(handAngle) * STRING_HAND_REACH);
      ctx.rotate(slope + (1 - reach) * .24);
      drawArrow(ctx, 49, 0, 49, action.kind === 'skill' ? '#f6d18e' : '#dce2d8');
      ctx.restore();
    }
    const fingers = drawing ? .56 + .44 * reach : 1 - smooth(clamp(settle / .16)) + .56 * lowering;
    drawStringHand(ctx, rearGrip, handAngle, fingers, pinch, paint);
    hand(ctx, grip, bowAngle + slope - .12, paint);
    return Math.max(120, 49 - grip.y);
  }

  globalThis.SkirmishArcher = { ARROW_HEIGHT, load, draw, drawArrow };
})();
