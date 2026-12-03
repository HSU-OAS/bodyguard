// FR-21 AI 코치 예열 (사용자 보고 2026-12-03): 노트북 LLM이 모델을 메모리에서 내린 뒤 첫 설명은
// 모델을 올리느라 8초 제한을 넘겨 기본 요약이 나왔다. 로그인한 화면을 열면 서버에 미리 올려 두라고 알린다.
// 결과는 보지 않고 실패해도 화면에 알리지 않는다. 탭마다 같은 계정은 10분에 한 번만 보낸다.
import { useEffect, useRef } from 'react'
import { warmCoach } from '../api/explain'
import { useAuth } from '../auth'

const EVERY_MS = 10 * 60 * 1000
let last: { user: string; at: number } | null = null

export function useCoachWarmup() {
  const auth = useAuth().state
  const account = useRef(auth)
  account.current = auth
  const userId = auth.status === 'ready' ? auth.user.id : null
  useEffect(() => {
    const ready = account.current
    if (!userId || ready.status !== 'ready') return
    const now = Date.now()
    if (last && last.user === userId && now - last.at < EVERY_MS) return
    last = { user: userId, at: now }
    // 화면을 옮겨도 예열은 끝까지 보낸다. 다른 계정으로 바뀌면 boundRecordRequest가 멈춘다.
    warmCoach(new AbortController().signal, {
      authority: ready,
      readAuthority: () => (account.current.status === 'ready' ? account.current : null),
    }).catch(() => {})
  }, [userId])
}
