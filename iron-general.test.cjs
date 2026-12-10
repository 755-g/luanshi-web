'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('./skirmish-rules.js');
const Art = require('./skirmish-iron.js');
const { readFileSync } = require('node:fs');
const tick = (s, n, input = {}) => { for (let i = 0; i < n; ++i) B.step(s, .01, input); };
function duel(other = 'vanguard', dx = 58, dy = 0) {
  const s = B.create({mode: 'duel', player: 'iron', opponent: other});
  const [h,e] = s.units; Object.assign(h,{x:640,y:462}); Object.assign(e,{x:640+dx,y:462+dy});
  B.begin(s); return [s,h,e];
}
function order(s, unit, kind) {
  const original = s.selected; s.selected = unit.index;
  const ok = B.act(s,kind); s.selected = original; return ok;
}
function readyStrike(s, source, kind, facing) {
  source.facing = facing;
  assert.ok(order(s,source,kind),kind);
  source.action.left = .006;
}
function locked(target) {
  // A long, interruptible enemy windup: target is not a stationary dummy.
  target.action = {kind:'attack', attackStage:1, left:9, windup:9, recovery:.1, hit:false,
    x:target.x,y:target.y,dx:target.facing,dy:0};
}
test('iron is a full general in all five menus, never a soldier in a standard formation', () => {
  assert.equal(B.commanders.iron.role,'commander');
  for (const mode of ['duel','dummy','commander','frontier','battle']) {
    const s = B.create({ mode, lineup:'both', player:'iron', opponent:'iron' });
    assert.equal(B.player(s).profile,B.commanders.iron);
    if (mode==='duel' || mode==='battle') assert.equal(s.units.find(x=>x.side==='enemy').profile,B.commanders.iron);
  }
  assert.equal(B.create().units.some(x=>x.profile.ironCoat),false);
  assert.ok(B.commanders.iron.hp > Math.max(B.commanders.vanguard.hp,B.commanders.tactician.hp));
});
test('L applies on press; frontal and rear sweeps deal 35%, without stagger, launch, knockback or canceling J', () => {
  for (const side of [-1,1]) {
    const [s,h,e] = duel('vanguard',side*58);
    assert.ok(B.act(s,'attack')); const action = h.action;
    assert.ok(B.act(s,'iron'));
    assert.equal(h.action,action); assert.equal(h.ironReadyAt,15);
    readyStrike(s,e,'skill',-side); B.step(s,.01);
    assert.equal(h.maxHp-h.hp,Math.round(e.profile.skill.damage*.35));
    assert.equal(h.stagger,0); assert.deepEqual([h.knockX,h.knockY],[0,0]);
    assert.equal(h.reaction,null); assert.equal(h.action,action);
    assert.equal(B.act(s,'iron'),false);
  }
});
test('while iron is up the player can move, use K and still die from damage', () => {
  const [s,h,e] = duel('vanguard',300);
  assert.ok(B.act(s,'iron')); tick(s,6,{x:1}); assert.ok(h.x>640);
  assert.ok(B.act(s,'skill')); assert.equal(h.action.kind,'skill');
  assert.equal(h.action.windup, h.profile.skill.windup);
  assert.equal(h.action.recovery, h.profile.skill.recovery);
  assert.equal(h.action.ironPunch, undefined);
  h.hp=10; e.x=h.x+58; readyStrike(s,e,'skill',-1); B.step(s,.01);
  assert.equal(h.hp,0); assert.equal(B.ironActive(s,h),false); assert.equal(h.action,null);
});
test('2.50 s ends immunity; 15.00 s from activation is next use, no hold-to-recast', () => {
  const [s,h,e] = duel('vanguard',500); e.dummy=true;
  B.act(s,'iron'); tick(s,249,{flourish:true});
  assert.ok(B.ironActive(s,h)); tick(s,1); assert.equal(B.ironActive(s,h),false);
  assert.ok(s.effects.some(fx=>fx.cue==='iron-off'));
  tick(s,1249,{flourish:true}); assert.equal(B.act(s,'iron'),false);
  tick(s,1,{flourish:true}); assert.equal(B.ironActive(s,h),false); assert.ok(B.act(s,'iron'));
});
test('L cannot cleanse an existing hit reaction, including the stun from a shock', () => {
  const [s,h,e] = duel('iron');
  h.stagger=.2; assert.equal(B.act(s,'iron'),false); h.stagger=0;
  h.reaction={kind:'recoil',left:.1,duration:.1}; assert.equal(B.act(s,'iron'),false); h.reaction=null;
  assert.ok(order(s,e,'skill')); tick(s,42);
  assert.equal(h.maxHp-h.hp,260); assert.ok(h.stagger>0); assert.equal(B.act(s,'iron'),false);
});
test('K is standalone and cooldown starts at the input; interrupting its windup releases nothing', () => {
  const [s,h,e]=duel(); locked(e);
  assert.ok(B.act(s,'skill')); assert.equal(h.skillCooldown,8);
  tick(s,41); assert.equal(e.hp,e.maxHp); assert.equal(h.x,640); h.action=null;
  tick(s,15); assert.equal(e.hp,e.maxHp); assert.equal(B.act(s,'skill'),false);
  assert.ok(Math.abs(h.skillCooldown-7.44)<1e-7);
});
test('held J and early taps land five distinct beats before the heavy charge, even on a whiff', () => {
  for (const explicitTaps of [false, true]) for (const distance of [58, 450]) {
    const [s, h, e] = duel('vanguard', distance);
    e.dummy = true;
    assert.ok(B.act(s, 'attack'));
    const hitTimes = [];
    const impacts = new Map();
    const tapped = new Set();
    for (let i = 0; i < 265; i++) {
      const stage = h.action?.attackStage;
      if (explicitTaps && stage && stage < 6 && !tapped.has(stage)) {
        assert.ok(B.act(s, 'attack'));
        tapped.add(stage);
      }
      tick(s, 1, explicitTaps ? {} : { attack: true });
      for (const fx of s.effects) {
        if (fx.type !== 'impact' || fx.source !== h.index || impacts.has(fx.id)) continue;
        impacts.set(fx.id, fx);
        hitTimes.push(s.time);
      }
    }
    assert.deepEqual([...impacts.values()].map(fx => fx.attackStage), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual([...impacts.values()].map(fx => fx.contacts[0]?.amount ?? 0),
      distance === 58 ? [64, 59, 67, 62, 72, 231] : [0, 0, 0, 0, 0, 0]);
    const gaps = hitTimes.slice(1).map((t, i) => t - hitTimes[i]);
    assert.ok(hitTimes[0] >= .17 && hitTimes[0] <= .20, hitTimes.join(','));
    assert.ok(gaps.slice(0, 4).every(gap => gap >= .32 && gap <= .40), gaps.join(','));
    assert.ok(gaps[4] >= .59 && gaps[4] <= .65, gaps.join(','));
    assert.deepEqual([...impacts.values()].map(fx => !!fx.shape.heavy), [false, false, false, false, false, true]);
  }
});

test('Iron Coat shortens the six-punch sequence on held J and buffered taps without changing damage', () => {
  for (const explicitTaps of [false, true]) {
    const [s, h, e] = duel();
    e.dummy = true;
    assert.ok(B.act(s, 'iron'));
    assert.ok(B.act(s, 'attack'));
    const impacts = new Map();
    const tapped = new Set();
    while (impacts.size < 6 && s.time < 2.5) {
      const action = h.action;
      if (explicitTaps && action?.attackStage < 6 && !tapped.has(action.attackStage)) {
        assert.ok(B.act(s, 'attack'));
        tapped.add(action.attackStage);
      }
      tick(s, 1, { attack: !explicitTaps });
      for (const fx of s.effects) {
        if (fx.type === 'impact' && !impacts.has(fx.id)) impacts.set(fx.id, { fx, time: s.time });
      }
    }
    const sequence = [...impacts.values()];
    assert.deepEqual(sequence.map(({ fx }) => fx.attackStage), [1, 2, 3, 4, 5, 6]);
    assert.ok(sequence.every(({ fx }) => fx.ironPunch === true));
    assert.deepEqual(sequence.map(({ fx }) => fx.contacts[0]?.amount), [64, 59, 67, 62, 72, 231]);
    assert.ok(sequence[0].time >= .12 && sequence[0].time <= .14);
    assert.ok(sequence[5].time >= 1.58 && sequence[5].time <= 1.67);
    assert.ok(sequence[5].time - sequence[4].time >= .43);
  }
});

test('activating Iron Coat mid-windup advances a queued combo without resetting the current punch', () => {
  const [s, h, e] = duel('vanguard', 450);
  e.dummy = true;
  assert.ok(B.act(s, 'attack'));
  tick(s, 6);
  assert.ok(B.act(s, 'attack'));
  const action = h.action;
  const before = { ...action };
  assert.ok(B.act(s, 'iron'));
  assert.equal(h.action, action);
  assert.equal(action.ironPunch, true);
  assert.equal(action.left, before.left * .72);
  assert.equal(action.windup, before.windup * .72);
  assert.equal(action.recovery, before.recovery * .72);
  tick(s, 8);
  assert.equal(action.hit, false);
  tick(s, 1);
  assert.equal(action.hit, true);
  tick(s, 12);
  assert.equal(h.action.attackStage, 2);
  assert.equal(h.action.ironPunch, true);
});

test('a boosted punch completes after Iron Coat expires and the next stage uses regular timing', () => {
  const [s, h, e] = duel('vanguard', 450);
  e.dummy = true;
  assert.ok(B.act(s, 'iron'));
  tick(s, 245);
  assert.ok(B.act(s, 'attack'));
  tick(s, 5, { attack: true });
  assert.equal(B.ironActive(s, h), false);
  assert.equal(h.action.ironPunch, true);
  tick(s, 10, { attack: true });
  assert.equal(s.effects.find(fx => fx.attackStage === 1).ironPunch, true);
  tick(s, 11, { attack: true });
  assert.equal(h.action.attackStage, 2);
  assert.equal(h.action.ironPunch, undefined);
  assert.equal(h.action.windup, h.profile.attacks[1].windup);
});

test('first five stages have a genuinely wide short frontal fan rather than a narrow strip', () => {
  for(let stage=1;stage<=5;stage++) for(const [dx,dy,hit] of [[40,70,true],[40,-70,true],[-15,47,false],[68,65,false],[0,53,false]]){
    const [s,h,e]=duel('vanguard',dx,dy); e.dummy=true;
    if(stage>1) h.combo={stage,left:.3};
    assert.ok(B.act(s,'attack')); tick(s,29);
    assert.equal(e.maxHp-e.hp,hit?h.profile.attacks[stage-1].shape.damage:0,JSON.stringify({stage,dx,dy}));
  }
});

test('light punches remain short, with a real front-facing range limit', () => {
  for (const [i, reach] of [85,89,82,87,84].entries()) for (const delta of [-3,1]) {
    const d=reach+delta, angle=.95;
    const [s,h,e]=duel('vanguard', Math.cos(angle)*d, Math.sin(angle)*d);
    e.dummy=true; h.combo={stage:i+1,left:.3};
    assert.ok(B.act(s,'attack')); tick(s,29);
    assert.equal(e.maxHp-e.hp, delta<0?h.profile.attacks[i].shape.damage:0);
  }
});
test('K hits rear and sides and knocks every in-range hostile outward once, excluding allies, walls and distant foes', () => {
  const s=B.create({mode:'commander',player:'iron'}); const [h,...u]=s.units;
  const offsets=[[58,0],[-58,0],[0,58],[0,-58],[100,0],[0,110]];
  u.forEach((e,i)=>{Object.assign(e,{hp:1500,maxHp:1500,x:h.x+offsets[i][0],y:h.y+offsets[i][1]});locked(e);});
  u[5].side=h.side;
  const wall={...u[0],index:s.units.length,x:h.x+57,y:h.y+30,structure:true}; s.units.push(wall);
  B.begin(s); assert.ok(B.act(s,'skill')); tick(s,42);
  const fx=s.effects.find(f=>f.type==='impact' && f.kind==='skill');
  assert.deepEqual(fx.contacts.map(c=>c.target),[1,2,3,4]);
  for(let i=0;i<4;i++){
    const e=u[i]; assert.equal(e.hp,1240);
    assert.ok(e.knockX*offsets[i][0]+e.knockY*offsets[i][1]>0);
  }
  assert.deepEqual([u[4].hp,u[5].hp,wall.hp],[1500,1500,1500]);
  tick(s,8); assert.equal(u[0].hp,1240);
});

test('the shock cannot pierce the iron coat or hit through frontier fortifications', () => {
  const [s,h,e]=duel('iron'); assert.ok(order(s,e,'iron')); locked(e);
  assert.ok(B.act(s,'skill')); tick(s,42);
  assert.equal(e.maxHp-e.hp,91); assert.deepEqual([e.knockX,e.knockY,e.stagger],[0,0,0]);
  const F=require('./skirmish-frontier.js');
  const field=B.create({mode:'frontier',player:'iron',aiCommander:false});
  const hero=B.player(field); const enemy=field.units.find(u=>u.side==='enemy'&&!u.structure);
  const wall=field.arena.campWalls.find(w=>w.side==='enemy');
  const x=(wall.a.x+wall.b.x)/2, y=(wall.a.y+wall.b.y)/2;
  Object.assign(hero,{x:x-43,y}); Object.assign(enemy,{x:x+43,y,dummy:true});
  assert.equal(F.canFight(hero,enemy,hero),false);
  B.begin(field); locked(enemy); assert.ok(B.act(field,'skill'));
  const hp=enemy.hp; tick(field,46); assert.equal(enemy.hp,hp);
});

test('sixth J is a single directional heavy punch, not the K shock', () => {
  for (const [dx,dy,expect] of [[79,17,true],[50,55,false],[-50,15,false],[0,49,false],[98,0,false]]){
    const [s,h,e]=duel('vanguard',dx,dy); locked(e); h.combo={stage:6,left:.2};
    assert.ok(B.act(s,'attack')); tick(s,43);
    assert.equal(e.hp, e.maxHp);
    assert.equal(h.action.hit, false);
    tick(s,2);
    const fx=s.effects.find(f=>f.type==='impact' && f.source===h.index && f.attackStage===6);
    assert.ok(fx.shape.ironHeavy && fx.shape.type!=='iron_shock');
    assert.equal(e.maxHp-e.hp,expect?231:0); assert.equal(e.knockX>0,expect);
    tick(s,30); assert.equal(e.maxHp-e.hp,expect?231:0);
    assert.deepEqual([h.x,h.y],[640,462]); assert.equal(h.skillCooldown,0);
  }
});
test('J uses distinct full-body contact cels and transfers each recovery into the next windup', () => {
  for(const [file,w,h] of [['atlas',1024,1024],['walk',1024,256],['combo',1024,256],
    ['six-punch',768,768],['punch-transitions',768,768],['coat-punches',768,768]]) {
    const png=readFileSync(__dirname+'/art/iron-general/'+file+'.png');
    assert.equal(png.readUInt32BE(16),w); assert.equal(png.readUInt32BE(20),h);
  }
  const [s,h,e]=duel(); locked(e);
  let previousRecovery = 20;
  for (const [i, contact] of [21, 22, 31, 34, 37, 27].entries()) {
    h.action = { kind: 'attack', attackStage: i + 1, windup: .25, recovery: .25, left: .25, hit: false };
    assert.equal(Art.frame(h, s.time, false, false), previousRecovery);
    h.action.left = .01;
    assert.equal(Art.frame(h, s.time, false, false), contact);
    Object.assign(h.action, { hit: true, left: .25 });
    assert.equal(Art.frame(h, s.time, false, false), contact);
    h.action.left = .01;
    previousRecovery = Art.frame(h, s.time, false, false);
    if (i < 5) assert.notEqual(previousRecovery, 20);
  }
  assert.equal(previousRecovery, 20);
});

test('Iron Coat uses separate alternating full-body cels that carry into the next punch', () => {
  const [s, h] = duel();
  let previousRecovery = 38;
  for (const [i, contact] of [40, 43, 40, 43, 40, 45].entries()) {
    h.action = { kind: 'attack', ironPunch: true, attackStage: i + 1,
      windup: .25, recovery: .25, left: .25, hit: false };
    assert.equal(Art.frame(h, s.time, false, false), previousRecovery);
    h.action.left = .01;
    assert.equal(Art.frame(h, s.time, false, false), contact);
    Object.assign(h.action, { hit: true, left: .25 });
    assert.equal(Art.frame(h, s.time, false, false), contact);
    h.action.left = .01;
    previousRecovery = Art.frame(h, s.time, false, false);
  }
  assert.equal(previousRecovery, 38);
});

test('K and L still use their own windup, contact, armor and hit reaction cels', () => {
  const [s,h,e]=duel(); locked(e);
  assert.ok(B.act(s,'skill'));
  assert.equal(Art.frame(h,s.time,false,false),18); tick(s,42); assert.equal(Art.frame(h,s.time,false,false),19);
  h.action=null; assert.ok(B.act(s,'iron')); assert.equal(Art.frame(h,s.time,false,false),12);
  tick(s,15); assert.equal(Art.frame(h,s.time,false,false),13); tick(s,15); assert.equal(Art.frame(h,s.time,false,false),38);
  h.ironUntil=0; h.reaction={kind:'stagger'}; assert.equal(Art.frame(h,s.time,false,false),15);
});
test('bowmaster piercing K still ignores conventional defenses, but iron stays damage-resistant and immune to knockback', () => {
  const [s,h,e] = duel('bowmaster', 200);
  assert.ok(B.act(s,'iron'));
  assert.ok(order(s,e,'skill'));
  tick(s,67);
  assert.equal(h.maxHp-h.hp,98);
  assert.equal(h.stagger,0);
  assert.deepEqual([h.knockX,h.knockY], [0,0]);
  assert.equal(h.reaction,null);
});

test('vanguard spear parry blocks an armored fighter but cannot stagger or cancel him', () => {
  const [s,h,e] = duel('vanguard');
  s.selected=e.index; assert.ok(B.setSpearGuard(s,true)); s.selected=h.index;
  assert.ok(B.act(s,'iron')); assert.ok(B.act(s,'attack'));
  // Use a held guard on the vanguard rather than relying on default AI decisions for it.
  s.selected=e.index;
  tick(s,23,{spearGuard:true});
  assert.ok(s.effects.some(fx=>fx.contacts?.some(c=>c.parried)));
  assert.equal(h.stagger,0); assert.equal(h.reaction,null); assert.ok(h.action);
  assert.equal(e.hp,e.maxHp);
});
