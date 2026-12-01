"""FR-R-03 자세 요약 (사용자 요청 2026-12-02).

브라우저가 코칭 중 계산한 단계별 도달 각도·비율, 유지 중 평균·흔들림, 교정 안내 시간만 받는다.
관절 좌표·영상은 받지 않는다(ADR-0003). 모르는 필드는 거부한다. 값은 검증 중인 측정값이다.
기록(stretch_records)에 외래 키로 매달려 기록 삭제·탈퇴 때 함께 지워진다.
"""

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Query, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import Connection, Engine, select
from sqlalchemy.dialects.postgresql import insert

from app.db import stretch_form_summaries, stretch_records

LABEL = r"^[0-9가-힣 ]{1,20}$"
# 앱의 교정 안내 문구 모양. 영어·기호로 된 임의 지시문은 받지 않는다(LLM 입력으로도 쓰인다).
CUE = r"^[가-힣0-9 ,.!?·~'’()]{1,40}$"


class FormStepIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(pattern=LABEL)
    unit: Literal["°", "%"]
    goal: float = Field(ge=0, le=400)
    peak: float = Field(ge=0, le=400)
    hold_avg: float | None = Field(default=None, ge=0, le=400)
    wobble: float | None = Field(default=None, ge=0, le=200)
    hold_ms: int = Field(ge=0, le=86_400_000)


class FormCueIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(pattern=CUE)
    ms: int = Field(ge=0, le=86_400_000)


class FormSummaryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    version: Literal["form-summary-v1"]
    steps: list[FormStepIn] = Field(min_length=1, max_length=10)
    cues: list[FormCueIn] = Field(max_length=6)
    lost_ratio: float = Field(ge=0, le=1)


class FormListItem(BaseModel):
    record_id: str
    motion_id: str
    ended_at: datetime
    form: FormSummaryIn


class FormList(BaseModel):
    items: list[FormListItem]


def register_form_summaries(
    app: FastAPI,
    db: Engine,
    clock: Callable[[], datetime],
    owner: Callable[[Connection, Request, bool], str],
    binding: Callable[[Request, str, str | None, str | None], None],
) -> None:
    @app.post(
        "/api/v1/records/stretch/{record_id}/form",
        response_model=FormSummaryIn,
        responses={409: {"description": "같은 기록에 다른 자세 요약이 이미 있음"}},
    )
    def save_form(
        record_id: str,
        payload: FormSummaryIn,
        request: Request,
        supplied: str | None = Header(None, alias="X-CSRF-Token"),
        expected_owner: str | None = Header(None, alias="X-Account-ID"),
    ) -> FormSummaryIn:
        with db.begin() as connection:
            user_id = owner(connection, request, True)
            binding(request, user_id, supplied, expected_owner)
            exists = connection.execute(
                select(stretch_records.c.id).where(
                    stretch_records.c.user_id == user_id, stretch_records.c.id == record_id
                )
            ).first()
            if exists is None:
                raise HTTPException(404, "기록을 찾을 수 없습니다.")
            data = payload.model_dump(mode="json")
            connection.execute(
                insert(stretch_form_summaries)
                .values(user_id=user_id, record_id=record_id, data=data, created_at=clock())
                .on_conflict_do_nothing(index_elements=["user_id", "record_id"])
            )
            stored: object = connection.execute(
                select(stretch_form_summaries.c.data).where(
                    stretch_form_summaries.c.user_id == user_id,
                    stretch_form_summaries.c.record_id == record_id,
                )
            ).scalar_one()
            if stored != data:
                raise HTTPException(409, "같은 기록의 자세 요약이 다릅니다.")
            return payload

    @app.get("/api/v1/records/stretch/{record_id}/form", response_model=FormSummaryIn)
    def read_form(
        record_id: str,
        request: Request,
        supplied: str | None = Header(None, alias="X-CSRF-Token"),
        expected_owner: str | None = Header(None, alias="X-Account-ID"),
    ) -> FormSummaryIn:
        with db.begin() as connection:
            user_id = owner(connection, request, False)
            binding(request, user_id, supplied, expected_owner)
            data = connection.execute(
                select(stretch_form_summaries.c.data).where(
                    stretch_form_summaries.c.user_id == user_id,
                    stretch_form_summaries.c.record_id == record_id,
                )
            ).scalar_one_or_none()
            if data is None:
                raise HTTPException(404, "자세 요약이 없습니다.")
            return FormSummaryIn.model_validate(data)

    @app.get("/api/v1/records/form", response_model=FormList)
    def list_forms(
        request: Request,
        start: AwareDatetime,
        end: AwareDatetime | None = None,
        limit: int = Query(default=200, ge=1, le=500),
        supplied: str | None = Header(None, alias="X-CSRF-Token"),
        expected_owner: str | None = Header(None, alias="X-Account-ID"),
    ) -> FormList:
        with db.begin() as connection:
            user_id = owner(connection, request, False)
            binding(request, user_id, supplied, expected_owner)
            upper = end or clock().astimezone(UTC) + timedelta(minutes=5)
            if start >= upper:
                raise HTTPException(422, "입력 형식을 확인해 주세요.")
            rows = (
                connection.execute(
                    select(
                        stretch_records.c.id,
                        stretch_records.c.motion_id,
                        stretch_records.c.ended_at,
                        stretch_form_summaries.c.data,
                    )
                    .join(
                        stretch_form_summaries,
                        (stretch_form_summaries.c.user_id == stretch_records.c.user_id)
                        & (stretch_form_summaries.c.record_id == stretch_records.c.id),
                    )
                    .where(
                        stretch_records.c.user_id == user_id,
                        stretch_records.c.ended_at >= start,
                        stretch_records.c.ended_at < upper,
                    )
                    .order_by(stretch_records.c.ended_at.desc(), stretch_records.c.id.desc())
                    .limit(limit)
                )
                .mappings()
                .all()
            )
            return FormList(
                items=[
                    FormListItem(
                        record_id=r["id"],
                        motion_id=r["motion_id"],
                        ended_at=r["ended_at"],
                        form=FormSummaryIn.model_validate(r["data"]),
                    )
                    for r in rows
                ]
            )
