"""FR-21/IF-06: 기록 설명은 보조 기능이다. LLM이 없거나 틀리면 기본 문구로 대신한다."""

import json
import re
from datetime import timedelta
from uuid import uuid4

import httpx2
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from app.config import Settings
from app.explain import QUOTA_PER_HOUR
from app.main import create_app
from tests.conftest import ORIGIN, Harness

LLM_URL = "https://llm.example.test"
TOKEN = "t" * 40


class FakeLlm:
    """Ollama /api/chat 대역. 받은 요청을 남기고 정해 둔 답을 돌려준다."""

    def __init__(self) -> None:
        self.requests: list[httpx2.Request] = []
        self.reply: str | Exception | int | list[str] = "목 옆으로 기울이기를 끝까지 마쳤어요."

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if isinstance(self.reply, Exception):
            raise self.reply
        if isinstance(self.reply, int):
            return httpx2.Response(self.reply, json={"error": "fail"})
        text = self.reply.pop(0) if isinstance(self.reply, list) else self.reply
        return httpx2.Response(
            200,
            json={"message": {"role": "assistant", "content": json.dumps({"text": text})}},
        )

    def sent(self) -> dict[str, object]:
        return json.loads(self.requests[-1].content)


def client(h: Harness, llm: FakeLlm | None) -> TestClient:
    settings = h.settings
    if llm is not None:
        settings = settings.model_copy(
            update={
                "llm_url": LLM_URL,
                "llm_token": SecretStr(TOKEN),
                "llm_model": "gemma4:e4b-it-qat",
            }
        )
    c = TestClient(
        create_app(
            settings,
            h.engine,
            h.mail,
            h.clock,
            reset_mail=h.mail,
            withdraw_mail=h.mail,
            llm_transport=httpx2.MockTransport(llm) if llm is not None else None,
        ),
        base_url="http://localhost",
    )
    c.cookies = h.client.cookies
    return c


def save(
    h: Harness, motion: str = "neck-side", outcome: str = "completed", ms: int = 20000, ago: int = 0
) -> str:
    end = h.clock.now - timedelta(days=ago)
    body = {
        "id": str(uuid4()),
        "motion_id": motion,
        "protocol_version": "form-candidate-v1",
        "started_at": (end - timedelta(seconds=60)).isoformat(),
        "ended_at": end.isoformat(),
        "outcome": outcome,
        "observed_ms": ms,
        "repetitions": 0,
    }
    response = h.client.post("/api/v1/records/stretch", headers=h.csrf(), json=body)
    assert response.status_code == 201, response.text
    return str(body["id"])


def explain(h: Harness, c: TestClient, path: str) -> httpx2.Response:
    return c.post(path, headers=h.csrf(c))


def test_without_llm_returns_rule_based_summary(harness: Harness) -> None:
    h = harness
    h.account()
    record = save(h, ms=20000)
    save(h, ago=2)
    response = explain(h, client(h, None), f"/api/v1/explain/record/{record}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "basic"
    assert "목 옆으로 기울이기를 끝까지 마쳤어요" in body["text"]
    assert "20초" in body["text"] and "2번" in body["text"]


def test_ai_summary_passes_checks_and_sends_only_facts(harness: Harness) -> None:
    h = harness
    h.account("private.person@example.com")
    record = save(h, ms=20000)
    llm = FakeLlm()
    llm.reply = "목 옆으로 기울이기를 끝까지 마쳤어요. 20초 동안 자세를 유지했어요."
    response = explain(h, client(h, llm), f"/api/v1/explain/record/{record}")
    assert response.json() == {"text": llm.reply, "source": "ai"}
    request = llm.requests[-1]
    assert str(request.url) == LLM_URL + "/api/chat"
    assert request.headers["Authorization"] == "Bearer " + TOKEN
    sent = llm.sent()
    assert sent["model"] == "gemma4:e4b-it-qat" and sent["stream"] is False
    raw = request.content.decode()
    # ADR-0013: 이메일·계정·기록 ID는 LLM으로 가지 않는다.
    assert "private.person" not in raw and record not in raw
    assert "목 옆으로 기울이기" in raw
    # 2026-12-01 로컬 시험: 영어 키의 "전체 기록 수"를 "6가지 동작"으로 잘못 읽었다.
    # 한국어 이름표만 보내고, 같은 동작 횟수 말고 다른 횟수는 보내지 않는다.
    facts = json.loads(sent["messages"][1]["content"])  # type: ignore[index]
    assert facts["동작"] == "목 옆으로 기울이기"
    assert facts["이 기간에 같은 동작을 한 횟수(이번 포함)"] == "1번"
    assert all(not key.isascii() for key in facts)


@pytest.mark.parametrize(
    "reply",
    [
        "목 옆으로 기울이기를 5번 했어요.",  # 입력에 없는 숫자
        "목 옆으로 기울이기를 세 번 했어요.",  # 입력에 없는 한글 수
        "목 옆으로 기울이기를 20번 했어요.",  # 20은 '초'로만 들어왔다
        "목 통증이 줄어들 거예요.",  # 금지어
        "팔 위로 뻗기도 잘했어요.",  # 하지 않은 동작
        "**잘했어요** 목 옆으로 기울이기",  # 마크다운
        "좋아요",  # 너무 짧음
        "가" * 401,  # 너무 김(화면은 400자까지)
        "Great job on the stretch today!",  # 한국어 아님
        # 2026-12-02 실제 본 오류: '주의할 점'이 없는데 조언을 지어냄
        "목 옆으로 기울이기를 끝까지 마쳤어요. 목이 너무 많이 꺾이지 않도록 주의해 보세요.",
        "목 옆으로 기울이기를 끝까지 마쳤어요. 다음에는 천천히 해 보세요.",
    ],
)
def test_rejected_ai_text_falls_back(harness: Harness, reply: str) -> None:
    h = harness
    h.account()
    record = save(h)
    llm = FakeLlm()
    llm.reply = reply
    body = explain(h, client(h, llm), f"/api/v1/explain/record/{record}").json()
    assert body["source"] == "basic"
    assert reply not in body["text"]


def test_one_retry_with_feedback_after_a_rejected_answer(harness: Harness) -> None:
    h = harness
    h.account()
    save(h, ago=1)
    save(h, ago=1)
    save(h)
    llm = FakeLlm()
    # 실제로 본 오류: '스트레칭한 날 2일'을 '두 번'으로 씀
    good = "최근 14일 동안 스트레칭한 날은 2일이에요. 모두 3번 하셨어요."
    llm.reply = ["최근 14일 동안 스트레칭을 두 번 하셨어요.", good]
    body = explain(h, client(h, llm), "/api/v1/explain/recent").json()
    assert body == {"text": good, "source": "ai"}
    assert len(llm.requests) == 2
    retry = llm.sent()["messages"]
    assert retry[-2]["role"] == "assistant" and "단위" in retry[-1]["content"]  # type: ignore[index]


def test_made_up_advice_is_retried_with_its_own_feedback(harness: Harness) -> None:
    h = harness
    h.account()
    record = save(h)
    llm = FakeLlm()
    good = "목 옆으로 기울이기를 끝까지 마쳤어요. 20초 동안 자세를 유지했어요."
    llm.reply = ["목 옆으로 기울이기를 끝까지 마쳤어요. 어깨에 힘을 빼 보세요.", good]
    body = explain(h, client(h, llm), f"/api/v1/explain/record/{record}").json()
    assert body == {"text": good, "source": "ai"}
    first = json.loads(llm.requests[0].content)
    assert "주의할 점" not in json.loads(first["messages"][1]["content"])
    # 원인: '주의할 점'을 권하라는 규칙이 없는 기록에도 가서 모델이 조언을 지어냈다.
    assert "'주의할 점'의 첫 번째" not in first["messages"][0]["content"]
    assert "조언·권유·주의 문장" in first["messages"][0]["content"]
    assert "'주의할 점'이 없어요" in llm.sent()["messages"][-1]["content"]  # type: ignore[index]


@pytest.mark.parametrize("failure", [httpx2.TimeoutException("slow"), 500])
def test_llm_failure_falls_back(harness: Harness, failure: Exception | int) -> None:
    h = harness
    h.account()
    record = save(h)
    llm = FakeLlm()
    llm.reply = failure
    response = explain(h, client(h, llm), f"/api/v1/explain/record/{record}")
    assert response.status_code == 200
    assert response.json()["source"] == "basic"


def test_requires_login_csrf_and_ownership(harness: Harness) -> None:
    h = harness
    c = client(h, FakeLlm())
    assert c.post(f"/api/v1/explain/record/{uuid4()}", headers=h.csrf(c)).status_code == 401
    h.account()
    record = save(h)
    c = client(h, FakeLlm())
    assert c.post(f"/api/v1/explain/record/{record}", headers={"Origin": ORIGIN}).status_code == 403
    assert explain(h, c, f"/api/v1/explain/record/{uuid4()}").status_code == 404
    other = h.new_client("other")
    h.client = other
    h.account("other@example.com")
    c = client(h, FakeLlm())
    assert explain(h, c, f"/api/v1/explain/record/{record}").status_code == 404


def test_recent_summary_counts_last_14_days(harness: Harness) -> None:
    h = harness
    h.account()
    c = client(h, None)
    empty = explain(h, c, "/api/v1/explain/recent").json()
    assert empty["source"] == "basic" and "기록이 없어요" in empty["text"]
    save(h, ms=30000)
    save(h, motion="lateral-trunk", ms=30000, ago=1)
    save(h, ms=30000, ago=9)
    save(h, ms=30000, ago=20)  # 14일 밖
    body = explain(h, c, "/api/v1/explain/recent").json()
    assert "3일" in body["text"] and "3번" in body["text"] and "1분 30초" in body["text"]
    llm = FakeLlm()
    llm.reply = "최근 14일 중 3일 스트레칭했어요. 목 옆으로 기울이기를 2번 했어요."
    ai = explain(h, client(h, llm), "/api/v1/explain/recent").json()
    assert ai == {"text": llm.reply, "source": "ai"}
    # 실제로 본 오류: 스트레칭한 날 수(3일)를 횟수로 씀
    llm.reply = "최근 14일 동안 스트레칭을 3일 하셨고, 이번 주에 두 번 했어요."
    ok = explain(h, client(h, llm), "/api/v1/explain/recent").json()
    assert ok["source"] == "ai"
    llm.reply = "최근 14일 동안 스트레칭을 1일 하셨어요. 모두 3번 했어요."
    assert explain(h, client(h, llm), "/api/v1/explain/recent").json()["source"] == "basic"


def test_quota_stops_calling_llm(harness: Harness) -> None:
    h = harness
    h.account()
    record = save(h)
    llm = FakeLlm()
    c = client(h, llm)
    for _ in range(30):
        assert explain(h, c, f"/api/v1/explain/record/{record}").json()["source"] == "ai"
    calls = len(llm.requests)
    body = explain(h, c, f"/api/v1/explain/record/{record}").json()
    assert body["source"] == "basic" and len(llm.requests) == calls


def test_production_llm_needs_https_and_token(harness: Harness) -> None:
    base = {
        "environment": "production",
        "database_url": harness.settings.database_url,
        "security_key": harness.settings.security_key,
        "origin": "https://bodyguard.example",
        "smtp_username": "a@example.com",
        "smtp_password": "x",
        "llm_model": "gemma4:e4b-it-qat",
    }
    Settings(**base, llm_url=LLM_URL, llm_token=TOKEN)
    with pytest.raises(ValidationError):
        Settings(**base, llm_url="http://llm.example.test", llm_token=TOKEN)
    with pytest.raises(ValidationError):
        Settings(**base, llm_url=LLM_URL)


FORM = {
    "version": "form-summary-v1",
    "steps": [
        {
            "label": "왼쪽",
            "unit": "°",
            "goal": 18,
            "peak": 24.4,
            "hold_avg": 22,
            "wobble": 1.5,
            "hold_ms": 5000,
        },
        {
            "label": "오른쪽",
            "unit": "°",
            "goal": 18,
            "peak": 16.2,
            "hold_avg": None,
            "wobble": None,
            "hold_ms": 0,
        },
    ],
    "cues": [{"text": "어깨가 따라 올라갔어요", "ms": 3400}],
    "lost_ratio": 0.02,
}


def attach(h: Harness, record: str) -> None:
    response = h.client.post(f"/api/v1/records/stretch/{record}/form", headers=h.csrf(), json=FORM)
    assert response.status_code == 200, response.text


def test_record_explanation_uses_posture_summary(harness: Harness) -> None:
    h = harness
    h.account()
    record = save(h)
    attach(h, record)
    basic = explain(h, client(h, None), f"/api/v1/explain/record/{record}").json()
    assert "왼쪽 최대 24°" in basic["text"] and "오른쪽 최대 16°" in basic["text"]
    assert "16°예요" in basic["text"]  # '°'는 '도'로 읽어 받침이 없다
    assert "어깨가 따라 올라갔어요" in basic["text"]
    llm = FakeLlm()
    llm.reply = (
        "왼쪽은 최대 24°, 오른쪽은 16°까지 기울였어요. "
        "'어깨가 따라 올라갔어요' 안내가 3초 나왔어요."
    )
    assert explain(h, client(h, llm), f"/api/v1/explain/record/{record}").json()["source"] == "ai"
    facts = json.loads(llm.sent()["messages"][1]["content"])  # type: ignore[index]
    assert "자세 요약(검증 중인 측정값)" in facts
    # 입력에 없는 각도는 거부한다(숫자·단위 짝).
    llm.reply = ["오른쪽은 30°까지 기울였어요.", "오른쪽은 30°까지 기울였어요."]
    assert (
        explain(h, client(h, llm), f"/api/v1/explain/record/{record}").json()["source"] == "basic"
    )


def test_recent_explanation_reports_side_averages_and_gap(harness: Harness) -> None:
    h = harness
    h.account()
    for ago in (0, 2):
        attach(h, save(h, ago=ago))
    basic = explain(h, client(h, None), "/api/v1/explain/recent").json()["text"]
    assert "왼쪽 평균 최대 24°" in basic and "오른쪽 16°" in basic and "좌우 차이 8°" in basic
    llm = FakeLlm()
    llm.reply = "목 옆으로 기울이기에서 왼쪽 평균은 24°, 오른쪽은 16°로 좌우 차이가 8°예요."
    assert explain(h, client(h, llm), "/api/v1/explain/recent").json()["source"] == "ai"


def test_impossible_saved_peak_is_left_out(harness: Harness) -> None:
    # 2026-12-02 운영: 목 기울기 최대 170°가 저장되어 AI 요약이 그대로 말했다.
    h = harness
    h.account()
    record = save(h)
    bad = {**FORM, "steps": [{**FORM["steps"][0], "peak": 170.0}, FORM["steps"][1]]}
    response = h.client.post(f"/api/v1/records/stretch/{record}/form", headers=h.csrf(), json=bad)
    assert response.status_code == 200
    text = explain(h, client(h, None), f"/api/v1/explain/record/{record}").json()["text"]
    assert "170" not in text and "오른쪽 최대 16°" in text
    recent = explain(h, client(h, None), "/api/v1/explain/recent").json()["text"]
    assert "170" not in recent


# 사용자 요청(2026-12-02): 자주 나온 안내로 "이런 모습이 보였으니 이렇게 해 보세요"를 알려 준다.
def test_every_correction_cue_has_fixed_advice_without_numbers_or_banned_words() -> None:
    from pathlib import Path

    from app.explain import BANNED, CUE_TIPS

    motions = Path(__file__).resolve().parents[2] / "frontend/src/stretch/form/motions.ts"
    cues = set(re.findall(r"say\('bad', '([^']+)'", motions.read_text(encoding="utf-8")))
    assert cues and cues == set(CUE_TIPS)
    for seen, tip in CUE_TIPS.values():
        assert not re.search(r"\d", seen + tip)
        assert not any(word in seen + tip for word in BANNED)


def test_advice_follows_the_most_frequent_cue_and_side_gap(harness: Harness) -> None:
    h = harness
    h.account()
    record = save(h)
    attach(h, record)
    basic = explain(h, client(h, None), f"/api/v1/explain/record/{record}").json()["text"]
    assert "어깨에 힘이 들어가 같이 올라가는 편이에요" in basic and "보세요" in basic
    attach(h, save(h, ago=2))
    llm = FakeLlm()
    recent = explain(h, client(h, None), "/api/v1/explain/recent").json()["text"]
    # 좌우 차이 8°(기준 5° 이상)가 먼저, 덜 움직인 쪽(오른쪽)을 말한다.
    assert "오른쪽이 왼쪽보다 덜 움직였어요" in recent
    assert len(recent) <= 400
    llm.reply = (
        "최근 14일 중 2일 스트레칭했어요. 오른쪽이 왼쪽보다 덜 움직였어요. "
        "오른쪽 차례에는 숨을 내쉬며 천천히 조금 더 가 보세요."
    )
    assert explain(h, client(h, llm), "/api/v1/explain/recent").json()["source"] == "ai"
    facts = json.loads(llm.sent()["messages"][1]["content"])  # type: ignore[index]
    assert "'주의할 점'의 첫 번째" in llm.sent()["messages"][0]["content"]  # type: ignore[index]
    assert [a["보인 모습"] for a in facts["주의할 점"]][0].startswith(
        "목 옆으로 기울이기에서 오른쪽이"
    )
    assert len(facts["주의할 점"]) == 2


# 사용자 보고(2026-12-03): /coach-notes 첫 요청이 8초를 넘겨(outcome=timeout ms=8547)
# 기본 요약이 나왔고, 20초 뒤 새로고침하니 3초 만에 AI 요약이 나왔다.
# 모델이 메모리에 없을 때 올리는 시간이 제한 시간을 넘긴다.
# 화면을 열 때 미리 모델을 올려 두는 예열 요청을 따로 둔다.
def warm(h: Harness, c: TestClient) -> httpx2.Response:
    return c.post("/api/v1/explain/warm", headers=h.csrf(c))


def test_warm_loads_the_model_without_user_data_or_quota(harness: Harness) -> None:
    h = harness
    h.account("private.person@example.com")
    save(h)
    llm = FakeLlm()
    c = client(h, llm)
    response = warm(h, c)
    assert response.status_code == 200, response.text
    assert response.json() == {}
    assert len(llm.requests) == 1
    sent = llm.sent()
    # 운영 12-03: 빈 메시지는 노트북 토큰 게이트가 400으로 거절했다(outcome=http-400).
    # 평소 설명 요청과 같은 필드로 보내고, 내용은 "{}" 하나, 글자 1개만 만들게 한다.
    normal = FakeLlm()
    explain(h, client(h, normal), "/api/v1/explain/recent")
    assert set(sent) == set(normal.sent())
    assert sent["model"] == "gemma4:e4b-it-qat"
    assert sent["keep_alive"] == -1
    assert sent["stream"] is False
    assert sent["format"] == normal.sent()["format"]
    assert sent["options"] == {"temperature": 0, "num_predict": 1}
    assert sent["messages"] == [{"role": "user", "content": "{}"}]
    assert llm.requests[0].url == httpx2.URL(LLM_URL + "/api/chat")
    assert llm.requests[0].headers["Authorization"] == "Bearer " + TOKEN
    assert "private.person" not in llm.requests[0].content.decode()
    # 예열은 AI 코치 시간당 횟수에 들어가지 않는다(위에서 비교용 설명을 한 번 썼다).
    for _ in range(QUOTA_PER_HOUR - 1):
        assert explain(h, c, "/api/v1/explain/recent").json()["source"] == "ai"


def test_warm_is_sent_at_most_once_a_minute(harness: Harness) -> None:
    h = harness
    h.account()
    llm = FakeLlm()
    c = client(h, llm)
    for _ in range(5):
        assert warm(h, c).status_code == 200
    assert len(llm.requests) == 1


@pytest.mark.parametrize(
    "failure", [httpx2.TimeoutException("loading"), httpx2.ConnectError("x"), 502]
)
def test_warm_failure_is_quiet(harness: Harness, failure: Exception | int) -> None:
    h = harness
    h.account()
    llm = FakeLlm()
    llm.reply = failure
    response = warm(h, client(h, llm))
    assert response.status_code == 200
    assert response.json() == {}


def test_warm_without_llm_does_nothing(harness: Harness) -> None:
    h = harness
    h.account()
    response = warm(h, client(h, None))
    assert response.status_code == 200
    assert response.json() == {}


def test_warm_requires_login_and_csrf(harness: Harness) -> None:
    h = harness
    llm = FakeLlm()
    c = client(h, llm)
    assert warm(h, c).status_code == 401
    h.account()
    c = client(h, llm)
    assert c.post("/api/v1/explain/warm", headers={"Origin": ORIGIN}).status_code == 403
    assert llm.requests == []
