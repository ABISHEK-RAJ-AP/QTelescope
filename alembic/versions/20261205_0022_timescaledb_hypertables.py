"""Turn the high-volume telemetry tables into TimescaleDB hypertables (PostgreSQL only).

No-op on SQLite and on PostgreSQL without the timescaledb extension, so plain installs keep working.
Compression targets chunks older than 14 days. No retention policy is added: dropping history is a
data-governance decision for the operator (see docs/DATABASE_POSTGRES.md).
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
from sqlalchemy import inspect, text

revision: str = "20261205_0022"
down_revision: Union[str, None] = "20261204_0021"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("backend_telemetry", "qubit_telemetry", "gate_telemetry", "calibration_snapshots")
SEGMENT_BY = "backend_id"


def _timescale_available(bind) -> bool:
    if bind.dialect.name != "postgresql":
        return False
    return bool(bind.execute(text("SELECT 1 FROM pg_available_extensions WHERE name = 'timescaledb'")).scalar())


def upgrade() -> None:
    bind = op.get_bind()
    if not _timescale_available(bind):
        return
    op.execute("CREATE EXTENSION IF NOT EXISTS timescaledb")
    existing = set(inspect(bind).get_table_names())
    for table in TABLES:
        if table not in existing:
            continue
        already = bind.execute(
            text("SELECT 1 FROM timescaledb_information.hypertables WHERE hypertable_name = :t"), {"t": table}
        ).scalar()
        if already:
            continue
        # A hypertable's primary key must include the partitioning column.
        op.execute(f'ALTER TABLE "{table}" ALTER COLUMN "timestamp" SET NOT NULL')
        op.execute(f'ALTER TABLE "{table}" DROP CONSTRAINT IF EXISTS "{table}_pkey"')
        op.execute(f'ALTER TABLE "{table}" ADD PRIMARY KEY (id, "timestamp")')
        op.execute(
            f"SELECT create_hypertable('{table}', 'timestamp', migrate_data => true, "
            "chunk_time_interval => INTERVAL '7 days', if_not_exists => true)"
        )
        op.execute(
            f"ALTER TABLE \"{table}\" SET (timescaledb.compress, timescaledb.compress_segmentby = '{SEGMENT_BY}')"
        )
        op.execute(f"SELECT add_compression_policy('{table}', INTERVAL '14 days', if_not_exists => true)")


def downgrade() -> None:
    # Converting a hypertable back to a plain table needs a full data copy; restore from backup instead.
    pass
