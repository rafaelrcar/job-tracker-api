from fastapi.testclient import TestClient

from tests.conftest import make_application


def test_create_and_get_application(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    created = make_application(client, auth_headers)
    assert created["company"] == "Empresa Exemplo"
    assert created["status"] == "applied"
    assert created["id"] >= 1
    assert created["created_at"]

    response = client.get(f"/applications/{created['id']}", headers=auth_headers)
    assert response.status_code == 200
    assert response.json()["role"] == "Desenvolvedor Python Júnior"


def test_create_defaults_status_to_saved(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    response = client.post(
        "/applications",
        json={"company": "Outra Empresa", "role": "Analista de Dados Júnior"},
        headers=auth_headers,
    )
    assert response.status_code == 201
    assert response.json()["status"] == "saved"


def test_create_with_invalid_status_returns_422(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    response = client.post(
        "/applications",
        json={"company": "Empresa Exemplo", "role": "Dev", "status": "voando"},
        headers=auth_headers,
    )
    assert response.status_code == 422


def test_create_with_blank_company_returns_422(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    response = client.post(
        "/applications",
        json={"company": "   ", "role": "Dev Júnior"},
        headers=auth_headers,
    )
    assert response.status_code == 422


def test_get_missing_application_returns_404(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    response = client.get("/applications/9999", headers=auth_headers)
    assert response.status_code == 404


def test_update_status_with_patch(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    created = make_application(client, auth_headers)
    response = client.patch(
        f"/applications/{created['id']}",
        json={"status": "interview", "notes": "Entrevista técnica agendada."},
        headers=auth_headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "interview"
    assert body["notes"] == "Entrevista técnica agendada."
    assert body["company"] == "Empresa Exemplo"  # campo não enviado é preservado


def test_update_missing_application_returns_404(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    response = client.patch(
        "/applications/9999", json={"status": "offer"}, headers=auth_headers
    )
    assert response.status_code == 404


def test_delete_application(client: TestClient, auth_headers: dict[str, str]) -> None:
    created = make_application(client, auth_headers)
    response = client.delete(f"/applications/{created['id']}", headers=auth_headers)
    assert response.status_code == 204

    assert (
        client.get(f"/applications/{created['id']}", headers=auth_headers).status_code
        == 404
    )


def test_delete_missing_application_returns_404(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    assert client.delete("/applications/9999", headers=auth_headers).status_code == 404


def test_list_filters_by_status_and_work_model(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    make_application(client, auth_headers, company="Alfa", status="applied")
    make_application(
        client, auth_headers, company="Beta", status="interview", work_model="hybrid"
    )
    make_application(client, auth_headers, company="Gama", status="interview")

    by_status = client.get(
        "/applications", params={"status": "interview"}, headers=auth_headers
    ).json()
    assert by_status["total"] == 2
    assert {item["company"] for item in by_status["items"]} == {"Beta", "Gama"}

    by_model = client.get(
        "/applications", params={"work_model": "hybrid"}, headers=auth_headers
    ).json()
    assert by_model["total"] == 1
    assert by_model["items"][0]["company"] == "Beta"


def test_list_search_matches_company_or_role(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    make_application(client, auth_headers, company="Alfa Tech", role="Dev Python")
    make_application(client, auth_headers, company="Beta", role="Cientista de Dados")

    by_company = client.get(
        "/applications", params={"search": "alfa"}, headers=auth_headers
    ).json()
    assert by_company["total"] == 1

    by_role = client.get(
        "/applications", params={"search": "dados"}, headers=auth_headers
    ).json()
    assert by_role["total"] == 1
    assert by_role["items"][0]["company"] == "Beta"


def test_list_pagination(client: TestClient, auth_headers: dict[str, str]) -> None:
    for index in range(5):
        make_application(client, auth_headers, company=f"Empresa {index}")

    first_page = client.get(
        "/applications", params={"limit": 2, "offset": 0}, headers=auth_headers
    ).json()
    assert first_page["total"] == 5
    assert len(first_page["items"]) == 2

    last_page = client.get(
        "/applications", params={"limit": 2, "offset": 4}, headers=auth_headers
    ).json()
    assert len(last_page["items"]) == 1

    first_ids = {item["id"] for item in first_page["items"]}
    last_ids = {item["id"] for item in last_page["items"]}
    assert first_ids.isdisjoint(last_ids)
