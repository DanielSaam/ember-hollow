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
    this.echo.delayTime.value = 0.39;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 1400;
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
        this.noise(t, 0.14, 'bandpass', 2600, 0.4, 600);
        this.tone(440, t, 0.06, { gain: 0.14, slideTo: 880 });
        this.tone(160, t + 0.04, 0.12, { gain: 0.14, slideTo: 60 });
        break;
      case 'hurt':
        this.tone(180, t, 0.16, { type: 'sawtooth', gain: 0.16, slideTo: 60 });
        this.noise(t, 0.1, 'lowpass', 900, 0.25);
        break;
      case 'kill':
        this.tone(330, t, 0.25, { gain: 0.12, slideTo: 55 });
        this.noise(t + 0.03, 0.3, 'lowpass', 1500, 0.18, 200);
        break;
      case 'pickup':
        [72, 76, 79].forEach((n, i) => this.tone(midi(n), t + i * 0.05, 0.08, { gain: 0.1 }));
        break;
      case 'potion':
        this.tone(300, t, 0.18, { type: 'triangle', gain: 0.18, slideTo: 700 });
        this.tone(420, t + 0.1, 0.18, { type: 'triangle', gain: 0.14, slideTo: 900 });
        break;
      case 'heal':
        [62, 66, 69, 74].forEach((n, i) => this.tone(midi(n), t + i * 0.07, 0.2, { type: 'triangle', gain: 0.14 }));
        break;
      case 'levelup':
        [62, 65, 69, 74, 77].forEach((n, i) => this.tone(midi(n), t + i * 0.08, 0.22, { gain: 0.1 }));
        this.tone(midi(86), t + 0.42, 0.5, { type: 'triangle', gain: 0.12 });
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
        this.tone(midi(83), t, 0.07, { gain: 0.1 });
        this.tone(midi(88), t + 0.07, 0.18, { gain: 0.1 });
        break;
      case 'click':
        this.tone(900, t, 0.03, { gain: 0.05 });
        break;
    }
  }

  // ---------- music ----------
  // Slow D minor progression (i – VI – iv – V) with a bass pulse, a quiet echoing arpeggio,
  // a sparse lead on every second loop and soft filtered-noise percussion.
  private static TEMPO = 76;
  private static BARS = [
    { bass: 50, arp: [62, 65, 69] }, // Dm
    { bass: 46, arp: [58, 62, 65] }, // Bb
    { bass: 43, arp: [55, 58, 62] }, // Gm
    { bass: 45, arp: [57, 61, 64] }, // A
  ];
  private static ARP = [0, 1, 2, 1, 2, 1, 0, 2];
  // [step in loop (8ths), midi, length in 8ths]
  private static LEAD = [
    [0, 69, 4], [4, 65, 4], [8, 70, 3], [11, 69, 1], [12, 67, 4],
    [16, 67, 3], [19, 65, 1], [20, 62, 4], [24, 64, 6], [30, 61, 2],
  ];

  private startMusic() {
    if (!this.ctx || this.schedTimer) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.schedTimer = window.setInterval(() => this.schedule(), 25);
  }

  private stopMusic() {
    clearInterval(this.schedTimer);
    this.schedTimer = 0;
  }

  private schedule() {
    const ctx = this.ctx!;
    if (ctx.state !== 'running') return;
    const eighth = 60 / AudioEngine.TEMPO / 2;
    // If the tab was asleep, skip ahead instead of firing a burst of notes.
    if (this.nextNoteTime < ctx.currentTime - 0.2) this.nextNoteTime = ctx.currentTime + 0.05;
    while (this.nextNoteTime < ctx.currentTime + 0.15) {
      this.scheduleStep(this.stepIdx, this.nextNoteTime, eighth);
      this.nextNoteTime += eighth;
      this.stepIdx = (this.stepIdx + 1) % 64;
    }
  }

  private scheduleStep(step: number, t: number, eighth: number) {
    const inLoop = step % 32;
    const bar = AudioEngine.BARS[Math.floor(inLoop / 8)];
    const beat = inLoop % 8;
    const bus = this.musicBus;

    // Bass: a pulse on every beat, longer note on the downbeat.
    if (beat % 2 === 0) {
      this.tone(midi(bar.bass), t, beat === 0 ? eighth * 3.5 : eighth * 1.5, { type: 'triangle', gain: beat === 0 ? 0.32 : 0.2, dest: bus });
    }
    // Arpeggio into the echo.
    const n = bar.arp[AudioEngine.ARP[beat]];
    const g = this.tone(midi(n), t, eighth * 0.9, { type: 'square', gain: 0.035, dest: bus });
    g.connect(this.echo);
    // Lead melody every second loop.
    if (step >= 32) {
      for (const [s, m, len] of AudioEngine.LEAD) {
        if (s === inLoop) {
          const lg = this.tone(midi(m), t, eighth * len, { type: 'triangle', gain: 0.09, attack: 0.04, dest: bus });
          lg.connect(this.echo);
        }
      }
    }
    // Soft percussion: low thump on 1, ticks on the offbeats.
    if (beat === 0) this.noise(t, 0.12, 'lowpass', 180, 0.35, undefined, bus);
    if (beat === 4) this.noise(t, 0.08, 'bandpass', 900, 0.1, undefined, bus);
    if (beat % 2 === 1) this.noise(t, 0.03, 'highpass', 6000, 0.035, undefined, bus);
  }
}

export const audio = new AudioEngine();
