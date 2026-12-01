// FR-R-03 자세 요약 API. 각도·비율·교정 안내 시간만 주고받는다(좌표·영상 아님).
import type { FormSummary } from '../stretch/form/insights'
import type { FormRecord } from '../stretch/form/trends'
import { ApiError } from './auth'
import { boundRecordRequest, type RecordBinding } from './recordBinding'
import { recordId } from './records'

const num = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max

export function parseFormSummary(value: unknown): FormSummary {
  const v = value as FormSummary
  if (
    !v ||
    typeof v !== 'object' ||
    v.version !== 'form-summary-v1' ||
    !Array.isArray(v.steps) ||
    !v.steps.length ||
    v.steps.length > 10 ||
    !Array.isArray(v.cues) ||
    v.cues.length > 6 ||
    !num(v.lost_ratio, 1) ||
    !v.steps.every(
      (s) =>
        typeof s.label === 'string' &&
        (s.unit === '°' || s.unit === '%') &&
        num(s.goal, 400) &&
        num(s.peak, 400) &&
        (s.hold_avg === null || num(s.hold_avg, 400)) &&
        (s.wobble === null || num(s.wobble, 200)) &&
        num(s.hold_ms, 86_400_000),
    ) ||
    !v.cues.every((c) => typeof c.text === 'string' && num(c.ms, 86_400_000))
  )
    throw new ApiError(503)
  return v
}

export async function saveFormSummary(
  id: string,
  summary: FormSummary,
  signal: AbortSignal,
  binding: RecordBinding,
): Promise<void> {
  if (!recordId(id)) throw new ApiError(404)
  parseFormSummary(
    await boundRecordRequest(`/records/stretch/${id}/form`, signal, binding, summary),
  )
}

export async function listFormSummaries(
  since: Date,
  signal: AbortSignal,
  binding: RecordBinding,
): Promise<FormRecord[]> {
  const query = new URLSearchParams({ start: since.toISOString() })
  const value = await boundRecordRequest(`/records/form?${query}`, signal, binding)
  if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items))
    throw new ApiError(503)
  return value.items.map((item: { motion_id?: unknown; ended_at?: unknown; form?: unknown }) => {
    if (typeof item.motion_id !== 'string' || typeof item.ended_at !== 'string')
      throw new ApiError(503)
    return { motionId: item.motion_id, endedAt: item.ended_at, form: parseFormSummary(item.form) }
  })
}
