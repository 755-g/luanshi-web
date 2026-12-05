(() => {
  'use strict';
  // Every index is a complete painted character, not an independently moved limb.
  // Four rows: locomotion / shoulder + cross / catch + lift + slam / armor + flinch.
  const SOURCE = './art/iron-general/atlas.png';
  const SIDE = 146; // ~112 world units of standing art, matching the sword commander's scale.

  function frame(unit, clock, reduced, ready) {
    const coat = unit.profile.ironCoat;
    const active = unit.ironUntil > clock + 1e-8;
    const age = active ? coat.duration - (unit.ironUntil - clock) : Infinity;
    const a = unit.action;
    if (!active && unit.reaction && !a) return 15;
    if (a?.kind === 'skill') {
      const age = a.windup - a.left;
      if (a.hit) return a.left > .07 ? 11 : 0;
      if (age < .11) return 8;
      if (age < unit.profile.skill.grabAt + .05) return 9;
      return a.contactId !== undefined ? 10 : 9;
    }
    if (a?.attackStage === 1) return a.hit || a.left < .04 ? 5 : 4;
    if (a?.attackStage === 2) return a.hit || a.left < .05 ? 7 : 6;
    if (age < .12) return 12;
    if (age < .28) return 13;
    if (unit.dash > 0) return 4;
    if (unit.moving) return reduced ? 2 : (Math.sin(unit.phase || 0) < 0 ? 3 : 2);
    if (active) return 14;
    return ready ? 1 : 0;
  }

  function create() {
    const atlas = new Image();
    atlas.src = SOURCE;
    const walk = new Image();
    walk.src = './art/iron-general/walk.png';
    function draw(ctx, unit, clock, reduced, ready) {
      if (!atlas.complete || !atlas.naturalWidth) return;
      const index = frame(unit, clock, reduced, ready);
      const stepping = (index === 2 || index === 3) && walk.complete && walk.naturalWidth > 0;
      const sheet = stepping ? walk : atlas;
      const column = stepping ? (reduced ? 0 : Math.floor((unit.phase || 0) * 2 / Math.PI) & 3) : index % 4;
      const w = sheet.naturalWidth / 4, h = stepping ? sheet.naturalHeight : sheet.naturalHeight / 4;
      const row = stepping ? 0 : Math.floor(index / 4);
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
      ctx.drawImage(sheet, column * w, row * h, w, h,
        -SIDE / 2, -SIDE * .90 - bob, SIDE, SIDE);
      ctx.restore();
    }
    return { draw };
  }
  const api = { frame, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishIron = api;
})();
