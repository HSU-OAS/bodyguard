"""FR-U-01 시연용 시험 계정 (사용자 요청 2026-11-29).

교수님·평가자가 메일 인증 없이 바로 들어가 볼 수 있도록, 운영 빌드가 Vercel 환경 변수
`DEMO_ACCOUNT_EMAIL`·`DEMO_ACCOUNT_PASSWORD`로 받은 계정 하나를 준비한다. 값은 로그에 남기지 않는다.
일반 가입과 같은 검사(이메일 형식, 비밀번호 8~128자)와 같은 argon2 해시를 쓴다.
"""

from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

from pydantic import SecretStr, ValidationError
from sqlalchemy import Engine, select, update
from sqlalchemy.dialects.postgresql import insert

from app.db import users
from app.main import Credentials
from app.security import passwords


def ensure_demo_account(
    engine: Engine, email: str, password: str
) -> Literal["created", "kept", "updated"]:
    try:
        checked = Credentials(email=email, password=SecretStr(password))
    except ValidationError:
        raise ValueError("Invalid demo account settings") from None
    address = checked.email
    secret = checked.password.get_secret_value()
    now = datetime.now(UTC)
    with engine.begin() as connection:
        existing = (
            connection.execute(
                select(users.c.id, users.c.password_hash).where(users.c.email == address)
            )
            .mappings()
            .one_or_none()
        )
        if existing is None:
            connection.execute(
                insert(users)
                .values(
                    id=str(uuid4()),
                    email=address,
                    password_hash=passwords.hash(secret),
                    email_verified_at=now,
                    created_at=now,
                )
                .on_conflict_do_nothing(index_elements=[users.c.email])
            )
            return "created"
        if existing["password_hash"] and passwords.verify(secret, existing["password_hash"]):
            return "kept"
        if existing["password_hash"] is None:
            # Google 계정과 같은 주소면 건드리지 않는다.
            raise ValueError("Demo address belongs to a non-password account")
        connection.execute(
            update(users)
            .where(users.c.id == existing["id"])
            .values(
                password_hash=passwords.hash(secret),
                credentials_version=users.c.credentials_version + 1,
            )
        )
        return "updated"
