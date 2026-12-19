export class Sound {
  ctx: AudioContext;
  private noise: AudioBuffer;
  private buffers = new Map<string, AudioBuffer>();
  private chirpT = 0;
  private beatT = 0;
  private humGain: GainNode;
  private humOsc: OscillatorNode[] = [];
  private sirenGain: GainNode;
  private sirenOsc: OscillatorNode;
  private chargeOsc: OscillatorNode;
  private chargeGain: GainNode;
  private threat = 0;
  started = false;

  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    const c = this.ctx;
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // saucer hum
    this.humGain = c.createGain(); this.humGain.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 260;
    for (const f of [48, 72, 96.5]) {
      const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.connect(lp); o.start(); this.humOsc.push(o);
    }
    const lfo = c.createOscillator(); lfo.frequency.value = 0.35;
    const lg = c.createGain(); lg.gain.value = 5; lfo.connect(lg); lg.connect(this.humOsc[0].frequency); lfo.start();
    lp.connect(this.humGain); this.humGain.connect(c.destination);

    // siren
    this.sirenGain = c.createGain(); this.sirenGain.gain.value = 0;
    this.sirenOsc = c.createOscillator(); this.sirenOsc.type = "triangle"; this.sirenOsc.frequency.value = 700;
    const sf = c.createBiquadFilter(); sf.type = "bandpass"; sf.frequency.value = 1100; sf.Q.value = 0.7;
    this.sirenOsc.connect(sf); sf.connect(this.sirenGain); this.sirenGain.connect(c.destination); this.sirenOsc.start();

    // beam charge tone
    this.chargeGain = c.createGain(); this.chargeGain.gain.value = 0;
    this.chargeOsc = c.createOscillator(); this.chargeOsc.type = "sine"; this.chargeOsc.frequency.value = 200;
    this.chargeOsc.connect(this.chargeGain); this.chargeGain.connect(c.destination); this.chargeOsc.start();

    // wind / ambience bed
    const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    const wf = c.createBiquadFilter(); wf.type = "lowpass"; wf.frequency.value = 380;
    const wg = c.createGain(); wg.gain.value = 0.05;
    ns.connect(wf); wf.connect(wg); wg.connect(c.destination); ns.start();
    const mains = c.createOscillator(); mains.type = "sine"; mains.frequency.value = 60;
    const mg = c.createGain(); mg.gain.value = 0.012; mains.connect(mg); mg.connect(c.destination); mains.start();
  }

  resume() { if (this.ctx.state !== "running") void this.ctx.resume(); this.started = true; }

  private tone(freq: number, freq2: number, dur: number, vol: number, type: OscillatorType = "sine", delay = 0, filt = 0) {
    const c = this.ctx, t0 = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node: AudioNode = o;
    if (filt) { const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = filt; f.Q.value = 1.2; o.connect(f); node = f; }
    node.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  private burst(dur: number, vol: number, freq: number, q = 0.8, type: BiquadFilterType = "lowpass", delay = 0) {
    const c = this.ctx, t0 = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(c.destination);
    s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  }

  step(sprint: boolean) { this.burst(sprint ? 0.07 : 0.09, sprint ? 0.16 : 0.09, sprint ? 900 : 600); }
  jump() { this.tone(180, 320, 0.12, 0.06, "sine"); }
  flash() { this.burst(0.02, 0.15, 2500, 1, "highpass"); }
  bio() { this.tone(180, 1500, 0.7, 0.12, "sine"); this.tone(240, 1900, 0.7, 0.06, "triangle", 0.05); }
  bioEnd() { this.tone(900, 160, 0.5, 0.08, "sine"); }
  ready() { this.tone(660, 990, 0.14, 0.07, "sine"); }
  denied() { this.tone(160, 120, 0.18, 0.1, "square"); }
  grab() { this.tone(900, 90, 0.45, 0.14, "sawtooth"); this.burst(0.3, 0.12, 2000, 1, "bandpass"); this.tone(300, 600, 0.3, 0.07, "sine", 0.2); }
  pickup() { this.tone(620, 620, 0.07, 0.1, "square"); this.tone(930, 930, 0.1, 0.1, "square", 0.07); }
  pouch() { this.tone(400, 800, 0.12, 0.1, "triangle"); }
  scare(female: boolean) {
    const base = female ? 520 : 300;
    this.tone(base, base * 1.7, 0.32, 0.12, "sawtooth", 0, base * 2);
    this.tone(base * 1.5, base * 0.9, 0.25, 0.06, "sawtooth", 0.18, base * 2.4);
  }
  door() { this.burst(0.12, 0.25, 220); this.tone(120, 60, 0.15, 0.12, "square"); }
  callBeep() { this.tone(1400, 1400, 0.08, 0.1, "square"); this.tone(1100, 1100, 0.08, 0.1, "square", 0.12); this.tone(1700, 1700, 0.1, 0.1, "square", 0.24); }
  alert() { for (let i = 0; i < 3; i++) { this.tone(880, 880, 0.12, 0.14, "square", i * 0.2); this.tone(660, 660, 0.12, 0.14, "square", i * 0.2 + 0.1); } }
  charged() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.5, 0.1, "sine", i * 0.08)); }
  arrive() { this.tone(90, 400, 1.6, 0.1, "sawtooth", 0, 500); this.burst(1.4, 0.1, 900, 0.5, "bandpass"); }
  extract() { [392, 523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, f * 1.01, 0.9, 0.1, "sine", i * 0.11)); this.tone(60, 900, 1.6, 0.1, "sawtooth"); }
  death() { this.tone(160, 30, 1.2, 0.3, "sawtooth"); this.burst(0.9, 0.3, 500); this.tone(70, 40, 1.5, 0.25, "sine"); }
  growl() { this.tone(70, 55, 0.7, 0.14, "sawtooth", 0, 220); this.burst(0.6, 0.05, 300, 2, "bandpass"); }
  buy() { this.tone(500, 500, 0.08, 0.1, "square"); this.tone(750, 750, 0.08, 0.1, "square", 0.08); this.tone(1000, 1000, 0.16, 0.1, "square", 0.16); }
  ping() { this.tone(1500, 1500, 0.07, 0.1, "sine"); this.tone(2250, 2250, 0.14, 0.09, "sine", 0.09); }
  click() { this.tone(900, 700, 0.04, 0.06, "square"); }
  screech(v: number) { this.tone(1100, 2700, 0.55, 0.14 * v, "sawtooth", 0, 2200); this.tone(1600, 800, 0.35, 0.08 * v, "square", 0.12); }
  hiss(v: number) { this.burst(0.24, 0.12 * v, 4200, 0.8, "highpass"); }
  splash() { this.burst(0.4, 0.3, 1400, 0.6, "bandpass"); this.tone(320, 110, 0.22, 0.09, "sine"); }
  whoosh(v: number) { this.burst(0.3, 0.12 * v, 700, 0.8, "bandpass"); }
  thud(v: number) { this.tone(90, 40, 0.22, 0.28 * v, "sine"); this.burst(0.08, 0.14 * v, 300); }
  thump(v: number) { this.tone(70, 38, 0.18, 0.28 * v, "sine"); }

  setHum(v: number) { this.humGain.gain.setTargetAtTime(v * 0.16, this.ctx.currentTime, 0.2); }
  setSiren(v: number) {
    const t = this.ctx.currentTime;
    this.sirenGain.gain.setTargetAtTime(v * 0.05, t, 0.15);
    const ph = (t * 1.6) % 1;
    this.sirenOsc.frequency.setTargetAtTime(650 + 500 * Math.abs(Math.sin(ph * Math.PI)), t, 0.05);
  }
  setCharge(p: number, on: boolean) {
    const t = this.ctx.currentTime;
    this.chargeGain.gain.setTargetAtTime(on ? 0.035 : 0, t, 0.2);
    this.chargeOsc.frequency.setTargetAtTime(180 + p * 700, t, 0.1);
  }
  setThreat(v: number) { this.threat = v; }

  update(dt: number) {
    if (!this.started) return;
    this.chirpT -= dt;
    if (this.chirpT <= 0) {
      this.chirpT = 0.12 + Math.random() * 0.4;
      const f = 4100 + Math.random() * 900;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) this.tone(f, f * 0.98, 0.03, 0.006, "sine", i * 0.055);
    }
    if (this.threat > 0.05) {
      this.beatT -= dt;
      if (this.beatT <= 0) {
        this.beatT = 0.95 - this.threat * 0.6;
        this.thump(0.5 + this.threat);
        setTimeout(() => this.thump(0.35 + this.threat * 0.7), 140);
      }
    }
  }

  async loadVoice(file: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(file);
    if (cached) return cached;
    try {
      const res = await fetch(`assets/audio/voice/commander/voice_${file}.mp3`);
      const arr = await res.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      this.buffers.set(file, buf);
      return buf;
    } catch { return null; }
  }

  /** plays a commander line over a crackly radio; resolves with its duration in seconds */
  async radio(file: string): Promise<number> {
    const buf = await this.loadVoice(file);
    const c = this.ctx;
    this.burst(0.12, 0.12, 3000, 1, "bandpass");
    if (!buf) return 4.5;
    const t0 = c.currentTime + 0.15;
    const src = c.createBufferSource(); src.buffer = buf;
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 450;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200;
    const sh = c.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * 2.4); }
    sh.curve = curve;
    const g = c.createGain(); g.gain.value = 1.1;
    src.connect(hp); hp.connect(sh); sh.connect(lp); lp.connect(g); g.connect(c.destination);
    src.start(t0);
    const st = c.createBufferSource(); st.buffer = this.noise; st.loop = true;
    const sf = c.createBiquadFilter(); sf.type = "bandpass"; sf.frequency.value = 2200; sf.Q.value = 0.6;
    const sg = c.createGain(); sg.gain.value = 0.03;
    st.connect(sf); sf.connect(sg); sg.connect(c.destination);
    st.start(t0 - 0.05); st.stop(t0 + buf.duration + 0.1);
    setTimeout(() => this.burst(0.1, 0.1, 3000, 1, "bandpass"), (buf.duration + 0.2) * 1000);
    return buf.duration + 0.3;
  }
}
