// FR-A-03·FR-S-03 아바타 포즈 입력. 순수 계산만 한다(DOM·Three 없음).
// 화면 공간, 라디안. 각도 0 = 화면 오른쪽, 반시계 방향 +. L/R = 화면 쪽.
// Z(0~0.95)는 그 마디가 화면 쪽(보는 사람 쪽)으로 나온 정도다.

const D = Math.PI / 180

export type ArmPose = { upper: number; lower: number; upperZ: number; lowerZ: number }

export type FormPose = {
  torso: number
  /** 머리의 화면 절대 기울기 */
  head: number
  riseL: number
  riseR: number
  armL: ArmPose
  armR: ArmPose
}

export type DemoPoseInput = {
  /** 도 */
  torso?: number
  /** 도, 화면 절대값. 없으면 torso를 따른다 */
  head?: number
  /** 라디안, 양쪽 어깨를 같이 올리는 양 */
  shrug?: number
  armL?: number | Partial<ArmPose>
  armR?: number | Partial<ArmPose>
}

type Point = { x: number; y: number }
type SegLengths = { upper: number; lower: number }

export type CameraView = {
  tiltDeg: number
  leanDeg: number
  rise: { left: number; right: number } | null
  /** 거울 화면 픽셀 좌표(y 아래). 11·13·15 = 화면 왼쪽 어깨·팔꿈치·손목, 12·14·16 = 화면 오른쪽 */
  points: Partial<Record<11 | 12 | 13 | 14 | 15 | 16, Point>>
  lengths: { left?: SegLengths | null; right?: SegLengths | null } | null
}

/** 휴식 팔 각도. 몸에서 살짝 떨어져 내려간 자세 */
export const ARM_REST = {
  L: { upper: -108 * D, lower: -114 * D, upperZ: 0, lowerZ: 0 },
  R: { upper: -72 * D, lower: -66 * D, upperZ: 0, lowerZ: 0 },
} as const satisfies Record<'L' | 'R', ArmPose>

const fullArm = (a: number | Partial<ArmPose> | undefined, side: 'L' | 'R'): ArmPose => {
  if (a === undefined) return { ...ARM_REST[side] }
  if (typeof a === 'number') return { upper: a, lower: a, upperZ: 0, lowerZ: 0 }
  const rest = ARM_REST[side]
  return {
    upper: a.upper ?? rest.upper,
    lower: a.lower ?? a.upper ?? rest.lower,
    upperZ: a.upperZ ?? 0,
    lowerZ: a.lowerZ ?? 0,
  }
}

export function demoPose(p: DemoPoseInput): FormPose {
  return {
    torso: (p.torso ?? 0) * D,
    head: (p.head ?? p.torso ?? 0) * D,
    riseL: p.shrug ?? 0,
    riseR: p.shrug ?? 0,
    armL: fullArm(p.armL, 'L'),
    armR: fullArm(p.armR, 'R'),
  }
}

/** 카메라 점은 y가 아래로 늘어나므로 부호를 뒤집는다 */
const segAngle = (a: Point, b: Point) => Math.atan2(-(b.y - a.y), b.x - a.x)
/** 기준 길이보다 짧게 보이면 화면 쪽으로 뻗은 것으로 본다 */
const depth = (len: number, full: number | undefined) =>
  full && len < full * 0.92 ? Math.sqrt(Math.max(0, 1 - (len / full) ** 2)) : 0

const SHOULDER_RISE_GAIN = 1.6

export function cameraPose(v: CameraView): FormPose {
  const s = v.points
  const arm = (
    sh: 11 | 12,
    el: 13 | 14,
    wr: 15 | 16,
    full: SegLengths | null | undefined,
    side: 'L' | 'R',
  ): ArmPose => {
    const a = s[sh]
    const b = s[el]
    const c = s[wr]
    if (!a || !b || !c) return { ...ARM_REST[side] }
    return {
      upper: segAngle(a, b),
      lower: segAngle(b, c),
      upperZ: depth(Math.hypot(b.x - a.x, b.y - a.y), full?.upper),
      lowerZ: depth(Math.hypot(c.x - b.x, c.y - b.y), full?.lower),
    }
  }
  const torso = v.leanDeg * D
  return {
    torso,
    head: torso + v.tiltDeg * D,
    riseL: Math.max(0, v.rise?.left ?? 0) * SHOULDER_RISE_GAIN,
    riseR: Math.max(0, v.rise?.right ?? 0) * SHOULDER_RISE_GAIN,
    armL: arm(11, 13, 15, v.lengths?.left, 'L'),
    armR: arm(12, 14, 16, v.lengths?.right, 'R'),
  }
}
