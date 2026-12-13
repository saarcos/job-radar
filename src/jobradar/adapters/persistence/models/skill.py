from sqlalchemy import Identity
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class SkillRow(Base):
    """One skill of the user's, spoken languages included.

    Attributes:
        id: Surrogate key.
        category: The title it is printed under ('Backend', 'Languages'), in
            the user's words. Free text, so it fits any career: skills with
            the same category are one group.
        name: The skill, as printed.
        sort_order: Position among all the skills, lowest first; the id breaks
            ties. Groups are printed in the order of their first skill.
    """

    __tablename__ = "skills"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    category: Mapped[str]
    name: Mapped[str]
    sort_order: Mapped[int]
