from sqlalchemy import ForeignKey, Identity
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class ProjectBulletRow(Base):
    """One thing the user did in a project; see ExperienceBulletRow.

    Not one table for both kinds of bullet: here the foreign key always points
    to a project, and a shared table would need a rule of its own to keep a
    bullet from having two owners, or none.

    Attributes:
        id: Surrogate key; an adapted bullet names it as "proj:3".
        project_id: The project. Deleting it deletes its bullets.
        text: The bullet, as the user wrote it.
        sort_order: Position within the project, lowest first; the id breaks
            ties.
    """

    __tablename__ = "project_bullets"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    project_id: Mapped[int] = mapped_column(
        ForeignKey("projects.id", ondelete="CASCADE")
    )
    text: Mapped[str]
    sort_order: Mapped[int]
