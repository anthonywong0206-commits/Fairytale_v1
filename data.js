"use strict";
const HEROES=[
 {id:"archer",name:"弓箭手",breed:"橘貓",cost:10,role:"遠程",range:9,hp:112,atk:26,cool:1.18,color:"#f8adbf",desc:"投擲毛毛球，攻擊同一行前方敵人。"},
 {id:"guard",name:"近衛兵",breed:"灰白貓",cost:10,role:"近戰防衛",range:1,hp:310,atk:37,cool:1.05,color:"#a8deff",desc:"近距離劍擊；盾牌吸收 25% 傷害。Lv.5 進化，死亡化為聖靈。"},
 {id:"cannon",name:"重炮手",breed:"緬因貓",cost:30,role:"重火力",range:4,hp:156,atk:105,cool:1.45,splash:4,color:"#ffc15e",desc:"快速炮擊，攻擊前方 4 格內（可跨行），落點 4 格內範圍濺射，距離愈遠傷害愈低。"},
 {id:"mage",name:"法師",breed:"暹羅貓",cost:50,role:"範圍魔法",range:9,hp:120,atk:63,cool:2.1,color:"#ce9bff",desc:"優先攻擊同一行後排；蓄力 25 秒後可發動全場流星攻擊，五行同步受到轟炸。"},
 {id:"chef",name:"伙頭兵",breed:"三花貓",cost:20,role:"能量支援",range:0,hp:145,atk:0,cool:5,color:"#ffe28b",desc:"每 5 秒完成料理，額外提供 10 能量。"}
];
// Unit identity remains its base role. Evolution changes the art, stats and skills.
const EVOLVED_HEROES=[
 {...HEROES[0],id:"evo-archer",baseId:"archer",name:"精靈弓箭手",role:"貫穿遠程",hp:180,atk:45,cool:1,range:9,color:"#87ffb2",desc:"穿雲箭貫穿同一行所有前方敵人。"},
 {...HEROES[1],id:"evo-guard",baseId:"guard",name:"聖殿騎士",role:"神聖防衛",hp:600,atk:65,cool:1,range:1,color:"#9ceaff",special:15,desc:"Lv.5 進化；減傷 45%，擋住貫穿攻擊並保護身後友軍（女巫在場時失效，但仍保留自身護盾及減傷）。每 15 秒產生護盾並保護上下相鄰友軍；死亡化為聖靈。"},
 {...HEROES[2],id:"evo-cannon",baseId:"cannon",name:"戰爭機甲",role:"全域火力",hp:280,atk:160,cool:1.15,range:7,color:"#ffe48e",special:20,desc:"快速範圍炮擊，落點 4 格內濺射，距離愈遠傷害愈低；每 20 秒向不同戰線發射追蹤導彈。"},
 {...HEROES[3],id:"evo-mage",baseId:"mage",name:"時空大法師",role:"時空魔法",hp:220,atk:100,cool:2.1,range:9,color:"#db9dff",special:30,desc:"保留流星天襲；每 30 秒將各行最接近家園的敵人送回後方，博士僅擊退最多兩格（無敵期間免疫）。Lv.10 後每升一級冷卻減 1 秒（最短 12 秒）。"},
 {...HEROES[4],id:"evo-chef",baseId:"chef",name:"大管家",role:"能量補給",hp:250,atk:0,cool:5,range:0,color:"#ffe28b",special:30,desc:"每 5 秒生產 20 能量；每 30 秒為最前線受傷貓咪回復 50% 最大血量。Lv.10 後每升一級冷卻減 1 秒（最短 12 秒）。"}
];
const EVO=Object.fromEntries(EVOLVED_HEROES.map(a=>[a.baseId,a]));
const XP_REWARD={zombie:1,tank:3,robot:4,witch:5,boss:10};
const EVOLVE_AT=10;
const evolveLevel=id=>id==="guard"?5:EVOLVE_AT;
const specialCooldown=u=>u?.evolved&&u.d.special?Math.max(12,u.d.special-((u.id==="chef"||u.id==="mage")?Math.max(0,u.level-10):0)):0;
const levelFactor=(level,early,mid,late)=>{const n=Math.max(0,level-1);return 1+Math.min(n,4)*early+Math.min(Math.max(0,n-4),5)*mid+Math.max(0,n-9)*late};
const healthFactor=level=>levelFactor(level,.19,.10,.045);
const attackFactor=level=>levelFactor(level,.22,.12,.05);
const COIN_REWARD={zombie:1,tank:5,robot:8,witch:10,boss:50,"boss-high":100};
const SHOP_ITEMS=[
 {id:"energy",type:"prep",name:"能量補給袋",short:"能量補給",price:20,desc:"起始能量 +20（40 → 60）。"},
 {id:"home",type:"prep",name:"家園護符",short:"家園護符",price:25,desc:"家園起始生命 +20（100 → 120）。"},
 {id:"medal",type:"prep",name:"勇者徽章",short:"勇者徽章",price:35,desc:"首位戰鬥貓咪直接 Lv.3；伙頭兵不消耗效果。"},
 {id:"potion",type:"tactic",name:"戰地藥劑",short:"戰地藥劑",price:30,desc:"指定 3×3 友軍回復 35% 最大生命。",hint:"點選中心格 · 3×3 範圍療傷"},
 {id:"transfer",type:"tactic",name:"轉移卷軸",short:"轉移卷軸",price:40,desc:"移動一名貓咪至 3 格內空位，可避開毀滅法陣。",hint:"先點選要移動的貓咪"},
 {id:"frost",type:"tactic",name:"冰封水晶",short:"冰封水晶",price:45,desc:"凍結指定一行普通敵人 5 秒；首領免疫。",hint:"點選有敵人的一行 · 凍結 5 秒"},
 {id:"focus",type:"tactic",name:"集火令牌",short:"集火令牌",price:50,desc:"射程內友軍優先攻擊指定敵人 10 秒。",hint:"點選敵人 · 集火 10 秒"},
 {id:"purify",type:"tactic",name:"淨化聖石",short:"淨化聖石",price:60,desc:"清除 3×3 友軍灼傷；不解除女巫全場詛咒。",hint:"點選中心格 · 3×3 範圍淨化"}
];
const SHOP=Object.fromEntries(SHOP_ITEMS.map(a=>[a.id,a]));
const SOULS_NEEDED=20;
const xpNeeded=level=>[0,3,4,5,7,8,9,10,11,12][level]||Math.min(30,level+3);
const FOES=[
 {id:"zombie",name:"喪屍",hp:90,atk:22,cool:1.1,speed:.35,range:.64,desc:"基本近戰，數量制勝。"},
 {id:"tank",name:"坦克喪屍",hp:800,atk:50,cool:1.65,speed:.19,range:1,armor:.25,rows:2,cols:2,desc:"2×2 四格大型肉盾，減免 25% 傷害；重拳同時攻擊前方兩行。"},
 {id:"robot",name:"哨兵",hp:430,atk:65,cool:3.2,speed:.21,range:5,desc:"殘破機甲，蓄力發射紅色貫穿激光，攻擊前方同一行所有射程內貓咪。"},
 {id:"witch",name:"喪屍女巫",hp:260,atk:85,cool:3.5,speed:.28,range:9,desc:"後排赤紅魔光，附帶 3 秒灼傷；吸收陣亡喪屍最大血量的 1%；在場期間敵軍出現頻率與移動速度 +10%，禁用聖殿騎士的貫穿阻擋（不疊加）。"},
 {id:"boss",name:"毀滅博士",hp:1650,atk:80,cool:1.65,speed:.22,range:2,rangedRange:7,rangedCool:5.2,rangedPower:.70,blockCool:6.5,rows:2,cols:2,summonCool:15,desc:"初階巨斧戰士：佔 2×2 格，後方徘徊及緩慢推進，雙行迴旋飛斧、擋格、近戰，週期召喚大量突擊喪屍。登場無敵 20 秒，半血施放 4×4 毀滅法陣，5 秒後吞噬區內貓咪；剩餘 10% 血量啟動 10 秒終極法陣，吞噬敵我與自身。"}
];
const BOSS_ADVANCED={...FOES[4],id:"boss-high",name:"毀滅博士 · 終焉主宰",hp:3200,atk:150,cool:2.65,speed:.22,range:2,rangedRange:9,rangedCool:2.65,summonCool:12,desc:"進階：佔 2×2 格，後方徘徊及召喚喪屍；星核手套雙行貫穿魔光，登場無敵 20 秒。半血施放 4×4 毀滅法陣，5 秒後吞噬區內貓咪；剩餘 10% 血量啟動 10 秒終極法陣，吞噬敵我與自身。"};
// Difficulty multipliers refer to the original baseline enemy stats and spawn patterns.
// interval: seconds between spawns multiplier; count: enemies per wave multiplier.
const DIFFICULTIES={
 drill:{name:"演習",hp:.85,atk:.88,speed:.92,count:.90,interval:1.12,cool:1.04,elite:0},
 alert:{name:"警報",hp:1,atk:1,speed:1,count:1,interval:1,cool:1,elite:1},
 terror:{name:"恐怖",hp:1.13,atk:1.13,speed:1.06,count:1.15,interval:.92,cool:.96,elite:2},
 disaster:{name:"災難",hp:1.28,atk:1.25,speed:1.12,count:1.30,interval:.83,cool:.91,elite:3},
 apocalypse:{name:"末日",hp:1.45,atk:1.40,speed:1.20,count:1.45,interval:.74,cool:.86,elite:4}
};
const MODES={
 story:{name:"劇情模式",desc:"櫻花庭園第一章：五波攻勢，擊退最終首領。",waves:5},
 endless:{name:"無盡模式",desc:"無限波次，敵軍逐步變強；每五波再遇毀滅博士。",waves:Infinity},
 practice:{name:"練習模式",desc:"自由召喚敵人、補滿魔力，家園不會失守。",waves:Infinity}
};
const STORY_WAVES=["邊境異動","重裝入侵","鋼鐵圍城","亡靈警鐘","毀滅降臨"];
const DATA={heroes:HEROES,foes:FOES,energy:{initial:40,period:5,amount:10,cap:150,practiceCap:999,chefAmount:10},prep:10,rows:5,cols:9,waves:5,charge:25,evolveAt:10,deck:["archer","guard","cannon","chef","mage","archer","archer","guard","chef","cannon","mage","guard"]};
const H=Object.fromEntries(HEROES.map((a,i)=>[a.id,{...a,index:i}]));
const E=Object.fromEntries(FOES.map((a,i)=>[a.id,{...a,index:i}]));
