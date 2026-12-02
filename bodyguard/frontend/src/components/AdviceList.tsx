// 사용자 요청(2026-12-02): 자주 보인 모습과 다음에 해 볼 것. 정해 둔 문장만 보여 준다(진단 아님).
import type { Advice } from '../stretch/form/tips'
import './AdviceList.css'

export function AdviceList({ advice }: { advice: readonly Advice[] }) {
  if (!advice.length) return null
  return (
    <section className="advice-list" aria-label="이렇게 해 보세요">
      <strong>이렇게 해 보세요</strong>
      <ul>
        {advice.map((a) => (
          <li key={a.seen}>
            <span>{a.seen}</span>
            <b>{a.tip}</b>
          </li>
        ))}
      </ul>
    </section>
  )
}
