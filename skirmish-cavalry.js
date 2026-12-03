(() => {
  'use strict';

  const { polygon, joint, createRig, bakeBrightness } = globalThis.SkirmishRig;
  const { drawWeapon } = globalThis.SkirmishSpearman;
  const horse = globalThis.SkirmishHorse;
  const rules = globalThis.CommanderSkirmish;
  const atlas = new Image();
  const helmets = new Image();
  const FRAME_RATE = 24;
  const FRAME_SCALE = 1.5;
  const FRAME_LEFT = 135;
  const FRAME_TOP = 270;
  const FRAME_WIDTH = 300;
  const FRAME_HEIGHT = 302;
  const DUST_TIME = .23;
  const surfaces = new WeakMap();
  const idleFrames = new Map();
  const parts = {
    torso: { crop: [44, 89, 180, 160], top: [150, 241] },
    sleeve: { crop: [335, 102, 92, 112], top: [383, 112], bottom: [371, 197], width: .14 },
    bracer: { crop: [603, 68, 68, 146], top: [640, 83], bottom: [649, 198], width: .14 },
    thigh: { crop: [68, 283, 114, 206], top: [139, 298], bottom: [131, 465], width: .15 },
    greave: { crop: [335, 278, 79, 178], top: [381, 300], bottom: [372, 447], width: .15 },
    boot: { crop: [341, 441, 103, 46], top: [372, 447] },
  };
  const { part, segment, leg } = createRig(atlas, parts, { thighLength: 22, shinLength: 19 });
  let rearArmor;
  const helmet = new Path2D('M123 68 H175 V105 L173 115 L169 123 L159 124 L142 117 L137 104 H123 Z');
  const scarves = {
    ally: ['#244a44', '#468d78'], enemy: ['#633036', '#b46050'],
    third: ['#373252', '#8778b3'], fourth: ['#573f20', '#c79951'],
  };
  const clamp = value => Math.max(0, Math.min(1, value));
  const ease = value => {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  };

  function load() {
    atlas.src = './art/spearman-atlas.png';
    helmets.src = './art/cavalry-atlas.webp';
  }

  function chargeTarget(unit) {
    const { action, cavalryRun, drillRun } = unit;
    if (action?.charge) return ease((action.windup + action.rush - action.left) / action.windup);
    if (cavalryRun?.stage === 'charge') return ease(cavalryRun.speed / globalThis.FrontierCavalry.CHARGE_SPEED);
    if (drillRun?.phase === 'run') return ease(drillRun.speed / globalThis.SkirmishChargeDrill.CHARGE_SPEED);
    return 0;
  }

  function samplePose(unit, tick, cycle, speed, charge, age, { targetMounted, reducedMotion, finishTime, reactionScale = 1 }) {
    const { action, jump, reaction, cavalryRun, side, facing } = unit;
    const locomotion = horse.locomotionAt(reducedMotion ? 0 : speed);
    const leap = jump?.mounted ? jump : null;
    const jumpProgress = leap && !reducedMotion ? clamp(1 - (leap.left + age) / leap.duration) : null;
    const rear = !reducedMotion && cavalryRun?.reinStop ? horse.reinPose(cavalryRun.reinStop.progress) : null;
    let height = 0;
    if (leap) height = rules.jumpHeight({ ...leap, left: leap.left + age });
    else if (reaction && !reducedMotion) height = rules.airHeight(reaction, reaction.duration - reaction.left - age) * reactionScale;
    const blend = jumpProgress == null ? 0 : Math.min(1, jumpProgress / .085, (1 - jumpProgress) / .11);
    const jumpLean = jumpProgress == null ? 0 : .42 * Math.sin(Math.PI * jumpProgress);
    const jumpPose = leap || height > 0 ? { progress: jumpProgress, blend, height } : null;
    let thrust = 0;
    let gather = 0;
    if (action?.kind === 'attack') {
      if (action.hit) {
        const progress = 1 - (action.left - finishTime + age) / action.recovery;
        thrust = 1 - ease(progress / .84);
      } else {
        const progress = clamp(1 - (action.left + age) / action.windup);
        thrust = ease((progress - .54) / .46);
        gather = Math.sin(Math.PI * progress);
      }
    }
    return { tick, cycle, locomotion, side, facing, targetMounted, jumpPose, jumpLean, rear, thrust, gather, charge,
      gait: locomotion.motion * (1 - blend) * (1 - (rear?.amount ?? 0)) };
  }

  function advance(unit, dx, dy, dt, options) {
    if (dt <= 0 || unit.hp <= 0) return;
    const state = unit.cavalryAnimation ??= { time: 0, tick: 0, cycle: 0, speed: 0, charge: 0, dust: [] };
    const { xScale, yScale, reducedMotion, grounded } = options;
    const previousTime = state.time;
    const previousCycle = state.cycle;
    const travel = Math.hypot(dx, dy);
    const targetSpeed = travel / dt;
    const targetCharge = chargeTarget(unit);
    const speedAt = time => targetSpeed + (state.speed - targetSpeed) * Math.exp(-17 * time);
    const chargeAt = time => targetCharge + (state.charge - targetCharge) * Math.exp(-21 * time);
    const locomotion = horse.locomotionAt(speedAt(dt / 2));
    const stride = Math.hypot(dx * xScale, dy * yScale) / locomotion.strideLength;
    state.time += dt;
    // Use game time so a 60 Hz or 144 Hz display samples the same complete frames.
    // Stagger the four riders' samples so their new canvases are painted across refreshes.
    const offset = ((unit.index ?? 0) % 4) / 4;
    const tick = Math.floor((state.time + 1e-8) * FRAME_RATE + offset);
    if (tick > state.tick) {
      const at = Math.min(dt, (tick - offset) / FRAME_RATE - previousTime);
      const cycle = (previousCycle + stride * at / dt) % 1;
      state.pose = samplePose(unit, tick, cycle, speedAt(at), chargeAt(at), dt - at, options);
      state.tick = tick;
    }
    state.cycle = (previousCycle + stride) % 1;
    state.speed = speedAt(dt);
    state.charge = chargeAt(dt);
    for (const puff of state.dust) puff.age += dt;
    while (state.dust[0]?.age >= DUST_TIME) state.dust.shift();
    if (!reducedMotion && grounded && travel > 0 && state.speed > 120) {
      const hoof = horse.hoofContact(previousCycle, previousCycle + stride, locomotion);
      if (hoof !== null) state.dust.push({ x: unit.x + unit.facing * hoof / xScale, y: unit.y,
        facing: unit.facing, age: 0, strength: .10 + .22 * clamp((state.speed - 120) / 460) });
    }
  }

  function drawArmor(ctx, hip, lean, gait, cycle, side) {
    const cloth = scarves[side];
    const trail = 13 * gait;
    ctx.save();
    ctx.translate(hip.x, hip.y);
    ctx.rotate(lean);
    const hemX = -24 - trail;
    const hemY = -25 - trail * .32 + 3 * gait * Math.sin(4 * Math.PI * cycle);
    ctx.beginPath();
    ctx.moveTo(-5, -34);
    ctx.quadraticCurveTo(-17, -38, hemX, hemY - 5);
    ctx.quadraticCurveTo(hemX + 4, hemY, hemX + 1, hemY + 3);
    ctx.quadraticCurveTo(-18, -25, -5, -28);
    ctx.closePath();
    ctx.fillStyle = cloth[0];
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-8, -33);
    ctx.quadraticCurveTo(-18, -36, hemX + 2, hemY - 3);
    ctx.strokeStyle = cloth[1];
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.save();
    ctx.scale(.245, .245);
    part(ctx, parts.torso);
    ctx.restore();
    ctx.translate(-18, -62);
    ctx.scale(.66, .66);
    ctx.translate(-124, -69);
    ctx.clip(helmet);
    ctx.drawImage(helmets, 121, 67 + (side === 'enemy' ? 1500 : 0), 56, 60, 121, 67, 56, 60);
    ctx.restore();
  }

  function drawArm(ctx, shoulder, hand, far) {
    const elbow = joint(shoulder, hand, far ? 16 : 19, far ? 17 : 20, -1);
    const source = far ? (rearArmor ??= bakeBrightness(atlas, .75)) : atlas;
    segment(ctx, parts.sleeve, shoulder, elbow, source);
    segment(ctx, parts.bracer, elbow, hand, source);
  }

  function drawGlove(ctx, hand, angle) {
    ctx.save();
    ctx.translate(hand.x, hand.y);
    ctx.rotate(angle);
    polygon(ctx, '#282528', [-4, -2], [-1, -4], [4, -3], [5, 1], [2, 4], [-4, 3]);
    polygon(ctx, '#665847', [-2, -3], [3, -2], [3, 0], [-1, 1], [-3, 0]);
    ctx.restore();
  }

  function drawRider(ctx, pose, { saddle, stirrup, bit, pitch }) {
    const { side, locomotion, charge, thrust, gather, jumpLean, targetMounted, rear } = pose;
    const effort = locomotion.effort;
    const lean = .05 + .22 * effort + .34 * charge + .14 * thrust + jumpLean + .62 * pitch;
    const hip = { x: saddle.x, y: saddle.y - 1 };
    const anchor = (x, y) => ({
      x: hip.x + x * Math.cos(lean) - y * Math.sin(lean),
      y: hip.y + x * Math.sin(lean) + y * Math.cos(lean),
    });
    const grip = {
      x: hip.x + 7 + 13 * charge - 12 * gather + 28 * thrust,
      y: hip.y - 21 + 7 * charge - 9 * gather + 5 * thrust,
      angle: -.60 + .59 * charge - .28 * gather + (targetMounted ? .64 : .98) * thrust,
      lengthScale: .83,
      tip: 98,
    };
    const reins = { x: hip.x + 25 + 6 * jumpLean - 13 * (rear?.amount ?? 0), y: hip.y - 13 + 5 * effort };
    drawArm(ctx, anchor(-9, -28), reins, true);
    leg(ctx, anchor(1, 1), { ...stirrup, angle: pitch + .12 }, false);
    drawArmor(ctx, hip, lean, effort, pose.cycle, side);
    drawArm(ctx, anchor(7, -28), grip, false);
    horse.drawReins(ctx, bit, reins);
    drawWeapon(ctx, grip, side, 9 * effort);
    drawGlove(ctx, grip, grip.angle);
    drawGlove(ctx, reins, pitch);
    return -Math.min(anchor(0, -63).y, grip.y + grip.tip * grip.lengthScale * Math.sin(grip.angle));
  }

  function surfaceFor(key, pose) {
    let surface = surfaces.get(key);
    if (surface?.pose === pose) return surface;
    if (!surface) {
      const canvas = document.createElement('canvas');
      canvas.width = FRAME_WIDTH * FRAME_SCALE;
      canvas.height = FRAME_HEIGHT * FRAME_SCALE;
      surface = { canvas, ctx: canvas.getContext('2d') };
      surfaces.set(key, surface);
    }
    const { canvas, ctx } = surface;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(FRAME_SCALE, 0, 0, FRAME_SCALE, FRAME_LEFT * FRAME_SCALE, FRAME_TOP * FRAME_SCALE);
    let height = 151;
    const offset = horse.draw(ctx, pose.cycle, pose.gait, false, pose.jumpPose, pose.locomotion, {
      rear: pose.rear, rider: saddle => { height = drawRider(ctx, pose, saddle); },
    });
    surface.height = height - offset + 8;
    surface.pose = pose;
    return surface;
  }

  function draw(ctx, unit, options) {
    const state = unit.cavalryAnimation;
    if (options.showContact && state) {
      for (const puff of state.dust) {
        ctx.save();
        ctx.translate((puff.x - unit.x) * options.xScale, (puff.y - unit.y) * options.yScale + 2);
        ctx.scale(puff.facing, 1);
        horse.drawHoofDust(ctx, puff.age, 0, DUST_TIME, 0, 21, puff.strength);
        ctx.restore();
      }
    }
    if (!atlas.naturalWidth || !helmets.naturalWidth || !horse.ready()) {
      ctx.save();
      ctx.scale(unit.facing, 1);
      horse.draw(ctx);
      ctx.restore();
      return 148;
    }
    const pose = state?.pose;
    const resting = !pose || !(pose.gait || pose.jumpPose || pose.rear?.amount || pose.thrust || pose.gather || pose.charge > .001);
    if (resting && !idleFrames.has(unit.side)) {
      idleFrames.set(unit.side, samplePose({ side: unit.side }, 0, 0, 0, 0, 0, options));
    }
    const framePose = resting ? idleFrames.get(unit.side) : pose;
    const frame = surfaceFor(resting ? framePose : state, framePose);
    ctx.save();
    ctx.scale(pose?.facing ?? unit.facing, 1);
    ctx.drawImage(frame.canvas, -FRAME_LEFT, -FRAME_TOP, FRAME_WIDTH, FRAME_HEIGHT);
    ctx.restore();
    return frame.height;
  }

  globalThis.SkirmishCavalry = { load, advance, draw };
})();
