"""TRD 11장 배포: only production builds migrate, and they use the direct (unpooled) address."""

from app.build_migrate import migration_env

POOLED = "postgresql://u:p@ep-x-pooler.ap-southeast-1.aws.neon.tech/db?sslmode=require"
DIRECT = "postgresql://u:p@ep-x.ap-southeast-1.aws.neon.tech/db?sslmode=require"


def test_preview_and_local_builds_skip() -> None:
    assert migration_env({"VERCEL_ENV": "preview", "DATABASE_URL": POOLED}) is None
    assert migration_env({"DATABASE_URL": POOLED}) is None


def test_production_prefers_direct_connection() -> None:
    env = migration_env(
        {"VERCEL_ENV": "production", "DATABASE_URL": POOLED, "DATABASE_URL_UNPOOLED": DIRECT}
    )
    assert env is not None
    assert env["BODYGUARD_DATABASE_URL"] == "postgresql+psycopg://" + DIRECT.split("://", 1)[1]


def test_explicit_setting_wins() -> None:
    env = migration_env(
        {
            "VERCEL_ENV": "production",
            "DATABASE_URL_UNPOOLED": DIRECT,
            "BODYGUARD_DATABASE_URL": "postgresql+psycopg://own/db",
        }
    )
    assert env is not None
    assert env["BODYGUARD_DATABASE_URL"] == "postgresql+psycopg://own/db"
