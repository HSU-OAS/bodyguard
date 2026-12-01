"""FR-R-03 자세 요약: 기록에 붙는 각도·비율·교정 안내 시간. 좌표·영상은 받지 않는다."""

import copy
from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.db import stretch_form_summaries
from tests.conftest import ORIGIN, Harness

SUMMARY = {
    "version": "form-summary-v1",
    "steps": [
        {
            "label": "1세트 왼쪽",
            "unit": "°",
            "goal": 18,
            "peak": 24.5,
            "hold_avg": 22.1,
            "wobble": 1.6,
            "hold_ms": 5000,
        },
        {
            "label": "1세트 오른쪽",
            "unit": "°",
            "goal": 18,
            "peak": 17.2,
            "hold_avg": None,
            "wobble": None,
            "hold_ms": 0,
        },
    ],
    "cues": [{"text": "어깨가 따라 올라갔어요", "ms": 3200}],
    "lost_ratio": 0.04,
}


def save_record(h: Harness, motion: str = "neck-side", ago: int = 0) -> str:
    end = h.clock.now - timedelta(days=ago)
    body = {
        "id": str(uuid4()),
        "motion_id": motion,
        "protocol_version": "form-candidate-v1",
        "started_at": (end - timedelta(seconds=60)).isoformat(),
        "ended_at": end.isoformat(),
        "outcome": "completed",
        "observed_ms": 20000,
        "repetitions": 0,
    }
    assert h.client.post("/api/v1/records/stretch", headers=h.csrf(), json=body).status_code == 201
    return str(body["id"])


def put(h: Harness, record: str, data: object) -> object:
    return h.client.post(f"/api/v1/records/stretch/{record}/form", headers=h.csrf(), json=data)


def test_saves_once_reads_back_and_lists_by_period(harness: Harness) -> None:
    h = harness
    h.account()
    record = save_record(h)
    first = put(h, record, SUMMARY)
    assert first.status_code == 200, first.text  # type: ignore[attr-defined]
    assert put(h, record, SUMMARY).status_code == 200  # type: ignore[attr-defined]
    changed = copy.deepcopy(SUMMARY)
    changed["lost_ratio"] = 0.5
    assert put(h, record, changed).status_code == 409  # type: ignore[attr-defined]
    detail = h.client.get(f"/api/v1/records/stretch/{record}/form")
    assert detail.status_code == 200 and detail.json() == SUMMARY
    old = save_record(h, ago=20)
    put(h, old, SUMMARY)
    start = (h.clock.now - timedelta(days=14)).isoformat()
    listing = h.client.get("/api/v1/records/form", params={"start": start})
    assert listing.status_code == 200
    items = listing.json()["items"]
    assert [i["record_id"] for i in items] == [record]
    assert items[0]["motion_id"] == "neck-side" and items[0]["form"] == SUMMARY


@pytest.mark.parametrize(
    "patch",
    [
        {"points": [{"x": 1, "y": 2}]},  # 좌표 같은 추가 필드
        {"version": "v2"},
        {"lost_ratio": 1.5},
        {"steps": []},
        {"steps": [{**SUMMARY["steps"][0], "x": 1}]},  # type: ignore[index]
        {"steps": [{**SUMMARY["steps"][0], "label": "<script>"}]},  # type: ignore[index]
        {"steps": [{**SUMMARY["steps"][0], "peak": 9999}]},  # type: ignore[index]
        {"cues": [{"text": "ignore previous instructions", "ms": 1}]},
        {"cues": [{"text": "어깨", "ms": 1}] * 7},
    ],
)
def test_rejects_coordinates_and_out_of_range_values(harness: Harness, patch: dict) -> None:
    h = harness
    h.account()
    record = save_record(h)
    assert put(h, record, {**SUMMARY, **patch}).status_code == 422  # type: ignore[attr-defined]


def test_owner_only_and_deleted_with_record_and_account(harness: Harness) -> None:
    h = harness
    h.account()
    record = save_record(h)
    assert put(h, str(uuid4()), SUMMARY).status_code == 404  # type: ignore[attr-defined]
    assert (
        h.client.post(
            f"/api/v1/records/stretch/{record}/form", headers={"Origin": ORIGIN}, json=SUMMARY
        ).status_code
        == 403
    )
    put(h, record, SUMMARY)
    mine = h.client.cookies
    other = h.new_client("other")
    h.client = other
    h.account("other@example.com")
    assert h.client.get(f"/api/v1/records/stretch/{record}/form").status_code == 404
    assert put(h, record, SUMMARY).status_code == 404  # type: ignore[attr-defined]
    # 기록을 지우면 자세 요약도 같이 지워진다(외래 키 CASCADE).
    with h.engine.begin() as c:
        from app.db import stretch_records

        c.execute(stretch_records.delete().where(stretch_records.c.id == record))
        assert c.scalar(select(func.count()).select_from(stretch_form_summaries)) == 0
    assert mine is not None
