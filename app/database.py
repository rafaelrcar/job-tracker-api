"""Engine e sessões do SQLAlchemy 2 (modo síncrono).

Escolha deliberada: SQLAlchemy síncrono é mais simples de ler, testar e
depurar num projeto deste tamanho; o FastAPI roda rotas ``def`` num
threadpool, então não bloqueia o event loop. Para alta concorrência,
a migração natural seria SQLAlchemy async + asyncpg.
"""

from collections.abc import Iterator

from fastapi import Request
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    """Base declarativa de todos os modelos."""


def make_engine(database_url: str) -> Engine:
    connect_args = (
        {"check_same_thread": False} if database_url.startswith("sqlite") else {}
    )
    return create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)


def make_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db(request: Request) -> Iterator[Session]:
    """Dependência do FastAPI: uma sessão por requisição."""
    session_factory: sessionmaker[Session] = request.app.state.session_factory
    session = session_factory()
    try:
        yield session
    finally:
        session.close()
