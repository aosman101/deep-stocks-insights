"""Store the 90% price range with each prediction

Revision ID: 006
Revises: 005
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "006"
down_revision: Union[str, None] = "005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("predictions", sa.Column("range_lower", sa.Float(), nullable=True))
    op.add_column("predictions", sa.Column("range_upper", sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column("predictions", "range_upper")
    op.drop_column("predictions", "range_lower")
