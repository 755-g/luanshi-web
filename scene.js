(() => {
  'use strict';

  const canvas = document.getElementById('battle-canvas');
  const ctx = canvas.getContext('2d');
  const ui = {
    ally: document.getElementById('ally-count'), enemy: document.getElementById('enemy-count'),
    impacts: document.getElementById('impact-count'), downs: document.getElementById('down-count'),
    state: document.getElementById('battle-state'), status: document.getElementById('status-text'),
    note: document.getElementById('banner-note'), ready: document.getElementById('ready-overlay'),
    result: document.getElementById('result-overlay'), resultTitle: document.getElementById('result-title'),
    sound: document.getElementById('sound-toggle'), hero: document.getElementById('hero-mark')
  };
  const W = 2300, H = 560, reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const engine = globalThis.CavalryBattle;
  let game = engine && typeof engine.create === 'function' ? engine.create() : null;
  let last = performance.now(), raf = 0, dpr = 1, viewW = 1, viewH = 1, noteTimer = 0;
  let keys = new Set(), soundOn = false, audio = null, shake = 0, zoom = 1, zoomTarget = 1;
  let particles = [], lastPhase = '', lastCounts = '', cameraX = 850, dustClock = 0;
  let playerFocusTimer = 0, collisionHold = 0, collisionFocusX = 0;
  const shieldBraceUntil = new Map(), shieldBarUntil = new Map();

  const rand = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const say = (text) => { ui.note.textContent = text; ui.note.classList.add('visible'); clearTimeout(noteTimer); noteTimer = setTimeout(() => ui.note.classList.remove('visible'), 1450); };
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2); viewW = rect.width; viewH = rect.height;
    canvas.width = Math.round(viewW * dpr); canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  new ResizeObserver(resize).observe(canvas);

  function makeAudio() {
    if (audio) return audio;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ac = new AC(), master = ac.createGain(); master.gain.value = .23; master.connect(ac.destination);
    audio = { ac, master }; return audio;
  }
  function sound(kind) {
    if (!soundOn) return;
    const a = makeAudio(); if (!a) return;
    if (a.ac.state === 'suspended') a.ac.resume();
    const now = a.ac.currentTime, osc = a.ac.createOscillator(), gain = a.ac.createGain();
    osc.type = kind === 'impact' ? 'triangle' : 'sine';
    const base = kind === 'impact' ? 78 : kind === 'swing' ? 170 : 62;
    osc.frequency.setValueAtTime(base, now); osc.frequency.exponentialRampToValueAtTime(kind === 'impact' ? 35 : base * .62, now + .16);
    gain.gain.setValueAtTime(kind === 'impact' ? .55 : .2, now); gain.gain.exponentialRampToValueAtTime(.001, now + .2);
    osc.connect(gain); gain.connect(a.master); osc.start(now); osc.stop(now + .21);
  }
  ui.sound.addEventListener('click', () => {
    soundOn = !soundOn; ui.sound.setAttribute('aria-pressed', String(soundOn));
    ui.sound.querySelector('span').textContent = soundOn ? '音效开' : '音效关';
    if (soundOn) { makeAudio()?.ac.resume(); sound('swing'); }
  });

  function sky() {
    ctx.fillStyle='#35313a';ctx.fillRect(0,-300,W,300);
    const g = ctx.createLinearGradient(0, 0, 0, H+200);
    g.addColorStop(0, '#35313a'); g.addColorStop(.30, '#805348'); g.addColorStop(.54, '#cb8050'); g.addColorStop(1, '#e0a35d');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H+200);
    const sun = ctx.createRadialGradient(1690, 177, 9, 1690, 177, 225);
    sun.addColorStop(0, '#ffe2a6a8'); sun.addColorStop(.18, '#f7b86c55'); sun.addColorStop(1, '#e89c4a00');
    ctx.fillStyle = sun; ctx.fillRect(1350, 0, 680, 400);
    ctx.fillStyle = '#f2c481'; ctx.beginPath(); ctx.arc(1690, 177, 48, 0, Math.PI * 2); ctx.fill();
    for (let layer = 0; layer < 4; layer++) {
      const yBase = 268 + layer * 35, amp = 40 + layer * 6, spacing = 190 + layer * 35;
      ctx.beginPath(); ctx.moveTo(0, H+200);
      for (let x = 0; x <= W + spacing; x += spacing / 2) {
        const y = yBase - rand(x * .02 + layer * 40) * amp;
        ctx.lineTo(x, y); ctx.lineTo(x + spacing / 4, y - amp * (.45 + rand(x + layer) * .25));
      }
      ctx.lineTo(W, H+200); ctx.closePath(); ctx.fillStyle = ['#54434a','#4c4140','#59413a','#6b4839'][layer]; ctx.globalAlpha = [.45,.58,.78,.85][layer]; ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#342b27'; ctx.fillRect(0, 318, W, H+200-318);
    ctx.fillStyle = '#47342c'; ctx.beginPath(); ctx.moveTo(0, 337); ctx.quadraticCurveTo(600, 303, 1230, 340); ctx.quadraticCurveTo(1800, 365, 2300, 325); ctx.lineTo(W,H+200); ctx.lineTo(0,H+200); ctx.fill();
    ctx.fillStyle = '#72563b';ctx.globalAlpha=.46;ctx.beginPath();ctx.moveTo(0,372);ctx.quadraticCurveTo(500,343,1050,384);ctx.quadraticCurveTo(1730,418,2300,369);ctx.lineTo(W,H+200);ctx.lineTo(0,H+200);ctx.fill();ctx.globalAlpha=1;
    ctx.fillStyle = '#877049'; ctx.globalAlpha = .47;
    for (let i = 0; i < 130; i++) { const x = i * 19, y = 424 + rand(i + 7) * 118; ctx.fillRect(x, y, 7 + rand(i) * 15, 1 + rand(i + 12) * 3); }
    ctx.globalAlpha = 1;
    // distant camp silhouettes
    for (let i = 0; i < 25; i++) {
      const x = 60 + i * 95 + rand(i) * 18, y = 370 + rand(i + 12) * 34;
      ctx.fillStyle = i % 2 ? '#292421' : '#322620'; ctx.beginPath(); ctx.moveTo(x, y + 31); ctx.lineTo(x + 21, y); ctx.lineTo(x + 44, y + 31); ctx.fill();
      ctx.fillRect(x + 19, y - 21, 2, 53);
      ctx.fillStyle = i % 3 ? '#ae513e' : '#7ca58d'; ctx.beginPath(); ctx.moveTo(x + 21, y - 18); ctx.lineTo(x + 42, y - 11); ctx.lineTo(x + 21, y - 5); ctx.fill();
    }
  }

  function drawFlag(x, y, color, phase, s=1) {
    ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
    ctx.strokeStyle='#372b23'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(0,-56); ctx.stroke();
    ctx.fillStyle=color; ctx.beginPath(); ctx.moveTo(1,-55); ctx.quadraticCurveTo(16,-51+Math.sin(phase)*3,33,-46); ctx.lineTo(26,-34); ctx.lineTo(2,-40); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function soldier(x, y, team, kind, scale, phase, hero=false, facing=1, braced=false) {
    const ally = team === 'ally', cloth = ally ? '#60ae91' : '#bd5145', dark = ally ? '#244c43' : '#542d2b';
    const sway = Math.sin(phase) * 2.2, stride = Math.sin(phase * 1.7) * 5, pony = kind === 'cavalry' || hero;
    ctx.save(); ctx.translate(x,y); ctx.scale(facing<0?-scale:scale,scale);
    if (pony) {
      const run = Math.sin(phase) * 2;
      ctx.fillStyle='#211d1a'; ctx.beginPath(); ctx.ellipse(0,5,31,8,0,0,Math.PI*2); ctx.fill(); ctx.globalAlpha=.16;ctx.fillStyle='#edcf9a';ctx.fill();ctx.globalAlpha=1;
      ctx.fillStyle=ally?'#674b39':'#50372e';
      ctx.beginPath();ctx.moveTo(-24,-19);ctx.quadraticCurveTo(-20,-32,-5,-31);ctx.lineTo(13,-27);ctx.lineTo(25,-35);ctx.lineTo(31,-34);ctx.lineTo(28,-25);ctx.lineTo(17,-20);ctx.lineTo(14,-10);ctx.lineTo(-10,-8);ctx.lineTo(-23,-12);ctx.closePath();ctx.fill();
      ctx.fillStyle=ally?'#896344':'#704c3a';ctx.beginPath();ctx.ellipse(-4,-22,12,7,-.08,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#c7a673';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(-14,-28);ctx.quadraticCurveTo(1,-23,15,-27);ctx.stroke();ctx.beginPath();ctx.moveTo(-9,-11);ctx.lineTo(11,-11);ctx.stroke();
      ctx.fillStyle=ally?'#856245':'#704139';ctx.beginPath();ctx.moveTo(16,-28);ctx.lineTo(22,-42);ctx.lineTo(29,-47);ctx.lineTo(34,-43);ctx.lineTo(29,-35);ctx.lineTo(26,-25);ctx.closePath();ctx.fill();
      ctx.fillStyle=ally?'#a27a53':'#8b5947';ctx.beginPath();ctx.moveTo(25,-43);ctx.lineTo(28,-51);ctx.lineTo(31,-45);ctx.closePath();ctx.fill();
      ctx.fillStyle='#201d1a';ctx.beginPath();ctx.arc(29,-41,1.4,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#d0aa71';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(28,-35);ctx.quadraticCurveTo(18,-30,14,-27);ctx.stroke();
      ctx.fillStyle='#2a211d';ctx.beginPath();ctx.moveTo(19,-39);ctx.lineTo(12,-49);ctx.lineTo(20,-44);ctx.lineTo(26,-50);ctx.lineTo(26,-41);ctx.quadraticCurveTo(14,-37,9,-28);ctx.lineTo(5,-32);ctx.closePath();ctx.fill();
      ctx.strokeStyle='#241d19';ctx.lineWidth=3;ctx.lineCap='round';
      const legs=[[-12,-10,-16,1,-20+stride,-2],[-5,-9,-3,0,1-stride,-2],[8,-10,13,1,17+stride,-1],[15,-11,18,0,13-stride,-2]];
      for(const l of legs){ctx.beginPath();ctx.moveTo(l[0],l[1]);ctx.lineTo(l[2],l[3]+run);ctx.lineTo(l[4],l[5]);ctx.stroke();}
      ctx.strokeStyle='#3b2b24';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-22,-26);ctx.quadraticCurveTo(-34,-20,-37,-15);ctx.stroke();
      ctx.fillStyle='#d5b87a';ctx.fillRect(-10,-29,2,19);
    } else {
      ctx.strokeStyle='#2b2521';ctx.lineWidth=4;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(-4,-11);ctx.lineTo(-6+stride,-2);ctx.lineTo(-8-stride,0);ctx.moveTo(4,-11);ctx.lineTo(6-stride,-2);ctx.lineTo(9+stride,0);ctx.stroke();
      ctx.fillStyle=dark;ctx.fillRect(-9,-28,18,19);ctx.fillStyle=cloth;ctx.beginPath();ctx.moveTo(-9,-28);ctx.lineTo(-14,-8);ctx.lineTo(0,-12);ctx.lineTo(10,-8);ctx.lineTo(8,-28);ctx.fill();
      if(kind==='shield'){
        ctx.save();ctx.translate(12,braced?-26:-22);ctx.rotate(braced?-.22:-.07);
        ctx.fillStyle=ally?'#aa9569':'#965649';ctx.strokeStyle='#dfc58f';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(-4,-10);ctx.quadraticCurveTo(0,-13,5,-10);ctx.lineTo(6,7);ctx.quadraticCurveTo(1,13,-4,8);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.strokeStyle=ally?'#66573f':'#67352e';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(1,-9);ctx.lineTo(1,8);ctx.stroke();
        ctx.fillStyle='#e1c88e';ctx.beginPath();ctx.arc(1,-1,1.6,0,Math.PI*2);ctx.fill();ctx.restore();
      }
      if(kind==='archer'){ctx.strokeStyle='#d7bd8a';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(12,-21,7,-1.2,1.2);ctx.stroke();}
      ctx.fillStyle='#c8a77c';ctx.beginPath();ctx.arc(0,-34+sway*.12,5,0,Math.PI*2);ctx.fill();ctx.fillStyle=dark;ctx.fillRect(-5,-39+sway*.12,10,4);
      ctx.strokeStyle='#b99c6d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(9,-29);ctx.lineTo(14,-47);ctx.stroke();
    }
    if(pony){
      ctx.fillStyle=ally?'#d8c49a':'#d3b2a1';ctx.beginPath();ctx.arc(4,-51,5,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=dark;ctx.beginPath();ctx.moveTo(0,-55);ctx.quadraticCurveTo(-11,-59,-9,-43);ctx.lineTo(-6,-37);ctx.lineTo(-1,-43);ctx.lineTo(5,-53);ctx.fill();
      ctx.strokeStyle=hero?'#e9cf92':'#ac9268';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(5,-50);ctx.lineTo(20,-67);ctx.stroke();
      ctx.strokeStyle=hero?'#e7d7b0':'#332b25';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(20,-67);ctx.lineTo(22,-93);ctx.stroke();
      if(hero){ctx.fillStyle='#e1c982';ctx.beginPath();ctx.moveTo(-8,-50);ctx.quadraticCurveTo(-28,-55,-35,-43);ctx.lineTo(-22,-42);ctx.lineTo(-33,-34);ctx.quadraticCurveTo(-14,-36,-5,-45);ctx.fill();}
    }
    ctx.restore();
  }

  const previewUnits = [];
  if (!game) {
    for (let i = 0; i < 44; i++) {
      const row = i % 11, rank = Math.floor(i / 11);
      previewUnits.push({id:i,team:'ally',kind:i===21?'hero':i%4===0?'cavalry':i%4===1?'shield':i%4===2?'archer':'infantry',x:350+rank*55+row*24,y:365+row*12+rand(i)*3,facing:1,mode:'idle'});
      previewUnits.push({id:i+100,team:'enemy',kind:i%3===0?'cavalry':i%3===1?'shield':'infantry',x:1900-rank*55-row*24,y:365+row*12+rand(i+55)*3,facing:-1,mode:'idle'});
    }
  }
  function units() { return game?.units || previewUnits; }
  function groundY(y) { return 385 + (Math.max(60,Math.min(510,y))-60) / 450 * 155; }
  function worldTransform() {
    const baseScale=viewH/H, scale=baseScale*zoom;
    const ox=viewW/2-cameraX*scale;
    const anchorY=groundY(480);
    const oy=anchorY*(baseScale-scale);
    return {scale,ox,oy};
  }
  function drawWorld() {
    const t=worldTransform(); ctx.save(); ctx.translate(t.ox,t.oy);ctx.scale(t.scale,t.scale);
    sky();
    const u=units();
    const flagTime=reducedMotion?0:(game?.time||0);
    for(let i=0;i<9;i++){const x=115+i*252;drawFlag(x,394,'#a74b3b',flagTime,.7);}
    for(let i=0;i<9;i++){const x=210+i*245;drawFlag(x,406,'#6ca88b',flagTime,.85);}
    const visible=u.slice().sort((a,b)=>a.y-b.y), healthBars=[];
    for(const a of visible){
      const depth=.76+Math.max(0,Math.min(1,(a.y-60)/450))*.4;
      const sc=((a.kind==='hero'||a.kind==='cavalry') ? .68 : .78)*depth;
      const phase=reducedMotion?0:(game?.time||0)*7+a.id*.73;
      const py=groundY(a.y);
      if(a.dead){ctx.save();ctx.translate(a.x,py-2);ctx.rotate((a.facing||1)*-.17);ctx.fillStyle=a.team==='ally'?'#346b59':'#773932';ctx.fillRect(-10*depth,-4*depth,20*depth,5*depth);ctx.restore();continue;}
      if(a.mode==='charge'&&Math.abs(a.vx||0)>80){
        ctx.globalAlpha=.28;ctx.fillStyle=a.team==='ally'?'#83e0bc':'#f08a69';ctx.beginPath();ctx.ellipse(a.x-(a.facing||1)*37,py-3,25*depth,5*depth,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
      }
      const type=a.kind==='hero'?'cavalry':a.kind;
      soldier(a.x,py,a.team,type,sc,phase,a.kind==='hero',a.facing||1,(shieldBraceUntil.get(a.id)||0)>(game?.time||0));
      const barUntil=shieldBarUntil.get(a.id)||0;
      if(a.kind==='shield'&&game&&!a.dead&&barUntil>game.time)healthBars.push({unit:a,x:a.x,y:py-47*sc,width:36*depth,height:4.5*depth});
      if(a.kind==='hero'){
        ctx.strokeStyle='#f3d78e';ctx.globalAlpha=.6+.3*Math.sin(phase*2);ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(a.x,py-42*sc,13*sc,Math.PI*1.12,Math.PI*1.88);ctx.stroke();ctx.globalAlpha=1;
      }
    }
    for(const p of particles){ctx.globalAlpha=Math.max(0,p.life/p.max);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,groundY(p.y),p.size*(p.life/p.max),0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
    for(const item of healthBars){
      const ratio=Math.max(0,Math.min(1,item.unit.hp/item.unit.maxHp)),x=item.x-item.width/2,y=item.y;
      ctx.globalAlpha=1;ctx.fillStyle='#171310';ctx.fillRect(x-1.5,y-1.5,item.width+3,item.height+3);
      ctx.fillStyle='#4c2420';ctx.fillRect(x,y,item.width,item.height);
      ctx.fillStyle=ratio>.62?'#e1bd75':ratio>.3?'#e08a55':'#d65d4d';
      ctx.fillRect(x,y,Math.max(0,item.width*ratio),item.height);
    }
    ctx.restore();
  }

  function emit(type,e={}) {
    if(type==='impact'||type==='block'){
      shake=reducedMotion?0:.28; sound('impact');
      collisionFocusX=e.x||cameraX;collisionHold=Math.max(collisionHold,1.25);
      if(type==='block'&&game){
        const shield=game.units.find(u=>u.id===e.targetId&&u.kind==='shield'&&!u.dead);
        if(shield){shieldBraceUntil.set(shield.id,game.time+.9);shieldBarUntil.set(shield.id,game.time+1.6);}
      }
      for(let i=0;i<22;i++)particles.push({x:(e.x||W/2)+(rand(i+performance.now())-.5)*100,y:(e.y||350)+rand(i+7)*25,life:.4+rand(i+performance.now())*.55,max:.9,size:4+rand(i+9)*10,color:i%2?'#e5c17f':'#d78453'});
    } else if(type==='swing')sound('swing');
    else if(type==='charge')say('青玉军 · 全军冲锋');
    else if(type==='rally')say('号令回旗 · 重整阵势');
    else if(type==='fall'){
      const ally=e.team==='ally';
      if(!ally) for(let i=0;i<12;i++)particles.push({x:(e.x||0)+(rand(i+performance.now())-.5)*30,y:(e.y||350)+rand(i)*22,life:.6,max:.6,size:3+rand(i+9)*6,color:'#8d6950'});
    }
  }
  function updateUI() {
    const u=units(), alive=u.filter(a=>!a.dead);
    const ac=alive.filter(a=>a.team==='ally').length, ec=alive.filter(a=>a.team==='enemy').length;
    const counts=`${ac}/${ec}`;
    if(counts!==lastCounts){ui.ally.textContent=ac;ui.enemy.textContent=ec;lastCounts=counts;}
    if(game){
      ui.impacts.textContent=game.stats?.impacts??0;ui.downs.textContent=game.stats?.enemyDown??0;
      const phase=game.phase||'ready';
      ui.state.textContent=phase==='ready'?'列阵待发':phase==='fighting'?'两军交锋':phase==='victory'?'此战告捷':'阵势溃散';
      ui.status.textContent=phase==='fighting'?'交战中 · 可发军令':phase==='ready'?'战阵待命':phase==='victory'?'凯旋归营':'战败收兵';
      ui.ready.classList.toggle('hidden',phase!=='ready');
      if(phase==='victory'||phase==='defeat'){
        ui.result.hidden=false;ui.resultTitle.textContent=phase==='victory'?'得胜':'惜败';
      }
      if(phase!==lastPhase&&phase==='fighting')say('两军接阵 · 破阵！');
      lastPhase=phase;
      const h=game.hero;if(h){const tr=worldTransform();ui.hero.style.left=`${tr.ox+h.x*tr.scale}px`;ui.hero.style.bottom=`${viewH-(tr.oy+groundY(h.y)*tr.scale)+6}px`;}
    } else {
      ui.ally.textContent='—';ui.enemy.textContent='—';ui.status.textContent='等待 ./battle.js 引擎';
    }
  }
  function frame(now) {
    const dt=Math.min(.05,(now-last)/1000);last=now;
    if(game&&typeof engine.step==='function'&&game.phase!=='victory'&&game.phase!=='defeat'){
      const dx=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
      const dy=(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0);
      engine.step(game,dt,{x:dx,y:dy});
      for(const e of (game.events||[]))emit(e.type,e);
      const hero=game.hero, cavalry=game.units.filter(u=>u.team==='ally'&&u.kind==='cavalry'&&!u.dead);
      const front=cavalry.length?cavalry.reduce((a,b)=>b.x>a.x?b:a):hero;
      const shields=game.units.filter(u=>u.team==='enemy'&&u.kind==='shield'&&!u.dead);
      const enemyLine=shields.length?shields.reduce((a,b)=>b.x<a.x?b:a):game.units.filter(u=>u.team==='enemy'&&!u.dead).reduce((a,b)=>b.x<a.x?b:a,game.units[0]);
      const moving=Boolean(dx||dy);
      if(moving)playerFocusTimer=1.8;else playerFocusTimer=Math.max(0,playerFocusTimer-dt);
      collisionHold=Math.max(0,collisionHold-dt);
      const attacking=game.order==='charge';
      const baseWorldWidth=viewW/Math.max(.01,viewH/H);
      const allyBirths=game.units.filter(u=>u.team==='ally').map(u=>u._birthX??u.x);
      const enemyBirths=game.units.filter(u=>u.team==='enemy').map(u=>u._birthX??u.x);
      const openingMin=allyBirths.length?Math.min(...allyBirths):160;
      const openingMax=enemyBirths.length?Math.max(...enemyBirths):1548;
      const openingCenter=(openingMin+openingMax)/2;
      const openingZoom=Math.min(1,baseWorldWidth/(openingMax-openingMin+150));
      let focusMin=front?.x??hero.x, focusMax=enemyLine?.x??front?.x??hero.x;
      let targetX=attacking?(focusMin+focusMax)/2:openingCenter;
      let targetZoom=attacking?Math.min(1.45,baseWorldWidth/(Math.abs(focusMax-focusMin)+220)):openingZoom;
      if(playerFocusTimer>0){
        if(attacking){focusMin=Math.min(focusMin,hero.x);focusMax=Math.max(focusMax,hero.x);targetX=(focusMin+focusMax)/2;targetZoom=Math.min(1.45,baseWorldWidth/(focusMax-focusMin+220));}
        else {targetX=hero.x+(hero.facing||1)*120;targetZoom=Math.min(1.1,baseWorldWidth/760);}
      }
      if(collisionHold>0&&playerFocusTimer<=0){targetX=collisionFocusX;targetZoom=Math.min(1.45,baseWorldWidth/720);}
      if(game.order==='rally'&&playerFocusTimer<=0){targetX=openingCenter;targetZoom=openingZoom;}
      targetZoom=Math.max(baseWorldWidth/W,targetZoom);
      zoomTarget=reducedMotion?Math.min(targetZoom,1.1):targetZoom;
      const renderedZoom=reducedMotion?zoomTarget:Math.min(zoom,zoomTarget);
      const halfView=viewW/(2*Math.max(.01,viewH/H*renderedZoom));
      targetX=Math.max(halfView,Math.min(W-halfView,targetX));
      const follow=reducedMotion?1:1-Math.exp(-dt*4.2);
      cameraX+=(targetX-cameraX)*follow;
      if(reducedMotion)zoom=zoomTarget;
      dustClock-=dt;
      if(dustClock<=0&&!reducedMotion){
        dustClock=.055;
        for(const u of game.units){if(!u.dead&&u.kind==='cavalry'&&u.mode==='charge'&&Math.abs(u.vx||0)>90){
          for(let n=0;n<2;n++)particles.push({x:u.x-(u.facing||1)*(28+n*12)+(Math.random()-.5)*15,y:u.y+(Math.random()-.5)*18,life:.35+Math.random()*.35,max:.7,size:5+Math.random()*9,color:u.team==='ally'?'#96b98d':'#c77e63'});
        }}
        if(particles.length>260)particles.splice(0,particles.length-260);
      }
    }
    for(const p of particles)p.life-=dt;particles=particles.filter(p=>p.life>0);
    if(!reducedMotion){shake=Math.max(0,shake-dt);zoom+=(zoomTarget-zoom)*Math.min(1,dt*2.1);}
    ctx.clearRect(0,0,viewW,viewH);ctx.save();
    if(shake>0&&!reducedMotion)ctx.translate((Math.random()-.5)*shake*13,(Math.random()-.5)*shake*8);
    drawWorld();ctx.restore();updateUI();raf=requestAnimationFrame(frame);
  }

  function command(type) {
    if(!game||!engine)return;
    const result=type==='charge'?engine.order(game,'charge'):engine.order(game,'rally');
    if(result!==false){if(game.phase==='ready')ui.ready.classList.add('hidden');}
  }
  function action(type) { if(!game||!engine)return; if(type==='attack')engine.attack(game);else engine.dash(game); }
  function restart() {
    if(!engine||typeof engine.create!=='function'){say('战斗引擎尚未载入');return;}
    game=engine.create();particles=[];shieldBraceUntil.clear();shieldBarUntil.clear();lastPhase='';lastCounts='';collisionHold=0;playerFocusTimer=0;ui.result.hidden=true;ui.ready.classList.remove('hidden');zoomTarget=1;say('旌旗再立 · 整军待发');
  }
  document.getElementById('charge-button').addEventListener('click',()=>command('charge'));
  document.getElementById('rally-button').addEventListener('click',()=>command('rally'));
  document.getElementById('restart-button').addEventListener('click',restart);
  document.getElementById('restart-icon').addEventListener('click',restart);
  const blockKeys=new Set([' ','arrowup','arrowdown','arrowleft','arrowright']);
  const modeMenu=document.querySelector('.game-menu');
  modeMenu.addEventListener('toggle',()=>{if(modeMenu.open)keys.clear();});
  addEventListener('keydown',e=>{
    if(modeMenu.open||e.target.closest?.('.game-menu'))return;
    const k=e.key.toLowerCase();if(blockKeys.has(k))e.preventDefault();
    keys.add(k);
    if(e.repeat)return;
    if(k===' ')command('charge');else if(k==='r')command('rally');else if(k==='j')action('attack');else if(k==='k')action('dash');
  },{passive:false});
  addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  addEventListener('blur',()=>keys.clear());
  resize();raf=requestAnimationFrame(frame);
})();
