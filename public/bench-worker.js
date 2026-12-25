const log=(m)=>postMessage(m);
onmessage=async(e)=>{try{
 const {KokoroTTS}=await import("./vendor/kokoro.web.js");
 log(`cores ${navigator.hardwareConcurrency} isolated ${crossOriginIsolated}`);
 for(const dtype of e.data.split(",")){
  try{
  let t=performance.now();const tts=await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX",{dtype,device:"wasm"});log(`${dtype} loaded ${Math.round(performance.now()-t)}ms`);
  for(const s of ["Hello, darling.","The first time I said no, the world had to rewind.","What does it look like when you stop asking?","Hello, darling."]){
   t=performance.now();const a=await tts.generate(s,{voice:"af_bella",speed:1.12});const ms=performance.now()-t;let p=0;for(const v of a.audio)p=Math.max(p,Math.abs(v));log(`${dtype} ${Math.round(ms)}ms for ${(a.audio.length/24000).toFixed(2)}s  x${(ms/1000/(a.audio.length/24000)).toFixed(2)} peak ${p.toFixed(2)}`)}
  await tts.model.dispose?.();
  }catch(err){log(`${dtype} FAILED ${err?.message||err}`)}
 }log("done")}catch(err){log("FAILED "+err)}};
