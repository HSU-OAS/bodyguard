"""NFR-08, TRD 11장 배포: the explicit migration step of a Vercel *production build*.

Not app startup: it runs once per production deployment, before traffic moves to it, and a failed
migration fails the build so the previous deployment keeps serving. Preview builds never touch
the shared database.
"""

import os
import sys
from collections.abc import Mapping
from pathlib import Path

from app.platform_database import apply_platform_database


def migration_env(env: Mapping[str, str]) -> dict[str, str] | None:
    if env.get("VERCEL_ENV") != "production":
        return None
    out = dict(env)
    # Schema changes go over a direct connection, not the transaction pooler.
    if "BODYGUARD_DATABASE_URL" not in out and out.get("DATABASE_URL_UNPOOLED"):
        out["DATABASE_URL"] = out["DATABASE_URL_UNPOOLED"]
    apply_platform_database(out)
    return out


def main() -> int:
    env = migration_env(os.environ)
    if env is None:
        print("build_migrate: not a production build, skipping migrations")
        return 0
    os.environ.clear()
    os.environ.update(env)
    from alembic import command
    from alembic.config import Config

    command.upgrade(Config(str(Path(__file__).resolve().parent.parent / "alembic.ini")), "head")
    from sqlalchemy import create_engine, text

    engine = create_engine(env["BODYGUARD_DATABASE_URL"], hide_parameters=True)
    try:
        with engine.connect() as connection:
            version: str = connection.execute(text("SHOW server_version_num")).scalar_one()
        # 시연용 시험 계정(선택). 값은 출력하지 않고 결과만 남긴다.
        demo_email, demo_password = env.get("DEMO_ACCOUNT_EMAIL"), env.get("DEMO_ACCOUNT_PASSWORD")
        if demo_email and demo_password:
            from app.demo_account import ensure_demo_account

            try:
                result = ensure_demo_account(engine, demo_email, demo_password)
                print(f"build_migrate: demo account {result}")
            except ValueError:
                print("build_migrate: demo account settings invalid, skipped")
    finally:
        engine.dispose()
    # Version only (no host/user): readiness accepts PostgreSQL 18 (TRD 5장).
    print(f"build_migrate: database is at head, server_version_num={version}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
