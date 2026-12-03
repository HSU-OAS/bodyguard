// FR-S-02/03/04·FR-A-01/03·FR-R-03·FR-U-04: 아바타 중심 스트레칭 코칭 화면.
// 무대 전체에 '나'와 '시범' 목각 인형, 왼쪽 아래 카메라 창, 위 단계 칩과 유지 링, 아래 안내 바.
// 영상·관절 좌표는 브라우저 밖으로 나가지 않고, 기록에는 결과 요약값만 저장한다(ADR-0003).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { explainRecord } from '../api/explain'
import { saveFormSummary } from '../api/formSummaries'
import { useAuth } from '../auth'
import { readFigure } from '../avatar/figurePreference'
import { createMannequinStage } from '../avatar/mannequinStage'
import {
  type CalibrationHint,
  createFormPlayback,
  demoAmount,
  type FormView,
} from '../coach/formPlayback'
import type { ResourceContext } from '../coaching/resources'
import type { SessionSnapshot } from '../coaching/session'
import { useRecordedPlayback } from '../coaching/useRecordedPlayback'
import { AiSummary } from '../components/AiSummary'
import { FormInsightList } from '../components/FormInsightList'
import { useCoachWarmup } from '../components/useCoachWarmup'
import { FORM_THRESHOLDS } from '../posture/thresholds'
import { FORM_MOTIONS, FORM_RECORD_IDS, isFormMotionId } from '../stretch/form/motions'
import { clampSets, withSets } from '../stretch/form/sets'
import type { FormMotion, FormMotionId } from '../stretch/form/types'
import type { CoachingPlan } from '../stretch/progression'
import './FormCoachPage.css'

type RunSession = NonNullable<ReturnType<ReturnType<typeof useRecordedPlayback>['getSession']>>
type RecordState = ReturnType<RunSession['getRecordSnapshot']>
type Playback = ReturnType<typeof createFormPlayback>

// 다시 열린 화면도 이전 카메라·워커가 다 정리될 때까지 기다린다.
let retirement: Promise<void> | undefined
let retirementFailed = false

const ICON = { ok: '✓', warn: '!', bad: '×', idle: 'i' } as const
/** 카메라 창 너비(무대 대비). CSS의 --cam-share와 같다 */
const CAMERA_SHARE = 0.26

function planOf(id: FormMotionId, motion: FormMotion): CoachingPlan {
  return {
    motionId: FORM_RECORD_IDS[id],
    version: FORM_THRESHOLDS.version,
    source: 'direct',
    maxFrameAgeMs: FORM_THRESHOLDS.maxFrameAgeMs,
    maxFrameGapMs: FORM_THRESHOLDS.maxFrameGapMs,
    steps: motion.steps.map((s) => ({
      id: s.id,
      kind: 'hold' as const,
      targetMs: FORM_THRESHOLDS.holdMs,
    })),
  }
}

// FR-M-03 기준 맞추기 안내 (사용자 보고 2026-12-01: 무엇이 막는지 보이지 않아 계속 기다리게 됨)
const CALIBRATION_HINT: Record<CalibrationHint, { main: string; sub: string }> = {
  steady: {
    main: '정면을 보고 잠시 그대로 있어 주세요',
    sub: '지금 자세를 기준으로 맞추는 중이에요',
  },
  'no-person': { main: '화면에 사람이 보이지 않아요', sub: '카메라 앞에 서거나 앉아 주세요' },
  'many-people': {
    main: '한 사람만 화면에 보이게 해 주세요',
    sub: '뒤에 사람이나 사진이 있으면 치워 주세요',
  },
  'not-visible': {
    main: '얼굴과 양쪽 어깨가 보이게 해 주세요',
    sub: '조금 뒤로 가거나 밝은 곳으로 옮겨 주세요',
  },
  head: { main: '고개를 똑바로 들어 주세요', sub: '정면을 보고 잠시 그대로 있어요' },
  arms: { main: '팔을 편하게 내려 주세요', sub: '기준은 팔을 내린 자세로 맞춰요' },
}

export function FormCoachPage() {
  // 코칭하는 동안 모델을 올려 두면 결과 카드의 AI 요약이 첫 번째부터 제때 나온다.
  useCoachWarmup()
  const { motion } = useParams()
  const [params] = useSearchParams()
  if (!isFormMotionId(motion)) return <Navigate to="/start" replace />
  // FR-S-02: 홈에서 고른 세트 수(?sets=)만큼 반복한다. 잘못된 값은 동작 기본값.
  const sets = clampSets(params.get('sets'), FORM_MOTIONS[motion])
  return <FormCoachRun key={`${motion}:${sets}`} motionId={motion} sets={sets} />
}

/** 시도마다 새 캔버스를 쓰고, 그 캔버스가 화면에 붙을 때까지 기다린다 */
function useOwnedCanvas() {
  const node = useRef<HTMLCanvasElement | null>(null)
  const waiting = useRef<{ key: string; ready(c: HTMLCanvasElement): void } | null>(null)
  const attach = (c: HTMLCanvasElement | null) => {
    node.current = c
    const w = waiting.current
    if (c && w && w.key === c.dataset.owner) w.ready(c)
  }
  const request = (context: ResourceContext, key: string) => {
    const c = node.current
    if (context.signal.aborted) return Promise.reject(new Error('Canvas unavailable'))
    if (c?.isConnected && c.dataset.owner === key) return Promise.resolve(c)
    return new Promise<HTMLCanvasElement>((resolve, reject) => {
      const clear = () => {
        if (waiting.current === waiter) waiting.current = null
        context.signal.removeEventListener('abort', aborted)
      }
      const aborted = () => {
        clear()
        reject(new Error('Canvas unavailable'))
      }
      const waiter = {
        key,
        ready(found: HTMLCanvasElement) {
          clear()
          resolve(found)
        },
      }
      waiting.current = waiter
      context.signal.addEventListener('abort', aborted, { once: true })
    })
  }
  return { attach, request }
}

function FormCoachRun({ motionId, sets }: { motionId: FormMotionId; sets: number }) {
  const motion = useMemo(() => withSets(FORM_MOTIONS[motionId], sets), [motionId, sets])
  const authentication = useAuth()
  const auth = authentication.state
  const playback = useRecordedPlayback()
  const live = useRef(playback)
  live.current = playback
  const account = useRef(auth)
  account.current = auth
  const stageCanvas = useOwnedCanvas()
  const cameraCanvas = useOwnedCanvas()
  const preview = useRef<HTMLCanvasElement>(null)
  const native = useRef<Playback | null>(null)
  const recordRun = useRef<{
    id: string
    session: RunSession
    playback: Playback
    auth: typeof auth
  } | null>(null)
  const mounted = useRef(false)
  const pending = useRef(false)
  const canceled = useRef(false)
  const runId = useRef(0)
  const swappedRef = useRef(false)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(null)
  const [view, setView] = useState<FormView | null>(null)
  const [recordState, setRecordState] = useState<RecordState | null>(null)
  // 사용자 요청(2026-12-02): 결과 카드를 닫고 무대를 볼 수 있게 한다. 새로 시작하면 다시 연다.
  const [resultHidden, setResultHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [swapped, setSwapped] = useState(false)
  swappedRef.current = swapped

  const state = snapshot?.state
  // FR-S-02/FR-R-03: a session that ended before the camera was ready has nothing to show or save.
  const result = state?.result && state.startedAt !== null ? state.result : undefined
  const running = state?.status === 'running'
  const paused = state?.status === 'paused'
  const preparing = state?.status === 'preparing' || busy
  const active = running || paused || state?.status === 'preparing'
  const showSession = active || busy
  // 리뷰 반영: 끝난 결과는 다른 탭에 다녀와도 저장할 수 있게 남긴다. 진행 중일 때만 지운다.
  const finished = useRef(false)
  finished.current = Boolean(result)

  useLayoutEffect(() => {
    mounted.current = true
    const clearRun = () => {
      canceled.current = true
      recordRun.current = null
      setRecordState(null)
      setSnapshot(null)
      setView(null)
    }
    const hidden = () => {
      if (document.visibilityState === 'hidden' && !finished.current) clearRun()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', clearRun)
    return () => {
      mounted.current = false
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', clearRun)
      const done = Promise.allSettled([retirement, live.current.cancel()]).then((results) => {
        if (results.some((r) => r.status === 'rejected')) retirementFailed = true
      })
      retirement = done
      void done.then(() => {
        if (retirement === done) retirement = undefined
      })
    }
  }, [])

  // 세션이 없을 때는 미리보기 무대에서 시범을 반복한다.
  useEffect(() => {
    const canvas = preview.current
    if (showSession || !canvas) return
    let stage: ReturnType<typeof createMannequinStage>
    try {
      stage = createMannequinStage(canvas, { mode: 'pair', figure: readFigure() })
    } catch {
      return
    }
    stage.setLeftCover(CAMERA_SHARE)
    const from = performance.now()
    let frame = 0
    const loop = (now: number) => {
      stage.setDemo(motion.demo(demoAmount(now - from), motion.steps[0]))
      stage.render()
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(frame)
      stage.dispose()
    }
  }, [showSession, motion])

  useLayoutEffect(() => {
    if (result) resultHeading.current?.focus({ preventScroll: true })
  }, [result])

  async function start() {
    if (pending.current || auth.status !== 'ready') return
    pending.current = true
    canceled.current = false
    setBusy(true)
    setFailed(false)
    setSnapshot(null)
    setView(null)
    const id = ++runId.current
    recordRun.current = null
    setRecordState(null)
    setResultHidden(false)
    setAttempt(id)
    try {
      await retirement
      if (!mounted.current || account.current !== auth || canceled.current || retirementFailed)
        throw new Error()
      const recordId = crypto.randomUUID()
      const session = await live.current.prepare({
        recordId,
        plan: planOf(motionId, motion),
        readClockPair: () => ({ monotonicMs: performance.now(), utc: new Date().toISOString() }),
        // 목각 인형은 코드로 만들어 불러올 에셋이 없다. 동작은 팀 결정으로 공개한 후보 판정이다.
        readGates: () => ({
          authenticated: account.current.status === 'ready',
          motionValidated: true,
          referenceAvatarReady: true,
          userAvatarReady: true,
        }),
        createPlayback: (input) => {
          const owned = createFormPlayback(input, {
            motion,
            stage: (context) => stageCanvas.request(context, `${id}`),
            camera: (context) => cameraCanvas.request(context, `${id}`),
            session: () => live.current.getSession(),
            onView: (next) => {
              if (mounted.current && account.current === auth) setView(next)
            },
            cover: () => (swappedRef.current ? 0 : CAMERA_SHARE),
          })
          native.current = owned
          return owned
        },
        onChange: (next) => {
          if (mounted.current && account.current === auth) setSnapshot(next)
        },
      })
      if (!session || !mounted.current || account.current !== auth || canceled.current)
        throw new Error()
      if (native.current)
        recordRun.current = { id: recordId, session, playback: native.current, auth }
      await session.start()
      if (session.getSnapshot().state.status === 'idle') throw new Error()
    } catch {
      if (!canceled.current && mounted.current && account.current === auth) setFailed(true)
      await live.current.cancel().catch(() => {
        retirementFailed = true
      })
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  async function action(kind: 'pause' | 'resume' | 'user-stop' | 'pain' | 'skip') {
    if (pending.current) return
    const session = playback.getSession()
    if (!session) return
    pending.current = true
    setBusy(true)
    try {
      if (kind === 'pause') await session.pause()
      else if (kind === 'resume') await session.resume()
      else await session.end(kind)
    } catch {
      if (mounted.current) setFailed(true)
      await live.current.cancel().catch(() => {
        retirementFailed = true
      })
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  async function saveRecord(retry: boolean) {
    const run = recordRun.current
    const current = () =>
      run !== null &&
      mounted.current &&
      !canceled.current &&
      recordRun.current === run &&
      account.current === run.auth &&
      live.current.getSession() === run.session
    if (pending.current || !run || !current()) return
    const ended = run.session.getSnapshot()
    const previous = run.session.getRecordSnapshot()
    if (
      ended.state.status !== 'ended' ||
      !ended.closed ||
      !ended.state.result ||
      previous.status === 'saved' ||
      previous.status === 'closed' ||
      (retry
        ? previous.status !== 'failed' ||
          !['network', 'invalid-response'].includes(previous.failure ?? '')
        : previous.status !== 'idle')
    )
      return
    pending.current = true
    setBusy(true)
    try {
      // 입력이 멈춘 것과 정리가 끝난 것은 다르다. 기존 정리 약속을 먼저 기다린다.
      await run.playback.close()
      await run.session.close('user-stop')
      if (!current()) return
      if (run.session.getSnapshot().failure === 'cleanup-error') throw new Error()
      const done = retry ? run.session.retry() : run.session.save()
      if (current()) setRecordState(run.session.getRecordSnapshot())
      await done
      if (current()) setRecordState(run.session.getRecordSnapshot())
    } catch {
      retirementFailed = true
      if (current()) {
        recordRun.current = null
        setRecordState(null)
        setFailed(true)
      }
      await live.current.cancel().catch(() => {})
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const problem =
    failed ||
    playback.state.status === 'failed' ||
    snapshot?.failure != null ||
    (state?.result?.reason !== undefined &&
      !['user-stop', 'pain', 'skip'].includes(state.result.reason))
  const stepIndex = Math.min(state?.stepIndex ?? 0, motion.steps.length - 1)
  const step = motion.steps[stepIndex]
  const progress = state?.progress[stepIndex]
  const holdShare = running && progress ? Math.min(1, progress.holdMs / FORM_THRESHOLDS.holdMs) : 0
  const holdLeft = Math.max(0, Math.ceil((FORM_THRESHOLDS.holdMs - (progress?.holdMs ?? 0)) / 1000))
  const r = running ? view?.result : null
  const caption = !running
    ? paused
      ? { kind: 'idle' as const, main: '일시정지했어요', sub: '준비되면 다시 시작해 주세요' }
      : preparing
        ? {
            kind: 'idle' as const,
            main: '카메라를 준비하고 있어요',
            sub: '처음 인식은 몇 초 걸릴 수 있어요',
          }
        : { kind: 'idle' as const, main: motion.title, sub: motion.frame }
    : !view || view.phase === 'calibrate'
      ? { kind: 'warn' as const, ...CALIBRATION_HINT[view?.hint ?? 'steady'] }
      : view.phase === 'return'
        ? {
            kind: 'ok' as const,
            main: '좋아요! 천천히 처음 자세로 돌아오세요',
            sub: '돌아오면 다음 단계로 넘어가요',
          }
        : (r?.coach ?? {
            kind: 'warn' as const,
            main: '몸이 화면에 보이게 해 주세요',
            sub: motion.frame,
          })
  const phaseLabel = !running
    ? ''
    : !view || view.phase === 'calibrate'
      ? '기준 맞추기'
      : view.phase === 'return'
        ? '복귀'
        : state?.phase === 'holding'
          ? '유지'
          : state?.phase === 'waiting-start'
            ? '준비'
            : '수행'

  return (
    <section className="fc" aria-labelledby="fc-title" data-swap={swapped ? '' : undefined}>
      <div className="fc-stage">
        {!showSession && (
          <canvas
            ref={preview}
            className="fc-canvas"
            role="img"
            aria-label="시범 아바타 미리보기"
          />
        )}
        {showSession && (
          <canvas
            key={`stage-${attempt}`}
            data-owner={`${attempt}`}
            ref={stageCanvas.attach}
            className="fc-canvas"
            role="img"
            aria-label="내 움직임과 시범 아바타"
          />
        )}
        <div className="fc-tags" aria-hidden="true">
          <span>나</span>
          <span>시범 · {step.demo}</span>
        </div>
      </div>

      <button
        type="button"
        className="fc-cam"
        // NFR-06: 보이는 '카메라' 글자를 이름에 포함(WCAG 2.5.3 Label in Name)
        aria-label={swapped ? '카메라 창, 아바타 크게 보기' : '카메라 창, 카메라 크게 보기'}
        onClick={() => setSwapped((v) => !v)}
      >
        <canvas key={`cam-${attempt}`} data-owner={`${attempt}`} ref={cameraCanvas.attach} />
        {!running && <span className="fc-cam-empty">카메라</span>}
      </button>

      <header className="fc-top">
        <div className="fc-title">
          <Link to="/start" className="fc-back" aria-label="홈으로">
            ←
          </Link>
          <div>
            <p className="fc-candidate">검증 중 후보 판정</p>
            <h1 id="fc-title">{motion.title}</h1>
          </div>
        </div>
        <ol className="fc-steps" aria-label="단계">
          {motion.steps.map((s, k) => (
            <li
              key={s.id}
              className={
                state && (k < stepIndex || state.progress[k]?.completed)
                  ? 'done'
                  : running && k === stepIndex
                    ? 'on'
                    : ''
              }
              aria-current={running && k === stepIndex ? 'step' : undefined}
            >
              {s.label}
            </li>
          ))}
        </ol>
        <div className="fc-ring" aria-hidden={!running}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="44" className="track" />
            <circle
              cx="50"
              cy="50"
              r="44"
              className="fill"
              strokeDasharray="276.5"
              strokeDashoffset={
                276.5 * (1 - (view?.phase === 'calibrate' ? view.calibration : holdShare))
              }
            />
          </svg>
          <span>{running ? (view?.phase === 'calibrate' ? '…' : holdLeft) : ''}</span>
          {running && progress && (
            <progress
              className="sr-only"
              aria-label="유지 진행"
              max={FORM_THRESHOLDS.holdMs}
              value={progress.holdMs}
            />
          )}
        </div>
      </header>

      <div className="fc-bottom">
        <p className={`fc-caption ${caption.kind}`} role="status" aria-live="polite">
          <span className="fc-icon" aria-hidden="true">
            {ICON[caption.kind]}
          </span>
          <span>
            <b>{caption.main}</b>
            <small>{caption.sub}</small>
          </span>
          {phaseLabel && (
            <em className="fc-phase">
              {step.label} · {phaseLabel}
            </em>
          )}
        </p>
      </div>

      {/* 사용자 요청: 조작은 최소한만, 무대를 가리지 않게 내 카메라 창 바로 위에 둔다 */}
      <div className="fc-actions fc-dock">
        {result && resultHidden && (
          <button type="button" className="fc-btn primary" onClick={() => setResultHidden(false)}>
            결과 다시 보기
          </button>
        )}
        {running && (
          <button
            type="button"
            className="fc-btn"
            disabled={busy}
            onClick={() => void action('pause')}
          >
            일시정지
          </button>
        )}
        {paused && (
          <button
            type="button"
            className="fc-btn primary"
            disabled={busy}
            onClick={() => void action('resume')}
          >
            다시 시작
          </button>
        )}
        {(running || paused) && (
          <button
            type="button"
            className="fc-btn"
            disabled={busy}
            onClick={() => void action('user-stop')}
          >
            끝내기
          </button>
        )}
      </div>

      {!active && !result && (
        <div className="fc-intro">
          <div className="fc-card">
            <h2>시작하기 전에</h2>
            <p>{motion.frame}</p>
            <p className="muted">{motion.tip}</p>
            <p className="fc-privacy">
              영상은 이 브라우저 안에서만 처리되며 저장·전송되지 않습니다.
            </p>
            {problem && (
              <p role="alert">
                카메라나 인식을 시작하지 못했어요. 카메라 권한을 확인하고 다시 시도해 주세요.
              </p>
            )}
            <button
              type="button"
              className="fc-btn primary big"
              onClick={() => void start()}
              disabled={busy || retirementFailed || playback.state.failure === 'cleanup-error'}
            >
              {busy ? '준비 중…' : `${motion.title} 시작하기`}
            </button>
            <p className="small muted">의학적 진단이 아닌 스트레칭 자세 안내입니다.</p>
          </div>
        </div>
      )}

      {result && !resultHidden && (
        <div className="fc-intro fc-result-layer">
          <section className="fc-card fc-result-card" aria-labelledby="fc-result-title">
            <button
              type="button"
              className="fc-close"
              aria-label="결과 닫기"
              onClick={() => setResultHidden(true)}
            >
              ×
            </button>
            <h2 id="fc-result-title" ref={resultHeading} tabIndex={-1}>
              {result.outcome === 'completed'
                ? '스트레칭을 마쳤어요'
                : result.reason === 'pain'
                  ? '불편으로 중단했습니다'
                  : result.outcome === 'skipped'
                    ? '동작을 건너뛰었습니다'
                    : '중간에 끝냈습니다'}
            </h2>
            <ul className="fc-result">
              {result.steps.map((item, k) => (
                <li key={item.id}>
                  {motion.steps[k]?.label ?? item.id} ·{' '}
                  {item.outcome === 'completed'
                    ? '완료'
                    : item.outcome === 'partial'
                      ? '진행 후 중단'
                      : '진행 전'}
                  <em>{(item.verifiedMs / 1000).toFixed(1)}초 유지</em>
                </li>
              ))}
            </ul>
            <FormInsightList summary={recordRun.current?.playback.insights() ?? null} />
            {recordRun.current ? (
              <div className="fc-save">
                <p role={recordState?.status === 'failed' ? 'alert' : 'status'}>
                  {recordState?.status === 'saved'
                    ? '기록을 저장했습니다.'
                    : recordState?.status === 'saving'
                      ? '기록 저장 중'
                      : recordState?.status === 'failed'
                        ? recordState.failure === 'session-expired' ||
                          recordState.failure === 'ownership-error'
                          ? '계정을 다시 확인해 주세요. 자동으로 다시 저장하지 않습니다.'
                          : recordState.failure === 'network' ||
                              recordState.failure === 'invalid-response'
                            ? '저장 응답을 확인하지 못했습니다. 같은 기록으로 다시 시도할 수 있습니다.'
                            : '기록을 저장하지 못했습니다.'
                        : '저장하면 내 계정의 수행 기록에서 볼 수 있어요. 영상과 관절 좌표는 저장하지 않아요.'}
                </p>
                {recordState?.status === 'saved' ? (
                  <>
                    <Link className="fc-btn primary" to={`/records/${recordRun.current.id}`}>
                      저장한 기록 보기
                    </Link>
                    {/* FR-21: 저장된 기록만 설명한다. LLM이 없으면 서버의 기본 요약. */}
                    <AiSummary
                      reloadKey={recordRun.current.id}
                      load={async (signal) => {
                        const run = recordRun.current
                        if (run?.auth.status !== 'ready') throw new Error('no record')
                        const binding = {
                          authority: run.auth,
                          readAuthority: () =>
                            account.current.status === 'ready' ? account.current : null,
                        }
                        // FR-R-03: 자세 요약을 먼저 붙여 두면 설명에도 쓰인다. 실패해도 설명은 계속.
                        const form = run.playback.insights()
                        if (form)
                          await saveFormSummary(run.id, form, signal, binding).catch(() => {})
                        return explainRecord(run.id, signal, binding)
                      }}
                    />
                  </>
                ) : recordState?.status === 'failed' ? (
                  recordState.failure === 'network' ||
                  recordState.failure === 'invalid-response' ? (
                    <button
                      type="button"
                      className="fc-btn"
                      disabled={busy}
                      onClick={() => void saveRecord(true)}
                    >
                      같은 기록 다시 저장
                    </button>
                  ) : recordState.failure === 'session-expired' ||
                    recordState.failure === 'ownership-error' ? (
                    <button
                      type="button"
                      className="fc-btn"
                      onClick={() => void authentication.refresh()}
                    >
                      계정 다시 확인
                    </button>
                  ) : null
                ) : (
                  <button
                    type="button"
                    className="fc-btn primary"
                    disabled={busy}
                    onClick={() => void saveRecord(false)}
                  >
                    기록 저장
                  </button>
                )}
              </div>
            ) : null}
            {problem && (
              <p role="alert">
                연결을 마무리하지 못했어요. 문제가 계속되면 화면을 새로 열어 주세요.
              </p>
            )}
            <div className="fc-actions">
              <button type="button" className="fc-btn" disabled={busy} onClick={() => void start()}>
                다시 하기
              </button>
              <Link className="fc-btn" to="/start">
                다른 동작 고르기
              </Link>
            </div>
          </section>
        </div>
      )}
    </section>
  )
}
