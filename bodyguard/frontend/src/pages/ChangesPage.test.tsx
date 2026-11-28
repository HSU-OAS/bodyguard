// @vitest-environment happy-dom
// FR-R-03 변화 보기: 하루 합계 API로 14일 막대와 주간 비교를 그린다.
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth'
import { ChangesPage, compareWeeks, recentDays } from './ChangesPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('오늘을 포함한 최근 14일을 오래된 날부터 만든다', () => {
  const days = recentDays(new Date(2026, 10, 29, 12))
  expect(days).toHaveLength(14)
  expect(days[0]).toBe('2026-11-16')
  expect(days[13]).toBe('2026-11-29')
})

it('앞 7일과 최근 7일을 비교한다', () => {
  const days = Array.from({ length: 14 }, (_, k) => ({
    day: `d${k}`,
    count: k < 7 ? 1 : 2,
    minutes: k < 7 ? 1 : 3,
  }))
  expect(compareWeeks(days)).toEqual({
    before: { count: 7, minutes: 7 },
    recent: { count: 14, minutes: 21 },
    minutes: 14,
    count: 7,
  })
})

it('날마다 합계를 불러와 막대와 비교 카드를 보여 준다', async () => {
  const fetcher = vi.fn((path: string) => {
    if (path.startsWith('/api/v1/records/stretch?')) {
      const start = new URL(`http://x${path}`).searchParams.get('start') ?? ''
      const recent = new Date(start) > new Date(Date.now() - 7 * 86400000)
      return Promise.resolve(
        new Response(
          JSON.stringify({
            items: [],
            has_more: recent,
            total_count: recent ? 1 : 0,
            total_observed_ms: recent ? 120000 : 0,
          }),
          { status: 200 },
        ),
      )
    }
    return Promise.resolve(
      new Response(
        JSON.stringify(
          path.endsWith('/csrf')
            ? { csrf_token: 'a'.repeat(64) }
            : { id: '11111111-1111-4111-8111-111111111111', email: 'fixture@example.com' },
        ),
        { status: 200 },
      ),
    )
  })
  vi.stubGlobal('fetch', fetcher)
  render(
    <MemoryRouter>
      <AuthProvider>
        <ChangesPage />
      </AuthProvider>
    </MemoryRouter>,
  )
  const chart = await screen.findByRole('list', { name: '날짜별 스트레칭 시간' })
  expect(chart.querySelectorAll('li')).toHaveLength(14)
  await waitFor(() => expect(screen.getByText('최근 7일')).toBeTruthy())
  expect(screen.getByText('그 전 7일')).toBeTruthy()
})
