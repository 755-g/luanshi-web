(() => {
  'use strict';

  const mountedCombo = globalThis.SkirmishMountedCombo;

  const parts = {
    thigh: { crop: [37, 265, 151, 240], top: [135, 280], bottom: [130, 469], width: .154 },
    greave: { crop: [332, 266, 87, 185], top: [372, 287], bottom: [373, 445], width: .16 },
    boot: { crop: [338, 440, 107, 56], top: [373, 445] },
    cape: { crop: [510, 261, 240, 249], top: [733, 274] },
  };
  const upperArm = { crop: [492, 4, 132, 198], top: [575, 57], bottom: [536, 196], width: .115 };
  const forearm = { crop: [497, 182, 71, 128], top: [536, 196], bottom: [532, 305], width: .115 };
  const leftUpperArm = { ...upperArm, width: -upperArm.width };
  const leftForearm = { ...forearm, width: -forearm.width };
  const fist = { crop: [505, 302, 60, 60], top: [534, 331], wrist: [531, 305] };
  const armLength = { upper: 17, lower: 18 };
  const ARM_REACH = armLength.upper + armLength.lower;
  const MIN_HAND_SPACING = 7;
  const SUPPORT_RELEASE_DISTANCE = 8;
  const SPEAR_LENGTH_SCALE = .192;
  const SPEAR_WIDTH_SCALE = .44;
  const FRONT_HEADING = 55 * Math.PI / 180;
  const originalTorso = { crop: [65, 0, 247, 358], waist: [213, 345], scale: .16 };
  const sideTorso = { crop: [244, 7, 281, 475], waist: [440, 465], scale: .121 };
  const rearQuarterTorso = { crop: [956, 7, 326, 475], waist: [1133, 465], scale: .121 };
  const rearTorso = { crop: [213, 514, 390, 497], waist: [407, 995], scale: .115 };
  const frontTorso = { crop: [929, 515, 400, 497], waist: [1129, 995], scale: .115 };
  const turnViews = [
    [.05, originalTorso], [.16, sideTorso], [.28, rearQuarterTorso], [.41, rearTorso],
    [.53, rearQuarterTorso, true], [.66, sideTorso, true], [.78, originalTorso, true],
    [.92, frontTorso], [1, originalTorso],
  ];

  function create() {
    const atlas = new Image();
    atlas.src = './art/commander-atlas.png';
    const carry = new Image();
    carry.src = './art/commander-carry.webp';
    const { createRig, joint } = globalThis.SkirmishRig;
    const { part, leg } = createRig(atlas, parts, { thighLength: 25, shinLength: 24 });
    const upper = new Image();
    upper.src = './art/commander-upper.webp';
    const armRig = createRig(upper, {});
    const turnArt = new Image();
    turnArt.src = './art/commander-turn-poses.png';
    // The painted ends meet the concealed shaft at slightly different angles.
    // Align each end with the same local axis before projecting the whole spear.
    const spearTail = { x: 12.5, y: 14, angle: Math.atan2(169 - 14, 205 - 12.5),
      clip: new Path2D('M0 0 H52 L210 157 V184 L0 26 Z') };
    const spearHead = { x: 534, y: 423.5, angle: Math.atan2(423.5 - 288, 534 - 354.5),
      clip: new Path2D('M354 270 L640 353 V427 H394 L354 299 Z') };
    const shaftLength = Math.hypot(424 - 14, 535 - 12);
    const ferruleX = shaftLength - 183;

    // Fraction of one full stride spent supporting the body on each foot.
    const stance = .36;
    const strideLength = 112;

    function armPose(shoulder, otherShoulder, hand, left, far) {
      const dx = hand.x - shoulder.x;
      const dy = hand.y - shoulder.y;
      const distance = Math.hypot(dx, dy);
      const outward = Math.tanh((shoulder.x - otherShoulder.x) / 14);
      // Prefer a lowered, outward elbow. Allow it to foreshorten as the hand crosses the body.
      const bend = (.6 * outward * dy - .8 * dx) / Math.max(8, distance);
      const jointElbow = joint(shoulder, hand, armLength.upper, armLength.lower, bend);
      const extend = Math.min(1, distance / 8);
      const elbow = {
        x: jointElbow.x * extend + (shoulder.x + 8 * outward) * (1 - extend),
        y: jointElbow.y * extend + (shoulder.y + 12) * (1 - extend),
      };
      const angle = Math.atan2(hand.y - elbow.y, hand.x - elbow.x) - Math.PI / 2;
      const scale = far ? .113 : .121;
      const handScaleX = left ? -scale : scale;
      const wristX = (fist.wrist[0] - fist.top[0]) * handScaleX;
      const wristY = (fist.wrist[1] - fist.top[1]) * scale;
      const wrist = {
        x: hand.x + wristX * Math.cos(angle) - wristY * Math.sin(angle),
        y: hand.y + wristX * Math.sin(angle) + wristY * Math.cos(angle),
      };
      return { shoulder, elbow, wrist, hand, angle, scale, handScaleX, left, far };
    }

    function drawArm(ctx, { shoulder, elbow, wrist, left, far }) {
      ctx.save();
      if (far) ctx.filter = 'brightness(.78)';
      armRig.segment(ctx, left ? leftUpperArm : upperArm, shoulder, elbow);
      armRig.segment(ctx, left ? leftForearm : forearm, elbow, wrist);
      ctx.restore();
    }

    function drawHand(ctx, { hand, angle, scale, handScaleX, far }) {
      ctx.save();
      ctx.translate(hand.x, hand.y);
      ctx.rotate(angle);
      ctx.scale(handScaleX, scale);
      if (far) ctx.filter = 'brightness(.86)';
      armRig.part(ctx, fist);
      ctx.restore();
    }

    function reachableHand(shoulder, x, y) {
      const dx = x - shoulder.x;
      const dy = y - shoulder.y;
      const reach = Math.min(1, ARM_REACH / (Math.hypot(dx, dy) || 1));
      return { x: shoulder.x + dx * reach, y: shoulder.y + dy * reach };
    }

    function supportHand(pose, frame, gait, phase, facing, mounted) {
      const { rightHand, leftShoulder: shoulder, dx, dy, lean } = frame;
      const swing = gait * Math.cos(phase);
      const rest = mounted ? reachableHand(shoulder, 27, -12)
        : { x: shoulder.x + (facing < 0 ? 19 + 4 * swing : 8 + 12 * swing), y: shoulder.y + 26 };
      if (!pose.support) return { hand: rest, grip: 0 };
      const projection = Math.hypot(dx, dy);
      const alongX = (dx * Math.cos(lean) + dy * Math.sin(lean)) / (projection || 1);
      const alongY = (dy * Math.cos(lean) - dx * Math.sin(lean)) / (projection || 1);
      const offsetX = shoulder.x - rightHand.x;
      const offsetY = shoulder.y - rightHand.y;
      const center = offsetX * alongX + offsetY * alongY;
      const across = offsetY * alongX - offsetX * alongY;
      // Intersect the reachable part of the shaft with the space between the right fist and the ferrule.
      const gripReach = ARM_REACH - 1;
      const room = Math.sqrt(Math.max(0, gripReach * gripReach - across * across));
      const end = Math.max(0, (ferruleX - shaftLength * pose.grip) * SPEAR_LENGTH_SCALE * projection);
      const start = Math.min(end, MIN_HAND_SPACING);
      const low = Math.max(start, center - room);
      const high = Math.min(end, center + room);
      const gap = low <= high ? Math.min(high, Math.max(low, pose.handSpacing * projection))
        : Math.min(end, Math.max(start, center));
      const reach = Math.hypot(across, gap - center);
      const available = Math.min(1, end / MIN_HAND_SPACING,
        Math.max(0, 1 - (reach - gripReach) / SUPPORT_RELEASE_DISTANCE));
      const grip = pose.support * available * available * (3 - 2 * available);
      const x = rest.x + (rightHand.x + gap * alongX - rest.x) * grip;
      const y = rest.y + (rightHand.y + gap * alongY - rest.y) * grip;
      return { hand: reachableHand(shoulder, x, y), grip };
    }

    // Place the spear by its palm and project its bearing and elevation into the side view.
    function spearFrame(pose, gait, phase, facing) {
      const compression = Math.cos(2 * phase - 1.85);
      const lean = .16 + gait * (.27 + .022 * compression) + pose.torso;
      const hipX = 6 * gait + pose.shift;
      const hipY = -55 + (6 + 4 * compression) * gait + pose.drop - pose.air;
      const turning = turnArt.naturalWidth && pose.turn !== 0;
      const view = Math.cos(pose.turn);
      const heading = FRONT_HEADING - pose.turn;
      const side = facing * (turning ? Math.cos(heading) / Math.cos(FRONT_HEADING) : view);
      const rightNear = facing * (turning ? Math.sin(heading) : view) >= 0;
      const rightShoulder = { x: -.5 - 13.5 * side, y: -22.5 - .5 * side };
      const leftShoulder = { x: -.5 + 13.5 * side, y: -22.5 + .5 * side };
      // In a left-facing three-quarter view the right arm sits behind the chest.
      const gripX = facing < 0 ? pose.rightX * .70 - 2 : pose.rightX;
      const rightHand = reachableHand(rightShoulder, gripX - gait * (4 + 2 * Math.cos(phase)), pose.rightY - gait * 3);
      const x = hipX + rightHand.x * Math.cos(lean) - rightHand.y * Math.sin(lean);
      const y = hipY + rightHand.x * Math.sin(lean) + rightHand.y * Math.cos(lean);
      const dx = Math.cos(pose.pitch) * Math.cos(pose.yaw);
      const dy = .22 * Math.cos(pose.pitch) * Math.sin(pose.yaw) - Math.sin(pose.pitch);
      const length = shaftLength * SPEAR_LENGTH_SCALE * (1 - pose.grip);
      return { hipX, hipY, lean, view, rightNear, rightShoulder, leftShoulder, rightHand, x, y, dx, dy,
        tipX: x + length * dx, tipY: y + length * dy };
    }

    function drawSpearEnd(ctx, end, offset) {
      ctx.save();
      ctx.translate(offset, 0);
      ctx.rotate(-end.angle);
      ctx.translate(-end.x, -end.y);
      ctx.clip(end.clip);
      ctx.drawImage(carry, 0, 0, 640, 427);
      ctx.restore();
    }

    function drawSpear(ctx, frame, grip) {
      ctx.save();
      ctx.translate(frame.x, frame.y);
      ctx.rotate(Math.atan2(frame.dy, frame.dx));
      ctx.scale(SPEAR_LENGTH_SCALE * Math.hypot(frame.dx, frame.dy), -SPEAR_WIDTH_SCALE);
      ctx.translate(-grip * shaftLength, 0);
      ctx.strokeStyle = '#262635';
      ctx.lineWidth = 9.5;
      ctx.beginPath();
      // Overlap the painted shaft at both joins so the edges stay closed when foreshortened.
      ctx.moveTo(235, 0);
      ctx.lineTo(shaftLength - 212, 0);
      ctx.stroke();
      ctx.strokeStyle = '#94aabd';
      ctx.lineWidth = 2;
      ctx.stroke();
      drawSpearEnd(ctx, spearTail, 0);
      drawSpearEnd(ctx, spearHead, shaftLength);
      ctx.restore();
    }

    function foot(cycle, gait, far) {
      let x = 19 - strideLength * cycle;
      let lift = 0;
      let angle = 0;
      if (cycle < stance) {
        const roll = Math.max(0, (cycle / stance - .62) / .38);
        angle = .48 * roll * roll;
        lift = 9 * Math.sin(angle);
      } else {
        const t = (cycle - stance) / (1 - stance);
        const arc = Math.sin(Math.PI * t);
        // Match the ground speed at both ends. Fold the heel up early, then
        // let the knee drive through before the foot reaches for contact.
        x = 19 - strideLength * stance * (1 - t * t * (3 - 2 * t))
          - strideLength * (1 - stance) * Math.sin(2 * Math.PI * t) / (2 * Math.PI);
        lift = 9 * Math.sin(.48) * (1 - t) + 26 * arc * (1.3 - .6 * t);
        angle = .48 * (1 - t) + .7 * Math.sin(2 * Math.PI * t) * arc;
      }
      const restX = far ? -12 : 12;
      return {
        x: restX + (x - restX) * gait,
        y: (far ? -9 : -7) - lift * gait,
        angle: angle * gait,
      };
    }

    const rest = {
      yaw: Math.PI, pitch: -.80, grip: .54, weaponFront: 0, rightX: -20, rightY: 7, support: 0, handSpacing: 28,
      torso: 0, shift: 0, drop: 0, frontX: 0, frontLift: 0, frontAngle: 0,
      rearX: 0, rearLift: 0, rearAngle: 0, cloak: 0,
      turn: 0, air: 0,
    };
    const mountedPose = { ...rest, pitch: -.61, shift: -14, drop: -33, torso: .06,
      frontX: -22, frontLift: 40, frontAngle: -.12, cloak: .12 };
    const ready = { ...rest, yaw: 0, pitch: 0, grip: .34, weaponFront: 1, support: 1 };
    const flourishBase = { ...ready, grip: .46, frontX: 7, rearX: -9, rollOffset: 0, depth: 0 };
    const flourishPoseKeys = Object.keys(flourishBase);
    const flourishFrames = [
      // Carry the blade up and around the shoulder. The guiding hand slides in for the turn.
      [0, { ...flourishBase, rollOffset: -.18, depth: .10, rightX: 21, rightY: -13, torso: .20, shift: 9, drop: 8,
        grip: .39, handSpacing: 34, cloak: .21 }],
      [.17, { ...flourishBase, rollOffset: .23, depth: -.08, rightX: 16, rightY: -25, torso: .14, shift: 7,
        drop: 3, grip: .42, handSpacing: 24, turn: -.06, cloak: .35 }],
      [.34, { ...flourishBase, rollOffset: .07, depth: .27, rightX: 6, rightY: -32, torso: -.16, shift: -3,
        grip: .49, handSpacing: 15, turn: -.23, support: .78, cloak: .26 }],
      [.51, { ...flourishBase, rollOffset: -.24, depth: .46, rightX: 0, rightY: -25, torso: -.22, shift: -5,
        grip: .49, handSpacing: 17, turn: -.25, weaponFront: .22, support: .68, cloak: -.09 }],
      [.69, { ...flourishBase, rollOffset: -.28, depth: -.67, rightX: 7, rightY: -24, torso: -.08, shift: -2,
        drop: 6, grip: .53, handSpacing: 20, turn: -.15, cloak: -.24 }],
      [.88, { ...flourishBase, rollOffset: -.02, depth: -.45, rightX: 20, rightY: -19, torso: .21, shift: 9,
        drop: 9, grip: .47, handSpacing: 32, turn: .13, cloak: -.03 }],
      // Send the blade out, then draw the grip down and roll through the other side at the hip.
      [1.02, { ...flourishBase, rollOffset: .18, depth: .12, rightX: 26, rightY: -15, torso: .25, shift: 12,
        drop: 10, grip: .37, handSpacing: 36, turn: .20, cloak: .24 }],
      [1.21, { ...flourishBase, rollOffset: .45, depth: .60, rightX: 14, rightY: -8, torso: .16, shift: 6,
        drop: 13, grip: .44, handSpacing: 20, turn: .21, support: .72, cloak: .43 }],
      [1.44, { ...flourishBase, rollOffset: .10, depth: .48, rightX: -2, rightY: -5, torso: -.02, shift: -4,
        drop: 11, grip: .47, handSpacing: 17, turn: -.11, weaponFront: .24, support: .79, cloak: .28 }],
      [1.62, { ...flourishBase, rollOffset: -.27, depth: -.77, rightX: 3, rightY: -13, torso: -.18, shift: -6,
        drop: 11, grip: .56, handSpacing: 18, turn: -.26, cloak: -.16 }],
      [1.80, { ...flourishBase, rollOffset: -.47, depth: -.64, rightX: 12, rightY: -10, torso: .02, shift: 1,
        drop: 10, grip: .53, handSpacing: 24, turn: -.07, cloak: -.28 }],
    ];
    const landing = { ...ready, yaw: -.06, pitch: -.53, grip: .31, rightX: 10, rightY: -13,
      torso: .42, shift: 14, drop: 18, frontX: 23, rearX: -17, cloak: .50 };
    const planted = { ...landing, yaw: -.36, pitch: -.57, rightX: 4, rightY: -13,
      torso: .22, shift: 8, drop: 12, rearX: -14, cloak: .28 };
    // Carry the spear behind the body through the hop. The lead knee rises
    // first, then the boots reach back down as the cape catches up.
    const jumpFrames = [
      [.07, { ...rest, pitch: -.73, rightX: -23, torso: .13, shift: -3, drop: 17,
        frontLift: -12, rearLift: -12, cloak: -.14 }],
      [.23, { ...rest, pitch: -.45, rightX: -24, rightY: -4, torso: .07, shift: 4,
        frontX: 9, frontLift: 24, frontAngle: -.13, rearX: -17, rearLift: 7, rearAngle: .49, cloak: .79 }],
      [.47, { ...rest, pitch: -.48, rightX: -23, rightY: -8, torso: -.06, shift: 4,
        frontX: 15, frontLift: 27, frontAngle: -.24, rearX: -13, rearLift: 13, rearAngle: .63, cloak: .96 }],
      [.78, { ...rest, pitch: -.61, rightX: -22, rightY: -2, torso: .04, shift: 4,
        frontX: 12, frontLift: 8, frontAngle: .18, rearX: -9, rearLift: 13, rearAngle: .34, cloak: .60 }],
      [.94, { ...rest, pitch: -.74, torso: .12, shift: 2, drop: 12,
        frontX: 6, frontLift: -10, rearX: -4, rearLift: -7, cloak: .24 }],
    ];
    const aerialLanding = { ...landing, frontAngle: -.04, rearAngle: .25 };
    const airChop = {
      trailStart: .48, trailLength: .12, trail: '#ffe0a3d9', ribbon: .30,
      windup: [
        [.24, { ...rest, yaw: 2.92, pitch: .59, grip: .37, rightX: -24, rightY: -35, torso: -.10, shift: 2,
          frontX: 11, frontLift: 22, frontAngle: -.17, rearX: -12, rearLift: 12, rearAngle: .53, cloak: .88 }],
        [.47, { ...ready, yaw: .24, pitch: .98, grip: .30, rightX: 1, rightY: -48, torso: -.25, shift: 3,
          frontX: 14, frontLift: 25, frontAngle: -.22, rearX: -12, rearLift: 12, rearAngle: .55, cloak: .98 }],
        [.71, { ...ready, yaw: .07, pitch: .54, grip: .30, rightX: 8, rightY: -43, torso: .07, shift: 9,
          frontX: 20, frontLift: 14, frontAngle: -.10, rearX: -16, rearLift: 10, rearAngle: .42, cloak: .79 }],
      ],
      hit: aerialLanding,
      exit: planted,
    };
    const attacks = [
      { // Bring the left hand onto the shaft before driving it forward with both hands.
        trailStart: .43, trail: '#a8e3efbe', ribbon: .22,
        windup: [
          [.18, { ...rest, yaw: 2.49, pitch: .43, grip: .40, rightX: -23, rightY: -13, support: .3,
            torso: -.17, shift: -3, drop: 4, frontLift: 4 }],
          [.43, { ...ready, yaw: .21, pitch: .13, rightX: -17, rightY: -16, handSpacing: 23,
            torso: -.24, shift: -4, drop: 5, frontLift: 6 }],
        ],
        hit:  { ...ready, yaw: .06, pitch: .06, rightX: 11, rightY: -18, handSpacing: 23,
          torso: .16, shift: 8, frontX: 15, rearX: -5, cloak: .30 },
        exit: { ...ready, yaw: -.42, pitch: -.29, rightX: 7, rightY: -13,
          torso: .09, shift: 6, frontX: 15, rearX: -6, cloak: .38 },
      },
      { // Draw the spear back low into the next strike.
        trailStart: .49, trail: '#95d9edba', ribbon: .25,
        windup: [[.49, { ...ready, yaw: -1.23, pitch: -.30, rightX: 4, rightY: -9, torso: -.27,
          shift: -6, drop: 12, frontX: 14, rearX: -11, cloak: .20 }]],
        hit:  { ...ready, yaw: .05, pitch: -.25, rightX: 11, rightY: -11, torso: .33, shift: 9, drop: 16, frontX: 21, rearX: -12, cloak: .62 },
        exit: { ...ready, yaw: .48, pitch: -.19, rightX: 2, rightY: -9, torso: .22, shift: 5, drop: 13, frontX: 21, rearX: -12, cloak: .70 },
      },
      { // Turn once around the supporting foot and rise out of the sweep.
        trailStart: .16, trailLength: .20, followThrough: 1, trail: '#a4e5ffe0', ribbon: .32,
        windup: [
          [.24, { ...ready, yaw: -1.16, pitch: -.08, turn: -.95, rightX: -7, rightY: -12, torso: -.29,
            shift: -5, drop: 15, frontX: 9, frontLift: 3, rearX: -8, cloak: -.20 }],
          [.49, { ...ready, yaw: -3.07, pitch: .12, turn: -2.70, rightX: -16, rightY: -17, torso: -.12,
            shift: 2, drop: 6, frontX: -24, frontLift: 6, rearX: 27, cloak: -.75 }],
          [.73, { ...ready, yaw: -4.65, pitch: .08, turn: -4.46, rightX: -4, rightY: -13, torso: .02,
            shift: 4, drop: 8, frontX: -7, frontLift: 8, rearX: 4, cloak: -.28 }],
        ],
        hit:  { ...ready, yaw: .16, pitch: -.12, grip: .28, rightX: 12, rightY: -16, torso: .29,
          shift: 12, drop: 13, frontX: 23, rearX: -17, cloak: .57 },
        exit: { ...ready, yaw: -.34, pitch: .40, rightX: 5, rightY: -26, torso: .13,
          shift: 10, drop: 5, frontX: 17, frontLift: 6, rearX: -13, rearLift: 3, cloak: .71 },
      },
      { // Continue upward from the turn, then put the spear and the lead boot down together.
        trailStart: .62, followThrough: .78, trail: '#ffe0a6cc', ribbon: .33,
        windup: [
          [.22, { ...ready, yaw: -.67, pitch: .98, rightX: 1, rightY: -38, torso: -.12,
            shift: 8, frontX: 16, frontLift: 14, rearX: -14, rearLift: 6, cloak: .78, air: 26 }],
          [.51, { ...ready, yaw: -.25, pitch: 1.44, rightX: -3, rightY: -44, torso: -.19,
            shift: 7, frontX: 21, frontLift: 20, rearX: -12, rearLift: 11, cloak: .66, air: 43 }],
          [.70, { ...ready, yaw: -.10, pitch: .90, rightX: 4, rightY: -37, torso: .08,
            shift: 11, frontX: 23, frontLift: 15, rearX: -14, rearLift: 8, cloak: .53, air: 34 }],
        ],
        hit: landing,
        exit: planted,
      },
      { // The same boot supports the drag, the wide swing, and its follow-through.
        trailStart: .59, trailLength: .18, trail: '#ffdf9ee8', ribbon: .43,
        windup: [[.59, { ...planted, yaw: -1.97, pitch: -.20, rightX: -13, rightY: -9,
          torso: -.35, shift: -9, drop: 14, rearX: -20, cloak: -.43 }]],
        hit:  { ...planted, yaw: .13, pitch: -.04, grip: .24, rightX: 15, rightY: -17,
          torso: .43, shift: 13, drop: 11, rearX: -24, cloak: .75 },
        exit: { ...planted, yaw: 1.07, pitch: .12, grip: .24, rightX: 11, rightY: -18,
          torso: .38, shift: 12, drop: 12, rearX: -20, cloak: .68 },
      },
    ];
    const skill = {
      trailStart: .78, trailLength: .18, followThrough: .49, trail: '#ffe1a9e0', ribbon: .39,
      windup: [
        [.24, { ...ready, yaw: 2.52, pitch: -.18, grip: .29, rightX: -19, rightY: -7, torso: -.29,
          shift: -5, drop: 10, frontX: 8, rearX: -10, weaponFront: 0, cloak: .03 }],
        [.45, { ...ready, yaw: .12, pitch: -.13, grip: .22, rightX: -10, rightY: -9, turn: -.31,
          torso: -.47, shift: -8, drop: 17, frontX: 9, rearX: -13, cloak: .22 }],
        [.60, { ...ready, yaw: -1.62, pitch: -.11, grip: .23, rightX: -14, rightY: -10, turn: -1.48,
          torso: -.18, shift: -3, drop: 12, frontX: 3, rearX: 13, rearLift: 7, cloak: -.45 }],
        [.74, { ...ready, yaw: -3.53, pitch: -.06, grip: .22, rightX: -17, rightY: -11, turn: -3.27,
          torso: -.08, shift: 3, drop: 11, frontX: -15, rearX: 23, frontLift: 8, cloak: -.68 }],
        [.89, { ...ready, yaw: -5.13, pitch: -.08, grip: .19, rightX: 0, rightY: -16, turn: -4.94,
          torso: .14, shift: 7, drop: 15, frontX: 26, rearX: -14, cloak: .45 }],
      ],
      hit: { ...ready, yaw: -.05, pitch: -.04, grip: .18, rightX: 15, rightY: -18, turn: -.07,
        torso: .43, shift: 17, drop: 15, frontX: 29, rearX: -24, cloak: .85 },
      exit: { ...ready, yaw: -1.42, pitch: -.27, grip: .24, rightX: 4, rightY: -14,
        torso: .30, shift: 12, drop: 11, frontX: 27, rearX: -17, cloak: .68 },
    };
    const poseKeys = Object.keys(rest);

    function blend(from, to, fraction) {
      const t = Math.min(1, Math.max(0, fraction));
      const ease = t * t * (3 - 2 * t);
      const pose = {};
      for (const key of poseKeys) {
        const distance = to[key] - from[key];
        const delta = key === 'yaw' || key === 'turn' ? Math.atan2(Math.sin(distance), Math.cos(distance)) : distance;
        pose[key] = from[key] + delta * ease;
      }
      return pose;
    }

    function flourishFrame(index) {
      const count = flourishFrames.length;
      const loop = Math.floor(index / count);
      const [at, pose] = flourishFrames[index - loop * count];
      return [at + loop * 2, pose];
    }

    function flourishPose(phase, recoil = 0) {
      const time = phase % 2;
      const next = flourishFrames.findIndex(([at]) => at > time);
      const index = next < 0 ? flourishFrames.length : next;
      const [before, previous] = flourishFrame(index - 2);
      const [start, from] = flourishFrame(index - 1);
      const [end, to] = flourishFrame(index);
      const [after, following] = flourishFrame(index + 1);
      const span = end - start;
      const t = (time - start) / span;
      const ease = t * t * (3 - 2 * t);
      const pose = {};
      // Keep both the grip and the shaft's angular speed continuous from one turn to the next.
      for (const key of flourishPoseKeys) {
        const enter = (to[key] - previous[key]) * span / (end - before);
        const leave = (following[key] - from[key]) * span / (after - start);
        pose[key] = from[key] + (to[key] - from[key]) * ease + t * (1 - t) * ((1 - t) * enter - t * leave);
      }
      const roll = -time * 2 * Math.PI + pose.rollOffset;
      const depth = Math.max(-1, Math.min(1, pose.depth));
      const projection = Math.sqrt(1 - depth * depth);
      pose.yaw = Math.atan2(depth, projection * Math.cos(roll));
      pose.pitch = -Math.asin(projection * Math.sin(roll));
      pose.support = Math.min(1, pose.support);
      pose.pitch += .17 * recoil;
      pose.rightX -= 5 * recoil;
      pose.torso -= .10 * recoil;
      pose.shift -= 4 * recoil;
      return phase < .28 ? blend(rest, pose, phase / .28) : pose;
    }

    function poseAt(from, keyframes, endPose, progress) {
      let start = 0;
      for (const [end, to] of keyframes) {
        if (progress < end) return blend(from, to, (progress - start) / (end - start));
        from = to;
        start = end;
      }
      return blend(from, endPose, (progress - start) / (1 - start));
    }

    function jumpPose(progress) {
      return poseAt(rest, jumpFrames, rest, progress);
    }

    function animationFor(action) {
      if (!action) return null;
      if (action.aerial) return airChop;
      return action.kind === 'skill' ? skill : attacks[action.attackStage - 1];
    }

    function windupPose(action, progress) {
      const index = action.attackStage - 1;
      const attack = animationFor(action);
      const from = action.aerial ? jumpPose(action.jumpProgress)
        : index > 0 ? blend(rest, attacks[index - 1].exit, action.chain) : rest;
      return poseAt(from, attack.windup, attack.hit, progress);
    }

    function attackPose(action, combo, jump) {
      const pose = animationFor(action);
      if (!pose) {
        if (jump) return jumpPose(1 - jump.left / jump.duration);
        return combo ? blend(rest, attacks[combo.stage - 2].exit, combo.left / .30) : rest;
      }
      if (action.hit) {
        const followThrough = pose.followThrough ?? .36;
        const t = 1 - action.left / action.recovery;
        if (t < followThrough) return blend(pose.hit, pose.exit, t / followThrough);
        if ((action.attackStage > 0 && action.attackStage < attacks.length) || t < .54) return pose.exit;
        return blend(pose.exit, rest, (t - .54) / .46);
      }
      return windupPose(action, 1 - action.left / action.windup);
    }

    function drawTorso(ctx, pose, view, accent) {
      let sprite = originalTorso;
      let mirror = view < 0;
      let widthScale = .44 + .56 * Math.abs(view);
      if (turnArt.naturalWidth) {
        const turns = -pose.turn / (2 * Math.PI);
        const [, frame, flipped] = turnViews.find(([until]) => turns - Math.floor(turns) < until);
        sprite = frame;
        mirror = Boolean(flipped);
        widthScale = 1;
      }
      const { crop: [x, y, width, height], waist, scale } = sprite;
      ctx.save();
      ctx.scale((mirror ? -1 : 1) * scale * widthScale, scale);
      ctx.drawImage(sprite === originalTorso ? upper : turnArt, x, y, width, height,
        x - waist[0], y - waist[1], width, height);
      ctx.restore();
      if (accent) {
        const edge = 10 * widthScale;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-edge, -8);
        ctx.quadraticCurveTo(0, -4, edge, -8);
        ctx.strokeStyle = accent.dark;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = accent.color;
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawTrail(ctx, action, phase, gait, facing) {
      const pose = animationFor(action);
      const first = action.windup * pose.trailStart;
      const age = action.hit ? action.recovery - action.left : 0;
      const followTime = (pose.followThrough ?? .36) * action.recovery;
      const end = action.hit ? action.windup + Math.min(age, followTime) : action.windup - action.left;
      const fade = 1 - age / .16;
      if (end <= first || fade <= 0) return;
      const start = Math.max(first, end - (pose.trailLength ?? .13) * (.55 + .45 * fade));
      const points = [];
      for (let i = 0; i <= 12; i++) {
        const t = start + (end - start) * i / 12;
        const frame = t <= action.windup ? windupPose(action, t / action.windup)
          : blend(pose.hit, pose.exit, (t - action.windup) / followTime);
        if (action.aerial && t < action.windup) {
          frame.air = globalThis.CommanderSkirmish.jumpHeight({
            left: action.windup - t, duration: action.windup, diveHeight: action.diveHeight, diveRise: action.diveRise,
          });
        }
        points.push(spearFrame(frame, gait, phase, facing));
      }
      const edge = action.aerial || action.kind === 'skill' || action.attackStage >= 4 ? '#fff0cb' : '#e7fbff';
      drawTipRibbon(ctx, points, edge, pose.trail, pose.ribbon, fade * .83);
    }

    function drawFlourishTrail(ctx, rotation, gait, phase, facing, recoil) {
      const tail = Math.max(.28, rotation - .13);
      if (tail >= rotation) return;
      const points = [];
      for (let i = 0; i <= 8; i++) {
        const pose = flourishPose(tail + (rotation - tail) * i / 8, recoil * i / 8);
        points.push(spearFrame(pose, gait, phase, facing));
      }
      const first = points[0];
      const last = points[points.length - 1];
      const travel = Math.hypot(last.tipX - first.tipX, last.tipY - first.tipY);
      const opacity = Math.min(.72, (travel - 10) / 40);
      if (opacity > 0) drawTipRibbon(ctx, points, '#e7fbffdd', '#a5e9fc66', .14, opacity);
    }

    function drawTipRibbon(ctx, points, edge, fill, ribbon, opacity) {
      ctx.save();
      ctx.globalAlpha *= opacity;
      ctx.beginPath();
      ctx.moveTo(points[0].tipX, points[0].tipY);
      for (const point of points) ctx.lineTo(point.tipX, point.tipY);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      for (let i = points.length - 1; i >= 0; i--) {
        const point = points[i];
        const width = ribbon * Math.sin(Math.PI * i / (points.length - 1));
        ctx.lineTo(point.tipX + (point.x - point.tipX) * width, point.tipY + (point.y - point.tipY) * width);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    }

    const mountedAttackPose = time => ({ ...mountedPose, ...mountedCombo.poseAt(time), support: 1, weaponFront: 1 });

    function ridingPose(action, combo, gait, jumpLean) {
      const idle = { ...mountedPose, torso: mountedPose.torso + .32 * gait + jumpLean,
        pitch: mountedPose.pitch + .24 * gait + jumpLean * .32,
        cloak: mountedPose.cloak + .36 * gait + jumpLean * .96 };
      if (action?.mounted) {
        const time = mountedCombo.progress(action);
        const pose = mountedAttackPose(time);
        if (time < .070) return blend(idle, pose, time / .070);
        if (time > .952) return blend(pose, idle, (time - .952) / .048);
        return pose;
      }
      if (combo?.mounted) {
        const previous = mountedCombo.attacks[combo.stage - 2];
        return blend(idle, mountedAttackPose(previous.end), combo.left / .30);
      }
      return idle;
    }

    function drawMountedTrail(ctx, action, facing) {
      const time = mountedCombo.progress(action);
      const { trailStart, trailEnd, shape } = mountedCombo.attacks[action.attackStage - 1];
      const end = Math.min(time, trailEnd);
      const start = Math.max(trailStart, end - .107);
      if (end - start < .005 || time > trailEnd + .057) return;
      const opacity = 1 - Math.max(0, time - trailEnd) / .057;
      const points = Array.from({ length: 19 }, (_, i) =>
        spearFrame(mountedAttackPose(start + (end - start) * i / 18), 0, 0, facing));
      drawTipRibbon(ctx, points, shape.color, shape.heavy ? '#ffce7d68' : '#a5e9fc45',
        shape.heavy ? .50 : .33, opacity);
    }

    function draw(ctx, unit, reducedMotion, elevation = 0, mounted = false, horseGait = 0, jumpLean = 0, accent) {
      if (!atlas.naturalWidth || !carry.naturalWidth || !upper.naturalWidth) return 0;
      const { phase = 0, gait: movementGait = 0, action, combo, jump, flourish, flourishExit, flourishRecoil = 0, facing: stanceFacing } = unit;
      const facing = action?.dx ?? stanceFacing;
      const settling = !flourish && !reducedMotion && flourishExit?.facing === facing && flourishExit.weight > 0;
      let pose = mounted ? ridingPose(action, combo, horseGait, jumpLean)
        : flourish ? flourishPose(reducedMotion ? .90 : flourish.phase, flourishRecoil) : attackPose(action, combo, jump);
      if (settling && !mounted) pose = blend(pose, flourishPose(flourishExit.phase), flourishExit.weight);
      const { frontX, frontLift, frontAngle, rearX, rearLift, rearAngle, cloak } = pose;
      const air = pose.air + elevation;
      const gait = mounted || jump || action?.aerial ? 0 : movementGait;
      const frame = spearFrame(elevation > 0 ? { ...pose, air } : pose, gait, phase, facing);
      const { hipX, hipY, lean, view, rightNear, rightShoulder, leftShoulder, rightHand } = frame;
      const spearBehindTorso = !flourish && !settling && turnArt.naturalWidth && pose.turn !== 0 && Math.sin(pose.yaw) < -.25;
      const weaponInFront = pose.weaponFront >= .5 && !spearBehindTorso;
      const support = supportHand(pose, frame, gait, phase, facing, mounted);
      const rightArm = armPose(rightShoulder, leftShoulder, rightHand, false, !rightNear);
      const leftArm = armPose(leftShoulder, rightShoulder, support.hand, true, rightNear);
      const near = rightNear ? rightArm : leftArm;
      const far = rightNear ? leftArm : rightArm;
      const farHandOnSpear = weaponInFront && (!far.left || support.grip >= .5);
      const stride = phase / (2 * Math.PI);
      const cycle = stride - Math.floor(stride);
      if (!reducedMotion) {
        if (action?.mounted) drawMountedTrail(ctx, action, facing);
        else if (flourish) drawFlourishTrail(ctx, flourish.phase, gait, phase, facing, flourishRecoil);
        else if (!settling && animationFor(action)) drawTrail(ctx, action, phase, gait, facing);
      }
      // Rotate both hip sockets with the chest. Resolve the feet back into
      // this pelvis frame so a supporting boot stays planted on the field.
      function ankle(t, far) {
        const pose = foot(t, gait, far);
        pose.x += far ? rearX : frontX;
        pose.y -= air + (far ? rearLift : frontLift);
        const dx = pose.x - hipX;
        const dy = pose.y - hipY;
        return {
          x: dx * Math.cos(lean) + dy * Math.sin(lean),
          y: dy * Math.cos(lean) - dx * Math.sin(lean),
          angle: pose.angle + (far ? rearAngle : frontAngle) - lean,
        };
      }

      // Hang the cloth from the same moving shoulder as the painted upper body.
      ctx.save();
      ctx.translate(hipX, hipY);
      ctx.rotate(lean);
      ctx.translate(-8, -31);
      ctx.rotate(-.1 + gait * (.28 + .045 * Math.sin(phase - .65)) + cloak);
      const capeWidth = Math.cos(pose.turn + .28 * Math.sin(pose.turn));
      ctx.scale(.25 * capeWidth, .266);
      part(ctx, parts.cape);
      ctx.restore();

      if (!weaponInFront) drawSpear(ctx, frame, pose.grip);
      ctx.save();
      ctx.translate(hipX, hipY);
      ctx.rotate(lean);
      if (!mounted) leg(ctx, { x: -4, y: -1 }, ankle((cycle + .5) % 1, true), true);
      leg(ctx, { x: 4, y: 0 }, ankle(cycle, false), false);
      drawArm(ctx, far);
      if (!farHandOnSpear) drawHand(ctx, far);
      drawTorso(ctx, pose, view, accent);
      drawArm(ctx, near);
      ctx.restore();

      if (weaponInFront) drawSpear(ctx, frame, pose.grip);
      ctx.save();
      ctx.translate(hipX, hipY);
      ctx.rotate(lean);
      if (farHandOnSpear) drawHand(ctx, far);
      drawHand(ctx, near);
      ctx.restore();
      return air;
    }

    function slamPoint(facing) {
      return spearFrame(landing, 0, 0, facing).tipX;
    }

    return { draw, strideLength, slamPoint };
  }

  globalThis.SkirmishCommander = { create };
})();
