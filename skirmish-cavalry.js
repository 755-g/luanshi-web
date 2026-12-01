(() => {
  'use strict';

  const { polygon, joint, createRig } = globalThis.SkirmishRig;
  const { drawWeapon } = globalThis.SkirmishSpearman;
  const TURN_TIME = .14;
  const TURN_MIDPOINT = .14;
  const TURN_MIN_WIDTH = .40;
  const atlas = new Image();
  const parts = {
    torso: { crop: [44, 83, 180, 166], top: [150, 241] },
    face: { crop: [149, 48, 46, 51], top: [150, 241] },
    sleeve: { crop: [335, 102, 92, 112], top: [383, 112], bottom: [371, 197], width: .13 },
    bracer: { crop: [603, 68, 68, 146], top: [640, 83], bottom: [649, 198], width: .14 },
    thigh: { crop: [68, 283, 114, 206], top: [139, 298], bottom: [131, 465], width: .15 },
    greave: { crop: [335, 278, 79, 178], top: [381, 300], bottom: [372, 447], width: .15 },
    boot: { crop: [341, 441, 103, 46], top: [372, 447] },
  };
  const { part, segment, leg } = createRig(atlas, parts, { thighLength: 22, shinLength: 19 });
  const scarves = { ally: ['#244a44', '#468d78'], enemy: ['#633036', '#b46050'] };
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  function load() {
    atlas.src = './art/spearman-atlas.png';
  }

  function updateTurn(unit, dt) {
    const turn = unit.visualTurn ?? unit.facing;
    const offset = unit.facing - turn;
    unit.visualTurn = turn + Math.sign(offset) * Math.min(Math.abs(offset), 2 * dt / TURN_TIME);
    unit.visualFacing ??= unit.facing;
    // Keep one silhouette facing the same way until the turn has passed its midpoint.
    if (unit.visualFacing * unit.visualTurn < -TURN_MIDPOINT) unit.visualFacing *= -1;
  }

  function facingScale(unit) {
    const width = TURN_MIN_WIDTH + (1 - TURN_MIN_WIDTH) * Math.abs(unit.visualTurn ?? unit.facing);
    return (unit.visualFacing ?? unit.facing) * width;
  }

  function drawArmor(ctx, hip, lean, gait, cloth) {
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    const tail = 13 * gait;
    polygon(ctx, cloth[0], [-8, -37], [-16, -35], [-26 - tail, -30 - tail * .5],
      [-23 - tail, -21 - tail * .65], [-10, -30]);
    polygon(ctx, cloth[1], [-10, -36], [-16, -34], [-26 - tail, -30 - tail * .5],
      [-24 - tail, -27 - tail * .52], [-10, -32]);
    ctx.save();
    ctx.scale(.25, .25);
    part(ctx, parts.torso);
    part(ctx, parts.face);
    ctx.restore();
    polygon(ctx, '#20242a', [-9, -39], [-9, -48], [-5, -54], [3, -57], [10, -54],
      [14, -49], [15, -44], [7, -43], [3, -37], [-2, -34], [-8, -35]);
    const iron = ctx.createLinearGradient(-6, -54, 8, -43);
    iron.addColorStop(0, '#7b8486');
    iron.addColorStop(.48, '#485159');
    iron.addColorStop(1, '#292f37');
    polygon(ctx, iron, [-8, -46], [-4, -53], [3, -56], [10, -53], [13, -48],
      [14, -45], [-3, -43]);
    polygon(ctx, '#828887', [-4, -51], [3, -55], [10, -52], [4, -54], [-2, -49]);
    polygon(ctx, '#887a5c', [-8, -45], [14, -47], [16, -45], [13, -43], [-7, -42]);
    polygon(ctx, '#323a43', [-6, -43], [2, -44], [5, -39], [1, -35], [-6, -35], [-8, -38]);
    polygon(ctx, '#59626a', [-6, -42], [-2, -42], [1, -40], [-2, -39], [-6, -39]);
    ctx.fillStyle = '#b7a47d';
    ctx.fillRect(-5, -40, 1, 1);
    ctx.fillRect(0, -41, 1, 1);
    ctx.restore();
  }

  function drawArm(ctx, shoulder, hand, far) {
    const elbow = joint(shoulder, hand, far ? 15 : 19, far ? 17 : 20, -1);
    ctx.save();
    if (far) ctx.filter = 'brightness(.75)';
    segment(ctx, parts.sleeve, shoulder, elbow);
    segment(ctx, parts.bracer, elbow, hand);
    ctx.restore();
  }

  function drawGlove(ctx, hand, angle) {
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(angle);
    polygon(ctx, '#282528', [-4, -2], [-1, -4], [4, -3], [5, 1], [2, 4], [-4, 3]);
    polygon(ctx, '#665847', [-2, -3], [3, -2], [3, 0], [-1, 1], [-3, 0]);
    ctx.restore();
  }

  function draw(ctx, unit, gait, jumpLean, targetMounted) {
    if (!atlas.naturalWidth) return 148;
    const { action, side } = unit;
    const charge = action?.charge ? ease((action.windup + action.rush - action.left) / action.windup) : 0;
    const stabbing = action?.kind === 'attack';
    const windup = stabbing && !action.hit ? clamp(1 - action.left / action.windup) : 0;
    const thrust = stabbing ? (action.hit ? ease(action.left / action.recovery) : ease((windup - .35) / .65)) : 0;
    const gather = windup * (1 - thrust);
    const lean = .06 + .21 * gait + .36 * jumpLean + .31 * charge + .11 * thrust;
    const hip = { x: -15, y: -87 };
    const anchor = (x, y) => ({
      x: hip.x + x * Math.cos(lean) - y * Math.sin(lean),
      y: hip.y + x * Math.sin(lean) + y * Math.cos(lean),
    });
    const depth = stabbing ? action.dy : 0;
    const pitch = targetMounted ? .11 : .66;
    const grip = {
      x: -9 + 14 * charge - 10 * gather + 36 * thrust,
      y: -110 + 6 * charge + 2 * gather - (targetMounted ? 6 * thrust : 0),
      angle: -.93 + .28 * charge - .12 * gather + (.93 + pitch + .18 * depth) * thrust,
      lengthScale: .74 - .18 * Math.abs(depth) * thrust,
      tip: 91,
    };
    const reinAngle = .22 + .32 * gait + jumpLean;
    const reins = { x: -14 + 27 * Math.cos(reinAngle) + 12 * Math.sin(reinAngle),
      y: -88 + 27 * Math.sin(reinAngle) - 12 * Math.cos(reinAngle) };
    const ankle = { x: -11 - lean * 13, y: -52 - 5 * gait, angle: .22 + lean * .35 };

    drawArm(ctx, anchor(-11, -29), reins, true);
    leg(ctx, { x: hip.x + 4, y: hip.y }, ankle, false);
    drawArmor(ctx, hip, lean, gait, scarves[side]);
    drawArm(ctx, anchor(8, -27), grip, false);
    drawWeapon(ctx, grip, side, 9 * gait);
    drawGlove(ctx, grip, grip.angle);
    drawGlove(ctx, reins, -.18);
    return 8 - Math.min(-147, grip.y + grip.tip * grip.lengthScale * Math.sin(grip.angle));
  }

  globalThis.SkirmishCavalry = { load, draw, updateTurn, facingScale };
})();
