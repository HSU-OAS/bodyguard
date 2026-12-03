// FR-S-01/06·FR-S-03·FR-R-03: 남색 무대 홈. 가운데 목각 인형이 고른 동작을 시범으로 보이고,
// 왼쪽 메뉴 패널과 오른쪽 동작 그리드가 무대 위에 떠 있다. 고른 동작은 /coach/:id로 이어진다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { boundRecordRequest, type RecordBinding } from '../api/recordBinding'
import { dateRange, defaultPeriod, listRecords } from '../api/records'
import { useAuth } from '../auth'
import { FIGURES, type Figure, readFigure, saveFigure } from '../avatar/figurePreference'
import { createMannequinStage, renderPoseThumbnails } from '../avatar/mannequinStage'
import { demoAmount } from '../coach/formPlayback'
import { warmPoseAssets } from '../pose/warmup'
import { FORM_MOTIONS, FORM_RECORD_IDS, SELECTABLE_FORM_MOTIONS } from '../stretch/form/motions'
import { clampSets, defaultSets, MAX_SETS, withSets } from '../stretch/form/sets'

// 사용자 요청(2026-11-29) '이어서 하기': 기록에는 세트 수가 없어서 마지막으로 고른 세트 수를
// 이 브라우저에만 기억한다(민감 정보 아님).
const SETS_KEY = (id: FormMotionId) => `bodyguard:sets:${id}`
function rememberedSets(id: FormMotionId): number {
  try {
    return clampSets(window.localStorage.getItem(SETS_KEY(id)), FORM_MOTIONS[id])
  } catch {
    return defaultSets(FORM_MOTIONS[id])
  }
}
function rememberSets(id: FormMotionId, sets: number) {
  try {
    window.localStorage.setItem(SETS_KEY(id), String(sets))
  } catch {
    /* 저장소를 못 쓰면 기본 세트 수를 쓴다 */
  }
}
const MOTION_OF_RECORD = Object.fromEntries(
  Object.entries(FORM_RECORD_IDS).map(([id, record]) => [record, id as FormMotionId]),
) as Record<string, FormMotionId>

import { useCoachWarmup } from '../components/useCoachWarmup'
import type { FormMotionId } from '../stretch/form/types'
import './StageHomePage.css'

// 카드·설명 문구. 판정 규칙은 stretch/form/motions.ts에 있다.
const CARDS: Record<
  FormMotionId,
  { name: [string, string]; part: string; how: string; desc: string }
> = {
  neck: {
    name: ['목 옆으로', '기울이기'],
    part: '목',
    how: '좌우 각 5초',
    desc: '귀를 어깨 쪽으로 천천히 내려 목 옆을 늘려요.',
  },
  shrug: {
    name: ['어깨', '으쓱하기'],
    part: '어깨',
    how: '2세트 · 5초',
    desc: '양쪽 어깨를 귀 쪽으로 함께 올렸다 내려요.',
  },
  overhead: {
    name: ['팔 위로', '뻗기'],
    part: '팔 · 어깨',
    how: '좌우 각 5초',
    desc: '한쪽 팔을 귀 옆으로 쭉 뻗어 올려요.',
  },
  side: {
    name: ['옆구리', '늘이기'],
    part: '옆구리',
    how: '좌우 각 5초',
    desc: '팔을 머리 위로 뻗고 반대쪽으로 몸을 기울여요.',
  },
  cross: {
    name: ['팔 교차', '어깨 늘이기'],
    part: '어깨 뒤',
    how: '좌우 각 5초',
    desc: '한쪽 팔을 가슴 앞으로 가로질러 당겨요.',
  },
  clasp: {
    name: ['깍지 끼고', '위로 뻗기'],
    part: '팔 · 등',
    how: '2세트 · 5초',
    desc: '두 손을 깍지 끼고 머리 위로 쭉 뻗어요.',
  },
}
const IDS = SELECTABLE_FORM_MOTIONS
const NOTICES = 'https://github.com/HSU-OAS/bodyguard/blob/main/bodyguard/THIRD_PARTY_NOTICES.md'

function greeting(now = new Date()) {
  const h = now.getHours()
  return h < 5
    ? '늦은 밤이에요'
    : h < 12
      ? '좋은 아침이에요'
      : h < 18
        ? '좋은 오후예요'
        : '좋은 저녁이에요'
}

function Icon({ d }: { d: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}

// FR-R-03 (사용자 요청 2026-12-01): 1분이 안 되면 "0분" 대신 초로 보여 준다.
export function durationLabel(ms: number): string {
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? `${seconds}초` : `${Math.round(ms / 60000)}분`
}

export function StageHomePage() {
  const navigate = useNavigate()
  const { state: auth } = useAuth()
  // 로그인 후 첫 화면: AI 코치를 열기 전에 모델을 올려 둔다.
  useCoachWarmup()
  const account = useRef(auth)
  account.current = auth
  const stageCanvas = useRef<HTMLCanvasElement>(null)
  const thumbs = useRef<(HTMLDivElement | null)[]>([])
  const selectedRef = useRef<FormMotionId | null>(null)
  const cycleFrom = useRef(0)
  const [selected, setSelected] = useState<FormMotionId | null>(null)
  const [figure, setFigure] = useState<Figure>(readFigure)
  const [sets, setSets] = useState(1)
  const [folded, setFolded] = useState({ left: false, right: false })
  const [nickname, setNickname] = useState<string | null>(null)
  const [summary, setSummary] = useState<{ count: number; observedMs: number } | null>(null)
  // undefined: 아직 모름(불러오는 중·실패), null: 최근 기록 없음
  const [last, setLast] = useState<{ id: FormMotionId; endedAt: string } | null | undefined>(
    undefined,
  )
  selectedRef.current = selected
  const heading = useRef<HTMLHeadingElement>(null)

  // 이 화면은 늦게 불러오므로 제목 초점을 직접 맞춘다. 사용자가 고른 초점과 비활성 창은 건드리지 않는다.
  useLayoutEffect(() => {
    const active = document.activeElement
    if (
      document.hasFocus() &&
      (!active || active === document.body || active === document.documentElement)
    )
      heading.current?.focus({ preventScroll: true })
  }, [])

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
  const email = auth.status === 'ready' ? auth.user.email : ''
  const name = nickname ?? email.split('@')[0] ?? ''

  // 가운데 인형: 고른 동작을 4.4초 주기로 시범한다. 고르기 전에는 천천히 몸을 돌리며 서 있다.
  useEffect(() => {
    const canvas = stageCanvas.current
    if (!canvas) return
    let stage: ReturnType<typeof createMannequinStage>
    try {
      stage = createMannequinStage(canvas, { mode: 'single', sway: true, figure })
    } catch {
      return
    }
    let frame = 0
    const loop = (now: number) => {
      const id = selectedRef.current
      if (id) {
        const motion = FORM_MOTIONS[id]
        stage.setDemo(motion.demo(demoAmount(now - cycleFrom.current), motion.steps[0]))
      } else stage.setDemo({})
      stage.render()
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      stage.dispose()
    }
  }, [figure])

  // 사용자 테스트 피드백(2026-12-02, 반응 느림): 홈이 뜬 뒤 한가할 때 코칭 파일을 미리 받는다.
  useEffect(() => {
    warmPoseAssets()
  }, [])

  // 카드 썸네일: 각 동작의 목표 자세를 한 번씩 찍는다.
  useEffect(() => {
    let alive = true
    renderPoseThumbnails(
      IDS.map((id) => FORM_MOTIONS[id].demo(1, FORM_MOTIONS[id].steps[0])),
      180,
    )
      .then((canvases) => {
        if (!alive) return
        canvases.forEach((c, k) => {
          c.setAttribute('aria-hidden', 'true')
          thumbs.current[k]?.replaceChildren(c)
        })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  // 인사: 닉네임이 없으면 이메일 앞부분. 최근 7일 수행 요약은 기존 기록 API의 합계만 쓴다.
  useEffect(() => {
    if (!binding) return
    const controller = new AbortController()
    void boundRecordRequest('/profile', controller.signal, binding)
      .then((value) => {
        const nick = (value as { nickname?: unknown } | null)?.nickname
        if (
          !controller.signal.aborted &&
          typeof nick === 'string' &&
          nick.trim() &&
          nick.length <= 60
        )
          setNickname(nick.trim())
      })
      .catch(() => {})
    try {
      const { from, to } = defaultPeriod()
      void listRecords(dateRange(from, to, new Date()), 0, controller.signal, binding)
        .then((list) => {
          if (controller.signal.aborted || list.total_count == null) return
          setSummary({
            count: list.total_count,
            observedMs: list.total_observed_ms ?? 0,
          })
          // 목록은 최신순이다. 코칭 동작 기록만 이어서 할 수 있다.
          // 뺀 동작(팔 교차)의 기록은 이어서 하기에 내놓지 않는다.
          const latest = list.items.find((item) =>
            SELECTABLE_FORM_MOTIONS.includes(MOTION_OF_RECORD[item.motion_id]),
          )
          setLast(
            latest ? { id: MOTION_OF_RECORD[latest.motion_id], endedAt: latest.ended_at } : null,
          )
        })
        .catch(() => {})
    } catch {
      /* 기간 계산 실패 시 요약을 숨긴다 */
    }
    return () => controller.abort()
  }, [binding])

  function choose(id: FormMotionId) {
    cycleFrom.current = performance.now()
    setSelected(id)
    setSets(rememberedSets(id))
  }
  const motion = selected ? FORM_MOTIONS[selected] : null
  const card = selected ? CARDS[selected] : null
  // FR-S-02: 단계 수로 대략 걸리는 시간을 보여 준다 (단계당 준비·유지·복귀 약 20초)
  const steps = motion ? withSets(motion, sets).steps.length : 0
  const minutes = Math.max(1, Math.round((steps * 20) / 60))

  return (
    <section className="sh" aria-labelledby="sh-hello">
      <canvas
        ref={stageCanvas}
        className="sh-stage"
        role="img"
        aria-label={motion ? `${motion.title} 시범 중인 목각 인형` : '목각 인형'}
      />
      <header className="sh-top">
        <span className="sh-mark">
          BODYGUARD<b>.</b>
        </span>
        <span className="sh-notice">아바타와 판정 기준은 검증 중인 후보입니다</span>
        <Link className="sh-user sh-glass" to="/account">
          <span className="sh-avatar" aria-hidden="true">
            {name.slice(0, 1)}
          </span>
          내 계정
        </Link>
      </header>

      <nav className={`sh-panel left sh-glass${folded.left ? ' folded' : ''}`} aria-label="메뉴">
        <div className="sh-hello">
          <h1 id="sh-hello" ref={heading} tabIndex={-1}>
            {greeting()}, {name}님
          </h1>
          {summary && (
            <p>
              최근 7일 {summary.count}회 · {durationLabel(summary.observedMs)}
            </p>
          )}
        </div>
        {last !== undefined && (
          <div className="sh-resume">
            <span>이어서 하기</span>
            {last ? (
              <>
                <b>{FORM_MOTIONS[last.id].title}</b>
                <small>
                  {new Date(last.endedAt).toLocaleDateString('ko-KR', {
                    month: 'long',
                    day: 'numeric',
                  })}{' '}
                  · {rememberedSets(last.id)}세트
                </small>
                <button
                  type="button"
                  onClick={() => navigate(`/coach/${last.id}?sets=${rememberedSets(last.id)}`)}
                >
                  다시 하기
                </button>
              </>
            ) : (
              <small>최근 기록이 없어요. 오른쪽에서 첫 스트레칭을 골라 보세요.</small>
            )}
          </div>
        )}
        <ul className="sh-menu">
          <li>
            <Link to="/records">
              <span className="ic">
                <Icon d="M3 5h18v16H3zM3 10h18M8 3v4M16 3v4" />
              </span>
              <div>
                스트레칭 기록
                <small>{summary ? `최근 7일 ${summary.count}회` : '저장한 수행 기록'}</small>
              </div>
            </Link>
          </li>
          <li>
            <Link to="/changes">
              <span className="ic">
                <Icon d="M3 3v18h18M7 15l4-4 3 3 5-6" />
              </span>
              <div>
                변화 보기<small>날짜별 수행 시간</small>
              </div>
            </Link>
          </li>
          {/* FR-21: 최근 14일 기록 설명 (로컬 LLM, 없으면 기본 요약) */}
          <li className="ai">
            <Link to="/coach-notes">
              <span className="ic">
                <Icon d="M12 3v3M4 9h16v11H4zM9 14.5h.01M15 14.5h.01" />
              </span>
              <div>
                AI 코치<small>최근 기록을 쉬운 말로 정리</small>
              </div>
            </Link>
          </li>
          {/* 사용자 요청(2026-11-29): 자세 기록 대신 이미 있는 계정·도움말 화면을 메뉴에 둔다 */}
          <li>
            <Link to="/account">
              <span className="ic">
                <Icon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />
              </span>
              <div>
                내 계정<small>프로필·계정 관리</small>
              </div>
            </Link>
          </li>
          <li>
            <Link to="/help">
              <span className="ic">
                <Icon d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />
              </span>
              <div>
                도움말<small>사용법·카메라 안내</small>
              </div>
            </Link>
          </li>
        </ul>
      </nav>
      <button
        type="button"
        className={`sh-tab left sh-glass${folded.left ? ' folded' : ''}`}
        aria-label={folded.left ? '메뉴 펼치기' : '메뉴 접기'}
        aria-expanded={!folded.left}
        onClick={() => setFolded((f) => ({ ...f, left: !f.left }))}
      >
        <Icon d="m15 18-6-6 6-6" />
      </button>

      <aside
        className={`sh-panel right sh-glass${folded.right ? ' folded' : ''}`}
        aria-label="동작 선택"
      >
        <h2>
          <span>스트레칭 고르기</span>
          <span>{IDS.length}개 동작</span>
        </h2>
        <fieldset className="sh-grid" aria-label="스트레칭 고르기">
          {IDS.map((id, k) => (
            <button
              key={id}
              type="button"
              className="sh-card"
              aria-pressed={selected === id}
              onClick={() => choose(id)}
            >
              <div
                className="thumb"
                ref={(node) => {
                  thumbs.current[k] = node
                }}
              />
              <span>
                {CARDS[id].name[0]}
                <br />
                {CARDS[id].name[1]}
              </span>
            </button>
          ))}
        </fieldset>
        {/* 사용자 테스트 피드백(2026-12-02): 인형 모양을 고를 수 있게 한다 */}
        <fieldset className="sh-figure">
          <legend>인형 모양</legend>
          {FIGURES.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={figure === f.id}
              onClick={() => {
                saveFigure(f.id)
                setFigure(f.id)
              }}
            >
              {f.label}
            </button>
          ))}
        </fieldset>
        <div className="sh-detail" aria-live="polite">
          {motion && card ? (
            <>
              <b>{motion.title}</b>
              <p>{card.desc}</p>
              <div className="tags">
                <i>{card.part}</i>
                <i>약 {minutes}분</i>
                <i>
                  {card.how.startsWith('좌우') ? `좌우 각 5초 × ${sets}세트` : `${sets}세트 · 5초`}
                </i>
              </div>
              <fieldset className="sh-sets">
                <legend className="sr-only">세트 수</legend>
                <span>세트</span>
                <button
                  type="button"
                  aria-label="세트 줄이기"
                  disabled={sets <= 1}
                  onClick={() => setSets((n) => Math.max(1, n - 1))}
                >
                  −
                </button>
                <output aria-live="polite">{sets}</output>
                <button
                  type="button"
                  aria-label="세트 늘리기"
                  disabled={sets >= MAX_SETS}
                  onClick={() => setSets((n) => Math.min(MAX_SETS, n + 1))}
                >
                  +
                </button>
              </fieldset>
            </>
          ) : (
            <>
              <b>동작을 골라 주세요</b>
              <p>가운데 인형이 고른 동작을 먼저 보여 줘요.</p>
            </>
          )}
        </div>
        <button
          type="button"
          className="sh-cta"
          disabled={!motion}
          onClick={() => {
            if (!selected) return
            rememberSets(selected, sets)
            navigate(`/coach/${selected}?sets=${sets}`)
          }}
        >
          {motion ? `${motion.title} 시작하기` : '동작을 선택해 주세요'}
        </button>
      </aside>
      <button
        type="button"
        className={`sh-tab right sh-glass${folded.right ? ' folded' : ''}`}
        aria-label={folded.right ? '동작 목록 펼치기' : '동작 목록 접기'}
        aria-expanded={!folded.right}
        onClick={() => setFolded((f) => ({ ...f, right: !f.right }))}
      >
        <Icon d="m9 18 6-6-6-6" />
      </button>

      <footer className="sh-foot">
        <a href={NOTICES} target="_blank" rel="noopener noreferrer">
          오픈소스 안내
        </a>
        {/* FR-S-01/06: 기존 개발 검수 화면은 새 화면이 안정될 때까지 개발 서버에서만 연결한다. */}
        {import.meta.env.DEV && <Link to="/dev/select">동작 선택 개발 검수</Link>}
        <span>의학적 진단이 아닌 스트레칭 자세 안내입니다</span>
      </footer>
    </section>
  )
}
