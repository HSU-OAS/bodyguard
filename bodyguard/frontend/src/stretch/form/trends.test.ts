import { expect, it } from 'vitest'
import type { FormSummary } from './insights'
import { formTrends, sideOfLabel } from './trends'

const step = (label: string, peak: number, wobble: number | null = 1) => ({
  label,
  unit: '°' as const,
  goal: 18,
  peak,
  hold_avg: wobble === null ? null : peak - 2,
  wobble,
  hold_ms: wobble === null ? 0 : 5000,
})
const form = (steps: FormSummary['steps'], cues: FormSummary['cues'] = []): FormSummary => ({
  version: 'form-summary-v1',
  steps,
  cues,
  lost_ratio: 0,
})

it('labels sides without set numbers', () => {
  expect(sideOfLabel('2세트 오른쪽')).toBe('오른쪽')
  expect(sideOfLabel('왼팔')).toBe('왼팔')
  expect(sideOfLabel('3세트')).toBe('전체')
})

it('averages each side per record, reports the left-right gap and top corrections', () => {
  const t = formTrends([
    {
      motionId: 'neck-side',
      endedAt: '2026-12-02T01:00:00Z',
      form: form(
        [step('1세트 왼쪽', 20), step('1세트 오른쪽', 14, null), step('2세트 왼쪽', 24)],
        [{ text: '어깨가 따라 올라갔어요', ms: 3000 }],
      ),
    },
    {
      motionId: 'neck-side',
      endedAt: '2026-12-01T01:00:00Z',
      form: form(
        [step('왼쪽', 22), step('오른쪽', 18, 3)],
        [
          { text: '어깨가 따라 올라갔어요', ms: 1000 },
          { text: '반대 방향이에요', ms: 500 },
        ],
      ),
    },
    { motionId: 'arm-overhead', endedAt: '2026-12-01T02:00:00Z', form: form([step('왼팔', 140)]) },
  ])
  const neck = t.motions[0]
  expect(neck.motionId).toBe('neck-side')
  expect(neck.records).toBe(2)
  expect(neck.sides).toEqual([
    { side: '왼쪽', unit: '°', goal: 18, peakAvg: 23, reachedShare: 1, wobbleAvg: 1, count: 2 },
    { side: '오른쪽', unit: '°', goal: 18, peakAvg: 16, reachedShare: 0.5, wobbleAvg: 3, count: 2 },
  ])
  expect(neck.gap).toBe(7)
  expect(t.motions[1].gap).toBeNull()
  expect(t.cues).toEqual([
    { text: '어깨가 따라 올라갔어요', ms: 4000, records: 2 },
    { text: '반대 방향이에요', ms: 500, records: 1 },
  ])
})

it('drops impossible saved peaks such as a 170° neck tilt', () => {
  const t = formTrends([
    { motionId: 'neck-side', endedAt: 'x', form: form([step('왼쪽', 170), step('오른쪽', 20)]) },
    { motionId: 'neck-side', endedAt: 'y', form: form([step('왼쪽', 30)]) },
  ])
  expect(t.motions[0].sides.find((s) => s.side === '왼쪽')?.peakAvg).toBe(30)
})
