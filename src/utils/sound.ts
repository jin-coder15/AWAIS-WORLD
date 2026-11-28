class SoundEffects {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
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

  private tone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playTap() {
    this.tone(520, 0.06, 'triangle', 0.05);
  }

  playDice() {
    this.tone(240, 0.07, 'square', 0.04, 0);
    this.tone(320, 0.07, 'square', 0.04, 0.06);
    this.tone(440, 0.09, 'triangle', 0.05, 0.12);
  }

  playCoin() {
    this.tone(880, 0.09, 'sine', 0.06, 0);
    this.tone(1318, 0.14, 'sine', 0.06, 0.07);
  }

  playAlert() {
    this.tone(660, 0.12, 'triangle', 0.07, 0);
    this.tone(880, 0.18, 'triangle', 0.07, 0.1);
  }

  playRoyalVictory() {
    this.tone(523.25, 0.18, 'triangle', 0.08, 0);
    this.tone(659.25, 0.18, 'triangle', 0.08, 0.12);
    this.tone(783.99, 0.22, 'triangle', 0.09, 0.24);
    this.tone(1046.5, 0.45, 'triangle', 0.1, 0.38);
  }
}

export const soundFx = new SoundEffects();
