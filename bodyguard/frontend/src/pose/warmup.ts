// 사용자 테스트(2026-12-02) 피드백: "사이트 반응이 느렸어요".
// 코칭을 처음 열면 포즈 실행 파일(wasm, 약 3MB 압축)과 모델(약 6MB)을 그때 받기 시작해 기다림이 길었다.
// 홈이 다 뜬 뒤 한가할 때 같은 파일을 미리 받아 브라우저 캐시에 넣어 둔다(서버 캐시 1일).
// 데이터 절약 모드와 자동화 시험 브라우저에서는 하지 않는다. 카메라는 켜지 않는다.
import { POSE_MODELS, WASM_BASE_PATH } from './constants'

export const WARM_URLS = [
  `${WASM_BASE_PATH}/vision_wasm_internal.js`,
  `${WASM_BASE_PATH}/vision_wasm_internal.wasm`,
  POSE_MODELS.lite.path,
] as const

let started = false

export function warmPoseAssets(
  run: (task: () => void) => void = (task) =>
    typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(task, { timeout: 4000 })
      : window.setTimeout(task, 2000),
): boolean {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  // 자동화 시험 브라우저는 실제 추론 파일을 받지 않아야 한다(e2e가 wasm 요청을 막는다).
  if (started || connection?.saveData || navigator.webdriver) return false
  started = true
  run(() => {
    for (const url of WARM_URLS)
      fetch(url, { priority: 'low' } as RequestInit)
        .then((r) => r.arrayBuffer())
        .catch(() => {})
  })
  return true
}

/** 테스트 전용 */
export function resetWarmup() {
  started = false
}
