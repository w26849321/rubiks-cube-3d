import { formatElapsedMs, type SolveSummary } from '../core/GameSession';
import { computeTps } from '../core/StatsStore';

export interface PosterRenderOptions {
  webglCanvas: HTMLCanvasElement;
  renderFreshFrame: () => void;
  summary: SolveSummary;
  formattedScramble: string;
  isNewBest: boolean;
  bgCenter: string;
  bgEdge: string;
}

/**
 * 破關戰績海報圖產生器（模組六）：
 * - 在同一渲染幀先同步呼叫 renderFreshFrame() 再立即擷取 WebGL Canvas，徹底避免 preserveDrawingBuffer=false 截到黑圖
 * - 合成 1200×630 高解析深色玻璃擬態戰績海報 PNG，提供一鍵下載分享
 */
export function downloadSolvedPoster(opts: PosterRenderOptions): boolean {
  try {
    // 先同步重繪一幀 WebGL，立即於同幀擷取畫布內容
    opts.renderFreshFrame();

    const width = 1200;
    const height = 630;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    // 1. 深色主題背景漸層
    const bgGrad = ctx.createRadialGradient(
      width * 0.72,
      height * 0.45,
      40,
      width * 0.6,
      height * 0.5,
      width * 0.85,
    );
    bgGrad.addColorStop(0, opts.bgCenter || '#243247');
    bgGrad.addColorStop(1, opts.bgEdge || '#0c111b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. 右側疊加即時 3D 魔術方塊截圖（保持比例置中裁切）
    const srcW = opts.webglCanvas.width;
    const srcH = opts.webglCanvas.height;
    if (srcW > 0 && srcH > 0) {
      const targetSize = 540;
      const srcSide = Math.min(srcW, srcH) * 0.82;
      const sx = (srcW - srcSide) / 2;
      const sy = (srcH - srcSide) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(620, 45, targetSize, targetSize, 28);
      ctx.clip();
      ctx.drawImage(
        opts.webglCanvas,
        sx,
        sy,
        srcSide,
        srcSide,
        620,
        45,
        targetSize,
        targetSize,
      );
      ctx.restore();

      // 右側細光框
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(620, 45, targetSize, targetSize, 28);
      ctx.stroke();
    }

    // 3. 左側戰績毛玻璃卡片資訊
    ctx.fillStyle = 'rgba(15, 22, 36, 0.72)';
    ctx.beginPath();
    ctx.roundRect(48, 45, 540, 540, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Kicker 與新紀錄徽章
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.beginPath();
    ctx.roundRect(82, 82, 130, 32, 16);
    ctx.fill();
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '800 14px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('SOLVED · 還原達成', 96, 103);

    if (opts.isNewBest) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
      ctx.beginPath();
      ctx.roundRect(226, 82, 140, 32, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('★ NEW BEST', 248, 103);
    }

    // 主標題與尺寸
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 40px "Microsoft JhengHei UI", system-ui, sans-serif';
    ctx.fillText(`3D 魔術方塊 ${opts.summary.size}×${opts.summary.size}`, 82, 174);

    // 成績大字
    const timeText = formatElapsedMs(opts.summary.elapsedMs);
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 68px Consolas, "JetBrains Mono", monospace';
    ctx.fillText(timeText, 82, 264);

    // 三欄數據盒（步數 / TPS / 模式）
    const tps = computeTps(opts.summary.moves, opts.summary.elapsedMs).toFixed(2);
    const metrics: Array<[string, string]> = [
      ['總步數 (HTM)', `${opts.summary.moves} 步`],
      ['手速 (TPS)', `${tps} /s`],
      ['狀態', opts.summary.assisted ? '輔助還原' : '純手動還原'],
    ];
    metrics.forEach(([label, val], i) => {
      const bx = 82 + i * 162;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.beginPath();
      ctx.roundRect(bx, 298, 150, 76, 14);
      ctx.fill();
      ctx.fillStyle = '#9fb0c7';
      ctx.font = '700 12px "Microsoft JhengHei UI", system-ui, sans-serif';
      ctx.fillText(label, bx + 14, 324);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 22px Consolas, "Microsoft JhengHei UI", sans-serif';
      ctx.fillText(val, bx + 14, 356);
    });

    // 本局打亂公式
    ctx.fillStyle = '#9fb0c7';
    ctx.font = '700 13px "Microsoft JhengHei UI", system-ui, sans-serif';
    ctx.fillText('本局打亂公式', 82, 416);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.beginPath();
    ctx.roundRect(82, 428, 472, 74, 12);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 15px Consolas, "JetBrains Mono", monospace';
    const rawScramble = opts.formattedScramble || opts.summary.scrambleNotation || '—';
    const line1 = rawScramble.slice(0, 46);
    const line2 = rawScramble.slice(46, 92) + (rawScramble.length > 92 ? '…' : '');
    ctx.fillText(line1, 96, 458);
    if (line2) ctx.fillText(line2, 96, 484);

    // 底部品牌資訊與日期
    ctx.fillStyle = '#6e8099';
    ctx.font = '600 13px system-ui, sans-serif';
    const dateStr = new Date().toLocaleDateString('zh-TW');
    ctx.fillText(`w26849321.github.io/rubiks-cube-3d  ·  ${dateStr}`, 82, 550);

    // 觸發 PNG 下載
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `rubiks-cube-${opts.summary.size}x${opts.summary.size}-${timeText.replace(/[:.]/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch {
    return false;
  }
}
