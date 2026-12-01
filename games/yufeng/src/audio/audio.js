// Wind and water beds, recorded gulls and sword rushes, and pitched travel cues.
//   wind   - broadband noise that gets louder and airier with speed, with slow gusts
//   skim   - spray hiss on water
//   surf   - the sea, louder near the shore
//   chimes - a bell when a seed is caught
// Nothing here holds a pitch: no oscillator runs continuously, and no filter is resonant enough
// or swept far enough to be heard as a tone (an earlier build had a pad drone that glided between
// chords and a wind band that swept two octaves with speed; both read as a whine and are gone).
const SURF = { NONE: 0, WATER: 1, FLOWERS: 2, GRASS: 3, ROCK: 4, SAND: 5 };

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.t = 0;
    this.gust = 0;
    this.field={};
    this.recordings=Promise.all(['gulls','sword'].map(async name=>{
      const response=await fetch('./assets/field/'+name+'.ogg');
      if(!response.ok)throw Error('Missing recording '+name);
      return [name,await response.arrayBuffer()];
    }));
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({latencyHint:.003}));
    const out = (this.master = ctx.createGain());
    out.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    out.connect(comp).connect(ctx.destination);
    this.bellOut=ctx.createGain();this.bellOut.gain.value=this.muted?0:.56;
    this.bellOut.connect(ctx.destination);
    this.recordings.then(files=>Promise.all(files.map(async ([name,bytes])=>{
      this.field[name]=await ctx.decodeAudioData(bytes);
    }))).catch(e=>console.error(e));
    out.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 2.5);

    // shared noise bed
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        // pink-ish (Paul Kellet's economy filter)
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
      }
    }
    const noise = (rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 3); return s; };
    const band = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };

    // wind: body + hiss. The body's band is wide and barely moves; speed is heard as loudness and
    // as more hiss on top, not as a rising note.
    this.breathNoise=buf;
    this.windF = band('bandpass', 420, 0.35);
    this.windG = gain(0);
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1);
    noise(1).connect(this.windF).connect(this.windG).connect(this.pan).connect(out);
    this.hissF = band('highpass', 2600, 0.5);
    this.hissG = gain(0);
    noise(1.31).connect(this.hissF).connect(this.hissG).connect(this.pan);
    this.rumF = band('lowpass', 130, 0.7);
    this.rumG = gain(0);
    noise(0.71).connect(this.rumF).connect(this.rumG).connect(out);

    // skim layer
    this.skimF = band('bandpass', 5200, 0.5);
    this.skimG = gain(0);
    noise(1.17).connect(this.skimF).connect(this.skimG).connect(this.pan);

    // surf
    this.surfF = band('lowpass', 520, 0.4);
    this.surfG = gain(0);
    noise(0.83).connect(this.surfF).connect(this.surfG).connect(out);

    // reverb for the chimes: exponentially decaying noise
    const irLen = ctx.sampleRate * 3.2;
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.6);
    }
    this.rev = ctx.createConvolver();
    this.rev.buffer = ir;
    this.revG = gain(0.5);
    this.rev.connect(this.revG).connect(out);
  }

  /** A bell; n picks the note so successive seeds climb a scale. */
  chime(n = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const scale = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98];
    const f = scale[n % scale.length] * (n % 16 >= 8 ? 2 : 1) * 0.5;
    for (const [mul, amp, dur] of [[1, 0.16, 2.4], [2.76, 0.05, 1.3], [5.4, 0.02, 0.7]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * mul;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
      o.connect(g); g.connect(this.bellOut); g.connect(this.rev);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }

  dash() {
    if(!this.ctx||this.muted||!this.breathNoise)return;
    if(this.field.sword){
      this.playRecording('sword',.97,.83);
      this.playRecording('sword',.30,.66,.075);
      this.focusUntil=this.ctx.currentTime+.48;
      return;
    }
    const ctx=this.ctx,t=ctx.currentTime,src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),gain=ctx.createGain();
    src.buffer=this.breathNoise;f.type='bandpass';f.Q.value=.72;
    f.frequency.setValueAtTime(720,t);f.frequency.exponentialRampToValueAtTime(2600,t+.075);f.frequency.exponentialRampToValueAtTime(460,t+.38);
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.78,t+.035);gain.gain.exponentialRampToValueAtTime(.0001,t+.43);
    src.connect(f).connect(gain).connect(this.master);src.start(t,.35,.45);
    src.onended=()=>{src.disconnect();f.disconnect();gain.disconnect();};
  }
  birdCall(){
    if(!this.ctx||this.muted||this.ctx.state!=='running')return;
    const t=this.ctx.currentTime;if(t<(this.nextGull||0))return;this.nextGull=t+5.1;
    if(this.field.gulls){this.playRecording('gulls',.57,.96+.075*Math.sin(t));return;}
    for(const [delay,pitch,duration] of [[0,1190,.34],[.43,960,.23]]){
      const o=this.ctx.createOscillator(),g=this.ctx.createGain(),filter=this.ctx.createBiquadFilter(),s=t+delay;
      o.type='triangle';filter.type='bandpass';filter.frequency.value=1900;filter.Q.value=.72;
      o.frequency.setValueAtTime(pitch*.81,s);o.frequency.exponentialRampToValueAtTime(pitch*1.28,s+.065);o.frequency.exponentialRampToValueAtTime(pitch*.65,s+duration);
      g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(.049,s+.035);g.gain.exponentialRampToValueAtTime(.0001,s+duration);
      o.connect(filter).connect(g).connect(this.master);o.start(s);o.stop(s+duration+.02);
      o.onended=()=>{o.disconnect();filter.disconnect();g.disconnect();};
    }
  }
  playRecording(name,amplitude,pitch,delay=0){
    const ctx=this.ctx,src=ctx.createBufferSource(),g=ctx.createGain();
    src.buffer=this.field[name];src.playbackRate.value=pitch;g.gain.value=amplitude;
    src.connect(g).connect(this.master);src.start(ctx.currentTime+delay);
    src.onended=()=>{src.disconnect();g.disconnect();};
  }
  spray(level){
    const ctx=this.ctx,t=ctx.currentTime;
    for(const delay of [0,.09]){
      const src=ctx.createBufferSource(),g=ctx.createGain(),filter=ctx.createBiquadFilter(),s=t+delay;
      src.buffer=this.breathNoise;src.playbackRate.value=.87;
      filter.type='bandpass';filter.Q.value=.65;
      filter.frequency.setValueAtTime(4300,s);filter.frequency.exponentialRampToValueAtTime(1100,s+.16);
      const length=.29,amp=.32*Math.max(.45,level);
      g.gain.setValueAtTime(.0001,s);g.gain.linearRampToValueAtTime(amp,s+.011);g.gain.exponentialRampToValueAtTime(.0001,s+length);
      src.connect(filter).connect(g).connect(this.master);src.start(s,(s*1.7)%2.9,length);
      src.onended=()=>{src.disconnect();filter.disconnect();g.disconnect();};
    }
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.2);
    if(this.bellOut)this.bellOut.gain.setTargetAtTime(this.muted?0:.56,this.ctx.currentTime,.012);
    return this.muted;
  }

  /** @param s { speed, boosting, contact, surface, roll, shore (0..1 nearness to the sea), agl } */
  update(dt, s) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.t += dt;
    const t = ctx.currentTime, k = 0.12;
    const v = Math.min(s.speed / 90, 1);
    // gusts wander
    this.gust += (Math.sin(this.t * 0.37) * 0.5 + Math.sin(this.t * 0.83 + 1.7) * 0.3 + Math.sin(this.t * 1.9) * 0.2 - this.gust) * Math.min(1, dt * 2);
    const g = 1 + this.gust * 0.28;
    this.windF.frequency.setTargetAtTime(380 + 240 * v, t, 0.6);
    const foreground=t<(this.focusUntil||0)?.24:1;
    const bed=foreground;
    this.windG.gain.setTargetAtTime((0.05 + 0.5 * Math.pow(v, 1.4)) * g*bed, t, k);
    this.hissG.gain.setTargetAtTime((0.20 * Math.pow(v, 1.9) * g + 0.05 * s.boosting)*bed, t, k);
    this.rumG.gain.setTargetAtTime(0.12 * s.boosting + 0.04 * Math.pow(v, 2), t, k);
    if (this.pan.pan) this.pan.pan.setTargetAtTime(Math.max(-0.25, Math.min(0.25, s.roll * 0.28)), t, 0.4);

    // what we are skimming
    const c = Math.min(s.contact, 1.6);
    const water=s.surface===SURF.WATER;
    if(!this.muted&&water&&c>.18&&t>(this.nextBrush||0)){
      this.spray(Math.min(1,c));
      this.nextBrush=t+.85+.27*(1+Math.sin(t*3.1));
    }
    this.skimG.gain.setTargetAtTime(water ? .42*c*foreground : 0, t, .06);

    // the sea breathes
    const swell = 0.6 + 0.4 * Math.sin(this.t * 0.55);
    this.surfG.gain.setTargetAtTime(0.22 * s.shore * swell * Math.max(0, 1 - s.agl / 260), t, 0.4);
  }
}
