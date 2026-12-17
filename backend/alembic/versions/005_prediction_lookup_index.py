"""Add the composite index behind latest-prediction lookups

Revision ID: 005
Revises: 004
"""

from typing import Sequence, Union

from alembic import op

revision: str = "005"
down_revision: Union[str, None] = "004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_predictions_lookup "
        "ON predictions (asset, model_key, prediction_type, created_at)"
    )


def downgrade() -> None:
    op.drop_index("ix_predictions_lookup", table_name="predictions")
