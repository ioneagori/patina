import { WaveDriver } from './wave.js?v=15';
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = (a, b, mix) => a + mix * (b - a);

export function emptyAudio() {
  return {
    trace:new Float32Array(64), accents:new Float32Array(3), pressure:0, measured:false,
    sustain:0, pitch:.5, level:0, bass:0, mid:0, high:0, beat:0, tempo:0, brightness:0,
    spectrum:new Uint8Array(1024), wave:new Uint8Array(2048).fill(128)
  };
}

export function previewAudio(frame, time, seed=0) {
  // Metadata alone carries no timing signal. Let the surface drift without a beat.
  frame.level = .59;
  frame.bass = .42;
  frame.mid = .36 + .065*Math.sin(time*.29 + seed%53);
  frame.high = .19;
  frame.brightness = .39;
  frame.beat = frame.tempo = 0;
  return frame;
}

export class Meter {
  constructor(context, stream, computer = false, native = false) {
    this.frame = emptyAudio();
    this.frame.measured=true;
    this.driver=new WaveDriver(context.sampleRate);
    this.context = context;
    this.computer = computer;
    this.native=native;
    if(native)this.analyser={fftSize:2048};
    else{
    this.input = stream instanceof HTMLMediaElement ? context.createMediaElementSource(stream) : context.createMediaStreamSource(stream);
    this.analyser = context.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = .12;
    this.analyser.minDecibels = -95;
    this.analyser.maxDecibels = -20;
    this.input.connect(this.analyser);
    }
    this.lastBeat = 0;
    this.previous = new Uint8Array(1024);
    this.fluxMean = 0;
    this.previousLevel = 0;
    this.peak = .08;
    this.last = performance.now();
    this.samples = new Float32Array(2048);
    this.intervals = [];
    this.held = new Float32Array(128);
  }

  band(low, high) {
    const size = this.context.sampleRate / this.analyser.fftSize;
    const start = Math.max(1, Math.round(low / size));
    const end = Math.min(1024, Math.round(high / size));
    let sum = 0;
    for (let i = start; i < end; i++) sum += this.frame.spectrum[i] ** 2;
    return clamp(Math.sqrt(sum / Math.max(1, end - start)) / 215);
  }

  read(now, packet) {
    const dt = Math.max(0, Math.min(150, now - this.last));
    this.last = now;
    const f = this.frame;
    let rms,line;
    if(this.native){
      const bytes=packet?.bins?atob(packet.bins):'';
      f.spectrum.fill(0);
      for(let i=0;i<bytes.length;i++)f.spectrum[i]=bytes.charCodeAt(i);
      rms=packet?.rms||0;
      line=packet?.line?atob(packet.line):'';
    }else{
    this.analyser.getByteFrequencyData(f.spectrum);
    this.analyser.getFloatTimeDomainData(this.samples);
    let power = 0;
    for (let i = 0; i < this.samples.length; i++) {
      const value = this.samples[i];
      power += value * value;
      f.wave[i] = clamp(.5 + value * .5) * 255;
    }
    rms = Math.sqrt(power / this.samples.length);
    }
    this.peak = Math.max(this.computer ? .001 : .027, rms, this.peak * Math.exp(-dt / 3600));
    const gate = this.computer ? clamp((rms - .00002) / .00025) : clamp((rms - .0012) / .004);
    const level = gate * Math.sqrt(rms / this.peak);
    f.level = smooth(f.level, level, 1 - Math.exp(-dt / (level > f.level ? 12 : 95)));
    f.bass = this.band(40,250) * gate;
    f.mid = this.band(250,2000) * gate;
    f.high = this.band(2000,12000) * gate;
    this.driver.read(this.samples,rms,gate,dt,f,line);
    const balance = (f.high + f.mid * .35) / (.01 + f.bass + f.mid + f.high);
    f.brightness = smooth(f.brightness, clamp(balance * 1.7), 1 - Math.exp(-dt / 800));
    // Track the age of persistent peaks, tolerating small movements between FFT bins.
    // Multiple partials may ring simultaneously. This is not vocal isolation.
    const hz = this.context.sampleRate / this.analyser.fftSize;
    let strongest=0, pitch=f.pitch, peak=0;
    for(let i=3;i<127;i++) peak=Math.max(peak,f.spectrum[i]);
    for(let i=3;i<127;i++){
      const center=f.spectrum[i], left=f.spectrum[i-1], right=f.spectrum[i+1];
      const ringing=level>.055 && center>Math.max(54,peak-42) && center>=left && center>=right &&
        center>Math.min(f.spectrum[i-2],f.spectrum[i+2])+6;
      const age=this.held[i]=ringing ? Math.min(6,this.held[i]+dt/1000) :
        this.held[i]*Math.exp(-dt/(level>.055 && Math.max(left,right)>peak-24?245:85));
      const weight=(1-Math.exp(-age*.93))*clamp(center/Math.max(1,peak)) * gate;
      if(weight>strongest){
        strongest=weight;
        pitch=clamp(Math.log2(i*hz/70)/5);
      }
    }
    f.sustain=smooth(f.sustain,strongest,1-Math.exp(-dt/(strongest>f.sustain?120:440)));
    f.pitch=smooth(f.pitch,pitch,1-Math.exp(-dt/123));
    // Positive spectral flux detects new drum hits even in a loud, steady mix.
    // Give the low bins their own weight so they survive dense high frequencies.
    let low = 0, body = 0, air = 0;
    for (let i = 1; i <= 360; i++) {
      const increase = Math.max(0, f.spectrum[i] - this.previous[i]);
      this.previous[i] = f.spectrum[i];
      if (i <= 10) low += increase;
      else if (i <= 80) body += increase;
      else air += increase;
    }
    const flux = gate * (low / 400 + body / 2800 + air / 11200 +
      .85 * Math.max(0, level - this.previousLevel));
    this.previousLevel = level;
    const excess = flux - this.fluxMean * 1.32;
    this.fluxMean = smooth(this.fluxMean, flux, 1 - Math.exp(-dt / 380));
    f.beat *= Math.exp(-dt / 95);
    const gap = now - this.lastBeat;
    if (gap >= 145 && excess > .075 && level > .1) {
      f.beat = Math.max(f.beat, clamp(.34 + 1.85 * excess));
      if (gap >= 250 && gap < 1000) {
        this.intervals.push(gap);
        if (this.intervals.length > 10) this.intervals.shift();
        const sorted = [...this.intervals].sort((a,b) => a-b);
        f.tempo = 60000 / sorted[Math.floor(sorted.length / 2)];
      }
      this.lastBeat = now;
    }
    if (gap > 3200) {
      f.tempo = 0;
      this.intervals.length = 0;
    }
    return f;
  }
}

export function capture(source, here=false, device='') {
  const devices = navigator.mediaDevices;
  if (source === 'computer' && !device) {
    if (!devices?.getDisplayMedia) throw Error('Choose External Mic or use a desktop browser with tab audio.');
    return devices.getDisplayMedia({
      video:{displaySurface:'browser', frameRate:{ideal:1}},
      audio:{...(here?{restrictOwnAudio:false}:{}),suppressLocalAudioPlayback:false, echoCancellation:false, noiseSuppression:false, autoGainControl:false}, systemAudio:'include', selfBrowserSurface:here?'include':'exclude', ...(here?{preferCurrentTab:true}:{})
    });
  }
  if (!devices?.getUserMedia) throw Error('Microphone access requires HTTPS and a supported browser.');
  return devices.getUserMedia({audio:{...(device?{deviceId:{exact:device}}:{}),echoCancellation:false, noiseSuppression:false, autoGainControl:false}});
}

