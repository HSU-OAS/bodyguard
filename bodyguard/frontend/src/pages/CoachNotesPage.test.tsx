// @vitest-environment happy-dom
// FR-21 AI 코치: 최근 기록 설명을 서버에 요청하고 AI/기본 요약을 구분해 보여 준다.
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth'
import { CoachNotesPage } from './CoachNotesPage'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('asks the server for a recent summary and shows it with its source', async () => {
  const posts: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string, init?: RequestInit) => {
      if (path === '/api/v1/explain/recent' && init?.method === 'POST') {
        posts.push(path)
        return Promise.resolve(
          new Response(
            JSON.stringify({ text: '최근 14일 중 3일 스트레칭했어요.', source: 'basic' }),
            { status: 200 },
          ),
        )
      }
      return Promise.resolve(
        new Response(
          JSON.stringify(
            path.endsWith('/csrf')
              ? { csrf_token: 'a'.repeat(64) }
              : { id: '11111111-1111-4111-8111-111111111111', email: 'fixture@example.com' },
          ),
          { status: 200 },
        ),
      )
    }),
  )
  render(
    <MemoryRouter>
      <AuthProvider>
        <CoachNotesPage />
      </AuthProvider>
    </MemoryRouter>,
  )
  expect(screen.getByRole('heading', { name: 'AI 코치', level: 1 })).toBeTruthy()
  expect(await screen.findByText('최근 14일 중 3일 스트레칭했어요.')).toBeTruthy()
  expect(screen.getByText('기본 요약')).toBeTruthy()
  expect(posts).toEqual(['/api/v1/explain/recent'])
  expect(screen.getByRole('link', { name: '날짜별 변화 보기' }).getAttribute('href')).toBe(
    '/changes',
  )
})
