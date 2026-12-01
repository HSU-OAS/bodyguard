// NFR-08 배포: 앱 화면 주소를 새로 열거나 새로고침해도 index.html로 가야 한다.
// 2026-12-01 /coach-notes를 추가하면서 vercel.json 재작성 목록에 빠져 운영에서 404가 났다.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const vercel = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8'))
const app = readFileSync(resolve(__dirname, 'App.tsx'), 'utf8')

it('every top-level app route is rewritten to index.html on Vercel', () => {
  const sources: string[] = vercel.services.frontend.rewrites
    .filter((r: { destination: string }) => r.destination === '/index.html')
    .map((r: { source: string }) => r.source)
  const matches = (path: string) => sources.some((s) => new RegExp(`^${s}$`).test(path))
  const paths = [...app.matchAll(/path="(\/[^"]+)"/g)]
    .map((m) => m[1].replace(/:[^/]+/g, 'x'))
    .filter((p) => !p.startsWith('/dev/'))
  expect(paths.length).toBeGreaterThan(10)
  expect(paths.filter((p) => !matches(p))).toEqual([])
})
