// FR-M-03 기준선 보정: 정면을 보고 팔을 내린 채 가만히 있는 프레임을 모아 사용자 기준을 만든다.
// 흔들리면 처음부터 다시 센다. 어깨선 각도는 원형 평균(±180° 근처 라벨 뒤집힘 대비).
import { FORM_THRESHOLDS } from '../../posture/thresholds'
import type { Baseline, Measure, SegmentLengths } from './types'

type Sample = {
  shoulderDeg: number
  gap: { left: number; right: number }
  len: { left: SegmentLengths | null; right: SegmentLengths | null }
}

const rad = (d: number) => (d * Math.PI) / 180
const hyp = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y)

export function createBaselineCollector(frames: number = FORM_THRESHOLDS.baselineFrames) {
  let samples: Sample[] = []
  // 마지막 프레임이 세어지지 않은 이유. 화면 안내에 쓴다(사용자 보고 2026-12-01: 기준 맞추기에서 멈춤).
  let lastBlocker: 'none' | 'head' | 'arms' = 'none'
  const blockerOf = (m: Measure): 'none' | 'head' | 'arms' =>
    Math.abs(m.tiltDeg) >= FORM_THRESHOLDS.neutralDeg
      ? 'head'
      : [m.arms.left, m.arms.right].every((a) => !a || a.upDeg >= FORM_THRESHOLDS.armDownDeg)
        ? 'none'
        : 'arms'
  const seg = (a: Measure['arms']['left']): SegmentLengths | null =>
    a ? { upper: hyp(a.s, a.e), lower: hyp(a.e, a.w) } : null
  const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length
  const lengths = (side: 'left' | 'right'): SegmentLengths | null => {
    const xs = samples.map((s) => s.len[side]).filter((x): x is SegmentLengths => !!x)
    return xs.length
      ? { upper: mean(xs.map((x) => x.upper)), lower: mean(xs.map((x) => x.lower)) }
      : null
  }
  return {
    push(m: Measure): Baseline | null {
      lastBlocker = blockerOf(m)
      if (lastBlocker !== 'none') {
        samples = []
        return null
      }
      samples.push({
        shoulderDeg: m.shoulderDeg,
        gap: m.gap,
        len: { left: seg(m.arms.left), right: seg(m.arms.right) },
      })
      if (samples.length < frames) return null
      const sin = mean(samples.map((s) => Math.sin(rad(s.shoulderDeg))))
      const cos = mean(samples.map((s) => Math.cos(rad(s.shoulderDeg))))
      const b: Baseline = {
        shoulderDeg: (Math.atan2(sin, cos) * 180) / Math.PI,
        gap: {
          left: mean(samples.map((s) => s.gap.left)),
          right: mean(samples.map((s) => s.gap.right)),
        },
        len: { left: lengths('left'), right: lengths('right') },
      }
      samples = []
      return b
    },
    reset() {
      samples = []
      lastBlocker = 'none'
    },
    blocker() {
      return lastBlocker
    },
    progress() {
      return Math.min(1, samples.length / frames)
    },
  }
}
