// node tools/check-frontier-additions.cjs [preview.png]
// Validate full-source animation plates after idle-based calibration.
// Render the packed art and faction masks through the shipped Canvas module.
'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { access, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const path = require('node:path');
const registration = require('./frontier-additions-frames.json');
const api = require('../skirmish-frontier-assets.js');

const root = path.resolve(__dirname, '..');
const output = path.resolve(process.argv[2] || path.join(tmpdir(), 'sanguo-frontier-additions-sequences.png'));
const factions = output.replace(/(?:\.png)?$/i, '-factions.png');

function checkRegistration() {
  const counts = {
    wolf_idle: 6, wolf_run: 8, wolf_attack: 7, bear_idle: 6, bear_walk: 8, bear_attack: 8,
    boar_idle: 6, boar_charge: 8, boar_attack: 6, tiger_idle: 6, tiger_run: 8, tiger_attack: 8,
    hunter_idle: 6, hunter_walk: 8, hunter_hunt: 8, chef_idle: 6, chef_walk: 8, chef_cook: 8,
    ram_move: 6, ram_attack: 8, catapult_move: 6, catapult_fire: 8,
  };
  assert.equal(api, globalThis.SkirmishFrontierAssets);
  const { atlases, cels, sources, sequences, statics, pixelsPerUnit, gutter } = api.manifest;
  assert.equal(pixelsPerUnit, 2.4);
  assert.equal(gutter, 24);
  assert.deepEqual(Object.keys(sequences).sort(), Object.keys(counts).sort());
  assert.equal(Object.keys(statics).length, 19);
  const uniqueSources = new Set();
  for (const [key, count] of Object.entries(counts)) {
    const spec = registration.sequences[key];
    const seq = sequences[key];
    const source = sources[seq.source];
    assert.equal(seq.source, spec.source, key + ' source registration');
    assert.match(source.sha256, /^[\da-f]{64}$/);
    assert(!uniqueSources.has(source.sha256), key + ' reuses a source drawing');
    uniqueSources.add(source.sha256);
    assert.deepEqual(source.grid, spec.grid);
    assert.equal(seq.count, count, key + ' count');
    assert.equal(cels[key].length, count, key + ' packed count');
    assert.equal(new Set(seq.sourceCells).size, count, key + ' duplicate source cell');
    assert(seq.sourceCells.every(index => Number.isInteger(index) && index >= 0 && index < source.grid[0] * source.grid[1]));
    assert.equal(api.frameAt(key, 0), 0, key + ' starts at frame 0');
    assert.equal(api.frameAt(key, (count + .5) / seq.fps), seq.loop ? 0 : count - 1, key + ' frame boundary');
  }
  for (const [sourceId, plate] of Object.entries(registration.plates)) {
    const source = sources[sourceId];
    assert.match(source.sha256, /^[\da-f]{64}$/);
    assert(!uniqueSources.has(source.sha256), 'Reused static plate ' + sourceId);
    uniqueSources.add(source.sha256);
    assert.deepEqual(source.grid, plate.grid);
    for (const [i, [key]] of plate.items.entries()) {
      assert.equal(statics[key].source, sourceId, key + ' source registration');
      assert.equal(statics[key].sourceCell, plate.order?.[i] ?? i, key + ' source cell');
      assert.equal(cels[key].length, 1, key + ' static count');
    }
  }
  const bySheet = atlases.map(() => []);
  for (const [key, frames] of Object.entries(cels)) {
    const spec = sequences[key] || statics[key];
    assert(spec, key + ' missing definition');
    for (const [i, cel] of frames.entries()) {
      const sheet = atlases[cel.atlas];
      const [x, y, w, h] = cel.crop;
      const [ox, oy] = cel.origin;
      assert(sheet && sheet.width <= 2048 && sheet.height <= 2048, key + ' atlas size');
      assert([x, y, w, h, ox, oy].every(Number.isInteger), key + ' pixel coordinates');
      assert(x >= 0 && y >= 0 && w > gutter * 2 && h > gutter * 2 &&
        x + w <= sheet.width && y + h <= sheet.height, key + ' invalid crop ' + i);
      assert(ox >= gutter && oy >= gutter && ox < w - gutter && oy < h - gutter, key + ' origin ' + i);
      assert.equal(Boolean(sheet.mask), registration.groups[spec.group].dye, key + ' mask contract');
      for (const [a, b, width, height] of bySheet[cel.atlas]) {
        assert(x + w <= a || a + width <= x || y + h <= b || b + height <= y, key + ' crop overlaps another cel');
      }
      bySheet[cel.atlas].push(cel.crop);
    }
  }
}

async function inspect() {
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const { manifest, palette, create } = SkirmishFrontierAssets;
  const { atlases, cels, sequences, statics, gutter, pixelsPerUnit } = manifest;
  const canvas = (w, h) => {
    const element = document.createElement('canvas');
    element.width = w;
    element.height = h;
    return element.getContext('2d', { willReadFrequently: true });
  };
  const decode = async file => {
    const image = new Image();
    image.src = '/art/' + file;
    await image.decode();
    const ctx = canvas(image.width, image.height);
    ctx.drawImage(image, 0, 0);
    return ctx;
  };
  const rig = create();
  await rig.load();
  const loaded = await Promise.all(atlases.map(async atlas => {
    const [art, mask] = await Promise.all([decode(atlas.file), atlas.mask && decode(atlas.mask)]);
    assert(art.canvas.width === atlas.width && art.canvas.height === atlas.height, atlas.file + ' dimensions');
    assert(!mask || mask.canvas.width === atlas.width && mask.canvas.height === atlas.height, atlas.file + ' mask dimensions');
    return { art, mask };
  }));
  const stats = {};
  const errors = [];
  const check = (condition, id) => { if (!condition) errors.push(id); };
  let samples = 0;
  let tinted = 0;
  const seen = new Set();
  for (const [key, frames] of Object.entries(cels)) {
    const spec = sequences[key] || statics[key];
    stats[key] = frames.map((cel, frame) => {
      const { art, mask } = loaded[cel.atlas];
      const [x, y, w, h] = cel.crop;
      const id = key + '.' + frame;
      const [ox, oy] = cel.origin;
      const rgba = art.getImageData(x, y, w, h).data;
      const dyed = mask?.getImageData(x, y, w, h).data;
      let top = h;
      let bottom = -1;
      let luma = 0;
      let area = 0;
      let dyedLuma = 0;
      let dyeMass = 0;
      let coverage = 0;
      let pale = 0;
      let clipped = 0;
      let spill = 0;
      let hash = 2166136261;
      const idleRows = key.endsWith('_idle') ? new Uint32Array(h) : null;
      let opaqueArea = 0;
      for (let i = 0, row = 0; row < h; row++) {
        for (let col = 0; col < w; col++, i += 4) {
          const a = rgba[i + 3];
          const m = dyed?.[i + 3] || 0;
          if (m > a) spill++;
          if (!a) continue;
          const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]];
          if (r >= 244 && g >= 244 && b >= 244 && a < 96) pale++;
          if (col < gutter || col >= w - gutter || row < gutter || row >= h - gutter) clipped++;
          area += a;
          luma += a * (.299 * r + .587 * g + .114 * b);
          dyedLuma += m * (dyed?.[i] || 0);
          dyeMass += m;
          if (m >= 90 && a >= 130) coverage++;
          hash = Math.imul(hash ^ i ^ a, 16777619);
          hash = Math.imul(hash ^ r ^ (g << 8) ^ (b << 16), 16777619);
          if (a >= 130) {
            top = Math.min(top, row);
            bottom = row;
            if (idleRows) {
              idleRows[row]++;
              opaqueArea++;
            }
          }
        }
      }
      assert(area > 120 * 255 && bottom > top, id + ' nonempty sprite');
      check(!pale, id + ' translucent white fringe (' + pale + ')');
      check(!clipped, id + ' transparent gutter (' + clipped + ')');
      check(!spill, id + ' mask outside the sprite (' + spill + ')');
      const signature = [w, h, hash].join('/');
      check(!seen.has(signature), id + ' duplicate frame pixels');
      seen.add(signature);
      let bodyX = 0;
      let bodyMass = 0;
      let contact = 0;
      const end = bottom - top + 1;
      for (let row = top; row <= bottom; row++) {
        for (let col = gutter; col < w - gutter; col++) {
          if (rgba[(row * w + col) * 4 + 3] < 130) continue;
          if (row >= top + Math.floor(end * .28) && row <= top + Math.floor(end * .62)) {
            bodyX += col - ox;
            bodyMass++;
          }
          if (row >= bottom - 3) contact++;
        }
      }
      check(bodyMass > 40, id + ' body sample');
      if (spec.contact !== 'centre') check(Math.abs(bottom - oy) <= 1.5 && contact >= 6, id + ' ground contact');
      if (mask) check(coverage >= 48, id + ' missing cloth coverage (' + coverage + ')');
      if (mask && coverage) {
        const swatches = [];
        const composite = canvas(w, h);
        for (const side of Object.keys(palette)) {
          composite.clearRect(0, 0, w, h);
          // One atlas pixel maps to one Canvas pixel when sampling the tint.
          assert(rig.drawFrame(composite, key, frame, ox, oy, { side, scale: pixelsPerUnit }), id + ' draw');
          const colored = composite.getImageData(0, 0, w, h).data;
          let sum = [0, 0, 0];
          let alphaError = 0;
          let unchangedPixels = 0;
          for (let i = 0; i < colored.length; i += 4) {
            if (Math.abs(colored[i + 3] - rgba[i + 3]) > 2) alphaError++;
            if (dyed[i + 3] >= 90 && rgba[i + 3] >= 130) {
              for (let channel = 0; channel < 3; channel++) sum[channel] += colored[i + channel];
            } else if (!dyed[i + 3] && rgba[i + 3] >= 230 &&
                Math.max(...[0, 1, 2].map(channel => Math.abs(colored[i + channel] - rgba[i + channel]))) > 3) {
              unchangedPixels++;
            }
          }
          swatches.push(sum.map(channel => channel / coverage));
          check(!alphaError && !unchangedPixels, id + ' ' + side + ' mask altered the base silhouette/material');
          tinted++;
        }
        for (let i = 0; i < swatches.length; i++) {
          for (let j = i + 1; j < swatches.length; j++) {
            const a = swatches[i];
            const b = swatches[j];
            check(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= 6, id + ' indistinguishable faction hues');
          }
        }
      }
      samples++;
      let coreHeight = null;
      if (idleRows) {
        // Measure body size independently from ear tips, tail and lifted props.
        let cumulative = 0;
        let upper = top;
        for (let row = top; row <= bottom; row++) {
          cumulative += idleRows[row];
          if (cumulative < opaqueArea * .10) upper = row + 1;
          if (cumulative >= opaqueArea * .90) {
            coreHeight = row - upper;
            break;
          }
        }
      }
      return {
        y: luma / area, mLuma: dyeMass ? dyedLuma / dyeMass : null, ground: bottom - oy,
        bodyX: bodyX / bodyMass, coreHeight,
      };
    });
  }

  const relative = (a, b) => Math.abs(a - b) / Math.min(a, b);
  const spread = values => Math.max(...values) - Math.min(...values);
  const centre = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const report = {};
  for (const [key, spec] of Object.entries(sequences)) {
    const list = stats[key];
    const positions = list.slice(1).map((_, i) => [i, i + 1]);
    if (spec.loop) positions.push([list.length - 1, 0]);
    const steady = key.endsWith('_idle');
    const floorSpread = spread(list.map(frame => frame.ground));
    const bodySpread = steady ? spread(list.map(frame => frame.bodyX)) : null;
    const yMax = Math.max(...positions.map(([a, b]) => relative(list[a].y, list[b].y)));
    const dyeMax = list[0].mLuma === null ? null : Math.max(...positions.map(([a, b]) => relative(list[a].mLuma, list[b].mLuma)));
    const base = stats[manifest.actors[spec.actor].base];
    const reference = centre(base.map(frame => frame.y));
    const cross = Math.max(...list.map(frame => Math.abs(frame.y - reference) / reference));
    check(yMax <= (spec.loop ? .045 : .08), key + ' adjacent Y ' + (yMax * 100).toFixed(2) + '%');
    if (dyeMax !== null) check(dyeMax <= (spec.loop ? .06 : .08), key + ' adjacent mask ' + (dyeMax * 100).toFixed(2) + '%');
    check(cross <= .10, key + ' exposure vs idle/drive reference ' + (cross * 100).toFixed(2) + '%');
    check(floorSpread <= 1.5, key + ' ground spread ' + floorSpread);
    if (steady) {
      check(bodySpread <= 1.5, key + ' idle body spread ' + bodySpread.toFixed(2) + ' px');
      check(spread(list.map(frame => frame.coreHeight)) <= 6, key + ' opaque body height varies');
    }
    report[key] = { yMax, dyeMax, cross, floorSpread, bodySpread };
  }

  if (errors.length) return { errors, report };
  const background = '#d8c9a7';
  const margin = 18;
  const cellWidth = 183;
  const rowHeight = 162;
  const keys = Object.keys(sequences);
  const staticKeys = Object.keys(statics);
  const grid = canvas(margin * 2 + cellWidth * 8, margin * 2 + rowHeight * (keys.length + Math.ceil(staticKeys.length / 8)));
  grid.fillStyle = '#292821';
  grid.fillRect(0, 0, grid.canvas.width, grid.canvas.height);

  function cell(ctx, key, index, x, y, width, height, side, label, scaleOverride) {
    const cel = cels[key][index];
    const [, , w, h] = cel.crop;
    const [ox, oy] = cel.origin;
    const centre = statics[key]?.contact === 'centre';
    const scale = scaleOverride ?? Math.min((width - 10) / (w - 2 * gutter), (height - 26) / (h - 2 * gutter)) * pixelsPerUnit;
    ctx.fillStyle = background;
    ctx.fillRect(x, y, width - 3, height - 3);
    const unit = scale / pixelsPerUnit;
    const bottom = y + height - 12 - (h - oy - gutter) * unit;
    if (!centre) {
      ctx.strokeStyle = '#b09b76';
      ctx.beginPath();
      ctx.moveTo(x + 6, bottom + .5);
      ctx.lineTo(x + width - 9, bottom + .5);
      ctx.stroke();
    }
    assert(rig.drawFrame(ctx, key, index, x + width / 2 + (ox - w / 2) * unit, centre ? y + height * .56 : bottom, { scale, side }), key + ' preview');
    ctx.fillStyle = '#51452e';
    ctx.font = '11px sans-serif';
    ctx.fillText(label, x + 5, y + 13);
  }

  for (const [row, key] of keys.entries()) {
    const sizes = cels[key].map(cel => cel.crop);
    const scale = Math.min((cellWidth - 10) / Math.max(...sizes.map(box => box[2] - 2 * gutter)),
      (rowHeight - 26) / Math.max(...sizes.map(box => box[3] - 2 * gutter))) * pixelsPerUnit;
    cels[key].forEach((_, i) => cell(grid, key, i, margin + i * cellWidth, margin + row * rowHeight,
      cellWidth, rowHeight, undefined, (i === 0 ? key + '  ' : '') + String(i + 1).padStart(2, '0'), scale));
  }
  staticKeys.forEach((key, i) => cell(grid, key, 0, margin + i % 8 * cellWidth,
    margin + (keys.length + Math.floor(i / 8)) * rowHeight, cellWidth, rowHeight, undefined, key));

  const dyedKeys = [...keys, ...staticKeys].filter(key => atlases[cels[key][0].atlas].mask);
  const sides = Object.keys(palette);
  const colors = canvas(cellWidth * sides.length + margin * 2, rowHeight * dyedKeys.length + 45);
  colors.fillStyle = '#292821';
  colors.fillRect(0, 0, colors.canvas.width, colors.canvas.height);
  colors.font = '15px sans-serif';
  ['青玉', '赤旗', '玄甲', '金戈'].forEach((name, i) => {
    colors.fillStyle = palette[sides[i]];
    colors.fillText(name, margin + i * cellWidth + 6, 24);
  });
  dyedKeys.forEach((key, row) => sides.forEach((side, col) => cell(colors, key, Math.floor(cels[key].length / 2),
    margin + col * cellWidth, 34 + row * rowHeight, cellWidth, rowHeight, side, key)));
  const png = ctx => ctx.canvas.toDataURL('image/png').split(',')[1];
  return { errors, report, samples, tinted, grid: png(grid), factions: png(colors) };
}

async function chromiumPath() {
  const choices = process.platform === 'win32' ? [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ] : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  if (process.env.FRONTIER_ASSETS_BROWSER) choices.unshift(process.env.FRONTIER_ASSETS_BROWSER);
  for (const choice of choices) {
    try {
      await access(choice);
      return choice;
    } catch {
      // Continue to the next supported Chromium install.
    }
  }
  throw new Error('Set FRONTIER_ASSETS_BROWSER to a Chromium executable.');
}

async function main() {
  checkRegistration();
  const browser = await chromiumPath();
  const temp = path.resolve(tmpdir());
  const profile = await mkdtemp(path.join(temp, 'sanguo-frontier-art-'));
  const jsFile = '/skirmish-frontier-assets.js';
  const page = '<!doctype html><meta charset="utf-8"><script src="' + jsFile + '"></script><script>(' +
    inspect.toString() + ')().then(report => fetch("/report", {method:"POST",body:JSON.stringify(report)}))' +
    '.catch(error => fetch("/report", {method:"POST",body:JSON.stringify({error:error.stack})}));</script>';
  const routes = new Map([[jsFile, 'text/javascript; charset=utf-8']]);
  for (const sheet of api.manifest.atlases) {
    routes.set('/art/' + sheet.file, sheet.file.endsWith('.webp') ? 'image/webp' : 'image/png');
    if (sheet.mask) routes.set('/art/' + sheet.mask, 'image/png');
  }
  let finish;
  let fail;
  const result = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
  const server = createServer(async (request, response) => {
    try {
      if (request.url === '/report' && request.method === 'POST') {
        const parts = [];
        for await (const chunk of request) parts.push(chunk);
        finish(JSON.parse(Buffer.concat(parts)));
        response.end();
      } else if (request.url === '/') {
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.end(page);
      } else if (routes.has(request.url)) {
        response.setHeader('Content-Type', routes.get(request.url));
        response.end(await readFile(path.join(root, request.url.slice(1))));
      } else {
        response.writeHead(request.url === '/favicon.ico' ? 204 : 404);
        response.end();
      }
    } catch (error) {
      fail(error);
      response.writeHead(500);
      response.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const chrome = spawn(browser, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--user-data-dir=' + profile,
    'http://127.0.0.1:' + server.address().port,
  ], { windowsHide: true, stdio: 'ignore' });
  const closed = new Promise(resolve => {
    chrome.on('error', error => { fail(error); resolve(); });
    chrome.on('close', code => { fail(new Error('Chromium exited with code ' + code)); resolve(); });
  });
  const timeout = setTimeout(() => fail(new Error('Chromium asset check exceeded 55 seconds')), 55000);
  try {
    const tested = await result;
    if (tested.error) throw new Error(tested.error);
    const pct = value => value === null ? '—' : (value * 100).toFixed(2) + '%';
    console.log('Sequence              Max adjacent Y   Mask Y   Vs baseline   Ground range px   Idle x range px');
    for (const [key, stats] of Object.entries(tested.report)) {
      console.log(key.padEnd(22) + [
        pct(stats.yMax), pct(stats.dyeMax), pct(stats.cross), stats.floorSpread.toFixed(2),
        stats.bodySpread === null ? '—' : stats.bodySpread.toFixed(2),
      ].map(value => value.padStart(13)).join(' '));
    }
    assert.deepEqual(tested.errors, []);
    await Promise.all([
      writeFile(output, Buffer.from(tested.grid, 'base64')),
      writeFile(factions, Buffer.from(tested.factions, 'base64')),
    ]);
    console.log('Verified ' + tested.samples + ' packed cels and ' + tested.tinted + ' faction-tinted draws.');
    console.log(output);
    console.log(factions);
  } finally {
    clearTimeout(timeout);
    server.closeAllConnections();
    server.close();
    chrome.kill();
    await closed;
    if (path.dirname(profile) === temp) await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
