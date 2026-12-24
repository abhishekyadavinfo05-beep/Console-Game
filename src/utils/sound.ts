class ArcadeSoundEngine {
  private ctx: AudioContext | null = null;
  private master?: GainNode;
  private silent = false;
  private clips = new Map<string, AudioBuffer>();
  private last = new Map<string, number>();
  get muted() { return this.silent; }
  set muted(value: boolean) {
    this.silent = value;
    if (this.master) this.master.gain.value = value ? 0 : 1;
  }

  private loadEffects(ctx: AudioContext) {
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    for (const name of ['kick', 'hit', 'rush', 'crash', 'crowd']) {
      fetch('/fx/' + name + '.mp3')
        .then(r => r.arrayBuffer())
        .then(data => ctx.decodeAudioData(data))
        .then(buffer => this.clips.set(name, buffer))
        .catch(() => {}); // Keep the original cues on offline clients.
    }
  }

  private sample(name: string, volume: number, speed = 1, gap = 0.07) {
    const ctx = this.getContext();
    const clip = this.clips.get(name);
    if (!clip || !ctx || !this.master) return false;
    if (ctx.currentTime - (this.last.get(name) ?? -10) < gap) return true;
    this.last.set(name, ctx.currentTime);
    const source = ctx.createBufferSource();
    source.buffer = clip;
    source.playbackRate.value = speed;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.master);
    source.start();
    return true;
  }

  public cheer() {
    this.sample('crowd', 0.26, 1, 2);
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.loadEffects(this.ctx);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.getContext();
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.14,
    freqEnd?: number,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + duration);
    }

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);

    osc.connect(gain);
    gain.connect(this.master!);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  public playerJoin() {
    this.playTone(523.25, 0.11, 'triangle', 0.12);
    this.playTone(659.25, 0.16, 'triangle', 0.12, undefined, 0.07);
  }

  public tick() {
    this.playTone(440, 0.08, 'sine', 0.1);
  }

  public go() {
    this.playTone(880, 0.22, 'triangle', 0.16);
  }

  public bump(intensity = 1) {
    const vol = Math.min(0.22, 0.08 + intensity * 0.1);
    if (this.sample('kick', vol * 1.65, 1.32 - Math.min(intensity, 2) * 0.19)) return;
    this.playTone(170, 0.13, 'triangle', vol, 55);
  }

  public impact() {
    if (this.sample('crash', 0.34, 0.94, 0.14)) return;
    this.playTone(145, 0.24, 'sawtooth', 0.16, 42);
    this.playTone(90, 0.2, 'triangle', 0.14, 35, 0.02);
  }

  public dash() {
    if (this.sample('rush', 0.28, 1.25)) return;
    this.playTone(280, 0.18, 'sawtooth', 0.07, 620);
  }

  public knockout() {
    if (this.sample('hit', 0.48, 0.78)) return;
    this.playTone(340, 0.35, 'sawtooth', 0.12, 68);
  }

  public success() {
    this.playTone(587.33, 0.1, 'triangle', 0.13);
    this.playTone(880, 0.18, 'triangle', 0.14, undefined, 0.08);
  }

  public error() {
    this.playTone(180, 0.22, 'sawtooth', 0.11, 110);
  }

  public lap() {
    this.playTone(659.25, 0.1, 'sine', 0.12);
    this.playTone(987.77, 0.18, 'sine', 0.14, undefined, 0.09);
  }

  public victory() {
    this.cheer();
    this.success();
  }
}

export const sound = new ArcadeSoundEngine();
