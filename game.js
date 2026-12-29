"use strict";
(() => {
const $=id=>document.getElementById(id);
const path=name=>window.ASSETS?.[name] || "assets/"+name;
const canvas=$("world"),ctx=canvas.getContext("2d"),box=$("gridBox"),grid=$("grid");
const art={}; const all=[...HEROES,...EVOLVED_HEROES,...FOES,BOSS_ADVANCED];
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)), mix=(a,b,t)=>a+(b-a)*t;
let W=1,HH=1,cw=1,ch=1,dpr=1;
let g=null,selected=-1,hover=null,paused=true,last=performance.now(),rate=1,screen="menu",serial=0,toastTimer,announceTimer,drag=null,suppressDragClick=false;
let audioEnabled=true,ac=null,music=null;
let best=0;try{best=Number(localStorage.getItem("fairytale-world-best")||0);audioEnabled=localStorage.getItem("fairytale-world-mute")!=="1"}catch{}
const CONFIG=DIFFICULTIES;
const MAX_ENEMIES=120;
const WITCH_AURA=1.10,BOSS_IMMUNITY=20,DESTRUCTION_CHARGE=5,FINAL_CHARGE=10;
const witchAura=()=>!!g?.enemies.some(e=>e.id==="witch"&&e.hp>0);
const armySpeed=()=>witchAura()?WITCH_AURA:1;
const isRitual=c=>c?.kind==="destruction"||c?.kind==="finalRitual";
let lastSetup={difficulty:"alert",mode:"story",collectMode:false},defaultRate=1;
try{const p=JSON.parse(localStorage.getItem("fairytale-world-preferences")||"{}")||{};if(CONFIG[p.difficulty])lastSetup.difficulty=p.difficulty;if(MODES[p.mode])lastSetup.mode=p.mode;lastSetup.collectMode=p.collectMode===true;if([1,1.5,2].includes(p.rate))defaultRate=p.rate}catch{}
function savePreferences(){try{localStorage.setItem("fairytale-world-preferences",JSON.stringify({...lastSetup,rate:defaultRate}))}catch{}}
let records={};try{records=JSON.parse(localStorage.getItem("fairytale-world-records")||"{}")||{}}catch{}
const difficultyOptions=chosen=>Object.entries(CONFIG).map(([id,d])=>`<option value="${id}"${id===chosen?" selected":""}>${d.name}</option>`).join("");
const modeOptions=chosen=>Object.entries(MODES).map(([id,d])=>`<option value="${id}"${id===chosen?" selected":""}>${d.name}</option>`).join("");
const recordKey=(mode,difficulty)=>mode+":"+difficulty;
const recordFor=(mode,difficulty)=>records[recordKey(mode,difficulty)]||{wave:0,kills:0};

// Local-only, versioned wallet and consumable inventory. Never reward practice or enemy self-destruction.
const PROFILE_KEY="fairytale-world-wallet-v1",MAX_COINS=9999999;
let profile={coins:0,inventory:{},equipped:"",equippedTactic:""},walletPersist=true;
try{
 const saved=JSON.parse(localStorage.getItem(PROFILE_KEY)||"{}")||{};
 profile.coins=clamp(Math.floor(Number(saved.coins)||0),0,MAX_COINS);
 for(const d of SHOP_ITEMS)profile.inventory[d.id]=clamp(Math.floor(Number(saved.inventory?.[d.id])||0),0,99);
 if(SHOP[saved.equipped]?.type==="prep"&&profile.inventory[saved.equipped]>0)profile.equipped=saved.equipped;
 if(SHOP[saved.equippedTactic]?.type==="tactic"&&profile.inventory[saved.equippedTactic]>0)profile.equippedTactic=saved.equippedTactic;
}catch{walletPersist=false}
function saveProfile(){try{localStorage.setItem(PROFILE_KEY,JSON.stringify(profile));walletPersist=true;return true}catch{if(walletPersist)toast("瀏覽器無法儲存金幣，請避免關閉頁面");walletPersist=false;return false}}
function coinDisplay(n){return n>=100000?Math.floor(n/1000)+"k":String(n)}
function earnCoins(e){
 if(!g?.active||g.mode==="practice"||e.coinPaid)return 0;
 e.coinPaid=true;const reward=COIN_REWARD[e.id==="boss"&&e.bossForm==="glove"?"boss-high":e.id]||0;
 const amount=Math.min(reward,MAX_COINS-profile.coins);if(amount<=0)return 0;
 profile.coins+=amount;g.coinsEarned+=amount;saveProfile();
 const x=clamp(e.x,.25,8.75),y=e.r+(largeEnemy(e)?1:.5);
 fx({type:"coin",x,y,dur:1.15,value:amount});spark(x,y,"#ffd862",9);
 return amount
}
const slotKey=type=>type==="tactic"?"equippedTactic":"equipped";
const shopArt=id=>path("shop-"+id+".webp");
function equipItem(id,type=SHOP[id]?.type||"prep"){
 if(!["prep","tactic"].includes(type)||id&&(!SHOP[id]||SHOP[id].type!==type||!(profile.inventory[id]>0)))return false;
 profile[slotKey(type)]=id;saveProfile();return true
}
function buyItem(id){
 const d=SHOP[id];if(!d)return false;
 if(profile.coins<d.price){toast("金幣不足");return false}
 if((profile.inventory[id]||0)>=99){toast("此道具庫存已滿");return false}
 profile.coins-=d.price;profile.inventory[id]=(profile.inventory[id]||0)+1;saveProfile();sound("pickup");return true
}
function takeLoadout(mode){
 if(mode==="practice")return "";
 const id=profile.equipped;
 if(SHOP[id]?.type!=="prep"||!(profile.inventory[id]>0))return "";
 profile.inventory[id]--;if(!profile.inventory[id])profile.equipped="";
 saveProfile();return id
}
function loadoutOptions(type="prep"){
 return '<option value="">不攜帶</option>'+SHOP_ITEMS.filter(d=>d.type===type&&profile.inventory[d.id]>0).map(d=>`<option value="${d.id}"${profile[slotKey(type)]===d.id?" selected":""}>${d.name}（${profile.inventory[d.id]}）</option>`).join("")
}
let shopReturn="menu",shopCategory="all";
const shopTabs={all:"全部貨品",prep:"戰前補給",tactic:"戰術道具",bag:"背包"};
function shopMenu(back=screen){
 const staying=screen==="shop",oldScroll=staying?($("modalPanel").querySelector(".shop-list")?.scrollTop||0):0;
 if(!staying){shopReturn=back;shopCategory="all"}
 const cards=SHOP_ITEMS.filter(d=>shopCategory==="all"||shopCategory===d.type||shopCategory==="bag"&&profile.inventory[d.id]>0).map(d=>{
 const stock=profile.inventory[d.id]||0,equipped=profile[slotKey(d.type)]===d.id;
 return `<article class="shop-item${equipped?" is-equipped":""}"><div class="shop-item-head"><span class="shop-kind ${d.type}">${d.type==="prep"?"戰前補給":"戰術道具"}</span><small>×${stock}</small></div><img class="shop-art" src="${shopArt(d.id)}" alt="" draggable="false"><div class="shop-info"><b>${d.name}</b><p>${d.desc}</p></div><div class="shop-buttons"><button class="shop-buy" data-action="buy-${d.id}" ${profile.coins<d.price||stock>=99?"disabled":""}>◉ ${d.price} 購買</button><button class="shop-equip${equipped?" equipped":""}" data-action="equip-${d.id}" ${!stock?"disabled":""}>${equipped?"✓ 已攜帶 · 取消":"下局攜帶"}</button></div></article>`
 }).join("");
 const slots=["prep","tactic"].map(type=>{const d=SHOP[profile[slotKey(type)]];return `<div class="shop-slot"><span>${type==="prep"?"戰前":"戰術"}</span>${d?`<img src="${shopArt(d.id)}" alt=""><b>${d.name}</b><button data-action="unequip-${type}" aria-label="取消攜帶${d.name}">×</button>`:"<b>尚未裝備</b>"}</div>`}).join("");
 show(`<div class="shop-top"><h2>貓咪補給商店</h2><div class="shop-balance"><span>◉ 金幣</span><strong>${profile.coins.toLocaleString("en-US")}</strong></div><button class="shop-exit" data-action="shop-back">返回 <span>✕</span></button></div><div class="shop-interior"><div class="shop-merchant"><div class="merchant-dialog">歡迎！出發前準備好補給喵。<small>每局各攜帶一件戰前、戰術道具。</small></div></div><div class="shop-content"><nav class="shop-tabs" aria-label="貨品分類">${Object.entries(shopTabs).map(([id,name])=>`<button data-action="shop-category-${id}" aria-pressed="${shopCategory===id}" class="${shopCategory===id?"active":""}">${name}${id==="bag"?" · "+Object.values(profile.inventory).reduce((a,b)=>a+b,0):""}</button>`).join("")}</nav><div class="shop-list">${cards||'<div class="shop-empty">背包暫時沒有道具。<button data-action="shop-category-all">瀏覽全部貨品</button></div>'}</div><div class="shop-current">${slots}</div><p class="shop-note">${walletPersist?"戰前補給開戰時消耗；戰術道具成功施放才消耗。練習模式免費試用。":"此瀏覽器無法儲存金幣及庫存，關閉頁面後可能遺失。"}</p></div></div>`,"shop");
 $("modalPanel").style.setProperty("--shop-bg","url('"+path("shop-bg.webp")+"')");
 const list=$("modalPanel").querySelector(".shop-list");if(list)list.scrollTop=oldScroll;
 hud()
}
function shopBack(){if(shopReturn==="setup")setupMenu();else if(shopReturn==="result"&&g)showResult(g.resultWin);else startMenu()}


const INITIAL=DATA.deck.slice(0,4);
const crystalPath=path("crystal.webp");
const coverPath=path("cover.webp");
$("coverArt").src=coverPath;
$("coverScreen").style.setProperty("--cover","url('"+coverPath+"')");
$("fieldBg").style.backgroundImage="url('"+path("field.webp")+"')";
$("fieldBg").style.setProperty("--field","url('"+path("field.webp")+"')");
$("game").style.setProperty("--field","url('"+path("field.webp")+"')");
for(const a of all){art[a.id]=(a.id==="boss"?[0,1,2,3]:[0,1,2]).map(n=>{let i=new Image();i.src=path(a.id+"-"+n+".webp");return i})}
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
 const t=ac.currentTime;const presets={deploy:[540,900,.14,.07,"sine"],archer:[760,280,.16,.045,"sine"],guard:[220,70,.15,.06,"triangle"],cannon:[130,38,.36,.09,"triangle"],mage:[440,980,.28,.045,"sine"],chef:[660,1250,.2,.045,"sine"],laser:[920,100,.35,.045,"sawtooth"],witch:[360,850,.25,.04,"sine"],boss:[110,42,.43,.09,"triangle"],doom:[180,55,.36,.075,"sawtooth"],meteor:[230,48,.48,.085,"triangle"],summon:[260,110,.63,.06,"sine"],hit:[180,85,.1,.025,"triangle"],level:[560,1160,.26,.045,"sine"],pickup:[660,1320,.15,.04,"sine"],end:[480,240,.4,.05,"triangle"]};
 const [f,e,len,vol,type]=presets[k]||presets.hit;const o=ac.createOscillator(),a=ac.createGain();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(e,t+len);a.gain.setValueAtTime(vol,t);a.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(a);a.connect(ac.destination);o.start(t);o.stop(t+len+.03)
 }catch{}
}
function musicState(){if(!audioEnabled||paused||!g?.active){music?.pause();return}try{if(!music){music=new Audio(path("music.mp3"));music.loop=true;music.volume=.19}music.play().catch(()=>{})}catch{}}
function syncAudio(){ $("sound").textContent=audioEnabled?"♫":"♩";$("sound").setAttribute("aria-pressed",String(audioEnabled)); }
function setAudio(v){audioEnabled=!!v;syncAudio();try{localStorage.setItem("fairytale-world-mute",audioEnabled?"0":"1")}catch{}musicState();if(audioEnabled)sound("deploy")}
syncAudio();
$("sound").addEventListener("click",()=>setAudio(!audioEnabled));
function setSpeed(v,persist=false){if(![1,1.5,2].includes(v))return;rate=v;$("speed").textContent=rate+"×";if(persist){defaultRate=v;savePreferences()}}
function notice(msg){$("announcement").textContent=msg;$("announcement").classList.add("show");clearTimeout(announceTimer);announceTimer=setTimeout(()=>$("announcement").classList.remove("show"),2500)}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),1900)}
function show(markup,which){
 cancelDrag();cancelTactic();screen=which;paused=true;
 $("coverScreen").hidden=!!g;$("coverScreen").inert=true;$("game").inert=true;
 $("modalPanel").innerHTML=markup;$("modal").hidden=false;$("modal").classList.toggle("cover-modal",!g);
 $("modalPanel").classList.toggle("selection-panel",which==="setup");
 $("modalPanel").classList.toggle("settings-panel",which==="settings");
 $("modalPanel").classList.toggle("shop-panel",which==="shop");$("modal").classList.toggle("shop-screen",which==="shop");
 $("modal").setAttribute("aria-label",({setup:"選擇遊戲模式及難度",settings:"遊戲設定",guide:"角色圖鑑",pause:"戰鬥暫停",practice:"練習工具",result:"戰鬥結果",shop:"貓咪補給商店"})[which]||"遊戲選單");
 $("pause").textContent="▶";musicState();
 const first=$("modalPanel").querySelector("h1,h2,button");if(first){first.setAttribute("tabindex","-1");first.focus({preventScroll:true})}
}
function close(){
 screen="battle";paused=false;$("modal").hidden=true;$("coverScreen").hidden=true;$("coverScreen").inert=true;$("game").inert=false;$("pause").textContent="Ⅱ";last=performance.now();musicState()
}
function setupHint(){
 const {mode,difficulty}=lastSetup,d=CONFIG[difficulty]||CONFIG.alert,m=MODES[mode]||MODES.story,r=recordFor(mode,difficulty);
 const panel=$("setupHint");if(panel)panel.innerHTML=`<strong>${m.desc}</strong><span>敵軍血量 ${Math.round(d.hp*100)}% · 攻擊 ${Math.round(d.atk*100)}% · 數量 ${Math.round(d.count*100)}% · 出場間隔 ${Math.round(d.interval*100)}%</span>${mode==="practice"?"":"<small>本難度最佳：第 "+r.wave+" 波 · 擊殺 "+r.kills+"</small>"}`
}
function startMenu(){
 if(g)g.active=false;cancelDrag();g=null;selected=-1;hover=null;renderHand();updateGrid();hud();
 screen="menu";paused=true;$("modal").hidden=true;$("modalPanel").innerHTML="";$("coverScreen").hidden=false;$("coverScreen").inert=false;$("game").inert=true;$("pause").textContent="▶";musicState();
}
const MODE_DETAILS={story:["劇情模式","五波攻勢 · 守護家園"],endless:["無盡模式","無限波次 · 挑戰紀錄"],practice:["練習模式","自由召喚 · 無限能量"]};
function setupMenu(){
 const modes=Object.keys(MODES).map(id=>`<label class="mode-choice"><input type="radio" name="mode" value="${id}"${id===lastSetup.mode?" checked":""}><span><b>${MODE_DETAILS[id][0]}</b><small>${MODE_DETAILS[id][1]}</small></span></label>`).join("");
 const levels=Object.entries(CONFIG).map(([id,d],i)=>`<label class="difficulty-choice difficulty-${i}"><input type="radio" name="difficulty" value="${id}"${id===lastSetup.difficulty?" checked":""}><span>${d.name}</span></label>`).join("");
 show(`<h2>選擇遊戲模式</h2><fieldset class="menu-field"><legend>模式</legend><div class="mode-options">${modes}</div></fieldset>
 <fieldset class="menu-field"><legend>難度</legend><div class="difficulty-options">${levels}</div></fieldset>
 <div id="setupHint" class="setup-hint" aria-live="polite"></div>
 <div class="setup-loadout"><div class="loadout-pair"><label>戰前補給 <select id="loadoutSelect">${loadoutOptions("prep")}</select></label><label>戰術道具 <select id="tacticSelect">${loadoutOptions("tactic")}</select></label></div><button class="secondary" data-action="shop">◉ 商店 · ${coinDisplay(profile.coins)}</button></div>
 <div class="menu-actions"><button class="secondary" data-action="home">返回</button><button class="action" data-action="start">開始戰鬥</button></div>
 <button class="menu-link" data-action="guide">角色圖鑑</button>`,"setup");
 setupHint()
}
function settingsMenu(){
 const active=!!g?.active;
 show(`<h2>遊戲設定</h2><div class="settings-list">
 <label class="settings-row"><span><b>音樂及音效</b><small>遊戲背景音樂與戰鬥音效</small></span><select id="settingAudio"><option value="on"${audioEnabled?" selected":""}>開啟</option><option value="off"${!audioEnabled?" selected":""}>關閉</option></select></label>
 <label class="settings-row"><span><b>遊戲速度</b><small>預設戰鬥速度</small></span><select id="settingSpeed">${[1,1.5,2].map(n=>`<option value="${n}"${n===defaultRate?" selected":""}>${n}×</option>`).join("")}</select></label>
 <label class="settings-row"><span><b>額外晶球收集</b><small>掉落能量晶球，點擊收集${active?"；下局生效":""}</small></span><select id="settingCrystals"><option value="off"${!lastSetup.collectMode?" selected":""}>關閉</option><option value="on"${lastSetup.collectMode?" selected":""}>開啟</option></select></label>
 </div><div class="menu-actions"><button class="secondary" data-action="fullscreen">全螢幕</button><button class="action" data-action="settings-back">完成</button></div><button class="menu-link" data-action="guide">角色圖鑑</button>`,"settings")
}
function pauseMenu(){
 if(!g?.active){startMenu();return}
 show(`<h2>戰鬥暫停</h2><p>${MODES[g.mode].name} · ${g.conf.name} · ${g.mode==="practice"?"自由練習":"第 "+g.wave+" 波"}</p><button class="action" data-action="resume">繼續戰鬥</button>${g.mode==="practice"?'<button class="secondary" data-action="practice">練習工具</button>':""}<button class="secondary" data-action="settings">設定</button><button class="secondary" data-action="guide">角色圖鑑</button><button class="secondary" data-action="restart">重新開始</button><button class="secondary" data-action="home">主選單</button>`,"pause")
}
function practiceMenu(){
 if(!g?.active||g.mode!=="practice")return;
 show(`<h2>練習模式</h2><p>自由召喚敵人測試角色與技能。能量維持 999，家園無敵。</p>
 <div class="practice-spawn"><label>敵軍 <select id="practiceEnemy">${[...FOES,BOSS_ADVANCED].map(d=>`<option value="${d.id}">${d.id==="boss"?"毀滅博士 · 巨斧戰士":d.name}</option>`).join("")}</select></label><label>行數 <select id="practiceLane">${[1,2,3,4,5].map(n=>`<option value="${n-1}"${n===3?" selected":""}>第 ${n} 行</option>`).join("")}</select></label></div>
 <div class="practice-actions"><button class="action" data-action="practice-spawn">召喚指定敵人</button><button class="secondary" data-action="practice-horde">全場基本喪屍 ×10</button><button class="secondary" data-action="practice-charge">法師蓄力全滿</button><button class="secondary" data-action="practice-clear">清除敵人</button><button class="secondary" data-action="practice-souls">測試聖靈 +20</button><button class="secondary" data-action="practice-ritual">測試毀滅法陣</button><button class="secondary" data-action="practice-final">測試終極法陣</button></div>
 <div class="practice-spawn"><label>貓咪 <select id="practiceHero">${HEROES.map(d=>`<option value="${d.id}">${d.name}</option>`).join("")}</select></label><label>等級 <select id="practiceLevel">${[1,2,4,5,8,9,10,11,16,20,30,39].map(n=>`<option value="${n}"${n===5?" selected":""}>Lv.${n}</option>`).join("")}</select></label></div><button class="secondary" data-action="practice-cat">部署測試貓咪（使用上方行數）</button>
 <div class="practice-spawn"><label>戰術道具 <select id="practiceTactic">${SHOP_ITEMS.filter(d=>d.type==="tactic").map(d=>`<option value="${d.id}"${g.tactic===d.id?" selected":""}>${d.name}</option>`).join("")}</select></label><button class="secondary" data-action="practice-tactic">免費試用</button></div><p class="small-note">毀滅博士同時只可存在一個；擊倒或清除後即可再召喚；坦克與博士佔兩行，選第 5 行會使用第 4、5 行。練習可指定博士位置及直接測試聖靈召回。</p><button class="secondary" data-action="resume">返回戰鬥</button>`,"practice")
}
function practiceAction(action){
 if(!g?.active||g.mode!=="practice")return;
 if(action==="practice-tactic"){const id=$("practiceTactic").value;if(SHOP[id]?.type==="tactic"){g.tactic=id;g.tacticUsed=false;close();hud();toggleTactic()}return}
 if(action==="practice-spawn"){
  const id=$("practiceEnemy").value,r=clamp(Number($("practiceLane").value),0,4);
  if((id==="boss"||id==="boss-high")&&g.enemies.some(e=>e.id==="boss"&&e.hp>0)){toast("場上已有毀滅博士");return}
  if(!spawn(id,r)){toast("敵軍數量已達上限");return}
  close();notice((id==="boss-high"?BOSS_ADVANCED.name:E[id].name)+" · 練習召喚");hud();return
 }
 if(action==="practice-cat"){
  const id=$("practiceHero").value,r=clamp(Number($("practiceLane").value),0,4),level=Math.max(1,Math.floor(Number($("practiceLevel").value)||1));
  let c=Array.from({length:9},(_,i)=>i).find(c=>!catAt(r,c)&&!enemyAt(r,c));if(c===undefined||!H[id]){toast("此行沒有空格");return}
  const u=createCat(id,r,c,level);close();notice(u.d.name+" Lv."+u.level+" · 練習部署");updateGrid();hud();return
 }
 if(action==="practice-souls"){g.souls+=SOULS_NEEDED;g.soulOrigin={r:clamp(Number($("practiceLane").value)||0,0,4),c:0};close();resolveSouls();hud();return}
 if(action==="practice-horde"){for(let r=0;r<5;r++)for(let j=0;j<2;j++)spawn("zombie",r,8.7-j*.8);close();notice("練習 · 基本喪屍群");return}
 if(action==="practice-charge"){const m=g.cats.filter(u=>u.hp>0&&u.id==="mage");if(!m.length){toast("請先部署法師");return}m.forEach(u=>u.charge=DATA.charge);hud();close();notice("法師奧義全滿");return}
 if(action==="practice-ritual"||action==="practice-final"){
  const e=g.enemies.find(z=>z.id==="boss"&&z.hp>0);if(!e){toast("請先召喚毀滅博士");return}
  const final=action==="practice-final";e.invincible=0;e.hp=e.maxHP*(final?.1:.5);e.ultUsed=false;e.finalUsed=false;e.cast=null;
  close();beginRitual(e,final);hud();return
 }
 if(action==="practice-clear"){g.enemies=[];g.corpses=g.corpses.filter(u=>u.side!=="enemy");g.shots=[];g.fx=[];for(const u of g.cats)u.cast=null;close();hud();updateGrid();notice("已清除敵軍")}
}
let guideReturn="menu";
function guide(){
 guideReturn=screen;
 const listing=(title,items,isCat)=>`<h2>${title}</h2><div class="roster">${items.map(d=>`<div class="unit-guide"><img src="${path(d.id+"-0.webp")}" alt=""><div><b>${d.name}${isCat?" · "+d.cost+" 能量":""}</b><small>${isCat?"射程 "+(d.range||"支援")+(d.range?" 格 · ":" · "):""}${d.desc}${isCat?"":" · HP "+d.hp+" · ATK "+d.atk}</small></div></div>`).join("")}</div>`;
 show(listing("貓咪軍團",HEROES,true)+listing("自動進化 · 近衛兵 Lv.5／其他 Lv.10",EVOLVED_HEROES,false)+listing("喪屍軍團",[...FOES,BOSS_ADVANCED],false)+`<p>起始 40 能量，戰前 10 秒可自由部署（未開始戰鬥前不生產、不蓄力），每 5 秒回復 10，戰鬥能量上限 150。前兩位伙頭兵每 5 秒額外回復 10，大管家額外回復 20；第三位及之後生產量減半。擊倒敵軍自動收集金幣並留到下一場；劇情與無盡模式各攜帶一件戰前及戰術道具。點左側戰術圖示，再點戰場指定目標；再次點圖示可取消，每局只能成功施放一次。練習模式不賺取金幣或消耗道具，可從練習工具免費試用全部戰術。部署一張手牌後自動補一張，擊殺不同敵人獲得 1–10 經驗，伙頭兵生產亦獲經驗。拖曳兩隻相同職業的已部署貓咪至一起，無論等級是否相同皆可合體，等級相加、回復全血。近衛兵 Lv.5 進化成聖殿騎士，其他貓咪 Lv.10 進化。近衛兵或聖殿騎士死亡獲得 1 聖靈，累積 20 自動召回 Lv.5 聖殿騎士；合體不產生聖靈。法師儲力 25 秒後點擊「流星攻擊」，轟炸全部五行。毀滅博士及坦克均佔 2×2 格。博士隨機由相鄰兩行登場，在後方徘徊、雙行遠攻及召喚喪屍突擊；初階擋格及飛斧，兩階段博士均登場無敵 20 秒；半血啟動一次 4×4 毀滅法陣，5 秒後吞噬區內我方；最後 10% 血量啟動終極法陣，10 秒後敵我全場吞噬，博士也會陣亡。倒數期間擊倒博士可解除法陣。聖殿騎士平時可阻擋貫穿攻擊；女巫在場時詛咒使貫穿阻擋失效，同時提升敵軍出現頻率及移動速度 10%（不疊加）。大型敵人每次範圍攻擊只受一次傷害。若開啟額外晶球，點擊發光晶球額外收集 5 能量。</p><button class="action" data-action="guide-back">返回</button>`,"guide")
}
function returnFromGuide(){if(guideReturn==="settings")settingsMenu();else if(guideReturn==="setup")setupMenu();else if(guideReturn==="pause"&&g?.active)pauseMenu();else if(g?.active)close();else startMenu()}
$("coverPlay").addEventListener("click",()=>{if(screen==="menu"){sound("deploy");setupMenu()}});
$("coverSettings").addEventListener("click",()=>{if(screen==="menu"){sound("deploy");settingsMenu()}});
$("coverShop").addEventListener("click",()=>{if(screen==="menu"){sound("deploy");shopMenu()}});
$("modalPanel").addEventListener("change",e=>{
 const el=e.target;
 if(el.name==="mode"&&MODES[el.value]){lastSetup.mode=el.value;savePreferences();setupHint()}
 if(el.name==="difficulty"&&CONFIG[el.value]){lastSetup.difficulty=el.value;savePreferences();setupHint()}
 if(el.id==="loadoutSelect")equipItem(el.value,"prep");
 if(el.id==="tacticSelect")equipItem(el.value,"tactic");
 if(el.id==="settingAudio")setAudio(el.value==="on");
 if(el.id==="settingSpeed")setSpeed(Number(el.value),true);
 if(el.id==="settingCrystals"){lastSetup.collectMode=el.value==="on";savePreferences()}
});
$("modalPanel").addEventListener("click",e=>{
 const a=e.target.closest("[data-action]")?.dataset.action;if(!a)return;
 if(a==="start"){const mode=$("modalPanel").querySelector('input[name="mode"]:checked')?.value||lastSetup.mode,difficulty=$("modalPanel").querySelector('input[name="difficulty"]:checked')?.value||lastSetup.difficulty;start(difficulty,lastSetup.collectMode,mode)}
 if(a==="shop"){shopMenu();return}
 if(a==="shop-back"){shopBack();return}
 if(a.startsWith("buy-")){if(buyItem(a.slice(4)))shopMenu();return}
 if(a.startsWith("shop-category-")){const id=a.slice(14);if(shopTabs[id]){shopCategory=id;shopMenu();const list=$("modalPanel").querySelector(".shop-list");if(list)list.scrollTop=0}return}
 if(a.startsWith("equip-")){const id=a.slice(6),d=SHOP[id];if(d&&equipItem(profile[slotKey(d.type)]===id?"":id,d.type))shopMenu();return}
 if(a.startsWith("unequip-")){if(equipItem("",a.slice(8)))shopMenu();return}
 if(a==="resume")close();if(a==="home")startMenu();if(a==="guide")guide();if(a==="guide-back")returnFromGuide();
 if(a==="settings")settingsMenu();if(a==="settings-back"){if(g?.active)pauseMenu();else startMenu()}
 if(a==="fullscreen")$("full").onclick();
 if(a==="restart"&&g)start(g.difficulty,lastSetup.collectMode,g.mode);if(a==="practice")practiceMenu();if(a.startsWith("practice-"))practiceAction(a)
});
$("practiceTools").onclick=()=>practiceMenu();
$("tacticTool").onclick=toggleTactic;
$("home").onclick=()=>g?.active?pauseMenu():startMenu();
$("pause").onclick=()=>g?.active?(paused?close():pauseMenu()):startMenu();
$("deck").onclick=guide;$("help").onclick=guide;
$("speed").onclick=()=>setSpeed(rate===1?1.5:rate===1.5?2:1);
$("full").onclick=async()=>{try{if(document.fullscreenElement){await document.exitFullscreen();return}if(document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen();return}if(document.documentElement.webkitRequestFullscreen){document.documentElement.webkitRequestFullscreen();return}toast("此瀏覽器限制全螢幕，建議橫向遊玩或加入主畫面")}catch{toast("此瀏覽器限制全螢幕，建議橫向遊玩")}};
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(screen==="battle"&&g?.tacticMode){cancelTactic();return}if(screen==="shop"){shopBack()}else if(screen==="settings"){if(g?.active)pauseMenu();else startMenu()}else if(screen==="setup")startMenu();else if(screen==="guide")returnFromGuide();else if(g?.active)(paused?close():pauseMenu());return}if(e.target.tagName==="SELECT"||e.target.tagName==="INPUT"||paused)return;if(/^[1-4]$/.test(e.key)){e.preventDefault();select(+e.key-1)}if(e.code==="Space"){e.preventDefault();launchUlt()}});
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function start(difficulty="alert",collectMode=false,mode="story"){
 difficulty=({easy:"drill",normal:"alert",hard:"terror"})[difficulty]||difficulty;if(!CONFIG[difficulty])difficulty="alert";if(!MODES[mode])mode="story";
 const conf=CONFIG[difficulty],loadout=takeLoadout(mode),tactic=mode==="practice"?"potion":SHOP[profile.equippedTactic]?.type==="tactic"&&profile.inventory[profile.equippedTactic]>0?profile.equippedTactic:"";lastSetup={difficulty,mode,collectMode};savePreferences();
 g={active:true,difficulty,mode,conf,collectMode,energy:mode==="practice"?DATA.energy.practiceCap:DATA.energy.initial+(loadout==="energy"?20:0),energyTick:0,home:100+(loadout==="home"?20:0),maxHome:100+(loadout==="home"?20:0),prep:mode==="practice"?0:DATA.prep,loadout,tactic,tacticUsed:false,tacticMode:false,transferSource:null,focusTarget:null,focusUntil:0,medalUsed:false,coinsEarned:0,assault:null,kills:0,hand:[...INITIAL],deck:[...DATA.deck.slice(4)],discard:[],cats:[],enemies:[],corpses:[],shots:[],fx:[],particles:[],pickups:[],clock:0,wave:1,waveTime:0,between:0,schedule:[],totalSpawn:0,spawned:0,lastHud:0,pickupTimer:8,score:0,waveClear:false,bossEntries:0,bossKills:0,souls:0,soulOrigin:null,soulRevives:0,soulLockUntil:0};
 selected=-1;hover=null;$("status").textContent=dragTip;setSpeed(defaultRate);if(mode!=="practice")makeWave(1);renderHand();hud();updateGrid();close();sound("deploy");notice(mode==="practice"?"自由練習 · 點左側練習工具":"戰前布陣 · "+DATA.prep+" 秒"+(loadout?" · "+SHOP[loadout].name:""))
}
function generateWave(w){
 const stage=Math.min(4,w-1),extra=g.mode==="endless"?Math.max(0,w-5):0;
 const base=[5,9,18,26,34][stage]+extra*2.1;
 const n=Math.min(75,Math.max(3,Math.round(base*g.conf.count))),a=[];
 const interval=Math.max(.58,[3.8,3.1,2.25,1.78,1.40][stage]*g.conf.interval*Math.max(.63,1-extra*.015));
 const first=w===1?2.5:2.0;
 const top=Math.floor(Math.random()*4),focus=[top,top+1],burstStart=w>=3?Math.floor(n*.57):n,burstEnd=Math.min(n,burstStart+Math.max(5,Math.round(n*.32)));
 const order=shuffle([0,1,2,3,4]),bossWave=g.mode==="endless"?w%5===0:w===5||(g.conf.elite>=3&&w===4);
 let time=first,burstFirst=0,burstLast=0;
 for(let i=0;i<n;i++){
  const rush=i>=burstStart&&i<burstEnd;let id="zombie";
  // First wave is pure basics on all settings. Gradually teach armor, beams and curse.
  if(w>=2&&i%(w===2?6:g.conf.elite>=3?4:5)===2)id="tank";
  if(w>=3&&i%5===3)id="robot";
  if(w>=4&&i%(g.conf.elite>=3?6:7)===4)id="witch";
  if(rush&&i===burstStart&&w>=4)id="witch";
  if(rush&&i===burstStart+1)id=w>=3?"robot":id;
  if(rush&&i===burstStart+2&&w>=4)id="tank";
  let lane=rush?focus[(i-burstStart)%2]:order[i%5];
  if(id==="tank")lane=Math.min(lane,3);
  a.push({at:time,id,r:lane,rush});
  if(rush){if(i===burstStart)burstFirst=time;burstLast=time}
  time+=interval*(rush?.32:1);
 }
 g.assault=w>=3?{start:burstFirst,end:burstLast,lanes:focus}:null;
 if(bossWave){const at=Math.max(10,a[Math.floor((a.length-1)*.77)].at+interval*.3);a.push({at,id:"boss",r:Math.floor(Math.random()*4)});a.sort((x,y)=>x.at-y.at)}
 return a
}
function makeWave(w){
 g.wave=w;g.waveTime=0;g.between=0;g.waveClear=false;g.schedule=generateWave(w);g.totalSpawn=g.schedule.length;g.spawned=0;
 const title=g.mode==="story"?STORY_WAVES[w-1]:(w%5===0?"毀滅博士再臨":"亡靈攻勢");
 notice("第 "+w+" 波 · "+title);hud()
}
function drawCard(){if(!g.deck.length){g.deck=shuffle(g.discard.splice(0));}return g.deck.shift()||"archer"}
function cardMarkup(id,i){const d=H[id];return `<button type="button" class="card" data-i="${i}" aria-label="${d.name}，${d.cost} 能量" title="${d.name} | ${d.desc}" style="--role:${d.color}"><img class="card-art" src="${path(id+"-0.webp")}" alt="" draggable="false"><span class="role">${d.role}</span><span class="cost">🐾 ${d.cost}</span><span class="card-name">${d.name}</span></button>`}
function renderHand(){const ids=g?.hand||INITIAL;$("hand").innerHTML=ids.map(cardMarkup).join("");$("deckCount").textContent=(g?.deck.length??8)+" 張";updateCardState()}
function updateCardState(){const ids=g?.hand||INITIAL;[...$("hand").children].forEach((el,i)=>{el.classList.toggle("selected",selected===i);el.classList.toggle("unaffordable",!!g&&g.energy<H[ids[i]].cost);el.setAttribute("aria-pressed",String(selected===i))});$("refresh").disabled=!g||g.energy<10}
function select(i){if(!g?.active||paused)return;cancelTactic();const d=H[g.hand[i]];if(!d)return;if(g.energy<d.cost){toast("能量不足 · 需要 "+d.cost);return}selected=selected===i?-1:i;sound("deploy");updateCardState();updateGrid();$("status").textContent=selected<0?"向右拖曳角色，或點選卡牌再點格子":d.name+" · "+(d.range?("火力 "+d.range+" 格"):"能量支援")+" · 拖曳或點空格部署"}
const dragTip="拖曳卡牌部署；同角色貓咪拖合升級";
const unitArt=u=>u?.evolved?"evo-"+u.id:u?.id;
function dragCell(e){return document.elementFromPoint(e.clientX,e.clientY)?.closest(".cell")||null}
function canMerge(source,target){return !!(g?.active&&source&&target&&source!==target&&source.hp>0&&target.hp>0&&source.side==="cat"&&target.side==="cat"&&g.cats.includes(source)&&g.cats.includes(target)&&source.id===target.id&&Number.isSafeInteger(source.level+target.level))}
function mergeCats(source,target){
 if(!canMerge(source,target)||paused)return false;
 const oldLevel=target.level,sourceLevel=source.level,newLevel=source.level+target.level,wasEvolved=target.evolved,sourceArt=unitArt(source),fromX=source.x,fromR=source.r;
 const remain=(source.xp||0)+(target.xp||0);
 target.kills+=source.kills;target.charge=Math.max(source.charge||0,target.charge||0);
 target.specialAt=Math.max(source.specialAt||0,target.specialAt||0);
 target.supplyAt=Math.max(source.supplyAt||0,target.supplyAt||0);target.cool=Math.max(source.cool||0,target.cool||0);target.cast=null;
 source.hp=0;source.cast=null;source.mergedInto=target;g.cats=g.cats.filter(u=>u!==source); // remove rather than kill: no refund, corpse, count or extra energy.
 setCatLevel(target,newLevel,true);target.xp=Math.min(Math.max(0,xpNeeded(newLevel)-1),remain);target.burn=null;target.hit=0;
 fx({type:"mergeFlow",x:fromX,y:fromR+.5,tx:target.x,ty:target.r+.5,id:sourceArt,dur:.58});
 ring(target.x,target.r+.62,"#ffe9a0",.95,1.35);spark(target.x,target.r+.4,"#ffe7a0",28);spark(target.x,target.r+.45,"#8cfbff",20);sound("level");
 notice((!wasEvolved&&target.evolved?"合體進化！ · ":"合體成功 · ")+target.d.name+" Lv."+oldLevel+" + "+sourceLevel+" → Lv."+newLevel);
 selected=-1;hover=null;updateCardState();updateGrid();hud();$("status").textContent=target.d.name+" Lv."+target.level+" · 生命全滿";return true
}
function movePreview(e,cell){
 const preview=$("dragPreview");preview.style.left=e.clientX+"px";preview.style.top=e.clientY+"px";
 const unitMode=drag?.kind==="unit",target=cell?catAt(+cell.dataset.r,+cell.dataset.c):null;
 const valid=unitMode?canMerge(drag.source,target):!!cell&&!target&&!enemyAt(+cell.dataset.r,+cell.dataset.c);
 preview.classList.toggle("valid",valid);preview.classList.toggle("blocked",!!cell&&!valid);
 $("dragLabel").textContent=unitMode?(valid?"合體 → Lv."+ (drag.source.level+target.level):"Lv."+drag.source.level):"";
 hover=cell?{r:+cell.dataset.r,c:+cell.dataset.c}:null;updateGrid()
}
function cancelDrag(restore=true){
 if(!drag)return;const a=drag;drag=null;$("dragPreview").hidden=true;$("dragLabel").textContent="";a.el.classList.remove("dragging");hover=null;
 if(a.moved){suppressDragClick=true;if(restore&&g===a.game){selected=a.previous>=0&&g.energy>=H[g.hand[a.previous]].cost?a.previous:-1;updateCardState();updateGrid();$("status").textContent=selected<0?dragTip:H[g.hand[selected]].name+" · 點空格部署"}}
 updateGrid();if(a.el.hasPointerCapture?.(a.id))try{a.el.releasePointerCapture(a.id)}catch{}
}
document.addEventListener("pointerdown",()=>{if(!drag)suppressDragClick=false},true);
document.addEventListener("click",e=>{if(suppressDragClick&&e.detail!==0){suppressDragClick=false;e.preventDefault();e.stopImmediatePropagation()}},true);
$("hand").addEventListener("click",e=>{if(drag?.moved)return;const i=e.target.closest(".card")?.dataset.i;if(i!==undefined)select(+i)});
function mayDrag(e){return !!(g?.active&&!paused&&!drag&&e.isPrimary!==false&&!(e.pointerType==="mouse"&&e.button!==0))}
$("hand").addEventListener("pointerdown",e=>{
 const el=e.target.closest(".card");if(!el||!mayDrag(e))return;
 cancelTactic();const i=+el.dataset.i;drag={kind:"card",i,card:g.hand[i],game:g,el,previous:selected,x:e.clientX,y:e.clientY,id:e.pointerId,moved:false,allowed:false};
});
grid.addEventListener("pointerdown",e=>{
 const el=e.target.closest(".cell");if(!el||!mayDrag(e)||g.tacticMode)return;
 const source=catAt(+el.dataset.r,+el.dataset.c);if(!source)return;
 drag={kind:"unit",source,game:g,el,previous:selected,x:e.clientX,y:e.clientY,id:e.pointerId,moved:false,allowed:false};
});
document.addEventListener("pointermove",e=>{
 if(!drag||drag.id!==e.pointerId)return;const a=drag,unit=a.kind==="unit";
 if(!a.moved&&Math.hypot(e.clientX-a.x,e.clientY-a.y)>6){
  a.moved=true;a.allowed=g===a.game&&g.active&&!paused&&(unit?(a.source.hp>0&&g.cats.includes(a.source)):(g.hand[a.i]===a.card&&g.energy>=H[a.card].cost));
  if(!a.allowed){toast(unit?"此角色已離場":"能量不足 · 需要 "+H[a.card].cost);return}
  selected=unit?-1:a.i;a.el.classList.add("dragging");$("dragArt").src=path((unit?unitArt(a.source):a.card)+"-0.webp");$("dragLabel").textContent=unit?"Lv."+a.source.level:"";$("dragPreview").hidden=false;
  try{a.el.setPointerCapture?.(a.id)}catch{}updateCardState();$("status").textContent=unit?(a.source.d.name+" Lv."+a.source.level+" · 拖到同角色貓咪合體"):(H[a.card].name+" · 放手部署於空置格")
 }
 if(a.moved&&a.allowed){if(unit&&(a.source.hp<=0||!g.cats.includes(a.source))){cancelDrag();return}e.preventDefault();movePreview(e,dragCell(e))}
},{passive:false});
document.addEventListener("pointerup",e=>{
 if(!drag||drag.id!==e.pointerId)return;const a=drag;
 if(!a.moved){cancelDrag(false);return}
 const cell=a.allowed?dragCell(e):null;
 if(a.kind==="unit"&&a.allowed&&g===a.game&&g.active&&!paused){
  const target=cell?catAt(+cell.dataset.r,+cell.dataset.c):null;
  if(canMerge(a.source,target)){cancelDrag(false);mergeCats(a.source,target);return}
  if(cell&&target!==a.source)toast("只可與相同職業的角色合體")
 }else if(cell&&g===a.game&&g.active&&!paused&&g.hand[a.i]===a.card&&g.energy>=H[a.card].cost){
  const r=+cell.dataset.r,c=+cell.dataset.c;
  if(!catAt(r,c)&&!enemyAt(r,c)){selected=a.i;cancelDrag(false);tap(r,c);return}
  toast("此格已被佔用")
 }
 cancelDrag();
});
document.addEventListener("pointercancel",e=>{if(drag?.id===e.pointerId)cancelDrag()});
for(const surface of [$("hand"),grid])surface.addEventListener("lostpointercapture",e=>{if(drag?.id===e.pointerId&&drag.moved)cancelDrag()});
window.addEventListener("blur",()=>cancelDrag());
$("refresh").onclick=()=>{if(!g?.active||paused||g.energy<10||drag?.moved)return;cancelTactic();if(g.mode!=="practice")g.energy-=10;g.discard.push(...g.hand);g.hand=Array.from({length:4},drawCard);selected=-1;renderHand();updateGrid();hud();toast("已更換四張卡牌")};
const catAt=(r,c)=>g?.cats.find(u=>u.hp>0&&u.r===r&&u.c===c);
const largeEnemy=e=>e.side==="enemy"&&(e.id==="tank"||e.id.startsWith("boss"));
const enemyHasLane=(e,r)=>r>=e.r&&r<e.r+(largeEnemy(e)?2:1);
const frontX=e=>e.x-(largeEnemy(e)?.82:0);
const rearX=e=>e.x+(largeEnemy(e)?.82:0);
const occupiedBy=(e,r,c)=>e.hp>0&&enemyHasLane(e,r)&&(largeEnemy(e)?[Math.round(e.x)-1,Math.round(e.x)].includes(c):Math.abs(e.x-c-.5)<.65);
const enemyAt=(r,c)=>g?.enemies.some(e=>occupiedBy(e,r,c));
const rowDistance=(e,r)=>r<e.r?e.r-r:r>e.r+(largeEnemy(e)?1:0)?r-e.r-(largeEnemy(e)?1:0):0;
const nearestLane=(e,r)=>clamp(r,e.r,e.r+(largeEnemy(e)?1:0));
function impactDistance(e,x,r){return Math.max(0,frontX(e)-x,x-rearX(e))+rowDistance(e,r)}
function updateGrid(){
 const merging=drag?.kind==="unit"&&drag.moved&&drag.allowed;
 for(const cell of cells){
  const r=+cell.dataset.r,c=+cell.dataset.c,u=catAt(r,c),bad=!!u||enemyAt(r,c);
  const match=merging&&canMerge(drag.source,u),under=!!hover&&r===hover.r&&c===hover.c;
  cell.classList.toggle("occupied",!!u);cell.classList.toggle("tank-cell",!!g?.enemies.some(e=>e.id==="tank"&&occupiedBy(e,r,c)));
  cell.classList.toggle("boss-cell",!!g?.enemies.some(e=>e.id==="boss"&&occupiedBy(e,r,c)));
  cell.classList.toggle("selectable",selected>=0&&!bad);cell.classList.toggle("invalid",selected>=0&&bad);
  cell.classList.toggle("drop-target",!!drag?.allowed&&under);
  cell.classList.toggle("merge-match",!!match);cell.classList.toggle("merge-target",!!match&&under);cell.classList.toggle("merge-source",!!merging&&u===drag.source);cell.classList.toggle("merge-invalid",!!merging&&under&&!match&&u!==drag.source);
  cell.classList.toggle("tactical-valid",!!g?.tacticMode&&tacticValid(r,c));cell.classList.toggle("tactical-area",!!g?.tacticMode&&!!hover&&tacticAreaCell(r,c,hover));cell.classList.toggle("tactical-source",!!g?.tacticMode&&u===g.transferSource&&!!u);
  cell.classList.toggle("charge-ready",u?.id==="mage"&&u.charge>=DATA.charge);let inRange=false;if(hover&&selected>=0&&g){let d=H[g.hand[selected]];inRange=c>=hover.c&&(d.id==="cannon"?c-hover.c+Math.abs(r-hover.r)<=d.range:r===hover.r&&c<=hover.c+d.range)}cell.classList.toggle("range",inRange);
  cell.setAttribute("aria-label",`第 ${r+1} 行第 ${c+1} 格${u?"，"+u.d.name+" Lv."+u.level+"，拖曳同角色合體（不限等級）":""}`)
 }
}
function createCat(id,r,c,level=1){
 const d=H[id],u={uid:++serial,id,d,r,c,x:c+.5,hp:d.hp,maxHP:d.hp,level:1,kills:0,xp:0,evolved:false,age:0,cool:.2,hit:0,action:0,actionMax:1,pose:0,charge:0,supplyAt:5,appear:.45,side:"cat",cast:null,specialAt:0,shield:0,maxShield:0,ward:0};
 g.cats.push(u);if(level>1)setCatLevel(u,level,true);
 ring(u.x,r+.64,"#fff7b2",.65,1.05);spark(u.x,r+.5,"#ffeca1",13);sound("deploy");return u
}
// One tactical consumable per non-practice match; invalid or cancelled targeting is free.
const tacticCats=(r,c,kind)=>g.cats.filter(u=>u.hp>0&&Math.abs(u.r-r)<=1&&Math.abs(u.c-c)<=1&&(kind==="potion"?u.hp<u.maxHP-.001:u.burn?.left>0));
const tacticFoes=r=>g.enemies.filter(e=>e.hp>0&&e.id!=="boss"&&enemyHasLane(e,r));
const focusAt=(r,c)=>g.enemies.filter(e=>occupiedBy(e,r,c)&&!(e.invincible>0)).sort((a,b)=>Math.abs(a.x-c-.5)-Math.abs(b.x-c-.5)||a.hp-b.hp)[0];
function transferValid(u,r,c){return u?.hp>0&&Math.abs(u.r-r)+Math.abs(u.c-c)<=3&&!catAt(r,c)&&!enemyAt(r,c)}
function tacticValid(r,c){
 if(!g?.tacticMode)return false;
 switch(g.tactic){case "potion":case "purify":return tacticCats(r,c,g.tactic).length>0;
 case "transfer":return g.transferSource?.hp>0?transferValid(g.transferSource,r,c):!!catAt(r,c);
 case "frost":return tacticFoes(r).length>0;case "focus":return !!focusAt(r,c);default:return false}
}
function tacticAreaCell(r,c,at){return ["potion","purify"].includes(g.tactic)?Math.abs(r-at.r)<=1&&Math.abs(c-at.c)<=1:g.tactic==="frost"?r===at.r:r===at.r&&c===at.c}
function updateTacticHUD(){
 const d=SHOP[g?.tactic],tool=$("tacticTool"),hint=$("tacticHint");
 tool.hidden=!(g?.active&&d);tool.disabled=!g?.active||!d||g.tacticUsed||g.prep>0;
 tool.classList.toggle("targeting",!!g?.tacticMode);tool.setAttribute("aria-pressed",String(!!g?.tacticMode));
 if(d){const img=$("tacticIcon"),src=shopArt(d.id);if(img.getAttribute("src")!==src)img.src=src;tool.title=d.name+" · "+(g.tacticUsed?"已使用":g.prep>0?"戰鬥開始後可使用":d.desc);
 $("tacticLabel").textContent=g.tacticUsed?"已使用":g.tacticMode?"取消瞄準":d.short}
 hint.hidden=!g?.tacticMode;if(g?.tacticMode)hint.textContent=(g.tactic==="transfer"&&g.transferSource?.hp>0?"點選 3 格內空位 · 再點原角色取消選取":d.hint)+"  ·  再點道具取消";
}
function cancelTactic(){if(!g?.tacticMode)return;g.tacticMode=false;g.transferSource=null;hover=null;updateTacticHUD();updateGrid()}
function toggleTactic(){
 if(!g?.active||paused||g.tacticUsed||!SHOP[g.tactic]||g.prep>0)return;
 if(g.tacticMode){cancelTactic();return}
 if(g.mode!=="practice"&&!(profile.inventory[g.tactic]>0)){toast("道具庫存不足");return}
 cancelDrag();selected=-1;hover=null;g.tacticMode=true;g.transferSource=null;updateCardState();updateTacticHUD();updateGrid();sound("deploy")
}
function spendTactic(){
 if(g.mode!=="practice"){const id=g.tactic;if(!(profile.inventory[id]>0))return false;profile.inventory[id]--;if(!profile.inventory[id]&&profile.equippedTactic===id)profile.equippedTactic="";saveProfile();g.tacticUsed=true}
 cancelTactic();hud();return true
}
function tacticTap(r,c){
 const id=g.tactic;if(!g.tacticMode||g.tacticUsed||g.prep>0)return;
 if(g.mode!=="practice"&&!(profile.inventory[id]>0)){cancelTactic();toast("道具庫存不足");return}
 if(id==="transfer"){
  if(!g.transferSource?.hp||g.transferSource.hp<=0){const u=catAt(r,c);if(!u){toast("請先選擇一位仍在場的貓咪");return}g.transferSource=u;updateTacticHUD();updateGrid();return}
  const u=g.transferSource;if(catAt(r,c)===u){g.transferSource=null;updateTacticHUD();updateGrid();return}
  if(!transferValid(u,r,c)){toast("請選擇距離 3 格內的空位");return}
  ring(u.x,u.r+.5,"#a18dff",.9,1.15);spark(u.x,u.r+.5,"#b6b4ff",18);u.r=r;u.c=c;u.x=c+.5;u.cast=null;ring(u.x,r+.5,"#c2a1ff",.9,1.15);spark(u.x,r+.5,"#e2d0ff",22);label(u.x,r+.25,"轉移","#e4d1ff");
 }else if(id==="potion"||id==="purify"){
  const units=tacticCats(r,c,id);if(!units.length){toast(id==="potion"?"範圍內沒有受傷貓咪":"範圍內沒有灼傷貓咪");return}
  const color=id==="potion"?"#82ffab":"#e4faff";fx({type:"tacticZone",x:c+.5,y:r+.5,color,r0:Math.max(0,r-1),r1:Math.min(5,r+2),c0:Math.max(0,c-1),c1:Math.min(9,c+2),dur:1.2});
  for(const u of units){if(id==="potion"){const heal=Math.min(u.maxHP-u.hp,u.maxHP*.35);u.hp+=heal;label(u.x,u.r+.25,"+"+Math.round(heal),color)}else{u.burn=null;label(u.x,u.r+.25,"淨化",color)}ring(u.x,u.r+.55,color,.8,.85);spark(u.x,u.r+.5,color,12)}
 }else if(id==="frost"){
  const foes=tacticFoes(r);if(!foes.length){toast("此行沒有可凍結的敵人 · 首領免疫");return}
  fx({type:"tacticZone",x:4.5,y:r+.5,color:"#9ceaff",r0:r,r1:r+1,c0:0,c1:9,dur:1.4});
  for(const e of foes){e.frozenUntil=Math.max(e.frozenUntil||0,g.clock+5);e.moving=false;ring(e.x,e.r+(largeEnemy(e)?1:.5),"#9ceaff",.85,largeEnemy(e)?1.4:.8);spark(e.x,e.r+.5,"#d1fbff",14);label(e.x,e.r+.2,"冰封 5s","#bdf4ff")}
 }else if(id==="focus"){
  const e=focusAt(r,c);if(!e){toast("請點選可受傷的敵人");return}
  g.focusTarget=e;g.focusUntil=g.clock+10;ring(e.x,e.r+(largeEnemy(e)?1:.5),"#ffd56e",1.1,largeEnemy(e)?1.6:.9);label(e.x,e.r+.2,"集火 10s","#ffdfa2")
 }else return;
 spendTactic();sound("pickup");notice(SHOP[id].name+" · 已發動"+(g.mode==="practice"?"（免費試用）":""));updateGrid()
}
function tap(r,c){
 if(!g?.active||paused)return;
 if(g.tacticMode){tacticTap(r,c);return}
 // Collectibles are separate from resource production; tap the cell that contains one.
 if(g.collectMode&&selected<0){let p=g.pickups.find(p=>p.r===r&&p.c===c);if(p){collect(p);return}}
 const u=catAt(r,c);
 if(selected<0){if(u?.id==="mage"&&u.charge>=DATA.charge){launchUlt(u);return}if(u){toast(u.d.name+"  Lv."+u.level+" · HP "+Math.ceil(u.hp)+"/"+Math.ceil(u.maxHP)+" · EXP "+(u.xp||0)+"/"+xpNeeded(u.level)+" · 擊殺 "+u.kills+(u.evolved&&u.d.special?" · 技能 "+Math.ceil(u.specialAt)+"s":"")+(u.id==="mage"?" · 蓄力 "+Math.floor(100*u.charge/DATA.charge)+"%":""));return}toast("請先選擇卡牌");return}
 const id=g.hand[selected],d=H[id];if(g.energy<d.cost){toast("能量不足");return}
 if(u||enemyAt(r,c)){toast("此格已被佔用");return}
 if(g.mode!=="practice")g.energy-=d.cost;
 const medal=g.loadout==="medal"&&!g.medalUsed&&id!=="chef"&&g.mode!=="practice";if(medal)g.medalUsed=true;
 createCat(id,r,c,medal?3:1);if(medal)notice("勇者徽章 · 首位戰鬥貓咪 Lv.3");g.discard.push(id);g.hand[selected]=drawCard();selected=-1;hover=null;renderHand();updateGrid();hud();$("status").textContent=d.name+" 已部署 · 可以選擇下一張卡牌"
}
function bossFormForWave(){
 if(g.mode==="practice")return "axe";
 if(g.mode==="endless")return g.wave>=10||(g.wave>=5&&g.conf.elite>=3)?"glove":"axe";
 return g.wave>=5&&g.conf.elite>=2?"glove":"axe"
}
function spawn(id,r,x=8.82,scale=1){
 const requestedHigh=id==="boss-high";if(requestedHigh)id="boss";
 if(!g?.active||!E[id]||g.enemies.filter(e=>e.hp>0).length>=MAX_ENEMIES)return null;
 const bossForm=id==="boss"?(requestedHigh?"glove":bossFormForWave()):null;
 if(id==="boss"){
  if(g.enemies.some(e=>e.id==="boss"&&e.hp>0))return null;
  g.corpses=g.corpses.filter(e=>!e.id.startsWith("boss"));g.bossEntries++;
 }
 const base=bossForm==="glove"?BOSS_ADVANCED:E[id],progress=Math.max(0,g.wave-1),stage=Math.min(4,progress),extra=g.mode==="endless"?Math.max(0,progress-4):0;
 const growth=g.mode==="practice"?1:id==="boss"?1+progress*.045:[.82,1,1.35,1.75,2.15][stage]+extra*.09;
 const atkGrowth=g.mode==="practice"?1:id==="boss"?1+progress*.025:[.82,.96,1.10,1.30,1.50][stage]+extra*.035;
 const d={...base,atk:base.atk*g.conf.atk*atkGrowth,cool:base.cool*g.conf.cool};
 const hp=base.hp*g.conf.hp*growth*scale,shield=0;
 let row=clamp(Math.round(r),0,id==="tank"||id==="boss"?3:4);
 if(id==="boss"&&x===8.82){
  const freeRows=[0,1,2,3].filter(top=>![top,top+1].some(lane=>catAt(lane,7)||catAt(lane,8)));
  if(g.mode!=="practice"&&!freeRows.includes(row)&&freeRows.length)row=freeRows[Math.floor(Math.random()*freeRows.length)];
  x=([row,row+1].some(lane=>catAt(lane,7)||catAt(lane,8)))?9.3:8;
 }
 if(id==="tank"&&x===8.82)x=9.3; // enter from the right, never spawn on top of a defender
 const e={uid:++serial,id,d,r:row,x:clamp(x,.4,id==="tank"||id==="boss"?9.35:8.85),hp,maxHP:hp,shield,maxShield:shield,age:0,cool:.45,hit:0,action:0,actionMax:1,moving:true,walk:0,side:"enemy",appear:.35,cast:null,bossForm,ultUsed:false,finalUsed:false,invincible:id==="boss"?BOSS_IMMUNITY:0,invHitAt:-10,block:0,blockCooldown:2.4,axeFlight:0,rangedCooldown:1.5,patrolAnchor:clamp(x,5.65,8),patrolDir:-1,summonCooldown:5,summonCount:0,chargeRush:0};
 g.enemies.push(e);ring(Math.min(e.x,8.82),e.r+(id==="tank"||id==="boss"?1.65:.65),id==="boss"?"#e7a2ff":"#b389ee",.5,.65);
 if(id==="boss")notice("毀滅博士 · "+(bossForm==="glove"?"終焉主宰":"巨斧戰士")+" 登場！ · 無敵 20 秒");
 return e
}
function waveTime(dt){
 if(g.mode==="practice")return;
 if(!g.waveClear){g.waveTime+=dt*armySpeed();
 while(g.schedule.length&&g.schedule[0].at<=g.waveTime){let s=g.schedule[0];const e=spawn(s.id,s.r,8.82,s.rush?1.22:1);if(!e)break;if(s.rush&&s.id==="zombie")e.chargeRush=6;g.schedule.shift();g.spawned++}
 if(!g.schedule.length&&!g.enemies.some(e=>e.hp>0)){g.waveClear=true;g.between=5;notice("第 "+g.wave+" 波已守住！")}
 }else{g.between-=dt;if(g.between<=0){if(g.mode==="story"&&g.wave>=DATA.waves){finish(true)}else makeWave(g.wave+1)}}
}
const energyCap=()=>g?.mode==="practice"?DATA.energy.practiceCap:DATA.energy.cap;
function chefYield(u){
 const before=g.cats.filter(a=>a.id==="chef"&&a.hp>0&&a.uid<u.uid).length;
 return (u.evolved?20:10)*(before>=2?.5:1)
}
function gainEnergy(amount,x,r){
 const gained=Math.max(0,Math.min(amount,energyCap()-g.energy));g.energy+=gained;
 if(gained>0&&x!==undefined){label(x,r+.25,"+"+gained+" 能量","#b4f8ff");spark(x,r+.4,"#8af6ff",10)}hud();return gained
}
function collect(p){let i=g.pickups.indexOf(p);if(i<0)return;g.pickups.splice(i,1);gainEnergy(p.value,p.c+.5,p.r);ring(p.c+.5,p.r+.5,"#fffac2",.45,.7);sound("pickup")}
function pickup(x,r){
 if(!g.collectMode)return;let c=clamp(Math.floor(x),0,8);
 if(g.pickups.some(p=>p.c===c&&p.r===r))return;g.pickups.push({c,r,value:5,life:14,age:0})
}
function tickResources(dt){
 if(g.mode==="practice"){g.energy=DATA.energy.practiceCap;g.energyTick=0;for(const p of g.pickups){p.life-=dt;p.age+=dt}g.pickups=g.pickups.filter(p=>p.life>0);return}g.energyTick+=dt;while(g.energyTick>=5){g.energyTick-=5;const gained=gainEnergy(10);if(gained)label(0.7,.25,"+"+gained+" 能量","#b4f8ff")}
 if(g.collectMode){g.pickupTimer-=dt;if(g.pickupTimer<=0){g.pickupTimer=9;pickup(Math.floor(Math.random()*9)+.5,Math.floor(Math.random()*5))}}
 for(const p of g.pickups){p.life-=dt;p.age+=dt}g.pickups=g.pickups.filter(p=>p.life>0)
}
function targetFor(u){
 const dist=e=>Math.max(0,frontX(e)-u.x)+(u.id==="cannon"?rowDistance(e,u.r):0);
 const a=g.enemies.filter(e=>e.hp>0&&(u.id==="cannon"||enemyHasLane(e,u.r))&&rearX(e)>=u.x-.35&&dist(e)<=u.d.range+.08);
 if(g.focusUntil>g.clock&&a.includes(g.focusTarget))return g.focusTarget;
 a.sort((a,b)=>u.id==="mage"?b.x-a.x:dist(a)-dist(b));return a[0]
}
function damageEnemy(e,amount,u){
 if(!e||e.hp<=0)return;
 if(e.invincible>0){if(g.clock-e.invHitAt>=.55){e.invHitAt=g.clock;label(e.x,e.r+.15,"無敵","#c5ffdf");ring(e.x,e.r+1,"#91ffd7",.3,1.35)}return}
 let harm=amount*(1-(e.d.armor||0));
 if(e.id==="boss"&&e.bossForm==="axe"&&e.block>0){harm*=u?.id==="guard"?.65:.30;fx({type:"blockSpark",x:e.x-.42,y:e.r+.45,dur:.34});label(e.x,e.r+.12,"擋格","#ffe491");sound("guard")}
 if(e.shield>0){const n=Math.min(e.shield,harm);e.shield-=n;harm-=n;ring(e.x,e.r+.45,"#d7a6ff",.32,.58);if(e.shield<=0){label(e.x,e.r+.12,"破盾","#ffd1ff");spark(e.x,e.r+.46,"#db8cff",19)}}e.hp-=harm;e.hit=.25;label(e.x,e.r+.16,Math.round(harm)||"盾","#fff1c4");
 if(e.hp<=0){
  e.hp=0;g.kills++;earnCoins(e);g.score+=Math.round(e.d.hp);if(u){while(u.mergedInto)u=u.mergedInto;if(u.hp>0){u.kills++;grantXP(u,XP_REWARD[e.id]||1)}}
  for(const w of g.enemies)if(w.id==="witch"&&w.hp>0&&w!==e){const amt=e.maxHP*.01;w.hp=Math.min(w.maxHP,w.hp+amt);beam(e.x,e.r+.45,w.x,w.r+.43,"#76f5c0",.28,2);label(w.x,w.r+.14,"+"+Math.max(1,Math.round(amt)),"#8dffb7")}
  corpse(e);spark(e.x,e.r+.6,"#d3a5e9",14);if(g.collectMode&&g.kills%3===0)pickup(e.x,e.r);if(e.id==="boss"){const interrupted=isRitual(e.cast);e.cast=null;g.bossKills++;notice(interrupted?"毀滅博士已倒下 · 法陣解除！":"毀滅博士已倒下！");ring(e.x,e.r+.5,"#fff1cc",.8,2.7)}
 }else if(e.id==="boss")checkBossRitual(e);
}
function damageCat(u,n,e){
 if(!u||u.hp<=0)return;
 let harm=n*(u.id==="guard"?(u.evolved?.55:.75):1)*(u.ward>0?.8:1);
 if(u.shield>0){const absorbed=Math.min(harm,u.shield);u.shield-=absorbed;harm-=absorbed;ring(u.x,u.r+.53,"#b2eaff",.32,.60)}
 u.hp-=harm;u.hit=.27;label(u.x,u.r+.15,harm>0?"-"+Math.round(harm):"護盾","#ffacaf");if(u.id==="guard"||u.ward>0)ring(u.x,u.r+.53,"#87dcff",.22,.43);
 if(u.hp<=0)killCat(u)
}
function killCat(u,dissolve=false){
 if(!u||u.deadHandled||u.mergedInto)return;u.deadHandled=true;u.hp=0;u.cast=null;
 if(dissolve){fx({type:"dissolve",x:u.x,y:u.r+.5,dur:.85,id:unitArt(u),r:u.r,side:"cat"});spark(u.x,u.r+.45,"#79ffaa",22);spark(u.x,u.r+.45,"#ffe0af",10)}
 else{corpse(u);spark(u.x,u.r+.55,"#ffce96",12);label(u.x,u.r+.15,"失守","#ffd3cb")}
 if(u.id==="guard"){g.souls++;g.soulOrigin={r:u.r,c:u.c};fx({type:"soulRise",x:u.x,y:u.r+.6,dur:1.3});spark(u.x,u.r+.45,"#b2fbff",14);label(u.x,u.r+.12,"聖靈 +1","#d6ffff");hud()}
}
function resolveSouls(){
 if(g?.clock<g.soulLockUntil)return;
 while(g?.active&&g.souls>=SOULS_NEEDED){
  const origin=g.soulOrigin||{r:2,c:0},spots=[];
  for(let r=0;r<5;r++)for(let c=0;c<9;c++)if(!catAt(r,c)&&!enemyAt(r,c))spots.push({r,c});
  spots.sort((a,b)=>(Math.abs(a.r-origin.r)*10+Math.abs(a.c-origin.c))-(Math.abs(b.r-origin.r)*10+Math.abs(b.c-origin.c)));
  if(!spots.length)break;
  const {r,c}=spots[0];g.souls-=SOULS_NEEDED;g.soulRevives++;
  const u=createCat("guard",r,c,5);u.shield=u.maxShield=Math.round(u.maxHP*.25);
  fx({type:"soulRise",x:u.x,y:r+.65,dur:1.25});ring(u.x,r+.57,"#c1fbff",1.1,1.55);spark(u.x,r+.5,"#fff2b7",32);
  notice("20 聖靈凝聚 · 聖殿騎士 Lv.5 重新降臨！");sound("level")
 }
}
function setCatLevel(u,level,full=false){
 const before=u.maxHP,wasEvolved=u.evolved,oldCooldown=specialCooldown(u);u.level=level;
 if(u.level>=evolveLevel(u.id)&&!u.evolved){
  u.evolved=true;u.d=EVO[u.id];u.cast=null;u.specialAt=specialCooldown(u);u.appear=.4;u.evolveFlash=1.2;
  fx({type:"evolutionBurst",x:u.x,y:u.r+.55,dur:1.2});ring(u.x,u.r+.62,"#fff0ac",1.1,1.6);spark(u.x,u.r+.4,"#ffdc75",35);sound("level");notice("進化！ "+u.d.name+" · Lv."+u.level)
 }
 if(wasEvolved&&u.d.special){const next=specialCooldown(u);u.specialAt=clamp(u.specialAt-Math.max(0,oldCooldown-next),0,next)}
 u.maxHP=Math.round(u.d.hp*healthFactor(u.level));u.hp=full?u.maxHP:Math.min(u.maxHP,u.hp+Math.max(0,u.maxHP-before)+u.maxHP*.18);
 if(wasEvolved||!u.evolved){ring(u.x,u.r+.55,"#fff5a0",.75,.9);label(u.x,u.r+.13,"Lv."+u.level+" ↑","#fff48b");sound("level")}
}
function grantXP(u,amount){
 if(!u||u.hp<=0||amount<=0)return;
 u.xp=(u.xp||0)+amount;
 while(u.xp>=xpNeeded(u.level)){u.xp-=xpNeeded(u.level);setCatLevel(u,u.level+1)}
}
const power=u=>u.d.atk*attackFactor(u.level);
function animateAction(u,duration){u.action=u.actionMax=duration}
function activateSpecial(u){
 if(!u.evolved||!u.d.special||u.specialAt>0)return false;
 if(u.id==="guard"){
  u.shield=u.maxShield=Math.round(u.maxHP*.25);for(const a of g.cats)if(a.hp>0&&a.c===u.c&&Math.abs(a.r-u.r)===1){a.ward=Math.max(a.ward||0,6);ring(a.x,a.r+.55,"#a2eeff",.75,.85)}
  ring(u.x,u.r+.58,"#b6ecff",.85,1.1);label(u.x,u.r+.12,"神聖壁壘","#c6f5ff");sound("guard");animateAction(u,.72);
 }else if(u.id==="cannon"){
  const alive=g.enemies.filter(e=>e.hp>0);if(!alive.length)return false;
  const targets=[];for(let r=0;r<5;r++){const list=alive.filter(e=>enemyHasLane(e,r)).sort((a,b)=>a.x-b.x);if(list.length){targets.push(list[0]);if(list.length>1)targets.push(list.at(-1))}}
  // Fire two micro-missiles per occupied lane (up to 10), distribute across live enemies.
  const selectedTargets=targets.length?targets:alive;const count=Math.min(10,Math.max(5,selectedTargets.length*2));
  const harm=power(u)*.68;animateAction(u,1.05);notice("戰爭機甲 · 全域導彈轟炸！");sound("cannon");
  for(let i=0;i<count;i++){
   const e=selectedTargets[i%selectedTargets.length],tx=e.x,rr=e.r,dur=.65+Math.abs(tx-u.x)*.035;
   g.shots.push({type:"missile",x:u.x+.1,y:u.r+.36,tx,ty:rr+.53,age:-i*.065,dur,color:"#ffd78b",target:e,impact:()=>{const x=e.hp>0?e.x:tx,r=e.hp>0?e.r:rr;blast(x,r+.52,"#ffc36a",.95);for(const z of g.enemies)if(z.hp>0&&enemyHasLane(z,r)&&Math.abs(z.x-x)<=.83)damageEnemy(z,harm*(z===e?1:.55),u)}})
  }
 }else if(u.id==="mage"){
  const chosen=[],seen=new Set();
  for(let r=0;r<5;r++){const a=g.enemies.filter(e=>e.hp>0&&!(e.invincible>0)&&enemyHasLane(e,r)&&e.x<8.1&&!seen.has(e.uid)).sort((a,b)=>frontX(a)-frontX(b))[0];if(a){chosen.push(a);seen.add(a.uid)}}
  if(!chosen.length)return false;
  animateAction(u,.9);sound("witch");notice("時空大法師 · 時空放逐！");
  for(const e of chosen){
   let from=e.x,to=e.id==="boss"?Math.min(8.05,e.x+2):e.id==="tank"?8.05:8.8;
   // Do not cancel the timed boss ultimate; displacement still applies.
   if(!isRitual(e.cast))e.cast=null;e.x=Math.max(from,to);if(e.id==="boss")e.patrolAnchor=clamp(e.x,5.65,8);e.appear=.35;e.moving=!isRitual(e.cast);
   fx({type:"portal",x:from,y:e.r+.6,dur:.7});fx({type:"portal",x:e.x,y:e.r+.6,dur:.85});beam(from,e.r+.5,e.x,e.r+.5,"#d4a1ff",.42,4);label(e.x,e.r+.14,"時空放逐","#f7d8ff");
  }
 }else if(u.id==="chef"){
  const target=g.cats.filter(a=>a.hp>0&&a.hp<a.maxHP&&a!==u).sort((a,b)=>b.c-a.c||a.hp/a.maxHP-b.hp/b.maxHP)[0];if(!target)return false;
  const amount=Math.ceil(target.maxHP*.5);animateAction(u,.85);sound("chef");
  g.shots.push({type:"supply",x:u.x,y:u.r+.42,tx:target.x,ty:target.r+.42,age:0,dur:.65,color:"#a4ffbd",impact:()=>{let a=target;while(a.mergedInto)a=a.mergedInto;if(a.hp<=0)return;const heal=Math.min(a.maxHP-a.hp,amount);a.hp+=heal;ring(a.x,a.r+.58,"#8cffaf",.9,.95);spark(a.x,a.r+.46,"#a3ffc3",14);label(a.x,a.r+.13,"+"+Math.round(heal)+" HP","#aaffbc");grantXP(u,2)}})
 }else return false;
 u.specialAt=specialCooldown(u);return true
}
function tickCat(u,dt){
 if(u.burn?.left>0){u.burn.left-=dt;u.burn.next-=dt;if(u.burn.next<=0){u.burn.next+=1;damageCat(u,u.burn.damage,null);spark(u.x,u.r+.52,"#ff345b",5)}if(u.burn.left<=0)u.burn=null}
 if(u.hp<=0)return;
 u.age+=dt;u.appear=Math.max(0,u.appear-dt);u.hit=Math.max(0,u.hit-dt);u.action=Math.max(0,u.action-dt);u.ward=Math.max(0,(u.ward||0)-dt);u.evolveFlash=Math.max(0,(u.evolveFlash||0)-dt);
 if(u.evolved&&u.d.special)u.specialAt=Math.max(0,u.specialAt-dt);
 if(u.id==="chef"){
  u.supplyAt-=dt;if(u.supplyAt<=.55&&u.action===0){animateAction(u,.68)}
  if(u.supplyAt<=0){u.supplyAt+=5;gainEnergy(chefYield(u),u.x,u.r);grantXP(u,1);ring(u.x,u.r+.57,"#ffe084",.68,.9);fx({type:"food",x:u.x,y:u.r+.54,dur:.95});sound("chef")}
  activateSpecial(u);return
 }
 if(u.id==="mage"){let before=u.charge;u.charge=Math.min(DATA.charge,u.charge+dt);if(before<DATA.charge&&u.charge>=DATA.charge){ring(u.x,u.r+.51,"#eac1ff",.8,1.2);label(u.x,u.r+.13,"奧義就緒","#f5c8ff")}}
 if(u.cast){u.cast.left-=dt;if(u.cast.left<=0){const a=u.cast;u.cast=null;catStrike(u,a.target,a.x,a.r)}return}
 if(activateSpecial(u))return;
 u.cool-=dt;if(u.cool>0)return;const e=targetFor(u);if(!e)return;
 const wind={archer:.22,guard:.16,cannon:.24,mage:.38}[u.id];animateAction(u,wind+.57);u.cast={left:wind,target:e,x:e.x,r:e.r};u.cool=u.d.cool*Math.max(.74,1-(u.level-1)*.055)
}
function piercingArrow(u){
 const start=u.x+.26,end=Math.min(9.3,u.x+u.d.range+.2),dur=Math.max(.3,(end-start)*.065),hit=new Set(),harm=power(u);
 sound("archer");g.shots.push({type:"pierce",x:start,y:u.r+.45,tx:end,ty:u.r+.45,age:0,dur,color:"#a3ffcf",px:start,update(s){const xx=mix(start,end,clamp(s.age/s.dur,0,1));for(const e of g.enemies)if(e.hp>0&&enemyHasLane(e,u.r)&&frontX(e)>=s.px-.25&&frontX(e)<=xx+.3&&!hit.has(e.uid)){hit.add(e.uid);damageEnemy(e,harm,u);spark(e.x,u.r+.46,"#a7f8b4",9)}s.px=xx}})
}
function catStrike(u,e,x,r){
 if(!u||u.hp<=0)return;const d=u.d,powerNow=power(u);const tx=e?.hp>0?frontX(e):x,rr=e?.hp>0?nearestLane(e,u.r):r;
 if(u.id==="guard"){sound("guard");slash(u.x+.25,u.r+.55,"#a5e9ff",.46,1.05,1);if(e?.hp>0&&Math.abs(frontX(e)-u.x)<=1.35)damageEnemy(e,powerNow,u);return}
 if(u.id==="archer"&&u.evolved){piercingArrow(u);return}
 if(u.id==="archer"){sound("archer");shot("yarn",u,tx,rr,.29+Math.abs(tx-u.x)*.035,()=>damageEnemy(e,powerNow,u),d.color)}
 if(u.id==="cannon"){
  sound("cannon");spark(u.x+.42,u.r+.43,"#ffc258",12);fx({type:"smoke",x:u.x+.35,y:u.r+.45,dur:.43});
  shot("shell",u,tx,rr,.19+Math.abs(tx-u.x)*.045,()=>{const radius=d.splash||4;
   blast(tx,rr+.52,"#ffb44d",1.3);fx({type:"artilleryArea",x:tx,y:rr+.5,dur:.48,r:radius});
   for(const a of [...g.enemies])if(a.hp>0){const distance=impactDistance(a,tx,rr);if(distance<=radius+.001){
    const primary=a===e;damageEnemy(a,powerNow*(primary?1:Math.max(.16,.78-.155*Math.max(1,distance))),u);
    if(!primary){ring(a.x,nearestLane(a,rr)+.55,"#ffc068",.36,.6);spark(a.x,nearestLane(a,rr)+.48,"#ffbb6d",5)}
   }}
  },d.color)
 }
 if(u.id==="mage"){sound("mage");ring(u.x,u.r+.56,"#dba1ff",.56,.68);shot("magic",u,tx,rr,.38+Math.abs(tx-u.x)*.04,()=>{blast(tx,rr+.51,"#cc8aff",1.3);for(const a of [...g.enemies])if(a.hp>0&&Math.abs(frontX(a)-tx)<=1.26&&(enemyHasLane(a,rr)||enemyHasLane(a,rr-1)||enemyHasLane(a,rr+1)))damageEnemy(a,powerNow*(enemyHasLane(a,rr)?1:.55),u)},d.color)}
}
function launchUlt(who){
 if(!g?.active||paused)return;cancelTactic();const u=who||g.cats.find(u=>u.hp>0&&u.id==="mage"&&u.charge>=DATA.charge);if(!u||u.hp<=0||u.charge<DATA.charge){toast("法師尚未儲滿魔力");return}
 const harm=Math.round(power(u)*2.4),hitIds=new Set();
 u.charge=0;u.cast=null;u.cool=2.1;animateAction(u,1.4);sound("meteor");notice("奧義 · 流星天襲！");fx({type:"meteorSky",x:0,y:0,dur:1.75});ring(u.x,u.r+.5,"#f1c9ff",1.15,2.3);
 // Twenty falling meteors; every living foe in each lane takes one full hit.
 for(let r=0;r<5;r++)for(let j=0;j<4;j++){
  const tx=1.05+j*2.25+(Math.random()-.5)*.36,ty=r+.62,delay=.08+j*.13+r*.065,dur=.68;
  fx({type:"meteorMark",x:tx,y:ty,dur:delay+dur});
  g.shots.push({type:"meteor",x:tx+2.5,y:ty-3.6,tx,ty,age:-delay,dur,color:"#ffc56e",impact:()=>{
   blast(tx,ty,"#ffb25a",1.4);ring(tx,ty,"#ffe29d",.64,1.25);spark(tx,ty,"#f7d4ff",14);
   if(j===3){sound("meteor");for(const e of [...g.enemies])if(e.hp>0&&enemyHasLane(e,r)&&!hitIds.has(e.uid)){hitIds.add(e.uid);blast(e.x,r+.52,"#edb6ff",.7);damageEnemy(e,harm,u)}}
  }})
 }hud()
}
$("ultimate").onclick=()=>launchUlt();
function catsInFront(e,range=e.d.range){const x=frontX(e);return g.cats.filter(u=>u.hp>0&&enemyHasLane(e,u.r)&&u.x<=e.x+.20&&x-u.x<=range+.12).sort((a,b)=>b.x-a.x)}
function nearestCat(e){return catsInFront(e)[0]}
function bossMeleeTargets(e){return g.cats.filter(u=>u.hp>0&&enemyHasLane(e,u.r)&&Math.abs(u.x-e.x)<=2.001)}
function bossRangedTarget(e){return catsInFront(e,e.d.rangedRange).at(-1)}
function inRitualArea(u,a){return u.r>=a.r&&u.r<a.r+a.rows&&u.c>=a.c&&u.c<a.c+a.cols}
function chooseRitualArea(){
 const options=[];const living=g.cats.filter(u=>u.hp>0);
 for(let r=0;r<=1;r++)for(let c=0;c<=5;c++){
  const a={r,c,rows:4,cols:4},victims=living.filter(u=>inRitualArea(u,a));
  options.push({...a,count:victims.length,levels:victims.reduce((n,u)=>n+u.level,0),tie:Math.random()});
 }
 options.sort((a,b)=>b.count-a.count||b.levels-a.levels||b.tie-a.tie);return options[0]
}
function beginRitual(e,final=false){
 if(e.hp<=0||e.invincible>0||(final?e.finalUsed:e.ultUsed))return false;
 if(!final&&e.finalUsed)return false;
 const total=final?FINAL_CHARGE:DESTRUCTION_CHARGE;
 const area=final?{r:0,c:0,rows:5,cols:9}:chooseRitualArea();
 if(final)e.finalUsed=true;else e.ultUsed=true;
 e.moving=false;e.block=0;e.axeFlight=0;e.cast={kind:final?"finalRitual":"destruction",left:total,total,area};
 animateAction(e,total);sound("doom");
 notice(final?"終極法陣 · 10 秒內擊倒博士，否則全場同歸於盡！":"毀滅法陣 · 4×4 區域將在 5 秒後吞噬！");
 return true
}
function checkBossRitual(e){
 if(e.hp<=0||e.invincible>0)return false;
 if(!e.finalUsed&&e.hp<=e.maxHP*.10)return beginRitual(e,true);
 if(!e.ultUsed&&!e.finalUsed&&e.hp<=e.maxHP*.5)return beginRitual(e);
 return false
}
function executeRitual(e,c){
 if(e.hp<=0||!c?.area)return;
 const final=c.kind==="finalRitual",a=c.area;
 const cats=g.cats.filter(u=>u.hp>0&&(final||inRitualArea(u,a)));
 const enemies=final?g.enemies.filter(z=>z.hp>0):[];
 g.soulLockUntil=Math.max(g.soulLockUntil,g.clock+1.5);
 for(const u of cats)killCat(u,true);
 if(final){
  for(const z of enemies){
   z.hp=0;z.cast=null;z.deadHandled=true;
   fx({type:"dissolve",x:z.x,y:z.r+(largeEnemy(z)?1:.5),dur:1.1,id:z.id==="boss"&&z.bossForm==="glove"?"boss-high":z.id,r:z.r,side:"enemy"});
   spark(z.x,z.r+(largeEnemy(z)?1:.5),"#8bffbd",10)
  }
  g.shots=[];g.bossKills++;
 }
 sound("doom");fx({type:"ritualBurst",x:a.c+a.cols/2,y:a.r+a.rows/2,area:a,final,dur:1.15});
 notice(final?"終極法陣引爆 · 所有在場單位與博士同歸於盡！":"毀滅法陣 · "+cats.length+" 名貓咪被吞噬！");
 hud();updateGrid()
}
function isPierceBlocker(u){return u.id==="guard"&&u.evolved&&u.hp>0&&!witchAura()}
function pierceBlockFX(u){fx({type:"holyBlock",x:u.x+.28,y:u.r+.48,dur:.5});label(u.x,u.r+.14,"神聖阻擋","#c8f7ff");spark(u.x,u.r+.45,"#c9f7ff",12);sound("guard")}
function throwAxe(e){
 if(e.hp<=0)return;sound("boss");const start=frontX(e)-.12,end=Math.max(-.3,start-e.d.rangedRange),travel=Math.max(.15,start-end),vel=travel/.65;
 e.axeFlight=1.35;ring(e.x,e.r+1.05,"#dab2ff",.35,.85);
 for(let row=e.r;row<e.r+2;row++){
  const hit=new Set();
  g.shots.push({type:"axe",x:start,y:row+.45,tx:end,ty:row+.45,age:0,dur:1.45,color:"#d196ff",px:start,lastAge:0,returning:false,update(s){
   if(e.hp<=0){s.done=true;return}
   const dt=s.age-s.lastAge;s.lastAge=s.age;
   if(s.returning){s.px=Math.min(start,s.px+vel*dt);if(s.px>=start-.001)s.done=true;return}
   let next=Math.max(end,s.px-vel*dt);
   const crossed=g.cats.filter(u=>u.hp>0&&u.r===row&&u.x>=next-.32&&u.x<=s.px+.32&&!hit.has(u.uid)).sort((a,b)=>b.x-a.x);
   for(const u of crossed){const blocked=isPierceBlocker(u);hit.add(u.uid);damageCat(u,e.d.atk*e.d.rangedPower,e);spark(u.x,u.r+.45,"#df91ff",10);slash(u.x,u.r+.5,"#e2b6ff",.32,.8,-1);
    if(blocked){pierceBlockFX(u);s.px=u.x;s.returning=true;return}
   }
   s.px=next;if(next<=end+.001)s.returning=true
  }})
 }
}
function forwardLaser(e,range,color,width,damage){
 const start=frontX(e)-.12,limit=Math.max(-.2,start-range);sound(e.id==="robot"?"laser":"doom");
 for(let row=e.r;row<e.r+(largeEnemy(e)?2:1);row++){
  let end=limit;
  const lane=g.cats.filter(u=>u.hp>0&&u.r===row&&u.x<=e.x+.2&&u.x>=frontX(e)-range-.12).sort((a,b)=>b.x-a.x);
  for(const u of lane){
   const blocked=isPierceBlocker(u);damageCat(u,damage,e);blast(u.x,u.r+.5,color,.62);
   if(blocked){end=u.x+.05;pierceBlockFX(u);break}
  }
  beam(start,row+.43,end,row+.43,color,.58,width)
 }
}
function summonHorde(e){
 if(e.hp<=0)return;
 const count=8+g.conf.elite*2+(e.bossForm==="glove"?2:0);let actual=0;
 // Start in front of the general but avoid tiles occupied by defenders if feasible.
 const offset=Math.floor(Math.random()*5);
 for(let i=0;i<count;i++){
  const row=(i+offset)%5;
  let x=clamp(frontX(e)-.65-Math.floor(i/5)*.60,4.6,8.55);
  const frontline=g.cats.filter(u=>u.hp>0&&u.r===row).reduce((n,u)=>Math.max(n,u.x),-1);
  x=clamp(Math.max(x,frontline+.65),4.4,8.85);
  const z=spawn("zombie",row,x);if(!z)break;z.chargeRush=7;actual++;fx({type:"portal",x:z.x,y:row+.65,dur:.8});spark(z.x,row+.48,"#c88eff",7)
 }
 if(actual){e.summonCount+=actual;notice("毀滅博士 · 亡靈軍團衝陣！ ×"+actual);ring(e.x,e.r+1,"#d5a1ff",.9,2.1);sound("summon")}
}
function patrolBoss(e,dt){
 e.patrolAnchor=Math.max(5.65,e.patrolAnchor-.026*g.conf.speed*armySpeed()*dt);
 const lo=e.patrolAnchor-.57,hi=Math.min(8.08,e.patrolAnchor+.56);
 if(e.x<=lo+.015)e.patrolDir=1;else if(e.x>=hi-.015)e.patrolDir=-1;
 const wanted=clamp(e.x+e.patrolDir*e.d.speed*g.conf.speed*armySpeed()*dt,Math.min(lo,e.x),Math.max(hi,e.x));
 let next=wanted;
 // A 2x2 body can't travel through defenders in either occupied lane.
 for(const u of g.cats)if(u.hp>0&&enemyHasLane(e,u.r)){
  if(next<e.x&&u.x<e.x&&u.x+.93>next)next=Math.min(e.x,Math.max(next,u.x+.93));
  if(next>e.x&&u.x>e.x&&u.x-.93<next)next=Math.max(e.x,Math.min(next,u.x-.93));
 }
 e.moving=Math.abs(next-e.x)>.00001;if(e.moving)e.walk+=dt;else e.patrolDir*=-1;e.x=next
}
function tickBoss(e,dt){
 e.rangedCooldown-=dt;e.blockCooldown-=dt;e.summonCooldown-=dt*armySpeed();e.block=Math.max(0,e.block-dt);e.axeFlight=Math.max(0,e.axeFlight-dt);
 if(e.hp<=0)return;
 if(e.invincible>0){e.invincible=Math.max(0,e.invincible-dt);if(e.invincible<=1e-8){e.invincible=0;label(e.x,e.r+.12,"無敵解除","#cdffe1");notice("毀滅博士 · 無敵解除！")}}
 if(checkBossRitual(e))return;
 if(e.cast){e.moving=false;e.cast.left-=dt;if(e.cast.left<=1e-8){const c=e.cast;e.cast=null;enemyStrike(e,c.target,c.kind,c)}return}
 if(e.block>0||e.axeFlight>0){e.moving=false;return}
 if(e.summonCooldown<=0){
  e.summonCooldown=e.d.summonCool;e.moving=false;animateAction(e,1.4);e.cast={kind:"summon",left:1.05,total:1.05};
  label(e.x,e.r+.2,"召喚亡靈","#f8d7ff");ring(e.x,e.r+1,"#c592fc",1.1,1.9);return
 }
 if(e.bossForm==="axe"&&e.blockCooldown<=0&&g.cats.some(u=>u.hp>0&&enemyHasLane(e,u.r))){e.block=1.05;e.blockCooldown=e.d.blockCool*g.conf.cool;e.moving=false;animateAction(e,1.05);sound("guard");label(e.x,e.r+.15,"巨斧擋格","#ffe7ab");return}
 const melee=bossMeleeTargets(e),remote=bossRangedTarget(e);
 if(remote&&e.rangedCooldown<=0){e.moving=false;const wind=e.bossForm==="axe"?.39:.75;e.cast={kind:e.bossForm==="axe"?"axe":"gloveBeam",left:wind,total:wind,target:remote};e.rangedCooldown=e.d.rangedCool*g.conf.cool;animateAction(e,wind+.55);return}
 if(melee.length&&e.cool<=0){e.moving=false;animateAction(e,.92);e.cast={kind:"melee",left:.42,target:melee[0]};e.cool=e.d.cool;return}
 patrolBoss(e,dt)
}
function tickEnemy(e,dt){
 e.age+=dt;e.appear=Math.max(0,e.appear-dt);e.hit=Math.max(0,e.hit-dt);e.action=Math.max(0,e.action-dt);if(e.hp<=0)return;
 if(e.id!=="boss"&&e.frozenUntil>g.clock){e.moving=false;return}
 e.cool-=dt;
 if(e.id==="boss"){tickBoss(e,dt);return}
 if(e.cast){e.moving=false;e.cast.left-=dt;if(e.cast.left<=1e-8){const c=e.cast;e.cast=null;enemyStrike(e,c.target,c.kind,c)}return}
 const u=nearestCat(e);
 if(u){e.moving=false;if(e.cool<=0){const wind=e.id==="robot"?.85:e.id==="witch"?.66:.25;animateAction(e,wind+.52);e.cast={kind:e.id,target:u,left:wind,total:wind};e.cool=e.d.cool}return}
 e.moving=true;e.walk+=dt;const blocker=g.cats.filter(u=>u.hp>0&&enemyHasLane(e,u.r)&&u.x<e.x&&u.x>=frontX(e)-.8).sort((a,b)=>b.x-a.x)[0];
 e.chargeRush=Math.max(0,(e.chargeRush||0)-dt);
 e.x-=e.d.speed*g.conf.speed*armySpeed()*(e.chargeRush>0?1.55:1)*dt;if(blocker)e.x=Math.max(e.x,blocker.x+(largeEnemy(e)?1.0:.44));
 if(frontX(e)<-.15){e.hp=0;e.leaked=true;if(g.mode!=="practice"){g.home=Math.max(0,g.home-(e.id==="robot"?18:e.id==="tank"?25:10));label(.35,e.r+.15,"家園受損","#ff9f9f");notice("家園遭到攻擊！")}else label(.35,e.r+.15,"練習 · 安全","#b4f8ff");hud()}
}
function enemyStrike(e,u,kind,cast){
 if(e.hp<=0)return;
 if(e.id==="boss"){
  if(kind==="destruction"||kind==="finalRitual"){executeRitual(e,cast);return}
  if(kind==="summon"){summonHorde(e);return}
  if(kind==="axe"){throwAxe(e);return}
  if(kind==="gloveBeam"){forwardLaser(e,9,"#ce74ff",9,e.d.atk);return}
  sound("boss");for(let row=e.r;row<e.r+2;row++){slash(e.x-.55,row+.53,"#d6a0ff",.55,2.2,-1);slash(e.x+.55,row+.53,"#d6a0ff",.55,2.2,1)}ring(e.x,e.r+1,"#d8a4ff",.56,2.35);
  for(const a of bossMeleeTargets(e)){damageCat(a,e.d.atk,e);ring(a.x,a.r+.6,"#c28dff",.35,.65)}return
 }
 if(e.id==="robot"){forwardLaser(e,e.d.range,"#ff415d",6,e.d.atk);return}
 if(e.id==="witch"){
  if(!u||u.hp<=0||!catsInFront(e).includes(u))u=nearestCat(e);if(!u||u.hp<=0)return;
  sound("witch");beam(e.x-.32,e.r+.41,u.x,u.r+.43,"#ff2f54",.65,8);blast(u.x,u.r+.51,"#ff4b6b",.82);damageCat(u,e.d.atk,e);
  if(u.hp>0)u.burn={left:3.01,next:1,damage:e.d.atk*.13};return
 }
 if(e.id==="tank"){
  sound("boss");ring(e.x-.82,e.r+1,"#ffe09c",.42,1.4);for(let r=e.r;r<=e.r+1;r++){slash(e.x-.9,r+.54,"#ffcf8a",.5,1.1,-1);blast(e.x-1.1,r+.55,"#ffc96a",.66)}
  for(const a of catsInFront(e,1))damageCat(a,e.d.atk,e);return
 }
 if(!u||u.hp<=0)return;sound("hit");slash(e.x-.23,e.r+.53,"#ffb3a0",.42,.8,-1);if(enemyHasLane(e,u.r)&&Math.abs(e.x-u.x)<=1.5)damageCat(u,e.d.atk,e)
}
function fx(a){g.fx.push({...a,age:0});if(g.fx.length>190)g.fx.shift()}
function ring(x,y,color,dur=.5,r=1){fx({type:"ring",x,y,color,dur,r})}
function blast(x,y,color,r){fx({type:"blast",x,y,color,dur:.55,r});spark(x,y,color,18)}
function slash(x,y,color,dur,r,dir){fx({type:"slash",x,y,color,dur,r,dir})}
function label(x,y,text,color="#fff"){fx({type:"label",x,y,text,color,dur:.8})}
function beam(x,y,tx,ty,color,dur,width){fx({type:"beam",x,y,tx,ty,color,dur,width})}
function spark(x,y,color,n){for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,v=.5+Math.random()*1.5;g.particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-.4,color,dur:.3+Math.random()*.6,age:0,size:1+Math.random()*3})}if(g.particles.length>280)g.particles.splice(0,g.particles.length-280)}
function corpse(u){g.corpses.push({id:u.side==="cat"?unitArt(u):u.id==="boss"&&u.bossForm==="glove"?"boss-high":u.id,side:u.side,x:u.x,r:u.r,frame:u.side==="cat"?0:2,age:0,dur:.85})}
function shot(type,u,tx,r,dur,impact,color){g.shots.push({type,x:u.x+(tx<u.x?-.35:.35),y:u.r+.45,tx,ty:r+.45,age:0,dur,impact,color})}
function finish(win){
 if(!g?.active||g.mode==="practice")return;g.active=false;g.resultWin=win;best=Math.max(best,g.kills);
 const key=recordKey(g.mode,g.difficulty),prev=recordFor(g.mode,g.difficulty);records[key]={wave:Math.max(prev.wave,g.wave),kills:Math.max(prev.kills,g.kills)};
 try{localStorage.setItem("fairytale-world-best",String(best));localStorage.setItem("fairytale-world-records",JSON.stringify(records))}catch{}
 sound(win?"level":"end");showResult(win)
}
function showResult(win){
 show(`<h1>${win?"家園守護成功！":g.mode==="endless"?"無盡挑戰結束":"家園失守"}</h1><p>${MODES[g.mode].name} · ${g.conf.name}</p><div class="summary"><span>擊殺 ${g.kills}</span><span>家園 ${g.home}</span><span>第 ${g.wave} 波</span><span>博士擊倒 ${g.bossKills}</span><span class="gold-text">金幣 +${g.coinsEarned}</span><span class="gold-text">總金幣 ${profile.coins}</span></div><button class="action" data-action="restart">再玩一次</button><button class="secondary" data-action="shop">前往商店</button><button class="secondary" data-action="home">主選單</button>`,"result")
}
function hud(){let a=g;$("energy").textContent=a?.energy??DATA.energy.initial;$("energy").setAttribute("title","能量上限 "+energyCap());$("coins").textContent=coinDisplay(profile.coins);$("coinStat").setAttribute("title","已存金幣 "+profile.coins+" · 本局獲得 "+(a?.coinsEarned||0));$("coverCoins").textContent=coinDisplay(profile.coins);$("hp").textContent=a?.home??100;$("wave").textContent=a?.mode==="practice"?"練習":a?.mode==="endless"?a.wave+"/∞":(a?.wave??1)+"/5";$("kills").textContent=a?.kills??0;$("souls").textContent=(a?.souls??0)+"/"+SOULS_NEEDED;$("soulStat").classList.toggle("soul-ready",(a?.souls??0)>=SOULS_NEEDED);$("soulStat").setAttribute("title","聖靈 "+(a?.souls??0)+"/"+SOULS_NEEDED+" · 已重生 "+(a?.soulRevives??0)+" 位聖殿騎士");$("soulStat").setAttribute("aria-label","聖靈 "+(a?.souls??0)+"/"+SOULS_NEEDED);const chefs=a?.cats.filter(u=>u.hp>0&&u.id==="chef").reduce((n,u)=>n+chefYield(u),0)||0;$("regen").textContent=a?.mode==="practice"?"無限":a?.prep>0?"布陣":a?.energy>=energyCap()?"已滿":"+"+(10+chefs)+"/5s";$("energyProgress").style.width=((a?.energyTick||0)/5*100)+"%";let t=Math.floor(a?.clock||0);$("clock").textContent=String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0");
 const frac=a?Math.min(1,a.spawned/Math.max(1,a.totalSpawn)):0;$("timeline").style.width=a?.mode==="story"?((a.wave-1+frac)/5*100)+"%":a?.mode==="endless"?(frac*100)+"%":"0%";
 const m=a?.cats.filter(u=>u.id==="mage"&&u.hp>0)||[],chrg=m.length?Math.max(...m.map(u=>u.charge)):0;$("ultimate").disabled=!(a?.active&&chrg>=DATA.charge);$("ultimate").classList.toggle("ready",chrg>=DATA.charge);$("ultimateStatus").textContent=chrg>=DATA.charge?"立即發動":m.length?Math.floor(chrg/DATA.charge*100)+"% 蓄力":"未有法師";
 $("practiceTools").hidden=!(a?.active&&a.mode==="practice");updateTacticHUD();
 const phase=$("phaseNotice"),assault=a?.assault,warning=!!a?.active&&!a.waveClear&&assault&&a.waveTime>=assault.start-3&&a.waveTime<=assault.end+.5;
 phase.hidden=!(a?.active&&(a.prep>0||warning));
 if(a?.prep>0){phase.textContent="戰前布陣 · "+Math.ceil(a.prep)+" 秒";phase.classList.remove("rush")}
 else if(warning){phase.textContent="⚑ 第 "+assault.lanes.map(x=>x+1).join("／")+" 行 · "+(a.waveTime<assault.start?"集中突擊 "+Math.max(1,Math.ceil(assault.start-a.waveTime))+"s":"集中突擊中");phase.classList.add("rush")}
 const boss=a?.enemies.find(e=>e.id==="boss"&&e.hp>0);$("witchNotice").hidden=!witchAura();$("bossNotice").hidden=!boss;$("bossNotice").classList.toggle("ritual-active",!!boss&&isRitual(boss.cast));$("bossNotice").classList.toggle("boss-immune",!!boss&&boss.invincible>0);if(boss){$("bossHP").style.width=100*boss.hp/boss.maxHP+"%";$("bossName").textContent=boss.bossForm==="glove"?"毀滅博士 · 終焉":"毀滅博士 · 巨斧";$("bossShield").textContent=boss.invincible>0?"無敵 "+Math.ceil(boss.invincible)+"s":isRitual(boss.cast)?(boss.cast.kind==="finalRitual"?"終極法陣 ":"毀滅法陣 ")+Math.ceil(boss.cast.left)+"s":boss.cast?.kind==="summon"?"召喚中":boss.block>0?"擋格中":boss.axeFlight>0?"雙行飛斧":"召喚 "+Math.max(0,Math.ceil(boss.summonCooldown))+"s"}updateCardState()
}
function tick(dt){
 if(!g?.active||paused)return;
 if(g.prep>0){
  const before=Math.ceil(g.prep);g.prep=Math.max(0,g.prep-dt);if(g.prep<1e-8)g.prep=0;
  for(const u of g.cats){u.age+=dt;u.appear=Math.max(0,u.appear-dt);u.evolveFlash=Math.max(0,u.evolveFlash-dt)}
  for(const f of g.fx)f.age+=dt;g.fx=g.fx.filter(f=>f.age<f.dur);
  for(const p of g.particles)p.age+=dt;g.particles=g.particles.filter(p=>p.age<p.dur);
  if(g.prep<=0)notice("戰鬥開始 · 第一波喪屍來襲！");
  if(g.prep<=0||Math.ceil(g.prep)!==before)hud();return
 }
 g.clock+=dt;tickResources(dt);waveTime(dt);
 if(!g.active)return;
 for(const u of [...g.cats])if(u.hp>0)tickCat(u,dt);
 for(const e of [...g.enemies])if(e.hp>0)tickEnemy(e,dt);
 for(const s of [...g.shots]){s.age+=dt;if(s.type==="missile"&&s.target?.hp>0){s.tx=s.target.x;s.ty=s.target.r+.53}s.update?.(s);if(s.age>=s.dur&&!s.done){s.done=true;s.impact?.()}}g.shots=g.shots.filter(s=>!s.done);
 for(const v of g.fx)v.age+=dt;g.fx=g.fx.filter(v=>v.age<v.dur);
 for(const p of g.particles){p.age+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=2.5*dt}g.particles=g.particles.filter(p=>p.age<p.dur);
 for(const c of g.corpses)c.age+=dt;g.corpses=g.corpses.filter(c=>c.age<c.dur);
 g.cats=g.cats.filter(u=>u.hp>0);g.enemies=g.enemies.filter(u=>u.hp>0);resolveSouls();
 if(g.clock-g.lastHud>.10){g.lastHud=g.clock;hud();updateGrid()}if(g.home<=0&&g.mode!=="practice")finish(false)
}
function colorWith(c,a){return c.startsWith("#")&&c.length===7?"rgba("+parseInt(c.slice(1,3),16)+","+parseInt(c.slice(3,5),16)+","+parseInt(c.slice(5,7),16)+","+clamp(a,0,1)+")":c}
function oval(x,y,rx,ry,color){ctx.beginPath();ctx.ellipse(x,y,Math.max(.1,rx),Math.max(.1,ry),0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
function line(x,y,tx,ty,color,w){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke()}
function outlined(text,x,y,size,color,align="center"){ctx.font="900 "+size+"px "+'"Microsoft JhengHei","Noto Sans TC",system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline="middle";ctx.lineJoin="round";ctx.strokeStyle="#17213baa";ctx.lineWidth=Math.max(2,size*.22);ctx.strokeText(text,x,y);ctx.fillStyle=color;ctx.fillText(text,x,y)}
function dims(id,frame,side,maxHeight=Infinity){
 let img=art[id]?.[frame],base=art[id]?.[0];if(!img?.complete||!img.naturalWidth)return null;
 // The expanded board and larger cell-relative sprites keep combat readable on phones.
 let s=(id.startsWith("boss")?1.97:id==="robot"?1.25:id==="tank"?1.97:id.startsWith("evo-")?1.23:1.08)*ch/(base?.naturalHeight||img.naturalHeight);
 let maxW=cw*(id.startsWith("boss")?2.1:id==="robot"?1.50:id==="tank"?2.02:id.startsWith("evo-")?1.36:1.14);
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
 let width=Math.max(24,Math.min(cw*(largeEnemy(u)?1.64:.93),w*.75)),h=clamp(ch*.052,3,7),font=clamp(Math.min(ch*.13,cw*.16),9,16),left=x-width/2;top=Math.max(u.side==="cat"||u.id==="boss"?font+4:3,top);ctx.fillStyle="#152330";ctx.fillRect(left-1.5,top-1.5,width+3,h+3);ctx.fillStyle="#4a293c";ctx.fillRect(left,top,width,h);ctx.fillStyle=u.side==="cat"?"#74e557":"#ff6c79";ctx.fillRect(left,top,width*clamp(u.hp/u.maxHP,0,1),h);
 if(u.shield>0){ctx.fillStyle="#bf91ff";ctx.fillRect(left,top-3,width*clamp(u.shield/u.maxShield,0,1),2)}
 if(u.side==="cat"){
  outlined((u.evolved?"✦ ":"")+"Lv."+u.level,x-width/2,Math.max(font*.55,top-5-font*.35),font,u.evolved?"#ffe38c":"#fff6dc","left");
  let xp=clamp((u.xp||0)/xpNeeded(u.level),0,1);ctx.fillStyle="#1d3749";ctx.fillRect(left,top+h+2,width,2);ctx.fillStyle="#79d8ff";ctx.fillRect(left,top+h+2,width*xp,2);
  if(u.id==="mage"){let pr=u.charge/DATA.charge;ctx.fillStyle="#332755";ctx.fillRect(left,top+h+5,width,2);ctx.fillStyle=pr>=1?"#f8c3ff":"#b77aff";ctx.fillRect(left,top+h+5,width*pr,2)}
  if(u.evolved&&u.d.special){let pr=clamp(1-u.specialAt/specialCooldown(u),0,1),yy=top+h+(u.id==="mage"?8:5);ctx.fillStyle="#332755";ctx.fillRect(left,yy,width,2);ctx.fillStyle="#ffe284";ctx.fillRect(left,yy,width*pr,2)}
 }
 else if(u.id==="boss"){outlined(u.bossForm==="glove"?"終焉主宰":"巨斧戰士",x,Math.max(font*.55,top-5-font*.35),font,"#ffe3ff")}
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
 if(u.id==="boss"&&u.bossForm==="axe"&&u.axeFlight>0)frame=3;
 if(u.hit>0){shift+=(Math.sin(u.hit*56)*cw*.055);rot+=(isCat?-.06:.06)}
 let x=u.x*cw+shift,foot=(u.r+(largeEnemy(u)?1.96:.96))*ch+bob;
 const spriteId=isCat?unitArt(u):u.id==="boss"&&u.bossForm==="glove"?"boss-high":u.id;
 const maxHeight=Math.max(1,foot-2);
 const raw=dims(spriteId,frame,u.side,maxHeight);if(!raw)return;
 let appear=u.appear>0?clamp(1-u.appear*.95,.55,1):1;if(drag?.kind==="unit"&&drag.moved&&drag.source===u)appear*=.40;
 oval(x,foot-1,Math.min(cw*(largeEnemy(u)?.98:.56),raw.w*.43),Math.max(2,ch*.058),"#18382255");
 if(u.id==="mage"&&u.charge>=DATA.charge){ctx.save();ctx.globalAlpha=.35+.15*Math.sin(u.age*5);ctx.strokeStyle="#f2b2ff";ctx.lineWidth=2;ctx.shadowColor="#9d4dff";ctx.shadowBlur=10;ctx.beginPath();ctx.ellipse(x,foot-1,cw*.46,ch*.115,0,0,Math.PI*2);ctx.stroke();ctx.restore()}
 if(isCat&&(u.shield>0||u.ward>0)){ctx.save();ctx.strokeStyle="#9eeeff";ctx.shadowColor="#80caff";ctx.shadowBlur=11;ctx.globalAlpha=.48;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(x,foot-raw.h*.45,raw.w*.57,raw.h*.54,0,0,Math.PI*2);ctx.stroke();ctx.restore()}
 if(isCat&&u.evolveFlash>0){ringVisual(x,foot-raw.h*.5,Math.min(cw,ch)*(.6+(1-u.evolveFlash/1.2)*.6),"#ffe0a0",.65)}
 if(u.id==="boss"&&u.block>0){
  ctx.save();ctx.translate(x,foot-raw.h*.48);ctx.shadowColor="#f9e1ad";ctx.shadowBlur=12;ctx.strokeStyle="#ffe5a1";ctx.lineWidth=clamp(ch*.044,2,5);ctx.beginPath();ctx.ellipse(0,0,raw.w*.64,raw.h*.52,0,u.age*15,u.age*15+Math.PI*1.55);ctx.stroke();ctx.strokeStyle="#b783ff";ctx.beginPath();ctx.ellipse(0,0,raw.w*.56,raw.h*.46,0,-u.age*11,-u.age*11+Math.PI);ctx.stroke();ctx.restore()
 }
 if(u.id==="witch"&&!isCat){ctx.save();ctx.strokeStyle="#db7fff";ctx.shadowColor="#b655f7";ctx.shadowBlur=13;ctx.lineWidth=2;ctx.globalAlpha=.65;ctx.beginPath();ctx.ellipse(x,foot-2,cw*.5,ch*.13,0,u.age*4,u.age*4+Math.PI*1.7);ctx.stroke();ctx.restore()}
 if(isCat&&u.id==="guard"&&u.evolved&&witchAura()){outlined("穿透失效",x,Math.max(10,foot-raw.h-13),clamp(ch*.13,8,13),"#ffb5ff")}
 if(u.id==="boss"&&u.invincible>0){
  ctx.save();ctx.translate(x,foot-raw.h*.48);ctx.globalAlpha=.8;ctx.strokeStyle="#9fffda";ctx.shadowColor="#95ffcb";ctx.shadowBlur=17;ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(0,0,raw.w*.65,raw.h*.57,0,0,Math.PI*2);ctx.stroke();ctx.strokeStyle="#fff3b9";ctx.beginPath();ctx.ellipse(0,0,raw.w*.71,raw.h*.6,0,u.age*3,u.age*3+Math.PI*1.35);ctx.stroke();ctx.restore()
 }
 if(u.id==="boss"&&isRitual(u.cast)){
  ctx.save();ctx.globalAlpha=.42+.2*Math.sin(u.age*10);ctx.shadowColor="#35ff8c";ctx.shadowBlur=16;ctx.strokeStyle="#a9ffbc";ctx.lineWidth=2.6;for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(x,foot-ch*(.1+i*.28),raw.w*(.8+i*.16),ch*.19,0,u.age*5+i,u.age*5+i+5.1);ctx.stroke()}ctx.restore();
  outlined((u.cast.kind==="finalRitual"?"終極":"毀滅")+" "+Math.ceil(u.cast.left)+"s",x,Math.max(12,foot-raw.h-18),clamp(ch*.19,10,20),"#caffce")
 }
 if(u.side==="enemy"&&u.frozenUntil>g.clock){ctx.save();ctx.strokeStyle="#b8f4ff";ctx.lineWidth=Math.max(2,ch*.025);ctx.shadowColor="#9eefff";ctx.shadowBlur=12;ctx.beginPath();ctx.ellipse(x,foot-raw.h*.25,raw.w*.48,raw.h*.40,0,0,Math.PI*2);ctx.stroke();ctx.restore();outlined("❄ "+Math.ceil(u.frozenUntil-g.clock)+"s",x,foot-raw.h*.6,Math.max(10,ch*.13),"#bdf5ff")}
 if(u.side==="enemy"&&g.focusTarget===u&&g.focusUntil>g.clock){ctx.save();ctx.strokeStyle="#ffd56e";ctx.lineWidth=Math.max(2,ch*.03);ctx.beginPath();ctx.ellipse(x,foot-raw.h*.18,raw.w*.55,raw.h*.29,0,0,Math.PI*2);ctx.stroke();ctx.restore();outlined("◎ "+Math.ceil(g.focusUntil-g.clock)+"s",x,foot-raw.h*.48,Math.max(10,ch*.13),"#ffe391")}
 if(u.burn?.left>0){ctx.save();ctx.globalAlpha=.6;ctx.shadowColor="#ff4661";ctx.shadowBlur=8;for(let i=0;i<3;i++)oval(x+(i-1)*raw.w*.2,foot-raw.h*(.3+i*.10)-Math.sin(u.age*9+i)*ch*.07,3+ch*.035,ch*.1,"#ff5a6b99");ctx.restore()}
 const d=drawSprite(spriteId,frame,u.side,x,foot,{maxHeight,rot,sx:sx*appear,sy:sy*appear,hit:u.hit>0&&Math.floor(u.hit*23)%2===0,alpha:appear,glow:u.evolveFlash>0?"#ffe394":u.id==="mage"&&u.charge>=DATA.charge?"#c78dff":undefined});
 health(u,x,foot-d.h-2,d.w);
 if((u.id==="robot"||u.id==="witch"||u.bossForm==="glove")&&u.cast?.target?.hp>0){
  const a=u.cast.target,from=x-raw.w*.36,color=u.id==="boss"?"#e6abff":"#ff637e",progress=1-clamp(u.cast.left/(u.cast.total||.8),0,1);
  for(let row=u.r;row<u.r+(largeEnemy(u)?2:1);row++){const yy=(row+.42)*ch;ctx.save();ctx.setLineDash([4,6]);line(from,yy,a.x*cw,(largeEnemy(u)?row+.45:a.r+.45)*ch,color,1.7);ctx.restore();ctx.save();ctx.shadowColor=color;ctx.shadowBlur=12;oval(from,yy,3+8*progress,3+8*progress,color);oval(from,yy,2+4*progress,2+4*progress,"#fff3ea");ctx.restore()}
 }
}
function ringVisual(x,y,r,color,alpha=1){ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=2;ctx.shadowColor=color;ctx.shadowBlur=8;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.stroke();ctx.restore()}
function minMeteorTail(){return Math.min(cw,ch)*1.7}
function drawShot(s){if(s.type==="timed"||s.age<0)return;let t=clamp(s.age/s.dur,0,1),x=mix(s.x,s.tx,t)*cw,y=mix(s.y,s.ty,t)*ch-Math.sin(t*Math.PI)*ch*(s.type==="shell"?.22:.08),r=clamp(Math.min(cw,ch)*.105,4,14);ctx.save();
 ctx.shadowColor=s.color;ctx.shadowBlur=12;
 if(s.type==="pierce"){
  const yy=s.y*ch;line(x-cw*.72,yy,x,yy,"#78ffc6aa",r*1.4);line(x-r*1.6,yy,x+r*.8,yy,"#f1ffcf",r*.46);ctx.fillStyle="#9dffcc";ctx.beginPath();ctx.moveTo(x+r,yy);ctx.lineTo(x-r*.35,yy-r*.58);ctx.lineTo(x-r*.35,yy+r*.58);ctx.closePath();ctx.fill()
 }else if(s.type==="missile"){
  const sx=mix(s.x,s.tx,t),sy=mix(s.y,s.ty,t)-Math.sin(t*Math.PI)*.62;const xx=sx*cw,yy=sy*ch;const angle=Math.atan2((s.ty-s.y)*ch-Math.cos(t*Math.PI)*Math.PI*.62*ch,(s.tx-s.x)*cw);ctx.save();ctx.translate(xx,yy);ctx.rotate(angle);line(-r*2.4,0,0,0,"#ffaf4c",r*.75);oval(0,0,r*.86,r*.47,"#e7f1ff");oval(r*.56,0,r*.34,r*.38,"#ff5866");ctx.restore()
 }else if(s.type==="supply"){
  ctx.shadowColor="#84f2a3";ctx.shadowBlur=12;outlined("✚",x,y,r*2.5,"#8dffae");oval(x,y+r*.6,r*.62,r*.38,"#ffe1a0")
 }else if(s.type==="axe"){
  const xx=s.px*cw,yy=s.y*ch-Math.sin(t*Math.PI)*ch*.09,rr=Math.max(9,Math.min(cw,ch)*.25);
  ctx.save();ctx.translate(xx,yy);ctx.rotate(s.age*19);ctx.shadowColor="#b86fff";ctx.shadowBlur=12;line(-rr*1.25,0,rr*1.25,0,"#9d6331",rr*.28);
  for(const sign of [-1,1]){ctx.save();ctx.scale(sign,1);ctx.translate(rr,0);ctx.beginPath();ctx.moveTo(-rr*.48,-rr*.34);ctx.quadraticCurveTo(rr*.32,-rr*.97,rr*.8,-rr*.8);ctx.quadraticCurveTo(rr*.51,0,rr*.8,rr*.78);ctx.quadraticCurveTo(rr*.18,rr*.68,-rr*.48,rr*.33);ctx.closePath();ctx.fillStyle="#8d45c7";ctx.fill();ctx.strokeStyle="#ffdfa5";ctx.lineWidth=2;ctx.stroke();ctx.restore()}
  ctx.restore();ringVisual(xx,yy,rr*1.4,"#eed2ff",.64)
 }else if(s.type==="meteor"){
  const dx=(s.tx-s.x)*cw,dy=(s.ty-s.y)*ch,dist=Math.hypot(dx,dy)||1,ux=dx/dist,uy=dy/dist,tail=minMeteorTail();
  line(x-ux*tail,y-uy*tail,x,y,"#a75fff88",r*3.4);line(x-ux*tail*.8,y-uy*tail*.8,x,y,"#ff704c",r*2.25);line(x-ux*tail*.62,y-uy*tail*.62,x,y,"#ffdd83",r*1.15);
  let gr=ctx.createRadialGradient(x,y,0,x,y,r*2.5);gr.addColorStop(0,"#fffdb3");gr.addColorStop(.32,"#ffbe51");gr.addColorStop(.66,"#ed583e");gr.addColorStop(1,"#a451ff00");oval(x,y,r*2.5,r*2.5,gr);ctx.save();ctx.translate(x,y);ctx.rotate(s.age*8);ctx.beginPath();for(let j=0;j<8;j++){let a=j*Math.PI/4,rr=r*(j%3===0?1.06:.73);if(j===0)ctx.moveTo(Math.cos(a)*rr,Math.sin(a)*rr);else ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr)}ctx.closePath();ctx.fillStyle="#9b3d35";ctx.fill();ctx.strokeStyle="#ffdc86";ctx.lineWidth=2.3;ctx.stroke();line(-r*.42,-r*.35,r*.3,r*.45,"#ffeeb5",1.7);line(-r*.18,r*.02,r*.62,-r*.24,"#ff9859",1.6);ctx.restore();for(let j=0;j<4;j++){const off=Math.sin(s.age*24+j*3)*r;oval(x-ux*tail*(.22+j*.14)-uy*off,y-uy*tail*(.22+j*.14)+ux*off,r*.23,r*.23,"#ffe49f")}
 }else if(s.type==="doom"){
  const dir=s.tx<s.x?-1:1;line(x-dir*cw*.8,y,x,y,"#a95cff88",r*2.4);line(x-dir*cw*.5,y,x,y,"#ead0ff",r*.8);
  const gr=ctx.createRadialGradient(x,y,0,x,y,r*2.3);gr.addColorStop(0,"#fff0ff");gr.addColorStop(.3,"#7530c4");gr.addColorStop(.64,"#b16dff");gr.addColorStop(1,"#6526c300");oval(x,y,r*2.3,r*2.3,gr);ctx.strokeStyle="#eaceff";ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,r*1.05,s.age*12,s.age*12+4.7);ctx.stroke()
 }else if(s.type==="yarn"){let tail=Math.min(t,.15);ctx.strokeStyle="#ffd4e9";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x-cw*.34,y+Math.sin(s.age*20)*10,x-cw*.65,y+5);ctx.stroke();oval(x,y,r,r,"#f593c7");ctx.strokeStyle="#fff0f6";ctx.lineWidth=1.4;ctx.beginPath();for(let i=0;i<4;i++){let yy=y-r*.7+i*r*.47;ctx.moveTo(x-r*.77,yy);ctx.quadraticCurveTo(x+Math.sin(i)*r*.75,yy-r*.55,x+r*.75,yy+r*.3)}ctx.stroke()}
 else if(s.type==="shell"){line(x-cw*.35,y,x,y,"#ffbc55",r*.7);line(x-cw*.2,y,x,y,"#fff1a0",r*.31);oval(x,y,r*1.35,r*.73,"#c67939");oval(x+r*.52,y,r*.7,r*.63,"#ffe19b")}
 else{let grad=ctx.createRadialGradient(x,y,1,x,y,r*2);grad.addColorStop(0,"#ffffff");grad.addColorStop(.3,"#e3b2ff");grad.addColorStop(1,"#b761ff00");oval(x,y,r*2,r*2,grad);line(x-cw*.4,y,x,y,"#d998ff",r*.58);ctx.translate(x,y);ctx.rotate(s.age*10);ctx.fillStyle="#fff5ff";ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.52,0);ctx.lineTo(0,r);ctx.lineTo(-r*.52,0);ctx.closePath();ctx.fill()}
 ctx.restore()
}
function drawFx(f){
 const t=clamp(f.age/f.dur,0,1),x=f.x*cw,y=f.y*ch,c=f.color||"#e8beff",min=Math.min(cw,ch);ctx.save();ctx.globalAlpha=1;
 if(f.type==="coin"){
  const yy=y-min*(.15+t*.85),rad=min*(.18+.03*Math.sin(t*Math.PI)),xx=x+min*.12*Math.sin(t*4);
  ctx.globalAlpha=1-Math.max(0,(t-.7)/.3);ctx.shadowColor="#ffce45";ctx.shadowBlur=10;
  oval(xx,yy,Math.max(2,rad*(.56+.44*Math.abs(Math.cos(t*10)))),rad,"#e8a52a");oval(xx,yy,Math.max(1,rad*.68*(.56+.44*Math.abs(Math.cos(t*10)))),rad*.78,"#ffdf77");
  outlined("+"+f.value+" 金幣",xx,yy-min*.28,clamp(min*.18,10,18),"#ffe89b");
 }else if(f.type==="soulRise"){
  const yy=y-ch*t*1.1;ctx.globalAlpha=(1-t)*.94;ctx.shadowColor="#baf7ff";ctx.shadowBlur=14;
  oval(x,yy,min*.12,min*.16,"#e1fbff");oval(x,yy,min*.055,min*.085,"#fff9cf");
  for(const sign of [-1,1]){ctx.beginPath();ctx.moveTo(x,yy);ctx.quadraticCurveTo(x+sign*min*.32,yy-min*.26,x+sign*min*.3,yy+min*.08);ctx.strokeStyle="#d7fbff";ctx.lineWidth=2;ctx.stroke()}ringVisual(x,yy,min*(.16+t*.3),"#c7f6ff",1-t)
 }else if(f.type==="holyBlock"){
  ctx.globalAlpha=1-t;ctx.shadowColor="#a5f5ff";ctx.shadowBlur=16;ctx.strokeStyle="#e5ffff";ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(x,y,cw*.14,ch*.48,0,-Math.PI*.5,Math.PI*.5);ctx.stroke();ringVisual(x,y,min*(.12+t*.36),"#e0faff",1-t)
 }else if(f.type==="tacticZone"){
  ctx.globalAlpha=(1-t)*.42;ctx.fillStyle=f.color;ctx.fillRect(f.c0*cw,f.r0*ch,(f.c1-f.c0)*cw,(f.r1-f.r0)*ch);ctx.globalAlpha=(1-t)*.9;ctx.strokeStyle=f.color;ctx.lineWidth=clamp(min*.045,2,5);ctx.strokeRect(f.c0*cw+1,f.r0*ch+1,(f.c1-f.c0)*cw-2,(f.r1-f.r0)*ch-2);
 }else if(f.type==="artilleryArea"){
  ctx.globalAlpha=(1-t)*.32;ctx.strokeStyle="#ffe092";ctx.fillStyle="#ffbd4736";ctx.lineWidth=clamp(min*.025,1,3);
  const rad=f.r*(.55+t*.45);ctx.beginPath();ctx.moveTo(x-rad*cw,y);ctx.lineTo(x,y-rad*ch);ctx.lineTo(x+rad*cw,y);ctx.lineTo(x,y+rad*ch);ctx.closePath();ctx.stroke();ctx.fill()
 }else if(f.type==="mergeFlow"){
  const px=mix(f.x,f.tx,t)*cw,py=mix(f.y,f.ty,t)*ch;ctx.globalAlpha=(1-t)*.88;line(x,y,px,py,"#fff1a0",4);drawSprite(f.id,0,"cat",px,py+ch*.42,{alpha:1-t,glow:"#ffdfa1",sx:1-t*.45,sy:1-t*.45})
 }else if(f.type==="evolutionBurst"){
  const strength=Math.sin(t*Math.PI);ctx.globalAlpha=.26*strength;ctx.fillStyle="#ffecaa";ctx.fillRect(x-cw*.52,0,cw*1.04,HH);ctx.globalAlpha=.9*(1-t);ringVisual(x,y,min*(.30+t*1.4),"#ffe49f",1-t);for(let i=0;i<10;i++){const a=i*Math.PI*.2;line(x+Math.cos(a)*min*t*.3,y+Math.sin(a)*min*t*.3,x+Math.cos(a)*min*(.45+t),y+Math.sin(a)*min*(.45+t),"#fff5bb",2)}
 }else if(f.type==="ritualBurst"){
  const a=f.area;ctx.globalAlpha=Math.sin(t*Math.PI)*.63;ctx.fillStyle="#154d28";ctx.fillRect(a.c*cw,a.r*ch,a.cols*cw,a.rows*ch);ctx.globalAlpha=(1-t)*.57;ctx.fillStyle="#b9ffbb";ctx.fillRect(a.c*cw,a.r*ch,a.cols*cw,a.rows*ch);ringVisual(x,y,Math.min(W,HH)*(.12+t*.8),"#92ffb2",1-t)
 }else if(f.type==="dissolve"){
  const big=f.side==="enemy"&&largeEnemy(f);
  drawSprite(f.id,0,f.side||"cat",x,(f.r+(big?1.96:.96))*ch+ch*t*.18,{alpha:Math.max(0,1-t*1.5),sx:1-t*.45,sy:1-t*.65,glow:"#8aff9d"});
  for(let i=0;i<10;i++){const a=i*Math.PI/5+t*5;ctx.globalAlpha=1-t;oval(x+Math.cos(a)*cw*.8*(1-t),y+Math.sin(a)*ch*.65*(1-t)+ch*.45*t,2.5,2.5,"#9effb2")}
 }else if(f.type==="blockSpark"){
  ringVisual(x,y,min*(.25+t*.45),"#fce4a2",1-t);for(let i=0;i<5;i++){let a=i*Math.PI*.4;line(x,y,x+Math.cos(a)*min*t*.7,y+Math.sin(a)*min*t*.7,"#ffd79a",1.8)}
 }else if(f.type==="meteorMark"||f.type==="portal"){
  const portal=f.type==="portal",pulse=.65+.35*Math.sin(f.age*17),rx=cw*(portal?.40:.50),ry=ch*(portal?.21:.34);
  ctx.globalAlpha=(portal?.85:.68)*pulse;const gr=ctx.createRadialGradient(x,y,0,x,y,Math.max(rx,ry));gr.addColorStop(0,portal?"#2a124a":"#ffd17f88");gr.addColorStop(.65,portal?"#a95cf0bb":"#fb6e4977");gr.addColorStop(1,"#ffffff00");oval(x,y,rx,ry,gr);
  ctx.strokeStyle=portal?"#e1aeff":"#ffe69a";ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=12;ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.ellipse(x,y,rx*.62,ry*.62,0,t*8,t*8+4.8);ctx.stroke();
 }else if(f.type==="meteorSky"){ctx.globalAlpha=Math.sin(t*Math.PI)*.14;ctx.fillStyle="#502080";ctx.fillRect(0,0,W,HH)}
 else if(f.type==="label"){ctx.globalAlpha=1-Math.max(0,t-.45)/.55;outlined(f.text,x,y-t*ch*.37,clamp(min*.16,10,19),c)}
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
function drawRitual(c){
 const a=c.area,x=a.c*cw,y=a.r*ch,w=a.cols*cw,h=a.rows*ch,final=c.kind==="finalRitual",pulse=.5+.5*Math.sin((c.total-c.left)*(final?8:5));
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
 const cx=x+w/2,cy=y+h/2,rx=w*.47,ry=h*.46,phase=(c.total-c.left)*1.05;
 const grad=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.max(rx,ry));
 grad.addColorStop(0,"#063b1bba");grad.addColorStop(.55,"#24d45255");grad.addColorStop(1,"#0c5b2b65");
 ctx.fillStyle=grad;ctx.fillRect(x,y,w,h);
 ctx.shadowColor="#5cff9d";ctx.shadowBlur=12;ctx.lineWidth=clamp(Math.min(cw,ch)*.04,1.5,4);
 ctx.strokeStyle="#60ff99";ctx.globalAlpha=.65+.3*pulse;ctx.strokeRect(x+2,y+2,w-4,h-4);
 for(let r=a.r;r<a.r+a.rows;r++)for(let col=a.c;col<a.c+a.cols;col++){ctx.globalAlpha=.28+.18*pulse;ctx.strokeRect(col*cw+2,r*ch+2,cw-4,ch-4)}
 ctx.globalAlpha=.85;ctx.translate(cx,cy);ctx.scale(rx,ry);ctx.lineWidth=3/Math.max(rx,ry);
 for(const rad of [1,.86,.56,.21]){ctx.beginPath();ctx.arc(0,0,rad,0,Math.PI*2);ctx.stroke()}
 for(let i=0;i<12;i++){const t=phase+i*Math.PI/6;ctx.beginPath();ctx.moveTo(Math.cos(t)*.87,Math.sin(t)*.87);ctx.lineTo(Math.cos(t+.15)*.98,Math.sin(t+.15)*.98);ctx.lineTo(Math.cos(t+.3)*.87,Math.sin(t+.3)*.87);ctx.stroke()}
 for(const k of [0,1]){ctx.beginPath();for(let i=0;i<=3;i++){const z=phase*.35+k*Math.PI+i*Math.PI*2/3;const x=Math.cos(z)*.79,y=Math.sin(z)*.79;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.stroke()}
 ctx.restore()
}
function draw(){
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,HH);if(!g)return;const shake=g.fx.find(f=>f.type==="ritualBurst"&&f.age<.33);if(shake){const p=1-shake.age/.33;ctx.translate(Math.sin(shake.age*92)*3*p,Math.cos(shake.age*79)*2*p)}
 for(const c of g.corpses){let t=c.age/c.dur;drawSprite(c.id,c.frame,c.side,c.x*cw,(c.r+(largeEnemy(c)?1.92:.92))*ch+ch*.16*t,{alpha:1-t,rot:(c.side==="cat"?-.8:.8)*t,sx:1,sy:1-.35*t})}
 for(const f of g.fx)if(["meteorMark","portal","meteorSky"].includes(f.type))drawFx(f);
 const charging=g.enemies.find(e=>e.hp>0&&isRitual(e.cast));if(charging)drawRitual(charging.cast);
 const units=[...g.cats,...g.enemies].filter(u=>u.hp>0).sort((a,b)=>(a.r+(largeEnemy(a)?1:0))-(b.r+(largeEnemy(b)?1:0))||a.x-b.x);for(const u of units)renderUnit(u);
 if(charging){const c=charging.cast,a=c.area;outlined((c.kind==="finalRitual"?"終極法陣":"毀滅法陣")+" · "+Math.max(1,Math.ceil(c.left))+"s",(a.c+a.cols/2)*cw,(a.r+.32)*ch,clamp(ch*.22,12,25),"#ccffd9")}
 for(const p of g.pickups){const x=(p.c+.75)*cw,y=(p.r+.68)*ch+Math.sin(p.age*5)*ch*.03,size=clamp(Math.min(cw,ch)*.44,18,45);ctx.save();ctx.shadowColor="#fff99b";ctx.shadowBlur=12;ctx.globalAlpha=p.life<3?.5+.5*Math.sin(p.age*11):1;if(crystalImg.complete&&crystalImg.naturalWidth)ctx.drawImage(crystalImg,x-size/2,y-size/2,size,size);else oval(x,y,size*.4,size*.4,"#ffff6c");outlined("+5",x,y+size*.5,clamp(size*.3,10,15),"#fff7a2");ctx.restore()}
 for(const s of g.shots)drawShot(s);for(const p of g.particles){ctx.save();ctx.globalAlpha=1-p.age/p.dur;ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=5;let size=p.size*(1-p.age/p.dur*.6);ctx.translate(p.x*cw,p.y*ch);ctx.rotate(p.age*6);ctx.fillRect(-size/2,-size/2,size,size);ctx.restore()}for(const f of g.fx)if(!["meteorMark","portal","meteorSky"].includes(f.type))drawFx(f)
}
function loop(now){let dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;if(!paused&&g?.active){let rem=dt*rate;while(rem>0){let step=Math.min(.025,rem);tick(step);rem-=step}}draw();requestAnimationFrame(loop)}
startMenu();requestAnimationFrame(loop);
})();
