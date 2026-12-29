"use strict";
const HEROES=[
 {id:"archer",name:"弓箭手",breed:"橘貓",cost:10,role:"遠程",range:9,hp:112,atk:26,cool:1.18,color:"#f8adbf",desc:"投擲毛毛球，攻擊同一行前方敵人。"},
 {id:"guard",name:"近衛兵",breed:"灰白貓",cost:10,role:"近戰防衛",range:1,hp:310,atk:37,cool:1.05,color:"#a8deff",desc:"近距離劍擊；盾牌吸收 25% 傷害。"},
 {id:"cannon",name:"重炮手",breed:"緬因貓",cost:30,role:"重火力",range:5,hp:156,atk:105,cool:2.5,color:"#ffc15e",desc:"炮彈命中後爆炸，波及附近喪屍。"},
 {id:"mage",name:"法師",breed:"暹羅貓",cost:50,role:"範圍魔法",range:9,hp:120,atk:63,cool:2.1,color:"#ce9bff",desc:"優先攻擊同一行後排；蓄力 25 秒後可發動全場魔法。"},
 {id:"chef",name:"伙頭兵",breed:"三花貓",cost:20,role:"能量支援",range:0,hp:145,atk:0,cool:5,color:"#ffe28b",desc:"每 5 秒完成料理，額外提供 10 能量。"}
];
const FOES=[
 {id:"zombie",name:"喪屍",hp:90,atk:22,cool:1.1,speed:.35,range:.64,desc:"基本近戰，數量制勝。"},
 {id:"tank",name:"坦克喪屍",hp:300,atk:32,cool:1.45,speed:.22,range:.72,armor:.18,desc:"肉盾，承受大量傷害。"},
 {id:"robot",name:"喪屍哨兵機械人",hp:430,atk:48,cool:3.0,speed:.21,range:3.75,desc:"殘破巨型機甲，蓄力後發射激光。"},
 {id:"witch",name:"喪屍女巫",hp:218,atk:36,cool:1.65,speed:.29,range:.72,desc:"每隔 9 秒瞬移兩格；吸收陣亡喪屍最大血量的 1%。"},
 {id:"boss",name:"末日博士",hp:1650,atk:80,cool:1.65,speed:.16,range:.9,shield:380,desc:"能量盾、近戰重拳；血量降至一半時復活同波陣亡喪屍一次。"}
];
const DATA={heroes:HEROES,foes:FOES,energy:{initial:20,period:5,amount:10,cap:999,chefAmount:10},rows:5,cols:9,waves:5,charge:25,levels:[0,3,7,12,19],deck:["archer","guard","cannon","chef","mage","archer","archer","guard","chef","cannon","mage","guard"]};
const H=Object.fromEntries(HEROES.map((a,i)=>[a.id,{...a,index:i}]));
const E=Object.fromEntries(FOES.map((a,i)=>[a.id,{...a,index:i}]));
