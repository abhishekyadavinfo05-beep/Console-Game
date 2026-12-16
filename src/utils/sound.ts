class ArcadeSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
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
    gain.connect(ctx.destination);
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
    this.playTone(170, 0.13, 'triangle', vol, 55);
  }

  public impact() {
    this.playTone(145, 0.24, 'sawtooth', 0.16, 42);
    this.playTone(90, 0.2, 'triangle', 0.14, 35, 0.02);
  }

  public dash() {
    this.playTone(280, 0.18, 'sawtooth', 0.07, 620);
  }

  public knockout() {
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
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.22, 'triangle', 0.14, undefined, idx * 0.11);
    });
  }
}

export const sound = new ArcadeSoundEngine();
