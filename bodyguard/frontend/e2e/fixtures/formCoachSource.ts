// FR-S-02/03·FR-R-03: 계산으로 만든 관절 좌표만 내보내는 카메라·워커·영상 소스 대역. 실제 카메라가 아니다.
import type { ResourceContext } from '../../src/coaching/resources'
import { type FrameSpec, screenFrame } from '../../src/stretch/form/testFrames'

declare global {
  interface Window {
    formCoachFixture: {
      spec: FrameSpec
      empty: boolean
      cameras: number
      stops: number
      workers: number
      workerStops: number
      reads: number
    }
  }
}
window.formCoachFixture ??= {
  spec: {},
  empty: false,
  cameras: 0,
  stops: 0,
  workers: 0,
  workerStops: 0,
  reads: 0,
}
const W = 800
const H = 600

export async function openCamera() {
  window.formCoachFixture.cameras++
  return { getTracks: () => [] } as unknown as MediaStream
}
export function closeCamera() {
  window.formCoachFixture.stops++
}
export function cameraErrorKind() {
  return 'unknown' as const
}
export async function createWorkerPoseInference() {
  window.formCoachFixture.workers++
  return {
    detect() {
      throw new Error('Fixture source must replace capture')
    },
    dispose() {
      window.formCoachFixture.workerStops++
    },
  }
}
export function createVideoPoseSource(context: ResourceContext) {
  let sequence = 0
  let closed = false
  return {
    async read() {
      if (closed || context.signal.aborted) return null
      const f = window.formCoachFixture
      f.reads++
      const screen = screenFrame(f.spec)
      const points = Array.from({ length: 33 }, (_, i) => {
        const q = screen[i as keyof typeof screen]
        return q
          ? { x: 1 - q.x / W, y: q.y / H, z: 0, visibility: q.v }
          : { x: 0.5, y: 0.5, z: 0, visibility: 0 }
      })
      // 실제 카메라처럼 다음 화면까지 기다린다.
      await new Promise((resolve) => setTimeout(resolve, 30))
      return {
        generation: context.generation,
        sequence: ++sequence,
        at: performance.now(),
        image: { width: W, height: H, imageIsMirrored: false },
        result: {
          landmarks: f.empty ? [] : [points],
          worldLandmarks: f.empty ? [] : [points.map((p) => ({ ...p, x: p.x - 0.5 }))],
          headOrientation: null,
          hands: [],
        },
      }
    },
    async dispose() {
      closed = true
    },
  }
}
