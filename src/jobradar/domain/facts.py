"""The user's facts: everything a resume may say about them.

They are read whole, as a FactsBundle. Its lists are in the order of the
resume, so no fact carries a position. Months are text, as '2024-05': a resume
prints month and year, and a day would be made up.
"""

from dataclasses import dataclass

from jobradar.domain.language import Language


@dataclass(frozen=True)
class Link:
    """A link printed next to the contact details.

    Attributes:
        label: What it is called ('GitHub'), or its site ('github.com') if
            the user typed only the address. It is not printed: the address
            is, without its scheme.
        url: Where it goes.
    """

    label: str
    url: str


@dataclass(frozen=True)
class Profile:
    """Who the user is: the top of the resume.

    Attributes:
        full_name: The user's name.
        headline: The line under the name, before adapting it to a posting.
        location: Where the user lives, as printed ('Lima, Peru').
        email: Contact email.
        phone: Contact phone, as printed.
        links: Links to print.
        facts_language: The language the facts are written in.
        summary: The opening paragraph, before adapting it to a posting.
    """

    full_name: str
    headline: str
    location: str
    email: str
    phone: str | None
    links: tuple[Link, ...]
    facts_language: Language
    summary: str | None


@dataclass(frozen=True)
class Bullet:
    """One thing the user did, in a job or in a project.

    Attributes:
        id: Unique among the bullets of jobs, or among those of projects. A
            bullet gets a new one every time its job or project is saved.
        text: The bullet, as the user wrote it.
        added: Whether the user added it to one adapted resume. It is only in
            the facts of that resume, in its language.
    """

    id: int
    text: str
    # With a default: the facts stored before it do not say.
    added: bool = False


@dataclass(frozen=True)
class Experience:
    """A job the user had.

    Attributes:
        id: The job's id.
        role: The user's position.
        company: Who they worked for.
        location: Where, as printed.
        start_date: The month it started.
        end_date: The month it ended; None if it is the current job.
        stack: The technologies used in this job, as printed.
        bullets: What the user did in it.
    """

    id: int
    role: str
    company: str
    location: str | None
    start_date: str
    end_date: str | None
    stack: tuple[str, ...]
    bullets: tuple[Bullet, ...]


@dataclass(frozen=True)
class Project:
    """A project of the user's.

    Attributes:
        id: The project's id.
        name: The project's name.
        kind: What kind of project it is, as printed ('Personal project').
        repo_url: Link to its code.
        live_url: Link to the project running.
        stack: The technologies used in it, as printed.
        bullets: What the user did in it.
    """

    id: int
    name: str
    kind: str | None
    repo_url: str | None
    live_url: str | None
    stack: tuple[str, ...]
    bullets: tuple[Bullet, ...]


@dataclass(frozen=True)
class Education:
    """A degree of the user's, finished or not.

    Attributes:
        id: The degree's id.
        degree: The degree's name.
        institution: Who gives it.
        location: Where, as printed.
        graduation_date: The month the user graduated; None if they have not
            finished.
    """

    id: int
    degree: str
    institution: str
    location: str | None
    graduation_date: str | None


@dataclass(frozen=True)
class Skill:
    """One skill of the user's, spoken languages included.

    Attributes:
        id: The skill's id; a new one every time the skills are saved.
        category: The title it is printed under ('Backend', 'Languages').
            Groups are printed in the order of their first skill.
        name: The skill, as printed.
    """

    id: int
    category: str
    name: str


@dataclass(frozen=True)
class Certification:
    """A certification of the user's.

    Attributes:
        id: The certification's id.
        name: The certification's name.
        issuer: Who issued it.
        issued_date: The month it was issued; None if the user leaves it out.
        url: Link to verify it.
    """

    id: int
    name: str
    issuer: str
    issued_date: str | None
    url: str | None


@dataclass(frozen=True)
class FactsBundle:
    """All the facts, as they are stored.

    Attributes:
        profile: None if the user has not written it yet.
        experiences: The user's jobs.
        projects: Their projects.
        education: Their degrees.
        skills: Their skills.
        certifications: Their certifications.
    """

    profile: Profile | None
    experiences: tuple[Experience, ...]
    projects: tuple[Project, ...]
    education: tuple[Education, ...]
    skills: tuple[Skill, ...]
    certifications: tuple[Certification, ...]


def stacks(facts: FactsBundle) -> list[str]:
    """Every entry of every stack, as printed."""
    entries: tuple[Experience | Project, ...] = (*facts.experiences, *facts.projects)
    return [name for entry in entries for name in entry.stack]


def texts_of(facts: FactsBundle) -> list[str]:
    """Every text that says something of the user; none if there are no facts.

    Name, email, phone and links are left out: none of them is something the
    user did, and the phone's digits are no number to state.
    """
    texts: list[str] = []
    if facts.profile is not None:
        profile = facts.profile
        texts += [profile.headline, profile.summary or "", profile.location]
    for job in facts.experiences:
        texts += [job.role, job.company, job.location or "", job.start_date]
        texts += [job.end_date or "", *job.stack]
        texts += [bullet.text for bullet in job.bullets]
    for project in facts.projects:
        texts += [project.name, project.kind or "", *project.stack]
        texts += [bullet.text for bullet in project.bullets]
    for degree in facts.education:
        texts += [degree.degree, degree.institution, degree.location or ""]
        texts += [degree.graduation_date or ""]
    for skill in facts.skills:
        texts += [skill.category, skill.name]
    for certification in facts.certifications:
        texts += [certification.name, certification.issuer]
        texts += [certification.issued_date or ""]
    return texts
