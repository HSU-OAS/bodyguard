"""TRD 11장 배포: readiness through a transaction pooler (Neon/Supabase) keeps its bounds.

Poolers reject the `options` startup parameter, so the pooled probe sets its read-only
transaction and timeouts inside the transaction instead.
"""

import time

from fastapi.testclient import TestClient
from sqlalchemy import text

from app.main import create_app
from tests.conftest import Harness


def pooled_client(harness: Harness) -> TestClient:
    settings = harness.settings.model_copy(update={"database_pooled": True})
    return TestClient(
        create_app(
            settings,
            harness.engine,
            harness.mail,
            harness.clock,
            reset_mail=harness.mail,
            withdraw_mail=harness.mail,
        )
    )


def test_pooled_probe_sends_no_startup_options_and_is_ready(harness: Harness) -> None:
    client = pooled_client(harness)
    probe = client.app.state.readiness_probe
    assert "options" not in probe._kwargs
    assert client.get("/api/v1/health/ready").json() == {"status": "ready"}


def test_pooled_probe_statement_timeout_is_bounded(harness: Harness) -> None:
    client = pooled_client(harness)
    probe = client.app.state.readiness_probe
    queries = probe._queries
    started = time.monotonic()
    try:
        probe._queries = ("SELECT pg_sleep(10)",)
        assert client.get("/api/v1/health/ready").status_code == 503
        assert 0.7 < time.monotonic() - started < 3
    finally:
        probe._queries = queries
    assert client.get("/api/v1/health/ready").status_code == 200


def test_pooled_probe_lock_timeout_is_bounded(harness: Harness) -> None:
    client = pooled_client(harness)
    with harness.engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.execute(text("LOCK TABLE users IN ACCESS EXCLUSIVE MODE"))
            started = time.monotonic()
            assert client.get("/api/v1/health/ready").status_code == 503
            assert time.monotonic() - started < 2
        finally:
            transaction.rollback()
    assert client.get("/api/v1/health/ready").status_code == 200
