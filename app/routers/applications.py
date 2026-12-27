"""Endpoints REST de candidaturas (todos exigem X-API-Key)."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app import services
from app.database import get_db
from app.models import ApplicationStatus, WorkModel
from app.schemas import (
    ApplicationCreate,
    ApplicationPage,
    ApplicationRead,
    ApplicationStats,
    ApplicationUpdate,
    StatusEventRead,
)
from app.security import require_api_key

router = APIRouter(
    prefix="/applications",
    tags=["applications"],
    dependencies=[Depends(require_api_key)],
)


def _not_found(exc: services.ApplicationNotFoundError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.post("", response_model=ApplicationRead, status_code=status.HTTP_201_CREATED)
def create_application(
    data: ApplicationCreate, db: Session = Depends(get_db)
) -> ApplicationRead:
    return ApplicationRead.model_validate(services.create_application(db, data))


@router.get("", response_model=ApplicationPage)
def list_applications(
    db: Session = Depends(get_db),
    status_filter: ApplicationStatus | None = Query(default=None, alias="status"),
    work_model: WorkModel | None = None,
    search: str | None = Query(default=None, description="Busca em empresa ou cargo"),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> ApplicationPage:
    items, total = services.list_applications(
        db,
        status=status_filter,
        work_model=work_model,
        search=search,
        limit=limit,
        offset=offset,
    )
    return ApplicationPage(
        items=[ApplicationRead.model_validate(item) for item in items],
        total=total,
        limit=limit,
        offset=offset,
    )


# Declarada antes de "/{application_id}" para "stats" não ser lido como id.
@router.get("/stats", response_model=ApplicationStats)
def get_stats(db: Session = Depends(get_db)) -> ApplicationStats:
    return services.get_stats(db)


@router.get("/{application_id}/history", response_model=list[StatusEventRead])
def get_history(
    application_id: int, db: Session = Depends(get_db)
) -> list[StatusEventRead]:
    try:
        events = services.list_status_events(db, application_id)
    except services.ApplicationNotFoundError as exc:
        raise _not_found(exc) from exc
    return [StatusEventRead.model_validate(event) for event in events]


@router.get("/{application_id}", response_model=ApplicationRead)
def get_application(
    application_id: int, db: Session = Depends(get_db)
) -> ApplicationRead:
    try:
        return ApplicationRead.model_validate(
            services.get_application(db, application_id)
        )
    except services.ApplicationNotFoundError as exc:
        raise _not_found(exc) from exc


@router.patch("/{application_id}", response_model=ApplicationRead)
def update_application(
    application_id: int,
    data: ApplicationUpdate,
    db: Session = Depends(get_db),
) -> ApplicationRead:
    try:
        return ApplicationRead.model_validate(
            services.update_application(db, application_id, data)
        )
    except services.ApplicationNotFoundError as exc:
        raise _not_found(exc) from exc


@router.delete("/{application_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application(application_id: int, db: Session = Depends(get_db)) -> Response:
    try:
        services.delete_application(db, application_id)
    except services.ApplicationNotFoundError as exc:
        raise _not_found(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
