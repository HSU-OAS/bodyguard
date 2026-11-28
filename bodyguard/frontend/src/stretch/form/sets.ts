// FR-S-02 (사용자 요청 2026-11-29): 고른 세트 수만큼 동작 단계를 반복한다.
// 좌우 동작은 한 세트 = 왼쪽·오른쪽, 세트형 동작(set1, set2…)은 한 세트 = 한 번 유지.
import type { FormMotion, FormStep } from './types'

export const MAX_SETS = 5

const setStyle = (m: FormMotion) => m.steps.every((s) => /^set\d+$/.test(s.id))

export const defaultSets = (m: FormMotion): number => (setStyle(m) ? m.steps.length : 1)

export function clampSets(raw: string | null | undefined, m: FormMotion): number {
  const n = Number(raw)
  return raw != null && Number.isInteger(n) && n >= 1 && n <= MAX_SETS ? n : defaultSets(m)
}

export function withSets(m: FormMotion, sets: number): FormMotion {
  if (setStyle(m)) {
    const base = m.steps[0]
    return {
      ...m,
      steps: Array.from({ length: sets }, (_, k) => ({
        ...base,
        id: `set${k + 1}`,
        label: `${k + 1}세트`,
      })),
    }
  }
  if (sets === 1) return m
  const steps: FormStep[] = []
  for (let k = 1; k <= sets; k++)
    for (const s of m.steps) steps.push({ ...s, id: `${s.id}-${k}`, label: `${k}세트 ${s.label}` })
  return { ...m, steps }
}
