(() => {
  'use strict';

  const dens = { wolf: 'wolf_den', bear: 'bear_den', boar: 'boar_wallow', tiger: 'tiger_perch' };
  const facilities = { smith: 'smithy', kitchen: 'larder', workshop: 'workshop' };
  const walk = { wolf: 'run', bear: 'walk', boar: 'charge', tiger: 'run' };
  const height = { wolf: 69, bear: 102, boar: 74, tiger: 87, hunter: 112, cook: 106, smith: 106, ram: 132, catapult: 155 };
  const coat = { wolf: '#677c72', bear: '#514552', boar: '#805c50', tiger: '#b97845' };

  function oval(ctx, x, y, width, depth, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, width, depth, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function polygon(ctx, color, points, outline = '#281e19') {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  function line(ctx, color, width, points) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.stroke();
  }

  function selectPose(unit, time) {
    if (unit.neutral) {
      const key = unit.beastKey;
      return unit.action ? [`${key}_attack`, actionTime(unit.action)]
        : unit.moving ? [`${key}_${walk[key]}`, time] : [`${key}_idle`, time];
    }
    if (unit.special === 'hunter') return unit.action ? ['hunter_hunt', actionTime(unit.action)] :
      [unit.moving ? 'hunter_walk' : 'hunter_idle', time];
    if (unit.resident) {
      return unit.special === 'cook' && unit.workLeft > 0 ? ['chef_cook', time % .53] :
        [unit.moving ? 'chef_walk' : 'chef_idle', time];
    }
    const fired = time - (unit.engineFiredAt ?? -10);
    const attack = unit.special === 'ram' ? 'ram_attack' : 'catapult_fire';
    if (fired < .34) return [attack, .22 + fired];
    if (unit.engineWindup) return [attack, Math.max(0, .24 - (unit.engineWindup.at - time) * .42)];
    return [`${unit.special}_move`, unit.moving ? time : 0];
  }

  const actionTime = action => Math.max(0, action.windup + (action.hit ? action.recovery : 0) - action.left);

  function beast(ctx, key, stride) {
    const tall = key === 'bear';
    const back = tall ? -59 : -47;
    const head = tall ? -56 : -50;
    for (const x of [-24, 22]) {
      line(ctx, '#302625', tall ? 11 : 7, [[x, -29], [x + stride, -5], [x + stride + 8, -3]]);
      line(ctx, coat[key], tall ? 9 : 5, [[x + 5, -27], [x + 5 - stride, -5], [x + 13 - stride, -3]]);
    }
    line(ctx, coat[key], key === 'tiger' ? 7 : 9, [[-31, -38], [-54, key === 'boar' ? -37 : -53],
      [-65, key === 'tiger' ? -37 : -62]]);
    polygon(ctx, coat[key], [[-35,-28],[-43,-42],[-30,back],[-8,back-4],[23,back+1],[34,-46],
      [37,-27],[21,-18],[-14,-20]]);
    const ear = key === 'wolf' ? -19 : -10;
    polygon(ctx, coat[key], [[23,head],[28,head+ear],[35,head-5],[45,head+ear+2],[49,head],
      [63,head+10],[56,head+22],[41,head+24],[23,head+16]]);
    if (key === 'tiger') for (const x of [-24,-4,16]) line(ctx, '#38271f', 4, [[x,back+2],[x+8,back+16],[x+2,back+22]]);
    if (key === 'boar') line(ctx, '#e7cc9d', 4, [[51,head+23],[61,head+16],[65,head+8]]);
    oval(ctx, 47, head + 8, 2.5, 2, '#f2d593');
  }

  function human(ctx, role, color, stride) {
    for (const x of [-10, 8]) line(ctx, '#2b201c', 8, [[x,-37],[x + stride * Math.sign(x),-4],[x+8+stride*Math.sign(x),-3]]);
    polygon(ctx, color, [[-17,-78],[12,-76],[21,-35],[10,-21],[-20,-30],[-25,-44]]);
    if (role === 'cook') polygon(ctx, '#c6b29b', [[-8,-61],[15,-62],[19,-32],[-5,-30]], '#5e4a3a');
    oval(ctx, 1, -87, 13, 16, '#ba8b62');
    polygon(ctx, role === 'cook' ? '#d4c4a1' : '#625442', [[-16,-90],[-9,-105],[10,-104],[17,-91],[10,-86],[-14,-86]]);
    line(ctx, '#594333', 8, [[8,-72],[26,-58],[37,-61]]);
    if (role === 'hunter') {
      ctx.beginPath();
      ctx.ellipse(33, -61, 17, 28, -.16, -1.47, 1.47);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#b49a66';
      ctx.stroke();
      line(ctx, '#d7c596', 1.5, [[34,-89],[39,-34]]);
    } else line(ctx, '#9d754f', 5, [[29,-64],[48,-86]]);
  }

  function machine(ctx, role, color, phase) {
    for (const x of [-39, 36]) {
      oval(ctx, x, -21, 20, 21, '#2b211a');
      oval(ctx, x, -21, 15, 16, '#785537');
      for (let i = 0; i < 4; i++) {
        const a = phase + i * Math.PI / 4;
        line(ctx, '#34251c', 3, [[x-14*Math.cos(a),-21-14*Math.sin(a)],[x+14*Math.cos(a),-21+14*Math.sin(a)]]);
      }
    }
    polygon(ctx, '#65452c', [[-65,-31],[-69,-49],[58,-55],[70,-39],[57,-23],[-54,-23]]);
    if (role === 'ram') {
      line(ctx, '#47372a', 9, [[-48,-38],[-33,-101],[38,-100],[50,-40]]);
      polygon(ctx, color, [[-61,-85],[-37,-116],[30,-121],[58,-91],[42,-78],[-51,-74]]);
      line(ctx, '#402d22', 13, [[-31,-56],[72,-62]]);
      line(ctx, '#b3a795', 11, [[65,-62],[82,-63]]);
    } else {
      line(ctx, '#775137', 9, [[-42,-43],[-15,-99],[27,-46],[49,-46]]);
      line(ctx, '#3c291d', 9, [[-52,-57],[40,-116],[58,-130]]);
      oval(ctx, 56, -132, 12, 8, '#6d6258');
      polygon(ctx, color, [[-48,-71],[-36,-73],[-36,-48],[-48,-47]]);
    }
  }

  function create(assets, beasts) {
    const draw = (ctx, key, time, x, y, style) => assets?.draw(ctx, key, time, x, y, style);
    const strategist = assets && globalThis.SkirmishFrontierStrategist.create();

    function icon(ctx, key, x, y, size) {
      return draw(ctx, key, 0, x, y, { scale: size / 34 });
    }

    function drawUnit(ctx, unit, time, x, y, scale, color, reduced) {
      const role = unit.beastKey ?? unit.special;
      oval(ctx, x, y + 2 * scale, (unit.neutral ? 40 : role === 'ram' || role === 'catapult' ? 62 : 25) * scale,
        8 * scale, '#1b151085');
      if (role === 'strategist') {
        oval(ctx, x, y + 4 * scale, 25 * scale, 8 * scale, color);
        const height = strategist?.draw(ctx, unit, time, x, y, scale, reduced);
        if (height) return height;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(unit.facing * scale, scale);
        human(ctx, 'cook', '#9caaa0', 0);
        ctx.restore();
        return 106;
      }
      const [key, elapsed] = selectPose(unit, time);
      if (!draw(ctx, key, reduced ? 0 : elapsed, x, y, { scale, side: unit.side, facing: unit.facing })) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale * unit.facing, scale);
        const phase = !reduced && unit.moving ? time * 14 : 0;
        if (unit.neutral) beast(ctx, role, Math.sin(phase) * 7);
        else if (role === 'ram' || role === 'catapult') machine(ctx, role, color, phase * .5);
        else human(ctx, role, color, Math.sin(phase) * 7);
        ctx.restore();
      }
      if (unit.resident) {
        const jobColor = unit.workOrder?.color ?? '#d6bb89';
        const beadX = x + unit.facing * 10 * scale;
        if (unit.workOrder) oval(ctx, beadX, y - 97 * scale, 4 * scale, 3 * scale, jobColor);
        if (unit.special === 'smith') {
          const gripX = x + unit.facing * 24 * scale;
          const lifted = unit.workLeft > 0 && !reduced ? Math.sin(time * 16) * 8 : 0;
          const headY = y - (60 + lifted) * scale;
          const headX = gripX + unit.facing * 19 * scale;
          line(ctx, '#8e6947', 3 * scale, [[gripX, y - 47 * scale], [headX, headY]]);
          line(ctx, '#c1bcb0', 5 * scale, [[headX, headY - 4 * scale], [headX, headY + 4 * scale]]);
          if (unit.workLeft > 0 && lifted < -4) oval(ctx, headX + unit.facing * 6 * scale, headY, 3 * scale, 2 * scale, '#f2b860');
        } else if (unit.workLeft > 0) {
          const phase = reduced ? .45 : time % 1;
          ctx.save();
          ctx.globalAlpha *= .34 * (1 - phase);
          oval(ctx, x + unit.facing * (32 + 7 * phase) * scale, y - (58 + phase * 26) * scale,
            (8 + phase * 8) * scale, (4 + phase * 4) * scale, jobColor);
          ctx.restore();
        }
      }
      return height[role];
    }

    function building(ctx, item, x, y, scale, color) {
      if (draw(ctx, facilities[item.ecologyKey], 0, x, y, { scale: .88 * scale, side: item.side })) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      oval(ctx, 0, 4, 59, 14, '#1b140fa0');
      polygon(ctx, '#8e6c4d', [[-49,-5],[-49,-68],[41,-69],[48,-5],[20,5]]);
      polygon(ctx, '#71503b', [[32,-4],[32,-64],[54,-61],[53,-12]]);
      polygon(ctx, color, [[-59,-62],[-37,-99],[-10,-108],[27,-91],[58,-61],[11,-54]]);
      polygon(ctx, '#32251d', [[-26,-4],[-25,-41],[7,-39],[8,-3]]);
      polygon(ctx, '#ac8254', [[16,-18],[16,-42],[43,-44],[41,-17]]);
      if (item.ecologyKey !== 'workshop') {
        polygon(ctx, '#52423a', [[23,-69],[21,-106],[38,-104],[41,-65]]);
        oval(ctx, 28, -112, 13, 7, '#d0ba9e60');
      }
      ctx.restore();
    }

    function den(ctx, site, time, x, y, sx, sy, sleeping) {
      const { color } = beasts[site.key];
      const { zoneRadius } = site;
      ctx.save();
      ctx.globalAlpha = sleeping ? .48 : .78;
      oval(ctx, x, y, zoneRadius * sx, zoneRadius * sy, '#49352142');
      ctx.beginPath();
      ctx.ellipse(x, y, zoneRadius * sx, zoneRadius * sy, 0, 0, Math.PI * 2);
      ctx.setLineDash([6, 7]);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (!draw(ctx, dens[site.key], time, x, y - 16 * sy, { scale: Math.min(sx, sy) * .68 })) {
        for (let i = 0; i < 6; i++) {
          const a = i * 1.75;
          const px = x + Math.cos(a) * zoneRadius * sx * .75;
          const py = y + Math.sin(a) * zoneRadius * sy * .62;
          oval(ctx, px, py, 21 * sx, 8 * sy, i % 2 ? '#817456' : '#655b46');
        }
      }
      ctx.restore();
    }

    function shot(ctx, stone, time, sx, sy, warning, reduced) {
      const t = Math.max(0, Math.min(1, (time - stone.started) / (stone.lands - stone.started)));
      ctx.save();
      if (warning) {
        const r = stone.radius;
        oval(ctx, stone.x * sx, stone.y * sy, r * sx, r * sy, '#cf593f31');
        ctx.beginPath();
        ctx.ellipse(stone.x * sx, stone.y * sy, r * sx, r * sy, 0, 0, Math.PI * 2);
        ctx.strokeStyle = t > .73 ? '#ffc5a1' : '#f07d62';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        const x = (stone.fromX + (stone.x - stone.fromX) * t) * sx;
        const groundY = (stone.fromY + (stone.y - stone.fromY) * t) * sy;
        const y = groundY - 4 * 198 * t * (1 - t) * sy;
        oval(ctx, x, groundY, 16 * sx, 6 * sy, '#21161272');
        if (!draw(ctx, 'siege_stone', t, x, y, { scale: Math.min(sx, sy), angle: reduced ? 0 : t * Math.PI * 2 })) {
          oval(ctx, x, y, 18 * sx, 14 * sy, '#4c4037');
          oval(ctx, x - 4 * sx, y - 5 * sy, 10 * sx, 5 * sy, '#a1907b');
        }
      }
      ctx.restore();
    }

    function blast(ctx, effect, progress, sx, sy) {
      const x = effect.x * sx;
      const y = effect.y * sy;
      const elapsed = 1 - progress;
      const radius = effect.shape.radius * (.48 + elapsed * .66);
      ctx.save();
      ctx.globalAlpha = progress;
      ctx.beginPath();
      ctx.ellipse(x, y, radius * sx, radius * sy, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#f6ba8d';
      ctx.lineWidth = 2 + progress * 2;
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + .4;
        const px = x + Math.cos(a) * radius * sx * .75;
        const py = y + Math.sin(a) * radius * sy * .75 - elapsed * 20 * sy;
        const dust = ['siege_dust_near', 'siege_dust_mid', 'siege_dust_far'][Math.min(2, Math.floor(elapsed * 3))];
        if (!draw(ctx, dust, elapsed, px, py, { scale: Math.min(sx, sy) * .8, angle: a / 2 })) {
          oval(ctx, px, py, (11 + elapsed * 15) * sx, (7 + elapsed * 9) * sy, '#c48f6d');
        }
      }
      ctx.restore();
    }

    return { icon, drawUnit, building, den, shot, blast };
  }
  globalThis.SkirmishFrontierEcologyView = { create };
})();
