// 사용자 테스트(2026-12-02) 피드백: "캐릭터가 더 다양했으면 좋겠어요".
// 홈에서 목각 인형 모양(기본형·여성형)을 고르면 홈 미리보기와 코칭의 '나'·'시범' 인형에 같이 쓴다.
// 판정에는 영향이 없다(관절 각도만 쓴다). 고른 값은 이 브라우저에만 남는다.
export type Figure = 'male' | 'female'

export const FIGURES: readonly { id: Figure; label: string }[] = [
  { id: 'male', label: '기본형' },
  { id: 'female', label: '여성형' },
]

const KEY = 'bodyguard:figure'

export function readFigure(): Figure {
  try {
    return window.localStorage.getItem(KEY) === 'female' ? 'female' : 'male'
  } catch {
    return 'male'
  }
}

export function saveFigure(figure: Figure) {
  try {
    window.localStorage.setItem(KEY, figure)
  } catch {
    // 저장소를 못 쓰면 이번 화면에서만 바뀐다.
  }
}
