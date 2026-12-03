// FR-21/IF-06: 저장한 기록 설명. 서버가 DB 기록으로 만든 문장만 받는다. 판정이 아니다.
import { ApiError } from './auth'
import { boundRecordRequest, type RecordBinding } from './recordBinding'
import { recordId } from './records'

export type Explanation = Readonly<{ text: string; source: 'ai' | 'basic' }>

export function parseExplanation(value: unknown): Explanation {
  if (
    !value ||
    typeof value !== 'object' ||
    !('text' in value) ||
    !('source' in value) ||
    typeof value.text !== 'string' ||
    !value.text.trim() ||
    value.text.length > 400 ||
    (value.source !== 'ai' && value.source !== 'basic')
  )
    throw new ApiError(503)
  return { text: value.text.trim(), source: value.source }
}

export async function explainRecord(
  id: string,
  signal: AbortSignal,
  binding: RecordBinding,
): Promise<Explanation> {
  if (!recordId(id)) throw new ApiError(404)
  return parseExplanation(await boundRecordRequest(`/explain/record/${id}`, signal, binding, {}))
}

export async function explainRecent(
  signal: AbortSignal,
  binding: RecordBinding,
): Promise<Explanation> {
  return parseExplanation(await boundRecordRequest('/explain/recent', signal, binding, {}))
}

/** AI 코치 모델을 미리 올려 두라고 알린다. 결과는 쓰지 않는다(사용자 보고 2026-12-03). */
export async function warmCoach(signal: AbortSignal, binding: RecordBinding): Promise<void> {
  await boundRecordRequest('/explain/warm', signal, binding, {})
}
