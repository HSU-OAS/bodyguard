// FR-21/IF-06: 기록 설명 상자. AI가 없거나 실패하면 서버의 기본 요약을 그대로 보여 준다.
import { useEffect, useState } from 'react'
import type { Explanation } from '../api/explain'
import './AiSummary.css'

export function AiSummary({
  load,
  reloadKey,
}: {
  load: (signal: AbortSignal) => Promise<Explanation>
  /** 바뀌면 다시 불러온다 (기록 ID 등) */
  reloadKey: string
}) {
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'ready'; value: Explanation } | { status: 'failed' }
  >({ status: 'loading' })

  // load는 매 렌더 새로 만들어질 수 있다. 다시 불러오는 기준은 reloadKey 하나다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloadKey가 기준
  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    load(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setState({ status: 'ready', value })
      },
      () => {
        if (!controller.signal.aborted) setState({ status: 'failed' })
      },
    )
    return () => controller.abort()
  }, [reloadKey])

  if (state.status === 'failed') return null
  return (
    <section className="ai-summary" aria-label="기록 요약" aria-busy={state.status === 'loading'}>
      {state.status === 'loading' ? (
        <p role="status" className="ai-summary-wait">
          요약을 만드는 중이에요
        </p>
      ) : (
        <>
          <span className={`ai-summary-tag ${state.value.source}`}>
            {state.value.source === 'ai' ? 'AI 요약' : '기본 요약'}
          </span>
          <p>{state.value.text}</p>
          {state.value.source === 'ai' && (
            <small>저장된 기록 숫자만 보고 쓴 설명이에요. 자세 판정이 아니에요.</small>
          )}
        </>
      )}
    </section>
  )
}
