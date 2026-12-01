// FR-S-01·FR-S-02 스트레칭 자세 판정 타입. 순수 TypeScript(ADR-0012).
// 좌표는 거울 화면 픽셀(y 아래). left/right = 화면 쪽 = 거울 속 사용자의 같은 쪽.
import type { DemoPoseInput } from '../../avatar/formPose'

export type FormMotionId = 'neck' | 'shrug' | 'overhead' | 'side' | 'cross' | 'clasp'

export type ScreenPoint = { x: number; y: number; v: number }
export type JointIndex = 0 | 7 | 8 | 11 | 12 | 13 | 14 | 15 | 16
export type ScreenFrame = Partial<Record<JointIndex, ScreenPoint>>

type Xy = { x: number; y: number }

export type Arm = {
  s: ScreenPoint
  e: ScreenPoint
  w: ScreenPoint
  length: number
  /** 몸의 위 방향과 위팔 사이 각. 0 = 곧장 위, 180 = 곧장 아래 */
  upDeg: number
  /** 팔꿈치 안쪽 각. 180 = 쭉 편 팔 */
  elbowDeg: number
}

export type Measure = {
  /** 어깨 폭(px) */
  w: number
  /** 측정에 쓴 (부드럽게 한) 관절 점 */
  points: ScreenFrame
  neck: Xy
  head: Xy
  /** 어깨선에 수직이고 머리 쪽을 향하는 단위 벡터 */
  up: Xy
  side: { left: Xy; right: Xy }
  /** 어깨선 기울기(사용자 왼쪽이 내려가면 +) */
  shoulderDeg: number
  /** 어깨선 대비 머리 기울기(사용자 왼쪽 +) */
  tiltDeg: number
  earSpan: number
  /** 머리 높이에서 어깨까지 거리 / 어깨 폭. 어깨를 올리면 줄어든다 */
  gap: { left: number; right: number }
  arms: { left: Arm | null; right: Arm | null }
}

export type SegmentLengths = { upper: number; lower: number }

export type Baseline = {
  shoulderDeg: number
  gap: { left: number; right: number }
  len: { left: SegmentLengths | null; right: SegmentLengths | null }
}

export type Check = '' | 'ok' | 'warn' | 'bad'
export type Tone = 'idle' | 'ok' | 'warn' | 'bad'

export type FormResult = {
  good: boolean
  checks: [Check, Check, Check]
  values: [string, string, string]
  coach: { kind: 'ok' | 'warn' | 'bad'; main: string; sub: string }
  head: Tone
  shoulders: Tone
  arm: Tone
  armSide: 'left' | 'right' | 'both'
  otherArm: Tone | null
}

export type FormStep = { id: string; label: string; demo: string }

/** FR-R-03 자세 요약: 단계에서 얼마나 도달했는지 (검증 중인 측정값) */
export type Amount = {
  value: number
  unit: '°' | '%'
  goal: number
  label: string
  /** 몸으로 불가능한 값의 경계. 넘으면 인식이 튄 것으로 보고 버린다 */
  limit?: number
}

export type FormMotion = {
  id: FormMotionId
  title: string
  /** 화면에 몸을 어떻게 보이게 할지 */
  frame: string
  tip: string
  steps: FormStep[]
  checks: [string, string, string]
  evaluate(m: Measure, step: FormStep, b: Baseline): FormResult
  /** 유지 뒤 시작 자세로 돌아왔는지 */
  returned(m: Measure, step: FormStep, b: Baseline): boolean
  /** f: 0 = 휴식, 1 = 목표 자세 */
  demo(f: number, step: FormStep): DemoPoseInput
}
