"""Why the user wants a job, as the form of the employer asks it."""

from pydantic import BaseModel, field_validator


class Interest(BaseModel):
    """What a model wrote for the user to send."""

    text: str

    @field_validator("text")
    @classmethod
    def _says_something(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("there is nothing to send")
        return value
