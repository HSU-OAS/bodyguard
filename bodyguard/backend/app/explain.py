"""FR-21/IF-06: 저장된 기록을 쉬운 말로 설명한다. 판정·기록·추천은 하지 않는다.

- LLM에는 서버가 DB에서 만든 집계 사실만 보낸다.
  이름·이메일·계정 ID·기록 ID는 보내지 않는다(ADR-0013).
- LLM 답은 검사한다. 입력에 없는 숫자, 하지 않은 동작, 진단 표현이 있으면
  버리고 기본 문구를 쓴다(ADR-0008).
- LLM이 없거나 늦거나 틀려도 코칭·기록은 그대로다. 생성한 문장은 저장하지 않는다.
"""

import json
import logging
import re
import time
from collections import Counter
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import httpx2
from fastapi import FastAPI, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import Connection, Engine, select

from app.config import Settings
from app.db import stretch_form_summaries, stretch_records

log = logging.getLogger("bodyguard.explain")
Facts = dict[str, Any]
KST = timezone(timedelta(hours=9))
TIMEOUT_S = 8.0
QUOTA_PER_HOUR = 30

# frontend/src/stretch/form/motions.ts FORM_RECORD_IDS와 같은 이름
MOTIONS = {
    "neck-side": "목 옆으로 기울이기",
    "shoulder-shrug": "어깨 으쓱하기",
    "arm-overhead": "팔 위로 뻗기",
    "lateral-trunk": "옆구리 늘이기",
    "cross-body-shoulder": "팔 교차 어깨 늘이기",
    "overhead-clasp": "양손 깍지 끼고 위로 뻗기",
}
OUTCOME = {
    "completed": "끝까지 마쳤어요",
    "interrupted": "중간에 끝냈어요",
    "skipped": "건너뛰었어요",
}
BANNED = (
    "진단",
    "질환",
    "질병",
    "치료",
    "통증",
    "증후군",
    "처방",
    "디스크",
    "거북목",
    "의학",
    "의사",
    "병원",
    "환자",
    "효과",
)
NATIVE = {
    "한": 1,
    "두": 2,
    "세": 3,
    "네": 4,
    "다섯": 5,
    "여섯": 6,
    "일곱": 7,
    "여덟": 8,
    "아홉": 9,
    "열": 10,
}
SYSTEM = (
    "너는 스트레칭 기록을 설명하는 도우미다. "
    "판정하거나 평가하지 않고, 사용자가 준 JSON에 있는 사실만 "
    "2~3문장의 쉬운 한국어로 설명한다. 규칙: (1) JSON에 없는 숫자를 쓰지 않는다. "
    "(2) 동작 이름은 JSON에 나온 것만 그대로 쓴다. (3) 진단·질환·치료·통증·효과를 말하지 않는다. "
    "(4) '~해요' 존댓말로 쓴다. (5) 마크다운·이모지·목록을 쓰지 않는다. "
    "(6) '스트레칭한 날 수'는 반드시 '~일'로, 횟수는 '~번'으로, 시간은 받은 그대로 쓴다. "
    "날 수와 횟수를 섞지 않는다. "
    "(7) 자세 측정값(각도·%)은 검증 중인 값이므로 받은 그대로 옮기고, 좋다·나쁘다 평가나 "
    "원인 추측을 하지 않는다. "
    "(8) '자세 요약'이나 '동작별 자세', '자주 나온 안내'가 있으면 반드시 그중 하나를 한 문장으로 "
    "말한다. 좌우 차이가 있으면 그것을, 없으면 가장 오래 나온 안내를 고른다. 전체는 3~4문장."
)


RETRY = (
    "앞 답에 JSON에 없는 숫자나 단위가 있어요. JSON 값을 단위까지 그대로 옮겨 다시 써 주세요. "
    "'스트레칭한 날'은 '~일', 횟수는 '~번'이에요."
)


class ExplainOut(BaseModel):
    text: str
    source: Literal["ai", "basic"]


def _josa(word: str, pair: tuple[str, str]) -> str:
    last = word[-1]
    # '°'(도)·'%'(퍼센트)는 받침 없이 읽는다: '17°예요', '90%예요'
    batchim = "가" <= last <= "힣" and (ord(last) - 0xAC00) % 28 != 0
    return word + (pair[0] if batchim else pair[1])


def _duration(ms: int) -> str:
    seconds = round(ms / 1000)
    minutes, rest = divmod(seconds, 60)
    if minutes and rest:
        return f"{minutes}분 {rest}초"
    return f"{minutes}분" if minutes else f"{rest}초"


def _day(at: datetime) -> str:
    return at.astimezone(KST).date().isoformat()


# LLM에 보내는 사실은 한국어 이름표와 단위가 붙은 값으로 쓴다(2026-12-01 로컬 시험).
# 영어 키에서는 '기록 6개'를 '6가지 동작'으로, 단위 없는 숫자에서는 '5일'을 '다섯 번'으로 잘못 썼다.
MOTION = "동작"
RESULT = "결과"
HELD = "자세를 맞춰 유지한 시간"
PERIOD = "기간"
SAME = "이 기간에 같은 동작을 한 횟수(이번 포함)"
DAYS = "스트레칭한 날"
COUNT = "모두 한 횟수"
TOTAL = "자세를 맞춰 유지한 시간 합계"
THIS_WEEK = "이번 주(최근 7일) 횟수"
LAST_WEEK = "그 전 주(8~14일 전) 횟수"
BY_MOTION = "동작별 횟수"
KINDS = "한 동작 종류"
FORM = "자세 요약(검증 중인 측정값)"
FORM_TREND = "동작별 자세(검증 중인 측정값)"
CUES = "자주 나온 안내"


def _amount(value: float, unit: str) -> str:
    return f"{round(value)}{unit}"


def _side(label: str) -> str:
    """'1세트 왼쪽' → '왼쪽', '2세트' → '전체'"""
    return re.sub(r"^\d+세트\s*", "", label).strip() or "전체"


# 몸으로 불가능한 최대값. 예전에 저장된 튄 값(2026-12-02 목 170°)은 설명에 쓰지 않는다.
PEAK_LIMIT = {
    "neck-side": 70,
    "lateral-trunk": 70,
    "arm-overhead": 200,
    "overhead-clasp": 200,
    "shoulder-shrug": 400,
    "cross-body-shoulder": 400,
}


def _best_per_side(form: Facts, motion_id: str = "") -> dict[str, Facts]:
    best: dict[str, Facts] = {}
    for step in form["steps"]:
        if step["peak"] > PEAK_LIMIT.get(motion_id, float("inf")):
            continue
        side = _side(step["label"])
        if side not in best or step["peak"] > best[side]["peak"]:
            best[side] = step
    return dict(sorted(best.items(), key=lambda kv: _side_order(kv[0])))


def _side_order(side: str) -> int:
    return 0 if "왼" in side else 1 if "오른" in side else 2


def _cue_facts(cues: list[Facts]) -> list[Facts]:
    return [{"안내": c["text"], "시간": _duration(c["ms"])} for c in cues[:3] if c["ms"] >= 500]


def record_facts(row: Facts, recent: list[Facts], form: Facts | None = None) -> Facts:
    same = sum(1 for r in recent if r["motion_id"] == row["motion_id"])
    facts: Facts = {
        "설명할 것": "스트레칭 기록 하나",
        MOTION: MOTIONS.get(row["motion_id"], "스트레칭"),
        RESULT: OUTCOME[row["outcome"]],
        HELD: _duration(row["observed_ms"]),
        PERIOD: "최근 7일",
        SAME: f"{same}번",
    }
    if form and _best_per_side(form, row["motion_id"]):
        # FR-R-03: 이번 기록의 방향별 최대 도달과 목표. 좌표가 아닌 각도·비율이다.
        facts[FORM] = [
            {
                "방향": side,
                "최대 도달": _amount(s["peak"], s["unit"]),
                "목표": f"{_amount(s['goal'], s['unit'])} 이상",
            }
            for side, s in _best_per_side(form, row["motion_id"]).items()
        ]
        cues = _cue_facts(form["cues"])
        if cues:
            facts[CUES] = cues
    return facts


def record_basic(f: Facts) -> str:
    text = f"{_josa(f[MOTION], ('을', '를'))} {f[RESULT]}."
    if f[RESULT] != OUTCOME["skipped"]:
        text += f" 자세를 맞춰 유지한 시간은 {_josa(f[HELD], ('이에요', '예요'))}."
    text += f" 최근 7일 동안 이 동작을 {f[SAME]} 했어요."
    if f.get(FORM):
        parts = ", ".join(f"{p['방향']} 최대 {p['최대 도달']}" for p in f[FORM])
        text += f" 자세 요약은 {_josa(parts, ('이에요', '예요'))}(검증 중인 측정값)."
    if f.get(CUES):
        text += f" 자주 나온 안내는 '{f[CUES][0]['안내']}'예요."
    return text


def form_trends(forms: list[tuple[str, Facts]]) -> list[Facts]:
    """동작별·방향별 최대 도달 평균과 좌우 차이 (frontend stretch/form/trends.ts와 같은 규칙)."""
    by_motion: dict[str, list[Facts]] = {}
    for motion_id, form in forms:
        by_motion.setdefault(motion_id, []).append(form)
    out: list[Facts] = []
    for motion_id, items in sorted(by_motion.items(), key=lambda kv: -len(kv[1])):
        sides: dict[str, list[Facts]] = {}
        for form in items:
            for side, step in _best_per_side(form, motion_id).items():
                sides.setdefault(side, []).append(step)
        avg = {
            side: (sum(s["peak"] for s in steps) / len(steps), steps[0]["unit"], steps[0]["goal"])
            for side, steps in sides.items()
        }
        if not avg:
            continue
        entry: Facts = {
            MOTION: MOTIONS.get(motion_id, "스트레칭"),
            "자세 요약이 있는 기록": f"{len(items)}번",
            "방향별 평균 최대": [
                {"방향": side, "값": _amount(v, u)} for side, (v, u, _) in avg.items()
            ],
            "목표": f"{_amount(next(iter(avg.values()))[2], next(iter(avg.values()))[1])} 이상",
        }
        left = next((v for k, v in avg.items() if "왼" in k), None)
        right = next((v for k, v in avg.items() if "오른" in k), None)
        if left and right and left[1] == right[1]:
            entry["좌우 차이"] = _amount(abs(left[0] - right[0]), left[1])
        out.append(entry)
    return out


def recent_facts(
    rows: list[Facts], now: datetime, forms: list[tuple[str, Facts]] | None = None
) -> Facts:
    week_ago = now - timedelta(days=7)
    by_motion = Counter(MOTIONS.get(r["motion_id"], "스트레칭") for r in rows)
    extra: Facts = {}
    if forms:
        extra[FORM_TREND] = form_trends(forms)
        totals: dict[str, int] = {}
        for _, form in forms:
            for cue in form["cues"]:
                totals[cue["text"]] = totals.get(cue["text"], 0) + cue["ms"]
        cues = _cue_facts(
            [{"text": t, "ms": ms} for t, ms in sorted(totals.items(), key=lambda kv: -kv[1])]
        )
        if cues:
            extra[CUES] = cues
    return {
        "설명할 것": "최근 14일 스트레칭 기록",
        PERIOD: "최근 14일 (이번 주 = 최근 7일, 그 전 주 = 8~14일 전)",
        DAYS: f"{len({_day(r['ended_at']) for r in rows})}일",
        COUNT: f"{len(rows)}번",
        TOTAL: _duration(sum(r["observed_ms"] for r in rows)),
        THIS_WEEK: f"{sum(1 for r in rows if r['ended_at'] >= week_ago)}번",
        LAST_WEEK: f"{sum(1 for r in rows if r['ended_at'] < week_ago)}번",
        KINDS: f"{len(by_motion)}가지",
        BY_MOTION: [{MOTION: m, "횟수": f"{n}번"} for m, n in by_motion.most_common()],
        **extra,
    }


def recent_basic(f: Facts) -> str:
    if f[COUNT] == "0번":
        return (
            "최근 14일 동안 저장한 스트레칭 기록이 없어요. 홈에서 동작 하나를 골라 시작해 보세요."
        )
    return (
        f"최근 14일 중 {f[DAYS]} 스트레칭했어요. "
        f"모두 {f[COUNT]}, 자세를 맞춰 유지한 시간은 {_josa(f[TOTAL], ('이에요', '예요'))}. "
        f"그 전 주 {f[LAST_WEEK]}, 이번 주 {_josa(f[THIS_WEEK], ('이에요', '예요'))}."
        + "".join(_trend_sentence(t) for t in f.get(FORM_TREND, [])[:2])
    )


def _trend_sentence(t: Facts) -> str:
    sides = t["방향별 평균 최대"]
    title = _josa(t[MOTION], ("은", "는"))
    if len(sides) >= 2 and "좌우 차이" in t:
        a, b = sides[0], sides[1]
        return (
            f" {title} {a['방향']} 평균 최대 {a['값']}, {b['방향']} {b['값']}로 "
            f"좌우 차이 {_josa(t['좌우 차이'], ('이에요', '예요'))}(검증 중인 측정값)."
        )
    return f" {title} 평균 최대 {_josa(sides[0]['값'], ('이에요', '예요'))}(검증 중인 측정값)."


UNIT = {
    "번": "번",
    "회": "번",
    "일": "일",
    "초": "초",
    "분": "분",
    "세트": "세트",
    "가지": "가지",
    "°": "°",
    "도": "°",
    "%": "%",
    "퍼센트": "%",
}
NUMERAL = "|".join(sorted(NATIVE, key=len, reverse=True))
PAIR = re.compile(rf"(\d+|(?<![가-힣])(?:{NUMERAL}))\s?(번|회|일|초|분|세트|가지|°|도|%|퍼센트)")


def _pairs_in(text: str) -> set[tuple[int, str]]:
    return {
        (int(n) if n.isdigit() else NATIVE[n], UNIT[unit])
        for n, unit in PAIR.findall(text)
        if n.isdigit() or n in NATIVE
    }


def _fact_pairs(value: object) -> set[tuple[int, str]]:
    """사실에 들어 있는 (숫자, 단위).

    2026-12-01 로컬 시험에서 '스트레칭한 날 5일'을 '다섯 번'으로 쓴 사례가 있어 단위까지 본다.
    """
    if isinstance(value, dict):
        return set().union(set(), *(_fact_pairs(v) for v in value.values()))
    if isinstance(value, list):
        return set().union(set(), *(_fact_pairs(v) for v in value))
    if isinstance(value, bool):
        return set()
    if isinstance(value, int):
        return {(value, "")}
    pairs = _pairs_in(str(value))
    # "8~14일" 같은 범위의 앞 숫자도 같은 단위로 본다.
    for first in re.findall(r"(\d+)~\d+일", str(value)):
        pairs.add((int(first), "일"))
    return pairs


def _numbers(text: str) -> set[int]:
    found = {int(n) for n in re.findall(r"\d+", text)}
    for word, value in NATIVE.items():
        if re.search(rf"(?<![가-힣]){word}\s?(번|세트|일|회|가지|동작|차례)", text):
            found.add(value)
    return found


def _values(value: object) -> set[int]:
    """사실의 값(키 이름 제외)에 나온 숫자."""
    if isinstance(value, dict):
        return set().union(*(_values(v) for v in value.values())) if value else set()
    if isinstance(value, list):
        return set().union(*(_values(v) for v in value)) if value else set()
    if isinstance(value, bool):
        return set()
    if isinstance(value, int):
        return {value}
    return {int(n) for n in re.findall(r"\d+", str(value))}


def acceptable(text: str, facts: Facts) -> str | None:
    """통과하면 None, 버리면 사유."""
    if not 10 <= len(text) <= 300:
        return "length"
    if re.search(r"[#*`|<>\[\]_~]|https?:", text):
        return "markup"
    hangul = len(re.findall(r"[가-힣]", text))
    if hangul < len(text.replace(" ", "")) * 0.5:
        return "language"
    if any(word in text for word in BANNED):
        return "banned"
    named = {m for m in MOTIONS.values() if m in text}
    if not named <= set(
        re.findall(
            "|".join(map(re.escape, MOTIONS.values())), json.dumps(facts, ensure_ascii=False)
        )
    ):
        return "motion"
    allowed = _values(facts)
    if not _numbers(text) <= allowed:
        return "number"
    if not _pairs_in(text) <= _fact_pairs(facts):
        return "unit"
    return None


def register_explain(
    app: FastAPI,
    db: Engine,
    clock: Callable[[], datetime],
    owner: Callable[[Connection, Request, bool], str],
    binding: Callable[[Request, str, str | None, str | None], None],
    allow: Callable[[Connection, str, datetime], bool],
    config: Settings,
    transport: httpx2.BaseTransport | None = None,
) -> None:
    def ask(facts: Facts, purpose: str) -> str | None:
        if not config.llm_configured:
            return None
        assert config.llm_url is not None
        headers = {"Content-Type": "application/json"}
        if config.llm_token is not None:
            headers["Authorization"] = "Bearer " + config.llm_token.get_secret_value()
        body: dict[str, Any] = {
            "model": config.llm_model,
            "stream": False,
            "think": False,
            "format": {
                "type": "object",
                "properties": {"text": {"type": "string", "maxLength": 300}},
                "required": ["text"],
            },
            "options": {"temperature": 0.2, "num_predict": 300},
            # 모델을 내리면 다시 올리는 데 10초 넘게 걸려 제한 시간을 넘긴다.
            "keep_alive": -1,
            "messages": [
                {"role": "system", "content": SYSTEM},
                {"role": "user", "content": json.dumps(facts, ensure_ascii=False)},
            ],
        }
        started = time.monotonic()
        outcome = "ai"
        url = config.llm_url.rstrip("/") + "/api/chat"
        try:
            with httpx2.Client(
                timeout=TIMEOUT_S, trust_env=False, follow_redirects=False, transport=transport
            ) as http:
                for attempt in range(2):
                    response = http.post(url, json=body, headers=headers)
                    if response.status_code != 200:
                        outcome = f"http-{response.status_code}"
                        return None
                    text = str(json.loads(response.json()["message"]["content"])["text"]).strip()
                    reason = acceptable(text, facts)
                    if reason is None:
                        outcome = "ai" if attempt == 0 else "ai-retry"
                        return text
                    outcome = "rejected-" + reason
                    # 한 번만 다시 쓰게 한다. 시간이 모자라면 기본 문구.
                    if time.monotonic() - started > TIMEOUT_S / 2:
                        return None
                    body["messages"] = [
                        *body["messages"],
                        {
                            "role": "assistant",
                            "content": json.dumps({"text": text}, ensure_ascii=False),
                        },
                        {"role": "user", "content": RETRY},
                    ]
            return None
        except httpx2.TimeoutException:
            outcome = "timeout"
            return None
        except httpx2.HTTPError, ValueError, KeyError, TypeError:
            outcome = "error"
            return None
        finally:
            # 입력·출력 문장은 남기지 않는다.
            log.info(
                "explain purpose=%s outcome=%s ms=%d",
                purpose,
                outcome,
                round((time.monotonic() - started) * 1000),
            )

    def answer(facts: Facts, basic: str, purpose: str, allowed: bool) -> ExplainOut:
        text = ask(facts, purpose) if allowed else None
        return (
            ExplainOut(text=text, source="ai") if text else ExplainOut(text=basic, source="basic")
        )

    @app.post("/api/v1/explain/record/{record_id}", response_model=ExplainOut)
    def explain_record(
        record_id: str,
        request: Request,
        supplied: str | None = Header(None, alias="X-CSRF-Token"),
        expected_owner: str | None = Header(None, alias="X-Account-ID"),
    ) -> ExplainOut:
        with db.begin() as connection:
            user_id = owner(connection, request, True)
            binding(request, user_id, supplied, expected_owner)
            row = (
                connection.execute(
                    select(stretch_records).where(
                        stretch_records.c.user_id == user_id, stretch_records.c.id == record_id
                    )
                )
                .mappings()
                .first()
            )
            if row is None:
                raise HTTPException(404, "기록을 찾을 수 없습니다.")
            recent = (
                connection.execute(
                    select(stretch_records.c.motion_id).where(
                        stretch_records.c.user_id == user_id,
                        stretch_records.c.ended_at > row["ended_at"] - timedelta(days=7),
                        stretch_records.c.ended_at <= row["ended_at"],
                    )
                )
                .mappings()
                .all()
            )
            form = connection.execute(
                select(stretch_form_summaries.c.data).where(
                    stretch_form_summaries.c.user_id == user_id,
                    stretch_form_summaries.c.record_id == record_id,
                )
            ).scalar_one_or_none()
            allowed = allow(connection, user_id, clock())
        # LLM 호출은 DB 트랜잭션 밖에서 한다.
        facts = record_facts(dict(row), [dict(r) for r in recent], form)
        return answer(facts, record_basic(facts), "record", allowed)

    @app.post("/api/v1/explain/recent", response_model=ExplainOut)
    def explain_recent(
        request: Request,
        supplied: str | None = Header(None, alias="X-CSRF-Token"),
        expected_owner: str | None = Header(None, alias="X-Account-ID"),
    ) -> ExplainOut:
        now = clock()
        with db.begin() as connection:
            user_id = owner(connection, request, True)
            binding(request, user_id, supplied, expected_owner)
            rows = (
                connection.execute(
                    select(
                        stretch_records.c.motion_id,
                        stretch_records.c.ended_at,
                        stretch_records.c.observed_ms,
                    ).where(
                        stretch_records.c.user_id == user_id,
                        stretch_records.c.ended_at > now - timedelta(days=14),
                        stretch_records.c.ended_at <= now + timedelta(minutes=5),
                    )
                )
                .mappings()
                .all()
            )
            forms = connection.execute(
                select(stretch_records.c.motion_id, stretch_form_summaries.c.data)
                .join(
                    stretch_form_summaries,
                    (stretch_form_summaries.c.user_id == stretch_records.c.user_id)
                    & (stretch_form_summaries.c.record_id == stretch_records.c.id),
                )
                .where(
                    stretch_records.c.user_id == user_id,
                    stretch_records.c.ended_at > now - timedelta(days=14),
                    stretch_records.c.ended_at <= now + timedelta(minutes=5),
                )
            ).all()
            allowed = allow(connection, user_id, now)
        facts = recent_facts([dict(r) for r in rows], now, [(m, d) for m, d in forms])
        if facts[COUNT] == "0번":
            return ExplainOut(text=recent_basic(facts), source="basic")
        return answer(facts, recent_basic(facts), "recent", allowed)
