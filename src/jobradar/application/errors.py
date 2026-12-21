"""What a use case raises when it cannot do what it was asked.

The message is for whoever called the API: api/main.py turns each class into a
status code and sends the message as the response's detail, and the code, if
there is one, as its code.
"""


class NotFoundError(Exception):
    """What the caller named does not exist."""


class ConflictError(Exception):
    """What the caller asked for does not fit the current state."""


class UnusableInputError(Exception):
    """What the user sent has nothing a resume can be made from.

    Attributes:
        code: What the screen tells apart, such as 'no_text' for a scan; None
            for the rest.
    """

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        self.code = code


class InvalidProfileError(Exception):
    """The search profile refers to something that does not exist."""
