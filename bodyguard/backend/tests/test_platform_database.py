"""TRD 11장 배포: use the DB address Vercel's Neon integration injects, without copying secrets."""

from app.platform_database import apply_platform_database

NEON = "postgresql://u:p@ep-x-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"


def test_uses_injected_database_url_with_psycopg_driver_and_pooling() -> None:
    env = {"DATABASE_URL": NEON}
    apply_platform_database(env)
    assert env["BODYGUARD_DATABASE_URL"] == "postgresql+psycopg://" + NEON.split("://", 1)[1]
    assert env["BODYGUARD_DATABASE_POOLED"] == "true"


def test_accepts_postgres_scheme_and_postgres_url_name() -> None:
    env = {"POSTGRES_URL": "postgres://u:p@h/db?sslmode=require"}
    apply_platform_database(env)
    assert env["BODYGUARD_DATABASE_URL"] == "postgresql+psycopg://u:p@h/db?sslmode=require"


def test_explicit_settings_win() -> None:
    env = {
        "DATABASE_URL": NEON,
        "BODYGUARD_DATABASE_URL": "postgresql+psycopg://own/db",
        "BODYGUARD_DATABASE_POOLED": "false",
    }
    apply_platform_database(env)
    assert env["BODYGUARD_DATABASE_URL"] == "postgresql+psycopg://own/db"
    assert env["BODYGUARD_DATABASE_POOLED"] == "false"


def test_nothing_injected_leaves_environment_alone() -> None:
    env: dict[str, str] = {}
    apply_platform_database(env)
    assert env == {}


def test_unknown_scheme_is_not_rewritten() -> None:
    env = {"DATABASE_URL": "mysql://u:p@h/db"}
    apply_platform_database(env)
    assert "BODYGUARD_DATABASE_URL" not in env
