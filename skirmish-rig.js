(() => {
  'use strict';

  const REAR_LEG_BRIGHTNESS = .73;

  function bakeBrightness(atlas, brightness, crop = [0, 0, atlas.naturalWidth, atlas.naturalHeight]) {
    const [x, y, width, height] = crop;
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const ctx = layer.getContext('2d');
    ctx.filter = `brightness(${brightness})`;
    ctx.drawImage(atlas, x, y, width, height, 0, 0, width, height);
    return layer;
  }

  function brightnessPaint(brightness) {
    const colors = new Map();
    return color => {
      if (colors.has(color)) return colors.get(color);
      const hex = [1, 3, 5].map(offset => {
        const channel = parseInt(color.slice(offset, offset + 2), 16);
        return Math.min(255, Math.round(channel * brightness)).toString(16).padStart(2, '0');
      });
      const tinted = `#${hex.join('')}`;
      colors.set(color, tinted);
      return tinted;
    };
  }

  function polygon(ctx, color, ...points) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    ctx.closePath();
    ctx.fill();
  }

  // Keep the wrist on the grip and the ankle on the footfall while the middle joint bends.
  function joint(from, to, upper, lower, bend) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.max(.01, Math.hypot(dx, dy));
    const reach = Math.min(length, upper + lower);
    const along = (reach ** 2 + upper ** 2 - lower ** 2) / (2 * reach);
    const offset = bend * Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
    return {
      x: from.x + dx * along / reach + dy * offset / length,
      y: from.y + dy * along / reach - dx * offset / length,
    };
  }

  function createRig(atlas, parts, { thighLength = 20, shinLength = 18, bootScale = .17 } = {}) {
    let rearAtlas;
    function bakeRearLeg() {
      rearAtlas = bakeBrightness(atlas, REAR_LEG_BRIGHTNESS);
    }

    function part(ctx, artwork, source = atlas) {
      const [x, y, width, height] = artwork.crop;
      ctx.drawImage(source, x, y, width, height, x - artwork.top[0], y - artwork.top[1], width, height);
    }

    function segment(ctx, artwork, from, to, source) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const sourceX = artwork.bottom[0] - artwork.top[0];
      const sourceY = artwork.bottom[1] - artwork.top[1];
      ctx.save();
      ctx.translate(from.x, from.y);
      ctx.rotate(Math.atan2(dy, dx) - Math.PI / 2);
      ctx.scale(artwork.width, Math.hypot(dx, dy) / Math.hypot(sourceX, sourceY));
      ctx.rotate(Math.PI / 2 - Math.atan2(sourceY, sourceX));
      part(ctx, artwork, source);
      ctx.restore();
    }

    function leg(ctx, hip, ankle, far, source) {
      const knee = joint(hip, ankle, thighLength, shinLength, 1);
      ctx.save();
      if (far) {
        if (rearAtlas) source = rearAtlas;
        else ctx.filter = `brightness(${REAR_LEG_BRIGHTNESS})`;
      }
      segment(ctx, parts.thigh, hip, knee, source);
      segment(ctx, parts.greave, knee, ankle, source);
      ctx.translate(ankle.x, ankle.y);
      ctx.rotate(ankle.angle ?? Math.max(-.15, Math.min(.15, (ankle.y + 8) * .025)));
      ctx.scale(bootScale, bootScale);
      part(ctx, parts.boot, source);
      ctx.restore();
    }
    return { part, segment, leg, bakeRearLeg };
  }

  globalThis.SkirmishRig = { polygon, joint, createRig, bakeBrightness, brightnessPaint };
})();
