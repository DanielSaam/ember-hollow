// Procedural chiptune music and sound effects via the Web Audio API.
// Nothing is loaded from files, so it works offline and needs no licences.

export type Sfx =
  | 'step' | 'hit' | 'crit' | 'hurt' | 'kill' | 'pickup' | 'potion' | 'heal' | 'levelup'
  | 'descend' | 'gameover' | 'fire' | 'bolt' | 'zap' | 'stun' | 'blink' | 'charge' | 'buy' | 'click';

const SETTINGS_KEY = 'ember-hollow-audio-v1';
const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  slideTo?: number;
  attack?: number;
  dest?: AudioNode;
}

class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private echo!: DelayNode;
  musicOn = true;
  sfxOn = true;
  private schedTimer = 0;
  private nextNoteTime = 0;
  private stepIdx = 0;
  private lastStep = 0;
  private stepAlt = false;

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
      if (typeof s.music === 'boolean') this.musicOn = s.music;
      if (typeof s.sfx === 'boolean') this.sfxOn = s.sfx;
    } catch {
      // defaults
    }
  }

  private save() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ music: this.musicOn, sfx: this.sfxOn }));
    } catch {
      // ignore
    }
  }

  /** Must be called from a user gesture (tap / key) — browsers block audio until then. */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.build();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.musicOn) this.startMusic();
  }

  private build() {
    const ctx = this.ctx!;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.55 : 0;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.9 : 0;
    this.sfxBus.connect(this.master);

    // A dark dungeon echo for the music.
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = 0.55;
    const fb = ctx.createGain();
    fb.gain.value = 0.45;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 900;
    this.echo.connect(tone).connect(fb).connect(this.echo);
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    tone.connect(wet).connect(this.musicBus);

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    this.save();
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.1);
    if (on) this.startMusic();
    else this.stopMusic();
  }

  setSfx(on: boolean) {
    this.sfxOn = on;
    this.save();
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }

  // ---------- primitives ----------
  private tone(freq: number, start: number, dur: number, o: ToneOpts = {}) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = o.type ?? 'square';
    osc.frequency.setValueAtTime(freq, start);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, start + dur);
    const peak = o.gain ?? 0.2;
    const a = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + a);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(g).connect(o.dest ?? this.sfxBus);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    return g;
  }

  private noise(start: number, dur: number, filter: BiquadFilterType, freq: number, gain: number, sweepTo?: number, dest?: AudioNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, start);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f).connect(g).connect(dest ?? this.sfxBus);
    src.start(start, Math.random() * 0.5);
    src.stop(start + dur + 0.02);
  }

  // ---------- sound effects ----------
  play(name: Sfx) {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.005;
    switch (name) {
      case 'step': {
        if (t - this.lastStep < 0.06) return;
        this.lastStep = t;
        this.stepAlt = !this.stepAlt;
        this.noise(t, 0.06, 'lowpass', this.stepAlt ? 520 : 680, 0.22);
        this.tone(this.stepAlt ? 70 : 80, t, 0.05, { type: 'triangle', gain: 0.12 });
        break;
      }
      case 'hit':
        this.noise(t, 0.09, 'bandpass', 1800, 0.35, 500);
        this.tone(220, t, 0.08, { gain: 0.12, slideTo: 90 });
        break;
      case 'crit':
        this.noise(t, 0.16, 'bandpass', 2200, 0.4, 400);
        this.tone(200, t, 0.18, { type: 'sawtooth', gain: 0.14, slideTo: 50 });
        break;
      case 'hurt':
        this.tone(180, t, 0.16, { type: 'sawtooth', gain: 0.16, slideTo: 60 });
        this.noise(t, 0.1, 'lowpass', 900, 0.25);
        break;
      case 'kill':
        this.tone(160, t, 0.35, { type: 'sawtooth', gain: 0.1, slideTo: 40 });
        this.noise(t + 0.02, 0.4, 'lowpass', 900, 0.2, 120);
        break;
      case 'pickup':
        // A dull thud with a faint, uneasy tritone ring.
        this.tone(110, t, 0.18, { type: 'sine', gain: 0.3, slideTo: 70 });
        this.noise(t, 0.07, 'bandpass', 500, 0.18);
        this.tone(midi(62), t + 0.02, 0.7, { type: 'sine', gain: 0.05 });
        this.tone(midi(68), t + 0.02, 0.7, { type: 'sine', gain: 0.04 });
        break;
      case 'potion':
        this.tone(240, t, 0.12, { type: 'sine', gain: 0.22, slideTo: 120 });
        this.tone(220, t + 0.16, 0.12, { type: 'sine', gain: 0.2, slideTo: 110 });
        break;
      case 'heal':
        [50, 53, 57].forEach((n) => this.tone(midi(n), t, 0.9, { type: 'triangle', gain: 0.09, attack: 0.2 }));
        this.noise(t, 0.6, 'bandpass', 700, 0.06, 300);
        break;
      case 'levelup':
        [38, 50, 57, 62, 65].forEach((n) => this.tone(midi(n), t, 1.4, { type: 'triangle', gain: 0.08, attack: 0.25 }));
        this.tone(midi(74), t + 0.3, 1.6, { type: 'sine', gain: 0.07 });
        break;
      case 'descend':
        this.tone(220, t, 0.7, { type: 'triangle', gain: 0.2, slideTo: 55 });
        this.noise(t, 0.8, 'lowpass', 600, 0.15, 80);
        break;
      case 'gameover':
        [57, 53, 50, 45].forEach((n, i) => this.tone(midi(n), t + i * 0.28, 0.45, { type: 'triangle', gain: 0.2 }));
        this.tone(midi(38), t + 1.1, 1.4, { type: 'sawtooth', gain: 0.1 });
        break;
      case 'fire':
        this.noise(t, 0.45, 'bandpass', 400, 0.45, 2400);
        this.tone(90, t, 0.35, { type: 'sawtooth', gain: 0.08, slideTo: 200 });
        break;
      case 'bolt':
        this.tone(300, t, 0.14, { gain: 0.12, slideTo: 1200 });
        this.noise(t + 0.1, 0.18, 'bandpass', 1500, 0.3, 400);
        break;
      case 'zap':
        this.tone(900, t, 0.18, { type: 'sawtooth', gain: 0.08, slideTo: 200 });
        break;
      case 'stun':
        this.tone(midi(84), t, 0.25, { gain: 0.07 });
        this.tone(midi(85) * 1.01, t, 0.25, { gain: 0.07 });
        this.noise(t, 0.08, 'highpass', 3000, 0.25);
        break;
      case 'blink':
        this.tone(200, t, 0.22, { type: 'sine', gain: 0.25, slideTo: 1600 });
        this.tone(1600, t + 0.18, 0.2, { type: 'sine', gain: 0.15, slideTo: 400 });
        break;
      case 'charge':
        this.noise(t, 0.2, 'bandpass', 300, 0.3, 1500);
        break;
      case 'buy':
        this.tone(660, t, 0.35, { type: 'sine', gain: 0.07 });
        this.tone(935, t, 0.25, { type: 'sine', gain: 0.05 });
        this.tone(90, t, 0.15, { type: 'sine', gain: 0.2, slideTo: 60 });
        break;
      case 'click':
        this.tone(900, t, 0.03, { gain: 0.05 });
        break;
    }
  }

  // ---------- music ----------
  // Slow, dark ambience in D minor: a filtered drone, cave wind, swelling pads over
  // i – bII – iv – V, sparse music-box bells into a long echo, and a heartbeat thump.
  private static TEMPO = 54;
  private static BARS = [
    { root: 38, pad: [50, 53, 57] }, // Dm
    { root: 39, pad: [51, 55, 58] }, // Eb
    { root: 43, pad: [50, 55, 58] }, // Gm
    { root: 45, pad: [49, 52, 57] }, // A (C# for tension)
  ];
  // [bar, step, midi] sparse bell notes; the second half of the 8-bar cycle answers the first.
  private static BELLS = [
    [0, 3, 74], [0, 6, 69], [1, 2, 70], [1, 7, 67], [2, 4, 67], [3, 1, 69], [3, 5, 73],
    [4, 2, 77], [4, 5, 74], [5, 3, 75], [6, 1, 70], [6, 6, 74], [7, 3, 73], [7, 6, 69],
  ];
  private droneNodes: AudioScheduledSourceNode[] = [];

  private startMusic() {
    if (!this.ctx || this.schedTimer) return;
    this.startDrone();
    this.nextNoteTime = this.ctx.currentTime + 0.2;
    this.schedTimer = window.setInterval(() => this.schedule(), 25);
  }

  private stopMusic() {
    clearInterval(this.schedTimer);
    this.schedTimer = 0;
    for (const n of this.droneNodes) {
      try {
        n.stop();
      } catch {
        // already stopped
      }
    }
    this.droneNodes = [];
  }

  /** Continuous low drone and cave wind, each slowly modulated by an LFO. */
  private startDrone() {
    const ctx = this.ctx!;
    const bus = this.musicBus;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.Q.value = 4;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 70;
    lfo.connect(lfoAmt).connect(filter.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 4);
    filter.connect(g).connect(bus);
    const nodes: AudioScheduledSourceNode[] = [lfo];
    for (const [m, det] of [[26, -6], [26, 5], [33, 0]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midi(m);
      o.detune.value = det;
      o.connect(filter);
      nodes.push(o);
    }
    // Wind: looping noise through a wandering band-pass.
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuf;
    wind.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500;
    bp.Q.value = 6;
    const wl = ctx.createOscillator();
    wl.frequency.value = 0.08;
    const wla = ctx.createGain();
    wla.gain.value = 300;
    wl.connect(wla).connect(bp.frequency);
    const wg = ctx.createGain();
    wg.gain.value = 0.05;
    wind.connect(bp).connect(wg).connect(bus);
    nodes.push(wind, wl);
    for (const n of nodes) n.start();
    this.droneNodes = nodes;
  }

  private schedule() {
    const ctx = this.ctx!;
    if (ctx.state !== 'running') return;
    const eighth = 60 / AudioEngine.TEMPO / 2;
    // If the tab was asleep, skip ahead instead of firing a burst of notes.
    if (this.nextNoteTime < ctx.currentTime - 0.2) this.nextNoteTime = ctx.currentTime + 0.05;
    while (this.nextNoteTime < ctx.currentTime + 0.2) {
      this.scheduleStep(this.stepIdx, this.nextNoteTime, eighth);
      this.nextNoteTime += eighth;
      this.stepIdx = (this.stepIdx + 1) % 64;
    }
  }

  private scheduleStep(step: number, t: number, eighth: number) {
    const barIdx = Math.floor(step / 8); // 0..7
    const bar = AudioEngine.BARS[barIdx % 4];
    const beat = step % 8;
    const bus = this.musicBus;
    const barLen = eighth * 8;

    if (beat === 0) {
      // Swelling pad, slightly detuned, under a low root.
      for (const n of bar.pad) {
        for (const det of [0.997, 1.003]) {
          this.tone(midi(n) * det, t, barLen * 1.05, { type: 'triangle', gain: 0.03, attack: barLen * 0.45, dest: bus });
        }
      }
      this.tone(midi(bar.root + 12), t, barLen, { type: 'sine', gain: 0.12, attack: 0.6, dest: bus });
      // Heartbeat: two muffled thumps.
      this.tone(70, t, 0.25, { type: 'sine', gain: 0.35, slideTo: 40, dest: bus });
      this.tone(65, t + 0.28, 0.3, { type: 'sine', gain: 0.25, slideTo: 38, dest: bus });
    }
    // Sparse bells into the echo.
    for (const [b, st, m] of AudioEngine.BELLS) {
      if (b === barIdx && st === beat) {
        const g = this.tone(midi(m), t, 2.2, { type: 'sine', gain: 0.045, dest: bus });
        g.connect(this.echo);
        this.tone(midi(m) * 2.76, t, 0.6, { type: 'sine', gain: 0.008, dest: this.echo });
      }
    }
    // A distant metallic scrape now and then.
    if (barIdx === 3 && beat === 4) this.noise(t, 1.6, 'bandpass', 2400, 0.035, 500, this.echo);
    if (barIdx === 7 && beat === 2) this.noise(t, 2.2, 'bandpass', 900, 0.04, 2000, this.echo);
  }
}

export const audio = new AudioEngine();
