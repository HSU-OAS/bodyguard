// FR-M-01/02/07·FR-S-02/03·FR-A-01/03: 목각 인형 코칭의 카메라·추론·무대 묶음.
// 카메라 영상과 관절 좌표는 이 브라우저 메모리 안에서만 쓰고 버린다(ADR-0003). 로그도 남기지 않는다.

import { readFigure } from '../avatar/figurePreference'
import type { CameraView } from '../avatar/formPose'
import { createMannequinStage, type Highlight, type MannequinStage } from '../avatar/mannequinStage'
import type { PoseRigFrame } from '../avatar/observedPoseRig'
import { createOwnedPlaybackResources } from '../coaching/ownedPlaybackResources'
import { ResourceCleanupError, type ResourceContext } from '../coaching/resources'
import type { SessionSnapshot } from '../coaching/session'
import type { PlaybackInput } from '../coaching/useRecordedPlayback'
import { closeCamera, openCamera } from '../pose/camera'
import { createVideoPoseSource } from '../pose/videoPoseSource'
import { createWorkerPoseInference } from '../pose/workerInference'
import type { Point } from '../posture/landmarks'
import { createBaselineCollector } from '../stretch/form/baseline'
import { createFormInsights } from '../stretch/form/insights'
import { createSmoother, leanDeg, measure, riseOf } from '../stretch/form/measure'
import { FORM_AMOUNT } from '../stretch/form/motions'
import type {
  Baseline,
  FormMotion,
  FormResult,
  FormStep,
  JointIndex,
  Measure,
  ScreenFrame,
  Tone,
} from '../stretch/form/types'
import type { CoachingState, ObservationClass } from '../stretch/progression'
import { drawOverlay } from './overlay'

type Observation = Parameters<PlaybackInput['observe']>[0]

export type FormView = Readonly<{
  phase: 'calibrate' | 'hold' | 'return'
  /** 기준 측정 진행(0~1). 유지 진행은 세션 스냅숏에서 읽는다 */
  calibration: number
  /** 기준 맞추기 중 무엇이 막고 있는지(사용자 보고 2026-12-01). steady면 세는 중 */
  hint: CalibrationHint
  result: FormResult | null
  step: FormStep
}>

export type CalibrationHint =
  | 'steady'
  | 'no-person'
  | 'many-people'
  | 'not-visible'
  | 'head'
  | 'arms'

const USED: JointIndex[] = [0, 7, 8, 11, 12, 13, 14, 15, 16]
const ARM_POINTS = new Set<JointIndex>([13, 14, 15, 16])

/** MediaPipe 정규화 좌표(거울 아님) → 거울 화면 픽셀. 화면 밖으로 나간 팔 점은 버린다 */
export function landmarksToScreen(
  points: readonly Point[],
  image: Readonly<{ width: number; height: number }>,
): ScreenFrame {
  const out: ScreenFrame = {}
  for (const i of USED) {
    const p = points[i]
    if (!p) continue
    const x = (1 - p.x) * image.width
    const y = p.y * image.height
    if (ARM_POINTS.has(i) && (y < 0 || y > image.height || x < 0 || x > image.width)) continue
    out[i] = { x, y, v: Math.min(p.visibility ?? 0, p.presence ?? 1) }
  }
  return out
}

export function toCameraView(m: Measure, b: Baseline): CameraView {
  const points: CameraView['points'] = {}
  for (const i of [11, 12, 13, 14, 15, 16] as const) {
    const p = m.points[i]
    if (p) points[i] = { x: p.x, y: p.y }
  }
  return {
    tiltDeg: m.tiltDeg,
    leanDeg: leanDeg(m, b),
    rise: riseOf(m, b),
    points,
    lengths: b.len,
  }
}

const REST_VIEW: CameraView = { tiltDeg: 0, leanDeg: 0, rise: null, points: {}, lengths: null }

/** 한 프레임을 측정·판정하고 세션 엔진에 넘길 분류를 정한다 */
export function createFormObserver(motion: FormMotion) {
  let smooth = createSmoother()
  const collector = createBaselineCollector()
  let baseline: Baseline | null = null
  let latest: Measure | null = null
  let result: FormResult | null = null
  let hint: CalibrationHint = 'steady'
  let phase: CoachingState['phase'] = 'waiting-start'
  let stepIndex = 0
  const stepOf = (i: number) => motion.steps[Math.min(Math.max(0, i), motion.steps.length - 1)]

  const insights = createFormInsights()
  function classify(m: Measure, step: FormStep, b: Baseline, r: FormResult): ObservationClass {
    // FR-S-02: '준비' 단계에서는 처음 자세뿐 아니라 맞는 자세도 시작으로 본다. 그러면 맞는 자세가 된 순간부터 센다.
    // - 사용자 보고(2026-12-02): 인식이 잠깐 끊겨 엔진이 '처음 자세부터'로 돌아간 경우
    // - 사용자 보고(2026-12-03): 좌우 동작에서 반대쪽 팔을 먼저 올려 새 단계의 처음 자세를 거치지 않은 경우.
    //   "반대쪽 팔은 내려 두세요" 뒤에 고쳐도 처음 자세로 돌아갔다 와야만 셌다.
    // 끊긴 동안의 시간은 세지 않는다(엔진이 lastTargetAt을 비운다).
    if (phase === 'waiting-start') return motion.returned(m, step, b) || r.good ? 'start' : 'moving'
    if (phase === 'waiting-return') return motion.returned(m, step, b) ? 'returned' : 'moving'
    return r.good ? 'target' : 'moving'
  }

  return {
    observe(frame: PoseRigFrame, state: CoachingState): Observation | null {
      if (state.status !== 'running') return null
      phase = state.phase
      stepIndex = state.stepIndex
      const step = stepOf(stepIndex)
      const personCount = frame.result.landmarks.length
      const base = {
        generation: frame.generation,
        sequence: frame.sequence,
        sampledAt: frame.at,
        personCount,
        stepId: step.id,
      }
      const lost = (): Observation => {
        latest = null
        result = null
        if (baseline) insights.add(stepIndex, step, frame.at, 'lost')
        return { ...base, classification: 'unobservable' }
      }
      if (personCount !== 1 || !frame.image) {
        hint = personCount > 1 ? 'many-people' : 'no-person'
        smooth(null)
        return lost()
      }
      const screen = smooth(landmarksToScreen(frame.result.landmarks[0], frame.image), frame.at)
      const m = screen ? measure(screen) : null
      if (!m) {
        hint = 'not-visible'
        return lost()
      }
      latest = m
      if (!baseline) {
        baseline = collector.push(m)
        const blocker = collector.blocker()
        hint = blocker === 'none' ? 'steady' : blocker
        result = null
        return { ...base, classification: 'unobservable' }
      }
      result = motion.evaluate(m, step, baseline)
      // FR-R-03 자세 요약: 각도·비율 하나와 교정 안내만 모은다(좌표 아님).
      insights.add(stepIndex, step, frame.at, {
        amount: FORM_AMOUNT[motion.id](m, step, baseline),
        good: result.good,
        cue: result.coach,
      })
      return { ...base, classification: classify(m, step, baseline, result) }
    },
    view(): FormView {
      return {
        phase: !baseline ? 'calibrate' : phase === 'waiting-return' ? 'return' : 'hold',
        calibration: baseline ? 1 : collector.progress(),
        hint,
        result,
        step: stepOf(stepIndex),
      }
    },
    current: () => ({ m: latest, b: baseline, result }),
    /** 이번 스트레칭의 자세 요약. 측정한 것이 없으면 null */
    insights: () => insights.summary(),
    recalibrate() {
      baseline = null
      result = null
      hint = 'steady'
      collector.reset()
    },
    /** 새 카메라 세대: 부드럽게 하기만 새로 시작하고, 기준은 그대로 둔다 */
    restartTracking() {
      smooth = createSmoother()
      latest = null
      result = null
    },
  }
}

/** 시범 반복: 1.2초 가기, 1.6초 머물기, 1초 돌아오기, 0.6초 쉬기 */
const ss = (x: number) => x * x * (3 - 2 * x)
export function demoAmount(ms: number) {
  const t = (ms / 1000) % 4.4
  return t < 1.2 ? ss(t / 1.2) : t < 2.8 ? 1 : t < 3.8 ? 1 - ss((t - 2.8) / 1.0) : 0
}

function highlightOf(r: FormResult | null): Highlight {
  if (!r) return {}
  const side = (k: 'left' | 'right'): Tone =>
    r.armSide === k || r.armSide === 'both' ? r.arm : (r.otherArm ?? 'idle')
  return {
    head: r.head,
    shoulders: r.shoulders,
    armScreenLeft: side('left'),
    armScreenRight: side('right'),
  }
}

export function createFormPlayback(
  input: PlaybackInput,
  options: Readonly<{
    /** 세트 수를 적용한 동작. 단계 ID가 세션 계획과 같아야 프레임이 세어진다 (FR-S-02) */
    motion: FormMotion
    camera(context: ResourceContext): Promise<HTMLCanvasElement>
    stage(context: ResourceContext): Promise<HTMLCanvasElement>
    session(): Readonly<{ getSnapshot(): SessionSnapshot }> | null
    onView(view: FormView): void
    /** 카메라 창이 무대 왼쪽을 가리는 비율(0~0.6). 무대가 그만큼 비켜 맞춘다 */
    cover?(): number
  }>,
) {
  const motion = options.motion
  const observer = createFormObserver(motion)
  let video: HTMLVideoElement | null = null
  let latest: CoachingState | undefined
  let closed = false
  let lastKey = ''
  const bridge = createOwnedPlaybackResources({
    async camera(context) {
      const element = document.createElement('video')
      element.muted = true
      element.playsInline = true
      try {
        const stream = await openCamera(element, context.signal)
        video = element
        return {
          video: element,
          stream,
          dispose: () => {
            try {
              closeCamera(element, stream)
            } finally {
              if (video === element) video = null
              element.remove()
            }
          },
        }
      } catch (error) {
        element.remove()
        if (error instanceof ResourceCleanupError) throw error
        throw new Error('Camera unavailable')
      }
    },
    // 느린 노트북에서도 응답 제한 안에 들도록 가벼운 모델만 쓴다. 얼굴·손 추적은 필요 없다.
    inference: (context) =>
      createWorkerPoseInference(context, {
        model: 'lite',
        face: false,
        hands: false,
        matrixLayout: 'column-major',
      }),
    async avatars(context) {
      const stageCanvas = await options.stage(context)
      const cameraCanvas = await options.camera(context)
      context.signal.throwIfAborted()
      const stage: MannequinStage = createMannequinStage(stageCanvas, {
        mode: 'pair',
        figure: readFigure(),
      })
      const paint = cameraCanvas.getContext('2d')
      observer.restartTracking()
      let demoFrom = performance.now()
      let shownStep = -1
      let shownStatus: CoachingState['status'] | null = null
      let shownCover = -1
      return {
        observe(frame: PoseRigFrame) {
          const snapshot = options.session()?.getSnapshot()
          if (!snapshot || frame.generation !== context.generation) return false
          const observation = observer.observe(frame, snapshot.state)
          if (observation) input.observe(observation)
          return true
        },
        render(now: number) {
          const snapshot = input.tick() ?? options.session()?.getSnapshot() ?? null
          const state = snapshot?.state
          const stepIndex = Math.min(state?.stepIndex ?? 0, motion.steps.length - 1)
          if (stepIndex !== shownStep) {
            if (shownStep >= 0) stage.celebrate()
            shownStep = stepIndex
            demoFrom = now
          }
          if (state && state.status !== shownStatus) {
            if (state.status === 'ended' && state.result?.outcome === 'completed') stage.celebrate()
            shownStatus = state.status
          }
          const cover = options.cover?.() ?? 0
          if (cover !== shownCover) {
            shownCover = cover
            stage.setLeftCover(cover)
          }
          const step = motion.steps[stepIndex]
          stage.setDemo(motion.demo(demoAmount(now - demoFrom), step))
          const { m, b, result } = observer.current()
          stage.setMe(m && b ? toCameraView(m, b) : REST_VIEW)
          stage.highlight(highlightOf(result))
          stage.render()
          const view = observer.view()
          if (paint) drawCamera(paint, cameraCanvas, view, now)
          const key = `${view.phase}:${view.hint}:${Math.round(view.calibration * 10)}:${view.step.id}:${view.result?.coach.main ?? ''}:${view.result?.checks.join() ?? ''}:${view.result?.values.join() ?? ''}`
          if (key !== lastKey) {
            lastKey = key
            options.onView(view)
          }
          return m
            ? ({ status: 'tracking', tracked: 9, total: 9 } as const)
            : ({ status: 'untracked', tracked: 0, total: 9 } as const)
        },
        dispose() {
          stage.dispose()
        },
      }
    },
    source: (context, camera, inference) =>
      createVideoPoseSource(context, {
        video: camera.video,
        stream: camera.stream,
        detect: inference.detect,
        // NFR-01 실측(2026-12-02): 추론하는 동안 다음 카메라 프레임을 미리 받아 둔다(15.7fps 원인 해소).
        prefetch: true,
      }),
    // NFR-01 실측(2026-12-02, MacBook M4): 화면 갱신마다 한 번 읽으면 카메라 30fps 중 절반만 써서
    // 14.8fps였다(목표 15fps). 결과가 오면 바로 다음 카메라 프레임을 읽는다. 판정은 시간 기준이라 그대로다.
    continuous: true,
    scheduler: {
      request: (tick) => requestAnimationFrame(() => tick(performance.now())),
      cancel: (handle) => cancelAnimationFrame(handle),
    },
    render() {},
    onFailure: input.onFailure,
  })

  function showVideo(element: HTMLVideoElement, canvas: HTMLCanvasElement) {
    Object.assign(element.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      transform: 'scaleX(-1)',
      pointerEvents: 'none',
    })
    element.setAttribute('aria-hidden', 'true')
    canvas.parentElement?.insertBefore(element, canvas)
  }

  function drawCamera(
    paint: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    view: FormView,
    now: number,
  ) {
    const source = video
    if (!source) return
    // 사용자 보고(2026-12-02) "캠이 렉 걸린다": 영상을 3D와 같은 루프에서 캔버스에 다시 그리면
    // 3D가 느릴 때 카메라도 끊긴다. 영상은 브라우저가 <video>로 직접 재생하고 캔버스에는 안내선만.
    // 카메라와 무대가 준비되는 순서가 정해져 있지 않으므로 그릴 때마다 붙어 있는지 확인한다.
    if (canvas.parentElement && source.parentElement !== canvas.parentElement)
      showVideo(source, canvas)
    if (!source.videoWidth || !source.videoHeight) return
    if (canvas.width !== source.videoWidth) canvas.width = source.videoWidth
    if (canvas.height !== source.videoHeight) canvas.height = source.videoHeight
    // 영상은 아래 <video>가 보여 준다(거울). 여기서는 지난 안내선만 지운다.
    paint.clearRect(0, 0, canvas.width, canvas.height)
    const { m, b, result } = observer.current()
    if (!m || !b || !result || view.phase === 'calibrate') return
    drawOverlay(paint, {
      m,
      b,
      motion,
      step: view.step,
      result,
      guide: view.phase === 'hold' && !result.good,
      now,
    })
  }

  return Object.freeze({
    ports: bridge.ports,
    start: bridge.start,
    /** 기준 자세를 다시 잰다 */
    align: () => {
      if (closed) return false
      observer.recalibrate()
      return true
    },
    synchronize(state: CoachingState) {
      if (closed || options.session()?.getSnapshot().state !== state) return false
      latest = state
      return latest === state
    },
    async close() {
      closed = true
      await bridge.close()
    },
    /** FR-R-03: 이번 스트레칭의 자세 요약(닫은 뒤에도 읽을 수 있다) */
    insights: () => observer.insights(),
  })
}
