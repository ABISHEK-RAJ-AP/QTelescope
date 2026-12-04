"""backend_telemetry.pending_jobs nullable (unknown queue depth)."""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision: str = "20261203_0020"
down_revision: Union[str, None] = "20261120_0019"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if "backend_telemetry" not in inspect(bind).get_table_names():
        return
    with op.batch_alter_table("backend_telemetry") as batch:
        batch.alter_column(
            "pending_jobs",
            existing_type=sa.Integer(),
            nullable=True,
        )


def downgrade() -> None:
    bind = op.get_bind()
    if "backend_telemetry" not in inspect(bind).get_table_names():
        return
    with op.batch_alter_table("backend_telemetry") as batch:
        batch.alter_column(
            "pending_jobs",
            existing_type=sa.Integer(),
            nullable=False,
        )