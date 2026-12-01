// FR-R-03 자세 변화(사용자 요청 2026-12-02). 순수 TypeScript(ADR-0012).
// 여러 기록의 자세 요약을 동작·방향별 평균으로 묶는다. 진단하지 않고 측정값만 말한다.
import type { FormSummary } from './insights'

export type FormRecord = { motionId: string; endedAt: string; form: FormSummary }

export type SideTrend = {
  side: string
  unit: '°' | '%'
  goal: number
  /** 기록마다의 최대 도달을 평균 */
  peakAvg: number
  /** 목표 이상 도달한 기록 비율 */
  reachedShare: number
  /** 유지 중 흔들림 평균 (유지한 기록만) */
  wobbleAvg: number | null
  count: number
}

export type MotionTrend = {
  motionId: string
  records: number
  sides: SideTrend[]
  /** 좌우가 있는 동작의 평균 차이(같은 단위) */
  gap: number | null
}

export type CueTrend = { text: string; ms: number; records: number }

const round1 = (v: number) => Math.round(v * 10) / 10
/** 몸으로 불가능한 최대값(기록 ID별). 예전에 저장된 튄 값(예: 목 170°)을 평균에 넣지 않는다 */
export const PEAK_LIMIT: Readonly<Record<string, number>> = {
  'neck-side': 70,
  'lateral-trunk': 70,
  'arm-overhead': 200,
  'overhead-clasp': 200,
  'shoulder-shrug': 400,
  'cross-body-shoulder': 400,
}
/** "1세트 왼쪽" → "왼쪽", "2세트" → "전체" */
export const sideOfLabel = (label: string) => label.replace(/^\d+세트\s*/, '').trim() || '전체'

export function formTrends(records: FormRecord[]): { motions: MotionTrend[]; cues: CueTrend[] } {
  const byMotion = new Map<string, FormRecord[]>()
  for (const r of records) byMotion.set(r.motionId, [...(byMotion.get(r.motionId) ?? []), r])

  const motions: MotionTrend[] = [...byMotion.entries()].map(([motionId, rs]) => {
    // 한 기록 안에서 같은 방향(세트 반복)은 최대값 하나로 본다.
    const perSide = new Map<
      string,
      { unit: '°' | '%'; goal: number; peaks: number[]; reached: number; wobbles: number[] }
    >()
    for (const r of rs) {
      const best = new Map<string, FormSummary['steps'][number]>()
      for (const s of r.form.steps) {
        if (s.peak > (PEAK_LIMIT[r.motionId] ?? Number.POSITIVE_INFINITY)) continue
        const side = sideOfLabel(s.label)
        const prev = best.get(side)
        if (!prev || s.peak > prev.peak) best.set(side, s)
      }
      for (const [side, s] of best) {
        const acc = perSide.get(side) ?? {
          unit: s.unit,
          goal: s.goal,
          peaks: [],
          reached: 0,
          wobbles: [],
        }
        acc.peaks.push(s.peak)
        if (s.peak >= s.goal) acc.reached++
        if (s.wobble !== null) acc.wobbles.push(s.wobble)
        perSide.set(side, acc)
      }
    }
    const sides: SideTrend[] = [...perSide.entries()]
      .sort(([a], [b]) => order(a) - order(b))
      .map(([side, a]) => ({
        side,
        unit: a.unit,
        goal: a.goal,
        peakAvg: round1(a.peaks.reduce((x, y) => x + y, 0) / a.peaks.length),
        reachedShare: round1(a.reached / a.peaks.length),
        wobbleAvg: a.wobbles.length
          ? round1(a.wobbles.reduce((x, y) => x + y, 0) / a.wobbles.length)
          : null,
        count: a.peaks.length,
      }))
    const l = sides.find((s) => /왼/.test(s.side))
    const r = sides.find((s) => /오른/.test(s.side))
    return {
      motionId,
      records: rs.length,
      sides,
      gap: l && r && l.unit === r.unit ? round1(Math.abs(l.peakAvg - r.peakAvg)) : null,
    }
  })

  const cueMap = new Map<string, { ms: number; records: number }>()
  for (const r of records)
    for (const c of r.form.cues) {
      const acc = cueMap.get(c.text) ?? { ms: 0, records: 0 }
      cueMap.set(c.text, { ms: acc.ms + c.ms, records: acc.records + 1 })
    }
  const cues = [...cueMap.entries()]
    .map(([text, v]) => ({ text, ...v }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 3)

  return { motions: motions.sort((a, b) => b.records - a.records), cues }
}

function order(side: string) {
  return /왼/.test(side) ? 0 : /오른/.test(side) ? 1 : 2
}
