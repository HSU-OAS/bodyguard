"""FR-21/IF-06: 기록 설명은 보조 기능이다. LLM이 없거나 틀리면 기본 문구로 대신한다."""

import json
from datetime import timedelta
from uuid import uuid4

import httpx2
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from app.config import Settings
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
        "가" * 301,  # 너무 김
        "Great job on the stretch today!",  # 한국어 아님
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
