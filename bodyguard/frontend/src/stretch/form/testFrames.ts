// 테스트 전용: 거울 화면 좌표(y 아래)의 관절 점을 만든다. 어깨 폭 200px, 목 중심 (400, 420).
// 각도는 화면 기준(0 = 오른쪽, 반시계 +, 도). 사용자 왼쪽 = 화면 왼쪽(거울).
import type { ScreenFrame, ScreenPoint } from './types'

type ArmSpec = number | { upper: number; lower: number }
type Xy = { x: number; y: number }

export type FrameSpec = {
  /** 목 기울기(사용자 왼쪽 +) */
  tilt?: number
  /** 몸통(어깨선) 기울기(사용자 왼쪽 +) */
  lean?: number
  /** 어깨를 올린 양(어깨 폭 비율). 숫자면 양쪽 같이 */
  shrug?: number | { left: number; right: number }
  armL?: ArmSpec
  armR?: ArmSpec
  /** 팔 점을 직접 지정(13–16) */
  at?: Partial<Record<13 | 14 | 15 | 16, Xy>>
  hideArms?: boolean
  /** MediaPipe가 좌우 라벨을 모두 뒤집은 프레임 */
  flipLabels?: boolean
  /** 이 관절들의 visibility를 0.3으로 */
  faint?: (keyof ScreenFrame)[]
}

export const SHOULDER_WIDTH = 200
export const NECK = { x: 400, y: 420 }
const UPPER = 120
const LOWER = 110
const rad = (d: number) => (d * Math.PI) / 180
const pt = (x: number, y: number): ScreenPoint => ({ x, y, v: 0.95 })
/** 화면 각도(y 위)를 y 아래 좌표 방향으로 */
const dir = (deg: number) => ({ x: Math.cos(rad(deg)), y: -Math.sin(rad(deg)) })

export function screenFrame(p: FrameSpec = {}): ScreenFrame {
  const lean = p.lean ?? 0
  const head = lean + (p.tilt ?? 0)
  const rise =
    typeof p.shrug === 'number'
      ? { left: p.shrug, right: p.shrug }
      : (p.shrug ?? { left: 0, right: 0 })
  const half = SHOULDER_WIDTH / 2
  const across = dir(180 + lean) // 목 → 화면 왼쪽 어깨
  const s11 = pt(NECK.x + across.x * half, NECK.y + across.y * half - rise.left * SHOULDER_WIDTH)
  const s12 = pt(NECK.x - across.x * half, NECK.y - across.y * half - rise.right * SHOULDER_WIDTH)
  const up = dir(90 + head)
  const hc = { x: NECK.x + up.x * 150, y: NECK.y + up.y * 150 }
  const ear = dir(180 + head)
  const f: ScreenFrame = {
    0: pt(hc.x - up.x * 10, hc.y - up.y * 10),
    7: pt(hc.x + ear.x * 60, hc.y + ear.y * 60),
    8: pt(hc.x - ear.x * 60, hc.y - ear.y * 60),
    11: s11,
    12: s12,
  }
  if (!p.hideArms) {
    const arm = (s: ScreenPoint, a: ArmSpec, e: 13 | 14, w: 15 | 16) => {
      const u = typeof a === 'number' ? a : a.upper
      const l = typeof a === 'number' ? a : a.lower
      const elbow = pt(s.x + dir(u).x * UPPER, s.y + dir(u).y * UPPER)
      f[e] = p.at?.[e] ? pt(p.at[e].x, p.at[e].y) : elbow
      const from = f[e]
      f[w] = p.at?.[w]
        ? pt(p.at[w].x, p.at[w].y)
        : pt(from.x + dir(l).x * LOWER, from.y + dir(l).y * LOWER)
    }
    arm(s11, p.armL ?? -108, 13, 15)
    arm(s12, p.armR ?? -72, 14, 16)
  }
  for (const k of p.faint ?? []) {
    const q = f[k]
    if (q) f[k] = { ...q, v: 0.3 }
  }
  if (!p.flipLabels) return f
  const swapped: ScreenFrame = { ...f }
  for (const [a, b] of [
    [7, 8],
    [11, 12],
    [13, 14],
    [15, 16],
  ] as const) {
    swapped[a] = f[b]
    swapped[b] = f[a]
  }
  return swapped
}
