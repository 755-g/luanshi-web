(() => {
  'use strict';
  // Every index is a complete painted character, not an independently moved limb.
  // Four rows: locomotion / shoulder + cross / catch + lift + slam / armor + flinch.
  const SOURCE = './art/iron-general/atlas.png';
  // Indices 18/19 use the two-fist skill strip, 20–37 the regular punches,
  // and 38–46 the guard, alternating punches and finisher under Iron Coat.
  const SIDE = 146; // ~112 world units of standing art, matching the sword commander's scale.
  const COAT_GUARD = 38;
  const COAT_HEAVY_LOAD = 44;
  const PUNCH_POSES = [
    { windup: [[0, 20], [.60, 21]], recovery: [[0, 21], [.46, 23]] },
    { windup: [[0, 23], [.44, 21], [.78, 22]], recovery: [[0, 22], [.36, 21], [.68, 29]] },
    { windup: [[0, 29], [.38, 30], [.80, 31]], recovery: [[0, 31], [.40, 30], [.68, 32]] },
    { windup: [[0, 32], [.43, 33], [.79, 34]], recovery: [[0, 34], [.38, 33], [.69, 35]] },
    { windup: [[0, 35], [.40, 36], [.80, 37]], recovery: [[0, 37], [.42, 36], [.72, 26]] },
    { windup: [[0, 26], [.93, 27]], recovery: [[0, 27], [.28, 28], [.78, 20]] },
  ];
  // The original cels share a baseline but their planted feet have slightly different origins.
  const PUNCH_OFFSETS = [0, 3, -3, -2, 0, 3, 7, 3, 4];
  const PUNCH_FALLBACK = [0, 5, 17, 16, 7, 5, 6, 17, 7];
  const STRIP_FALLBACK = [23, 23, 23, 24, 24, 22, 25, 25, 25];
  const COAT_LEFT = {
    windup: [[0, COAT_GUARD], [.34, 39], [.76, 40]], recovery: [[0, 40], [.48, 39], [.71, 41]],
  };
  const COAT_RIGHT = {
    windup: [[0, 41], [.35, 42], [.77, 43]], recovery: [[0, 43], [.48, 42], [.71, COAT_GUARD]],
  };
  const COAT_PUNCH_POSES = [COAT_LEFT, COAT_RIGHT, COAT_LEFT, COAT_RIGHT,
    { windup: COAT_LEFT.windup, recovery: [[0, 40], [.48, 39], [.71, COAT_HEAVY_LOAD]] },
    { windup: [[0, COAT_HEAVY_LOAD], [.80, 42], [.94, 45]], recovery: [[0, 45], [.34, 46], [.80, COAT_GUARD]] },
  ];

  const TAU = Math.PI * 2;
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = t => Math.max(0, Math.min(1, t));
  const smooth = t => t * t * (3 - 2 * t);
  const rev = t => 1 - (1 - t) ** 3;
  const celPoint = (u, v, scale) => [(u - 128) * SIDE / 256 * scale, (v - 230.4) * SIDE / 256 * scale];
  const punchProgress = a => clamp(1 - a.left / (a.hit ? a.recovery : a.windup));

  function punchLean(stage, hit, t, ironPunch) {
    const heavy = stage === 6;
    const reach = ironPunch ? (heavy ? .105 : stage % 2 ? .054 : .071) : heavy ? .077 : .044;
    if (hit) return -reach * (1 - smooth(clamp(t / .75)));
    const load = heavy ? .075 : .027;
    const turn = heavy ? .77 : ironPunch ? .35 : .43;
    return t < turn ? load * smooth(t / turn) : mix(load, -reach, smooth((t - turn) / (1 - turn)));
  }

  function frame(unit, clock, reduced, ready) {
    const coat = unit.profile.ironCoat;
    const active = unit.ironUntil > clock + 1e-8;
    const age = active ? coat.duration - (unit.ironUntil - clock) : Infinity;
    const a = unit.action;
    if (!active && unit.reaction && !a) return 15;
    if (a?.kind === 'skill') return a.hit ? (a.left > .09 ? 19 : 0) : 18;
    const punch = (a?.ironPunch ? COAT_PUNCH_POSES : PUNCH_POSES)[a?.attackStage - 1];
    if (punch) {
      const t = punchProgress(a);
      return (a.hit ? punch.recovery : punch.windup).findLast(([start]) => t >= start)[1];
    }
    if (age < .12) return 12;
    if (age < .28) return 13;
    if (unit.dash > 0) return 4;
    if (unit.moving) return reduced ? 2 : (Math.sin(unit.phase || 0) < 0 ? 3 : 2);
    // Keep the linked guard briefly for a late tap as well as for held J.
    if (unit.combo?.left > .18) {
      return (active ? COAT_PUNCH_POSES : PUNCH_POSES)[unit.combo.stage - 1].windup[0][1];
    }
    if (active) return COAT_GUARD;
    return ready ? 1 : 0;
  }
  // Real palm/knuckle coordinates in the painted contact cels. All effects use the
  // fighter's mirrored transform, not interpolated limbs or a screen-wide sweep.
  const STRIKES = [
    { u: 207, v: 94, impactHeight: 55, duration: .14, arc: [-.18, -.37, -.12,  .02], width: .072, rim: '#d9ebbc' },
    { u: 219, v: 78, impactHeight: 63, duration: .15, arc: [ .13,  .31, -.18, -.06], width: .082, rim: '#ffe6b2' },
    { u: 196, v: 125, impactHeight: 44, duration: .15, arc: [ .51,  .32, -.06, -.30], width: .095, rim: '#e4eed1' },
    { u: 202, v: 82, impactHeight: 60, duration: .16, arc: [-.70, -.66, -.20,  .11], width: .105, rim: '#eddfab' },
    { u: 174, v: 53, impactHeight: 72, duration: .17, arc: [ .87,  .28, -.33, -.42], width: .086, rim: '#f0deb6' },
    { u: 232, v: 89, impactHeight: 62, duration: .25, arc: [ .14,  .12, -.14,  .00], width: .230, rim: '#ffe6b8' },
  ];
  const COAT_STRIKES = [
    { u: 202, v: 87, impactHeight: 62, duration: .12, arc: [ .22,  .18,  .02, -.08], width: .072, rim: '#d8e6e9' },
    { u: 193, v: 101, impactHeight: 53, duration: .13, arc: [-.37, -.24,  .02,  .09], width: .092, rim: '#e4eef0' },
    { u: 206, v: 97, impactHeight: 59, duration: .23, arc: [ .32,  .22, -.09, -.07], width: .230, rim: '#dce9ea' },
  ];

  function cubic(path, u) {
    const v = 1 - u;
    return [
      v ** 3 * path[0][0] + 3 * v * v * u * path[1][0] + 3 * v * u * u * path[2][0] + u ** 3 * path[3][0],
      v ** 3 * path[0][1] + 3 * v * v * u * path[1][1] + 3 * v * u * u * path[2][1] + u ** 3 * path[3][1],
    ];
  }

  function ribbon(ctx, path, width, alpha, rim, start = 0) {
    if (alpha <= .012) return;
    const steps = 13, left = [], right = [];
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const u = mix(start, 1, f);
      const [x, y] = cubic(path, u);
      const [x0, y0] = cubic(path, Math.max(0, u - .01));
      const [x1, y1] = cubic(path, Math.min(1, u + .01));
      const len = Math.hypot(x1 - x0, y1 - y0) || 1;
      const taper = Math.sin(Math.PI * f) ** .72 * (.55 + .50 * f) * width;
      const nx = (y0 - y1) * taper / len, ny = (x1 - x0) * taper / len;
      left.push([x + nx, y + ny]);
      right.push([x - nx, y - ny]);
    }
    const tail = left[0], tip = path[3];
    const grad = ctx.createLinearGradient(...tail, ...tip);
    grad.addColorStop(0, '#c1a37d00');
    grad.addColorStop(.29, '#a6b4a578');
    grad.addColorStop(.66, rim);
    grad.addColorStop(.88, '#fff3d7');
    grad.addColorStop(1, '#fff6d6a0');
    const boundary = (edge, from = 0, to = edge.length) => {
      ctx.beginPath();
      ctx.moveTo(...edge[from]);
      for (let j = from + 1; j < to; j++) ctx.lineTo(...edge[j]);
    };
    ctx.save();
    ctx.globalAlpha *= alpha * .74;
    const silhouette = [...left, ...right.slice().reverse()];
    boundary(silhouette);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    // The cool underside and firelit sharp edge keep these visually in the
    // same palette as the dusty battlefield. Do not stroke the whole silhouette.
    ctx.strokeStyle = '#423f35';
    ctx.lineWidth = Math.max(.55, width * .25);
    boundary(right, 3, right.length - 1);
    ctx.stroke();
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(.65, width * .32);
    boundary(left, 3);
    ctx.stroke();
    ctx.restore();
  }

  function drawGathering(ctx, phase, reduced) {
    phase = reduced ? .76 : clamp(phase);
    if (phase < .23) return;
    const t = rev((phase - .23) / .77);
    const alpha = (reduced ? .43 : .35 + t * .45) * clamp((phase - .23) * 4);
    const [x, y] = celPoint(132, 90, 1);
    for (const sign of [-1, 1]) {
      const gap = mix(45, 11, t);
      const path = [
        [x + sign * (gap + 17), y + 15],
        [x + sign * (gap + 12), y - 23],
        [x + sign * (gap * .60), y - 14],
        [x + sign * gap, y - 3],
      ];
      ribbon(ctx, path, (3.1 + t * 1.65) * (sign < 0 ? .90 : 1), alpha, sign < 0 ? '#cdd9bf' : '#f6deb3');
      if (!reduced) {
        const echo = path.map(([px, py]) => [px + sign * 7, py - 6]);
        ribbon(ctx, echo, 1.55, alpha * .62, '#b9c0aa', .16);
      }
    }
  }

  function drawHeavyCharge(ctx, phase, reduced, ironPunch) {
    const t = clamp((phase - .21) / .72);
    if (!t) return;
    const [x, y] = ironPunch ? celPoint(69, 146, 1) : celPoint(62, 133, 1);
    const radius = 9 + t * 7;
    const light = ctx.createRadialGradient(x, y, 1, x, y, radius);
    light.addColorStop(0, '#ffdc9c88');
    light.addColorStop(.48, '#dfac6444');
    light.addColorStop(1, '#d29a6500');
    ctx.save();
    ctx.globalAlpha *= reduced ? .38 : smooth(t) * .85;
    ctx.fillStyle = light;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    if (!reduced) {
      ctx.beginPath();
      ctx.strokeStyle = '#ffe4aeae';
      ctx.lineWidth = 1.15;
      const travel = 9 + 12 * (1 - t);
      for (const angle of [-2.5, -1.8, 2.3]) {
        const dx = Math.cos(angle), dy = Math.sin(angle);
        ctx.moveTo(x + dx * travel, y + dy * travel);
        ctx.lineTo(x + dx * (travel + 5), y + dy * (travel + 5));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPunchWind(ctx, effect, age, view) {
    const { sx, sy, scale, reduced } = view;
    const { attackStage: stage, shape, ironPunch } = effect;
    const shock = shape.type === 'iron_shock';
    const swing = ironPunch ? COAT_STRIKES[shape.ironHeavy ? 2 : (stage - 1) % 2] : STRIKES[stage - 1];
    ctx.save();
    ctx.translate(effect.x * sx, effect.y * sy);
    ctx.scale(Math.sign(effect.dx) || 1, 1);
    if (shock) {
      const f = clamp(age / .22);
      const [x, y] = celPoint(145, 88, scale);
      const alpha = (1 - f) ** 1.8;
      for (const sign of [-1, 1]) {
        ribbon(ctx, [[x + sign * 37 * scale, y + 11 * scale], [x + sign * 35 * scale, y - 19 * scale],
          [x + sign * 13 * scale, y - 12 * scale], [x + sign * (3 + f * 20) * scale, y]],
          4.7 * scale, alpha * (reduced ? .50 : .82), '#ffe3ad', f * .5);
      }
    } else {
      if (!swing || age >= swing.duration) { ctx.restore(); return; }
      const f = clamp(reduced ? .23 : age / swing.duration);
      const [x, y] = celPoint(swing.u, swing.v, scale);
      const follow = reduced ? 0 : y * punchLean(stage, true, clamp(age / (ironPunch ? .115 : .16)), ironPunch);
      const heavy = shape.ironHeavy;
      const ample = shape.range * sx;
      const front = Math.max(x + 5 * scale, Math.min(ample, x + follow + (heavy ? 45 : 25) * scale));
      const curve = swing.arc.map(v => v * 39 * scale);
      const lag = rev(f) * scale * (reduced ? 0 : 7);
      const path = [
        [Math.max(0, x * (heavy ? .15 : .41)) + lag * .35, y + curve[0] + lag],
        [x + follow - (heavy ? 17 : 6) * scale + lag * .18, y + curve[1] + lag],
        [mix(x, front, heavy ? .92 : .61), y + curve[2] + lag * .35],
        [front, y + curve[3] - lag * .4],
      ];
      const alpha = Math.min(1, .92 + age * 4) * (1 - clamp(age / swing.duration)) ** .71;
      const width = swing.width * 53 * scale * (1 - f * .72);
      ribbon(ctx, path, width, alpha, swing.rim, f * .39);
      if (!reduced) {
        const echo = path.map(([px, py], i) => [px + (i - 3) * 1.5 * scale, py + (stage === 3 ? 7 : -8) * scale]);
        ribbon(ctx, echo, width * .33, alpha * .78, '#d8ddbb', .12 + f * .31);
        if (heavy) {
          const under = path.map(([px, py], i) => [px - (2 - i) * 1.3 * scale, py + 11 * scale]);
          ribbon(ctx, under, width * .23, alpha * .45, '#c7a879', f * .46);
          // A second tight streamer and a central flash: the force goes forward, not around him.
          const edge = path.map(([px, py], i) => [px - 2 * scale, py - (7 + i) * scale]);
          ribbon(ctx, edge, width * .17, alpha * .80, '#fff2c4', .22 + f * .44);
        }
      }
    }
    ctx.restore();
    if (reduced) return;
    const fade = (1 - clamp(age / (shape.heavy ? .26 : .16))) ** 1.65;
    if (fade < .04) return;
    for (const contact of effect.contacts) {
      if (!contact.amount) continue; // A whiff still leaves wind, but never contact sparks.
      const heavy = shape.heavy;
      ctx.save();
      ctx.translate(contact.x * sx, contact.y * sy - (shock ? 30 : swing.impactHeight) * scale);
      ctx.scale(scale, scale);
      const a = Math.atan2(contact.dy, contact.dx);
      for (let i = 0; i < (shape.ironHeavy ? 10 : heavy ? 7 : 4); i++) {
        const angle = a + (i - (shape.ironHeavy ? 4.5 : 2)) * (shape.ironHeavy ? .25 : .58) + (effect.id % 4) * .04;
        const drift = (3 + age * (70 + i * 11)) * (heavy ? 1.36 : 1);
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * drift, Math.sin(angle) * drift * .71);
        ctx.lineTo(Math.cos(angle) * (drift + 3.5 + i * .8), Math.sin(angle) * (drift + 3.5 + i * .8) * .71);
        ctx.strokeStyle = contact.guarded ? '#c4dfd0' : i % 3 === 0 ? '#f0ae6b' : '#ffe9b1';
        ctx.lineWidth = i % 3 === 0 ? .85 : 1.6;
        ctx.globalAlpha = fade * (heavy ? .84 : .66);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawShockGround(ctx, point, range, age, view, windup = false) {
    const { sx, sy, scale, reduced } = view;
    const baseX = range * sx;
    const baseY = Math.min(range * sy, baseX * .60);
    const alive = clamp(1 - age / .51);
    const expanding = reduced ? .98 : mix(.32, 1, rev(clamp(age / .32)));
    ctx.save();
    ctx.translate(point.x * sx, point.y * sy + 1.7 * scale);
    if (windup) {
      // Soft ground outline is the actual close danger zone; the brighter moving
      // air comes from the fists, not a giant circle stamped over the character.
      const hot = reduced ? .40 : .18 + age ** 3 * .48;
      ctx.beginPath();
      ctx.ellipse(0, 0, baseX, baseY, 0, 0, TAU);
      ctx.setLineDash([4 * scale, 6 * scale]);
      ctx.strokeStyle = '#eac998';
      ctx.globalAlpha = hot;
      ctx.lineWidth = 1.7 * scale;
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (alive <= 0) { ctx.restore(); return; }
    const rx = baseX * expanding, ry = baseY * expanding;
    const fade = alive ** 1.2;
    const washed = ctx.createRadialGradient(0, 0, rx * .42, 0, 0, rx);
    washed.addColorStop(0, '#c6986700');
    washed.addColorStop(.73, '#b996654b');
    washed.addColorStop(.9, '#edc68a90');
    washed.addColorStop(1, '#e0c69900');
    ctx.save();
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fillStyle = washed;
    ctx.globalAlpha = fade * .57;
    ctx.fill();
    ctx.restore();
    // Tapered, irregular crests rather than a second targeting reticle.
    const crests = [[-.31, .89], [.77, .56], [1.46, 1.05], [2.71, .77], [3.66, 1.30], [5.21, .60]];
    for (const [i, [start, arc]] of crests.entries()) {
      const a = start + (reduced ? 0 : age * (.37 - i * .08));
      const outer = [], inner = [];
      for (let j = 0; j <= 14; j++) {
        const t = j / 14, angle = a + arc * t;
        const thick = Math.sin(Math.PI * t) ** .77 * (3 + t * 5.5) * scale * (.45 + alive * .55);
        const x = Math.cos(angle), y = Math.sin(angle);
        outer.push([rx * x, ry * y]);
        inner.push([(rx - thick * 2.0) * x, (ry - thick * 1.3) * y]);
      }
      const grad = ctx.createLinearGradient(...outer[0], ...outer.at(-1));
      grad.addColorStop(0, '#a58b6400');
      grad.addColorStop(.41, i % 2 ? '#ddac77b3' : '#c6c3a2a8');
      grad.addColorStop(.76, '#ffdfac');
      grad.addColorStop(1, '#ffeec900');
      ctx.beginPath();
      ctx.moveTo(...outer[0]);
      for (const point of [...outer.slice(1), ...inner.reverse()]) ctx.lineTo(...point);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.globalAlpha = fade * .74;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(...outer[4]);
      for (const point of outer.slice(5)) ctx.lineTo(...point);
      ctx.strokeStyle = grad;
      ctx.globalAlpha = fade * .83;
      ctx.lineWidth = 1.1 * scale;
      ctx.stroke();
      if (reduced) continue;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * .84, ry * .77, 0, a + arc * .16, a + arc * .74);
      ctx.strokeStyle = '#dfb880';
      ctx.globalAlpha = fade * (.16 + i % 2 * .12);
      ctx.lineWidth = 1.65 * scale;
      ctx.stroke();
    }
    if (!reduced) {
      for (let i = 0; i < 12; i++) {
        const a = i * 2.39996 + .41;
        const offset = .62 + (i % 4) * .09;
        const cx = Math.cos(a) * offset * rx, cy = Math.sin(a) * offset * ry;
        const radius = (3.2 + i % 4 * 1.7 + age * 11) * scale;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1.28, .49);
        const dust = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
        dust.addColorStop(0, '#ceab79b5');
        dust.addColorStop(.52, '#bd935f66');
        dust.addColorStop(1, '#af895800');
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, TAU);
        ctx.globalAlpha = fade * (.41 + i % 3 * .08);
        ctx.fillStyle = dust;
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function create() {
    const atlas = new Image();
    atlas.src = SOURCE;
    const walk = new Image();
    walk.src = './art/iron-general/walk.png';
    const combo = new Image();
    combo.src = './art/iron-general/combo.png';
    const punches = new Image();
    punches.src = './art/iron-general/six-punch.png';
    const punchStrips = new Image();
    punchStrips.src = './art/iron-general/punch-transitions.png';
    const coatPunches = new Image();
    coatPunches.src = './art/iron-general/coat-punches.png';
    function draw(ctx, unit, clock, reduced, ready) {
      if (!atlas.complete || !atlas.naturalWidth) return;
      let index = frame(unit, clock, reduced, ready);
      const stepping = (index === 2 || index === 3) && walk.complete && walk.naturalWidth > 0;
      const coatPose = index >= COAT_GUARD && coatPunches.complete && coatPunches.naturalWidth > 0;
      if (index >= COAT_GUARD && !coatPose) index = 14;
      const stripPose = index >= 29 && !coatPose && punchStrips.complete && punchStrips.naturalWidth > 0;
      if (index >= 29 && !coatPose && !stripPose) index = STRIP_FALLBACK[index - 29];
      const regularPose = index >= 20 && !coatPose && !stripPose;
      const punchPose = regularPose && punches.complete && punches.naturalWidth > 0;
      if (regularPose && !punchPose) index = PUNCH_FALLBACK[index - 20];
      const comboPose = index >= 16 && index < 20 && combo.complete && combo.naturalWidth > 0;
      if (index >= 16 && index < 20 && !comboPose) index = [5, 7, 12, 13][index - 16];
      const sheet = stepping ? walk : coatPose ? coatPunches : stripPose ? punchStrips : punchPose ? punches : comboPose ? combo : atlas;
      const cels = coatPose || punchPose || stripPose ? 3 : 4;
      const cel = coatPose ? index - COAT_GUARD : stripPose ? index - 29 : punchPose ? index - 20 : index;
      const column = stepping ? (reduced ? 0 : Math.floor((unit.phase || 0) * 2 / Math.PI) & 3) : cel % cels;
      const w = sheet.naturalWidth / cels, h = sheet.naturalHeight / (stepping || comboPose ? 1 : cels);
      const row = stepping || comboPose ? 0 : Math.floor(cel / cels);
      const hasCoat = unit.ironUntil > clock + 1e-8;
      const left = unit.ironUntil - clock;
      const age = unit.profile.ironCoat.duration - left;
      ctx.save();
      if (hasCoat) {
        // Light hugs the armor. Keep the head and fists readable rather than
        // covering the entire sprite with an opaque shield or enlarging its reach.
        ctx.strokeStyle = '#cbd9e3';
        ctx.globalAlpha *= reduced ? .8 : Math.min(.92, .35 + Math.min(1, left * 3) * .52);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 2, 28 + (!reduced && age < .3 ? age * 18 : 0), 7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.shadowColor = '#d9ecff';
        ctx.shadowBlur = reduced ? 4 : (age < .28 ? 12 : 5);
      }
      const bob = !reduced && unit.moving && !unit.action ? Math.abs(Math.sin(unit.phase || 0)) * 1.05 : 0;
      const action = unit.action;
      const strike = action?.attackStage;
      if (strike && !reduced) {
        // Move the shoulders with the strike while the ground origin stays planted.
        ctx.transform(1, 0, punchLean(strike, action.hit, punchProgress(action), action.ironPunch), 1, 0, 0);
      }
      const offset = punchPose ? PUNCH_OFFSETS[cel] * SIDE / 256 : 0;
      ctx.drawImage(sheet, column * w, row * h, w, h,
        -SIDE / 2 + offset, -SIDE * .90 - bob, SIDE, SIDE);
      if (strike === 6 && (index === 26 || index === COAT_HEAVY_LOAD) && !action.hit) {
        drawHeavyCharge(ctx, punchProgress(action), reduced, action.ironPunch);
      }
      if (action?.kind === 'skill' && !action.hit) {
        drawGathering(ctx, 1 - action.left / action.windup, reduced);
      }
      ctx.restore();
    }
    return { draw };
  }
  const api = { frame, create, drawPunchWind, drawShockGround };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishIron = api;
})();
