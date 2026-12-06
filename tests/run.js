'use strict';
// Testlauf ohne Abhängigkeiten:  node tests/run.js   (oder: npm test)
const fs=require('fs'),vm=require('vm'),path=require('path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const js=html.match(/<script>([\s\S]*)<\/script>/)[1].replace('"use strict";','');
const P=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:P(),apply:()=>P(),set:()=>true,construct:()=>P()});
const mock={mode:'quiet',amp:0.001};
class Ctx{constructor(){this.state='running';this.sampleRate=48000;this.destination={}}
 resume(){return Promise.resolve()}close(){return Promise.resolve()}addEventListener(){}
 createAnalyser(){return{connect(){},disconnect(){},getFloatTimeDomainData(b){for(let i=0;i<b.length;i++)b[i]=mock.mode==='zeros'?0:mock.amp*Math.sin(i*.3)}}}
 createMediaStreamSource(){return{connect(){},disconnect(){}}}createGain(){return{gain:{value:1},connect(){},disconnect(){}}}
 createScriptProcessor(){return{connect(){},disconnect(){},onaudioprocess:null}}}
const track={label:'Test',muted:false,readyState:'live',enabled:true,addEventListener(){},stop(){},applyConstraints:async()=>{mock.amp=0.001}};
const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
const doc={getElementById:()=>P(),createElement:()=>P(),addEventListener(){},removeEventListener(){}};
const ctx={document:doc,window:{},addEventListener(){},requestAnimationFrame(){},performance:{now:()=>0},localStorage:{getItem:()=>null,setItem(){}},setTimeout(){},navigator:{mediaDevices:{getUserMedia:async()=>stream,enumerateDevices:async()=>[]}},console,Math,location:{hostname:'x'},isSecureContext:true,AudioContext:Ctx};
ctx.window=ctx;vm.createContext(ctx);vm.runInContext(js+';this.__api=window.__stille',ctx);
const A=ctx.__api,S=A.S,MS=A.CFG.milestones;
let pass=0,fail=0;
const ok=(c,msg)=>{if(c){pass++;console.log('  ✓',msg)}else{fail++;console.log('  ✗ FEHLER:',msg)}};
const run=async sec=>{for(let t=0;t<sec;t+=1/60){A.update(1/60);await Promise.resolve();await Promise.resolve()}};
(async()=>{
 console.log('Ruhezeit & Mikrofon');
 A.newRound();S.set.sound=false;mock.mode='quiet';mock.amp=0.001;await A.micOn();ok(S.mic.on,'Mikrofon lässt sich aktivieren');
 S.cal={t:0,sum:0,samples:[]};await run(6);ok(S.mic.calibrated,'Kalibrierung wird abgeschlossen');
 A.startCalm();await run(10);ok(Math.abs(S.calm-10)<.3&&!S.tr.paused,'Ruhe zählt die Ruhezeit hoch');
 mock.amp=0.1;await run(4);ok(S.tr.paused,'Anhaltender Lärm pausiert die Ruhezeit');
 const t0=S.calm;await run(3);ok(Math.abs(S.calm-t0)<.05,'Während der Pause läuft die Zeit nicht weiter');
 mock.amp=0.001;await run(6);ok(!S.tr.paused&&S.calm>t0+1,'Nach Ruhe läuft die Zeit weiter');ok(S.calm>=t0,'Bereits gesammelte Ruhezeit geht nie verloren');
 A.newRound();mock.amp=0.001;await A.micOn();S.mic.calibrated=true;S.phase='calm';S.tr.reset();
 for(let i=0;i<30;i++){mock.amp=(i>=12&&i<15)?0.2:0.001;await run(1/10)}   // Lärmstoß von 0,3 s (+ ca. 0,4 s Nachklingen der Glättung): unter der Toleranz von 1 s
 ok(!S.tr.paused&&S.calm>2.5,'Ein kurzer Geräuschstoß (0,3 s) pausiert die Ruhezeit nicht (Toleranz)');
 A.newRound();mock.mode='zeros';await A.micOn();S.mic.calibrated=true;S.phase='calm';S.tr.reset();await run(3.5);
 ok(S.calm===0,'Mikrofon liefert nur Nullen: Zeit läuft nicht blind weiter');
 A.newRound();mock.mode='quiet';mock.amp=1e-6;await A.micOn();await run(5);ok(S.agcTried&&S.set.micProc,'Extrem leises Signal: Browser-Verstärkung wird zugeschaltet');
 A.newRound();A.S.mic.on=false;S.phase='calm';S.manualRun=true;S.tr.reset();await run(5);ok(S.calm>4.5,'Manueller Modus ohne Mikrofon zählt Ruhezeit');
 console.log('Freischaltungen');
 A.newRound();S.phase='calm';S.manualRun=true;S.mic.on=false;const got={};let t=0;
 while(t<640){A.update(.5);t+=.5;for(const u of S.unlocked)if(!(u in got))got[u]=t}
 const want={sword:30,archer:60,knight:180,unicorn:300,wizard:420,dragon:600};
 for(const k in want)ok(got[k]===want[k],`${k} erscheint nach ${want[k]} Sekunden`);
 ok(S.unlocked.length===6&&new Set(S.unlocked).size===6,'Jede Einheit erscheint nur einmal');
 console.log('Gegnerarmee bleibt stabil');
 for(const diff of['easy','normal','hard']){A.newRound();S.set.bal='auto';S.set.diff=diff;S.set.sound=false;let prev=[],lost=0;
  for(const m of MS){A.unlock(m.u);const now=S.foes.slice();lost+=prev.filter(p=>!now.includes(p)).length;prev=now}
  const before=S.foes.slice();A.startBattle();ok(lost===0&&before.every(u=>S.foes.includes(u)),`Stufe ${diff}: keine Gegner verschwinden oder werden ersetzt`)}
 console.log('Kampf und Balancing (echter Spielverlauf, 8 Kämpfe je Stufe)');
 for(const diff of['easy','normal','hard'])for(let k=1;k<=MS.length;k++){let w=0;const T=8;
  for(let i=0;i<T;i++){A.newRound();S.set.bal='auto';S.set.diff=diff;S.set.sound=false;for(let j=0;j<k;j++){A.unlock(MS[j].u)}
   A.startBattle();let n=0;while(S.phase==='battle'&&n++<5000)A.battleStep(.05);
   if(S.units.some(u=>u.def<0&&u.hp>0)&&!S.foes.some(u=>u.def<0&&u.hp>0))w++}
  ok(w>=6,`${diff}, ${k} Einheit(en): Siege ${w}/${T} (faire Siegchance)`)}
 A.newRound();S.set.bal='manual';Object.assign(S.set,{orcAxe:10,orcBow:10,troll:5,blackKnight:5,minotaur:3,hydra:2});A.buildFoes();S.unlocked=MS.map(m=>m.u);S.units=S.unlocked.map(id=>A.mkUnit(id,'me',A.SLOT[id][0],A.SLOT[id][1]));
 A.startBattle();let n=0;while(S.phase==='battle'&&n++<6000)A.battleStep(.05);ok(S.phase==='result'&&S.foeCounts.hydra===2,'Maximalkampf mit 35 Gegnern endet mit Ergebnisbildschirm');
 A.newRound();S.set.bal='auto';A.startBattle();ok(S.phase!=='battle','Kampf mit leerer Armee startet nicht');
 console.log('Zeichnen');
 const all=['sword','archer','knight','unicorn','wizard','dragon','orcAxe','orcBow','troll','blackKnight','minotaur','hydra'];let draw=true;
 try{A.newRound();S.units=all.map((t,i)=>A.mkUnit(t,i<6?'me':'foe',200+i*100,700));for(const an of['idle','walk'])for(const ap of[0,.4,.8]){S.units.forEach(u=>{u.anim=an;u.atk=ap});A.draw()}}catch(e){draw=false;console.log(e)}
 ok(draw,'Alle 12 Figuren lassen sich in allen Animationen zeichnen');
 console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);process.exit(fail?1:0);
})();
