"use strict";
(() => {
const $=id=>document.getElementById(id);
const path=name=>window.ASSETS?.[name] || "assets/"+name;
const canvas=$("world"),ctx=canvas.getContext("2d"),box=$("gridBox"),grid=$("grid");
const art={}; const all=[...HEROES,...FOES];
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)), mix=(a,b,t)=>a+(b-a)*t;
let W=1,HH=1,cw=1,ch=1,dpr=1;
let g=null,selected=-1,hover=null,paused=true,last=performance.now(),rate=1,screen="menu",serial=0,toastTimer,announceTimer,drag=null,suppressDragClick=false;
let audioEnabled=true,ac=null,music=null;
let best=0;try{best=Number(localStorage.getItem("fairytale-world-best")||0);audioEnabled=localStorage.getItem("fairytale-world-mute")!=="1"}catch{}
const CONFIG={normal:{hp:1,count:1,speed:1},easy:{hp:.78,count:.82,speed:.86},hard:{hp:1.25,count:1.2,speed:1.12}};
const INITIAL=DATA.deck.slice(0,4);
const crystalPath=path("crystal.webp");
$("fieldBg").style.backgroundImage="url('"+path("field.webp")+"')";
$("fieldBg").style.setProperty("--field","url('"+path("field.webp")+"')");
$("game").style.setProperty("--field","url('"+path("field.webp")+"')");
for(const a of all){art[a.id]=[0,1,2].map(n=>{let i=new Image();i.src=path(a.id+"-"+n+".webp");return i})}
const crystalImg=new Image();crystalImg.src=crystalPath;
let cells=[];
for(let r=0;r<5;r++)for(let c=0;c<9;c++){
 const el=document.createElement("button");el.type="button";el.className="cell";el.dataset.r=r;el.dataset.c=c;el.setAttribute("aria-label",`第 ${r+1} 行第 ${c+1} 格`);
 el.addEventListener("click",()=>tap(r,c));el.addEventListener("pointerenter",()=>{hover={r,c};updateGrid()});cells.push(el);grid.append(el)
}
grid.addEventListener("pointerleave",()=>{hover=null;updateGrid()});
function resize(){const r=box.getBoundingClientRect();W=Math.max(1,r.width);HH=Math.max(1,r.height);cw=W/9;ch=HH/5;dpr=Math.min(3,window.devicePixelRatio||1);canvas.width=Math.round(W*dpr);canvas.height=Math.round(HH*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high"}
new ResizeObserver(resize).observe(box);resize();
function sound(k){
 if(!audioEnabled)return;try{
 if(!ac)ac=new(window.AudioContext||window.webkitAudioContext)();if(ac.state==="suspended")ac.resume().catch(()=>{});
 const t=ac.currentTime;const presets={deploy:[540,900,.14,.07,"sine"],archer:[760,280,.16,.045,"sine"],guard:[220,70,.15,.06,"triangle"],cannon:[130,38,.36,.09,"triangle"],mage:[440,980,.28,.045,"sine"],chef:[660,1250,.2,.045,"sine"],laser:[920,100,.35,.045,"sawtooth"],witch:[360,850,.25,.04,"sine"],boss:[110,42,.43,.09,"triangle"],hit:[180,85,.1,.025,"triangle"],level:[560,1160,.26,.045,"sine"],pickup:[660,1320,.15,.04,"sine"],end:[480,240,.4,.05,"triangle"]};
 const [f,e,len,vol,type]=presets[k]||presets.hit;const o=ac.createOscillator(),a=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(e,t+len);a.gain.setValueAtTime(vol,t);a.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(a);a.connect(ac.destination);o.start(t);o.stop(t+len+.03)
 }catch{}
}
function musicState(){if(!audioEnabled||paused||!g?.active){music?.pause();return}try{if(!music){music=new Audio(path("music.mp3"));music.loop=true;music.volume=.19}music.play().catch(()=>{})}catch{}}
$("sound").textContent=audioEnabled?"♫":"♩";
$("sound").addEventListener("click",()=>{audioEnabled=!audioEnabled;$("sound").textContent=audioEnabled?"♫":"♩";$("sound").ariaPressed=String(audioEnabled);try{localStorage.setItem("fairytale-world-mute",audioEnabled?"0":"1")}catch{}musicState();if(audioEnabled)sound("deploy")});
function notice(msg){$("announcement").textContent=msg;$("announcement").classList.add("show");clearTimeout(announceTimer);announceTimer=setTimeout(()=>$("announcement").classList.remove("show"),2500)}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),1900)}
function show(markup,which){cancelDrag();screen=which;paused=true;$("modalPanel").innerHTML=markup;$("modal").hidden=false;$("pause").textContent="▶";musicState()}
function close(){screen="battle";paused=false;$("modal").hidden=true;$("pause").textContent="Ⅱ";last=performance.now();musicState()}
function startMenu(){
 if(g)g.active=false;g=null;selected=-1;hover=null;renderHand();updateGrid();hud();
 show(`<div class="sub">FAIRYTALE WORLD</div><h1>童話世界</h1><p>櫻花庭園 · 第一章<br>召喚貓咪軍團，守護家園，擊退末日博士。</p>
 <div class="setting"><label>難度 <select id="difficulty"><option value="easy">輕鬆</option><option value="normal" selected>普通</option><option value="hard">困難</option></select></label><label>額外晶球 <select id="collectMode"><option value="off" selected>關閉</option><option value="on">手動收集</option></select></label></div>
 <button class="action" data-action="start">開始戰鬥</button><button class="secondary" data-action="guide">角色圖鑑</button><p class="small-note">最高擊殺：${best}　｜　5 波敵人 · 5×9 戰場<br>從左側拖曳卡牌至格子（建議手機橫向遊玩），或點選部署；電腦可按 1–4 選牌。</p>`,"menu")
}
function pauseMenu(){if(!g?.active){startMenu();return}show(`<h2>戰鬥暫停</h2><p>貓咪軍團正在等候你的指令。</p><button class="action" data-action="resume">繼續戰鬥</button><button class="secondary" data-action="guide">角色圖鑑</button><button class="secondary" data-action="restart">重新開始</button><button class="secondary" data-action="home">主選單</button>`,"pause")}
function guide(){
 const listing=(title,items,isCat)=>`<h2>${title}</h2><div class="roster">${items.map(d=>`<div class="unit-guide"><img src="${path(d.id+"-0.webp")}" alt=""><div><b>${d.name}${isCat?" · "+d.cost+" 能量":""}</b><small>${isCat?"射程 "+(d.range||"支援")+(d.range?" 格 · ":" · "):""}${d.desc}</small></div></div>`).join("")}</div>`;
 show(listing("貓咪軍團",HEROES,true)+listing("殭屍軍團",FOES,false)+`<p>起始 20 能量，每 5 秒回復 10。每位伙頭兵每 5 秒額外回復 10。部署一張手牌後自動補一張，擊殺 3 / 7 / 12 / 19 名敵人升級。法師儲力完成後點擊「全場魔法」。若開啟額外晶球，點擊發光晶球額外收集 5 能量。</p><button class="action" data-action="${g?.active?"resume":"home"}">${g?.active?"返回戰鬥":"返回主選單"}</button>`,"guide")
}
$("modalPanel").addEventListener("click",e=>{const a=e.target.closest("[data-action]")?.dataset.action;if(!a)return;if(a==="start")start($("difficulty").value,$("collectMode").value==="on");if(a==="resume")close();if(a==="home")startMenu();if(a==="guide")guide();if(a==="restart")start(g.difficulty,g.collectMode)});
$("home").onclick=()=>g?.active?pauseMenu():startMenu();
$("pause").onclick=()=>g?.active?(paused?close():pauseMenu()):startMenu();
$("deck").onclick=guide;$("help").onclick=guide;
$("speed").onclick=()=>{rate=rate===1?1.5:rate===1.5?2:1;$("speed").textContent=rate+"×"};
$("full").onclick=async()=>{try{if(document.fullscreenElement){await document.exitFullscreen();return}if(document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen();return}if(document.documentElement.webkitRequestFullscreen){document.documentElement.webkitRequestFullscreen();return}toast("此瀏覽器限制全螢幕，建議橫向遊玩或加入主畫面")}catch{toast("此瀏覽器限制全螢幕，建議橫向遊玩")}};
document.addEventListener("keydown",e=>{if(e.target.tagName==="SELECT")return;if(e.key==="Escape"){if(g?.active)(paused?close():pauseMenu());return}if(paused)return;if(/^[1-4]$/.test(e.key)){e.preventDefault();select(+e.key-1)}if(e.code==="Space"){e.preventDefault();launchUlt()}});
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function start(difficulty="normal",collectMode=false){
 const conf=CONFIG[difficulty]||CONFIG.normal;
 g={active:true,difficulty,conf,collectMode,energy:DATA.energy.initial,energyTick:0,home:100,kills:0,hand:[...INITIAL],deck:[...DATA.deck.slice(4)],discard:[],cats:[],enemies:[],dead:[],corpses:[],shots:[],fx:[],particles:[],pickups:[],clock:0,wave:1,waveTime:0,between:0,schedule:[],totalSpawn:0,spawned:0,bossRevived:false,lastHud:0,pickupTimer:8,score:0,waveClear:false};
 selected=-1;hover=null;rate=1;$("speed").textContent="1×";makeWave(1);renderHand();hud();updateGrid();close();sound("deploy");notice("第 1 波 · 櫻花庭園")
}
function generateWave(w){
 // Timed, progressively harder waves; boss enters last wave after supporting minions.
 const n=Math.max(3,Math.round([6,10,12,15,17][w-1]*g.conf.count)), a=[];
 for(let i=0;i<n;i++){
  let id="zombie";
  if(w>=2&&i%4===2)id="tank";if(w>=3&&i%5===3)id="robot";if(w>=4&&i%6===4)id="witch";
  const lane=w===1?[1,3,2,0,4,1,3][i%7]:((i*2+w+Math.floor(i/5))%5);
  a.push({at:(w===1?2.8:2)+i*(w===1?3.7:w===2?2.9:2.25),id,r:lane})
 }
 if(w===5)a.push({at:Math.max(19,a[a.length-1].at+2),id:"boss",r:2});
 return a
}
function makeWave(w){g.wave=w;g.waveTime=0;g.between=0;g.waveClear=false;g.dead=[];g.schedule=generateWave(w);g.totalSpawn=g.schedule.length;g.spawned=0;g.bossRevived=false;notice(w===5?"最終波 · 末日博士":"第 "+w+" 波");hud()}
function drawCard(){if(!g.deck.length){g.deck=shuffle(g.discard.splice(0));}return g.deck.shift()||"archer"}
function cardMarkup(id,i){const d=H[id];return `<button type="button" class="card" data-i="${i}" aria-label="${d.name}，${d.cost} 能量" title="${d.name} | ${d.desc}" style="--role:${d.color}"><img class="card-art" src="${path(id+"-0.webp")}" alt="" draggable="false"><span class="role">${d.role}</span><span class="cost">🐾 ${d.cost}</span><span class="card-name">${d.name}</span></button>`}
function renderHand(){const ids=g?.hand||INITIAL;$("hand").innerHTML=ids.map(cardMarkup).join("");$("deckCount").textContent=(g?.deck.length??8)+" 張";updateCardState()}
function updateCardState(){const ids=g?.hand||INITIAL;[...$("hand").children].forEach((el,i)=>{el.classList.toggle("selected",selected===i);el.classList.toggle("unaffordable",!!g&&g.energy<H[ids[i]].cost);el.setAttribute("aria-pressed",String(selected===i))});$("refresh").disabled=!g||g.energy<10}
function select(i){if(!g?.active||paused)return;const d=H[g.hand[i]];if(!d)return;if(g.energy<d.cost){toast("能量不足 · 需要 "+d.cost);return}selected=selected===i?-1:i;sound("deploy");updateCardState();updateGrid();$("status").textContent=selected<0?"向右拖曳角色，或點選卡牌再點格子":d.name+" · "+(d.range?("火力 "+d.range+" 格"):"能量支援")+" · 拖曳或點空格部署"}
const dragTip="向右拖曳角色，或點選卡牌再點格子";
function dragCell(e){return document.elementFromPoint(e.clientX,e.clientY)?.closest(".cell")||null}
function movePreview(e,cell){
 const preview=$("dragPreview");preview.style.left=e.clientX+"px";preview.style.top=e.clientY+"px";
 const valid=!!cell&&!catAt(+cell.dataset.r,+cell.dataset.c)&&!enemyAt(+cell.dataset.r,+cell.dataset.c);
 preview.classList.toggle("valid",valid);preview.classList.toggle("blocked",!!cell&&!valid);
 hover=cell?{r:+cell.dataset.r,c:+cell.dataset.c}:null;updateGrid()
}
function cancelDrag(restore=true){
 if(!drag)return;const a=drag;drag=null;$("dragPreview").hidden=true;a.el.classList.remove("dragging");hover=null;
 if(a.moved){suppressDragClick=true;if(restore&&g===a.game){selected=a.previous>=0&&g.energy>=H[g.hand[a.previous]].cost?a.previous:-1;updateCardState();updateGrid();$("status").textContent=selected<0?dragTip:H[g.hand[selected]].name+" · 點空格部署"}}
 updateGrid();
 if(a.el.hasPointerCapture?.(a.id))try{a.el.releasePointerCapture(a.id)}catch{}
}
document.addEventListener("pointerdown",()=>{if(!drag)suppressDragClick=false},true);
document.addEventListener("click",e=>{if(suppressDragClick&&e.detail!==0){suppressDragClick=false;e.preventDefault();e.stopImmediatePropagation()}},true);
$("hand").addEventListener("click",e=>{if(drag?.moved)return;const i=e.target.closest(".card")?.dataset.i;if(i!==undefined)select(+i)});
$("hand").addEventListener("pointerdown",e=>{
 const el=e.target.closest(".card");if(!el||!g?.active||paused||drag||e.isPrimary===false||(e.pointerType==="mouse"&&e.button!==0))return;
 const i=+el.dataset.i;drag={i,card:g.hand[i],game:g,el,previous:selected,x:e.clientX,y:e.clientY,id:e.pointerId,moved:false,allowed:false};
});
document.addEventListener("pointermove",e=>{
 if(!drag||drag.id!==e.pointerId)return;const a=drag;
 if(!a.moved&&Math.hypot(e.clientX-a.x,e.clientY-a.y)>8){
  a.moved=true;a.allowed=g===a.game&&g.active&&!paused&&g.hand[a.i]===a.card&&g.energy>=H[a.card].cost;
  if(!a.allowed){toast("能量不足 · 需要 "+H[a.card].cost);return}
  selected=a.i;a.el.classList.add("dragging");$("dragArt").src=path(a.card+"-0.webp");$("dragPreview").hidden=false;
  try{a.el.setPointerCapture?.(a.id)}catch{}updateCardState();$("status").textContent=H[a.card].name+" · 放手部署於空置格"
 }
 if(a.moved&&a.allowed){e.preventDefault();movePreview(e,dragCell(e))}
},{passive:false});
document.addEventListener("pointerup",e=>{
 if(!drag||drag.id!==e.pointerId)return;const a=drag;
 if(!a.moved){cancelDrag(false);return}
 const cell=a.allowed?dragCell(e):null;
 if(cell&&g===a.game&&g.active&&!paused&&g.hand[a.i]===a.card&&g.energy>=H[a.card].cost){
  const r=+cell.dataset.r,c=+cell.dataset.c;
  if(!catAt(r,c)&&!enemyAt(r,c)){selected=a.i;cancelDrag(false);tap(r,c);return}
  toast("此格已被佔用")
 }
 cancelDrag();
});
document.addEventListener("pointercancel",e=>{if(drag?.id===e.pointerId)cancelDrag()});
$("hand").addEventListener("lostpointercapture",e=>{if(drag?.id===e.pointerId&&drag.moved)cancelDrag()});
window.addEventListener("blur",()=>cancelDrag());
$("refresh").onclick=()=>{if(!g?.active||paused||g.energy<10||drag?.moved)return;g.energy-=10;g.discard.push(...g.hand);g.hand=Array.from({length:4},drawCard);selected=-1;renderHand();updateGrid();hud();toast("已更換四張卡牌")};
const catAt=(r,c)=>g?.cats.find(u=>u.hp>0&&u.r===r&&u.c===c);
const enemyAt=(r,c)=>g?.enemies.some(e=>e.hp>0&&e.r===r&&Math.abs(e.x-c-.5)<.65);
function updateGrid(){for(const cell of cells){const r=+cell.dataset.r,c=+cell.dataset.c,u=catAt(r,c),bad=!!u||enemyAt(r,c);cell.classList.toggle("occupied",!!u);cell.classList.toggle("selectable",selected>=0&&!bad);cell.classList.toggle("invalid",selected>=0&&bad);cell.classList.toggle("drop-target",!!drag?.allowed&&!!hover&&r===hover.r&&c===hover.c);cell.classList.toggle("charge-ready",u?.id==="mage"&&u.charge>=DATA.charge);let inRange=false;if(hover&&selected>=0&&g){let d=H[g.hand[selected]];inRange=r===hover.r&&c>=hover.c&&c<=hover.c+d.range}cell.classList.toggle("range",inRange);cell.setAttribute("aria-label",`第 ${r+1} 行第 ${c+1} 格${u?"，"+u.d.name:""}`)}}
function tap(r,c){
 if(!g?.active||paused)return;
 // Collectibles are separate from resource production; tap the cell that contains one.
 if(g.collectMode&&selected<0){let p=g.pickups.find(p=>p.r===r&&p.c===c);if(p){collect(p);return}}
 const u=catAt(r,c);
 if(selected<0){if(u?.id==="mage"&&u.charge>=DATA.charge){launchUlt(u);return}if(u){toast(u.d.name+"  Lv."+u.level+" · HP "+Math.ceil(u.hp)+"/"+Math.ceil(u.maxHP)+" · 擊殺 "+u.kills+(u.id==="mage"?" · 蓄力 "+Math.floor(100*u.charge/DATA.charge)+"%":""));return}toast("請先選擇卡牌");return}
 const id=g.hand[selected],d=H[id];if(g.energy<d.cost){toast("能量不足");return}
 if(u||enemyAt(r,c)){toast("此格已被佔用");return}
 g.energy-=d.cost;const a={uid:++serial,id,d,r,c,x:c+.5,hp:d.hp,maxHP:d.hp,level:1,kills:0,age:0,cool:.2,hit:0,action:0,actionMax:1,pose:0,charge:0,supplyAt:5,appear:.45,side:"cat",cast:null};
 g.cats.push(a);g.discard.push(id);g.hand[selected]=drawCard();selected=-1;hover=null;ring(a.x,r+.64,"#fff7b2",.65,1.05);spark(a.x,r+.5,"#ffeca1",13);sound("deploy");renderHand();updateGrid();hud();$("status").textContent=d.name+" 已部署 · 可以選擇下一張卡牌"
}
function spawn(id,r,x=8.82,scale=1,revived=false){const d=E[id],hp=d.hp*g.conf.hp*scale,e={uid:++serial,id,d,r,x,hp,maxHP:hp,shield:(d.shield||0)*g.conf.hp,maxShield:(d.shield||0)*g.conf.hp,age:0,cool:.4,hit:0,action:0,actionMax:1,moving:true,walk:0,side:"enemy",teleportAt:9,appear:.35,cast:null,revived,reviveUsed:false};g.enemies.push(e);ring(x,r+.65,id==="boss"?"#e7a2ff":"#b389ee",.5,.65);return e}
function waveTime(dt){
 if(!g.waveClear){g.waveTime+=dt;
 while(g.schedule.length&&g.schedule[0].at<=g.waveTime){let s=g.schedule.shift();spawn(s.id,s.r);g.spawned++}
 if(!g.schedule.length&&!g.enemies.some(e=>e.hp>0)){g.waveClear=true;g.between=3;notice("第 "+g.wave+" 波已守住！")}
 }else{g.between-=dt;if(g.between<=0){if(g.wave>=5){finish(true)}else makeWave(g.wave+1)}}
}
function gainEnergy(amount,x,r){g.energy=Math.min(DATA.energy.cap,g.energy+amount);if(x!==undefined){label(x,r+.25,"+"+amount+" 能量","#b4f8ff");spark(x,r+.4,"#8af6ff",10)}hud();}
function collect(p){let i=g.pickups.indexOf(p);if(i<0)return;g.pickups.splice(i,1);gainEnergy(p.value,p.c+.5,p.r);ring(p.c+.5,p.r+.5,"#fffac2",.45,.7);sound("pickup")}
function pickup(x,r){
 if(!g.collectMode)return;let c=clamp(Math.floor(x),0,8);
 if(g.pickups.some(p=>p.c===c&&p.r===r))return;g.pickups.push({c,r,value:5,life:14,age:0})
}
function tickResources(dt){
 g.energyTick+=dt;while(g.energyTick>=5){g.energyTick-=5;gainEnergy(10);label(0.7,.25,"+10 能量","#b4f8ff")}
 if(g.collectMode){g.pickupTimer-=dt;if(g.pickupTimer<=0){g.pickupTimer=9;pickup(Math.floor(Math.random()*9)+.5,Math.floor(Math.random()*5))}}
 for(const p of g.pickups){p.life-=dt;p.age+=dt}g.pickups=g.pickups.filter(p=>p.life>0)
}
function targetFor(u){const a=g.enemies.filter(e=>e.hp>0&&e.r===u.r&&e.x>=u.x-.32&&e.x-u.x<=u.d.range+.08);a.sort((a,b)=>u.id==="mage"?b.x-a.x:a.x-b.x);return a[0]}
function damageEnemy(e,amount,u){
 if(!e||e.hp<=0)return;let harm=amount*(1-(e.d.armor||0));if(e.shield>0){const n=Math.min(e.shield,harm);e.shield-=n;harm-=n;ring(e.x,e.r+.45,"#d7a6ff",.32,.58);if(e.shield<=0){label(e.x,e.r+.12,"破盾","#ffd1ff");spark(e.x,e.r+.46,"#db8cff",19)}}e.hp-=harm;e.hit=.25;label(e.x,e.r+.16,Math.round(harm)||"盾","#fff1c4");
 if(e.hp<=0){
  e.hp=0;g.kills++;g.score+=Math.round(e.d.hp);if(u){u.kills++;checkLevel(u)}
  if(e.id!=="boss"){g.dead.push({id:e.id,r:e.r,x:e.x,maxHP:e.maxHP,revived:e.revived});if(g.dead.length>60)g.dead.shift()}
  for(const w of g.enemies)if(w.id==="witch"&&w.hp>0&&w!==e){const amt=e.maxHP*.01;w.hp=Math.min(w.maxHP,w.hp+amt);beam(e.x,e.r+.45,w.x,w.r+.43,"#76f5c0",.28,2);label(w.x,w.r+.14,"+"+Math.max(1,Math.round(amt)),"#8dffb7")}
  corpse(e);spark(e.x,e.r+.6,"#d3a5e9",14);if(g.collectMode&&g.kills%3===0)pickup(e.x,e.r);if(e.id==="boss"){notice("末日博士已倒下！");ring(e.x,e.r+.5,"#fff1cc",.8,2.7)}
 }
}
function damageCat(u,n,e){if(!u||u.hp<=0)return;let harm=n*(u.id==="guard"?.75:1);u.hp-=harm;u.hit=.27;label(u.x,u.r+.15,"-"+Math.round(harm),"#ffacaf");if(u.id==="guard")ring(u.x,u.r+.53,"#87dcff",.22,.43);if(u.hp<=0){u.hp=0;corpse(u);spark(u.x,u.r+.55,"#ffce96",12);label(u.x,u.r+.15,"失守","#ffd3cb")}}
function checkLevel(u){while(u.level<5&&u.kills>=DATA.levels[u.level]){u.level++;const before=u.maxHP;u.maxHP=Math.round(u.d.hp*(1+.19*(u.level-1)));u.hp=Math.min(u.maxHP,u.hp+(u.maxHP-before)+u.maxHP*.18);ring(u.x,u.r+.55,"#fff5a0",1,1.2);label(u.x,u.r+.13,"Lv."+u.level+" ↑","#fff48b");spark(u.x,u.r+.5,"#ffda69",23);sound("level")}}
const power=u=>u.d.atk*(1+.22*(u.level-1));
function animateAction(u,duration){u.action=u.actionMax=duration}
function tickCat(u,dt){
 u.age+=dt;u.appear=Math.max(0,u.appear-dt);u.hit=Math.max(0,u.hit-dt);u.action=Math.max(0,u.action-dt);
 if(u.hp<=0)return;
 if(u.id==="chef"){u.supplyAt-=dt;if(u.supplyAt<=.55&&u.action===0){animateAction(u,.68)}if(u.supplyAt<=0){u.supplyAt+=5;gainEnergy(10,u.x,u.r);ring(u.x,u.r+.57,"#ffe084",.68,.9);fx({type:"food",x:u.x,y:u.r+.54,dur:.95});sound("chef")}return}
 if(u.id==="mage"){let before=u.charge;u.charge=Math.min(DATA.charge,u.charge+dt);if(before<DATA.charge&&u.charge>=DATA.charge){ring(u.x,u.r+.51,"#eac1ff",.8,1.2);label(u.x,u.r+.13,"奧義就緒","#f5c8ff")}}
 if(u.cast){u.cast.left-=dt;if(u.cast.left<=0){const a=u.cast;u.cast=null;catStrike(u,a.target,a.x,a.r)}return}
 u.cool-=dt;if(u.cool>0)return;const e=targetFor(u);if(!e)return;
 const wind={archer:.22,guard:.16,cannon:.43,mage:.38}[u.id];animateAction(u,wind+.57);u.cast={left:wind,target:e,x:e.x,r:e.r};u.cool=u.d.cool*Math.max(.74,1-(u.level-1)*.055)
}
function catStrike(u,e,x,r){
 if(!u||u.hp<=0)return;const d=u.d,powerNow=power(u);const tx=e?.hp>0?e.x:x,rr=e?.r??r;
 if(u.id==="guard"){sound("guard");slash(u.x+.25,u.r+.55,"#a5e9ff",.46,1.05,1);if(e?.hp>0&&Math.abs(e.x-u.x)<=1.35)damageEnemy(e,powerNow,u);return}
 if(u.id==="archer"){sound("archer");shot("yarn",u,tx,rr,.29+Math.abs(tx-u.x)*.035,()=>damageEnemy(e,powerNow,u),d.color)}
 if(u.id==="cannon"){sound("cannon");spark(u.x+.42,u.r+.43,"#ffc258",12);fx({type:"smoke",x:u.x+.35,y:u.r+.45,dur:.43});shot("shell",u,tx,rr,.24+Math.abs(tx-u.x)*.06,()=>{blast(tx,rr+.52,"#ffb44d",1.22);for(const a of [...g.enemies])if(a.hp>0&&a.r===rr&&Math.abs(a.x-tx)<=1.17)damageEnemy(a,powerNow*(a===e?1:.62),u)},d.color)}
 if(u.id==="mage"){sound("mage");ring(u.x,u.r+.56,"#dba1ff",.56,.68);shot("magic",u,tx,rr,.38+Math.abs(tx-u.x)*.04,()=>{blast(tx,rr+.51,"#cc8aff",1.3);for(const a of [...g.enemies])if(a.hp>0&&Math.abs(a.x-tx)<=1.26&&Math.abs(a.r-rr)<=1)damageEnemy(a,powerNow*(a.r===rr?1:.55),u)},d.color)}
}
function launchUlt(who){
 if(!g?.active||paused)return;const u=who||g.cats.find(u=>u.hp>0&&u.id==="mage"&&u.charge>=DATA.charge);if(!u||u.charge<DATA.charge){toast("法師尚未儲滿魔力");return}
 u.charge=0;u.cast=null;u.cool=2.1;animateAction(u,1.4);sound("mage");notice("奧義 · 星辰裁決！");fx({type:"ultimate",x:u.x,y:u.r+.5,dur:1.35});ring(u.x,u.r+.5,"#f1c9ff",1.15,2.3);
 g.shots.push({type:"timed",age:0,dur:.65,impact:()=>{for(const e of [...g.enemies])if(e.hp>0){blast(e.x,e.r+.51,"#ecd1ff",.85);damageEnemy(e,Math.round(power(u)*2.4),u)}}});hud()
}
$("ultimate").onclick=()=>launchUlt();
function nearestCat(e){return g.cats.filter(u=>u.hp>0&&u.r===e.r&&u.x<=e.x+.18&&e.x-u.x<=e.d.range+.12).sort((a,b)=>b.x-a.x)[0]}
function tickEnemy(e,dt){
 e.age+=dt;e.appear=Math.max(0,e.appear-dt);e.hit=Math.max(0,e.hit-dt);e.action=Math.max(0,e.action-dt);if(e.hp<=0)return;
 if(e.id==="boss"&&!e.reviveUsed&&e.hp<=e.maxHP*.5){e.reviveUsed=true;const dead=g.dead.filter(x=>!x.revived);notice("末日博士 · 亡靈復生！");sound("boss");animateAction(e,1.4);fx({type:"ultimate",x:e.x,y:e.r+.5,dur:1.25,color:"#b66dff"});for(const z of dead){const unit=spawn(z.id,z.r,clamp(z.x+.45,.6,8.85),.45,true);ring(unit.x,unit.r+.5,"#dc90ff",.9,.8)}label(e.x,e.r+.1,"復活 "+dead.length+" 隻","#f3c7ff");g.dead=[]}
 if(e.id==="witch"&&e.age>=e.teleportAt&&e.x>=2.45){
  e.teleportAt+=9;animateAction(e,.7);fx({type:"ghost",id:e.id,frame:2,x:e.x,y:e.r+.6,dur:.5});ring(e.x,e.r+.55,"#c59af9",.6,.85);e.x-=2; // exact two-grid blink; landing on a defender immediately engages it.
  ring(e.x,e.r+.53,"#b890ff",.65,.85);label(e.x,e.r+.14,"瞬移","#eee0ff");spark(e.x,e.r+.4,"#b488ff",17);sound("witch");e.cool=.45;e.cast=null
 }
 if(e.cast){e.moving=false;e.cast.left-=dt;if(e.id==="robot"&&e.cast.left>0){/* render targeting beam while charging */}if(e.cast.left<=0){let c=e.cast;e.cast=null;enemyStrike(e,c.target)}return}
 e.cool-=dt;const u=nearestCat(e);
 if(u){e.moving=false;if(e.cool<=0){let wind=e.id==="robot"?.72:e.id==="boss"?.42:.24;animateAction(e,wind+.5);e.cast={left:wind,target:u};e.cool=e.d.cool}return}
 e.moving=true;e.walk+=dt;const blocker=g.cats.filter(u=>u.hp>0&&u.r===e.r&&u.x<e.x&&u.x>=e.x-.8).sort((a,b)=>b.x-a.x)[0];e.x-=e.d.speed*g.conf.speed*dt;if(blocker)e.x=Math.max(e.x,blocker.x+.44);
 if(e.x<-.15){e.hp=0;e.leaked=true;g.home=Math.max(0,g.home-(e.id==="boss"?35:e.id==="robot"?18:e.id==="tank"?15:10));label(.35,e.r+.15,"家園受損","#ff9f9f");notice("家園遭到攻擊！");hud()}
}
function enemyStrike(e,u){if(e.hp<=0||!u||u.hp<=0)return;if(e.id==="robot"){sound("laser");beam(e.x-.35,e.r+.41,u.x,u.r+.43,"#6cecff",.48,7);blast(u.x,u.r+.5,"#acf5ff",.55);damageCat(u,e.d.atk,e)}else{sound(e.id==="boss"?"boss":"hit");slash(e.x-.23,e.r+.53,e.id==="boss"?"#d6a0ff":"#ffb3a0",.42,.8,-1);if(Math.abs(e.x-u.x)<=1.5)damageCat(u,e.d.atk,e);if(e.id==="boss")ring(u.x,u.r+.63,"#c28dff",.35,.8)}}
function fx(a){g.fx.push({...a,age:0});if(g.fx.length>190)g.fx.shift()}
function ring(x,y,color,dur=.5,r=1){fx({type:"ring",x,y,color,dur,r})}
function blast(x,y,color,r){fx({type:"blast",x,y,color,dur:.55,r});spark(x,y,color,18)}
function slash(x,y,color,dur,r,dir){fx({type:"slash",x,y,color,dur,r,dir})}
function label(x,y,text,color="#fff"){fx({type:"label",x,y,text,color,dur:.8})}
function beam(x,y,tx,ty,color,dur,width){fx({type:"beam",x,y,tx,ty,color,dur,width})}
function spark(x,y,color,n){for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,v=.5+Math.random()*1.5;g.particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-.4,color,dur:.3+Math.random()*.6,age:0,size:1+Math.random()*3})}if(g.particles.length>280)g.particles.splice(0,g.particles.length-280)}
function corpse(u){g.corpses.push({id:u.id,side:u.side,x:u.x,r:u.r,frame:u.side==="cat"?0:2,age:0,dur:.85})}
function shot(type,u,tx,r,dur,impact,color){g.shots.push({type,x:u.x+.35,y:u.r+.45,tx,ty:r+.45,age:0,dur,impact,color})}
function finish(win){if(!g?.active)return;g.active=false;best=Math.max(best,g.kills);try{localStorage.setItem("fairytale-world-best",String(best))}catch{}sound(win?"level":"end");show(`<h1>${win?"家園守護成功！":"家園失守"}</h1><p>${win?"你成功擊退末日博士及其亡靈軍團。":"調整卡牌與站位，再試一次。"} </p><div class="summary"><span>擊殺 ${g.kills}</span><span>家園 ${g.home}</span><span>波數 ${g.wave}/5</span></div><button class="action" data-action="restart">再玩一次</button><button class="secondary" data-action="home">主選單</button>`,"result")}
function hud(){let a=g;$("energy").textContent=a?.energy??20;$("hp").textContent=a?.home??100;$("wave").textContent=(a?.wave??1)+"/5";$("kills").textContent=a?.kills??0;const chefs=a?.cats.filter(u=>u.hp>0&&u.id==="chef").length||0;$("regen").textContent="+"+(10+chefs*10)+"/5s";$("energyProgress").style.width=((a?.energyTick||0)/5*100)+"%";let t=Math.floor(a?.clock||0);$("clock").textContent=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");$("timeline").style.width=a?((a.wave-1+Math.min(1,a.spawned/Math.max(1,a.totalSpawn)))/5*100)+"%":"0%";
 const m=a?.cats.filter(u=>u.id==="mage"&&u.hp>0)||[],chrg=m.length?Math.max(...m.map(u=>u.charge)):0;$("ultimate").disabled=!(a?.active&&chrg>=DATA.charge);$("ultimate").classList.toggle("ready",chrg>=DATA.charge);$("ultimateStatus").textContent=chrg>=DATA.charge?"立即發動":m.length?Math.floor(chrg/DATA.charge*100)+"% 蓄力":"未有法師";
 const boss=a?.enemies.find(e=>e.id==="boss"&&e.hp>0);$("bossNotice").hidden=!boss;if(boss){$("bossHP").style.width=100*boss.hp/boss.maxHP+"%";$("bossShield").textContent=boss.shield>0?"盾 "+Math.ceil(boss.shield):"破盾"}updateCardState()
}
function tick(dt){
 if(!g?.active||paused)return;g.clock+=dt;tickResources(dt);waveTime(dt);
 if(!g.active)return;
 for(const u of [...g.cats])if(u.hp>0)tickCat(u,dt);
 for(const e of [...g.enemies])if(e.hp>0)tickEnemy(e,dt);
 for(const s of [...g.shots]){s.age+=dt;if(s.age>=s.dur&&!s.done){s.done=true;s.impact?.()}}g.shots=g.shots.filter(s=>!s.done);
 for(const v of g.fx)v.age+=dt;g.fx=g.fx.filter(v=>v.age<v.dur);
 for(const p of g.particles){p.age+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=2.5*dt}g.particles=g.particles.filter(p=>p.age<p.dur);
 for(const c of g.corpses)c.age+=dt;g.corpses=g.corpses.filter(c=>c.age<c.dur);
 g.cats=g.cats.filter(u=>u.hp>0);g.enemies=g.enemies.filter(u=>u.hp>0);
 if(g.clock-g.lastHud>.10){g.lastHud=g.clock;hud();updateGrid()}if(g.home<=0)finish(false)
}
function colorWith(c,a){return c.startsWith("#")&&c.length===7?"rgba("+parseInt(c.slice(1,3),16)+","+parseInt(c.slice(3,5),16)+","+parseInt(c.slice(5,7),16)+","+clamp(a,0,1)+")":c}
function oval(x,y,rx,ry,color){ctx.beginPath();ctx.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
function line(x,y,tx,ty,color,w){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke()}
function outlined(text,x,y,size,color,align="center"){ctx.font="900 "+size+"px "+'"Microsoft JhengHei","Noto Sans TC",system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline="middle";ctx.lineJoin="round";ctx.strokeStyle="#17213baa";ctx.lineWidth=Math.max(2,size*.22);ctx.strokeText(text,x,y);ctx.fillStyle=color;ctx.fillText(text,x,y)}
function dims(id,frame,side,maxHeight=Infinity){
 let img=art[id]?.[frame],base=art[id]?.[0];if(!img?.complete||!img.naturalWidth)return null;
 // The expanded board and larger cell-relative sprites keep combat readable on phones.
 let s=(id==="boss"||id==="robot"?1.22:id==="tank"?1.13:1.08)*ch/(base?.naturalHeight||img.naturalHeight);
 let maxW=cw*(id==="boss"?1.57:id==="robot"?1.43:id==="tank"?1.19:1.14);
 s=Math.min(s,maxW/(base?.naturalWidth||img.naturalWidth),maxHeight/img.naturalHeight);
 return {img,w:img.naturalWidth*s,h:img.naturalHeight*s}
}
function drawSprite(id,frame,side,x,foot,opts={}){
 let d=dims(id,frame,side,opts.maxHeight??Infinity);if(!d)return {w:0,h:0};
 ctx.save();ctx.translate(x,foot);ctx.globalAlpha=opts.alpha??1;if(opts.rot)ctx.rotate(opts.rot);if(opts.sx||opts.sy)ctx.scale(opts.sx||1,opts.sy||1);
 if(opts.hit){ctx.filter="brightness(1.5) saturate(0.6)";ctx.shadowColor="#fff4cb";ctx.shadowBlur=5}
 if(opts.glow){ctx.shadowColor=opts.glow;ctx.shadowBlur=12}
 ctx.drawImage(d.img,-d.w/2,-d.h,d.w,d.h);
 ctx.restore();return d
}
function health(u,x,top,w){
 let width=Math.max(24,Math.min(cw*.93,w*.75)),h=clamp(ch*.052,3,7),font=clamp(Math.min(ch*.13,cw*.16),9,16),left=x-width/2;top=Math.max(u.side==="cat"||u.id==="boss"?font+4:3,top);ctx.fillStyle="#152330";ctx.fillRect(left-1.5,top-1.5,width+3,h+3);ctx.fillStyle="#4a293c";ctx.fillRect(left,top,width,h);ctx.fillStyle=u.side==="cat"?"#74e557":"#ff6c79";ctx.fillRect(left,top,width*clamp(u.hp/u.maxHP,0,1),h);
 if(u.shield>0){ctx.fillStyle="#bf91ff";ctx.fillRect(left,top-3,width*clamp(u.shield/u.maxShield,0,1),2)}
 if(u.side==="cat"){outlined("Lv."+u.level,x-width/2+font*.5,Math.max(font*.55,top-5-font*.35),font,"#fff6dc","left");if(u.id==="mage"){let pr=u.charge/DATA.charge;ctx.fillStyle="#332755";ctx.fillRect(left,top+h+2,width,2);ctx.fillStyle=pr>=1?"#f8c3ff":"#b77aff";ctx.fillRect(left,top+h+2,width*pr,2)}}
 else if(u.id==="boss"){outlined("末日博士",x,Math.max(font*.55,top-5-font*.35),font,"#ffe3ff")}
}
function renderUnit(u){
 const isCat=u.side==="cat";let frame=0,bob=0,rot=0,sx=1,sy=1,shift=0;
 if(isCat){
  bob=Math.sin(u.age*3.3+u.uid)*ch*.014;sy=1+Math.sin(u.age*2.8)*.018;
  if(u.action>0){let p=1-u.action/u.actionMax;frame=p<.47?1:2;
   const lunge=Math.sin(p*Math.PI);shift=cw*(u.id==="guard"?.2:u.id==="cannon"?-.10:.065)*lunge;
   rot=(u.id==="cannon"?-.075:u.id==="guard"?.12:.032)*lunge;
   if(u.id==="chef")bob=-Math.sin(p*Math.PI)*ch*.07
  }else if(u.id==="mage"&&u.charge>=DATA.charge){bob-=ch*.025}
 }else{
  if(u.moving){frame=Math.floor(u.walk*5.7)%2;bob=-Math.abs(Math.sin(u.walk*Math.PI*5.7))*ch*.045;rot=Math.sin(u.walk*Math.PI*5.7)*.035;sy=1+Math.sin(u.walk*13)*.025}
  if(u.action>0){frame=2;let p=1-u.action/u.actionMax;shift=-Math.sin(p*Math.PI)*cw*(u.id==="robot"?.04:.13);rot=-Math.sin(p*Math.PI)*.07}
 }
 if(u.hit>0){shift+=(Math.sin(u.hit*56)*cw*.055);rot+=(isCat?-.06:.06)}
 let x=u.x*cw+shift,foot=(u.r+.96)*ch+bob;
 const maxHeight=u.r===0?Math.max(1,foot-2):Infinity;
 const raw=dims(u.id,frame,u.side,maxHeight);if(!raw)return;
 let appear=u.appear>0?clamp(1-u.appear*.95,.55,1):1;
 oval(x,foot-1,Math.min(cw*.48,raw.w*.43),Math.max(2,ch*.058),"#18382255");
 if(u.id==="mage"&&u.charge>=DATA.charge){ctx.save();ctx.globalAlpha=.35+.15*Math.sin(u.age*5);ctx.strokeStyle="#f2b2ff";ctx.lineWidth=2;ctx.shadowColor="#9d4dff";ctx.shadowBlur=10;ctx.beginPath();ctx.ellipse(x,foot-1,cw*.46,ch*.115,0,0,Math.PI*2);ctx.stroke();ctx.restore()}
 if(u.id==="boss"&&u.shield>0){ctx.save();ctx.globalAlpha=.22+.08*Math.sin(u.age*3);ctx.strokeStyle="#d1a0ff";ctx.lineWidth=2;ctx.shadowColor="#e8b3ff";ctx.shadowBlur=12;ctx.beginPath();ctx.ellipse(x,foot-raw.h*.47,raw.w*.6,raw.h*.56,0,0,Math.PI*2);ctx.stroke();ctx.restore()}
 const d=drawSprite(u.id,frame,u.side,x,foot,{maxHeight,rot,sx:sx*appear,sy:sy*appear,hit:u.hit>0&&Math.floor(u.hit*23)%2===0,alpha:appear,glow:u.id==="mage"&&u.charge>=DATA.charge?"#c78dff":undefined});
 health(u,x,foot-d.h-2,d.w);
 if(u.id==="robot"&&u.cast&&u.cast.target?.hp>0){const a=u.cast.target;ctx.save();ctx.setLineDash([4,6]);line(x-raw.w*.36,(u.r+.35)*ch,a.x*cw,(a.r+.45)*ch,"#86faffbd",1.5);ctx.restore();oval(x-raw.w*.36,(u.r+.35)*ch,3+5*(1-u.cast.left/.72),3+5*(1-u.cast.left/.72),"#d4ffff")}
}
function drawShot(s){if(s.type==="timed")return;let t=clamp(s.age/s.dur,0,1),x=mix(s.x,s.tx,t)*cw,y=mix(s.y,s.ty,t)*ch-Math.sin(t*Math.PI)*ch*(s.type==="shell"?.22:.08),r=clamp(Math.min(cw,ch)*.105,4,14);ctx.save();
 ctx.shadowColor=s.color;ctx.shadowBlur=12;
 if(s.type==="yarn"){let tail=Math.min(t,.15);ctx.strokeStyle="#ffd4e9";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x-cw*.34,y+Math.sin(s.age*20)*10,x-cw*.65,y+5);ctx.stroke();oval(x,y,r,r,"#f593c7");ctx.strokeStyle="#fff0f6";ctx.lineWidth=1.4;ctx.beginPath();for(let i=0;i<4;i++){let yy=y-r*.7+i*r*.47;ctx.moveTo(x-r*.77,yy);ctx.quadraticCurveTo(x+Math.sin(i)*r*.75,yy-r*.55,x+r*.75,yy+r*.3)}ctx.stroke()}
 else if(s.type==="shell"){line(x-cw*.35,y,x,y,"#ffbc55",r*.7);line(x-cw*.2,y,x,y,"#fff1a0",r*.31);oval(x,y,r*1.35,r*.73,"#c67939");oval(x+r*.52,y,r*.7,r*.63,"#ffe19b")}
 else{let grad=ctx.createRadialGradient(x,y,1,x,y,r*2);grad.addColorStop(0,"#ffffff");grad.addColorStop(.3,"#e3b2ff");grad.addColorStop(1,"#b761ff00");oval(x,y,r*2,r*2,grad);line(x-cw*.4,y,x,y,"#d998ff",r*.58);ctx.translate(x,y);ctx.rotate(s.age*10);ctx.fillStyle="#fff5ff";ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.52,0);ctx.lineTo(0,r);ctx.lineTo(-r*.52,0);ctx.closePath();ctx.fill()}
 ctx.restore()
}
function drawFx(f){
 const t=clamp(f.age/f.dur,0,1),x=f.x*cw,y=f.y*ch,c=f.color||"#e8beff",min=Math.min(cw,ch);ctx.save();ctx.globalAlpha=1;
 if(f.type==="label"){ctx.globalAlpha=1-Math.max(0,t-.45)/.55;outlined(f.text,x,y-t*ch*.37,clamp(min*.16,10,19),c)}
 else if(f.type==="ring"){ctx.globalAlpha=(1-t)*.88;ctx.strokeStyle=c;ctx.shadowColor=c;ctx.shadowBlur=9;ctx.lineWidth=2.5;const r=f.r*(.16+t*.76);ctx.beginPath();ctx.ellipse(x,y,r*cw,r*ch*.31,0,0,Math.PI*2);ctx.stroke()}
 else if(f.type==="slash"){ctx.globalAlpha=1-t;ctx.translate(x,y);ctx.scale(f.dir||1,1);ctx.rotate(-1+t*1.35);ctx.shadowBlur=14;ctx.shadowColor=c;ctx.beginPath();ctx.ellipse(0,0,cw*.45*f.r,ch*.48*f.r,0,-1.3,1.25);ctx.strokeStyle=c;ctx.lineWidth=clamp(min*.073,3,9)*(1-t*.5);ctx.stroke();ctx.beginPath();ctx.ellipse(0,0,cw*.4*f.r,ch*.46*f.r,0,-1.15,1.05);ctx.strokeStyle="#ffffff";ctx.lineWidth=1.6;ctx.stroke()}
 else if(f.type==="blast"){const r=min*(.14+Math.sin(t*Math.PI*.8)*f.r*.75);ctx.globalAlpha=(1-t)*.68;let gr=ctx.createRadialGradient(x,y,0,x,y,Math.max(1,r));gr.addColorStop(0,"#ffffff");gr.addColorStop(.28,c);gr.addColorStop(1,colorWith(c,0));oval(x,y,r,r,gr);ctx.strokeStyle=c;ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,r*(.65+t*.35),0,Math.PI*2);ctx.stroke();for(let i=0;i<6;i++){let a=i*Math.PI/3+t;line(x+Math.cos(a)*r*.42,y+Math.sin(a)*r*.42,x+Math.cos(a)*r*1.3,y+Math.sin(a)*r*1.3,c,2)}}
 else if(f.type==="beam"){ctx.globalAlpha=(1-t)*.9;ctx.shadowColor=c;ctx.shadowBlur=17;line(x,y,f.tx*cw,f.ty*ch,c,f.width*2*(1-t*.55));line(x,y,f.tx*cw,f.ty*ch,"#fff",Math.max(1,f.width*.46));oval(x,y,f.width,f.width,c)}
 else if(f.type==="smoke"){for(let i=0;i<4;i++){let r=min*(.07+t*.12);ctx.globalAlpha=(1-t)*.45;oval(x-i*3,y-i*5-t*20,r,r,"#fff6da")}}
 else if(f.type==="ghost"){ctx.globalAlpha=(1-t)*.55;drawSprite(f.id,f.frame,"enemy",x,y+ch*.32,{alpha:(1-t)*.55,glow:"#ce9aff"})}
 else if(f.type==="food"){ctx.globalAlpha=1-t;outlined("🍞",x,y-ch*.7*t,clamp(min*.26,16,32),"#fff5c8");line(x,y,x,y-10,"#fff5a0",1)}
 else if(f.type==="ultimate"){ctx.globalAlpha=Math.sin(t*Math.PI)*.28;ctx.fillStyle=c;ctx.fillRect(0,0,W,HH);ctx.globalAlpha=1-t;ctx.shadowColor=c;ctx.shadowBlur=12;for(let i=0;i<5;i++){let yy=(i+.48)*ch;line(0,yy,W,yy,c,Math.max(2,8*Math.sin(t*Math.PI)));line(0,yy,W,yy,"#ffffff",2)}for(let i=0;i<9;i++){let xx=(i+.5)*cw;ctx.strokeStyle=c;ctx.lineWidth=2;ctx.beginPath();ctx.arc(xx,(Math.floor(i/2)+.5)*ch,cw*.1+cw*.2*t,0,Math.PI*2);ctx.stroke()}}
 ctx.restore()
}
function draw(){
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,HH);if(!g)return;
 for(const c of g.corpses){let t=c.age/c.dur;drawSprite(c.id,c.frame,c.side,c.x*cw,(c.r+.92)*ch+ch*.16*t,{alpha:1-t,rot:(c.side==="cat"?-.8:.8)*t,sx:1,sy:1-.35*t})}
 const units=[...g.cats,...g.enemies].filter(u=>u.hp>0).sort((a,b)=>a.r-b.r||a.x-b.x);for(const u of units)renderUnit(u);
 for(const p of g.pickups){const x=(p.c+.75)*cw,y=(p.r+.68)*ch+Math.sin(p.age*5)*ch*.03,size=clamp(Math.min(cw,ch)*.44,18,45);ctx.save();ctx.shadowColor="#fff99b";ctx.shadowBlur=12;ctx.globalAlpha=p.life<3?.5+.5*Math.sin(p.age*11):1;if(crystalImg.complete&&crystalImg.naturalWidth)ctx.drawImage(crystalImg,x-size/2,y-size/2,size,size);else oval(x,y,size*.4,size*.4,"#ffff6c");outlined("+5",x,y+size*.5,clamp(size*.3,10,15),"#fff7a2");ctx.restore()}
 for(const s of g.shots)drawShot(s);for(const p of g.particles){ctx.save();ctx.globalAlpha=1-p.age/p.dur;ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=5;let size=p.size*(1-p.age/p.dur*.6);ctx.translate(p.x*cw,p.y*ch);ctx.rotate(p.age*6);ctx.fillRect(-size/2,-size/2,size,size);ctx.restore()}for(const f of g.fx)drawFx(f)
}
function loop(now){let dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;if(!paused&&g?.active){let rem=dt*rate;while(rem>0){let step=Math.min(.025,rem);tick(step);rem-=step}}draw();requestAnimationFrame(loop)}
startMenu();requestAnimationFrame(loop);
})();
