// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { AiSummary } from './AiSummary'

afterEach(cleanup)

it('shows a wait message, then labels an AI summary as not a judgement', async () => {
  let resolve: (v: { text: string; source: 'ai' }) => void = () => {}
  render(<AiSummary reloadKey="a" load={() => new Promise((r) => (resolve = r))} />)
  expect(screen.getByRole('status').textContent).toBe('요약을 만드는 중이에요')
  resolve({ text: '목 옆으로 기울이기를 끝까지 마쳤어요.', source: 'ai' })
  expect(await screen.findByText('AI 요약')).toBeTruthy()
  expect(screen.getByText('목 옆으로 기울이기를 끝까지 마쳤어요.')).toBeTruthy()
  expect(screen.getByText(/자세 판정이 아니에요/)).toBeTruthy()
})

it('labels the rule-based fallback as a basic summary', async () => {
  render(
    <AiSummary
      reloadKey="b"
      load={() => Promise.resolve({ text: '기본 문장', source: 'basic' })}
    />,
  )
  expect(await screen.findByText('기본 요약')).toBeTruthy()
  expect(screen.queryByText(/자세 판정이 아니에요/)).toBeNull()
})

it('hides itself when the summary cannot be loaded', async () => {
  const { container } = render(
    <AiSummary reloadKey="c" load={() => Promise.reject(new Error('down'))} />,
  )
  await new Promise((r) => setTimeout(r, 0))
  expect(container.textContent).toBe('')
})
