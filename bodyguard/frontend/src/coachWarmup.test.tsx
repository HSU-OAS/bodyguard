// @vitest-environment happy-dom
// 사용자 보고(2026-12-03): AI 코치 첫 요청이 모델을 올리느라 8초를 넘겨 기본 요약이 나왔다.
// 로그인 후 첫 화면(/start)과 코칭 화면을 열면 AI 코치 모델을 미리 올려 두라고 서버에 알린다.
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from './App'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

const user = { id: '00000000-0000-4000-8000-000000000001', email: 'fixture@example.com' }
const csrf = { csrf_token: 'a'.repeat(64) }

function server() {
  return vi
    .fn()
    .mockImplementation((url: string) =>
      Promise.resolve(
        url === '/api/v1/me'
          ? new Response(JSON.stringify(user))
          : url === '/api/v1/auth/csrf'
            ? new Response(JSON.stringify(csrf))
            : url === '/api/v1/explain/warm'
              ? new Response('{}')
              : new Response('{}', { status: 503 }),
      ),
    )
}
const warmCalls = (fetcher: ReturnType<typeof server>) =>
  fetcher.mock.calls.filter(([url]) => url === '/api/v1/explain/warm')

it('로그인 후 첫 화면을 열면 AI 코치 모델 예열을 한 번 요청하고, 다시 열어도 바로 또 보내지 않는다', async () => {
  window.history.replaceState(null, '', '/start')
  const fetcher = server()
  vi.stubGlobal('fetch', fetcher)
  render(<App />)
  await waitFor(() => expect(warmCalls(fetcher)).toHaveLength(1))
  const [, init] = warmCalls(fetcher)[0] as [string, RequestInit]
  expect(init.method).toBe('POST')
  expect(new Headers(init.headers).get('X-CSRF-Token')).toBe(csrf.csrf_token)
  expect(new Headers(init.headers).get('X-Account-ID')).toBe(user.id)
  expect(init.body).toBe('{}')

  // 같은 탭에서 홈을 다시 열어도 10분 안에는 다시 보내지 않는다.
  cleanup()
  render(<App />)
  await waitFor(() => expect(fetcher.mock.calls.length).toBeGreaterThan(5))
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(warmCalls(fetcher)).toHaveLength(1)
})

it('로그인하지 않은 화면에서는 예열을 요청하지 않는다', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 401 }))
  vi.stubGlobal('fetch', fetcher)
  render(<App />)
  await waitFor(() => expect(screen.getByRole('link', { name: '로그인' })).toBeTruthy())
  expect(fetcher.mock.calls.some(([url]) => url === '/api/v1/explain/warm')).toBe(false)
})
