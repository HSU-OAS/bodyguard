import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { CUE_TIPS, formAdvice } from './tips'
import type { MotionTrend } from './trends'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

it('has fixed advice for every correction cue, identical to the server', () => {
  const cues = new Set(
    [...read('./motions.ts').matchAll(/say\('bad', '([^']+)'/g)].map((m) => m[1]),
  )
  expect(cues.size).toBeGreaterThan(0)
  expect(new Set(Object.keys(CUE_TIPS))).toEqual(cues)
  // 서버 설명(AI 코치)과 같은 문장을 쓴다.
  const server = read('../../../../backend/app/explain.py')
  for (const { seen, tip } of Object.values(CUE_TIPS)) {
    expect(server).toContain(`"${seen}"`)
    expect(server).toContain(`"${tip}"`)
    expect(seen + tip).not.toMatch(/\d|진단|통증|치료|효과/)
  }
})

const neck = (left: number, right: number): MotionTrend => ({
  motionId: 'neck-side',
  records: 2,
  sides: [
    { side: '왼쪽', unit: '°', goal: 15, peakAvg: left, reachedShare: 1, wobbleAvg: 1, count: 2 },
    {
      side: '오른쪽',
      unit: '°',
      goal: 15,
      peakAvg: right,
      reachedShare: 1,
      wobbleAvg: 1,
      count: 2,
    },
  ],
  gap: Math.abs(left - right),
})
const label = () => '목 옆으로 기울이기'

it('names the side that moved less first, then the most frequent cue', () => {
  const advice = formAdvice([neck(24, 16)], [{ text: '어깨가 따라 올라갔어요' }], label)
  expect(advice[0].seen).toBe('목 옆으로 기울이기에서 오른쪽이 왼쪽보다 덜 움직였어요.')
  expect(advice[0].tip).toMatch(/^오른쪽 차례에는/)
  expect(advice[1]).toEqual(CUE_TIPS['어깨가 따라 올라갔어요'])
})

it('skips small side gaps and unknown cues', () => {
  expect(formAdvice([neck(27, 23)], [{ text: '모르는 안내' }], label)).toEqual([])
  expect(formAdvice([], [{ text: '반대 방향이에요' }], label)).toEqual([
    CUE_TIPS['반대 방향이에요'],
  ])
})
