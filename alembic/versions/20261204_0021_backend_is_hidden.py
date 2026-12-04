"""backends.is_hidden for operator fleet hide (Bengaluru TC44)."""
from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision: str = "20261204_0021"
down_revision: Union[str, None] = "20261203_0020"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if "backends" not in inspect(bind).get_table_names():
        return
    cols = {c["name"] for c in inspect(bind).get_columns("backends")}
    if "is_hidden" in cols:
        return
    with op.batch_alter_table("backends") as batch:
        batch.add_column(
            sa.Column("is_hidden", sa.Boolean(), nullable=False, server_default=sa.false()),
        )


def downgrade() -> None:
    bind = op.get_bind()
    if "backends" not in inspect(bind).get_table_names():
        return
    cols = {c["name"] for c in inspect(bind).get_columns("backends")}
    if "is_hidden" not in cols:
        return
    with op.batch_alter_table("backends") as batch:
        batch.drop_column("is_hidden")