// FR-A-01·FR-S-02 카메라 창 위 2D 안내: 고스트 머리·팔(목표), 각도 호, 어깨 높이 막대, 점선 원.
// 거울 화면 좌표로 그린다. 영상과 좌표는 이 캔버스 밖으로 나가지 않는다.

import { FORM_THRESHOLDS as T } from '../posture/thresholds'
import { leanDeg } from '../stretch/form/measure'
import type {
  Arm,
  Baseline,
  FormMotion,
  FormResult,
  FormStep,
  Measure,
  Tone,
} from '../stretch/form/types'

type Xy = { x: number; y: number }
export type OverlayInput = Readonly<{
  m: Measure
  b: Baseline
  motion: FormMotion
  step: FormStep
  result: FormResult
  /** 유지 단계에서 아직 바르지 않을 때 목표(고스트)를 보여 준다 */
  guide: boolean
  now: number
}>

const COLOR: Record<Tone, string> = {
  ok: '#19c27e',
  warn: '#ffb020',
  bad: '#ff5a5f',
  idle: 'rgba(255,255,255,.9)',
}
const SOFT = 'rgba(255,255,255,.75)'
const GHOST = 'rgba(255,255,255,.95)'
const rad = (d: number) => (d * Math.PI) / 180
const dist = (a: Xy, b: Xy) => Math.hypot(a.x - b.x, a.y - b.y)
type Frame = { up: Xy; side: { left: Xy; right: Xy } }
const VERTICAL: Frame = {
  up: { x: 0, y: -1 },
  side: { left: { x: -1, y: 0 }, right: { x: 1, y: 0 } },
}

/** 몸의 위 방향에서 d도(사용자 왼쪽 +) 돌린 방향 */
function dirAt(f: Frame, d: number): Xy {
  const w = d >= 0 ? f.side.left : f.side.right
  const a = rad(Math.abs(d))
  const x = f.up.x * Math.cos(a) + w.x * Math.sin(a)
  const y = f.up.y * Math.cos(a) + w.y * Math.sin(a)
  const l = Math.hypot(x, y)
  return { x: x / l, y: y / l }
}

export function drawOverlay(ctx: CanvasRenderingContext2D, o: OverlayInput) {
  const flow = (o.now / 30) % 24

  function stroke(
    path: () => void,
    color: string,
    width: number,
    glow = 0,
    dash?: number[],
    offset = 0,
  ) {
    ctx.save()
    ctx.strokeStyle = 'rgba(9,14,26,.32)'
    ctx.lineWidth = width + 4
    ctx.lineCap = 'round'
    if (dash) {
      ctx.setLineDash(dash)
      ctx.lineDashOffset = offset
    }
    ctx.beginPath()
    path()
    ctx.stroke()
    ctx.restore()
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    if (glow) {
      ctx.shadowColor = color
      ctx.shadowBlur = glow
    }
    if (dash) {
      ctx.setLineDash(dash)
      ctx.lineDashOffset = offset
    }
    ctx.beginPath()
    path()
    ctx.stroke()
    ctx.restore()
  }
  const seg = (
    a: Xy,
    b: Xy,
    color: string,
    width = 4,
    glow = 12,
    dash?: number[],
    offset?: number,
  ) =>
    stroke(
      () => {
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
      },
      color,
      width,
      glow,
      dash,
      offset,
    )
  function joint(p: Xy, color: string, r = 8) {
    ctx.save()
    ctx.fillStyle = 'rgba(9,14,26,.3)'
    ctx.beginPath()
    ctx.arc(p.x, p.y, r + 2.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.shadowBlur = 0
    ctx.beginPath()
    ctx.arc(p.x, p.y, r * 0.42, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  function dashedRing(draw: () => void, fill: string, wide: number) {
    ctx.save()
    ctx.fillStyle = fill
    ctx.beginPath()
    draw()
    ctx.fill()
    ctx.setLineDash([3, 8])
    ctx.lineCap = 'round'
    ctx.lineWidth = wide
    ctx.strokeStyle = 'rgba(9,14,26,.3)'
    ctx.beginPath()
    draw()
    ctx.stroke()
    ctx.lineWidth = 3
    ctx.strokeStyle = GHOST
    ctx.beginPath()
    draw()
    ctx.stroke()
    ctx.restore()
  }
  const ghostDot = (p: Xy, r: number) =>
    dashedRing(() => ctx.arc(p.x, p.y, r, 0, Math.PI * 2), 'rgba(255,255,255,.14)', 6)
  function headOutline(center: Xy, dir: Xy, color: string | null) {
    const rx = m.earSpan * 0.78
    const ry = m.earSpan * 1.02
    ctx.save()
    ctx.translate(center.x, center.y)
    ctx.rotate(Math.atan2(dir.y, dir.x) + Math.PI / 2)
    if (color === null) {
      dashedRing(() => ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2), 'rgba(255,255,255,.1)', 7)
    } else {
      ctx.lineWidth = 3
      ctx.strokeStyle = color
      ctx.shadowColor = color
      ctx.shadowBlur = 14
      ctx.beginPath()
      ctx.ellipse(0, 0, rx, ry, 0, rad(120), rad(420))
      ctx.stroke()
    }
    ctx.restore()
  }
  const s = (i: 11 | 12): Xy => m.points[i] ?? m.neck
  function shouldersLine(tone: Tone) {
    seg(s(12), s(11), COLOR[tone], 4, 12)
    joint(s(11), COLOR[tone])
    joint(s(12), COLOR[tone])
  }
  function userHead(color: string) {
    const hd = { x: m.head.x - m.neck.x, y: m.head.y - m.neck.y }
    const hl = Math.hypot(hd.x, hd.y) || 1
    headOutline(m.head, { x: hd.x / hl, y: hd.y / hl }, color)
  }
  function userArm(a: Arm | null, tone: Tone) {
    if (!a) return
    seg(a.s, a.e, COLOR[tone], 6, 14)
    seg(a.e, a.w, COLOR[tone], 6, 14)
    joint(a.e, COLOR[tone], 7)
    joint(a.w, COLOR[tone], 9)
  }
  function ghostArm(from: Xy, dir: Xy, len: number) {
    const l = Math.hypot(dir.x, dir.y) || 1
    const end = { x: from.x + (dir.x / l) * len, y: from.y + (dir.y / l) * len }
    seg(from, end, GHOST, 4, 0, [3, 10], flow)
    ghostDot(end, 16)
  }
  const armLength = (k: 'left' | 'right') => {
    const len = o.b.len[k]
    return m.arms[k]?.length ?? (len ? len.upper + len.lower : m.w * 1.35)
  }
  /** 머리 위 각도 호: 회색 길, 초록 목표 구간, 지금 위치 표시 */
  function gauge(
    f: Frame,
    value: number,
    min: number,
    max: number,
    target: number,
    span: number,
    tone: Tone,
  ) {
    const rr = dist(m.neck, m.head) + m.earSpan * 1.05 + 34
    const at = (dd: number) => {
      const d = dirAt(f, dd)
      return { x: m.neck.x + d.x * rr, y: m.neck.y + d.y * rr }
    }
    const arc = (
      from: number,
      to: number,
      color: string,
      width: number,
      glow = 0,
      dash?: number[],
      offset?: number,
    ) =>
      stroke(
        () => {
          for (let i = 0; i <= 36; i++) {
            const p = at(from + ((to - from) * i) / 36)
            if (i) ctx.lineTo(p.x, p.y)
            else ctx.moveTo(p.x, p.y)
          }
        },
        color,
        width,
        glow,
        dash,
        offset,
      )
    arc(-span, span, 'rgba(255,255,255,.28)', 6)
    for (const t of [-45, -30, -15, 0, 15, 30, 45]) {
      if (Math.abs(t) > span) continue
      const d = dirAt(f, t)
      const out = rr + (t ? 8 : 14)
      seg(
        { x: m.neck.x + d.x * rr, y: m.neck.y + d.y * rr },
        { x: m.neck.x + d.x * out, y: m.neck.y + d.y * out },
        'rgba(255,255,255,.5)',
        2,
        0,
      )
    }
    arc(min, max, o.result.good ? COLOR.ok : 'rgba(25,194,126,.75)', 10, o.result.good ? 18 : 0)
    const shown = Math.max(-span, Math.min(span, value))
    if (o.guide && tone !== 'bad')
      arc(shown, target, GHOST, 3, 0, [2, 10], target > shown ? -flow : flow)
    joint(at(shown), COLOR[tone], 11)
  }

  const m = o.m
  const r = o.result
  const left = !(o.step.id === 'right' || o.step.id.startsWith('right-'))
  const sgn = left ? 1 : -1
  switch (o.motion.id) {
    case 'neck': {
      const c = T.neck
      if (o.guide) {
        const d = dirAt(m, sgn * c.targetDeg)
        const len = dist(m.neck, m.head)
        headOutline({ x: m.neck.x + d.x * len, y: m.neck.y + d.y * len }, d, null)
      }
      shouldersLine(r.shoulders)
      userHead(COLOR[r.head])
      const lo = sgn > 0 ? c.minDeg : -c.maxDeg
      const hi = sgn > 0 ? c.maxDeg : -c.minDeg
      gauge(m, m.tiltDeg, lo, hi, sgn * c.targetDeg, 55, r.head)
      return
    }
    case 'shrug': {
      const c = T.shrug
      for (const [k, i] of [
        ['left', 11],
        ['right', 12],
      ] as const) {
        const p = s(i)
        const target = { x: p.x, y: m.head.y + (o.b.gap[k] - c.target * 1.3) * m.w }
        if (o.guide) {
          ghostDot(target, 13)
          if (p.y - target.y > 18)
            seg(
              { x: p.x, y: p.y - 16 },
              { x: target.x, y: target.y + 18 },
              GHOST,
              3,
              0,
              [2, 10],
              flow,
            )
        }
        const gx = p.x + (k === 'left' ? -1 : 1) * 34
        const base = m.head.y + o.b.gap[k] * m.w
        const top = m.head.y + (o.b.gap[k] - c.target * 1.6) * m.w
        seg({ x: gx, y: base }, { x: gx, y: top }, 'rgba(255,255,255,.28)', 6, 0)
        const fill = Math.max(top, Math.min(base, p.y))
        seg(
          { x: gx, y: base },
          { x: gx, y: fill },
          r.shoulders === 'idle' ? 'rgba(255,255,255,.7)' : COLOR[r.shoulders],
          6,
          10,
        )
      }
      shouldersLine(r.shoulders)
      userHead(COLOR[r.head])
      return
    }
    case 'overhead': {
      const k = left ? 'left' : 'right'
      const other = m.arms[left ? 'right' : 'left']
      if (o.guide) {
        const out = m.side[k]
        const d = {
          x: m.up.x * Math.cos(rad(12)) + out.x * Math.sin(rad(12)),
          y: m.up.y * Math.cos(rad(12)) + out.y * Math.sin(rad(12)),
        }
        ghostArm(s(left ? 11 : 12), d, armLength(k))
      }
      userArm(m.arms[k], r.arm)
      if (other) {
        const col = r.otherArm ? COLOR[r.otherArm] : 'rgba(255,255,255,.6)'
        seg(other.s, other.e, col, 4, 0)
        seg(other.e, other.w, col, 4, 0)
      }
      shouldersLine(r.shoulders)
      userHead(SOFT)
      return
    }
    case 'side': {
      const c = T.side
      const raised = left ? 'right' : 'left'
      if (o.guide)
        ghostArm(
          s(raised === 'left' ? 11 : 12),
          dirAt(VERTICAL, sgn * (c.targetDeg + 18)),
          armLength(raised),
        )
      userArm(m.arms[raised], r.arm)
      shouldersLine(r.shoulders)
      userHead(SOFT)
      const lo = sgn > 0 ? c.minDeg : -c.maxDeg
      const hi = sgn > 0 ? c.maxDeg : -c.minDeg
      gauge(VERTICAL, leanDeg(m, o.b), lo, hi, sgn * c.targetDeg, 50, r.shoulders)
      return
    }
    case 'cross': {
      const i = left ? 11 : 12
      const j = left ? 12 : 11
      if (o.guide) {
        const end = { x: s(j).x + (s(j).x - s(i).x) * 0.3, y: s(j).y + m.w * 0.08 }
        ghostArm(s(i), { x: end.x - s(i).x, y: end.y - s(i).y }, dist(s(i), end))
      }
      userArm(m.arms[left ? 'left' : 'right'], r.arm)
      shouldersLine(r.shoulders)
      userHead(SOFT)
      return
    }
    case 'clasp': {
      if (o.guide) {
        const len = (armLength('left') + armLength('right')) / 2
        const apex = { x: m.neck.x + m.up.x * len * 1.05, y: m.neck.y + m.up.y * len * 1.05 }
        for (const i of [11, 12] as const) seg(s(i), apex, GHOST, 4, 0, [3, 10], flow)
        ghostDot(apex, 18)
      }
      userArm(m.arms.left, r.arm)
      userArm(m.arms.right, r.arm)
      shouldersLine(r.shoulders)
      userHead(SOFT)
      return
    }
  }
}
