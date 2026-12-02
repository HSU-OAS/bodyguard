// FR-M-02·FR-M-07 거울 화면 관절 점 → 자세 측정값. 순수 계산(ADR-0012).
// 코·귀·어깨 중 하나라도 흐리면 측정하지 않는다(P3: 애매하면 통과시키지 않음).
import { FORM_THRESHOLDS } from '../../posture/thresholds'
import type { Arm, Baseline, JointIndex, Measure, ScreenFrame, ScreenPoint } from './types'

type Xy = { x: number; y: number }

const CORE = [0, 7, 8, 11, 12] as const
const ARMS = [13, 14, 15, 16] as const
const PAIRS = [
  [7, 8],
  [11, 12],
  [13, 14],
  [15, 16],
] as const

export const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180
const deg = (r: number) => (r * 180) / Math.PI
const mid = (a: Xy, b: Xy) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const dist = (a: Xy, b: Xy) => Math.hypot(a.x - b.x, a.y - b.y)
/** from→to가 화면 왼쪽을 향할 때 0, 그 끝이 아래로 내려가면 + */
const leftAngle = (from: Xy, to: Xy) => deg(Math.atan2(to.y - from.y, -(to.x - from.x)))
const angleBetween = (a: Xy, b: Xy) => {
  const c = (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y))
  return deg(Math.acos(Math.max(-1, Math.min(1, c))))
}

/**
 * MediaPipe가 몸 방향을 반대로 읽으면 왼쪽·오른쪽 라벨이 한꺼번에 뒤집힌다.
 * 정면 거울 화면에서 사용자 왼쪽 어깨(11)는 늘 화면 왼쪽에 있으므로, 반대면 라벨을 되돌린다.
 */
function unflip(f: ScreenFrame): ScreenFrame {
  const l = f[11]
  const r = f[12]
  if (!l || !r || l.x <= r.x) return f
  const out: ScreenFrame = { ...f }
  for (const [a, b] of PAIRS) {
    out[a] = f[b]
    out[b] = f[a]
  }
  return out
}

export function measure(
  frame: ScreenFrame,
  minVisibility: number = FORM_THRESHOLDS.minimumVisibility,
): Measure | null {
  for (const i of CORE) {
    const q = frame[i]
    if (!q || !(q.v >= minVisibility)) return null
  }
  const f = unflip(frame)
  const s = f as Required<Pick<ScreenFrame, 0 | 7 | 8 | 11 | 12>> & ScreenFrame
  const sx = s[11].x - s[12].x
  const sy = s[11].y - s[12].y
  const w = Math.hypot(sx, sy)
  if (!(w > 0)) return null
  const neck = mid(s[11], s[12])
  const head = mid(s[7], s[8])
  let up = { x: -sy / w, y: sx / w }
  if (up.x * (head.x - neck.x) + up.y * (head.y - neck.y) < 0) up = { x: -up.x, y: -up.y }
  const toward = (p: Xy) => {
    const d = dist(p, neck)
    return { x: (p.x - neck.x) / d, y: (p.y - neck.y) / d }
  }
  const shoulderDeg = leftAngle(s[12], s[11])
  const arm = (si: 11 | 12, ei: 13 | 14, wi: 15 | 16): Arm | null => {
    const a = s[si]
    const e = f[ei]
    const wr = f[wi]
    const ok = (p: ScreenPoint | undefined): p is ScreenPoint =>
      !!p && p.v >= FORM_THRESHOLDS.armVisibility
    if (!ok(e) || !ok(wr)) return null
    return {
      s: a,
      e,
      w: wr,
      length: dist(a, e) + dist(e, wr),
      upDeg: angleBetween({ x: e.x - a.x, y: e.y - a.y }, up),
      elbowDeg: angleBetween({ x: a.x - e.x, y: a.y - e.y }, { x: wr.x - e.x, y: wr.y - e.y }),
    }
  }
  // 화면 밖 관절도 MediaPipe가 낮은 가시성으로 위치를 지어낸다. 그런 팔 점은 아바타에 넘기지 않는다(P3).
  const points: ScreenFrame = {}
  for (const i of CORE) points[i] = s[i]
  for (const i of ARMS) {
    const q = f[i]
    if (q && q.v >= FORM_THRESHOLDS.armVisibility) points[i] = q
  }
  return {
    w,
    points,
    neck,
    head,
    up,
    side: { left: toward(s[11]), right: toward(s[12]) },
    shoulderDeg,
    tiltDeg: wrapDeg(leftAngle(s[8], s[7]) - shoulderDeg),
    earSpan: dist(s[7], s[8]),
    gap: { left: (s[11].y - head.y) / w, right: (s[12].y - head.y) / w },
    arms: { left: arm(11, 13, 15), right: arm(12, 14, 16) },
  }
}

/** 기준 대비 몸통(어깨선) 기울기. 사용자 왼쪽 + */
export const leanDeg = (m: Measure, b: Baseline) => wrapDeg(m.shoulderDeg - b.shoulderDeg)
/** 기준 대비 어깨를 올린 양(어깨 폭 비율) */
export const riseOf = (m: Measure, b: Baseline) => ({
  left: b.gap.left - m.gap.left,
  right: b.gap.right - m.gap.right,
})

/** 판정 기준을 맞춘 추론 간격(약 15fps). 시간을 주면 이 간격 기준의 k를 흐른 시간에 맞게 바꾼다 */
export const SMOOTH_REF_MS = 1000 / 15

/** 지수 이동 평균. 사라진 팔 점은 버리고, 측정이 끊기면 처음부터 다시 시작한다.
 * NFR-01 실측(2026-12-02): 추론이 15→30fps로 빨라져도 같은 시간에 같은 만큼만 따라가도록
 * 시각(ms)을 주면 k를 1-(1-k)^(경과/66.7ms)로 바꾼다. 시각이 없으면 예전처럼 프레임마다 k다. */
export function createSmoother(
  k = 0.45,
): (f: ScreenFrame | null, at?: number) => ScreenFrame | null {
  let last: ScreenFrame | null = null
  let lastAt: number | null = null
  return (f, at) => {
    if (!f) {
      last = null
      lastAt = null
      return null
    }
    const dt = at !== undefined && lastAt !== null ? Math.min(500, Math.max(0, at - lastAt)) : null
    if (at !== undefined) lastAt = at
    const share = dt === null ? k : 1 - (1 - k) ** (dt / SMOOTH_REF_MS)
    const next: ScreenFrame = {}
    for (const key of Object.keys(f)) {
      const i = Number(key) as JointIndex
      const raw = f[i]
      if (!raw) continue
      const old = last?.[i]
      next[i] = old
        ? { x: old.x + (raw.x - old.x) * share, y: old.y + (raw.y - old.y) * share, v: raw.v }
        : { ...raw }
    }
    last = next
    return next
  }
}
