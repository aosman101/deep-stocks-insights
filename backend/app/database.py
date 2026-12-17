"""
Deep Stock Insights - Database Setup
SQLAlchemy engine, session factory, and base model class.
"""

from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import declarative_base
from sqlalchemy.orm import sessionmaker
from app.config import settings

_url = make_url(settings.DATABASE_URL)
IS_SQLITE = _url.get_backend_name() == "sqlite"

if IS_SQLITE and _url.database and _url.database != ":memory:":
    Path(_url.database).parent.mkdir(parents=True, exist_ok=True)

# SQLite engine — swap DATABASE_URL in .env for PostgreSQL in production
engine = create_engine(
    _url,
    connect_args={"check_same_thread": False, "timeout": 30} if IS_SQLITE else {},
    echo=settings.DB_ECHO,   # every SQL statement to the log: slow, so opt-in only
    pool_pre_ping=True,
)

if IS_SQLITE:
    @event.listens_for(engine, "connect")
    def _tune_sqlite(dbapi_connection, _record):
        """WAL lets pages read while a background job writes."""
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    """Dependency that provides a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def create_all_tables():
    """Create all tables defined in models. Called at app startup."""
    # Import models so SQLAlchemy registers them before creating tables
    from app.models import user, prediction, price_cache, agent  # noqa: F401
    Base.metadata.create_all(bind=engine)
