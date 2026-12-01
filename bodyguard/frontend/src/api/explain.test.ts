import { describe, expect, it } from 'vitest'
import { parseExplanation } from './explain'

describe('parseExplanation', () => {
  it('accepts an AI or basic sentence', () => {
    expect(parseExplanation({ text: ' 잘했어요. ', source: 'ai' })).toEqual({
      text: '잘했어요.',
      source: 'ai',
    })
    expect(parseExplanation({ text: '기본 문구', source: 'basic' }).source).toBe('basic')
  })

  it.each([
    null,
    {},
    { text: '', source: 'ai' },
    { text: 'x'.repeat(401), source: 'ai' },
    { text: '문장', source: 'llm' },
    { text: 3, source: 'ai' },
  ])('rejects malformed replies %#', (value) => {
    expect(() => parseExplanation(value)).toThrow()
  })
})
