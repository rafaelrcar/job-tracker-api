"""Regras de negócio e acesso a dados das candidaturas.

Os routers só traduzem HTTP <-> serviço; toda a lógica de consulta e
persistência fica aqui, o que facilita testar sem subir a API.
"""

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Application, ApplicationStatus, StatusEvent, WorkModel
from app.schemas import (
    ApplicationCreate,
    ApplicationStats,
    ApplicationUpdate,
    FunnelStep,
)

# Etapas em ordem; REJECTED e WITHDRAWN encerram o processo e ficam de fora.
PIPELINE = [
    ApplicationStatus.SAVED,
    ApplicationStatus.APPLIED,
    ApplicationStatus.SCREENING,
    ApplicationStatus.TEST,
    ApplicationStatus.INTERVIEW,
    ApplicationStatus.OFFER,
]
STAGE_INDEX = {status: index for index, status in enumerate(PIPELINE)}
APPLIED_INDEX = STAGE_INDEX[ApplicationStatus.APPLIED]


class ApplicationNotFoundError(Exception):
    """Levantada quando a candidatura não existe (router traduz para 404)."""

    def __init__(self, application_id: int) -> None:
        super().__init__(f"Candidatura {application_id} não encontrada.")
        self.application_id = application_id


def create_application(db: Session, data: ApplicationCreate) -> Application:
    application = Application(**data.model_dump())
    application.events.append(StatusEvent(status=application.status))
    db.add(application)
    db.commit()
    db.refresh(application)
    return application


def get_application(db: Session, application_id: int) -> Application:
    application = db.get(Application, application_id)
    if application is None:
        raise ApplicationNotFoundError(application_id)
    return application


def list_applications(
    db: Session,
    *,
    status: ApplicationStatus | None = None,
    work_model: WorkModel | None = None,
    search: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Application], int]:
    """Lista com filtros opcionais e paginação; retorna (página, total)."""
    query = select(Application)
    if status is not None:
        query = query.where(Application.status == status)
    if work_model is not None:
        query = query.where(Application.work_model == work_model)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(
            Application.company.ilike(pattern) | Application.role.ilike(pattern)
        )

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    items = list(
        db.scalars(
            query.order_by(Application.created_at.desc(), Application.id.desc())
            .limit(limit)
            .offset(offset)
        )
    )
    return items, total


def update_application(
    db: Session, application_id: int, data: ApplicationUpdate
) -> Application:
    application = get_application(db, application_id)
    previous_status = application.status
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(application, field, value)
    if application.status != previous_status:
        application.events.append(StatusEvent(status=application.status))
    db.commit()
    db.refresh(application)
    return application


def delete_application(db: Session, application_id: int) -> None:
    application = get_application(db, application_id)
    db.delete(application)
    db.commit()


def list_status_events(db: Session, application_id: int) -> list[StatusEvent]:
    return get_application(db, application_id).events


def _stage_reached(
    status: ApplicationStatus,
    last_stage: ApplicationStatus | None,
    applied_on: date | None,
) -> int:
    """Índice em PIPELINE da etapa em que a candidatura está ou parou.

    Usa o status atual, e não o maior já registrado: assim, um card movido
    por engano e corrigido depois não infla o funil.
    """
    if status in STAGE_INDEX:
        return STAGE_INDEX[status]
    if last_stage is not None:
        return STAGE_INDEX[last_stage]
    # Encerrada sem histórico: uma recusa pressupõe candidatura enviada.
    if status == ApplicationStatus.REJECTED or applied_on is not None:
        return APPLIED_INDEX
    return STAGE_INDEX[ApplicationStatus.SAVED]


def get_stats(db: Session) -> ApplicationStats:
    rows = db.execute(
        select(Application.id, Application.status, Application.applied_on)
    ).all()
    # Em ordem de id, a última etapa de cada candidatura prevalece no dict.
    last_stages: dict[int, ApplicationStatus] = {
        application_id: status
        for application_id, status in db.execute(
            select(StatusEvent.application_id, StatusEvent.status)
            .where(StatusEvent.status.in_(PIPELINE))
            .order_by(StatusEvent.id)
        )
    }

    by_status = dict.fromkeys(ApplicationStatus, 0)
    reached: list[int] = []
    responded = 0
    for application_id, status, applied_on in rows:
        by_status[status] += 1
        stage = _stage_reached(status, last_stages.get(application_id), applied_on)
        reached.append(stage)
        if stage > APPLIED_INDEX or (
            stage == APPLIED_INDEX and status == ApplicationStatus.REJECTED
        ):
            responded += 1

    submitted = sum(stage >= APPLIED_INDEX for stage in reached)
    return ApplicationStats(
        total=len(rows),
        in_progress=sum(by_status[status] for status in PIPELINE[APPLIED_INDEX:]),
        submitted=submitted,
        responded=responded,
        response_rate=responded / submitted if submitted else None,
        by_status=by_status,
        funnel=[
            FunnelStep(
                status=status,
                count=sum(stage >= STAGE_INDEX[status] for stage in reached),
            )
            for status in PIPELINE[APPLIED_INDEX:]
        ],
    )
