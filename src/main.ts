import './styles/theme.css';
import { OrientationGizmo } from './scene/OrientationGizmo';
import { RubiksMesh } from './scene/RubiksMesh';
import { SceneManager, isWebGLAvailable } from './scene/SceneManager';

function renderWebGLFallback(root: HTMLElement): void {
  root.innerHTML = `
    <div class="webgl-fallback">
      <div class="webgl-fallback-card glass-panel">
        <h2>目前瀏覽器無法啟用 WebGL</h2>
        <p>
          本 3D 魔術方塊遊戲需要 WebGL 進行畫面渲染。請確認已開啟硬體加速，或改用最新版 Chrome、Edge 或 Firefox 開啟本頁。
        </p>
      </div>
    </div>
  `;
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  const sceneContainer = document.getElementById('scene-container');
  const gizmoContainer = document.getElementById('orientation-gizmo');

  if (!appRoot || !sceneContainer || !gizmoContainer) {
    throw new Error('找不到必要的畫面容器元素');
  }

  if (!isWebGLAvailable()) {
    renderWebGLFallback(appRoot);
    return;
  }

  const sceneManager = new SceneManager(sceneContainer);
  const rubiksMesh = new RubiksMesh(3);
  sceneManager.add(rubiksMesh.group);

  const gizmo = new OrientationGizmo(gizmoContainer);
  sceneManager.onFrame(() => {
    gizmo.syncWithCamera(sceneManager.camera);
  });

  sceneManager.start();
}

bootstrap();
