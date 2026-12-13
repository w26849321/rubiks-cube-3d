/**
 * PWA 安裝與離線快取註冊工具：
 * - 僅於正式建置的 http/https 環境註冊 Service Worker（開發模式 HMR 與 Electron file:// 自動跳過）
 * - 監聽 beforeinstallprompt，在支援 PWA 安裝的瀏覽器顯示「安裝 App」按鈕
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function initPwaSupport(
  installButton: HTMLButtonElement | null,
  onToast?: (message: string) => void,
): void {
  const isHttp = window.location.protocol === 'https:' || window.location.protocol === 'http:';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

  // 正式環境註冊 Service Worker 以支援離線遊玩與 PWA 安裝條件
  if (import.meta.env.PROD && isHttp && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // 忽略受限環境註冊失敗，不影響遊戲主功能
      });
    });
  }

  if (!installButton || isStandalone || !isHttp) {
    return;
  }

  let deferredPrompt: BeforeInstallPromptEvent | null = null;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    installButton.classList.remove('is-hidden');
  });

  installButton.addEventListener('click', () => {
    installButton.blur();
    if (!deferredPrompt) return;
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    void promptEvent.prompt().then(() => promptEvent.userChoice).then((choice) => {
      if (choice.outcome === 'accepted') {
        installButton.classList.add('is-hidden');
        onToast?.('已開始安裝「3D 魔術方塊」桌面 App，安裝完成後可離線開啟！');
      }
    });
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installButton.classList.add('is-hidden');
    onToast?.('「3D 魔術方塊」已安裝完成！');
  });
}
