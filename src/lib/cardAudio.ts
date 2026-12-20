const MUTE_KEY = 'aqua_cards_sfx_muted';

class CardAudioController {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    try {
      this.muted = typeof window !== 'undefined' && window.localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage failures in restricted contexts
    }
    return this.muted;
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, endFreq: number, duration: number, type: OscillatorType, gainAmt: number, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainAmt, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Audio playback is best-effort
    }
  }

  playCardFlip() {
    this.tone(420, 680, 0.09, 'triangle', 0.05);
  }

  playRareReveal(isMythic = false) {
    if (isMythic) {
      this.tone(523.25, 523.25, 0.25, 'sine', 0.07, 0);
      this.tone(659.25, 659.25, 0.28, 'sine', 0.07, 0.08);
      this.tone(783.99, 783.99, 0.34, 'triangle', 0.08, 0.16);
      this.tone(1046.5, 1174.66, 0.55, 'sine', 0.09, 0.26);
    } else {
      this.tone(440, 659.25, 0.18, 'sine', 0.06, 0);
      this.tone(659.25, 880, 0.28, 'triangle', 0.06, 0.09);
    }
  }

  playDeploy() {
    this.tone(180, 320, 0.11, 'triangle', 0.06);
  }

  playAttack() {
    this.tone(240, 75, 0.16, 'sawtooth', 0.05);
    this.tone(140, 55, 0.12, 'triangle', 0.06, 0.04);
  }

  playVictory() {
    this.tone(392, 392, 0.18, 'triangle', 0.06, 0);
    this.tone(523.25, 523.25, 0.2, 'triangle', 0.07, 0.12);
    this.tone(659.25, 659.25, 0.24, 'triangle', 0.07, 0.24);
    this.tone(783.99, 1046.5, 0.5, 'sine', 0.08, 0.36);
  }

  playDefeat() {
    this.tone(330, 260, 0.22, 'sine', 0.06, 0);
    this.tone(260, 196, 0.35, 'triangle', 0.05, 0.18);
  }
}

export const cardAudio = new CardAudioController();
