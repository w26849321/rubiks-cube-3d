import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const srcDist = path.resolve(desktopDir, '..', 'dist');
const targetDist = path.resolve(desktopDir, 'web-dist');

if (!fs.existsSync(path.join(srcDist, 'index.html'))) {
  console.error('找不到 dist/index.html，請先在專案根目錄執行 npm run build');
  process.exit(1);
}

fs.rmSync(targetDist, { recursive: true, force: true });
fs.cpSync(srcDist, targetDist, { recursive: true });

// 桌面版直接讀取本機打包檔，不需要瀏覽器 Service Worker
const swFile = path.join(targetDist, 'sw.js');
if (fs.existsSync(swFile)) {
  fs.rmSync(swFile);
}

console.log(`已同步網頁建置產物至 ${targetDist}`);
