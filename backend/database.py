"""Database engine, session factory, and Base metadata for DukaanAwaaz.

Designed for SQLite by default (zero-config local/Docker boot) while staying
strictly compatible with PostgreSQL via SQLAlchemy 2.0 ORM.
"""

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

DEFAULT_DATABASE_URL = "sqlite:///./data/dukaanawaaz.db"
VERCEL_DEFAULT_DATABASE_URL = "sqlite:////tmp/dukaanawaaz.db"


class Base(DeclarativeBase):
    """Declarative base for all DukaanAwaaz ORM models."""


def get_database_url() -> str:
    """Resolve DATABASE_URL from environment with zero-key default fallback."""
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        return url
    # Vercel Serverless Functions have a read-only deployment filesystem except /tmp.
    if os.getenv("VERCEL"):
        return VERCEL_DEFAULT_DATABASE_URL
    return DEFAULT_DATABASE_URL


def _ensure_sqlite_parent_dir(db_url: str) -> None:
    """Create parent directory for file-backed SQLite databases automatically."""
    if not db_url.startswith("sqlite:///"):
        return
    raw_path = db_url.removeprefix("sqlite:///")
    if not raw_path or raw_path == ":memory:":
        return
    parent = Path(raw_path).expanduser().parent
    if str(parent) and str(parent) != ".":
        parent.mkdir(parents=True, exist_ok=True)


def build_engine(db_url: str | None = None) -> Engine:
    """Create a configured SQLAlchemy engine for SQLite or PostgreSQL."""
    resolved_url = db_url or get_database_url()
    _ensure_sqlite_parent_dir(resolved_url)

    connect_args: dict[str, object] = {}
    if resolved_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False

    eng = create_engine(
        resolved_url,
        connect_args=connect_args,
        future=True,
        pool_pre_ping=True,
    )

    if resolved_url.startswith("sqlite"):
        @event.listens_for(eng, "connect")
        def _enable_sqlite_fk(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return eng


engine = build_engine()
SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
    class_=Session,
)


def init_db(target_engine: Engine | None = None) -> None:
    """Create all ORM tables if they do not already exist and run safe column migrations."""
    # Import models to guarantee metadata registration before create_all.
    from backend import models  # noqa: F401

    eng = target_engine or engine
    Base.metadata.create_all(bind=eng)

    # Graceful backward-compatible migration for existing DBs missing shops.voice_gender
    inspector = inspect(eng)
    if inspector.has_table("shops"):
        cols = {c["name"] for c in inspector.get_columns("shops")}
        if "voice_gender" not in cols:
            with eng.begin() as conn:
                conn.execute(
                    text(
                        "ALTER TABLE shops ADD COLUMN voice_gender VARCHAR(16) NOT NULL DEFAULT 'female'"
                    )
                )


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy Session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
