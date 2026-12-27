"""Ponto de entrada da API: factory ``create_app`` e instância ``app``."""

import logging
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.staticfiles import StaticFiles

from app import models  # noqa: F401  (registra os modelos no metadata)
from app.config import Settings, get_settings
from app.database import Base, make_engine, make_session_factory
from app.routers import applications, health

logger = logging.getLogger("job_tracker")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(
        level=settings.log_level,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

    engine = make_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        # create_all é suficiente para este projeto (schema único, sem
        # dados legados). Num sistema em evolução, o passo seguinte
        # seria Alembic para migrações versionadas — ver README.
        Base.metadata.create_all(bind=engine)
        logger.info("Job Tracker API iniciada (banco: %s)", engine.url.drivername)
        yield
        engine.dispose()

    app = FastAPI(
        title=settings.app_name,
        description=(
            "API para acompanhar candidaturas a vagas: CRUD, status, "
            "filtros e paginação. Endpoints de candidaturas exigem o "
            "header X-API-Key."
        ),
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.session_factory = make_session_factory(engine)

    @app.middleware("http")
    async def log_requests(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        started = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - started) * 1000
        logger.info(
            "%s %s -> %s (%.1f ms)",
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
        return response

    app.include_router(health.router)
    app.include_router(applications.router)

    # Dashboard vanilla servido pelo próprio FastAPI na raiz ("/").
    # Montado por último para não sombrear /health, /applications nem /docs.
    static_dir = Path(__file__).parent / "static"
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")
    return app


app = create_app()
