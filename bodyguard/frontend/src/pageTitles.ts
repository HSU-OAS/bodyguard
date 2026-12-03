// NFR-08 탭 제목: 화면 주소(소문자, 끝 / 없음)별 제목. 기록·계정 하위 화면처럼 스스로 제목을 붙이는 화면은
// App이 이 함수를 부르지 않는다. 목록에 없는 주소는 "페이지를 찾을 수 없습니다"가 된다.
const TITLES = new Map<string, string>([
  ['/', '서비스 소개'],
  ['/login', '로그인'],
  ['/signup', '이메일 가입'],
  ['/password/forgot', '계정 복구'],
  ['/password/reset', '계정 복구'],
  ['/explore', '스트레칭 시작 경로'],
  ['/start', '내 시작'],
  ['/account', '내 계정'],
  ['/changes', '변화 보기'],
  ['/coach-notes', 'AI 코치'],
  ['/help', '도움말'],
  ['/data', '카메라와 데이터 안내'],
])

export function pageTitle(pagePath: string): string {
  const name =
    TITLES.get(pagePath) ??
    (/^\/coach\/[^/]+$/.test(pagePath) ? '스트레칭 코칭' : '페이지를 찾을 수 없습니다')
  return `${name} · BODYGUARD`
}
