const box=document.createElement("pre");box.id="st";box.style.cssText="position:fixed;z-index:99;left:0;top:0;right:0;max-height:60%;overflow:auto;background:#000d;color:#fff;font:12px monospace;margin:0;padding:6px;white-space:pre-wrap";box.textContent="selftest\n";
const b=document.createElement("button");b.textContent="RUN TEST";b.style.cssText="position:fixed;z-index:100;right:0;top:0;padding:14px";document.body.append(box,b);
const say=(t)=>box.textContent+=t+"\n",nap=(ms)=>new Promise(r=>setTimeout(r,ms));
b.onclick=async()=>{try{const v=globalThis.__v;v.unlock();b.remove();const t0=performance.now();
v.preload((s)=>{if(s.type==="ready")say("ready threads "+s.threads+" warm "+s.warmupMs);if(s.type==="error"||s.type==="rescue")say(s.type+" "+s.message)});
await v.maker.whenReady();const load=((performance.now()-t0)/1000).toFixed(1);
const worker=v.maker.worker,ctx=v.ctx;
const tap=ctx.createAnalyser();tap.fftSize=2048;v.volume.connect(tap);const buf=new Float32Array(2048);const loud=()=>{tap.getFloatTimeDomainData(buf);let m=0;for(const x of buf)m=Math.max(m,Math.abs(x));return m};
const A="Okay. Money first, because that's the part that scares you, and then we can talk about the rest of your life, the house, the kids, and the man who thinks he owns all three.";
const B="No. I walked out of the garden, sweetheart.";
const speak=(t,stopAt)=>new Promise(async r=>{while(loud()>.003)await nap(20);await nap(200);let at=performance.now(),first=0,started=0,ended=0,mouth=0,sync=0;v.speak(t,{onstart:()=>started=performance.now()-at,onlevel:(l,s)=>{mouth++;if(s?.synced)sync++},onend:()=>ended=performance.now()-at});
let stopped=0,quiet=0,lastLoud=0;for(;;){await nap(5);const now=performance.now()-at,l=loud();if(!first&&l>.02)first=now;
if(stopAt&&first&&!stopped&&now>first+stopAt){v.cancel();stopped=performance.now()-at}
if(stopped&&l>.002)lastLoud=now;if(stopped&&now>stopped+1500)return r({first,stop:Math.max(0,lastLoud-stopped),after:ended,making:v.making});if(ended)return r({first,started,ended,mouth,sync})}});
const f=(o)=>JSON.stringify(o,(k,x)=>typeof x==="number"?Math.round(x):x);
say("load "+load+"s");say("say "+f(await speak(B)));say("say "+f(await speak(A)));
for(const ms of [300,1200,3000]){say("stop@"+ms+" "+f(await speak(A,ms)));say("  then "+f(await speak(B)))}
// stop before she has begun, many times quickly, then talk
for(let i=0;i<8;i++){v.speak(A,{});await nap(40+i*30);v.cancel()}say("  after 8 quick stops "+f(await speak(B)));
// new question right on top of her: longest freeze of the page
let worst=0,last=performance.now(),go=true;(function tick(){const n=performance.now();worst=Math.max(worst,n-last);last=n;if(go)requestAnimationFrame(tick)})();const p=speak(A,1500);await p;say("  over "+f(await speak(B))+" longest page freeze "+Math.round(worst)+"ms");go=false;
say("same engine "+(worker===v.maker.worker)+" same player "+(ctx===v.ctx)+" gaps "+(v.gaps||0)+" pace "+v.pace.toFixed(2));
const names=await caches.keys();for(const n of names)say("kept "+n+": "+(await (await caches.open(n)).keys()).map(r=>r.url.split("/").pop()).join(", "));
say("isolated "+crossOriginIsolated+" persisted "+await navigator.storage.persisted());say("nohelper…");v.maker.worker.terminate();await new Promise(r=>{const w=new Worker("./voice-worker-nohelper.js",{type:"module"});let n=0;const t=performance.now();w.onerror=e=>(say("worker error "+e.message),r());w.onmessage=({data:m})=>{if(m.type==="ready"){say("nohelper ready threads "+m.threads+" "+Math.round(performance.now()-t));w.postMessage({type:"speak",id:1,text:A})}if(m.type==="piece")n+=m.data.length/m.sr;if(m.type==="audio")say("nohelper pace "+m.slowness.toFixed(2)+" secs "+n.toFixed(1)),r();if(/error/.test(m.type))say(m.type+" "+m.message),r()};w.postMessage({type:"load"})});say("END")}catch(e){say("ERR "+(e.stack||e))}};
