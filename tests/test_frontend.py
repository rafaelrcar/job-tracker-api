"""O dashboard vanilla é servido na raiz, sem sombrear a API."""

from fastapi.testclient import TestClient


def test_dashboard_is_served_at_root(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "Job Tracker" in response.text
    assert "/app.js" in response.text
    assert "/styles.css" in response.text


def test_dashboard_assets_are_served(client: TestClient) -> None:
    assert client.get("/styles.css").status_code == 200
    script = client.get("/app.js")
    assert script.status_code == 200
    assert "localStorage" in script.text
    assert client.get("/lib.js").status_code == 200


def test_frontend_does_not_shadow_api(client: TestClient) -> None:
    assert client.get("/health").status_code == 200
    # Sem API key, a listagem continua protegida mesmo com o front na raiz.
    assert client.get("/applications").status_code == 401
