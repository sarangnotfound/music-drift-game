/* Sync-test probe: runs on the audio rendering thread and reports the exact sample frame at which
   each test click (a 3-sample plateau of 0.9) reaches this node. Used only by js/synctest.js. */
class MDProbe extends AudioWorkletProcessor {
  constructor(){ super(); this.armed = true; this.last = -1e12; }
  process(inputs, outputs){
    const inp = inputs[0] && inputs[0][0], out = outputs[0] && outputs[0][0];
    if(inp){
      for(let i = 0; i < inp.length; i++){
        const v = Math.abs(inp[i]), f = currentFrame + i;
        if(this.armed && v > 0.5){ this.port.postMessage(f); this.last = f; this.armed = false; }
        else if(!this.armed && v < 0.05 && f - this.last > sampleRate * 0.01) this.armed = true;
      }
      if(out) out.set(inp);
    }
    return true;
  }
}
registerProcessor("md-probe", MDProbe);
