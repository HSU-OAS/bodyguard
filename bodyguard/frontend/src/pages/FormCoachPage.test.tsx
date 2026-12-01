// @vitest-environment happy-dom
// FR-S-02/04·FR-R-03·FR-U-04: 실제 인증·세션·버튼, 모의 카메라/무대. 자세 정확도 증명이 아니다.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth'
import type { PlaybackInput } from '../coaching/useRecordedPlayback'
import { FormCoachPage } from './FormCoachPage'

const fixture = vi.hoisted(() => ({
  input: null as PlaybackInput | null,
  motion: null as unknown,
  acquired: 0,
  disposed: 0,
  starts: 0,
  stages: 0,
  cameraFails: false,
}))
vi.mock('../coach/formPlayback', () => ({
  createFormPlayback(input: PlaybackInput, options: { motion: unknown }) {
    fixture.input = input
    fixture.motion = options.motion
    const resource = () => {
      fixture.acquired++
      return { dispose: () => void fixture.disposed++ }
    }
    const camera = () => {
      if (fixture.cameraFails) throw new Error('camera denied')
      return resource()
    }
    return {
      ports: { camera, inference: resource, avatars: resource },
      start: () => {
        fixture.starts++
        return true
      },
      synchronize: () => true,
      align: () => true,
      close: () => {},
      insights: () => ({
        version: 'form-summary-v1',
        steps: [
          {
            label: '왼쪽',
            unit: '°',
            goal: 18,
            peak: 24,
            hold_avg: 22,
            wobble: 1.5,
            hold_ms: 5000,
          },
        ],
        cues: [{ text: '어깨가 따라 올라갔어요', ms: 3000 }],
        lost_ratio: 0,
      }),
    }
  },
  demoAmount: () => 0,
}))
vi.mock('../avatar/mannequinStage', () => ({
  createMannequinStage() {
    fixture.stages++
    return {
      setMe() {},
      setDemo() {},
      highlight() {},
      setLeftCover() {},
      celebrate() {},
      render() {},
      dispose() {},
    }
  },
}))

let now = 100
let sequence = 0
let fetcher: ReturnType<typeof vi.fn<(path: string, init?: RequestInit) => Promise<Response>>>
const posted: string[] = []
const explained: string[] = []
beforeEach(() => {
  now = 100
  sequence = 0
  posted.length = 0
  explained.length = 0
  Object.assign(fixture, {
    input: null,
    motion: null,
    acquired: 0,
    disposed: 0,
    starts: 0,
    stages: 0,
    cameraFails: false,
  })
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  fetcher = vi.fn((path: string, init?: RequestInit) => {
    if (/^\/api\/v1\/records\/stretch\/[0-9a-f-]+\/form$/.test(path) && init?.method === 'POST') {
      explained.push(path)
      return Promise.resolve(new Response(String(init.body), { status: 200 }))
    }
    if (path.startsWith('/api/v1/explain/record/') && init?.method === 'POST') {
      explained.push(path)
      return Promise.resolve(
        new Response(
          JSON.stringify({ text: '목 옆으로 기울이기를 끝까지 마쳤어요.', source: 'ai' }),
          {
            status: 200,
          },
        ),
      )
    }
    if (path === '/api/v1/records/stretch' && init?.method === 'POST') {
      posted.push(String(init.body))
      return Promise.resolve(
        new Response(
          JSON.stringify({
            ...JSON.parse(String(init.body)),
            created_at: new Date().toISOString(),
            provenance: 'client-reported',
          }),
          { status: 201 },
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
})
afterEach(async () => {
  cleanup()
  await act(async () => {})
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/coach/:motion" element={<FormCoachPage />} />
          <Route path="/start" element={<p>홈 화면</p>} />
          <Route path="/records/:id" element={<p>기록 화면</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
  await waitFor(() => expect(fetcher).toHaveBeenCalled())
  await act(async () => {})
}
async function start() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /시작하기/ })))
  await screen.findByRole('button', { name: '일시정지' })
}
async function supply(
  classification: 'start' | 'target' | 'returned' | 'unobservable',
  stepId: string,
  delta = 100,
) {
  now += delta
  await act(async () => {
    fixture.input?.observe({
      generation: 1,
      sequence: ++sequence,
      sampledAt: now,
      personCount: classification === 'unobservable' ? 0 : 1,
      stepId,
      classification,
    })
  })
}
async function doStep(stepId: string) {
  await supply('start', stepId)
  for (let i = 0; i < 60; i++) await supply('target', stepId)
  await supply('returned', stepId)
}

it('shows the motion with its step chips', async () => {
  await open('/coach/side')
  expect(screen.getByRole('heading', { name: '옆구리 늘이기' })).toBeTruthy()
  const steps = screen.getByRole('list', { name: '단계' })
  expect(steps.textContent).toContain('왼쪽')
  expect(steps.textContent).toContain('오른쪽')
  expect(
    screen.getByText(/영상은 이 브라우저 안에서만 처리되며 저장·전송되지 않습니다/),
  ).toBeTruthy()
  expect(screen.getByText('검증 중 후보 판정')).toBeTruthy()
  expect(fixture.acquired).toBe(0)
})

it('sends an unknown motion back home', async () => {
  await open('/coach/xyz')
  expect(screen.getByText('홈 화면')).toBeTruthy()
})

it('explains a camera failure instead of offering a result that cannot be saved', async () => {
  fixture.cameraFails = true
  await open('/coach/neck')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /시작하기/ })))
  await screen.findByText(/카메라 권한을 확인하고 다시 시도해 주세요/)
  expect(screen.queryByRole('button', { name: '기록 저장' })).toBeNull()
  expect(screen.queryByRole('heading', { name: '중간에 끝냈습니다' })).toBeNull()
  expect(screen.getByRole('button', { name: /시작하기/ })).toBeTruthy()
  expect(posted).toEqual([])
})

it('ends and clears the run when the tab is hidden, without offering to save', async () => {
  await open('/coach/neck')
  await start()
  await supply('start', 'left')
  await supply('target', 'left')
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  await waitFor(() => expect(fixture.disposed).toBe(3))
  visibility.mockReturnValue('visible')
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(screen.queryByRole('button', { name: '기록 저장' })).toBeNull()
  expect(screen.queryByRole('button', { name: '일시정지' })).toBeNull()
  expect(posted).toEqual([])
  expect(fixture.acquired).toBe(3)
})

it('saves a completed run as a real record and links to it', async () => {
  await open('/coach/neck')
  await start()
  await doStep('left')
  await doStep('right')
  await screen.findByRole('heading', { name: '스트레칭을 마쳤어요' })
  expect(screen.getByText(/왼쪽 · 완료/)).toBeTruthy()
  expect(screen.getByText(/오른쪽 · 완료/)).toBeTruthy()
  expect(screen.queryByText(/시험 기록/)).toBeNull()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '기록 저장' })))
  await screen.findByText('기록을 저장했습니다.')
  expect(posted).toHaveLength(1)
  const body = JSON.parse(posted[0])
  expect(body).toMatchObject({
    motion_id: 'neck-side',
    protocol_version: 'form-candidate-v1',
    outcome: 'completed',
  })
  expect(Object.keys(body).sort()).toEqual(
    [
      'ended_at',
      'id',
      'motion_id',
      'observed_ms',
      'outcome',
      'protocol_version',
      'repetitions',
      'started_at',
    ].sort(),
  )
  const link = screen.getByRole('link', { name: '저장한 기록 보기' })
  expect(link.getAttribute('href')).toBe(`/records/${body.id}`)
  // FR-21: 저장한 뒤에만, 그 기록 ID로 설명을 요청한다.
  expect(await screen.findByText('AI 요약')).toBeTruthy()
  expect(screen.getByText('목 옆으로 기울이기를 끝까지 마쳤어요.')).toBeTruthy()
  // FR-R-03: 자세 요약을 먼저 붙이고 설명을 요청한다. 좌표는 보내지 않는다.
  expect(explained).toEqual([
    `/api/v1/records/stretch/${body.id}/form`,
    `/api/v1/explain/record/${body.id}`,
  ])
  expect(screen.getByText('자세 요약')).toBeTruthy()
  expect(screen.getByText(/최대 24°/)).toBeTruthy()
  const formBody = fetcher.mock.calls.find(([p]) => String(p).endsWith('/form'))?.[1]?.body
  expect(String(formBody)).not.toMatch(/"x"|"y"|landmark/)
})

// 사용자 요청(2026-12-02): 결과 카드를 닫아 무대를 보고, 다시 열 수 있다.
it('closes the result card and reopens it from the dock', async () => {
  await open('/coach/neck')
  await start()
  await doStep('left')
  await doStep('right')
  await screen.findByRole('heading', { name: '스트레칭을 마쳤어요' })
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '결과 닫기' })))
  expect(screen.queryByRole('heading', { name: '스트레칭을 마쳤어요' })).toBeNull()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '결과 다시 보기' })))
  expect(screen.getByRole('heading', { name: '스트레칭을 마쳤어요' })).toBeTruthy()
})

it('keeps a finished, unsaved result when the tab is hidden and shown again', async () => {
  await open('/coach/neck')
  await start()
  await doStep('left')
  await doStep('right')
  await screen.findByRole('heading', { name: '스트레칭을 마쳤어요' })
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  visibility.mockReturnValue('visible')
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '기록 저장' })))
  await screen.findByText('기록을 저장했습니다.')
  expect(posted).toHaveLength(1)
})

it('runs the chosen number of sets from the address', async () => {
  await open('/coach/neck?sets=2')
  const steps = screen.getByRole('list', { name: '단계' })
  expect(steps.textContent).toContain('2세트 오른쪽')
  await start()
  for (const id of ['left-1', 'right-1', 'left-2', 'right-2']) await doStep(id)
  await screen.findByRole('heading', { name: '스트레칭을 마쳤어요' })
  expect(screen.getByText(/2세트 오른쪽 · 완료/)).toBeTruthy()
})

// 사용자 보고(2026-12-01): 2세트 이상에서 판정부가 세트 전 단계 ID(left)를 보내 세션(left-1)이 모든 프레임을 버렸다.
it('judges poses with the same set-expanded steps the session counts', async () => {
  await open('/coach/neck?sets=2')
  await start()
  const motion = fixture.motion as { steps: { id: string }[] }
  expect(motion.steps.map((s) => s.id)).toEqual(['left-1', 'right-1', 'left-2', 'right-2'])
})

it('does not count frames with nobody in view toward the hold', async () => {
  await open('/coach/neck')
  await start()
  await supply('start', 'left')
  for (let i = 0; i < 60; i++) await supply('unobservable', 'left')
  expect(screen.getByRole('progressbar', { name: '유지 진행' }).getAttribute('value')).toBe('0')
})
