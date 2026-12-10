// node tools/check-tactician.cjs [preview.png]
// Uses an installed Chromium browser and its native Canvas 2D renderer.
'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { access, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv[2] || path.join(tmpdir(), 'sanguo-tactician-animation-sequences.png'));
const factionsOutput = output.replace(/(?:\.png)?$/i, '-factions.png');

async function renderInBrowser() {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const waitFor = async (predicate, label) => {
    const deadline = performance.now() + 14000;
    while (!predicate()) {
      if (performance.now() > deadline) throw new Error('Timed out: ' + label);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  };
  const canvas = (w, h) => {
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    return layer;
  };
  const asset = async src => {
    const image = new Image();
    image.src = './art/' + src;
    await image.decode();
    return image;
  };
  const pixels = image => {
    const ctx = canvas(image.naturalWidth, image.naturalHeight).getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
  };
  const { sheets, cels, pixelsPerUnit, gutter, selectFrame, timelines, jumpFrames, idleRate, bowStride } =
    globalThis.tacticianLayout;
  const expected = {
    idle: 8, walk: 12, attack1: 7, attack2: 7, attack3: 9, skill: 9, banner: 8,
    crossbow: 14, jump: 6, aerial: 8, mounted_idle: 6, mounted_attack1: 6, mounted_attack2: 6, mounted_attack3: 6,
  };
  for (const [name, count] of Object.entries(expected)) assert(cels[name]?.length === count, 'Cel count: ' + name);
  const rig = SkirmishTactician.create();
  rig.load();

  let checkedCels = 0;
  const stats = Object.fromEntries(Object.keys(expected).map(name => [name, []]));
  const signatures = new Set();
  const idlePixels = [];
  for (const [sheet, stem] of sheets.entries()) {
    const [image, mask] = await Promise.all([asset('tactician-' + stem + '.webp'), asset('tactician-' + stem + '-mask.png')]);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    assert(width <= 2048, 'Packed atlas width: ' + stem);
    assert(mask.naturalWidth === width && mask.naturalHeight === height, 'Mask dimensions: ' + stem);
    const art = pixels(image);
    const dyed = pixels(mask);
    let assigned = 0;
    for (const [name, frames] of Object.entries(cels)) {
      for (const [index, cel] of frames.entries()) {
        if (cel.sheet !== sheet) continue;
        const id = name + '.' + index;
        const [x, y, w, h] = cel.crop;
        assert(x >= 0 && y >= 0 && x + w <= width && y + h <= height, 'Invalid crop: ' + id);
        for (const point of [cel.origin, cel.grip, cel.tip, cel.muzzle, cel.rein, cel.support].filter(Boolean)) {
          assert(point[0] >= 0 && point[1] >= 0 && point[0] < w && point[1] < h, 'Anchor outside crop: ' + id);
        }
        const hasInk = ([px, py], radius) => {
          for (let row = Math.max(0, py - radius); row <= Math.min(h - 1, py + radius); row++) {
            for (let col = Math.max(0, px - radius); col <= Math.min(w - 1, px + radius); col++) {
              if (art[((y + row) * width + x + col) * 4 + 3] > 68) return true;
            }
          }
          return false;
        };
        for (const field of ['grip', 'tip', 'rein', 'muzzle', 'support']) {
          if (cel[field]) assert(hasInk(cel[field], field === 'muzzle' ? 10 : 6), id + '.' + field + ' misses its artwork');
        }
        if (timelines[name] && name !== 'banner') assert(cel.grip && cel.tip, 'Missing sword anchors: ' + id);
        if (name === 'mounted_idle') assert(cel.rein, 'Missing rein grip: ' + id);
        if (name === 'crossbow') assert(cel.muzzle, 'Missing crossbow muzzle: ' + id);
        let count = 0;
        let coverage = 0;
        let sole = 0;
        let firstInk = h;
        let lowest = 0;
        let sumX = 0;
        let torsoArea = 0;
        let headX = 0;
        let headArea = 0;
        let artLight = 0;
        let artMass = 0;
        let maskLight = 0;
        let maskMass = 0;
        const idle = name === 'idle';
        const measureHead = idle || name === 'walk' || (name === 'crossbow' && index >= 2);
        const sample = idle ? new Uint8ClampedArray(w * h * 4) : null;
        let hash = 2166136261;
        const span = cel.origin[1] - cel.crown;
        assert(cel.crown >= 0 && span > 0, 'Missing crown registration: ' + id);
        for (let row = 0; row < h; row++) {
          for (let col = 0; col < w; col++) {
            const offset = ((y + row) * width + x + col) * 4;
            const alpha = art[offset + 3];
            const cloth = dyed[offset + 3];
            assert(cloth <= alpha, 'Cloth exceeds the painted silhouette: ' + id);
            if (!alpha) continue;
            const red = art[offset];
            const green = art[offset + 1];
            const blue = art[offset + 2];
            artMass += alpha;
            artLight += alpha * (.299 * red + .587 * green + .114 * blue);
            maskMass += cloth;
            maskLight += cloth * dyed[offset];
            if (sample) {
              const pixel = (row * w + col) * 4;
              sample[pixel] = red * alpha / 255;
              sample[pixel + 1] = green * alpha / 255;
              sample[pixel + 2] = blue * alpha / 255;
              sample[pixel + 3] = alpha;
            }
            count++;
            hash = Math.imul(hash ^ alpha ^ (row * w + col), 16777619);
            hash = Math.imul(hash ^ art[offset] ^ (art[offset + 1] << 8) ^ (art[offset + 2] << 16), 16777619);
            if (cloth >= 90) coverage++;
            assert(col >= gutter && row >= gutter && col < w - gutter && row < h - gutter, 'Transparent gutter: ' + id);
            const white = art[offset] >= 249 && art[offset + 1] >= 249 && art[offset + 2] >= 249;
            assert(!white || alpha >= 90, 'Pale fringe at ' + id + ' (' + col + ',' + row + ')');
            if (alpha >= 130) {
              if (row >= cel.origin[1] - 5 && row <= cel.origin[1] + 1) sole++;
              firstInk = Math.min(firstInk, row);
              lowest = row;
              if (row > cel.crown + span * .22 && row < cel.crown + span * .59 &&
                  Math.abs(col - cel.origin[0]) < span * .31) {
                sumX += col - cel.origin[0];
                torsoArea++;
              }
              if (measureHead && row >= cel.crown && row < cel.crown + span * .205 &&
                  Math.abs(col - cel.origin[0]) < span * .29) {
                headX += col - cel.origin[0];
                headArea++;
              }
            }
          }
        }
        assert(count > 2200 && coverage > 60, 'Empty sprite or faction mask: ' + id);
        assert(torsoArea > 100, 'Missing torso near origin: ' + id);
        if (!['jump', 'aerial'].includes(name) && !name.startsWith('mounted')) {
          assert(sole > 14 && lowest - cel.origin[1] <= 7, 'Ground anchor is off the painted soles: ' + id);
        }
        if (cel.support) assert(Math.abs(cel.support[1] - cel.origin[1]) <= 7, 'Walk support height: ' + id);
        if (name === 'idle' || name === 'walk' || name === 'mounted_idle') {
          assert(Math.abs(firstInk - cel.crown) <= 4, 'Visible crown does not match pin measurement: ' + id);
        }
        const signature = [w, h, count, hash].join('/');
        assert(!signatures.has(signature), 'Duplicate source cel: ' + id);
        signatures.add(signature);
        stats[name][index] = {
          height: span / pixelsPerUnit, area: count, torso: sumX / torsoArea / pixelsPerUnit,
          y: artLight / artMass, mLuma: maskLight / maskMass,
          sword: cel.tip && Math.hypot(cel.tip[0] - cel.grip[0], cel.tip[1] - cel.grip[1]) / pixelsPerUnit,
        };
        if (measureHead) {
          assert(headArea > 100, 'Missing head near origin: ' + id);
          stats[name][index].head = headX / headArea / pixelsPerUnit;
        }
        if (idle) {
          stats[name][index].soleY = lowest - cel.origin[1];
          idlePixels[index] = { data: sample, width: w, height: h, origin: cel.origin };
        }
        assigned += count;
        checkedCels++;
      }
    }
    let total = 0;
    for (let i = 3; i < art.length; i += 4) if (art[i]) total++;
    assert(assigned === total, 'Overlapping crops or unassigned art in ' + stem);
  }
  const gateFailures = [];
  const limit = (value, max, label) => {
    if (!(value <= max)) gateFailures.push(label + ' ' + value.toFixed(5) + ' exceeds ' + max);
  };
  const median = list => {
    const ordered = [...list].sort((a, b) => a - b);
    const mid = Math.floor(ordered.length / 2);
    return (ordered[mid] + ordered[ordered.length - 1 - mid]) / 2;
  };
  const relative = (a, b) => Math.abs(a - b) / Math.min(a, b);
  const idleY = median(stats.idle.map(cel => cel.y));
  const flicker = {};
  const idlePairs = [];
  let biggestAreaChange = 0;
  for (const [name, values] of Object.entries(stats)) {
    const loopStart = name === 'crossbow' ? 6 : 0;
    const pairs = values.slice(1).map((_, i) => [i, i + 1]);
    if (['walk', 'crossbow', 'mounted_idle'].includes(name)) pairs.push([values.length - 1, loopStart]);
    // Idle ping-pong visits the same consecutive pairs in reverse at the turnaround.
    const summary = { y: 0, mask: 0, steadyY: 0, steadyMask: 0, first: values[0].y, median: median(values.map(cel => cel.y)) };
    summary.baseline = Math.max(...values.map(cel => Math.abs(cel.y - idleY) / idleY));
    limit(summary.baseline, .1, name + ' Y vs idle median');
    flicker[name] = summary;
    const heights = values.map(cel => cel.height);
    const mean = heights.reduce((a, b) => a + b, 0) / heights.length;
    const deviation = Math.sqrt(heights.reduce((sum, h) => sum + (mean - h) ** 2, 0) / heights.length);
    const stable = ['idle', 'walk', 'crossbow', 'mounted_idle'].includes(name);
    assert(deviation < (stable ? 1.65 : 7), name + ' inconsistent body height: ' + deviation.toFixed(2));
    for (const [previousIndex, i] of pairs) {
      const label = name + ' ' + previousIndex + '→' + i;
      const current = values[i];
      const previous = values[previousIndex];
      const steady = name === 'crossbow' ? Math.min(previousIndex, i) >= loopStart : stable;
      const yChange = relative(current.y, previous.y);
      const maskChange = relative(current.mLuma, previous.mLuma);
      summary.y = Math.max(summary.y, yChange);
      summary.mask = Math.max(summary.mask, maskChange);
      limit(yChange, steady ? .045 : .08, label + ' adjacent Y');
      if (steady) {
        summary.steadyY = Math.max(summary.steadyY, yChange);
        summary.steadyMask = Math.max(summary.steadyMask, maskChange);
        limit(maskChange, .06, label + ' adjacent mask Y');
      }
      const areaChange = Math.abs(current.area - previous.area) / Math.max(current.area, previous.area);
      biggestAreaChange = Math.max(biggestAreaChange, areaChange);
      assert(areaChange < (name === 'idle' ? .15 : stable ? .32 : .49),
        name + '.' + i + ' silhouette change: ' + areaChange.toFixed(3));
      const torsoShift = Math.abs(current.torso - previous.torso);
      if (name === 'idle') {
        const headShift = Math.abs(current.head - previous.head);
        const mad = registeredMad(idlePixels[previousIndex], idlePixels[i]);
        idlePairs.push({ pair: previousIndex + '→' + i, torsoShift, headShift, mad });
        limit(torsoShift, 1, label + ' torso shift (world units)');
        limit(mad, 14, label + ' origin-aligned MAD');
      } else {
        assert(torsoShift < (stable ? 15 : 33), name + '.' + i + ' origin jumps');
      }
      if (current.sword && previous.sword) {
        const lens = Math.max(current.sword, previous.sword) / Math.min(current.sword, previous.sword);
        assert(lens < 1.55, name + '.' + i + ' sword length change: ' + lens.toFixed(3));
      }
    }
    if (name === 'walk' || name === 'crossbow') {
      const track = cels[name].slice(loopStart);
      const distance = name === 'walk' ? rig.strideLength : bowStride;
      const support = track.map(cel => (cel.support[0] - cel.origin[0]) / pixelsPerUnit);
      for (let i = 1; i < support.length; i++) {
        if (i === support.length / 2) continue;
        assert(Math.abs(support[i - 1] - support[i] - distance / support.length) < .55, name + ' plant slides');
      }
    }
  }
  const idleRange = key => {
    const values = stats.idle.map(stat => stat[key]);
    return Math.max(...values) - Math.min(...values);
  };
  const idleMotion = {
    torsoRange: idleRange('torso'), headRange: idleRange('head'),
    soleRange: idleRange('soleY'), crownRange: idleRange('height') * pixelsPerUnit,
    pairs: idlePairs,
  };
  limit(idleMotion.torsoRange, 1.5, 'idle torso range (world units)');
  limit(idleMotion.headRange, 1.5, 'idle head range (world units)');
  limit(idleMotion.soleRange, 1, 'idle sole range (atlas px)');
  limit(idleMotion.crownRange, 1.00001, 'idle crown range (atlas px)');

  // Check actual painted features against the idle and aimed stances.
  const bodyCenter = ({ head, torso }) => .65 * head + .35 * torso;
  for (const [name, start, center] of [
    ['walk', 0, median(stats.idle.map(bodyCenter))], ['crossbow', 6, bodyCenter(stats.crossbow[2])],
  ]) {
    for (let i = start; i < cels[name].length; i++) {
      const cel = cels[name][i];
      const offset = (cel.origin[0] - cel.bodyX) / pixelsPerUnit;
      limit(Math.abs(bodyCenter(stats[name][i]) + offset - center), .55, `${name}.${i} body alignment`);
    }
  }

  function registeredMad(a, b) {
    const left = -Math.max(a.origin[0], b.origin[0]);
    const right = Math.max(a.width - a.origin[0], b.width - b.origin[0]);
    const top = -Math.max(a.origin[1], b.origin[1]);
    const bottom = Math.max(a.height - a.origin[1], b.height - b.origin[1]);
    const offset = (cel, x, y) => {
      const col = x + cel.origin[0];
      const row = y + cel.origin[1];
      return col >= 0 && row >= 0 && col < cel.width && row < cel.height ? (row * cel.width + col) * 4 : -4;
    };
    let difference = 0;
    let count = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const ai = offset(a, x, y);
        const bi = offset(b, x, y);
        if (!(a.data[ai + 3] || b.data[bi + 3])) continue;
        count++;
        for (let k = 0; k < 4; k++) difference += Math.abs((a.data[ai + k] ?? 0) - (b.data[bi + k] ?? 0));
      }
    }
    return difference / (count * 4);
  }
  await waitFor(() => rig.ready, 'combined sprite atlases');
  await Promise.all(['frontier-warhorse.webp', 'vanguard-ground.webp'].map(asset));

  const rules = CommanderSkirmish;
  const unit = { ...rules.create({ mode: 'duel', player: 'tactician' }).units[0], facing: 1, phase: 0, gait: 0 };
  const timing = unit.profile;
  const combat = (spec, kind, stage, t, after = .08, flags = {}) => ({
    kind, attackStage: stage, windup: spec.windup, recovery: spec.recovery, hit: t >= 1,
    left: t >= 1 ? spec.recovery * (1 - after) : spec.windup * (1 - t), ...flags,
  });
  const sword = (stage, t, after) => combat(timing.attacks[stage - 1], 'attack', stage, t, after);
  const skill = (t, after) => combat(timing.skill, 'skill', 0, t, after);
  const banner = (t, after) => combat(timing.banner, 'banner', 0, t, after);
  const aerialSpec = { ...timing.airAttack, recovery: timing.airAttack.retreatDuration -
    timing.airAttack.windup + timing.airAttack.recovery };
  const aerial = (t, after) => combat(aerialSpec, 'aerial', 0, t, after, { aerial: true });
  const saddle = (stage, t, after) => combat(SkirmishMountedCombo.tactician.attacks[stage - 1],
    'mounted', stage, t, after, { mounted: true });
  const bow = { warmupLeft: 0, recoil: 0 };
  const step = (gait, phase) => ({ gait, phase: Math.PI * 2 * phase });
  const targets = [
    ['idle', '待机', {}],
    ['walk', '行走', step(1, .42)],
    ['attack1', '截风削', { action: sword(1, 1) }],
    ['attack2', '回掠刺', { action: sword(2, 1) }],
    ['attack3', '惊鸿剑气', { action: sword(3, 1) }],
    ['skill', '破阵长虹', { action: skill(1) }],
    ['banner', '扬旗督战', { action: banner(1) }],
    ['crossbow', '架弩待发', { crossbow: bow }],
    ['jump', '后跃', { jump: { left: .23, duration: .48 } }, false, 31],
    ['aerial', '落燕返射', { action: aerial(1) }, false, 40],
    ['mounted_idle', '提剑控缰', {}, true],
    ['mounted_attack1', '马背外挑', { action: saddle(1, 1) }, true],
    ['mounted_attack2', '反手回掠', { action: saddle(2, 1) }, true],
    ['mounted_attack3', '驰剑飞虹', { action: saddle(3, 1) }, true],
  ];
  for (const [name, label, state, mounted] of targets) {
    const pose = selectFrame({ ...unit, ...state }, false, Boolean(mounted), 0);
    assert(pose.name === name, 'State route: ' + label);
  }
  assert(selectFrame({ ...unit, action: sword(3, .38) }, false, false, 0).index === 2, 'True rear turn during windup');
  assert(selectFrame({ ...unit, crossbow: { ...bow, firePulse: 1 } }, false, false, 0).index === 3, 'Crossbow recoil');
  assert(selectFrame({ ...unit, crossbowExit: { weight: .31 } }, false, false, 0).index === 0, 'Crossbow lower');
  assert(selectFrame({ ...unit, action: banner(1) }, true, false, 0).index === 4, 'Reduced motion banner contact');
  assert(rig.reinGrip(unit, false, .30, 0) && !rig.reinGrip({ ...unit, action: saddle(2, 1) }, false, .30, 0), 'Horse rein route');
  assert(rig.strideLength === 108, 'Stride length contract');

  const stage = canvas(520, 420);
  const probe = stage.getContext('2d', { willReadFrequently: true });
  const drawImage = probe.drawImage.bind(probe);
  let draws = 0;
  probe.drawImage = (...args) => { draws++; drawImage(...args); };
  let samples = 0;
  for (const facing of [-1, 1]) {
    for (const reduced of [false, true]) {
      for (const [, , state, mounted, height = 0] of targets) {
        probe.setTransform(facing, 0, 0, 1, 250, 340);
        draws = 0;
        const air = rig.draw(probe, { ...unit, ...state, facing, flash: reduced ? .12 : 0 }, reduced, height, Boolean(mounted), .34, .18);
        assert(draws === 1 && air === height, 'Expected one whole cel at its lift');
        assert(probe.getTransform().a === facing && probe.getTransform().e === 250 && probe.globalAlpha === 1,
          'Unbalanced Canvas state');
        samples++;
      }
    }
  }

  const frameCases = Object.fromEntries(Object.keys(expected).map(name => [name, []]));
  const add = (name, index, state, mounted = false, lift = 0, now = 0) => {
    frameCases[name][index] = { name, index, state, mounted, lift, now };
  };
  const midway = (marks, index, end) => (marks[index] + (marks[index + 1] ?? end)) / 2;
  const split = progress => progress < 1 ? [progress, 0] : [1, progress - 1];
  for (let i = 0; i < cels.idle.length; i++) add('idle', i, {}, false, 0, (i + .5) / idleRate);
  for (let i = 0; i < cels.walk.length; i++) add('walk', i, step(1, (i + .5) / cels.walk.length));
  for (const [name, marks] of Object.entries(timelines)) {
    const mounted = name.startsWith('mounted');
    for (let i = 0; i < marks.length; i++) {
      const t = midway(marks, i, 2);
      const [wind, recovery] = split(t);
      const stage = Number(name.at(-1));
      let state, lift = 0;
      if (mounted) state = { action: saddle(stage, wind, recovery), horseCycle: i / 21 };
      else if (name.startsWith('attack')) state = { action: sword(stage, wind, recovery) };
      else if (name === 'skill') state = { action: skill(wind, recovery) };
      else if (name === 'banner') state = { action: banner(wind, recovery) };
      else {
        const elapsed = t < 1 ? t * timing.airAttack.windup :
          timing.airAttack.windup + (t - 1) * (timing.airAttack.retreatDuration - timing.airAttack.windup + timing.airAttack.recovery);
        const duration = timing.airAttack.retreatDuration;
        const jump = elapsed < duration ? { left: duration - elapsed, duration, retreatDirection: -1, diveHeight: 8 } : null;
        state = { action: aerial(wind, recovery), jump };
        lift = jump ? Math.round(rules.jumpHeight(jump)) : 0;
      }
      const { action } = state;
      const at = key => key <= 1 ? key * action.windup : action.windup + (key - 1) * action.recovery;
      assert(at(marks[i + 1] ?? 2) - at(marks[i]) >= 1 / 60, name + '.' + i + ' too brief at 60 Hz');
      add(name, i, state, mounted, lift);
    }
  }
  add('crossbow', 0, { crossbowExit: { weight: .2, facing: 1 } });
  add('crossbow', 1, { crossbow: { ...bow, weight: .45 } });
  add('crossbow', 2, { crossbow: bow });
  add('crossbow', 3, { crossbow: { ...bow, recoil: .96 } });
  add('crossbow', 4, { crossbow: { ...bow, recoil: .5 } });
  add('crossbow', 5, { crossbow: { ...bow, recoil: .13 } });
  const bowSteps = cels.crossbow.length - 6;
  for (let i = 0; i < bowSteps; i++) add('crossbow', 6 + i, {
    crossbow: bow, ...step(.62, (i + .5) / bowSteps * bowStride / rig.strideLength),
  });
  for (let i = 0; i < jumpFrames.length; i++) {
    const jump = { left: 1 - midway(jumpFrames, i, 1), duration: 1 };
    add('jump', i, { jump }, false, Math.round(rules.jumpHeight(jump)));
  }
  for (let i = 0; i < cels.mounted_idle.length; i++) {
    add('mounted_idle', i, { horseCycle: (i + .5) / cels.mounted_idle.length }, true);
  }
  const cases = Object.values(frameCases).flat();
  assert(cases.length === checkedCels, 'Missing a per-cel runtime sample');
  const clock = performance.now;
  try {
    for (const { name, index, state, mounted, lift, now } of cases) {
      const fighter = { ...unit, ...state };
      const chosen = selectFrame(fighter, false, mounted, now);
      assert(chosen.name === name && chosen.index === index, 'Unreachable animated cel: ' + name + '.' + index);
      performance.now = () => now * 1000;
      probe.setTransform(1, 0, 0, 1, 250, 340);
      draws = 0;
      assert(rig.draw(probe, fighter, false, lift, mounted, mounted ? .32 : 0) === lift && draws === 1,
        'Could not render ' + name + '.' + index);
      samples++;
    }
  } finally {
    performance.now = clock;
  }
  const beatCount = 2 * (cels.idle.length - 1);
  const beatOrder = Array.from({ length: beatCount + 1 }, (_, i) => selectFrame(unit, false, false, (i + .1) / idleRate).index);
  assert(idleRate >= 9 && idleRate <= 11 &&
    beatOrder.every((index, i) => index === Math.min(i, beatCount - i)), 'Idle ping-pong lost an endpoint');
  const still = selectFrame({ ...unit, horseCycle: .732 }, false, true, 0);
  assert(still.index === Math.floor(.732 * cels.mounted_idle.length), 'Rider must follow horseCycle');
  const walkingBow = { ...unit, ...step(.7, .21), crossbow: bow };
  const recoilBow = { ...walkingBow, crossbow: { ...bow, firePulse: 1 } };
  assert(selectFrame(walkingBow, false, false, 0).index === selectFrame(recoilBow, false, false, 0).index &&
    selectFrame(recoilBow, false, false, 0).flash, 'A bolt interrupted the walk cycle');

  const fieldRig = SkirmishTactician.create({ lockStepFeet: false });
  fieldRig.load();
  await waitFor(() => fieldRig.ready, 'frontier sprite atlases');
  const fieldCtx = canvas(400, 340).getContext('2d');
  let blit;
  fieldCtx.drawImage = (sprite, x, y, width, height) => {
    blit = { sprite, x, y, width, height, matrix: fieldCtx.getTransform(), smoothing: fieldCtx.imageSmoothingEnabled };
  };
  for (const scale of [1.25, 2.5]) {
    fieldRig.setDisplayScale(scale);
    for (const { name, index, state } of cases) {
      const cel = cels[name][index];
      if (cel.bodyX == null) continue;
      const [, , width, height] = cel.crop;
      const density = Math.min(1, scale / pixelsPerUnit);
      for (const facing of [-1, 1]) {
        fieldCtx.setTransform(facing * scale, 0, 0, scale, 200.25, 250.75);
        fieldRig.draw(fieldCtx, { ...unit, ...state, facing }, false);
        const bodyX = blit.matrix.e + facing * scale * (blit.x + cel.bodyX / pixelsPerUnit);
        assert(Math.abs(bodyX - 200.25) < .001 && blit.matrix.f === 250.75,
          'Frontier walk did not anchor the body to the world position: ' + name + '.' + index + ' at ' + bodyX);
        assert(blit.sprite.width === Math.round(width * density) && blit.sprite.height === Math.round(height * density),
          'Cached sprite does not match the canvas density: ' + name);
        assert(blit.smoothing === (density === 1) && fieldCtx.imageSmoothingEnabled,
          'Screen-sized cel was softened again or changed smoothing for the scene: ' + name);
      }
    }
  }

  const sides = [['ally', '青玉'], ['enemy', '赤旗'], ['third', '玄甲'], ['fourth', '金戈']];
  const hues = sides.map(([side]) => {
    const context = canvas(520, 300).getContext('2d', { willReadFrequently: true });
    context.translate(155, 245);
    rig.draw(context, { ...unit, side, action: banner(1) }, true);
    return context.getImageData(0, 0, 520, 300).data;
  });
  for (let j = 1; j < hues.length; j++) {
    let changes = 0;
    for (let i = 0; i < hues[0].length; i += 4) {
      assert(hues[0][i + 3] === hues[j][i + 3], 'Faction mask changed silhouette alpha');
      if (Math.abs(hues[0][i] - hues[j][i]) + Math.abs(hues[0][i + 1] - hues[j][i + 1]) > 22) changes++;
    }
    assert(changes > 750, 'Team colors are weak or missing in the flag');
  }

  function figure(ctx, x, y, scale, state, mounted = false, air = 0, side = 'ally') {
    const fighter = { ...unit, ...state, side };
    const gait = mounted ? .32 : 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    if (mounted) {
      const grip = rig.reinGrip(fighter, false, gait, 0);
      ctx.translate(0, SkirmishHorse.draw(ctx, fighter.horseCycle ?? .21, gait, Boolean(grip), null, null, { grip }));
    }
    rig.draw(ctx, fighter, false, air, mounted, gait, 0);
    ctx.restore();
  }

  const paper = (ctx, x, y, w, h) => {
    const texture = ctx.createLinearGradient(0, y, 0, y + h);
    texture.addColorStop(0, '#e7dcc5');
    texture.addColorStop(1, '#bcaa8c');
    ctx.fillStyle = texture;
    ctx.fillRect(x, y, w, h);
  };
  const cellWidth = 172;
  const rowHeight = 223;
  const pad = 13;
  const grid = canvas(pad * 2 + cels.crossbow.length * cellWidth, pad * 2 + Object.keys(expected).length * rowHeight);
  const gridCtx = grid.getContext('2d');
  const labels = Object.fromEntries(targets.map(([name, title]) => [name, title]));
  gridCtx.fillStyle = '#2c2a23';
  gridCtx.fillRect(0, 0, grid.width, grid.height);
  for (const [row, [name, frames]] of Object.entries(frameCases).entries()) {
    const y = row * rowHeight + pad;
    gridCtx.fillStyle = '#f0e6d3';
    gridCtx.font = 'bold 18px "Microsoft YaHei", sans-serif';
    gridCtx.fillText(labels[name] + ' · ' + frames.length + ' 帧', pad + 7, y + 19);
    for (const [col, frame] of frames.entries()) {
      const x = pad + col * cellWidth;
      const top = y + 28;
      const width = cellWidth - 4;
      const height = rowHeight - 35;
      const floor = top + height - 21;
      paper(gridCtx, x, top, width, height);
      gridCtx.save();
      gridCtx.beginPath();
      gridCtx.rect(x, top, width, height);
      gridCtx.clip();
      gridCtx.strokeStyle = '#8e806b79';
      gridCtx.beginPath();
      gridCtx.moveTo(x + 7, floor);
      gridCtx.lineTo(x + width - 7, floor);
      gridCtx.stroke();
      const rootX = name === 'banner' ? 46 : name === 'skill' ? 80 : 84;
      performance.now = () => frame.now * 1000;
      try {
        figure(gridCtx, x + rootX, floor, name === 'banner' ? .73 : frame.mounted ? .82 : .86,
          frame.state, frame.mounted, frame.lift);
      } finally {
        performance.now = clock;
      }
      gridCtx.restore();
      gridCtx.font = '11px Consolas, monospace';
      gridCtx.fillStyle = '#554a3d';
      gridCtx.fillText(String(col + 1).padStart(2, '0'), x + 7, top + 14);
    }
  }

  const cellW = 203, cellH = 174, sideLabel = 78, margin = 16;
  const factionGrid = canvas(sideLabel + 7 * cellW + margin * 2, 2 * (4 * cellH + 37) + margin * 2);
  const factionCtx = factionGrid.getContext('2d');
  factionCtx.fillStyle = '#2c2a23';
  factionCtx.fillRect(0, 0, factionGrid.width, factionGrid.height);
  const sideColors = ['#8bc8ab', '#dda18a', '#b8acca', '#e9c078'];
  for (const [block, start] of [0, 7].entries()) {
    const y0 = margin + block * (4 * cellH + 37);
    for (let col = 0; col < 7; col++) {
      const [name, label, state, mounted, lift = 0] = targets[start + col];
      const x = margin + sideLabel + col * cellW;
      factionCtx.fillStyle = '#f3ebd9';
      factionCtx.font = '15px "Microsoft YaHei", sans-serif';
      factionCtx.fillText(label, x + 12, y0 + 22);
      for (const [row, [side, title]] of sides.entries()) {
        const y = y0 + 32 + row * cellH;
        paper(factionCtx, x, y, cellW - 5, cellH - 5);
        factionCtx.save();
        factionCtx.beginPath();
        factionCtx.rect(x, y, cellW - 5, cellH - 5);
        factionCtx.clip();
        figure(factionCtx, x + (name === 'banner' ? 50 : 86), y + 149, mounted ? .77 : .91,
          state, Boolean(mounted), lift, side);
        factionCtx.restore();
        if (col === 0) {
          factionCtx.fillStyle = sideColors[row];
          factionCtx.font = 'bold 17px "Microsoft YaHei", sans-serif';
          factionCtx.fillText(title, margin + 13, y + 51);
        }
      }
    }
  }

  const scenes = [];
  for (const [query, needsTactician] of [
    ['training=commander&without-tactician', false], ['training=duel', true], ['level=frontier', true],
  ]) {
    const frame = document.createElement('iframe');
    frame.style = 'position:absolute;left:-1200px;width:1000px;height:740px';
    frame.src = '/skirmish.html?' + query;
    const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
    document.body.append(frame);
    await loaded;
    const game = frame.contentWindow;
    if (needsTactician) {
      const select = game.document.getElementById(query === 'training=duel' ? 'training-player' : 'skirmish-commander-player');
      select.value = 'tactician';
      assert(select.value === 'tactician', 'Tactician missing from ' + query);
      select.dispatchEvent(new game.Event('change', { bubbles: true }));
    }
    await waitFor(() => game.renderCheck?.errors.length || game.renderCheck?.[needsTactician ? 'tactician' : 'vanguard'],
      query + ' render route');
    assert(!game.renderCheck.errors.length, query + ': ' + game.renderCheck.errors.join(' / '));
    if (query === 'training=duel') {
      game.document.getElementById('skirmish-start').click();
      const field = game.document.getElementById('battle-canvas');
      const key = type => field.dispatchEvent(new game.KeyboardEvent(type, { code: 'KeyL', bubbles: true }));
      key('keydown');
      key('keyup');
      await waitFor(() => game.renderCheck.modes.has('banner'), 'L tap banner');
      await waitFor(() => game.renderCheck.currentMode === 'idle', 'banner recovery');
      key('keydown');
      await waitFor(() => game.renderCheck.modes.has('fire'), 'L hold and crossbow recoil');
      key('keyup');
      await waitFor(() => game.renderCheck.modes.has('exit'), 'crossbow exit');
    }
    if (query === 'level=frontier') {
      game.document.getElementById('skirmish-start').click();
      const field = game.document.getElementById('battle-canvas');
      const key = (type, code) => field.dispatchEvent(new game.KeyboardEvent(type, { code, bubbles: true }));
      const startX = game.renderCheck.walk.x;
      key('keydown', 'KeyA');
      await waitFor(() => game.renderCheck.walk.x < startX - 60 && game.renderCheck.walk.gait > .6, 'frontier walk left');
      key('keyup', 'KeyA');
      await waitFor(() => game.renderCheck.walk.gait < .13, 'frontier return to idle');
      const turnX = game.renderCheck.walk.x;
      key('keydown', 'KeyD');
      await waitFor(() => game.renderCheck.walk.x > turnX + 45 && game.renderCheck.walk.gait > .6, 'frontier walk right');
      key('keyup', 'KeyD');
    }
    assert(!game.renderCheck.errors.length, query + ': ' + game.renderCheck.errors.join(' / '));
    scenes.push(query);
    frame.remove();
  }
  const png = layer => layer.toDataURL('image/png').split(',')[1];
  await fetch('/report', {
    method: 'POST',
    body: JSON.stringify({
      checkedCels, samples, scenes, biggestAreaChange, idleY, flicker, idleMotion, gateFailures,
      grid: png(grid), factions: png(factionGrid),
    }),
  });
}

function captureScene() {
  const report = globalThis.renderCheck = { errors: [], tactician: 0, vanguard: 0, modes: new Set() };
  addEventListener('error', event => {
    report.errors.push(event.message || event.target.src || event.target.href || 'resource error');
  }, true);
}
function watchSceneRig() {
  for (const [exportName, key] of [['SkirmishCommander', 'vanguard'], ['SkirmishTactician', 'tactician']]) {
    const api = globalThis[exportName];
    if (!api) continue;
    const create = api.create;
    api.create = (...params) => {
      const rig = create(...params);
      const draw = rig.draw;
      rig.draw = (...args) => {
        const air = draw(...args);
        if (key === 'vanguard' || rig.ready) renderCheck[key]++;
        const unit = args[1];
        if (key === 'tactician' && rig.ready && unit.side === 'ally') {
          renderCheck.walk = { x: unit.x, gait: unit.gait ?? 0 };
          const mode = unit.action?.kind ?? (unit.crossbow?.recoil ? 'fire' :
            unit.crossbow ? 'aim' : unit.crossbowExit ? 'exit' : 'idle');
          renderCheck.currentMode = mode;
          renderCheck.modes.add(mode);
        }
        return air;
      };
      return rig;
    };
  }
}

async function chromiumPath() {
  const candidates = process.platform === 'win32' ? [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ] : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  if (process.env.TACTICIAN_BROWSER) candidates.unshift(process.env.TACTICIAN_BROWSER);
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Check the next installation.
    }
  }
  throw new Error('Set TACTICIAN_BROWSER to an installed Chromium executable.');
}

async function main() {
  const cjs = require('../skirmish-tactician.js');
  assert.equal(cjs, globalThis.SkirmishTactician);
  assert.equal(cjs.create().strideLength, 108);

  const tempRoot = path.resolve(tmpdir());
  const browser = await chromiumPath();
  const profile = await mkdtemp(path.join(tempRoot, 'sanguo-check-'));
  const scripts = ['frontier', 'mounted-combo', 'charge-drill', 'frontier-cavalry', 'traffic', 'rules', 'rig', 'commander', 'horse'];
  const checkPage = '<!doctype html><meta charset="utf-8"><body>' +
    scripts.map(name => '<script src="/skirmish-' + name + '.js"></script>').join('') +
    '<script src="/layout.js"></script><script>(' + renderInBrowser.toString() + ')().catch(error => ' +
    'fetch("/report", {method:"POST",body:JSON.stringify({error:error.stack})}));</script>';
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.png': 'image/png', '.webp': 'image/webp', '.css': 'text/css; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
  const missing = new Set();
  let resolveReport;
  let rejectReport;
  const result = new Promise((resolve, reject) => { resolveReport = resolve; rejectReport = reject; });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/report' && req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      try {
        const report = JSON.parse(Buffer.concat(chunks).toString());
        if (report.error) rejectReport(new Error(report.error));
        else resolveReport(report);
      } catch (error) {
        rejectReport(error);
      }
      res.end();
      return;
    }
    if (url.pathname === '/') {
      res.setHeader('Content-Type', mime['.html']);
      res.end(checkPage);
      return;
    }
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    const layout = url.pathname === '/layout.js';
    const file = path.resolve(root, layout ? 'skirmish-tactician.js' : '.' + decodeURIComponent(url.pathname));
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      let content = await readFile(file);
      if (layout) {
        const marker = '  const api = { create };';
        content = content.toString().replace(marker,
          '  globalThis.tacticianLayout = { sheets, cels, pixelsPerUnit, gutter, selectFrame, timelines, jumpFrames, idleRate, bowStride };\n' + marker);
      }
      if (url.pathname === '/skirmish.html') {
        content = content.toString().replace('<head>', '<head><script>(' + captureScene.toString() + ')();</script>')
          .replace('<script src="./skirmish-scene.js">', '<script>(' + watchSceneRig.toString() +
            ')();</script><script src="./skirmish-scene.js">');
        if (url.searchParams.has('without-tactician')) {
          content = content.replace('<script src="./skirmish-tactician.js"></script>', '');
        }
      }
      res.setHeader('Content-Type', mime[path.extname(file)] ?? 'application/octet-stream');
      res.end(content);
    } catch {
      missing.add(url.pathname);
      res.writeHead(404);
      res.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const chrome = spawn(browser, [
    '--headless=new', '--user-data-dir=' + profile, '--no-first-run', '--disable-extensions',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    'http://127.0.0.1:' + server.address().port,
  ], { windowsHide: true, stdio: 'ignore' });
  chrome.on('error', rejectReport);
  const stopped = once(chrome, 'close').then(([code]) => rejectReport(new Error('Chromium exited with code ' + code)),
    rejectReport);
  const timeout = setTimeout(() => rejectReport(new Error('Chromium did not finish rendering within 60 seconds')), 60000);
  try {
    const report = await result;
    assert.deepEqual([...missing], [], 'Missing resources');
    const pct = value => (100 * value).toFixed(2) + '%';
    console.log('Idle median Y: ' + report.idleY.toFixed(2));
    console.log('Sequence           Adjacent Y   Adjacent mask   First vs idle   Median vs idle   Max vs idle');
    for (const [name, check] of Object.entries(report.flicker)) {
      const deviation = value => Math.abs(value - report.idleY) / report.idleY;
      const cols = [check.y, check.mask, deviation(check.first), deviation(check.median), check.baseline];
      console.log(name.padEnd(18) + cols.map(value => pct(value).padStart(12)).join('    '));
      if (name === 'crossbow') {
        console.log('  walk loop Y ' + pct(check.steadyY) + ', mask Y ' + pct(check.steadyMask));
      }
    }
    const motion = report.idleMotion;
    const points = ['torsoShift', 'headShift', 'mad'];
    console.log('Idle pair       Torso (world)   Head (world)     MAD');
    for (const pair of motion.pairs) {
      console.log(pair.pair.padEnd(12) + points.map(key => pair[key].toFixed(3).padStart(15)).join(''));
    }
    const maxima = points.map(key => Math.max(...motion.pairs.map(pair => pair[key])));
    console.log('Idle max        ' + maxima.map(value => value.toFixed(3)).join('   '));
    console.log('Idle ranges: torso ' + motion.torsoRange.toFixed(3) + ', head ' + motion.headRange.toFixed(3) +
      ' world units; sole ' + motion.soleRange.toFixed(2) + ', crown ' + motion.crownRange.toFixed(2) + ' atlas px');
    assert.deepEqual(report.gateFailures, [], 'Tactician anti-flicker gates');
    await Promise.all([
      writeFile(output, Buffer.from(report.grid, 'base64')),
      writeFile(factionsOutput, Buffer.from(report.factions, 'base64')),
    ]);
    console.log('Verified ' + report.checkedCels + ' whole cels, ' + report.samples + ' scene draws, and ' +
      report.scenes.join(', '));
    console.log('Largest adjacent silhouette area change: ' + (100 * report.biggestAreaChange).toFixed(1) + '%');
    console.log(output);
    console.log(factionsOutput);
  } finally {
    clearTimeout(timeout);
    server.closeAllConnections();
    server.close();
    chrome.kill();
    await stopped;
    if (path.dirname(profile) === tempRoot) await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
