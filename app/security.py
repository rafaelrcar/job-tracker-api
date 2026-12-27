"""Autenticação simples por API key no header ``X-API-Key``.

Suficiente para uma API pessoal/de portfólio: uma única chave secreta
configurada por variável de ambiente, comparada em tempo constante.
Para múltiplos usuários, o passo natural seria JWT + tabela de usuários.
"""

import secrets

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import APIKeyHeader

api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def require_api_key(
    request: Request,
    provided_key: str | None = Depends(api_key_header),
) -> None:
    expected_key: str = request.app.state.settings.api_key
    if provided_key is None or not secrets.compare_digest(
        provided_key.encode(), expected_key.encode()
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="API key ausente ou inválida.",
            headers={"WWW-Authenticate": "ApiKey"},
        )
