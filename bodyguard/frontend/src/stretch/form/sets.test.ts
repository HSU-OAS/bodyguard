// FR-S-02: 사용자가 고른 세트 수만큼 동작 단계를 반복한다.
import { expect, it } from 'vitest'
import { FORM_MOTIONS } from './motions'
import { clampSets, defaultSets, MAX_SETS, withSets } from './sets'

it('좌우 동작은 한 세트가 왼쪽·오른쪽이고 세트마다 반복한다', () => {
  const m = withSets(FORM_MOTIONS.neck, 3)
  expect(m.steps.map((s) => s.id)).toEqual([
    'left-1',
    'right-1',
    'left-2',
    'right-2',
    'left-3',
    'right-3',
  ])
  expect(m.steps[3].label).toBe('2세트 오른쪽')
  expect(defaultSets(FORM_MOTIONS.neck)).toBe(1)
})

it('한 세트짜리 좌우 동작은 원래 단계를 그대로 쓴다', () => {
  expect(withSets(FORM_MOTIONS.neck, 1)).toBe(FORM_MOTIONS.neck)
})

it('세트형 동작은 세트 수만큼 단계를 만든다', () => {
  const m = withSets(FORM_MOTIONS.shrug, 4)
  expect(m.steps.map((s) => s.label)).toEqual(['1세트', '2세트', '3세트', '4세트'])
  expect(new Set(m.steps.map((s) => s.id)).size).toBe(4)
  expect(defaultSets(FORM_MOTIONS.shrug)).toBe(2)
})

it('반복한 오른쪽 단계도 오른쪽 시범을 보여 준다', () => {
  const m = withSets(FORM_MOTIONS.neck, 2)
  const right = m.demo(1, m.steps[3])
  const left = m.demo(1, m.steps[2])
  expect(right).toEqual(FORM_MOTIONS.neck.demo(1, FORM_MOTIONS.neck.steps[1]))
  expect(left).toEqual(FORM_MOTIONS.neck.demo(1, FORM_MOTIONS.neck.steps[0]))
})

it('세트 수는 1~최대 사이 정수만 받고 아니면 기본값', () => {
  expect(clampSets('3', FORM_MOTIONS.neck)).toBe(3)
  expect(clampSets(null, FORM_MOTIONS.shrug)).toBe(2)
  expect(clampSets('0', FORM_MOTIONS.neck)).toBe(1)
  expect(clampSets(String(MAX_SETS + 1), FORM_MOTIONS.neck)).toBe(1)
  expect(clampSets('2.5', FORM_MOTIONS.neck)).toBe(1)
})
