"use strict";
/* Song analysis off the main thread. Loads the very same util.js + analysis.js the page uses (no
   copied code), and runs analyzePCM() on the 22.05 kHz mono PCM that analyze() resampled on the
   main thread (Web Audio is not available in workers).
     in:  { id, x: Float32Array (transferred), SR, duration }
     out: { id, type: "progress", p } … then { id, type: "done", result } or { id, type: "error", error }
   The result's typed arrays are transferred back. */
importScripts("util.js", "analysis.js", "rhythm.js");

onmessage = async e => {
  const { id, x, SR, duration } = e.data;
  let lastP = -1;
  const onProgress = p => { if(p - lastP >= 0.02 || p >= 1){ lastP = p; postMessage({ id, type: "progress", p }); } };
  try{
    const result = await analyzePCM(x, SR, duration, onProgress);
    const transfer = [];
    for(const v of Object.values(result)) if(ArrayBuffer.isView(v) && !transfer.includes(v.buffer)) transfer.push(v.buffer);
    postMessage({ id, type: "done", result }, transfer);
  }catch(err){
    postMessage({ id, type: "error", error: String(err && err.message || err) });
  }
};
