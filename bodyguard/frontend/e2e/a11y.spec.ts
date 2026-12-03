// NFR-06 접근성: 실제 화면을 axe-core(WCAG 2.1 A·AA 규칙)로 검사하고, 키보드 Tab 이동과 초점 표시를 확인한다.
// 자동 검사로 찾을 수 있는 문제만 다룬다. 화면 낭독기 실제 사용 평가는 아니다.
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { type BrowserContext, expect, type Page, test } from '@playwright/test'

const origin = 'http://localhost:4173'
const mailbox = process.env.BODYGUARD_TEST_MAILBOX
if (!mailbox?.startsWith('/private/tmp/bodyguard-browser-'))
  throw new Error('Owned mailbox required')

test.beforeEach(async ({ context }) => {
  // 실제 카메라는 쓰지 않는다.
  await context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('No physical camera'))
  })
})

async function join(context: BrowserContext) {
  const csrf = async () =>
    (await (await context.request.get(`${origin}/api/v1/auth/csrf`)).json()).csrf_token
  const email = `a11y-${randomUUID()}@example.com`
  const response = await context.request.post(`${origin}/api/v1/auth/signup`, {
    headers: { Origin: origin, 'X-CSRF-Token': await csrf() },
    data: { email, password: '접근성 점검 격리 시험 비밀번호 12345' },
  })
  expect(response.status()).toBe(202)
  let code = ''
  await expect
    .poll(() => {
      code = JSON.parse(readFileSync(mailbox as string, 'utf8'))[email] ?? ''
      return /^[0-9]{6}$/.test(code)
    })
    .toBe(true)
  const verified = await context.request.post(`${origin}/api/v1/auth/verify`, {
    headers: { Origin: origin, 'X-CSRF-Token': await csrf() },
    data: { challenge_id: (await response.json()).challenge_id, code },
  })
  expect(verified.status()).toBe(201)
}

async function audit(page: Page, path: string) {
  // 첫 화면은 인형 애니메이션이 계속 돌아 networkidle을 기다리지 않는다.
  await page.goto(path, { waitUntil: 'load' })
  await expect(page.locator('main, [role="main"]').first()).toBeVisible()
  await page.waitForTimeout(800)
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  return result.violations.map((v) => ({
    path,
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
  }))
}

/** Tab으로 옮겨 다니며 초점이 간 요소마다 이름과 보이는 초점 표시가 있는지 본다 */
async function tabWalk(page: Page, steps = 25) {
  const problems: string[] = []
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab')
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const s = getComputedStyle(el)
      const name =
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        (el as HTMLInputElement).labels?.[0]?.textContent ||
        el.textContent ||
        ''
      const ring =
        (s.outlineStyle !== 'none' && Number.parseFloat(s.outlineWidth) > 0) ||
        s.boxShadow !== 'none'
      return { tag: el.tagName, name: name.trim().slice(0, 30), ring }
    })
    if (!info) continue
    if (!info.name) problems.push(`이름 없음: ${info.tag}`)
    if (!info.ring) problems.push(`초점 표시 없음: ${info.tag} ${info.name}`)
  }
  return problems
}

test('A11Y public screens pass WCAG 2.1 A/AA automated rules and keyboard focus', async ({
  page,
}) => {
  const found = []
  for (const path of ['/', '/login', '/signup', '/password/forgot', '/help', '/data'])
    found.push(...(await audit(page, path)))
  await page.goto('/login')
  const keys = await tabWalk(page, 12)
  expect(found).toEqual([])
  expect(keys).toEqual([])
})

test('A11Y member screens pass WCAG 2.1 A/AA automated rules and keyboard focus', async ({
  context,
  page,
}) => {
  await join(context)
  const found = []
  for (const path of [
    '/start',
    '/records',
    '/changes',
    '/coach-notes',
    '/account',
    '/account/profile',
    '/coach/neck',
  ])
    found.push(...(await audit(page, path)))
  await page.goto('/start', { waitUntil: 'load' })
  await expect(page.locator('main, [role="main"]').first()).toBeVisible()
  const keys = await tabWalk(page, 30)
  expect(found).toEqual([])
  expect(keys).toEqual([])
})
