// This node has no audio output. Only the local matching worker receives frames.
class LocalTap extends AudioWorkletProcessor {
  buffer=new Float32Array(8192);
  i=0;
  process(inputs){
    const channels=inputs[0];
    if(!channels?.length)return true;
    for(let j=0;j<channels[0].length;j++){
      let x=0;
      for(const c of channels)x+=c[j];
      this.buffer[this.i++]=x/channels.length;
      if(this.i===this.buffer.length){
        this.port.postMessage(this.buffer,[this.buffer.buffer]);
        this.buffer=new Float32Array(8192);
        this.i=0;
      }
    }
    return true;
  }
}
registerProcessor('local-tap',LocalTap);
