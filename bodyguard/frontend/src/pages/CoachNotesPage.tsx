// FR-21 AI 코치: 최근 14일 저장 기록을 쉬운 말로 정리한다. 판정·추천·진단은 하지 않는다.
import { useMemo, useRef } from 'react'
import { Link } from 'react-router'
import { explainRecent } from '../api/explain'
import type { RecordBinding } from '../api/recordBinding'
import { useAuth } from '../auth'
import { AiSummary } from '../components/AiSummary'
import './ChangesPage.css'

export function CoachNotesPage() {
  const auth = useAuth().state
  const account = useRef(auth)
  account.current = auth
  const binding = useMemo<RecordBinding | null>(
    () =>
      auth.status === 'ready'
        ? {
            authority: auth,
            readAuthority: () => (account.current.status === 'ready' ? account.current : null),
          }
        : null,
    [auth],
  )

  return (
    <section className="changes" aria-labelledby="coach-notes-title">
      <p className="eyebrow">AI COACH</p>
      <h1 id="coach-notes-title">AI 코치</h1>
      <p className="muted">
        최근 14일 동안 저장한 스트레칭 기록과 자세 요약을 정리하고, 자주 나온 안내에 맞춰 다음에 해
        볼 것을 알려 드려요. 기록에 있는 숫자만 쓰며, 몸 상태를 진단하지 않아요.
      </p>
      <div className="changes-card">
        {binding ? (
          <AiSummary
            reloadKey={binding.authority.user.id}
            load={(signal) => explainRecent(signal, binding)}
          />
        ) : null}
      </div>
      <p className="changes-links">
        <Link to="/changes">날짜별 변화 보기</Link>
        <Link to="/records">스트레칭 기록 자세히 보기</Link>
        <Link to="/start">홈으로</Link>
      </p>
    </section>
  )
}
