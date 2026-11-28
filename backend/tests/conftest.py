"""Shared pytest fixtures providing isolated SQLite DB per test."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

REPO_ROOT = str(Path(__file__).resolve().parents[2])
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from backend import database  # noqa: E402
from backend.main import app  # noqa: E402
from backend.seed import seed_demo_shop  # noqa: E402


@pytest.fixture()
def db_session(tmp_path: Path) -> Session:
    """Provide an isolated file-backed SQLite DB seeded with Gupta Kirana Store."""
    db_file = tmp_path / "test_dukaanawaaz.db"
    eng = database.build_engine(f"sqlite:///{db_file}")
    database.init_db(target_engine=eng)
    TestingSessionLocal = sessionmaker(
        bind=eng, autoflush=False, autocommit=False, expire_on_commit=False
    )
    session = TestingSessionLocal()
    seed_demo_shop(session, force_reset=True)
    try:
        yield session
    finally:
        session.close()
        eng.dispose()


@pytest.fixture()
def api_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Provide a FastAPI TestClient wired to an isolated DB with ZERO API keys."""
    monkeypatch.delenv("WISPR_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    db_file = tmp_path / "api_dukaanawaaz.db"
    eng = database.build_engine(f"sqlite:///{db_file}")
    database.init_db(target_engine=eng)
    TestingSessionLocal = sessionmaker(
        bind=eng, autoflush=False, autocommit=False, expire_on_commit=False
    )

    def _override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    monkeypatch.setattr(database, "engine", eng)
    monkeypatch.setattr(database, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr("backend.main.SessionLocal", TestingSessionLocal)
    app.dependency_overrides[database.get_db] = _override_get_db

    with TestClient(app) as client:
        yield client

    app.dependency_overrides.clear()
    eng.dispose()
