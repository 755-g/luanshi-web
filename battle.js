(function (root) {
  'use strict';

  const WIDTH = 2300;
  const HEIGHT = 560;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

  function create(seed = 0x51a7) {
    let rng = seed >>> 0;
    const random = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return rng / 4294967296;
    };
    let nextId = 1;
    const units = [];
    const add = (team, kind, x, y, extra = {}) => {
      const hp = extra.hp || ({ hero: 230, cavalry: 210, shield: 118, infantry: 78, archer: 58 })[kind];
      const u = { id: nextId++, team, kind, x, y, vx: 0, vy: 0, facing: team === 'ally' ? 1 : -1,
        hp, maxHp: hp, dead: false, mode: 'idle', flash: 0, attackTime: 0, cooldown: random() * 0.45,
        blockCooldown: 0, chargeSpent: false, _birthX: x, _birthY: y,
        speed: kind === 'hero' ? 250 : kind === 'cavalry' ? 192 : kind === 'shield' ? 68 : kind === 'infantry' ? 82 : 54,
        ...extra };
      units.push(u);
      return u;
    };
    const hero = add('ally', 'hero', 570, 280);
    for (let i = 0; i < 58; i++) {
      const col = i % 12, row = Math.floor(i / 12);
      add('ally', 'cavalry', 160 + col * 37 + (row % 2) * 15, 122 + row * 47 + (col % 2) * 5);
    }
    const enemyKinds = ['shield', 'infantry', 'archer', 'shield', 'infantry'];
    for (let i = 0; i < 65; i++) {
      const col = i % 13, row = Math.floor(i / 13);
      add('enemy', enemyKinds[i % enemyKinds.length], 1320 + col * 19, 137 + row * 58 + (col % 2) * 7);
    }
    return { width: WIDTH, height: HEIGHT, hero, units, time: 0, phase: 'ready', order: 'hold',
      chargeCooldown: 0, attackCooldown: 0, dashCooldown: 0,
      stats: { impacts: 0, blocked: 0, enemyDown: 0, allyDown: 0, peakCharge: 0 },
      events: [], _rng: rng, _nextId: nextId, _pendingEvents: [], _seed: seed >>> 0 };
  }

  function emit(state, type, x, y, more = {}) {
    const event = { type, x, y, ...more };
    state.events.push(event);
    if (!state._stepping) state._pendingEvents.push(event);
  }

  function order(state, command) {
    if (state.phase === 'victory' || state.phase === 'defeat') return false;
    if (command === 'charge') {
      if (state.chargeCooldown > 0) return false;
      state.order = 'charge'; state.phase = 'fighting'; state.chargeCooldown = 5.2;
      for (const u of state.units) if (u.team === 'ally' && u.kind !== 'hero' && !u.dead) { u.mode = 'runup'; u.chargeSpent = false; u.chargeResolved = false; }
      emit(state, 'charge', state.hero.x, state.hero.y, { team: 'ally', dir: 1 });
      return true;
    }
    if (command === 'rally') {
      state.order = 'rally';
      for (const u of state.units) if (u.team === 'ally' && u.kind !== 'hero' && !u.dead) { u.mode = 'rally'; u.chargeSpent = false; }
      emit(state, 'rally', state.hero.x, state.hero.y, { team: 'ally', dir: -1 });
      return true;
    }
    return false;
  }

  function attack(state) {
    if (state.phase === 'victory' || state.phase === 'defeat' || state.attackCooldown > 0 || state.hero.dead) return false;
    state.attackCooldown = 0.62; state.hero.attackTime = 0.24;
    emit(state, 'swing', state.hero.x, state.hero.y, { team: 'ally', dir: state.hero.facing });
    let target = null, best = 94 * 94;
    for (const u of state.units) if (!u.dead && u.team === 'enemy') {
      const d = dist2(state.hero, u);
      if (d < best && (u.x - state.hero.x) * state.hero.facing >= -12) { best = d; target = u; }
    }
    if (target) damage(state, target, 46, state.hero.facing, false);
    return true;
  }

  function dash(state) {
    if (state.phase === 'victory' || state.phase === 'defeat' || state.dashCooldown > 0 || state.hero.dead) return false;
    state.dashCooldown = 2.15;
    state.hero.dashTime = 0.2; state.hero.dashVx = state.hero.facing * 620; state.hero.dashVy = 0;
    state.hero.vx = state.hero.dashVx; state.hero.vy = 0; state.hero.mode = 'runup';
    return true;
  }

  function damage(state, target, amount, dir, knock) {
    target.hp -= amount; target.flash = 0.15;
    if (knock) { target.vx += dir * knock; target.mode = 'recover'; }
    if (target.hp <= 0 && !target.dead) {
      target.dead = true; target.mode = 'fall'; target.vx += dir * 42;
      if (target.team === 'enemy') state.stats.enemyDown++;
      else state.stats.allyDown++;
      emit(state, 'fall', target.x, target.y, { team: target.team });
    }
  }

  function nearest(state, unit, opposing, radius, laneY = null) {
    let found = null, best = radius * radius;
    for (const other of state.units) if (!other.dead && other.team === opposing) {
      const d = dist2(unit, other) + (laneY === null ? 0 : (other.y - laneY) ** 2 * 2.4);
      if (d < best) { best = d; found = other; }
    }
    return found;
  }

  function step(state, dt, input = {}) {
    dt = clamp(Number(dt) || 0, 0, 0.05);
    state.events = state._pendingEvents.splice(0);
    state._stepping = true;
    state.time += dt;
    state.chargeCooldown = Math.max(0, state.chargeCooldown - dt);
    state.attackCooldown = Math.max(0, state.attackCooldown - dt);
    state.dashCooldown = Math.max(0, state.dashCooldown - dt);
    if (state.phase === 'victory' || state.phase === 'defeat') { state._stepping = false; return state; }
    if (state.order === 'hold' && state.phase !== 'fighting') state.phase = 'ready';
    const hero = state.hero;
    const ix = clamp(Number(input.x) || 0, -1, 1), iy = clamp(Number(input.y) || 0, -1, 1);
    hero.dashTime = Math.max(0, (hero.dashTime || 0) - dt);
    if (hero.dashTime > 0) {
      if (ix || iy) {
        const length = Math.hypot(ix, iy);
        hero.dashVx = ix / length * 620; hero.dashVy = iy / length * 620;
        if (ix) hero.facing = Math.sign(ix);
      }
      hero.vx = hero.dashVx; hero.vy = hero.dashVy;
    }
    else if (ix || iy) { hero.vx = ix * 226; hero.vy = iy * 226; if (ix) hero.facing = Math.sign(ix); }
    else { hero.vx *= Math.pow(0.002, dt); hero.vy *= Math.pow(0.002, dt); }
    for (const u of state.units) {
      if (u.dead) { u.x += u.vx * dt; u.vx *= Math.pow(0.08, dt); continue; }
      u.flash = Math.max(0, u.flash - dt); u.attackTime = Math.max(0, u.attackTime - dt);
      u.cooldown = Math.max(0, u.cooldown - dt);
      u.blockCooldown = Math.max(0, u.blockCooldown - dt);
      if (u.kind === 'hero') continue;
      const enemyTeam = u.team === 'ally' ? 'enemy' : 'ally';
      if (u.team === 'ally' && state.order === 'hold') { u.vx = 0; u.vy = 0; u.mode = 'idle'; continue; }
      if (u.team === 'enemy' && state.phase === 'ready') { u.vx = 0; u.vy = 0; u.mode = 'idle'; continue; }
      const target = nearest(state, u, enemyTeam, u.team === 'ally' ? state.order === 'charge' || state.order === 'rally' ? 1500 : 320 : 1500,
        u.team === 'ally' && u.kind === 'cavalry' ? u._birthY : null);
      if (!target) continue;
      const dx = target.x - u.x, dy = target.y - u.y, dir = Math.sign(dx) || u.facing;
      u.facing = dir;
      if (u.team === 'ally' && state.order === 'rally') {
        u.mode = 'rally';
        const homeX = u._birthX, homeY = u._birthY;
        const hx = homeX - u.x, hy = homeY - u.y;
        if (Math.hypot(hx, hy) > 20) { u.vx = Math.sign(hx) * u.speed * 0.78; u.vy = Math.sign(hy) * u.speed * 0.55; }
        else { u.vx *= 0.65; u.vy *= 0.65; }
        continue;
      }
      const gap = Math.hypot(dx, dy);
      if (u.kind === 'archer' && u.team === 'enemy') {
        if (gap > 205) { u.vx = dir * u.speed * 0.45; u.vy = Math.sign(dy) * u.speed * 0.2; }
        else { u.vx *= 0.7; u.vy *= 0.7; if (u.cooldown <= 0) { u.cooldown = 1.3; damage(state, target, 7, dir, 0); emit(state, 'arrow', u.x, u.y, { team: 'enemy', tx: target.x, ty: target.y }); } }
        continue;
      }
      if (u.team === 'ally' && state.order === 'charge' && u.chargeSpent) {
        u.vx = clamp((u._birthX - u.x) * 1.2, -u.speed * 0.65, u.speed * 0.65);
        u.vy = clamp((u._birthY - u.y) * 1.6, -u.speed * 0.6, u.speed * 0.6);
        continue;
      }
      const isCharge = u.team === 'ally' && state.order === 'charge' && (u.mode === 'runup' || u.mode === 'charge');
      if (u.team === 'ally' && state.order === 'hold' && state.time >= 1.2) {
        if (gap > 38) { u.vx = dir * u.speed * 0.72; u.vy = clamp(dy * 0.55, -u.speed * 0.3, u.speed * 0.3); u.mode = 'runup'; }
        else { u.vx *= 0.45; u.vy *= 0.45; u.mode = 'melee'; if (u.cooldown <= 0) { u.cooldown = 0.9; damage(state, target, 25, dir, 0); } }
        continue;
      }
      const reach = u.kind === 'hero' ? 60 : u.kind === 'cavalry' ? 45 : 32;
      if (isCharge && gap < 112) {
        u.vx = dir * u.speed * 1.42; u.vy = clamp(dy * 1.5, -u.speed * 0.48, u.speed * 0.48); u.mode = 'charge';
      } else if (gap > reach) {
        const speed = u.speed * (isCharge ? gap > 380 ? 0.4 : gap > 190 ? 1.4 : 1.9 : u.mode === 'runup' ? 1.13 : 0.9);
        u.vx = dir * speed; u.vy = clamp(dy * 1.7, -speed * 0.65, speed * 0.65);
        u.mode = isCharge ? (gap > 190 ? 'runup' : 'charge') : 'runup';
        if (isCharge && gap < 330) state.stats.peakCharge = Math.max(state.stats.peakCharge, Math.abs(u.vx));
      } else {
        u.vx *= 0.48; u.vy *= 0.48; u.mode = 'melee';
        if (u.cooldown <= 0) {
          u.cooldown = u.team === 'ally' ? 0.9 : u.kind === 'shield' ? 1.15 : 1.02;
          const amount = u.kind === 'hero' ? 23 : u.kind === 'cavalry' ? 56 : u.kind === 'shield' ? 8 : u.kind === 'archer' ? 6 : 9;
          damage(state, target, amount, dir, 0);
        }
      }
    }
    hero.x += hero.vx * dt; hero.y += hero.vy * dt;
    for (const u of state.units) if (u !== hero) {
      u.x += u.vx * dt; u.y += u.vy * dt;
      u.x = clamp(u.x, 20, WIDTH - 20); u.y = clamp(u.y, 60, HEIGHT - 50);
    }
    hero.x = clamp(hero.x, 20, WIDTH - 20); hero.y = clamp(hero.y, 60, HEIGHT - 50);
    resolveImpacts(state);
    const liveAlly = state.units.some(u => u.team === 'ally' && !u.dead);
    const liveEnemy = state.units.some(u => u.team === 'enemy' && !u.dead);
    if (!liveEnemy) state.phase = 'victory'; else if (!liveAlly) state.phase = 'defeat';
    state._stepping = false;
    return state;
  }

  function resolveImpacts(state) {
    const cell = 58, buckets = new Map();
    for (const u of state.units) if (!u.dead) {
      const key = `${Math.floor(u.x / cell)},${Math.floor(u.y / cell)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(u);
    }
    const seen = new Set();
    for (const u of state.units) if (!u.dead && u.mode === 'charge') {
      if (u.chargeResolved) continue;
      const cx = Math.floor(u.x / cell), cy = Math.floor(u.y / cell);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const list = buckets.get(`${cx + ox},${cy + oy}`) || [];
        for (const t of list) {
          if (t.team === u.team || t.dead || Math.abs(t.x - u.x) > 31 || Math.abs(t.y - u.y) > 28) continue;
          const key = u.id < t.id ? `${u.id}:${t.id}` : `${t.id}:${u.id}`;
          if (seen.has(key)) continue; seen.add(key);
          const frontal = (t.x - u.x) * u.facing > 0 && t.kind === 'shield' && t.facing === -u.facing;
          if (frontal) {
            if (u.blockCooldown > 0) continue;
            state.stats.blocked++; u.chargeResolved = true; u.blockCooldown = 1.1; u.chargeSpent = true; u.vx *= 0.2; u.mode = 'recover'; u.cooldown = 0.45;
            damage(state, t, 54, u.facing, 0);
            emit(state, 'block', (u.x + t.x) / 2, (u.y + t.y) / 2, { team: t.team, dir: u.facing, targetId: t.id });
          } else {
            state.stats.impacts++; u.chargeResolved = true; u.chargeSpent = true;
            const speed = Math.abs(u.vx);
            damage(state, t, clamp(32 + speed * 0.16, 45, 78), u.facing, clamp(speed * 0.65, 85, 165));
            u.vx *= 0.72; u.mode = 'recover';
            emit(state, 'impact', (u.x + t.x) / 2, (u.y + t.y) / 2, { team: u.team, dir: u.facing });
          }
          if (u.chargeResolved) break;
        }
      }
    }
  }

  const api = { create, step, order, attack, dash };
  root.CavalryBattle = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
