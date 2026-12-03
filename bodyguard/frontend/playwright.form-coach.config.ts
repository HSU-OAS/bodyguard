// FR-R-03/FR-U-04: 같은 실제 계정 시험 환경과 외부 통신 차단. 실제 카메라 권한은 주지 않는다.
import { defineConfig } from '@playwright/test'
import config from './playwright.account.config'

export default defineConfig({
  ...config,
  testMatch: ['formcoach.spec.ts', 'a11y.spec.ts'],
  timeout: 90_000,
  use: { ...config.use, serviceWorkers: 'block' },
  webServer: { ...config.webServer, command: 'node scripts/serve-form-coach.mjs' },
})
