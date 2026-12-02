// 사용자 요청(2026-12-02): 자주 나온 교정 안내로 "이런 모습이 자주 보였으니 이렇게 해 보세요"를 알려 준다.
// backend/app/explain.py CUE_TIPS와 같은 문장이다. 진단·원인 추측 없이 자세를 고치는 방법만 말한다.
import type { MotionTrend } from './trends'

export type Advice = { seen: string; tip: string }

export const CUE_TIPS: Readonly<Record<string, Advice>> = {
  '어깨가 따라 올라갔어요': {
    seen: '동작할 때 어깨에 힘이 들어가 같이 올라가는 편이에요.',
    tip: '시작 전에 숨을 내쉬며 어깨를 아래로 툭 내려놓고, 머리나 팔만 움직여 보세요.',
  },
  '반대 방향이에요': {
    seen: '안내와 반대쪽으로 움직인 때가 있었어요.',
    tip: '화면은 거울처럼 보여요. 시작 전에 이번 차례가 왼쪽인지 오른쪽인지 먼저 확인해 보세요.',
  },
  '조금만 덜 기울여요': {
    seen: '목표보다 많이 기울이는 편이에요.',
    tip: '세게 당기기보다 편안하게 당기는 느낌에서 멈추고 그 자리에서 유지해 보세요.',
  },
  '고개는 그대로 두세요': {
    seen: '어깨를 올릴 때 고개가 같이 움직였어요.',
    tip: '시선을 화면 정면에 두고 턱을 살짝 당긴 채 어깨만 올려 보세요.',
  },
  '팔은 옆에 내려 두세요': {
    seen: '어깨를 올릴 때 팔이 몸에서 벌어졌어요.',
    tip: '팔을 몸 옆에 붙이고 어깨만 귀 쪽으로 올려 보세요.',
  },
  '양쪽 어깨를 같이 올려요': {
    seen: '한쪽 어깨가 덜 올라가는 편이에요.',
    tip: '화면에서 양쪽 어깨 높이를 보며 낮은 쪽을 조금 더 올려 맞춰 보세요.',
  },
  '반대쪽 팔은 내려 두세요': {
    seen: '쉬는 팔도 같이 올라간 때가 있었어요.',
    tip: '쉬는 팔은 몸 옆에 편하게 내려 두고, 차례인 팔만 올려 보세요.',
  },
  '몸이 옆으로 기울었어요': {
    seen: '팔을 올릴 때 몸이 옆으로 기우는 편이에요.',
    tip: '배에 살짝 힘을 주고 허리를 곧게 세운 채 팔만 위로 뻗어 보세요.',
  },
  '몸이 한쪽으로 기울었어요': {
    seen: '깍지 낀 손이 한쪽으로 쏠리는 편이에요.',
    tip: '양팔 높이를 똑같이 맞추고 몸 가운데로 곧게 올려 보세요.',
  },
}

/** 좌우 차이가 이 정도 이상이면 덜 움직인 쪽을 알려 준다(검증 중인 기준) */
const GAP_TIP = { '°': 5, '%': 10 } as const

const subject = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  return word + (code >= 0 && code <= 11171 && code % 28 !== 0 ? '이' : '가')
}

/** 좌우 차이 1개 + 자주 나온 안내 순으로 최대 2개 */
export function formAdvice(
  motions: readonly MotionTrend[],
  cues: readonly { text: string }[],
  motionLabel: (id: string) => string,
): Advice[] {
  const out: Advice[] = []
  for (const m of motions) {
    const l = m.sides.find((s) => /왼/.test(s.side))
    const r = m.sides.find((s) => /오른/.test(s.side))
    if (!l || !r || m.gap === null || Math.round(m.gap) < GAP_TIP[l.unit]) continue
    const [weak, strong] = l.peakAvg < r.peakAvg ? [l, r] : [r, l]
    out.push({
      seen: `${motionLabel(m.motionId)}에서 ${subject(weak.side)} ${strong.side}보다 덜 움직였어요.`,
      tip: `${weak.side} 차례에는 숨을 내쉬며 천천히, 편안한 만큼만 조금 더 가 보세요.`,
    })
    break
  }
  for (const c of cues) {
    const advice = CUE_TIPS[c.text]
    if (advice && out.length < 2) out.push(advice)
  }
  return out
}
