from sqlalchemy import Identity, text
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class ProjectRow(Base):
    """A project of the user's. What they did in it is in ProjectBulletRow.

    Attributes:
        id: Surrogate key.
        name: The project's name.
        kind: What kind of project it is, in the user's words and as printed
            ('Personal project').
        repo_url: Link to its code.
        live_url: Link to the project running.
        stack: The technologies used in it, as printed; see
            ExperienceRow.stack.
        sort_order: Position in the resume, lowest first; the id breaks ties.
    """

    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    name: Mapped[str]
    kind: Mapped[str | None]
    repo_url: Mapped[str | None]
    live_url: Mapped[str | None]
    stack: Mapped[list[str]] = mapped_column(server_default=text("'{}'"))
    sort_order: Mapped[int]
