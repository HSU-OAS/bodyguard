"""FR-21 LLM 설명 평가: 합성 기록(실제 사용자 데이터 아님)으로 응답 검사 통과율·지연을 잰다.

사용: uv run python scripts/llm_eval.py http://127.0.0.1:11435 gemma4:e4b-it-qat out.json
결과 JSON에는 입력 사실, 모델 문장, 검사 결과(통과/사유), 지연이 들어간다.
"""

import json
import statistics
import sys
import time
from datetime import UTC, datetime, timedelta

import httpx2

from app.explain import (
    MOTIONS,
    RETRY,
    SYSTEM,
    acceptable,
    recent_basic,
    recent_facts,
    record_basic,
    record_facts,
)

BASE, MODEL, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
NOW = datetime(2026, 12, 1, 12, tzinfo=UTC)
IDS = list(MOTIONS)


def record_cases() -> list[dict]:
    cases = []
    variants = [
        ("completed", 10000, 1),
        ("completed", 20000, 3),
        ("interrupted", 4200, 2),
        ("skipped", 0, 1),
        ("completed", 65000, 6),
    ]
    for motion in IDS:
        for outcome, ms, same in variants:
            row = {"motion_id": motion, "outcome": outcome, "observed_ms": ms}
            recent = [{"motion_id": motion}] * same + [{"motion_id": IDS[0]}] * 2
            cases.append(record_facts(row, recent))
    return cases


def recent_cases() -> list[dict]:
    cases = []
    for k in range(10):
        rows = []
        for i in range(k + 1):
            rows.append(
                {
                    "motion_id": IDS[(k + i) % len(IDS)],
                    # 짝수 번째 사례는 하루에 2번씩 해서 날 수와 횟수가 다르다.
                    "ended_at": NOW
                    - timedelta(days=((i // 2) if k % 2 == 0 else i) * 13 // max(k, 1), hours=i),
                    "observed_ms": 10000 + 5000 * i,
                }
            )
        cases.append(recent_facts(rows, NOW))
    return cases


def ask(facts: dict, previous: str | None = None) -> tuple[float, str]:
    body = {
        "model": MODEL,
        "stream": False,
        "think": False,
        "keep_alive": -1,
        "format": {
            "type": "object",
            "properties": {"text": {"type": "string", "maxLength": 300}},
            "required": ["text"],
        },
        "options": {"temperature": 0.2, "num_predict": 300},
        "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": json.dumps(facts, ensure_ascii=False)},
        ],
    }
    if previous is not None:
        body["messages"] += [
            {"role": "assistant", "content": json.dumps({"text": previous}, ensure_ascii=False)},
            {"role": "user", "content": RETRY},
        ]
    started = time.monotonic()
    reply = httpx2.post(BASE + "/api/chat", json=body, timeout=60).json()
    return time.monotonic() - started, str(json.loads(reply["message"]["content"])["text"])


results = []
for kind, cases, basic in (
    ("record", record_cases(), record_basic),
    ("recent", recent_cases(), recent_basic),
):
    for facts in cases:
        seconds, text = ask(facts)
        first, first_reason = text, acceptable(text, facts)
        reason = first_reason
        if reason is not None:  # 서비스와 같이 한 번 다시 쓰게 한다.
            more, text = ask(facts, text)
            seconds += more
            reason = acceptable(text, facts)
        results.append(
            {
                "kind": kind,
                "facts": facts,
                "first": first,
                "first_reason": first_reason,
                "text": text,
                "passed": reason is None,
                "reason": reason,
                "seconds": round(seconds, 2),
                "basic": basic(facts),
            }
        )
        mark = "통과" if reason is None else "거부:" + reason
        if first_reason:
            mark += f"(처음 거부:{first_reason})"
        print(f"{kind} {mark} {seconds:.1f}s | {text}")

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=1)
latencies = sorted(r["seconds"] for r in results)
passed = sum(r["passed"] for r in results)
p95 = latencies[int(len(latencies) * 0.95) - 1]
print(
    f"\n총 {len(results)}개, 통과 {passed}개 ({passed / len(results):.0%}), "
    f"지연 p50 {statistics.median(latencies):.1f}s, p95 {p95:.1f}s"
)
reasons: dict[str, int] = {}
for r in results:
    if r["reason"]:
        reasons[r["reason"]] = reasons.get(r["reason"], 0) + 1
print("거부 사유:", reasons)
retried = [r for r in results if r["first_reason"]]
recovered = sum(1 for r in retried if r["passed"])
print(f"처음 거부 {len(retried)}개, 다시 쓴 뒤 통과 {recovered}개")
