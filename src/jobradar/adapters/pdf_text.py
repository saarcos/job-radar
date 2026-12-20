"""The text of a PDF, for a model to read.

Not a port: nothing else will read PDFs, and the tests read real ones.
"""

from io import BytesIO

from pypdf import PdfReader
from pypdf.errors import DependencyError, FileNotDecryptedError, PyPdfError


class UnreadablePdfError(Exception):
    """Nothing can be read from the file; the message says why."""


class NoTextError(UnreadablePdfError):
    """It is a PDF, but with no text: probably a scan or a photo."""


def read_pdf(data: bytes) -> str:
    """Every page of a PDF as text, and then where its links go.

    The addresses go apart because a link usually prints something else, such
    as 'GitHub'.

    Raises:
        UnreadablePdfError: It is not a PDF, or it asks for a password.
        NoTextError: It has no text, as a scan.
    """
    try:
        reader = PdfReader(BytesIO(data))
        pages = [page.extract_text() for page in reader.pages]
        links = _links(reader)
    except (FileNotDecryptedError, DependencyError) as error:
        raise UnreadablePdfError("it asks for a password") from error
    except PyPdfError as error:
        raise UnreadablePdfError("it is not a PDF, or it is damaged") from error
    text = "\n".join(pages).strip()
    if not text:
        raise NoTextError("it has no text, so it is probably a scan")
    return "\n".join([text, "", "Links:", *links]) if links else text


def _links(reader: PdfReader) -> list[str]:
    found = []
    for page in reader.pages:
        for annotation in page.annotations or []:
            action = annotation.get_object().get("/A")
            address = action.get_object().get("/URI") if action else None
            if address:
                found.append(str(address))
    return list(dict.fromkeys(found))
