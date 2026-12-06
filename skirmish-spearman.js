(() => {
  'use strict';

  const SPEAR_LENGTH = 166;
  const HIT_BRIGHTNESS = 1.48;
  const atlas = new Image();
  const parts = {
    torso: { crop: [44, 7, 180, 242], top: [150, 241] },
    sleeve: { crop: [335, 102, 92, 112], top: [383, 112], bottom: [371, 197], width: .15 },
    bracer: { crop: [603, 68, 68, 146], top: [640, 83], bottom: [649, 198], width: .15 },
    thigh: { crop: [68, 283, 114, 206], top: [139, 298], bottom: [131, 465], width: .153 },
    greave: { crop: [335, 278, 79, 178], top: [381, 300], bottom: [372, 447], width: .17 },
    boot: { crop: [341, 441, 103, 46], top: [372, 447] },
  };
  const fabrics = {
    ally: { shade: '#1d4543', mid: '#317e74', light: '#7bc9b3' },
    enemy: { shade: '#52262e', mid: '#a3444d', light: '#e59982' },
    third: { shade: '#2c2c4c', mid: '#5f558d', light: '#bdb2ed' },
    fourth: { shade: '#573f20', mid: '#ad813d', light: '#f3ca79' },
    garrison: { shade: '#3f3b36', mid: '#746556', light: '#ded0ac' },
    commander: { shade: '#284777', light: '#b2dbf1' },
  };
  const { polygon, joint, createRig, bakeBrightness, brightnessPaint } = globalThis.SkirmishRig;
  const { part, segment, leg, bakeRearLeg } = createRig(atlas, parts);
  const originalPaint = color => color;
  const hitPaint = brightnessPaint(HIT_BRIGHTNESS);
  let hitAtlas;
  atlas.addEventListener('load', () => {
    bakeRearLeg();
    hitAtlas = bakeBrightness(atlas, HIT_BRIGHTNESS);
  });
  atlas.src = './art/spearman-atlas.png';

  function hand(ctx, grip, angle, far, paint) {
    ctx.save();
    ctx.translate(grip.x, grip.y);
    ctx.rotate(angle);
    polygon(ctx, paint('#24232a'), [-4.3, 1], [-4, -2], [-2, -4.3], [3, -4.2], [4.6, -1.5], [3.8, 3.2], [0, 4.5]);
    polygon(ctx, paint(far ? '#a08369' : '#d9b086'), [-2.9, -2.5], [2.7, -3.3], [3.7, -.5], [2.2, 2.4], [-.5, 1.5]);
    polygon(ctx, paint('#6d5345'), [-2.4, -.7], [2.3, .2], [3.1, 2.3], [-.2, 2.8]);
    ctx.restore();
  }

  function drawWeapon(ctx, grip, side, wind = 0, paint = originalPaint) {
    const fabric = fabrics[side];
    ctx.save();
    ctx.translate(grip.x, grip.y);
    ctx.rotate(grip.angle);
    ctx.scale(grip.lengthScale ?? 1, 1);
    const tip = grip.tip;
    const heel = tip - SPEAR_LENGTH;
    polygon(ctx, paint('#201d23'), [heel, -2.5], [tip - 12, -2.4], [tip - 12, 2.4], [heel, 2.5]);
    polygon(ctx, paint('#8e674b'), [heel + 1, -1.5], [tip - 11, -1.5], [tip - 11, .6], [heel + 1, .9]);
    polygon(ctx, paint('#928975'), [heel, -2.6], [heel + 4, -2.6], [heel + 5, 2.3], [heel, 2.5]);
    const hang = grip.tasselHang ?? 1;
    polygon(ctx, paint(fabric.shade), [tip - 23, -1.5 * hang], [tip - 17, 1.6 * hang],
      [tip - 25 - wind, 12 * hang], [tip - 29 - wind, 8 * hang]);
    polygon(ctx, paint(fabric.light), [tip - 23, .1 * hang], [tip - 20, hang],
      [tip - 26 - wind, 9 * hang], [tip - 27 - wind, 8 * hang]);
    polygon(ctx, paint('#655b52'), [tip - 23, -2.7], [tip - 14, -2.7], [tip - 14, 2.6], [tip - 23, 2.6]);
    polygon(ctx, paint('#252c37'), [tip - 19, -4.3], [tip - 14, -5.5], [tip - 4, -2.7], [tip + .7, 0],
      [tip - 4, 2.7], [tip - 14, 5.7], [tip - 19, 4]);
    polygon(ctx, paint('#ddebeb'), [tip - 18, -3.1], [tip - 14, -4.4], [tip, 0], [tip - 15, .3], [tip - 18, 2.5]);
    polygon(ctx, paint('#7c99a7'), [tip - 15, .3], [tip, 0], [tip - 14, 4.6], [tip - 18, 2.9]);
    if (grip.glint) {
      ctx.globalAlpha = grip.glint;
      polygon(ctx, paint('#fff1b9'), [tip - 13, 0], [tip - 4, -1.2], [tip - 2, -5], [tip - .8, -1.2],
        [tip + 4, 0], [tip - .8, 1], [tip - 2, 4.5], [tip - 3.4, 1]);
    }
    ctx.restore();
  }

  function draw(ctx, side, stance, grip) {
    const fabric = fabrics[side];
    const { hipX, hipY, tilt, rearAnkle, frontAnkle, wind, flash } = stance;
    const source = flash ? hitAtlas : atlas;
    const paint = flash ? hitPaint : originalPaint;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const attached = (x, y) => ({ x: hipX + x * cos - y * sin, y: hipY + x * sin + y * cos });
    const rearShoulder = attached(-16, -26);
    const frontShoulder = attached(13, -25);
    const spacing = grip.spacing * (grip.lengthScale ?? 1);
    const rearGrip = {
      x: grip.x - spacing * Math.cos(grip.angle),
      y: grip.y - spacing * Math.sin(grip.angle),
    };
    // Very wide canvases can put the range-based wrist outside the visible arm's reach.
    const frontGrip = { ...grip };
    for (const [shoulder, wrist] of [[frontShoulder, frontGrip], [rearShoulder, rearGrip]]) {
      const dx = wrist.x - shoulder.x;
      const dy = wrist.y - shoulder.y;
      const scale = Math.min(1, 39 / Math.max(1, Math.hypot(dx, dy)));
      frontGrip.x += dx * (scale - 1);
      frontGrip.y += dy * (scale - 1);
      rearGrip.x += dx * (scale - 1);
      rearGrip.y += dy * (scale - 1);
    }
    const rearElbow = joint(rearShoulder, rearGrip, 18, 18, -1);
    const frontElbow = joint(frontShoulder, frontGrip, 18, 18, -1);

    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(tilt);
    polygon(ctx, paint(fabric.shade), [-13, -8], [10, -4], [3 - wind * .45, 16],
      [-16 - wind, 28], [-14 - wind, 15], [-21 - wind, 19], [-17, 3]);
    polygon(ctx, paint(fabric.mid), [-12, -5], [-2, -2], [-6 - wind * .55, 13], [-16 - wind, 27], [-13 - wind * .62, 13]);
    polygon(ctx, paint(fabric.light), [-12, -2], [-9, -2], [-15 - wind * .65, 15], [-20 - wind, 18]);
    ctx.restore();

    leg(ctx, attached(-8, -1), rearAnkle, true);
    leg(ctx, attached(8, 0), frontAnkle, false, source);
    segment(ctx, parts.sleeve, frontShoulder, frontElbow, source);
    segment(ctx, parts.sleeve, rearShoulder, rearElbow, source);
    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(tilt);
    ctx.scale(.264, .264);
    part(ctx, parts.torso, source);
    ctx.restore();
    segment(ctx, parts.bracer, frontElbow, frontGrip, source);
    segment(ctx, parts.bracer, rearElbow, rearGrip, source);
    drawWeapon(ctx, frontGrip, side, wind * .65, paint);
    hand(ctx, rearGrip, grip.angle, true, paint);
    hand(ctx, frontGrip, grip.angle, false, paint);
    const shaftSlope = Math.sin(grip.angle) * (grip.lengthScale ?? 1);
    const highestEnd = Math.min(grip.tip * shaftSlope, (grip.tip - SPEAR_LENGTH) * shaftSlope);
    return Math.max(121, 19 - frontGrip.y - highestEnd);
  }

  globalThis.SkirmishSpearman = { get ready() { return Boolean(hitAtlas); }, draw, drawWeapon };
})();
