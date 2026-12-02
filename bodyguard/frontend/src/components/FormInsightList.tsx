// FR-R-03 결과 카드의 자세 요약. 측정값만 보여 주고 판정·진단하지 않는다.
import type { FormSummary } from '../stretch/form/insights'
import { formAdvice } from '../stretch/form/tips'
import { AdviceList } from './AdviceList'
import './FormInsightList.css'

const num = (v: number, unit: '°' | '%') => `${Math.round(v)}${unit}`
const sec = (ms: number) => `${Math.max(1, Math.round(ms / 1000))}초`

export function FormInsightList({ summary }: { summary: FormSummary | null }) {
  if (!summary) return null
  return (
    <section className="form-insights" aria-labelledby="form-insights-title">
      <h3 id="form-insights-title">
        자세 요약 <small>검증 중인 측정값</small>
      </h3>
      <ul>
        {summary.steps.map((s) => (
          <li key={s.label}>
            <span>{s.label}</span>
            <b>
              최대 {num(s.peak, s.unit)}
              <small> / 목표 {num(s.goal, s.unit)} 이상</small>
            </b>
            {s.wobble !== null && <em>유지 중 흔들림 ±{num(s.wobble, s.unit)}</em>}
          </li>
        ))}
      </ul>
      {summary.cues.length > 0 && (
        <p className="form-insights-cues">
          자주 나온 안내:{' '}
          {summary.cues
            .slice(0, 2)
            .map((c) => `"${c.text}" ${sec(c.ms)}`)
            .join(', ')}
        </p>
      )}
      <AdviceList advice={formAdvice([], summary.cues, () => '')} />
    </section>
  )
}
