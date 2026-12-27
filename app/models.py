"""Modelos ORM (SQLAlchemy 2, sintaxe tipada com Mapped)."""

import enum
from datetime import date, datetime

from sqlalchemy import Date, DateTime, Enum, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ApplicationStatus(str, enum.Enum):
    SAVED = "saved"          # vaga salva, ainda não candidatado
    APPLIED = "applied"      # candidatura enviada
    SCREENING = "screening"  # triagem / conversa inicial
    TEST = "test"            # teste técnico
    INTERVIEW = "interview"  # entrevista
    OFFER = "offer"          # proposta recebida
    REJECTED = "rejected"    # recusado
    WITHDRAWN = "withdrawn"  # desistência do candidato


class WorkModel(str, enum.Enum):
    REMOTE = "remote"
    HYBRID = "hybrid"
    ONSITE = "onsite"


class Application(Base):
    """Uma candidatura a uma vaga."""

    __tablename__ = "applications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    company: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(160), nullable=False)
    status: Mapped[ApplicationStatus] = mapped_column(
        Enum(ApplicationStatus, native_enum=False, length=20),
        nullable=False,
        default=ApplicationStatus.SAVED,
        index=True,
    )
    work_model: Mapped[WorkModel | None] = mapped_column(
        Enum(WorkModel, native_enum=False, length=20), nullable=True
    )
    location: Mapped[str | None] = mapped_column(String(120), nullable=True)
    source: Mapped[str | None] = mapped_column(String(80), nullable=True)
    url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    salary_expectation: Mapped[int | None] = mapped_column(Integer, nullable=True)
    applied_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    deadline: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    events: Mapped[list["StatusEvent"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="StatusEvent.id",
    )

    def __repr__(self) -> str:  # pragma: no cover - apenas depuração
        return f"<Application id={self.id} company={self.company!r} status={self.status}>"


class StatusEvent(Base):
    """Registro de cada status pelo qual uma candidatura passou."""

    __tablename__ = "status_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    application_id: Mapped[int] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[ApplicationStatus] = mapped_column(
        Enum(ApplicationStatus, native_enum=False, length=20), nullable=False
    )
    changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    application: Mapped[Application] = relationship(back_populates="events")
