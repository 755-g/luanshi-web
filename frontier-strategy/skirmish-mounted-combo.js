(() => {
  'use strict';

  const NAME = '马上三连劈';
  const DURATION = 1.48;
  const attacks = [
    { start: 0, contact: .247, end: .339, trailStart: .133, trailEnd: .308,
      shape: { name: '外侧斜劈', type: 'cleave', range: 173, width: 77, angle: 1.22,
        damage: 66, knock: 105, stagger: .25, color: '#b7eaf3' } },
    { start: .339, contact: .479, end: .601, trailStart: .357, trailEnd: .566,
      shape: { name: '回身横劈', type: 'cleave', range: 161, width: 104, angle: 2.30, flank: true,
        damage: 74, knock: 138, stagger: .27, color: '#b7eaf3' } },
    { start: .601, contact: .842, end: 1, trailStart: .725, trailEnd: .895,
      shape: { name: '举枪重劈', type: 'cleave', range: 198, width: 96, angle: 1.28,
        damage: 134, knock: 330, stagger: .50, heavy: true, finisher: true, lift: 25, flight: .42, color: '#ffe0a1' } },
  ].map(attack => Object.freeze({
    ...attack, shape: Object.freeze(attack.shape),
    windup: (attack.contact - attack.start) * DURATION,
    recovery: (attack.end - attack.contact) * DURATION,
  }));

  const neutral = {
    yaw: 2.58, pitch: .48, grip: .34, rightX: -12, rightY: -22,
    torso: .16, shift: -14, drop: -33, turn: -.06, cloak: .45, handSpacing: 30,
  };
  // Every cut starts from the end of the previous cut.
  const frames = [
    [0, neutral],
    [.127, { yaw: 2.96, pitch: .61, grip: .29, rightX: -22, rightY: -26,
      torso: -.37, shift: -19, turn: -.83, cloak: -.29 }],
    [.177, { yaw: 1.38, pitch: 1.19, grip: .28, rightX: -10, rightY: -45,
      torso: -.04, shift: -16, turn: -.54, cloak: .12 }],
    [.232, { yaw: .09, pitch: -.13, grip: .24, rightX: 13, rightY: -17,
      torso: .45, shift: -10, drop: -31, turn: -.10, cloak: .77 }],
    [.308, { yaw: -.76, pitch: -.52, grip: .26, rightX: 9, rightY: -9,
      torso: .46, shift: -10, drop: -28, turn: -.31, cloak: .70 }],
    [.389, { yaw: -.37, pitch: -.35, grip: .25, rightX: 13, rightY: -10,
      torso: .48, shift: -9, drop: -29, turn: -.22, cloak: .61 }],
    [.458, { yaw: -1.57, pitch: -.21, grip: .27, rightX: 1, rightY: -17,
      torso: .13, shift: -14, drop: -31, turn: -.77, cloak: .33 }],
    [.555, { yaw: -2.98, pitch: .04, grip: .31, rightX: -21, rightY: -19,
      torso: -.36, shift: -18, turn: -1.05, cloak: -.30 }],
    [.680, { yaw: 2.66, pitch: 1.30, grip: .30, rightX: -15, rightY: -45,
      torso: -.39, shift: -17, drop: -39, turn: -.47, cloak: -.17 }],
    [.729, { yaw: .76, pitch: 1.43, grip: .27, rightX: -4, rightY: -49,
      torso: -.15, shift: -15, drop: -38, turn: -.43, cloak: .27 }],
    [.782, { yaw: .14, pitch: .43, grip: .22, rightX: 12, rightY: -27,
      torso: .25, shift: -12, drop: -34, turn: -.15, cloak: .72 }],
    [.844, { yaw: -.08, pitch: -.59, grip: .20, rightX: 14, rightY: -10,
      torso: .57, shift: -9, drop: -28, turn: -.14, cloak: .86 }],
    [.90, { yaw: -.39, pitch: -.66, grip: .23, rightX: 10, rightY: -11,
      torso: .47, shift: -10, drop: -29, turn: -.21, cloak: .82 }],
    [.961, { yaw: -2.59, pitch: -.19, grip: .31, rightX: -10, rightY: -17,
      torso: .24, shift: -13, turn: -.30, cloak: .50 }],
    [1, neutral],
  ].map(([time, pose]) => [time, { ...neutral, ...pose }]);

  function poseAt(t) {
    const index = frames.findIndex(([time]) => time >= t);
    if (index === -1) return frames.at(-1)[1];
    if (index === 0) return frames[0][1];
    const [start, from] = frames[index - 1];
    const [end, to] = frames[index];
    const fraction = (t - start) / (end - start);
    const blend = fraction * fraction * (3 - 2 * fraction);
    return Object.fromEntries(Object.entries(from).map(([key, value]) => {
      const delta = to[key] - value;
      const difference = key === 'yaw' ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta;
      return [key, value + difference * blend];
    }));
  }


  function progress(action) {
    const { start, contact, end } = attacks[action.attackStage - 1];
    const time = action.hit ? end - action.left / DURATION : contact - action.left / DURATION;
    return Math.max(start, Math.min(end, time));
  }

  const tactician = Object.freeze({
    NAME: '马背轻剑三掠',
    attacks: Object.freeze([
      { windup: .12, recovery: .11,
        shape: { name: '掠鞍斩', type: 'cleave', range: 151, width: 69, angle: 1.10,
          damage: 52, knock: 64, stagger: .25, color: '#a8f2d8' } },
      { windup: .15, recovery: .13,
        shape: { name: '回锋护骑', type: 'cleave', range: 158, width: 84, angle: 1.34,
          damage: 64, knock: 96, stagger: .30, color: '#a8f2d8' } },
      { windup: .22, recovery: .21,
        shape: { name: '驰剑飞虹', type: 'cleave', range: 171, width: 78, angle: 1.18,
          damage: 92, knock: 156, stagger: .42, color: '#c6ffed',
          wave: { name: '马背剑气', type: 'sword_wave', range: 260, width: 49, speed: 920,
            damage: 64, knock: 116, stagger: .26, structureScale: .55, stopOnGuard: true, color: '#a8f2d8' } } },
    ]),
  });

  const vanguardSweep = skill => ({
    ...skill, name: '纵马横扫', description: '马背重劈，横扫范围为步战的 85%',
    windup: attacks[2].windup, recovery: attacks[2].recovery, advance: 0,
    range: skill.range * .85, width: skill.width * .85,
    wave: { ...skill.wave, range: skill.wave.range * .85, innerRange: skill.wave.innerRange * .85, width: skill.wave.width * .85 },
  });
  const tacticianSkill = skill => ({
    ...skill, name: '马背破阵长虹', description: '驰马挥剑，随后发出贯穿盾阵的剑气',
    windup: .25, recovery: .26, advance: 0,
  });

  const api = { NAME, attacks: Object.freeze(attacks), poseAt, progress, tactician, vanguardSweep, tacticianSkill };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SkirmishMountedCombo = api;
})();
