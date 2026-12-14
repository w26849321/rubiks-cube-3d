import type { CubeSurfaceFinish, SoundStyle } from '../core/AppearanceConfig';
import type { CubeSize } from '../core/types';

/**
 * 零外部音檔的 Web Audio 磁力音效引擎：
 * - 完全以瀏覽器內建 AudioContext 合成白噪摩擦、磁鐵低頻 Thock、木琴音與勝利琶音
 * - 支援三種方塊表面材質（經典亮面 / 霧面磨砂 / 無貼紙磁力）與三種音效風格（真實磁力 / 靜音柔拍 / 賽博電子音）
 * - 內建 45ms 節流防爆音與首次互動自動 resume()，完全符合瀏覽器自動播放政策
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private volume = 0.75;
  private style: SoundStyle = 'magnetic';
  private finish: CubeSurfaceFinish = 'glossy';
  private lastAssemblyTickMs = 0;

  public configure(opts: {
    enabled?: boolean;
    volume?: number;
    style?: SoundStyle;
    finish?: CubeSurfaceFinish;
  }): void {
    if (opts.enabled !== undefined) this.enabled = opts.enabled;
    if (opts.volume !== undefined) this.volume = Math.min(1, Math.max(0, opts.volume));
    if (opts.style !== undefined) this.style = opts.style;
    if (opts.finish !== undefined) this.finish = opts.finish;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  /** 於首次使用者點擊／按鍵時喚醒 AudioContext */
  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // 忽略受限環境無法恢復音訊的錯誤
      });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private canPlay(): AudioContext | null {
    if (!this.enabled || this.volume <= 0.001) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  }

  private jitterPitch(base: number, spread = 0.04): number {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  private jitterGain(base: number, spread = 0.08): number {
    return base * this.volume * (1 + (Math.random() * 2 - 1) * spread);
  }

  /** 1. 開局組裝飛入單次扣合聲（節流每 45ms 最多 1 聲，音高隨進度 0→1 上揚） */
  public playAssemblyTick(progress01: number): void {
    const nowMs = performance.now();
    if (nowMs - this.lastAssemblyTickMs < 45) return;
    this.lastAssemblyTickMs = nowMs;

    const ctx = this.canPlay();
    if (!ctx) return;
    const t = ctx.currentTime;
    const p = Math.min(1, Math.max(0, progress01));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = this.style === 'cyber' ? 'triangle' : 'sine';
    const freq = this.style === 'cyber' ? 420 + p * 540 : 280 + p * 340;
    osc.frequency.setValueAtTime(this.jitterPitch(freq, 0.03), t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.038);

    const amp = this.jitterGain(this.style === 'soft' ? 0.08 : 0.14, 0.06);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(amp, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);

    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.048);
  }

  /** 1b. 組裝最後一塊鎖定低頻重音（厚實磁吸定音） */
  public playAssemblyLock(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const t = ctx.currentTime;

    // 低頻磁吸 Thock
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(165, t);
    sub.frequency.exponentialRampToValueAtTime(58, t + 0.11);
    subGain.gain.setValueAtTime(0.0001, t);
    subGain.gain.linearRampToValueAtTime(this.volume * 0.32, t + 0.006);
    subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    sub.connect(subGain).connect(ctx.destination);
    sub.start(t);
    sub.stop(t + 0.14);

    // 亮脆鎖芯泛音
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = this.style === 'cyber' ? 'sawtooth' : 'triangle';
    chime.frequency.setValueAtTime(this.style === 'cyber' ? 880 : 660, t);
    chime.frequency.exponentialRampToValueAtTime(this.style === 'cyber' ? 1320 : 990, t + 0.09);
    chimeGain.gain.setValueAtTime(0.0001, t);
    chimeGain.gain.linearRampToValueAtTime(this.volume * 0.11, t + 0.005);
    chimeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    chime.connect(chimeGain).connect(ctx.destination);
    chime.start(t);
    chime.stop(t + 0.13);
  }

  /** 2. 轉層音效（聯動三種表面材質與三種音效風格；支援 180° 雙連音與高速打亂短音） */
  public playMove(options?: { isDouble?: boolean; isScramble?: boolean }): void {
    const ctx = this.canPlay();
    if (!ctx) return;

    const isDouble = Boolean(options?.isDouble);
    const isScramble = Boolean(options?.isScramble);
    this.scheduleSingleMoveSound(ctx, ctx.currentTime, isScramble);
    if (isDouble && !isScramble) {
      this.scheduleSingleMoveSound(ctx, ctx.currentTime + 0.068, false);
    }
  }

  private scheduleSingleMoveSound(ctx: AudioContext, t: number, isScramble: boolean): void {
    const durScale = isScramble ? 0.65 : 1.0;

    if (this.style === 'cyber') {
      // 賽博電子音：俐落濾波合成脈衝
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = isScramble
        ? this.jitterPitch(640, 0.14)
        : this.finish === 'stickerless'
          ? this.jitterPitch(520, 0.05)
          : this.finish === 'frosted'
            ? this.jitterPitch(420, 0.05)
            : this.jitterPitch(720, 0.05);
      osc.frequency.setValueAtTime(baseFreq, t);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, t + 0.036 * durScale);

      const amp = this.jitterGain(isScramble ? 0.11 : 0.16, 0.08);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042 * durScale);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
      return;
    }

    // 1) 白噪摩擦段（塑膠滑動聲）
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    const noiseGain = ctx.createGain();

    if (this.finish === 'frosted' || this.style === 'soft') {
      // 霧面磨砂／柔拍：溫潤低通沙沙聲
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.jitterPitch(1550, 0.06), t);
    } else if (this.finish === 'glossy') {
      // 經典亮面：較高亮脆的硬塑膠帶通
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(this.jitterPitch(2850, 0.06), t);
      filter.Q.setValueAtTime(1.4, t);
    } else {
      // 無貼紙磁力：乾淨滑順的中高頻摩擦
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(this.jitterPitch(2100, 0.06), t);
      filter.Q.setValueAtTime(0.95, t);
    }

    const noiseDur = (isScramble ? 0.022 : 0.032) * durScale;
    const noiseAmp = this.jitterGain(
      this.style === 'soft' ? 0.06 : isScramble ? 0.09 : 0.12,
      0.08,
    );
    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.linearRampToValueAtTime(noiseAmp, t + 0.003);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + noiseDur);

    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(t);
    noise.stop(t + noiseDur + 0.008);

    // 2) 歸位瞬間磁吸 Thock / Click
    const snapTime = t + (isScramble ? 0.012 : 0.024);
    const snap = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snap.type = this.finish === 'glossy' ? 'triangle' : 'sine';

    const startHz =
      this.finish === 'stickerless'
        ? this.jitterPitch(215, 0.05) // 磁吸低頻 Thock
        : this.finish === 'frosted'
          ? this.jitterPitch(175, 0.05) // 溫潤「咚」
          : this.jitterPitch(360, 0.05); // 經典亮面清脆 Click
    const endHz = this.finish === 'glossy' ? startHz * 0.45 : startHz * 0.38;

    snap.frequency.setValueAtTime(startHz, snapTime);
    snap.frequency.exponentialRampToValueAtTime(endHz, snapTime + 0.038 * durScale);

    const snapAmp = this.jitterGain(
      this.style === 'soft'
        ? 0.09
        : this.finish === 'stickerless'
          ? 0.24
          : isScramble
            ? 0.13
            : 0.19,
      0.08,
    );
    snapGain.gain.setValueAtTime(0.0001, snapTime);
    snapGain.gain.linearRampToValueAtTime(snapAmp, snapTime + 0.003);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, snapTime + 0.044 * durScale);

    snap.connect(snapGain).connect(ctx.destination);
    snap.start(snapTime);
    snap.stop(snapTime + 0.052);
  }

  /** 3. 即時公式提醒：完成一階段（清透上行木琴 3 音） */
  public playCoachStageUp(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
    const t0 = ctx.currentTime;
    notes.forEach((hz, idx) => {
      const t = t0 + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(this.volume * 0.14, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /** 3b. 即時公式提醒／教學模式：轉錯步驟輕柔低頻悶音（不刺耳） */
  public playCoachError(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(118, t + 0.12);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(this.volume * 0.14, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  /** 4. 開始計時俐落滴聲 */
  public playTimerStart(): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.setValueAtTime(1174.66, t + 0.035);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(this.volume * 0.11, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  /** 4b. 切換尺寸（3 階清脆 → 5 階低沉） */
  public playSizeSwitch(size: CubeSize): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const t = ctx.currentTime;
    const hz = size === 3 ? 540 : size === 4 ? 410 : 310;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(hz * 1.18, t + 0.065);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(this.volume * 0.13, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  /** 4c. 復原／重做極短滑音 */
  public playUndoRedo(isUndo: boolean): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isUndo ? 460 : 340, t);
    osc.frequency.exponentialRampToValueAtTime(isUndo ? 290 : 520, t + 0.055);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(this.volume * 0.11, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.062);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  /** 5. 破關慶祝：溫潤 4 音大三和弦上行琶音（新紀錄額外疊加高八度星芒鈴音） */
  public playSolvedFanfare(isNewBest: boolean): void {
    const ctx = this.canPlay();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    notes.forEach((hz, idx) => {
      const t = t0 + idx * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = this.style === 'cyber' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(this.volume * 0.18, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });

    if (isNewBest) {
      const sparkles = [1567.98, 2093.0]; // G6, C7
      sparkles.forEach((hz, idx) => {
        const t = t0 + 0.38 + idx * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(this.volume * 0.14, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.5);
      });
    }
  }
}
