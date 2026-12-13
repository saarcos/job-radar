import pytest

from jobradar.domain.html_text import to_markdown


def test_wwr_description_has_no_html(wwr_item):
    _, description = wwr_item
    assert "<" in description  # the fixture really is HTML

    markdown = to_markdown(description)

    assert markdown is not None
    for leftover in ("<", ">", "&nbsp;"):
        assert leftover not in markdown


def test_wwr_description_drops_images_and_link_targets(wwr_item):
    _, description = wwr_item
    assert "<a " in description

    markdown = to_markdown(description)

    assert markdown is not None
    assert "![" not in markdown
    assert "](" not in markdown


def test_wwr_description_keeps_lists(wwr_item):
    _, description = wwr_item
    assert "<li>" in description

    markdown = to_markdown(description)

    assert markdown is not None
    assert any(line.lstrip().startswith("- ") for line in markdown.split("\n"))


@pytest.mark.parametrize("raw_html", [None, "", "   ", "<p></p>", "<p>&nbsp;</p>"])
def test_no_text_is_none(raw_html):
    assert to_markdown(raw_html) is None


def test_collapses_blank_lines_and_trailing_spaces():
    raw_html = "<p>London<br>Remote</p><p>&nbsp;</p><p>&nbsp;</p><p>Apply</p>"

    assert to_markdown(raw_html) == "London\nRemote\n\nApply"


def test_list_items_keep_one_level():
    assert to_markdown("<ul><li>Python</li><li>Go</li></ul>") == "  - Python\n  - Go"


def test_drops_images():
    raw_html = '<img src="https://cdn.example.com/logo.gif" /><p>Hello</p>'

    assert to_markdown(raw_html) == "Hello"


def test_keeps_link_text_and_drops_target():
    raw_html = '<p>See <a href="https://example.com/python-jobs">our site</a></p>'

    assert to_markdown(raw_html) == "See our site"


# Markdown only reads ** as bold when it touches the text: with a space in
# between, the asterisks are shown. Every case comes from a real posting.
@pytest.mark.parametrize(
    ("raw_html", "markdown"),
    [
        ("<p><strong>Who we are&nbsp;</strong></p>", "**Who we are**"),
        ("<p><strong>&nbsp; Smart:</strong> We care</p>", "**Smart:** We care"),
        ("<p><strong>Client: </strong>A bank</p>", "**Client:** A bank"),
        ("<p>For a<strong> Lead </strong>role</p>", "For a **Lead** role"),
        ("<p><b>About us<br></b>We build</p>", "**About us**\nWe build"),
        ("<p><em><strong>Note:&nbsp;</strong></em>Read</p>", "_**Note:**_ Read"),
        ("<p><b><span>Our team<br></span></b></p>", "**Our team**"),
    ],
)
def test_spaces_stay_out_of_bold(raw_html, markdown):
    assert to_markdown(raw_html) == markdown


@pytest.mark.parametrize(
    ("raw_html", "markdown"),
    [
        ("<p>12 days<strong></strong></p>", "12 days"),
        ("<p>It may<strong> </strong>also vary</p>", "It may also vary"),
        ("<p>Pay<strong><em>&nbsp;</em></strong>varies</p>", "Pay varies"),
        ("<p>As follows<strong>:</strong></p>", "As follows:"),
    ],
)
def test_bold_without_words_leaves_no_marks(raw_html, markdown):
    assert to_markdown(raw_html) == markdown


# html2text strips the text before the link, and would write "tojobs@example.com".
@pytest.mark.parametrize("space", [" ", "&nbsp;"])
def test_keeps_the_space_before_a_link_in_bold(space):
    raw_html = f'<p><em>Write to{space}<a href="x">jobs@example.com</a></em></p>'

    assert to_markdown(raw_html) == "_Write to jobs@example.com_"


# A pattern that can match a space in two ways doubles its time with each one:
# this would never end, and neither would the sync.
def test_many_spaces_in_bold_take_no_time():
    raw_html = f"<p><strong>{' ' * 200}Text</strong></p>"

    assert to_markdown(raw_html) == "**Text**"


def test_joins_bold_split_in_two():
    raw_html = "<p><strong>Flexi</strong><strong>bility</strong></p>"

    assert to_markdown(raw_html) == "**Flexibility**"


# Known and accepted: a link whose text is its own URL keeps the URL as text.
def test_link_written_as_url_keeps_url():
    raw_html = (
        '<p>To apply: <a href="https://example.com/job">https://example.com/job</a></p>'
    )

    assert to_markdown(raw_html) == "To apply: https://example.com/job"
