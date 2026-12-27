from fastapi.testclient import TestClient


def test_list_without_api_key_returns_401(client: TestClient) -> None:
    assert client.get("/applications").status_code == 401


def test_list_with_wrong_api_key_returns_401(client: TestClient) -> None:
    response = client.get("/applications", headers={"X-API-Key": "chave-errada"})
    assert response.status_code == 401


def test_create_without_api_key_returns_401(client: TestClient) -> None:
    response = client.post(
        "/applications", json={"company": "Empresa Exemplo", "role": "Dev Júnior"}
    )
    assert response.status_code == 401
