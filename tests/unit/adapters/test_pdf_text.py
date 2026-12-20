import io

import pytest
from pypdf import PdfWriter
from weasyprint import HTML

from jobradar.adapters.pdf_text import NoTextError, UnreadablePdfError, read_pdf

JOBS = """
<h2>Experience</h2><h3>Acme, Backend Developer</h3>
<ul><li>Cut the nightly import from 3 hours to 20 minutes.</li></ul>
"""
SKILLS = "<h2>Skills</h2><p>Python, TypeScript</p>"


def pdf(body: str) -> bytes:
    return HTML(
        string=f"<style>body {{ font: 10pt sans-serif }}</style>{body}"
    ).write_pdf()


def written(writer: PdfWriter) -> bytes:
    file = io.BytesIO()
    writer.write(file)
    return file.getvalue()


def locked_with(password: str) -> bytes:
    writer = PdfWriter(clone_from=io.BytesIO(pdf(JOBS)))
    writer.encrypt(password, owner_password="owner", algorithm="RC4-128")
    return written(writer)


def test_the_text_comes_in_reading_order():
    text = read_pdf(pdf(f"<h1>Ada Example</h1>{JOBS}{SKILLS}"))

    words = ["Ada Example", "Acme, Backend Developer", "20 minutes.", "TypeScript"]
    places = [text.index(word) for word in words]
    assert places == sorted(places)


def test_a_column_is_not_mixed_with_the_one_next_to_it():
    columns = f"""<div style="display: flex; gap: 8mm">
        <div style="width: 30%">{SKILLS}</div><div style="width: 60%">{JOBS}</div>
    </div>"""

    # The lines are narrower, so they are cut in other places.
    text = " ".join(read_pdf(pdf(columns)).split())

    assert "Python, TypeScript" in text
    assert "Cut the nightly import from 3 hours to 20 minutes." in text


def test_every_page_is_read():
    text = read_pdf(pdf(f"{JOBS}<div style='break-before: page'>{SKILLS}</div>"))

    assert "20 minutes." in text
    assert "TypeScript" in text


def test_where_a_link_goes_is_read_too():
    # What is printed only says "GitHub".
    text = read_pdf(pdf('<p><a href="https://github.com/ada-example">GitHub</a></p>'))

    assert "https://github.com/ada-example" in text


@pytest.mark.parametrize("data", [b"", b"a letter, not a PDF", pdf(JOBS)[:200]])
def test_what_is_not_a_pdf_cannot_be_read(data):
    with pytest.raises(UnreadablePdfError, match="it is not a PDF, or it is damaged"):
        read_pdf(data)


def test_a_pdf_that_asks_for_a_password_cannot_be_read():
    with pytest.raises(UnreadablePdfError, match="it asks for a password"):
        read_pdf(locked_with("secret"))


def test_a_pdf_that_only_restricts_printing_is_read():
    # It opens with no password: only changing it needs one.
    assert "20 minutes." in read_pdf(locked_with(""))


def test_a_scan_cannot_be_read_and_is_told_apart():
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)

    # Apart from the rest: the screen has something else to say about a scan.
    with pytest.raises(NoTextError, match="it has no text"):
        read_pdf(written(writer))
    assert issubclass(NoTextError, UnreadablePdfError)
