// FR-R-03 변화 보기 (사용자 요청 2026-11-29): 최근 14일 동안 날마다 스트레칭한 시간과 횟수.
// 기존 기록 목록 API의 하루 합계(total_count·total_observed_ms)만 쓴다. 진단·효과 판단은 하지 않는다.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { listFormSummaries } from '../api/formSummaries'
import type { RecordBinding } from '../api/recordBinding'
import { dateRange, listRecords, localDay } from '../api/records'
import { useAuth } from '../auth'
import { motionLabel } from '../catalog/motionLabels'
import { AdviceList } from '../components/AdviceList'
import { formAdvice } from '../stretch/form/tips'
import { formTrends } from '../stretch/form/trends'
import './ChangesPage.css'

export const CHANGE_DAYS = 14

export type DayTotal = { day: string; count: number; minutes: number }

/** 오늘을 포함한 최근 n일(오래된 날부터) */
export function recentDays(now: Date, n = CHANGE_DAYS): string[] {
  return Array.from({ length: n }, (_, k) => {
    const d = new Date(now)
    d.setDate(d.getDate() - (n - 1 - k))
    return localDay(d)
  })
}

/** 앞 7일과 뒤 7일의 합을 비교한다 */
export function compareWeeks(days: DayTotal[]) {
  const half = Math.floor(days.length / 2)
  // 소수 더하기 오차("4.8999999999999995분")가 화면에 나오지 않게 0.1분 단위로 맞춘다.
  const tenth = (v: number) => Math.round(v * 10) / 10
  const sum = (part: DayTotal[]) => {
    const total = part.reduce(
      (a, d) => ({ count: a.count + d.count, minutes: a.minutes + d.minutes }),
      { count: 0, minutes: 0 },
    )
    return { count: total.count, minutes: tenth(total.minutes) }
  }
  const before = sum(days.slice(0, half))
  const recent = sum(days.slice(half))
  return {
    before,
    recent,
    minutes: tenth(recent.minutes - before.minutes),
    count: recent.count - before.count,
  }
}

const weekday = (day: string) => '일월화수목금토'[new Date(`${day}T00:00:00`).getDay()]

export function ChangesPage() {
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
  const [days, setDays] = useState<DayTotal[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [trends, setTrends] = useState<ReturnType<typeof formTrends> | null>(null)

  useEffect(() => {
    if (!binding) return
    const controller = new AbortController()
    const since = new Date()
    since.setDate(since.getDate() - CHANGE_DAYS)
    // FR-R-03 자세 변화: 실패해도 날짜별 시간 그래프는 그대로 보여 준다.
    listFormSummaries(since, controller.signal, binding).then(
      (records) => {
        if (!controller.signal.aborted) setTrends(formTrends(records))
      },
      () => {
        if (!controller.signal.aborted) setTrends(null)
      },
    )
    return () => controller.abort()
  }, [binding])

  useEffect(() => {
    if (!binding) return
    const controller = new AbortController()
    const now = new Date()
    setDays(null)
    setFailed(false)
    void Promise.all(
      recentDays(now).map(async (day) => {
        const list = await listRecords(dateRange(day, day, now), 0, controller.signal, binding)
        if (list.total_count == null) throw new Error('No totals')
        return {
          day,
          count: list.total_count,
          minutes: Math.round(((list.total_observed_ms ?? 0) / 60000) * 10) / 10,
        }
      }),
    ).then(
      (values) => {
        if (!controller.signal.aborted) setDays(values)
      },
      () => {
        if (!controller.signal.aborted) setFailed(true)
      },
    )
    return () => controller.abort()
    // attempt: 다시 불러오기
  }, [binding, attempt])

  const max = Math.max(1, ...(days ?? []).map((d) => d.minutes))
  const change = days ? compareWeeks(days) : null
  const empty = days?.every((d) => d.count === 0)

  return (
    <section className="changes" aria-labelledby="changes-title">
      <p className="eyebrow">MY STRETCHING</p>
      <h1 id="changes-title">변화 보기</h1>
      <p className="muted">
        최근 {CHANGE_DAYS}일 동안 날마다 스트레칭한 시간이에요. 기록한 동작 시간만 셉니다.
      </p>

      {failed ? (
        <div className="changes-card" role="alert">
          <p>기록을 불러오지 못했어요.</p>
          <button
            type="button"
            className="button secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            다시 불러오기
          </button>
        </div>
      ) : !days ? (
        <p role="status" className="muted">
          기록을 불러오는 중이에요
        </p>
      ) : (
        <>
          {change && (
            <div className="changes-summary">
              <div className="changes-card">
                <span>최근 7일</span>
                <b>{change.recent.minutes}분</b>
                <small>{change.recent.count}회</small>
              </div>
              <div className="changes-card">
                <span>그 전 7일</span>
                <b>{change.before.minutes}분</b>
                <small>{change.before.count}회</small>
              </div>
              <div className="changes-card">
                <span>달라진 시간</span>
                <b>
                  {change.minutes > 0 ? '+' : ''}
                  {Math.round(change.minutes * 10) / 10}분
                </b>
                <small>
                  {change.count > 0 ? '+' : ''}
                  {change.count}회
                </small>
              </div>
            </div>
          )}
          {empty ? (
            <div className="changes-card">
              <p>아직 이 기간에 저장한 스트레칭 기록이 없어요.</p>
              <Link className="button primary" to="/start">
                스트레칭 하러 가기
              </Link>
            </div>
          ) : (
            <ol className="changes-chart" aria-label="날짜별 스트레칭 시간">
              {days.map((d) => (
                <li key={d.day} aria-label={`${d.day} ${d.minutes}분 ${d.count}회`}>
                  <span className="bar" style={{ height: `${(d.minutes / max) * 100}%` }} />
                  <em>{d.minutes > 0 ? `${d.minutes}분` : ''}</em>
                  <small>
                    {d.day.slice(5).replace('-', '/')}
                    <br />
                    {weekday(d.day)}
                  </small>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
      {trends && (
        <section className="changes-form" aria-labelledby="changes-form-title">
          <h2 id="changes-form-title">
            자세 변화 <small>최근 {CHANGE_DAYS}일 · 검증 중인 측정값</small>
          </h2>
          {trends.motions.length === 0 ? (
            <p className="muted">
              아직 자세 요약이 저장된 기록이 없어요. 스트레칭을 마치고 기록을 저장하면 여기에
              쌓여요.
            </p>
          ) : (
            <div className="changes-form-grid">
              {trends.motions.map((t) => (
                <div className="changes-card" key={t.motionId}>
                  <span>
                    {motionLabel(t.motionId)} · {t.records}회
                  </span>
                  <ul>
                    {t.sides.map((side) => (
                      <li key={side.side}>
                        {side.side} 평균 최대{' '}
                        <b>
                          {Math.round(side.peakAvg)}
                          {side.unit}
                        </b>{' '}
                        <small>
                          (목표 {Math.round(side.goal)}
                          {side.unit} 이상 도달 {Math.round(side.reachedShare * 100)}%)
                        </small>
                      </li>
                    ))}
                  </ul>
                  {t.gap !== null && t.gap >= 1 && (
                    <small>
                      좌우 차이 {Math.round(t.gap)}
                      {t.sides[0].unit}
                    </small>
                  )}
                </div>
              ))}
            </div>
          )}
          {trends.cues.length > 0 && (
            <p className="muted">
              자주 나온 안내:{' '}
              {trends.cues
                .map((c) => `"${c.text}" ${Math.max(1, Math.round(c.ms / 1000))}초`)
                .join(', ')}
            </p>
          )}
          <AdviceList advice={formAdvice(trends.motions, trends.cues, motionLabel)} />
        </section>
      )}
      <p className="changes-links">
        <Link to="/records">스트레칭 기록 자세히 보기</Link>
        <Link to="/start">홈으로</Link>
      </p>
    </section>
  )
}
