'use strict';
// Every sound is synthesised, so there are no audio files to load.
const Sound = {
  ctx: null, on: true,
  start() {
    try {
      this.ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      this.ctx.resume();
      if (!this.noise) {
        this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        this.out = this.ctx.createDynamicsCompressor(); this.out.connect(this.ctx.destination);
      }
    } catch { this.ctx = null; }
  },
  tone(f0, f1, len, vol = .15, type = 'sine', delay = 0) {
    if (!this.ctx || !this.on || vol < .004) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + len);
  },
  hiss(freq, len, vol = .15, type = 'lowpass') {
    if (!this.ctx || !this.on || vol < .004) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + len);
    s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + len);
  },
  cast(k, v) {
    v *= .13;
    if (BOOKS[k].special) { this.hiss(1800, .16, v, 'bandpass'); this.tone(260, 380, .14, v, 'triangle'); }
    else if (k === 'arcane') this.tone(900, 320, .16, v, 'triangle');
    else if (k === 'ember') { this.hiss(700, .35, v * 1.6); this.tone(220, 80, .3, v, 'sawtooth'); }
    else if (k === 'frost') this.tone(1900, 1100, .08, v * .6, 'triangle');
    else if (k === 'storm') { this.hiss(2600, .2, v * 1.8, 'highpass'); this.tone(1400, 90, .16, v, 'square'); }
    else if (k === 'stone') { this.hiss(380, .3, v * 2.6); this.tone(130, 50, .25, v * 1.6); }
    else if (k === 'void') this.tone(90, 240, .5, v * 1.7, 'sawtooth');
    else this.tone(420, 860, .14, v, 'triangle');
  },
  boom(v) { this.hiss(420, .5, .28 * v); this.tone(120, 35, .45, .25 * v); },
  hit(crit) { this.tone(crit ? 1500 : 1050, crit ? 1900 : 900, .07, .11, 'square'); },
  hurt() { this.tone(210, 90, .16, .2, 'sawtooth'); },
  pick() { this.tone(520, 780, .1, .1, 'triangle'); this.tone(780, 1040, .12, .1, 'triangle', .07); },
  ready() { [660, 880].forEach((f, i) => this.tone(f, f, .16, .1, 'triangle', i * .09)); },
  evolve() { [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, f * 1.01, .42, .13, 'triangle', i * .075)); this.hiss(3000, .8, .07, 'highpass'); },
  elim() { [523, 784, 1047].forEach((f, i) => this.tone(f, f, .2, .13, 'square', i * .06)); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, .4, .14, 'triangle', i * .14)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, f * .97, .45, .13, 'triangle', i * .18)); },
};
