import { afterEach, expect, it, vi } from 'vitest'
import { resetWarmup, WARM_URLS, warmPoseAssets } from './warmup'

afterEach(() => {
  resetWarmup()
  vi.unstubAllGlobals()
})

it('fetches the coaching pose files once, when the browser is idle', async () => {
  const fetcher = vi.fn(
    async (_url: string, _init?: RequestInit) => new Response(new ArrayBuffer(1)),
  )
  vi.stubGlobal('fetch', fetcher)
  const tasks: (() => void)[] = []
  expect(warmPoseAssets((t) => tasks.push(t))).toBe(true)
  expect(fetcher).not.toHaveBeenCalled()
  for (const t of tasks) t()
  expect(fetcher.mock.calls.map((c) => c[0])).toEqual([...WARM_URLS])
  expect(warmPoseAssets(() => {})).toBe(false)
})

it('does nothing in data saver mode and ignores network errors', () => {
  vi.stubGlobal('navigator', { ...navigator, connection: { saveData: true } })
  expect(warmPoseAssets((t) => t())).toBe(false)
  vi.unstubAllGlobals()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Promise.reject(new Error('offline'))),
  )
  expect(() => warmPoseAssets((t) => t())).not.toThrow()
})
