import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 使用相對路徑，方便後續部署至 GitHub Pages 子路徑
  base: './',
  server: {
    port: 5173,
    strictPort: false,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
