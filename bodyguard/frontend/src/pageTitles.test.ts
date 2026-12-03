import { expect, it } from 'vitest'
import { pageTitle } from './pageTitles'

it.each([
  ['/coach-notes', 'AI 코치 · BODYGUARD'],
  ['/changes', '변화 보기 · BODYGUARD'],
  ['/coach/neck', '스트레칭 코칭 · BODYGUARD'],
  ['/coach/neck/extra', '페이지를 찾을 수 없습니다 · BODYGUARD'],
  ['/constructor', '페이지를 찾을 수 없습니다 · BODYGUARD'],
  ['/__proto__', '페이지를 찾을 수 없습니다 · BODYGUARD'],
])('주소 %s의 탭 제목은 %s다', (path, title) => {
  expect(pageTitle(path)).toBe(title)
})
