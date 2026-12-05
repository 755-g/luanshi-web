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
test('L cannot cleanse an existing hit reaction or real grab; non-armored victims can be thrown', () => {
  const [s,h,e] = duel('iron');
  h.stagger=.2; assert.equal(B.act(s,'iron'),false); h.stagger=0;
  h.reaction={kind:'recoil',left:.1,duration:.1}; assert.equal(B.act(s,'iron'),false); h.reaction=null;
  assert.ok(order(s,e,'skill')); tick(s,34);
  assert.equal(e.action.grabbed,h.index); assert.ok(B.grabHeight(s,h)>0);
  assert.equal(B.act(s,'iron'),false); assert.equal(B.act(s,'attack'),false);
  const startX=h.x; tick(s,12,{x:-1}); assert.equal(h.x,startX);
  tick(s,25); assert.equal(h.maxHp-h.hp,295); assert.ok(h.stagger>0);
  assert.equal(B.grabHeight(s,h),0);
});
test('already-active iron resists a grab; protected victim can walk clear before the slam', () => {
  for (const retreat of [false,true]) {
    const [s,h,e] = duel('iron');
    B.act(s,'iron'); assert.ok(order(s,e,'skill'));
    tick(s,28); assert.equal(e.action.contactId,h.index); assert.equal(e.action.grabbed,undefined);
    tick(s,45,retreat?{x:-1}:{});
    assert.equal(h.maxHp-h.hp,retreat?0:Math.round(295*.35)); assert.equal(h.stagger,0); assert.equal(h.reaction,null);
  }
});
test('K selects only nearest valid frontal foe; no lunge, rear/lateral/beyond reach miss',()=>{
  for (const [dx,dy,hit] of [[55,0,true],[-55,0,false],[81,0,false],[47,38,false]]) {
    const [s,h,e]=duel('vanguard',dx,dy); e.dummy=true;
    assert.ok(B.act(s,'skill')); tick(s,75);
    assert.equal(h.x,640); assert.equal(h.y,462); assert.equal(e.maxHp-e.hp,hit?295:0);
  }
  const s=B.create({mode:'commander',player:'iron'}),[h,...others]=s.units;
  others.forEach((e,i)=>Object.assign(e,{x:h.x+[73,53,60,150,200,240][i],y:h.y,dummy:true,hp:2000,maxHp:2000}));
  B.begin(s); B.act(s,'skill'); tick(s,76);
  assert.deepEqual(others.map(e=>2000-e.hp),[0,295,0,0,0,0]);
});
test('interrupting attacker before slam immediately releases the victim with no phantom damage',()=>{
  const [s,h,e]=duel(); locked(e);
  B.act(s,'skill'); tick(s,30); assert.ok(B.grabHeight(s,e)>0);
  h.action=null; tick(s,1); assert.equal(B.grabHeight(s,e),0); assert.equal(e.grabbedBy,undefined);
  tick(s,50); assert.equal(e.maxHp,e.hp);
});
test('short shoulder contact earns second punch; a whiff costs time and does not grant the finisher',()=>{
  for (const [dx,hit] of [[55,true],[95,false]]) {
    const [s,h,e]=duel('vanguard',dx); e.dummy=true;
    B.act(s,'attack'); tick(s,24);
    assert.equal(e.maxHp-e.hp,hit?102:0); assert.equal(h.combo?.stage,hit?2:undefined);
    if(hit){ tick(s,19); assert.ok(B.act(s,'attack')); tick(s,34); assert.equal(e.maxHp-e.hp,264); }
    else assert.ok(h.action.left>.25);
  }
});
test('source sheets contain full, fixed-grid images; combat pose selector distinguishes catch / lift / slam / iron / hurt',()=>{
  for(const [file,w,h] of [['atlas',1024,1024],['walk',1024,256]]) {
    const png=readFileSync(__dirname+'/art/iron-general/'+file+'.png');
    assert.equal(png.readUInt32BE(16),w);assert.equal(png.readUInt32BE(20),h);
  }
  const [s,h,e]=duel(); locked(e); B.act(s,'skill');
  assert.equal(Art.frame(h,s.time,false,false),8); tick(s,15); assert.equal(Art.frame(h,s.time,false,false),9);
  tick(s,20); assert.equal(Art.frame(h,s.time,false,false),10); tick(s,36); assert.equal(Art.frame(h,s.time,false,false),11);
  h.action=null; B.act(s,'iron'); assert.equal(Art.frame(h,s.time,false,false),12);
  tick(s,15); assert.equal(Art.frame(h,s.time,false,false),13); tick(s,15); assert.equal(Art.frame(h,s.time,false,false),14);
  h.ironUntil=0;h.reaction={kind:'stagger'};assert.equal(Art.frame(h,s.time,false,false),15);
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
