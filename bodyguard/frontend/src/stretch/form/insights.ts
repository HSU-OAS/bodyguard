// FR-R-03 자세 요약(사용자 요청 2026-12-02). 순수 TypeScript(ADR-0012).
// 한 번의 스트레칭에서 단계별 도달 정도·유지 중 흔들림·교정 안내 시간만 모은다.
// 관절 좌표와 영상은 담지 않는다(ADR-0003). 값은 검증 중인 측정값이다.
import type { Amount, FormStep } from './types'

export type FormSummary = {
  version: 'form-summary-v1'
  steps: {
    label: string
    unit: Amount['unit']
    goal: number
    peak: number
    hold_avg: number | null
    wobble: number | null
    hold_ms: number
  }[]
  cues: { text: string; ms: number }[]
  lost_ratio: number
}

export type InsightSample = {
  amount: Amount | null
  good: boolean
  cue: { kind: 'ok' | 'warn' | 'bad'; main: string } | null
}

/** 카메라가 멈췄다 돌아와도 시간을 부풀리지 않는다 */
const MAX_GAP_MS = 200
const round1 = (v: number) => Math.round(v * 10) / 10

type StepAcc = {
  label: string
  unit: Amount['unit']
  goal: number
  peak: number
  /** 최근 3개 유효 값. 이 중 가장 작은 값만 최대로 인정한다(한 프레임 튐 무시) */
  recent: number[]
  held: number[]
  holdMs: number
}

export function createFormInsights() {
  let steps = new Map<number, StepAcc>()
  let cues = new Map<string, number>()
  let frames = 0
  let lost = 0
  let lastAt: number | null = null

  return {
    add(stepIndex: number, step: FormStep, at: number, sample: InsightSample | 'lost') {
      const dt = lastAt === null ? 0 : Math.min(MAX_GAP_MS, Math.max(0, at - lastAt))
      lastAt = at
      frames++
      if (sample === 'lost') {
        lost++
        return
      }
      if (sample.cue?.kind === 'bad')
        cues.set(sample.cue.main, (cues.get(sample.cue.main) ?? 0) + dt)
      const a = sample.amount
      if (!a || !Number.isFinite(a.value)) return
      // 사용자 보고(2026-12-02): 목 기울기 최대가 170°로 저장됐다. 몸으로 불가능한 값은 버린다.
      if (a.limit !== undefined && a.value > a.limit) return
      let acc = steps.get(stepIndex)
      if (!acc) {
        acc = {
          label: step.label,
          unit: a.unit,
          goal: a.goal,
          peak: 0,
          recent: [],
          held: [],
          holdMs: 0,
        }
        steps.set(stepIndex, acc)
      }
      acc.recent = [...acc.recent.slice(-2), a.value]
      if (acc.recent.length === 3) acc.peak = Math.max(acc.peak, Math.min(...acc.recent))
      if (sample.good) {
        acc.held.push(a.value)
        acc.holdMs += dt
      }
    },
    summary(): FormSummary | null {
      if (!steps.size) return null
      return {
        version: 'form-summary-v1',
        steps: [...steps.entries()]
          .sort(([a], [b]) => a - b)
          .map(([, s]) => {
            const n = s.held.length
            const mean = n ? s.held.reduce((x, y) => x + y, 0) / n : null
            const sd =
              mean === null ? null : Math.sqrt(s.held.reduce((x, y) => x + (y - mean) ** 2, 0) / n)
            return {
              label: s.label,
              unit: s.unit,
              goal: round1(s.goal),
              // 값이 3개가 안 되는 짧은 단계는 그중 가장 작은 값을 쓴다(튐을 키우지 않게).
              peak: round1(s.recent.length < 3 ? Math.min(...s.recent) : s.peak),
              hold_avg: mean === null ? null : round1(mean),
              wobble: sd === null ? null : round1(sd),
              hold_ms: Math.round(s.holdMs),
            }
          }),
        cues: [...cues.entries()]
          .filter(([, ms]) => ms > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([text, ms]) => ({ text, ms: Math.round(ms) })),
        lost_ratio: frames ? Math.round((lost / frames) * 1000) / 1000 : 0,
      }
    },
    reset() {
      steps = new Map()
      cues = new Map()
      frames = 0
      lost = 0
      lastAt = null
    },
  }
}
