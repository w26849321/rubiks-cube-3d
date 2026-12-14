interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  shape: 'ribbon' | 'dot' | 'star';
  rotation: number;
  vRot: number;
  alpha: number;
}

const DEFAULT_CONFETTI_COLORS = [
  '#f59e0b',
  '#fbbf24',
  '#f5f7fa',
  '#ffd500',
  '#009b48',
  '#0051ba',
  '#c41e3a',
  '#ff5800',
];

const STAR_GOLD_COLORS = ['#fef08a', '#fbbf24', '#f59e0b', '#ffffff'];

/** 判斷系統是否偏好減少動態效果（SPEC §12 第 5 輪） */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 輕量原生 Canvas 2D 彩帶慶祝特效（SPEC §12 第 4 & 5 輪）：
 * - 還原通關時綻放約 2.4 秒，結束自動清除畫布並停止 rAF（平時零效能消耗）
 * - 自動尊重 prefers-reduced-motion 與使用者手動關閉動態效果設定
 */
export class CelebrationEffect {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private particles: ConfettiParticle[] = [];
  private rafId: number | null = null;
  private startTime = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
  }

  public trigger(opts?: { colors?: readonly string[]; isNewBest?: boolean }): void {
    if (!this.ctx || prefersReducedMotion()) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const originX = width * 0.5;
    const originY = height * 0.46;
    const palette =
      opts?.colors && opts.colors.length > 0 ? opts.colors : DEFAULT_CONFETTI_COLORS;
    const isNewBest = Boolean(opts?.isNewBest);
    const totalCount = isNewBest ? 116 : 86;

    this.particles = Array.from({ length: totalCount }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3.2 + Math.random() * 7.2;
      const isStar = isNewBest && i % 3 === 0;
      const shape: ConfettiParticle['shape'] = isStar
        ? 'star'
        : i % 4 === 0
          ? 'dot'
          : 'ribbon';
      return {
        x: originX + (Math.random() - 0.5) * 44,
        y: originY + (Math.random() - 0.5) * 32,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.8,
        size: isStar ? 7 + Math.random() * 6 : 5 + Math.random() * 6,
        color: isStar
          ? STAR_GOLD_COLORS[Math.floor(Math.random() * STAR_GOLD_COLORS.length)]
          : palette[Math.floor(Math.random() * palette.length)],
        shape,
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.24,
        alpha: 1,
      };
    });

    this.startTime = performance.now();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = requestAnimationFrame(this.tick);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.particles.length = 0;
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  private readonly tick = (now: number): void => {
    const ctx = this.ctx;
    if (!ctx) return;

    const elapsed = now - this.startTime;
    const duration = 2400;
    const width = window.innerWidth;
    const height = window.innerHeight;

    ctx.clearRect(0, 0, width, height);

    if (elapsed >= duration) {
      this.stop();
      return;
    }

    const fadeStart = 1550;
    const globalAlpha =
      elapsed > fadeStart ? Math.max(0, 1 - (elapsed - fadeStart) / (duration - fadeStart)) : 1;

    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.16; // 柔和重力
      p.vx *= 0.99;
      p.rotation += p.vRot;

      ctx.save();
      ctx.globalAlpha = p.alpha * globalAlpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      if (p.shape === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.38, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'star') {
        // 四角星芒（破紀錄專屬金色星塵）
        const r = p.size * 0.72;
        const inner = r * 0.34;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? r : inner;
          const a = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
      }
      ctx.restore();
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
