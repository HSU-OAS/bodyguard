"""TRD 11장 배포: map the DB address a hosting integration injects onto BODYGUARD settings.

Vercel's Neon integration puts the pooled address in DATABASE_URL (or POSTGRES_URL). Reading it
here means nobody copies a password-bearing URL by hand. Explicit BODYGUARD_* values always win.
"""

from collections.abc import MutableMapping

_SCHEMES = ("postgresql://", "postgres://")


def apply_platform_database(env: MutableMapping[str, str]) -> None:
    if "BODYGUARD_DATABASE_URL" in env:
        return
    raw = env.get("DATABASE_URL") or env.get("POSTGRES_URL")
    if not raw:
        return
    for scheme in _SCHEMES:
        if raw.startswith(scheme):
            env["BODYGUARD_DATABASE_URL"] = "postgresql+psycopg://" + raw[len(scheme) :]
            # Integration addresses go through the provider's pooler.
            env.setdefault("BODYGUARD_DATABASE_POOLED", "true")
            return
