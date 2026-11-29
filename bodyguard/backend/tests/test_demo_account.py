"""시연용 시험 계정: 배포 빌드가 환경 변수로 받은 계정을 메일 인증 없이 준비한다."""

import pytest
from sqlalchemy import select

from app.db import users
from app.demo_account import ensure_demo_account
from app.security import passwords
from tests.conftest import Harness

EMAIL = "Demo@Example.com"
PASSWORD = "demo pass 2026"


def row(harness: Harness):
    with harness.engine.connect() as c:
        return c.execute(select(users).where(users.c.email == "demo@example.com")).mappings().one()


def test_creates_verified_password_account_and_can_log_in(harness: Harness) -> None:
    assert ensure_demo_account(harness.engine, EMAIL, PASSWORD) == "created"
    r = row(harness)
    assert r["email_verified_at"] is not None and r["google_sub"] is None
    assert passwords.verify(PASSWORD, r["password_hash"])
    assert harness.login(email="demo@example.com", password=PASSWORD).status_code == 200


def test_same_password_keeps_account_and_sessions(harness: Harness) -> None:
    ensure_demo_account(harness.engine, EMAIL, PASSWORD)
    before = row(harness)
    assert ensure_demo_account(harness.engine, EMAIL, PASSWORD) == "kept"
    after = row(harness)
    assert after["password_hash"] == before["password_hash"]
    assert after["credentials_version"] == before["credentials_version"]


def test_new_password_replaces_hash_and_ends_old_sessions(harness: Harness) -> None:
    ensure_demo_account(harness.engine, EMAIL, PASSWORD)
    before = row(harness)
    assert ensure_demo_account(harness.engine, EMAIL, "another pass 2026") == "updated"
    after = row(harness)
    assert passwords.verify("another pass 2026", after["password_hash"])
    assert after["credentials_version"] == before["credentials_version"] + 1


@pytest.mark.parametrize("email,password", [("not-an-email", PASSWORD), (EMAIL, "short")])
def test_rejects_invalid_values_without_echoing_them(
    harness: Harness, email: str, password: str
) -> None:
    with pytest.raises(ValueError) as error:
        ensure_demo_account(harness.engine, email, password)
    assert password not in str(error.value) and email not in str(error.value)
