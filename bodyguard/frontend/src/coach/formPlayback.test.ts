// @vitest-environment happy-dom
// FR-M-02/07·FR-S-02: 카메라 프레임 → 화면 좌표 → 판정 → 세션 분류. 카메라·워커·무대는 모의.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Point } from '../posture/landmarks'
import { FORM_MOTIONS } from '../stretch/form/motions'
import { type FrameSpec, screenFrame } from '../stretch/form/testFrames'
import { advanceCoaching, type CoachingState, createCoaching } from '../stretch/progression'
import { createFormObserver, createFormPlayback, landmarksToScreen } from './formPlayback'

const gates = {
  authenticated: true,
  motionValidated: true,
  referenceAvatarReady: true,
  userAvatarReady: true,
}

const fixture = vi.hoisted(() => ({
  inferenceConfig: null as unknown,
  closedCameras: 0,
}))
vi.mock('../pose/camera', () => ({
  openCamera: async () => ({ getTracks: () => [] }),
  closeCamera: () => {
    fixture.closedCameras++
  },
}))
vi.mock('../pose/workerInference', () => ({
  createWorkerPoseInference: async (_context: unknown, config: unknown) => {
    fixture.inferenceConfig = config
    return { detect: async () => null, dispose: () => {} }
  },
}))

const W = 800
const H = 600
/** 테스트 화면 좌표(거울) → MediaPipe 정규화 랜드마크(거울 아님) */
function landmarks(spec: FrameSpec): Point[] {
  const f = screenFrame(spec)
  return Array.from({ length: 33 }, (_, i) => {
    const q = f[i as keyof typeof f]
    return q
      ? { x: 1 - q.x / W, y: q.y / H, z: 0, visibility: q.v }
      : { x: 0, y: 0, z: 0, visibility: 0 }
  })
}
let sequence = 0
let at = 1000
const frame = (spec: FrameSpec, generation = 1) => {
  at += 33
  return {
    generation,
    sequence: ++sequence,
    at,
    image: { width: W, height: H, imageIsMirrored: false },
    result: { landmarks: [landmarks(spec)], worldLandmarks: [] },
  }
}
const state = (over: Partial<CoachingState> & { phase: CoachingState['phase'] }) =>
  ({
    status: 'running',
    generation: 1,
    stepIndex: 0,
    ...over,
  }) as CoachingState

beforeEach(() => {
  fixture.inferenceConfig = null
  fixture.closedCameras = 0
  sequence = 0
})
afterEach(() => vi.restoreAllMocks())

describe('landmarksToScreen', () => {
  it('mirrors normalized landmarks into display pixels', () => {
    const f = landmarksToScreen(landmarks({}), { width: W, height: H })
    expect(f[11]?.x).toBeCloseTo(screenFrame()[11]?.x ?? 0, 5)
    expect(f[11]?.y).toBeCloseTo(screenFrame()[11]?.y ?? 0, 5)
  })

  it('drops arm points that fall outside the picture', () => {
    const lm = landmarks({})
    lm[15] = { ...lm[15], y: 1.2 }
    const f = landmarksToScreen(lm, { width: W, height: H })
    expect(f[15]).toBeUndefined()
    expect(f[13]).toBeDefined()
  })
})

describe('createFormObserver', () => {
  const calibrate = (o: ReturnType<typeof createFormObserver>) => {
    for (let i = 0; i < 30; i++) o.observe(frame({}), state({ phase: 'waiting-start' }))
  }

  it('reports unobservable until the baseline is measured', () => {
    const o = createFormObserver(FORM_MOTIONS.neck)
    const first = o.observe(frame({}), state({ phase: 'waiting-start' }))
    expect(first?.classification).toBe('unobservable')
    expect(o.view().phase).toBe('calibrate')
  })

  it('walks start → target → returned for the neck', () => {
    const o = createFormObserver(FORM_MOTIONS.neck)
    calibrate(o)
    expect(o.view().phase).toBe('hold')
    // 사람은 자세를 몇 프레임 이상 유지한다. 부드럽게 하기가 따라잡을 시간을 준다.
    const hold = (spec: FrameSpec, phase: CoachingState['phase']) => {
      let last: ReturnType<typeof o.observe> = null
      for (let i = 0; i < 12; i++) last = o.observe(frame(spec), state({ phase }))
      return last?.classification
    }
    expect(hold({}, 'waiting-start')).toBe('start')
    expect(hold({ tilt: 25 }, 'seeking-target')).toBe('target')
    expect(hold({ tilt: 60 }, 'holding')).toBe('moving')
    expect(hold({}, 'waiting-return')).toBe('returned')
  })

  // 사용자 보고(2026-12-02): 맞는 자세로 유지하다 잠깐 인식이 끊기고 다시 맞추면 5초가 멈춰 있다.
  // 한 프레임만 사람을 놓쳐도 엔진이 '처음 자세부터'로 돌아가 처음 자세로 돌아가야만 다시 셌다.
  it('keeps counting the hold after a brief loss when the pose comes back right', () => {
    const o = createFormObserver(FORM_MOTIONS.neck)
    let s = advanceCoaching(
      createCoaching({
        motionId: 'neck-side',
        version: 'fixture',
        source: 'direct',
        maxFrameAgeMs: 1000,
        maxFrameGapMs: 500,
        steps: [{ id: 'left', kind: 'hold', targetMs: 5000 }],
      }),
      { type: 'start', now: at, gates },
    ).state
    s = advanceCoaching(s, { type: 'ready', now: at, generation: s.generation }).state
    const feed = (spec: FrameSpec | null, n: number) => {
      for (let i = 0; i < n; i++) {
        const f = frame(spec ?? {})
        if (spec === null) f.result = { landmarks: [], worldLandmarks: [] }
        const seen = o.observe(f, s)
        if (seen) s = advanceCoaching(s, { type: 'frame', now: f.at, ...seen }).state
      }
    }
    feed({}, 40) // 기준 맞추기 + 처음 자세
    feed({ tilt: 25 }, 30) // 약 1초 유지
    const before = s.progress[0].holdMs
    expect(before).toBeGreaterThan(500)
    feed(null, 1) // 한 프레임 사람을 놓침
    feed({ tilt: 25 }, 30) // 그대로 다시 맞는 자세
    expect(s.progress[0].holdMs).toBeGreaterThan(before + 500)
  })

  // 사용자 보고(2026-12-03): 왼팔을 마치고 오른팔을 먼저 올리면 "반대쪽 팔은 내려 두세요"가 뜬다.
  // 왼팔을 내려 맞는 자세가 돼도 오른팔 단계의 처음 자세를 거치지 않아, 내렸다 다시 올려야만 셌다.
  it('counts the next side when it is already right without passing the start pose', () => {
    const o = createFormObserver(FORM_MOTIONS.overhead)
    let s = advanceCoaching(
      createCoaching({
        motionId: 'overhead',
        version: 'fixture',
        source: 'direct',
        maxFrameAgeMs: 1000,
        maxFrameGapMs: 500,
        steps: [
          { id: 'left', kind: 'hold', targetMs: 5000 },
          { id: 'right', kind: 'hold', targetMs: 5000 },
        ],
      }),
      { type: 'start', now: at, gates },
    ).state
    s = advanceCoaching(s, { type: 'ready', now: at, generation: s.generation }).state
    const feed = (spec: FrameSpec, n: number) => {
      for (let i = 0; i < n; i++) {
        const f = frame(spec)
        const seen = o.observe(f, s)
        if (seen) s = advanceCoaching(s, { type: 'frame', now: f.at, ...seen }).state
      }
    }
    feed({}, 40) // 기준 맞추기 + 처음 자세
    feed({ armL: 100 }, 200) // 왼팔 5초 유지
    expect(s.phase).toBe('waiting-return')
    feed({ armL: 100, armR: 80 }, 20) // 왼팔을 내리기 전에 오른팔을 올림
    expect(o.view().result?.coach.main).toBe('반대쪽 팔은 내려 두세요')
    feed({ armR: 80 }, 60) // 왼팔을 내려 오른팔만 맞는 자세
    expect(s.stepIndex).toBe(1)
    expect(s.progress[1].holdMs).toBeGreaterThan(1000)
  })

  it('collects a coordinate-free posture summary while coaching', () => {
    const o = createFormObserver(FORM_MOTIONS.neck)
    calibrate(o)
    expect(o.insights()).toBeNull()
    for (let i = 0; i < 20; i++) o.observe(frame({ tilt: 25 }), state({ phase: 'holding' }))
    const s = o.insights()
    expect(s?.steps[0]).toMatchObject({ label: '왼쪽', unit: '°', goal: 15 })
    expect(s?.steps[0].peak).toBeGreaterThan(20)
    expect(s?.steps[0].peak).toBeLessThan(30)
    expect(JSON.stringify(s)).not.toMatch(/"x"|"y"|"v"/)
  })

  it('never reports target for an arm motion with the arms off-frame', () => {
    const o = createFormObserver(FORM_MOTIONS.overhead)
    calibrate(o)
    for (const phase of ['seeking-target', 'holding'] as const) {
      for (let i = 0; i < 12; i++) {
        const out = o.observe(frame({ hideArms: true }), state({ phase }))
        expect(out?.classification).not.toBe('target')
      }
    }
    expect(o.view().result?.coach.main).toBe('왼팔 전체가 보이게 해 주세요')
  })

  it('reports the person count and stays unobservable with nobody in view', () => {
    const o = createFormObserver(FORM_MOTIONS.neck)
    calibrate(o)
    const empty = { ...frame({}), result: { landmarks: [], worldLandmarks: [] } }
    const out = o.observe(empty, state({ phase: 'seeking-target' }))
    expect(out?.personCount).toBe(0)
    expect(out?.classification).toBe('unobservable')
  })

  it('says why calibration is not counting', () => {
    const o = createFormObserver(FORM_MOTIONS.neck)
    const waiting = state({ phase: 'waiting-start' })
    const empty = { ...frame({}), result: { landmarks: [], worldLandmarks: [] } }
    o.observe(empty, waiting)
    expect(o.view().hint).toBe('no-person')
    const two = frame({})
    o.observe(
      {
        ...two,
        result: { ...two.result, landmarks: [two.result.landmarks[0], two.result.landmarks[0]] },
      },
      waiting,
    )
    expect(o.view().hint).toBe('many-people')
    for (let i = 0; i < 12; i++) o.observe(frame({ armL: 60 }), waiting)
    expect(o.view().hint).toBe('arms')
    for (let i = 0; i < 12; i++) o.observe(frame({ tilt: 25 }), waiting)
    expect(o.view().hint).toBe('head')
    for (let i = 0; i < 12; i++) o.observe(frame({}), waiting)
    expect(o.view().hint).toBe('steady')
  })

  it('recalibrates on demand', () => {
    const o = createFormObserver(FORM_MOTIONS.neck)
    calibrate(o)
    o.recalibrate()
    expect(o.view().phase).toBe('calibrate')
  })
})

describe('createFormPlayback', () => {
  const input = { observe: () => null, tick: () => null, onFailure: () => {} }
  const options = {
    motion: FORM_MOTIONS.neck,
    camera: async () => document.createElement('canvas'),
    stage: async () => document.createElement('canvas'),
    session: () => null,
    onView: () => {},
  }
  const context = () => ({ generation: 1, signal: new AbortController().signal })

  it('runs the lite pose model without face or hand tracking', async () => {
    const playback = createFormPlayback(input, options)
    const ctx = context()
    await playback.ports.camera(ctx)
    await playback.ports.inference(ctx)
    expect(fixture.inferenceConfig).toMatchObject({ model: 'lite', face: false, hands: false })
    await playback.close()
  })

  it('releases the camera exactly once on close', async () => {
    const playback = createFormPlayback(input, options)
    await playback.ports.camera(context())
    await playback.close()
    await playback.close()
    expect(fixture.closedCameras).toBe(1)
  })
})
