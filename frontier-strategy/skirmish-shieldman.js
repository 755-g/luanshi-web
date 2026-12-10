(() => {
  'use strict';

  const { polygon, joint, createRig, bakeBrightness, brightnessPaint } = globalThis.SkirmishRig;
  const HIT_BRIGHTNESS = 1.42;
  const GUARD_BRIGHTNESS = 1.16;
  const BLOCK_BRIGHTNESS = 1.85;
  const atlas = new Image();
  const parts = {
    torso: { crop: [33, 0, 217, 256], top: [160, 233] },
    bracer: { crop: [341, 37, 83, 192], top: [382, 57], bottom: [390, 215], width: .16 },
    thigh: { crop: [58, 265, 130, 236], top: [131, 282], bottom: [112, 481], width: .15 },
    greave: { crop: [324, 267, 84, 189], top: [371, 287], bottom: [370, 447], width: .17 },
    boot: { crop: [337, 441, 113, 60], top: [370, 447] },
    sword: { crop: [504, 97, 259, 62], top: [543, 130] },
    shield: { crop: [560, 257, 145, 248], top: [646, 371] },
  };
  const team = {
    ally: { dark: '#254c46', light: '#77c3a8' },
    enemy: { dark: '#632f35', light: '#d88777' },
    third: { dark: '#373252', light: '#bdb2ed' },
    fourth: { dark: '#573f20', light: '#f3ca79' },
    garrison: { dark: '#3f3b36', light: '#ded0ac' },
  };
  const { part, segment, leg, bakeRearLeg } = createRig(atlas, parts, { thighLength: 20, shinLength: 16, bootScale: .17 });
  const originalPaint = color => color;
  const hitPaint = brightnessPaint(HIT_BRIGHTNESS);
  let hitAtlas;
  let guardTone;
  let blockTone;
  atlas.addEventListener('load', () => {
    bakeRearLeg();
    guardTone = { image: bakeBrightness(atlas, GUARD_BRIGHTNESS, parts.shield.crop), paint: brightnessPaint(GUARD_BRIGHTNESS) };
    blockTone = { image: bakeBrightness(atlas, BLOCK_BRIGHTNESS, parts.shield.crop), paint: brightnessPaint(BLOCK_BRIGHTNESS) };
    hitAtlas = bakeBrightness(atlas, HIT_BRIGHTNESS);
  });
  atlas.src = './art/shieldman-atlas.png';

  function sleeve(ctx, shoulder, elbow, paint) {
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.lineWidth = 13;
    ctx.strokeStyle = paint('#221d1b');
    ctx.stroke();
    ctx.lineWidth = 9;
    ctx.strokeStyle = paint('#655247');
    ctx.stroke();
  }

  function drawSword(ctx, grip, source, paint) {
    ctx.save();
    ctx.translate(grip.x, grip.y);
    ctx.rotate(grip.angle);
    ctx.scale(.265, .265);
    part(ctx, parts.sword, source);
    polygon(ctx, paint('#241e1b'), [-12, -8], [-3, -15], [8, -13], [16, -5], [13, 10], [-6, 13], [-12, 6]);
    polygon(ctx, paint('#b89570'), [-8, -8], [1, -12], [10, -9], [13, -3], [2, 5], [-8, 2]);
    ctx.restore();
  }

  function drawShield(ctx, grip, colors, tone, source, paint) {
    ctx.save();
    ctx.translate(grip.x, grip.y);
    ctx.rotate(grip.angle);
    ctx.scale(.246 * (1 - grip.open * .42), .232);
    if (tone) {
      const { crop: [x, y], top: [anchorX, anchorY] } = parts.shield;
      ctx.drawImage(tone.image, x - anchorX, y - anchorY);
      paint = tone.paint;
    } else {
      part(ctx, parts.shield, source);
    }
    // A painted band identifies the team without hiding the boss or the metal edging.
    polygon(ctx, paint(colors.dark), [-59, -48], [43, -82], [43, -57], [-59, -24]);
    polygon(ctx, paint(colors.light), [-59, -48], [43, -82], [43, -77], [-59, -43]);
    ctx.restore();
  }

  function draw(ctx, side, stance, sword, shield) {
    const colors = team[side];
    const { hipX, hipY, tilt, rearAnkle, frontAnkle, guarded, flash, blocked } = stance;
    const bodyHit = flash && !blocked;
    const source = bodyHit ? hitAtlas : atlas;
    const paint = bodyHit ? hitPaint : originalPaint;
    const shieldTone = blocked ? blockTone : guarded ? guardTone : null;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const attached = (x, y) => ({ x: hipX + x * cos - y * sin, y: hipY + x * sin + y * cos });
    const swordShoulder = attached(-20, -26);
    const shieldShoulder = attached(15, -25);
    const swordElbow = joint(swordShoulder, sword, 17, 19, -1);
    const shieldElbow = joint(shieldShoulder, shield, 17, 18, -1);

    ctx.save();
    leg(ctx, attached(-9, -1), rearAnkle, true);
    leg(ctx, attached(9, 0), frontAnkle, false, source);
    sleeve(ctx, shieldShoulder, shieldElbow, paint);
    sleeve(ctx, swordShoulder, swordElbow, paint);

    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(tilt);
    polygon(ctx, paint(colors.dark), [-20, -6], [-11, -5], [-10, 13], [-21, 22], [-20, 13], [-26, 16]);
    polygon(ctx, paint(colors.light), [-20, -4], [-16, -3], [-18, 11], [-24, 15]);
    ctx.scale(.276, .276);
    part(ctx, parts.torso, source);
    ctx.restore();

    segment(ctx, parts.bracer, shieldElbow, shield, source);
    segment(ctx, parts.bracer, swordElbow, sword, source);
    if (shield.open > 0) drawShield(ctx, shield, colors, shieldTone, source, paint);
    drawSword(ctx, sword, source, paint);
    if (shield.open === 0) drawShield(ctx, shield, colors, shieldTone, source, paint);
    ctx.restore();

    const swordTop = sword.y + Math.min(0, 58 * Math.sin(sword.angle)) - 8;
    return Math.max(123, 19 - swordTop, 47 - shield.y);
  }

  globalThis.SkirmishShieldman = { get ready() { return Boolean(hitAtlas); }, draw };
})();
