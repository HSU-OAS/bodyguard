// @vitest-environment happy-dom
// FR-S-06·FR-R-03: 실제 인증, 모의 무대. 동작 선택 → 코칭 경로, 메뉴 연결, 인사·요약.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth'
import { StageHomePage } from './StageHomePage'

const fixture = vi.hoisted(() => ({ demos: [] as unknown[], thumbs: 0 }))
vi.mock('../avatar/mannequinStage', () => ({
  createMannequinStage() {
    return {
      setMe() {},
      setDemo(p: unknown) {
        fixture.demos.push(p)
      },
      highlight() {},
      setLeftCover() {},
      celebrate() {},
      render() {},
      dispose() {},
    }
  },
  async renderPoseThumbnails(poses: unknown[]) {
    fixture.thumbs = poses.length
    return poses.map(() => document.createElement('canvas'))
  },
}))

type Reply = { status: number; body: unknown }
let records: Reply
let profile: Reply
let fetcher: ReturnType<typeof vi.fn<(path: string) => Promise<Response>>>
beforeEach(() => {
  fixture.demos = []
  fixture.thumbs = 0
  const row = (k: number) => ({
    id: `11111111-1111-4111-8111-11111111111${k}`,
    motion_id: 'neck-side',
    protocol_version: 'form-candidate-v1',
    started_at: '2026-11-28T10:00:00.000Z',
    ended_at: '2026-11-28T10:07:00.000Z',
    created_at: '2026-11-28T10:07:01.000Z',
    outcome: 'completed',
    observed_ms: 6 * 60000,
    repetitions: 0,
    provenance: 'client-reported',
  })
  records = {
    status: 200,
    body: {
      items: [1, 2, 3].map(row),
      has_more: false,
      total_count: 3,
      total_observed_ms: 18 * 60000,
    },
  }
  profile = {
    status: 200,
    body: {
      nickname: '민수',
      age: null,
      height_cm: null,
      weight_kg: null,
      gender: null,
      revision: 1,
    },
  }
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  fetcher = vi.fn((path: string) => {
    const reply = path.startsWith('/api/v1/records/stretch')
      ? records
      : path === '/api/v1/profile'
        ? profile
        : {
            status: 200,
            body: path.endsWith('/csrf')
              ? { csrf_token: 'a'.repeat(64) }
              : { id: '11111111-1111-4111-8111-111111111111', email: 'minsu@example.com' },
          }
    return Promise.resolve(new Response(JSON.stringify(reply.body), { status: reply.status }))
  })
  vi.stubGlobal('fetch', fetcher)
})
afterEach(async () => {
  cleanup()
  await act(async () => {})
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function open() {
  render(
    <MemoryRouter initialEntries={['/start']}>
      <AuthProvider>
        <Routes>
          <Route path="/start" element={<StageHomePage />} />
          <Route path="/coach/:motion" element={<p>코칭 화면</p>} />
          <Route path="/records" element={<p>기록 화면</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: /민수님/ })
}

it('lists the six motions in catalogue order with thumbnails', async () => {
  await open()
  const cards = within(screen.getByRole('group', { name: '스트레칭 고르기' })).getAllByRole(
    'button',
  )
  expect(cards.map((c) => c.textContent?.replace(/\s+/g, ''))).toEqual([
    '목옆으로기울이기',
    '어깨으쓱하기',
    '팔위로뻗기',
    '옆구리늘이기',
    '팔교차어깨늘이기',
    '깍지끼고위로뻗기',
  ])
  await waitFor(() => expect(fixture.thumbs).toBe(6))
})

it('starts the chosen motion from the call to action', async () => {
  await open()
  const cta = screen.getByRole('button', { name: '동작을 선택해 주세요' })
  expect((cta as HTMLButtonElement).disabled).toBe(true)
  const cards = screen.getByRole('group', { name: '스트레칭 고르기' })
  fireEvent.click(within(cards).getByRole('button', { name: /옆구리/ }))
  expect(
    within(cards)
      .getByRole('button', { name: /옆구리/ })
      .getAttribute('aria-pressed'),
  ).toBe('true')
  const go = screen.getByRole('button', { name: '옆구리 늘이기 시작하기' })
  expect((go as HTMLButtonElement).disabled).toBe(false)
  fireEvent.click(go)
  expect(screen.getByText('코칭 화면')).toBeTruthy()
})

it('links records from the menu and marks unbuilt features as coming soon', async () => {
  await open()
  const menu = screen.getByRole('navigation', { name: '메뉴' })
  expect(
    within(menu)
      .getByRole('link', { name: /스트레칭 기록/ })
      .getAttribute('href'),
  ).toBe('/records')
  expect(
    within(menu)
      .getByRole('link', { name: /변화 보기/ })
      .getAttribute('href'),
  ).toBe('/records')
  const coach = within(menu).getByText('AI 코치').closest('li')
  expect(coach?.textContent).toContain('준비 중')
  expect(coach?.querySelector('a')).toBeNull()
})

it('greets with the nickname and shows the last seven days from real records', async () => {
  await open()
  expect(await screen.findByText('최근 7일 3회 · 18분')).toBeTruthy()
  expect(fetcher.mock.calls.some(([p]) => String(p).startsWith('/api/v1/records/stretch?'))).toBe(
    true,
  )
})

it('falls back to the email name and hides the summary when records fail', async () => {
  profile = { status: 503, body: {} }
  records = { status: 503, body: {} }
  render(
    <MemoryRouter initialEntries={['/start']}>
      <AuthProvider>
        <StageHomePage />
      </AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: /minsu님/ })
  await act(async () => {})
  expect(screen.queryByText(/최근 7일/)).toBeNull()
})
