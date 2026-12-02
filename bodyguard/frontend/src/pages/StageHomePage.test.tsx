// @vitest-environment happy-dom
// FR-S-06·FR-R-03: 실제 인증, 모의 무대. 동작 선택 → 코칭 경로, 메뉴 연결, 인사·요약.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth'
import { StageHomePage } from './StageHomePage'

const fixture = vi.hoisted(() => ({ demos: [] as unknown[], thumbs: 0, figures: [] as unknown[] }))
vi.mock('../avatar/mannequinStage', () => ({
  createMannequinStage(_canvas: unknown, opts: { figure?: string }) {
    fixture.figures.push(opts.figure)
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

// 사용자 요청(2026-12-02): 팔 교차 어깨 늘이기는 뺐다.
it('lists the five motions in catalogue order with thumbnails', async () => {
  await open()
  const cards = within(screen.getByRole('group', { name: '스트레칭 고르기' })).getAllByRole(
    'button',
  )
  expect(cards.map((c) => c.textContent?.replace(/\s+/g, ''))).toEqual([
    '목옆으로기울이기',
    '어깨으쓱하기',
    '팔위로뻗기',
    '옆구리늘이기',
    '깍지끼고위로뻗기',
  ])
  await waitFor(() => expect(fixture.thumbs).toBe(5))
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
  ).toBe('/changes')
  // FR-21: AI 코치는 최근 기록 설명 화면으로 간다.
  expect(
    within(menu)
      .getByRole('link', { name: /AI 코치/ })
      .getAttribute('href'),
  ).toBe('/coach-notes')
  expect(within(menu).queryByText('준비 중')).toBeNull()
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

it('이어서 하기는 가장 최근 기록의 동작을 마지막으로 고른 세트 수로 다시 연다', async () => {
  window.localStorage.setItem('bodyguard:sets:neck', '3')
  await open()
  const resume = await screen.findByRole('button', { name: '다시 하기' })
  expect(screen.getByText('목 옆으로 기울이기', { selector: '.sh-resume b' })).toBeTruthy()
  expect(screen.getByText(/3세트/, { selector: '.sh-resume small' })).toBeTruthy()
  await act(async () => fireEvent.click(resume))
  expect(screen.getByText('코칭 화면')).toBeTruthy()
  window.localStorage.removeItem('bodyguard:sets:neck')
})

it('뺀 동작(팔 교차)의 기록은 이어서 하기에 내놓지 않는다', async () => {
  const items = (records.body as { items: { motion_id: string }[] }).items
  records = {
    status: 200,
    body: {
      items: [{ ...items[0], motion_id: 'cross-body-shoulder' }, items[1]],
      has_more: false,
      total_count: 2,
      total_observed_ms: 12 * 60000,
    },
  }
  await open()
  await screen.findByRole('button', { name: '다시 하기' })
  expect(screen.getByText('목 옆으로 기울이기', { selector: '.sh-resume b' })).toBeTruthy()
})

// 사용자 요청(2026-12-01): 한 번에 30초가 안 되는 기록이 "1회 · 0분"으로 보여 고장처럼 보였다.
it.each([
  [24_400, '최근 7일 1회 · 24초'],
  [59_600, '최근 7일 1회 · 1분'],
  [0, '최근 7일 1회 · 0초'],
])('1분이 안 되는 시간은 초로 보여 준다 (%i ms)', async (ms, text) => {
  const [first] = (records.body as { items: object[] }).items
  records = {
    status: 200,
    body: {
      items: [{ ...first, observed_ms: ms }],
      has_more: false,
      total_count: 1,
      total_observed_ms: ms,
    },
  }
  await open()
  expect(await screen.findByText(text)).toBeTruthy()
})

it('기록이 없으면 이어서 하기 대신 첫 스트레칭을 안내한다', async () => {
  records = {
    status: 200,
    body: { items: [], has_more: false, total_count: 0, total_observed_ms: 0 },
  }
  await open()
  await waitFor(() => expect(screen.getByText(/첫 스트레칭을 골라 보세요/)).toBeTruthy())
  expect(screen.queryByRole('button', { name: '다시 하기' })).toBeNull()
})

// 사용자 테스트 피드백(2026-12-02): "캐릭터가 더 다양했으면".
it('인형 모양을 고르면 저장하고 무대를 그 모양으로 다시 만든다', async () => {
  window.localStorage.removeItem('bodyguard:figure')
  await open()
  const group = screen.getByRole('group', { name: '인형 모양' })
  const female = within(group).getByRole('button', { name: '여성형' })
  expect(within(group).getByRole('button', { name: '기본형' }).getAttribute('aria-pressed')).toBe(
    'true',
  )
  await act(async () => fireEvent.click(female))
  expect(female.getAttribute('aria-pressed')).toBe('true')
  expect(window.localStorage.getItem('bodyguard:figure')).toBe('female')
  expect(fixture.figures.at(-1)).toBe('female')
  window.localStorage.removeItem('bodyguard:figure')
})

it('메뉴에 내 계정과 도움말이 있고 자세 기록은 없다', async () => {
  await open()
  const menu = screen.getByRole('navigation', { name: '메뉴' })
  expect(
    within(menu)
      .getByRole('link', { name: /내 계정/ })
      .getAttribute('href'),
  ).toBe('/account')
  expect(
    within(menu)
      .getByRole('link', { name: /도움말/ })
      .getAttribute('href'),
  ).toBe('/help')
  expect(within(menu).queryByText('자세 기록')).toBeNull()
})
