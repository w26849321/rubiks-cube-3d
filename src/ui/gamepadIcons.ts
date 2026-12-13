/**
 * 將手把符號（△ ○ ✕ □）渲染為統一 13×13 像素的等大向量 SVG 圖示，
 * 解決 Windows 不同字型回退導致正方形／叉叉／圓圈／三角形大小參差不齊的問題。
 */
const PS_ICON_SVG: Record<string, string> = {
  '△': '<svg class="ps-sym ps-sym-tri" viewBox="0 0 16 16" aria-label="△"><polygon points="8,2.2 14,13.2 2,13.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  '○': '<svg class="ps-sym ps-sym-cir" viewBox="0 0 16 16" aria-label="○"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  '✕': '<svg class="ps-sym ps-sym-crs" viewBox="0 0 16 16" aria-label="✕"><path d="M3.2,3.2 L12.8,12.8 M12.8,3.2 L3.2,12.8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>',
  '□': '<svg class="ps-sym ps-sym-sqr" viewBox="0 0 16 16" aria-label="□"><rect x="2.8" y="2.8" width="10.4" height="10.4" rx="1.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** 回傳已將 △ ○ ✕ □ 替換為等大 SVG 的安全 HTML 字串 */
export function renderControlLabelHtml(text: string): string {
  return escapeHtml(text).replace(/[△○✕□]/g, (sym) => PS_ICON_SVG[sym] ?? sym);
}

/** 將含手把符號的文字節點安全附加至指定容器（保持 △ ○ ✕ □ 絕對等大對齊） */
export function appendControlLabelWithIcons(container: HTMLElement, text: string): void {
  const parts = text.split(/([△○✕□])/);
  for (const part of parts) {
    if (!part) continue;
    const svg = PS_ICON_SVG[part];
    if (svg) {
      const span = document.createElement('span');
      span.className = 'ps-sym-wrap';
      span.innerHTML = svg;
      container.appendChild(span);
    } else {
      container.appendChild(document.createTextNode(part));
    }
  }
}
