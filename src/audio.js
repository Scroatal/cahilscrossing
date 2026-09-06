// All sounds are synthesised locally. No downloaded samples or voice recordings.
export class RiverAudio {
  constructor() { this.muted = false; this.ctx = null; this.reelAt = 0; this.birdAt = 0; }
  async start() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.3;
      this.muffle = this.ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 18000;
      this.master.connect(this.muffle); this.muffle.connect(this.ctx.destination);
      const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 3, this.ctx.sampleRate);
      const samples = buffer.getChannelData(0); let brown = 0;
      for (let i = 0; i < samples.length; i++) { brown = (brown + (Math.random() * 2 - 1) * .025) / 1.025; samples[i] = brown * 4; }
      this.noise = buffer;
      const source = this.ctx.createBufferSource(); source.buffer = buffer; source.loop = true;
      const filter = this.ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 950;
      const gain = this.ctx.createGain(); gain.gain.value = .16;
      source.connect(filter); filter.connect(gain); gain.connect(this.master); source.start(); this.ambient = source;
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }
  setMuted(value) { this.muted = value; if (this.master) this.master.gain.setTargetAtTime(value ? 0 : .3, this.ctx.currentTime, .06); }
  tone(frequency, length = .1, volume = .2, type = 'sine', end = frequency, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay, oscillator = this.ctx.createOscillator(), gain = this.ctx.createGain();
    oscillator.type = type; oscillator.frequency.setValueAtTime(frequency, t); oscillator.frequency.exponentialRampToValueAtTime(Math.max(10, end), t + length);
    gain.gain.setValueAtTime(.001, t); gain.gain.linearRampToValueAtTime(volume, t + Math.min(.012, length * .15)); gain.gain.exponentialRampToValueAtTime(.001, t + length);
    oscillator.connect(gain); gain.connect(this.master); oscillator.start(t); oscillator.stop(t + length + .02);
  }
  splash(length = .3, volume = .3, frequency = 1600) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime, source = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    source.buffer = this.noise; filter.type = 'lowpass'; filter.frequency.setValueAtTime(frequency, t); filter.frequency.exponentialRampToValueAtTime(140, t + length);
    gain.gain.setValueAtTime(volume, t); gain.gain.exponentialRampToValueAtTime(.001, t + length);
    source.connect(filter); filter.connect(gain); gain.connect(this.master); source.start(t, Math.random()); source.stop(t + length);
  }
  event(kind) {
    if (['brawl', 'fishHit', 'snatch'].includes(kind)) { this.splash(.12, .5, kind === 'fishHit' ? 750 : 1700); this.tone(kind === 'snatch' ? 600 : 150, .2, .25, 'triangle', kind === 'snatch' ? 1000 : 45); return; }
    if (kind === 'bite') { this.tone(880, .09, .23, 'sine', 1200); this.tone(1175, .15, .17, 'sine', 900, .1); }
    else if (kind === 'bank') { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .16, .2, 'sine', f, i * .09)); }
    else if (kind === 'catch') { this.splash(.3, .3); this.tone(620, .18, .15, 'triangle', 1100); }
    else if (kind === 'warning') { this.tone(75, .9, .7, 'sawtooth', 40); this.splash(.7, .45, 620); }
    else if (kind === 'counter') { this.splash(.15, .7, 2200); this.tone(190, .13, .3, 'triangle', 70); }
    else if (['attack', 'grab', 'vehicle'].includes(kind)) { this.splash(.55, .8, 900); this.tone(60, .3, .5, 'sawtooth', 25); }
    else if (kind === 'submerge') { this.splash(1, .5, 400); this.tone(45, .9, .28, 'sine', 24); }
    else if (kind === 'respawn') this.splash(.45, .2, 1800);
    else if (kind === 'risk') { this.tone(220,.2,.2,'triangle',440); this.tone(550,.25,.18,'triangle',880,.16); }
    else if (kind === 'riskLost') { this.tone(330,.55,.3,'triangle',65); this.splash(.6,.3,500); }
    else if (['pickup','buy','powerup'].includes(kind)) { this.tone(580,.1,.16,'sine',880); this.tone(1040,.16,.13,'sine',1200,.1); }
    else if (kind === 'spearHit') { this.splash(.12,.3,1600); this.tone(140,.16,.25,'triangle',70); }
    else if (['chum', 'throw', 'splash'].includes(kind)) this.splash(.35, .24);
    else if (kind === 'snap') this.tone(750, .1, .3, 'sawtooth', 150);
  }
  cast(charge = .5) {
    this.splash(.33, .22 + charge * .16, 4800);
    this.tone(360, .14, .12 + charge * .08, 'triangle', 65, .12);
  }
  update(time, reeling, lifeState = 'active') {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    if (this.lifeState !== lifeState) {
      this.muffle.frequency.setTargetAtTime(['submerged', 'respawning'].includes(lifeState) ? 320 : lifeState === 'dragged' ? 1500 : 18000, this.ctx.currentTime, .18);
      this.lifeState = lifeState;
    }
    if (reeling && time > this.reelAt) { this.tone(220 + Math.random() * 80, .025, .07, 'square', 160); this.reelAt = time + .09; }
    if (lifeState === 'active' && time > this.birdAt) { this.tone(1850, .12, .018, 'sine', 2350); this.tone(2100, .19, .016, 'sine', 1550, .22); this.birdAt = time + 8 + Math.random() * 12; }
  }
}
