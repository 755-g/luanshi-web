(() => {
  'use strict';

  const STRATEGIST_PROFILES = Object.create(null);
  const STANCES = Object.freeze({
    focus: { name: '聚锋阵', mark: '锋', color: '#ef7768', beats: 'skirmish' },
    wall: { name: '铁壁阵', mark: '盾', color: '#edbc62', beats: 'focus' },
    skirmish: { name: '散游阵', mark: '翼', color: '#9de0a7', beats: 'wall' },
  });
  const STANCE_COOLDOWN = 6;
  const ADVANCE_COOLDOWN = 15;
  const ADVANCE_DURATION = 5;
  const defaults = {
    artKey: 'strategist', hunters: 3, reserveRatio: .6, siegeAt: 115,
    stance: 'focus', relics: [],
    attack: 1, defense: 1, speed: 248, hp: 430, engines: ['ram', 'catapult'],
    weapons: { blade: 1, blood: 1, pierce: 1 },
    armor: { heavy: 1, light: 1, heart: 1 },
    meals: { roast: 1, broth: 1, revive: 1, tiger: 1 },
  };

  function registerStrategistProfile({ id, name, ...options }) {
    if (typeof id !== 'string' || !id || typeof name !== 'string' || !name || Object.hasOwn(STRATEGIST_PROFILES, id)) {
      throw new TypeError('Strategist profiles need a unique id and a name');
    }
    const profile = { ...defaults, ...options, id, name, role: 'strategist' };
    for (const key of ['weapons', 'armor', 'meals']) profile[key] = Object.freeze({ ...defaults[key], ...options[key] });
    profile.engines = Object.freeze([...profile.engines]);
    profile.relics = Object.freeze([...profile.relics]);
    STRATEGIST_PROFILES[id] = Object.freeze(profile);
    return STRATEGIST_PROFILES[id];
  }

  registerStrategistProfile({ id: 'granary', name: '司仓', reserveRatio: .45, defense: 1.28, attack: .87,
    stance: 'wall', relics: ['mirror', 'silk', 'string', 'boots'],
    weapons: { pierce: 1.35 }, armor: { heavy: 2.6, heart: 2 }, meals: { broth: 3.2, revive: 2.3 } });
  registerStrategistProfile({ id: 'mechanist', name: '巧匠', reserveRatio: 1, siegeAt: 68,
    stance: 'wall', relics: ['boots', 'shock'], engines: ['catapult', 'ram'], weapons: { pierce: 2 }, armor: { heavy: 1.35 },
    meals: { roast: 1.5 }, attack: 1.12 });
  registerStrategistProfile({ id: 'berserker', name: '厉锋', reserveRatio: .32, siegeAt: 125,
    stance: 'focus', relics: ['tide', 'returnSword', 'quiver', 'shock'],
    attack: 1.30, defense: .88, weapons: { blade: 2.8, blood: 2.25 }, armor: { heart: 1.55 },
    meals: { tiger: 3.1, roast: 1.6 } });
  registerStrategistProfile({ id: 'ranger', name: '逐鹿', hunters: 6, reserveRatio: .4, siegeAt: 113,
    stance: 'skirmish', relics: ['boots', 'dragon', 'blink', 'swift'],
    speed: 256, defense: 1.04, weapons: { blood: 2.35 }, armor: { light: 2.8 }, meals: { roast: 2.5 } });

  function chooseStance(profile, enemies, current) {
    let best;
    let high = -Infinity;
    for (const [key, stance] of Object.entries(STANCES)) {
      const counters = enemies[stance.beats] ?? 0;
      const exposed = Object.keys(STANCES).find(enemy => STANCES[enemy].beats === key);
      const score = counters - (enemies[exposed] ?? 0) * .65 + Number(profile.stance === key) * 2 + Number(current === key);
      if (score <= high) continue;
      best = key;
      high = score;
    }
    return best;
  }

  function assignProfile(seed, slot, forced) {
    if (Object.hasOwn(STRATEGIST_PROFILES, forced)) return STRATEGIST_PROFILES[forced];
    const hash = Math.imul((seed + Math.imul(slot + 1, 0x9e3779b9)) ^ (seed >>> 16), 0x85ebca6b);
    const pool = Object.values(STRATEGIST_PROFILES);
    return pool[((hash ^ (hash >>> 13)) >>> 0) % pool.length];
  }

  const pixelsPerUnit = 2.4;
  const gutter = 24;
  const clips = Object.freeze({
    idle: { start: 0, count: 8, rate: 8 },
    walk: { start: 8, count: 12, stride: 104 },
    command: { start: 20, count: 4, duration: .56 },
  });
  const frames = [
    // BEGIN STRATEGIST FRAMES
    {"rect": [24, 24, 240, 240], "origin": [120, 237], "crown": [120, 14]},
    {"rect": [312, 24, 240, 240], "origin": [120, 237], "crown": [120, 15]},
    {"rect": [600, 24, 240, 240], "origin": [120, 237], "crown": [120, 15]},
    {"rect": [888, 24, 240, 240], "origin": [120, 237], "crown": [120, 15]},
    {"rect": [1176, 24, 240, 240], "origin": [120, 237], "crown": [120, 15]},
    {"rect": [1464, 24, 240, 240], "origin": [120, 237], "crown": [120, 16]},
    {"rect": [24, 312, 240, 240], "origin": [120, 237], "crown": [120, 15]},
    {"rect": [312, 312, 240, 240], "origin": [120, 237], "crown": [120, 15]},
    {"rect": [600, 312, 240, 240], "origin": [120, 237], "crown": [120, 14], "support": "right"},
    {"rect": [888, 312, 240, 240], "origin": [120, 237], "crown": [120, 14], "support": "right"},
    {"rect": [1176, 312, 240, 240], "origin": [120, 237], "crown": [120, 13], "support": "right"},
    {"rect": [1464, 312, 240, 240], "origin": [120, 237], "crown": [120, 13], "support": "right"},
    {"rect": [24, 600, 240, 240], "origin": [120, 237], "crown": [120, 15], "support": "left"},
    {"rect": [312, 600, 240, 240], "origin": [120, 237], "crown": [120, 16], "support": "left"},
    {"rect": [600, 600, 240, 240], "origin": [120, 237], "crown": [120, 15], "support": "left"},
    {"rect": [888, 600, 240, 240], "origin": [120, 237], "crown": [120, 15], "support": "left"},
    {"rect": [1176, 600, 240, 240], "origin": [120, 237], "crown": [120, 15], "support": "left"},
    {"rect": [1464, 600, 240, 240], "origin": [120, 237], "crown": [120, 16], "support": "right"},
    {"rect": [24, 888, 240, 240], "origin": [120, 237], "crown": [120, 16], "support": "right"},
    {"rect": [312, 888, 240, 240], "origin": [120, 237], "crown": [120, 17], "support": "right"},
    {"rect": [600, 888, 240, 240], "origin": [120, 237], "crown": [120, 16]},
    {"rect": [888, 888, 240, 240], "origin": [120, 237], "crown": [120, 16]},
    {"rect": [1176, 888, 240, 240], "origin": [120, 237], "crown": [120, 16]},
    {"rect": [1464, 888, 240, 240], "origin": [120, 237], "crown": [120, 15]},
    // END STRATEGIST FRAMES
  ];

  function selectFrame(unit, time, reduced = false) {
    const age = time - (unit.commandAt ?? -Infinity);
    const issuing = age >= 0 && age < clips.command.duration;
    const name = issuing ? 'command' : unit.moving ? 'walk' : 'idle';
    const clip = clips[name];
    const progress = issuing ? age / clip.duration : unit.moving ? (unit.stride ?? 0) / clips.walk.stride : time * clip.rate / clip.count;
    const index = reduced ? (issuing ? 2 : 0) : Math.floor(progress * clip.count + 1e-8) % clip.count;
    return { name, index, frame: frames[clip.start + index] };
  }

  function create() {
    const sheets = new Map();
    const sheetFor = key => {
      if (!sheets.has(key)) {
        const sheet = new Image();
        sheet.src = `./frontier-strategy/art/frontier-${key}.webp`;
        sheets.set(key, sheet);
      }
      return sheets.get(key);
    };
    const defaultSheet = sheetFor(defaults.artKey);
    return {
      draw(ctx, unit, time, x, y, scale, reduced) {
        const { frame } = selectFrame(unit, time, reduced);
        const requested = sheetFor(unit.profile.artKey ?? defaults.artKey);
        const sheet = requested.naturalWidth ? requested : defaultSheet;
        if (!frame || !sheet.naturalWidth) return 0;
        const k = scale / pixelsPerUnit;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(unit.facing, 1);
        const { rect: [sx, sy, sw, sh], origin: [ox, oy], crown: [, cy] } = frame;
        ctx.drawImage(sheet, sx, sy, sw, sh, -ox * k, -oy * k, sw * k, sh * k);
        ctx.restore();
        return (oy - cy) / pixelsPerUnit + 15;
      },
    };
  }

  const api = { STRATEGIST_PROFILES, STANCES, STANCE_COOLDOWN, ADVANCE_COOLDOWN, ADVANCE_DURATION, chooseStance,
    registerStrategistProfile, assignProfile, frames, clips, pixelsPerUnit, gutter, selectFrame, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishFrontierStrategist = api;
})();
