// FR-S-02/03·FR-R-03·FR-U-04: 실제 화면·판정·목각 인형·API·SQL. 관절 좌표만 계산으로 만든다.
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { type BrowserContext, expect, type Page, test } from '@playwright/test'
import type { FrameSpec } from '../src/stretch/form/testFrames'

const origin = 'http://localhost:4173'
const mailbox = process.env.BODYGUARD_TEST_MAILBOX
if (!mailbox?.startsWith('/private/tmp/bodyguard-browser-'))
  throw new Error('Owned mailbox required')
let bodies: string[], errors: string[], unexpected: number
test.beforeEach(async ({ context, page }) => {
  bodies = []
  errors = []
  unexpected = 0
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin !== origin || /\.wasm|mediapipe|tasks-vision/.test(url.pathname)) unexpected++
    if (url.pathname === '/api/v1/records/stretch' && request.method() === 'POST')
      bodies.push(request.postData() ?? '')
  })
  page.on('worker', () => unexpected++)
  page.on('pageerror', (error) => errors.push(`${error.name}: ${error.message}`))
  await context.exposeBinding('unexpectedPhysicalCamera', () => unexpected++)
  await context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      void (
        window as unknown as { unexpectedPhysicalCamera(): Promise<void> }
      ).unexpectedPhysicalCamera()
      return Promise.reject(new Error('Forbidden physical camera'))
    }
  })
})
test.afterEach(async ({ page }) => {
  expect(unexpected).toBe(0)
  expect(errors).toEqual([])
  // 개인 정보는 브라우저 저장소에 남기지 않는다. 세트 수·인형 모양 같은 화면 설정만 허용한다.
  const kept = await page.evaluate(
    () => [Object.keys(localStorage), sessionStorage.length] as const,
  )
  expect(kept[0].every((k) => /^bodyguard:(sets:[a-z]+|figure)$/.test(k))).toBe(true)
  expect(kept[1]).toBe(0)
})

async function join(context: BrowserContext) {
  const csrf = async () =>
    (await (await context.request.get(`${origin}/api/v1/auth/csrf`)).json()).csrf_token
  const email = `form-coach-${randomUUID()}@example.com`
  const response = await context.request.post(`${origin}/api/v1/auth/signup`, {
    headers: { Origin: origin, 'X-CSRF-Token': await csrf() },
    data: { email, password: '목각 인형 코칭 격리 시험 비밀번호 12345' },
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
async function pose(page: Page, spec: FrameSpec, empty = false) {
  // 코칭 화면 묶음을 늦게 불러오므로 대역 객체가 생길 때까지 기다린다.
  await page.waitForFunction(() => window.formCoachFixture !== undefined)
  await page.evaluate(([spec, empty]) => Object.assign(window.formCoachFixture, { spec, empty }), [
    spec,
    empty,
  ] as const)
}
const caption = (page: Page) => page.locator('.fc-caption b')
/** 무대 캔버스에서 '나' 인형이 서는 띠의 밝은 픽셀 비율. 같은 프레임의 그리기 뒤에 읽는다 */
const meBrightShare = (page: Page, band: [number, number] = [0.25, 0.9]) =>
  page.evaluate(
    ([from, to]) =>
      new Promise<number>((resolve) =>
        requestAnimationFrame(() => {
          const c = document.querySelector<HTMLCanvasElement>(
            'canvas[aria-label="내 움직임과 시범 아바타"]',
          )
          const gl = c?.getContext('webgl2')
          if (!gl) return resolve(-1)
          const w = gl.drawingBufferWidth
          const h = gl.drawingBufferHeight
          const x0 = Math.floor(w * 0.3)
          const x1 = Math.floor(w * 0.58)
          const y0 = Math.floor(h * from)
          const y1 = Math.floor(h * to)
          const px = new Uint8Array((x1 - x0) * (y1 - y0) * 4)
          gl.readPixels(x0, y0, x1 - x0, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, px)
          let bright = 0
          for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 330) bright++
          resolve(bright / ((x1 - x0) * (y1 - y0)))
        }),
      ),
    band,
  )

async function startNeck(page: Page) {
  await page.goto('/coach/neck')
  await expect(page.getByRole('heading', { name: '목 옆으로 기울이기', level: 1 })).toBeVisible()
  await expect(
    page.getByText('영상은 이 브라우저 안에서만 처리되며 저장·전송되지 않습니다.'),
  ).toBeVisible()
  await pose(page, {})
  await page.getByRole('button', { name: '목 옆으로 기울이기 시작하기' }).click()
  await expect(page.getByRole('button', { name: '일시정지' })).toBeVisible()
}

test('F01 calibrates, coaches both sides, saves a real record and opens it', async ({
  page,
  context,
}, info) => {
  await join(context)
  await startNeck(page)
  // 기준을 잡은 뒤 오른쪽으로 기울이면 반대 방향이라고 안내한다.
  await expect(caption(page)).not.toHaveText('정면을 보고 잠시 그대로 있어 주세요', {
    timeout: 15_000,
  })
  await pose(page, { tilt: -25 })
  await expect(caption(page)).toHaveText('반대 방향이에요')
  await page.screenshot({ path: info.outputPath('wrong-direction.png') })
  await pose(page, { tilt: 25 })
  await expect(caption(page)).toHaveText('좋아요, 그대로 유지하세요')
  await page.screenshot({ path: info.outputPath('holding-left.png') })
  await expect(caption(page)).toHaveText('좋아요! 천천히 처음 자세로 돌아오세요', {
    timeout: 12_000,
  })
  await pose(page, {})
  await expect(page.locator('.fc-steps li[aria-current="step"]')).toHaveText('오른쪽')
  // 단계 표시는 먼저 바뀌고, 정면으로 돌아온 것을 확인해야 오른쪽 수행이 시작된다.
  await expect(page.locator('.fc-phase')).toHaveText('오른쪽 · 수행')
  await pose(page, { tilt: -25 })
  await expect(caption(page)).toHaveText('좋아요! 천천히 처음 자세로 돌아오세요', {
    timeout: 12_000,
  })
  await pose(page, {})
  await expect(page.getByRole('heading', { name: '스트레칭을 마쳤어요' })).toBeFocused()
  await expect(page.getByText(/왼쪽 · 완료/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('completed.png') })
  expect(bodies).toHaveLength(0)
  await page.getByRole('button', { name: '기록 저장' }).click()
  await expect(page.getByText('기록을 저장했습니다.')).toBeVisible()
  expect(bodies).toHaveLength(1)
  const row = JSON.parse(bodies[0])
  expect(Object.keys(row).sort()).toEqual(
    [
      'id',
      'motion_id',
      'protocol_version',
      'started_at',
      'ended_at',
      'outcome',
      'observed_ms',
      'repetitions',
    ].sort(),
  )
  expect(row).toMatchObject({
    motion_id: 'neck-side',
    protocol_version: 'form-candidate-v2',
    outcome: 'completed',
  })
  expect(row.observed_ms).toBeGreaterThanOrEqual(10_000)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const f = window.formCoachFixture
        return f.cameras === f.stops && f.workers === f.workerStops
      }),
    )
    .toBe(true)
  await page.getByRole('link', { name: '저장한 기록 보기' }).click()
  await expect(page.getByRole('heading', { name: '수행 기록 상세', exact: true })).toBeVisible()
  await expect(page.getByText('목 옆으로 기울이기').first()).toBeVisible()
  await page.screenshot({ path: info.outputPath('record-detail.png'), fullPage: true })
  // 홈 인사 영역은 방금 저장한 기록을 최근 7일 요약에 반영한다.
  await page.goto('/start')
  await expect(page.getByText(/^최근 7일 1회 · \d+(초|분)$/)).toBeVisible()
})

test('F04 home: choose a motion, preview it and start coaching; panels clear the mannequin', async ({
  page,
  context,
}, info) => {
  await join(context)
  for (const [width, height] of [
    [1280, 760],
    [1512, 920],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/start')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/form-coach-.+님$/)
    await expect(page.getByRole('navigation', { name: '메뉴' })).toBeVisible()
    // 썸네일 5개가 그려질 때까지 기다린다(팔 교차 어깨 늘이기는 2026-12-02에 뺐다).
    await expect(page.locator('.sh-card .thumb canvas')).toHaveCount(5, { timeout: 10_000 })
    const left = await page.locator('.sh-panel.left').boundingBox()
    const right = await page.locator('.sh-panel.right').boundingBox()
    expect(left && right).toBeTruthy()
    // 가운데 인형(화면 가운데 ±14%)을 두 패널이 가리지 않는다.
    expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThan(width * 0.36)
    expect(right?.x ?? width).toBeGreaterThan(width * 0.64)
    // 패널은 위 머리줄(로고·계정)과 아래 바닥글 사이에 들어간다.
    for (const box of [left, right]) {
      expect(box?.y ?? 0).toBeGreaterThanOrEqual(84)
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(height - 40)
    }
    await page.screenshot({ path: info.outputPath(`home-${width}x${height}.png`) })
  }
  const cards = page.getByRole('group', { name: '스트레칭 고르기' })
  await cards.getByRole('button', { name: /옆구리/ }).click()
  await expect(page.getByText('팔을 머리 위로 뻗고 반대쪽으로 몸을 기울여요.')).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('home-selected.png') })
  await page.getByRole('button', { name: '옆구리 늘이기 시작하기' }).click()
  await expect(page).toHaveURL(/\/coach\/side(\?sets=[1-5])?$/)
  await expect(page.getByRole('heading', { name: '옆구리 늘이기', level: 1 })).toBeVisible()
  await page.getByRole('link', { name: '홈으로' }).click()
  await expect(page).toHaveURL(/\/start$/)
  await page
    .getByRole('navigation', { name: '메뉴' })
    .getByRole('link', { name: /스트레칭 기록/ })
    .click()
  await expect(page).toHaveURL(/\/records$/)
})

test('F02 keeps drawing my mannequin when the arms leave the frame; never passes an unseen arm', async ({
  page,
  context,
}, info) => {
  await join(context)
  await page.goto('/coach/overhead')
  await pose(page, {})
  await page.getByRole('button', { name: '팔 위로 뻗기 시작하기' }).click()
  await expect(caption(page)).not.toHaveText('정면을 보고 잠시 그대로 있어 주세요', {
    timeout: 15_000,
  })
  // 머리·어깨 높이 띠: 팔을 내린 '나' 인형과, 팔이 화면 밖일 때가 같아야 한다(휴식 자세 유지).
  const HEAD_BAND: [number, number] = [0.6, 0.8]
  await page.waitForTimeout(800)
  const restBand = await meBrightShare(page, HEAD_BAND)
  await pose(page, { hideArms: true })
  await expect(caption(page)).toHaveText('왼팔 전체가 보이게 해 주세요')
  await page.waitForTimeout(6000)
  await expect(page.locator('.fc-steps li[aria-current="step"]')).toHaveText('왼팔')
  expect(await meBrightShare(page)).toBeGreaterThan(0.02)
  expect(Math.abs((await meBrightShare(page, HEAD_BAND)) - restBand)).toBeLessThan(0.01)
  await page.screenshot({ path: info.outputPath('arms-off-frame.png') })
  await page.getByRole('button', { name: '끝내기' }).click()
  await expect(page.getByRole('heading', { name: '중간에 끝냈습니다' })).toBeVisible()
})

test('F03 leaving the tab ends the run without a result to save', async ({ page, context }) => {
  await join(context)
  await startNeck(page)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByRole('button', { name: '일시정지' })).toBeHidden()
  await expect(page.getByRole('button', { name: '기록 저장' })).toBeHidden()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const f = window.formCoachFixture
        return f.cameras === f.stops && f.workers === f.workerStops
      }),
    )
    .toBe(true)
  expect(bodies).toHaveLength(0)
})
