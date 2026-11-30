// @vitest-environment happy-dom
// FR-M-02/07·FR-S-02: 카메라 프레임 → 화면 좌표 → 판정 → 세션 분류. 카메라·워커·무대는 모의.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Point } from '../posture/landmarks'
import { FORM_MOTIONS } from '../stretch/form/motions'
import { type FrameSpec, screenFrame } from '../stretch/form/testFrames'
import type { CoachingState } from '../stretch/progression'
import { createFormObserver, createFormPlayback, landmarksToScreen } from './formPlayback'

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
    expect(hold({ tilt: 50 }, 'holding')).toBe('moving')
    expect(hold({}, 'waiting-return')).toBe('returned')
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
