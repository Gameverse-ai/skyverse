// Generated sound: wind that rises with speed, chimes for checkpoints, booms, and an optional music loop.
const CHORDS = [
  [220, 261.63, 329.63],
  [174.61, 220, 261.63],
  [196, 246.94, 293.66],
  [164.81, 207.65, 246.94],
];

export class Audio {
  constructor() {
    this.ctx = null;
    this.soundOn = true;
    this.musicOn = false;
    this.musicTimer = null;
    this.step = 0;
  }

  /** Must run from a user gesture (browsers block audio before one). */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.soundOn ? 0.8 : 0;
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.18;
    this.musicBus.connect(this.ctx.destination);
    this.startWind();
    if (this.musicOn) this.startMusic();
  }

  startWind() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter).connect(this.windGain).connect(this.master);
    src.start();
  }

  setWind(speed) {
    if (!this.ctx || !this.windGain) return;
    const t = this.ctx.currentTime;
    const k = Math.min(1, speed / 130);
    this.windGain.gain.setTargetAtTime(k * k * 0.5, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(300 + k * 1400, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.25, when = 0, bus = this.master) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  chime(i) {
    const base = 523.25 * Math.pow(2, (i % 5) / 12);
    this.tone(base, 0.4, 'triangle', 0.25);
    this.tone(base * 1.5, 0.5, 'sine', 0.15, 0.08);
  }

  finish() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.22, i * 0.11));
  }

  /** Short burst of filtered noise: crunches, splashes, whooshes. */
  noise(dur, freq, vol, type = 'lowpass') {
    if (!this.ctx) return;
    const { ctx } = this;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  crash(k) {
    this.noise(0.5, 900 + k * 1600, 0.25 + k * 0.45);
    this.noise(0.25, 3200, k * 0.22, 'highpass');
    this.tone(62, 0.35, 'sine', 0.2 + k * 0.25);
  }

  /** Masonry coming down: a deep thud, then rubble settling. */
  rubble(k) {
    this.noise(0.9, 420, 0.5 + k * 0.5);
    this.noise(1.4, 1500, 0.12 + k * 0.2, 'bandpass');
    this.tone(48, 0.5, 'sine', 0.3 + k * 0.3);
  }

  line() {
    this.tone(880, 0.12, 'triangle', 0.09);
    this.noise(0.18, 2600, 0.14, 'bandpass');
  }

  splash(k) {
    this.noise(0.9, 1500, 0.2 + k * 0.4, 'bandpass');
  }

  whoosh() {
    this.noise(0.45, 700, 0.35, 'bandpass');
  }

  honk(k) {
    [392, 494].forEach((f) => this.tone(f, 0.32, 'square', 0.05 * k));
  }

  lift() {
    this.tone(220, 0.18, 'triangle', 0.2);
    this.tone(330, 0.22, 'triangle', 0.16, 0.07);
  }

  boom() {
    this.tone(70, 0.6, 'sawtooth', 0.3);
    this.tone(45, 0.9, 'sine', 0.4);
  }

  setSound(on) {
    this.soundOn = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  setMusic(on) {
    this.musicOn = on;
    if (!this.ctx) return;
    if (on) this.startMusic();
    else this.stopMusic();
  }

  startMusic() {
    if (this.musicTimer) return;
    const beat = 0.32;
    const tick = () => {
      const chord = CHORDS[Math.floor(this.step / 8) % CHORDS.length];
      if (this.step % 8 === 0) chord.forEach((f) => this.tone(f / 2, beat * 8, 'triangle', 0.12, 0, this.musicBus));
      const note = chord[(this.step * 2) % 3] * (this.step % 4 === 3 ? 2 : 1);
      this.tone(note, beat * 0.9, 'square', 0.05, 0, this.musicBus);
      this.step += 1;
    };
    tick();
    this.musicTimer = setInterval(tick, beat * 1000);
  }

  stopMusic() {
    clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
