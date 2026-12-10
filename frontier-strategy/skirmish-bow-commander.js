(() => {
  'use strict';

  const strideLength = 104;
  const tau = 2 * Math.PI;
  // Each cell contains the entire painted silhouette, including the bow. Pins are in source
  // pixels and register both soles to the ground or the rider's seat to the saddle.
  const sheets = {
    ground: { scale: .265, rows: [0, 445, 887], pins: [
      [229, 429], [673, 429], [1114, 427], [1561, 428],
      [219, 874], [672, 875], [1118, 875], [1559, 874],
    ] },
    quick: { scale: .264, rows: [0, 439, 887], pins: [
      [238, 436], [679, 435], [1124, 435], [1564, 435],
      [231, 879], [676, 879], [1120, 879], [1570, 879],
    ] },
    heavy: { scale: .329, rows: [0, 445, 887], pins: [
      [220, 388], [664, 388], [1107, 388], [1551, 388],
      [220, 834], [664, 834], [1107, 835], [1551, 835],
    ] },
    motion: { scale: .306, rows: [0, 325, 699, 1086], pins: [
      [181, 300], [547, 299], [909, 298], [1261, 300],
      [220, 685], [555, 685], [910, 675], [1280, 684],
      [196, 1021], [533, 1021], [889, 1021], [1260, 1063],
    ] },
    mounted: { scale: .265, rows: [0, 440, 887], pins: [
      [217, 275], [662, 275], [1105, 275], [1556, 276],
      [218, 720], [662, 720], [1107, 720], [1550, 720],
    ] },
    'mounted-rear': { scale: .21, columns: [0, 622, 1261], rows: [0, 624, 1247], pins: [
      [413, 408], [1026, 408], [416, 1035], [1026, 1035],
    ] },
  };
  const reins = [[276, 243], [722, 247], [1165, 247], [1607, 250]];
  const frames = {
    quick: [0, .16, .38, .69, 1, 1.16, 1.43, 1.77],
    heavy: [0, .20, .43, .73, 1, 1.25, 1.55, 1.80],
    air: [0, .49, 1, 1.60],
    mounted: [0, .51, 1, 1.48],
    roll: [0, .20, .44, .69],
    jump: [0, .12, .32, .77],
  };
  const images = {};
  const clamp = value => Math.max(0, Math.min(1, value));
  const fraction = (left, duration) => duration > 0 ? 1 - clamp(left / duration) : 1;
  const frameAt = (marks, progress) => marks.findLastIndex(mark => progress >= mark);
  const cycle = value => value - Math.floor(value);

  function load() {
    if (images.ground) return;
    for (const name of Object.keys(sheets)) {
      const image = new Image();
      images[name] = image;
      image.src = `./frontier-strategy/art/bow-commander-${name}.png`;
    }
  }

  function shotFrame(track, action, reducedMotion) {
    const marks = frames[track];
    const draw = fraction(action.left, action.windup);
    const repeatedRelease = action.round > 0 && draw < .28;
    if (reducedMotion) return action.hit || repeatedRelease ? marks.indexOf(1) : 0;
    const progress = action.hit ? 1 + fraction(action.left, action.recovery) : repeatedRelease ? 1 : draw;
    return frameAt(marks, progress);
  }

  function mountedCarry(unit, reducedMotion, gait) {
    if (reducedMotion) return 0;
    if (unit.jump?.mounted) return 3;
    if (gait < .16) return 0;
    return cycle(unit.horseCycle ?? 0) < .5 ? 1 : 2;
  }

  function selectFrame(unit, reducedMotion, mounted, horseGait, time) {
    const { action, jump } = unit;
    if (mounted) {
      if (!action?.mounted) return ['mounted', mountedCarry(unit, reducedMotion, horseGait)];
      const shot = shotFrame('mounted', action, reducedMotion);
      if (action.facing === -unit.facing && images['mounted-rear'].naturalWidth) return ['mounted-rear', shot];
      return ['mounted', 4 + shot];
    }
    if (unit.dash > 0) {
      const progress = fraction(unit.dash, unit.profile.roll.duration);
      return ['motion', reducedMotion ? 0 : frameAt(frames.roll, progress)];
    }
    if (action) {
      if (jump) return ['motion', 8 + shotFrame('air', action, reducedMotion)];
      const track = action.kind === 'skill' || action.attackStage === 4 ? 'heavy' : 'quick';
      return [track, shotFrame(track, action, reducedMotion)];
    }
    if (jump) {
      const progress = fraction(jump.left, jump.duration);
      return ['motion', 4 + (reducedMotion ? 0 : frameAt(frames.jump, progress))];
    }
    if (unit.stagger > .12) return ['motion', 7];
    if (!reducedMotion && unit.moving) return ['ground', 2 + Math.floor(cycle((unit.phase ?? 0) / tau) * 6)];
    return ['ground', reducedMotion ? 0 : Math.floor(time * 2.2) % 2];
  }

  function reinGrip(unit, reducedMotion, horseGait) {
    const index = mountedCarry(unit, reducedMotion, horseGait);
    const { pins, scale } = sheets.mounted;
    const [pinX, pinY] = pins[index];
    const [gripX, gripY] = reins[index];
    const { x, y } = globalThis.SkirmishHorse.saddle;
    return { x: x + (gripX - pinX) * scale, y: y + (gripY - pinY) * scale };
  }

  function draw(ctx, unit, reducedMotion, elevation, mounted, horseGait, time) {
    load();
    let [name, index] = selectFrame(unit, reducedMotion, mounted, horseGait, time);
    if (!images[name].naturalWidth && !mounted) {
      name = 'ground';
      index = 0;
    }
    const image = images[name];
    if (!image.naturalWidth) return elevation;
    const { columns, pins, rows, scale } = sheets[name];
    const [pinX, pinY] = pins[index];
    const columnCount = columns ? columns.length - 1 : 4;
    const column = index % columnCount;
    const row = Math.floor(index / columnCount);
    const left = columns?.[column] ?? Math.round(image.naturalWidth * column / columnCount);
    const right = columns?.[column + 1] ?? Math.round(image.naturalWidth * (column + 1) / columnCount);
    const top = rows[row];
    const width = right - left;
    const height = rows[row + 1] - top;
    const anchor = mounted ? globalThis.SkirmishHorse.saddle : { x: 0, y: -elevation };
    ctx.save();
    if (unit.flash > 0 && !reducedMotion) ctx.filter = 'brightness(1.35)';
    ctx.drawImage(image, left, top, width, height,
      anchor.x + (left - pinX) * scale, anchor.y + (top - pinY) * scale, width * scale, height * scale);
    ctx.restore();
    return elevation;
  }

  function arrowHeight(arrow) {
    if (arrow.mounted) return 126;
    if (arrow.elevation) return 66;
    return arrow.shape.heavy ? 79 : 86;
  }

  globalThis.SkirmishBowCommander = { draw, load, reinGrip, strideLength, arrowHeight };
})();
