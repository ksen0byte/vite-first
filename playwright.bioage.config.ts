import {defineConfig} from '@playwright/test';
import config from './playwright.config';

export default defineConfig({
  ...config,
  testMatch: 'bioage-ui.spec.ts',
  snapshotPathTemplate: '{snapshotDir}/{testFilePath}-snapshots/standalone-{arg}{-projectName}{ext}',
  use: {...config.use, baseURL: 'http://127.0.0.1:4174/vite-first/'},
  metadata: {viteMode: 'bioage'},
});
