from fastapi.testclient import TestClient

from tests.conftest import make_application


def _patch(client: TestClient, headers: dict[str, str], app_id: int, **data: object):
    return client.patch(f"/applications/{app_id}", json=data, headers=headers)


def _stats(client: TestClient, headers: dict[str, str]) -> dict:
    response = client.get("/applications/stats", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def test_history_records_only_status_changes(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    app_id = make_application(client, auth_headers, status="saved")["id"]
    _patch(client, auth_headers, app_id, status="applied")
    _patch(client, auth_headers, app_id, status="applied", notes="sem mudança")
    _patch(client, auth_headers, app_id, status="interview")

    history = client.get(f"/applications/{app_id}/history", headers=auth_headers).json()
    assert [event["status"] for event in history] == ["saved", "applied", "interview"]
    assert all(event["changed_at"] for event in history)


def test_history_requires_key_and_existing_application(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    assert client.get("/applications/1/history").status_code == 401
    response = client.get("/applications/9999/history", headers=auth_headers)
    assert response.status_code == 404


def test_delete_application_removes_its_history(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    app_id = make_application(client, auth_headers, status="interview")["id"]
    client.delete(f"/applications/{app_id}", headers=auth_headers)
    # O SQLite reaproveita o id: o histórico antigo não pode reaparecer.
    new_id = make_application(client, auth_headers, status="saved")["id"]
    history = client.get(f"/applications/{new_id}/history", headers=auth_headers).json()
    assert [event["status"] for event in history] == ["saved"]


def test_stats_empty(client: TestClient, auth_headers: dict[str, str]) -> None:
    assert client.get("/applications/stats").status_code == 401
    stats = _stats(client, auth_headers)
    assert stats["total"] == 0
    assert stats["response_rate"] is None
    assert stats["by_status"]["saved"] == 0


def test_stats_counts_funnel_and_response_rate(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    make_application(client, auth_headers, status="saved")
    make_application(client, auth_headers, status="applied")
    # Recusada depois da entrevista: conta até a entrevista no funil.
    rejected = make_application(client, auth_headers, status="interview")["id"]
    _patch(client, auth_headers, rejected, status="rejected")
    # Movida por engano e corrigida: vale só a etapa atual.
    mistake = make_application(client, auth_headers, status="applied")["id"]
    _patch(client, auth_headers, mistake, status="offer")
    _patch(client, auth_headers, mistake, status="applied")
    # Desistência de vaga apenas salva: nunca foi enviada.
    withdrawn = make_application(client, auth_headers, status="saved")["id"]
    _patch(client, auth_headers, withdrawn, status="withdrawn")

    stats = _stats(client, auth_headers)
    assert stats["total"] == 5
    assert stats["in_progress"] == 2
    assert stats["submitted"] == 3
    assert stats["responded"] == 1
    assert abs(stats["response_rate"] - 1 / 3) < 1e-9
    assert {step["status"]: step["count"] for step in stats["funnel"]} == {
        "applied": 3,
        "screening": 1,
        "test": 1,
        "interview": 1,
        "offer": 0,
    }


def test_patch_validates_required_fields(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    app_id = make_application(client, auth_headers, location="Recife, PE")["id"]
    for payload in ({"company": None}, {"role": "   "}, {"status": None}):
        response = _patch(client, auth_headers, app_id, **payload)
        assert response.status_code == 422, payload
    # Campos opcionais continuam podendo ser limpos com null.
    response = _patch(client, auth_headers, app_id, location=None)
    assert response.json()["location"] is None


def test_url_only_accepts_http(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    base = {"company": "Empresa Exemplo", "role": "Dev"}
    bad = client.post(
        "/applications", json={**base, "url": "javascript:alert(1)"}, headers=auth_headers
    )
    assert bad.status_code == 422
    good = make_application(client, auth_headers, url="https://exemplo.com/vaga")
    assert good["url"] == "https://exemplo.com/vaga"
