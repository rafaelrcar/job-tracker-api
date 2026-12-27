"""Schemas Pydantic v2 de entrada e saída da API."""

from datetime import date, datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator

from app.models import ApplicationStatus, WorkModel


MAX_INTEGER = 2_147_483_647  # limite do INTEGER no PostgreSQL


def _check_http_url(value: str | None) -> str | None:
    """Aceita só http(s): o link vira um href clicável no dashboard."""
    if value is None or not value.strip():
        return None
    value = value.strip()
    if not value.lower().startswith(("http://", "https://")):
        raise ValueError("A URL da vaga deve começar com http:// ou https://")
    return value


JobUrl = Annotated[str | None, AfterValidator(_check_http_url)]


class ApplicationCreate(BaseModel):
    company: str = Field(min_length=1, max_length=120, examples=["Empresa Exemplo"])
    role: str = Field(min_length=1, max_length=160, examples=["Desenvolvedor Python Júnior"])
    status: ApplicationStatus = ApplicationStatus.SAVED
    work_model: WorkModel | None = None
    location: str | None = Field(default=None, max_length=120)
    source: str | None = Field(default=None, max_length=80, examples=["Gupy"])
    url: JobUrl = Field(default=None, max_length=500)
    salary_expectation: int | None = Field(default=None, ge=0, le=MAX_INTEGER)
    applied_on: date | None = None
    deadline: date | None = None
    notes: str | None = None

    @field_validator("company", "role", mode="before")
    @classmethod
    def strip_required_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class ApplicationUpdate(BaseModel):
    """Atualização parcial (PATCH): todos os campos são opcionais."""

    company: str | None = Field(default=None, min_length=1, max_length=120)
    role: str | None = Field(default=None, min_length=1, max_length=160)
    status: ApplicationStatus | None = None
    work_model: WorkModel | None = None
    location: str | None = Field(default=None, max_length=120)
    source: str | None = Field(default=None, max_length=80)
    url: JobUrl = Field(default=None, max_length=500)
    salary_expectation: int | None = Field(default=None, ge=0, le=MAX_INTEGER)
    applied_on: date | None = None
    deadline: date | None = None
    notes: str | None = None

    @field_validator("company", "role", "status", mode="before")
    @classmethod
    def reject_null_and_strip(cls, value: object) -> object:
        # Só roda para campos enviados: omitir é válido, mandar null não.
        if value is None:
            raise ValueError("Este campo não pode ser nulo")
        return value.strip() if isinstance(value, str) else value


class ApplicationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    company: str
    role: str
    status: ApplicationStatus
    work_model: WorkModel | None
    location: str | None
    source: str | None
    url: str | None
    salary_expectation: int | None
    applied_on: date | None
    deadline: date | None
    notes: str | None
    created_at: datetime
    updated_at: datetime


class ApplicationPage(BaseModel):
    """Resposta paginada da listagem."""

    items: list[ApplicationRead]
    total: int
    limit: int
    offset: int


class StatusEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    status: ApplicationStatus
    changed_at: datetime


class FunnelStep(BaseModel):
    status: ApplicationStatus
    count: int


class ApplicationStats(BaseModel):
    """Números agregados para o painel."""

    total: int
    in_progress: int = Field(description="Candidaturas enviadas e ainda não encerradas")
    submitted: int = Field(description="Candidaturas que chegaram a ser enviadas")
    responded: int = Field(description="Enviadas que avançaram ou foram recusadas")
    response_rate: float | None = Field(
        description="responded / submitted, de 0 a 1; nulo sem candidaturas enviadas"
    )
    by_status: dict[ApplicationStatus, int]
    funnel: list[FunnelStep] = Field(
        description="Quantas chegaram a cada etapa ou passaram dela"
    )
