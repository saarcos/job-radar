"""ORM models, one module per table.

Alembic finds tables through Base.metadata, and a model class is only
registered there once its module has been imported. Every model is imported
here, so importing the package registers all of them.
"""

from jobradar.adapters.persistence.models.application import ApplicationRow
from jobradar.adapters.persistence.models.application_status_change import (
    ApplicationStatusChangeRow,
)
from jobradar.adapters.persistence.models.base import Base
from jobradar.adapters.persistence.models.certification import CertificationRow
from jobradar.adapters.persistence.models.education import EducationRow
from jobradar.adapters.persistence.models.experience import ExperienceRow
from jobradar.adapters.persistence.models.experience_bullet import ExperienceBulletRow
from jobradar.adapters.persistence.models.job_posting import JobPostingRow
from jobradar.adapters.persistence.models.job_posting_source import (
    JobPostingSourceRow,
)
from jobradar.adapters.persistence.models.llm_call import LLMCallRow
from jobradar.adapters.persistence.models.posting_summary import PostingSummaryRow
from jobradar.adapters.persistence.models.profile import ProfileRow
from jobradar.adapters.persistence.models.project import ProjectRow
from jobradar.adapters.persistence.models.project_bullet import ProjectBulletRow
from jobradar.adapters.persistence.models.resume_version import ResumeVersionRow
from jobradar.adapters.persistence.models.search_profile import SearchProfileRow
from jobradar.adapters.persistence.models.skill import SkillRow
from jobradar.adapters.persistence.models.source import SourceRow
from jobradar.adapters.persistence.models.sync_run import SyncRunRow

__all__ = [
    "ApplicationRow",
    "ApplicationStatusChangeRow",
    "Base",
    "CertificationRow",
    "EducationRow",
    "ExperienceBulletRow",
    "ExperienceRow",
    "JobPostingRow",
    "JobPostingSourceRow",
    "LLMCallRow",
    "PostingSummaryRow",
    "ProfileRow",
    "ProjectBulletRow",
    "ProjectRow",
    "ResumeVersionRow",
    "SearchProfileRow",
    "SkillRow",
    "SourceRow",
    "SyncRunRow",
]
