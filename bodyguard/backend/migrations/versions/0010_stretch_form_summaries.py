"""FR-R-03: per-record posture summary (angles, ratios, cue time). No coordinates or video."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0010_stretch_form_summaries"
down_revision = "0009_optional_profile"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "stretch_form_summaries",
        sa.Column("user_id", sa.String(36), primary_key=True),
        sa.Column("record_id", sa.String(36), primary_key=True),
        sa.Column("data", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id", "record_id"],
            ["stretch_records.user_id", "stretch_records.id"],
            ondelete="CASCADE",
            name="form_summary_record",
        ),
        sa.CheckConstraint("octet_length(data::text) <= 8192", name="form_summary_size"),
    )


def downgrade() -> None:
    op.get_bind().execute(sa.text("SET LOCAL lock_timeout = '2s'"))
    op.get_bind().execute(sa.text("LOCK TABLE stretch_form_summaries IN ACCESS EXCLUSIVE MODE"))
    if op.get_bind().scalar(sa.text("SELECT EXISTS(SELECT 1 FROM stretch_form_summaries)")):
        raise RuntimeError("Saved posture summaries require an explicit backup and rollback plan")
    op.drop_table("stretch_form_summaries")
