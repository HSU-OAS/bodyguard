"""Serverless deploy: Supabase transaction pooler cannot keep prepared statements or pools."""

import os
import secrets

import pytest
from sqlalchemy import text
from sqlalchemy.pool import NullPool, QueuePool

from app.config import Settings
from app.db_engine import make_engine


def settings(pooled: bool) -> Settings:
    raw = os.environ.get("BODYGUARD_TEST_DATABASE_URL")
    if not raw:
        pytest.fail("Set isolated BODYGUARD_TEST_DATABASE_URL (no skip)")
    return Settings(
        environment="test",
        database_url=raw,
        security_key=secrets.token_urlsafe(32),
        origin="http://localhost:5173",
        database_pooled=pooled,
    )


def prepared_after_repeats(pooled: bool) -> int:
    engine = make_engine(settings(pooled))
    try:
        with engine.connect() as connection:
            for value in range(10):
                connection.execute(text("SELECT CAST(:x AS integer)"), {"x": value})
            return int(
                connection.execute(text("SELECT count(*) FROM pg_prepared_statements")).scalar_one()
            )
    finally:
        engine.dispose()


def test_pooled_engine_uses_nullpool_and_no_prepare() -> None:
    engine = make_engine(settings(pooled=True))
    try:
        assert isinstance(engine.pool, NullPool)
        with engine.connect() as connection:
            assert connection.connection.driver_connection.prepare_threshold is None
    finally:
        engine.dispose()


def test_default_engine_unchanged() -> None:
    engine = make_engine(settings(pooled=False))
    try:
        assert isinstance(engine.pool, QueuePool)
        assert engine.pool._pre_ping is True
        assert engine.hide_parameters is True
    finally:
        engine.dispose()


def test_pooled_repeated_query_no_prepared_statement() -> None:
    assert prepared_after_repeats(pooled=True) == 0
    # Control: the default driver does prepare repeated statements, so the check is meaningful.
    assert prepared_after_repeats(pooled=False) > 0
