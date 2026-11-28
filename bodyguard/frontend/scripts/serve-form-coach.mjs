// FR-R-03/FR-U-04: 실제 API·SQL 시험용 개발 서버. 카메라·추론·영상 소스만 계산 대역으로 바꾼다.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer, mergeConfig } from 'vite'
import config from '../vite.config.ts'

assert(process.env.BODYGUARD_TEST_MAILBOX?.startsWith('/private/tmp/bodyguard-browser-'))
const apiPort = Number(process.env.BODYGUARD_TEST_API_PORT || 8000)
assert(Number.isInteger(apiPort) && apiPort > 1024 && apiPort < 65536)
// 사용자의 .env를 읽지 않도록 빈 전용 폴더를 env 폴더로 쓴다.
const envDir = mkdtempSync('/private/tmp/bodyguard-form-coach.')
const replacements = new Set(
  ['src/pose/camera.ts', 'src/pose/workerInference.ts', 'src/pose/videoPoseSource.ts'].map((f) =>
    resolve(f),
  ),
)
const server = await createServer(
  mergeConfig(config, {
    configFile: false,
    envDir,
    plugins: [
      {
        name: 'form-coach-generated-input',
        enforce: 'pre',
        load(id) {
          if (replacements.has(id.split('?')[0]))
            return readFileSync('e2e/fixtures/formCoachSource.ts', 'utf8').replace(
              "'../../src/stretch/form/testFrames'",
              JSON.stringify(resolve('src/stretch/form/testFrames.ts')),
            )
        },
      },
    ],
    server: {
      host: 'localhost',
      port: 4173,
      strictPort: true,
      open: false,
      hmr: false,
      proxy: { '/api': `http://127.0.0.1:${apiPort}` },
    },
  }),
)
await server.listen()
let closing = false
async function close() {
  if (closing) return
  closing = true
  await server.close()
}
process.once('SIGINT', () => void close())
process.once('SIGTERM', () => void close())
