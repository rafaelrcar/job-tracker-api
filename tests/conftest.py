"""Fixtures: app isolada por teste, com SQLite temporário."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

API_KEY = "test-api-key"


@pytest.fixture()
def client(tmp_path: Path) -> Iterator[TestClient]:
    settings = Settings(
        database_url=f"sqlite:///{tmp_path}/test.db",
        api_key=API_KEY,
    )
    with TestClient(create_app(settings)) as test_client:
        yield test_client


@pytest.fixture()
def auth_headers() -> dict[str, str]:
    return {"X-API-Key": API_KEY}


def make_application(client: TestClient, headers: dict[str, str], **overrides: object) -> dict:
    """Cria uma candidatura fictícia e devolve o JSON da resposta."""
    payload: dict[str, object] = {
        "company": "Empresa Exemplo",
        "role": "Desenvolvedor Python Júnior",
        "status": "applied",
        "work_model": "remote",
        "source": "Gupy",
    }
    payload.update(overrides)
    response = client.post("/applications", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()
