import re

import html2text

_EXTRA_BLANK_LINES = re.compile(r"\n{3,}")

_HARD_SPACE = re.compile(r"&nbsp;|&#160;|\u00a0")
_INVISIBLE = re.compile(r"</?(?:span|a)(?:\s[^>]*)?>", re.IGNORECASE)
_SPACE = r"(?:\s|<br\s*/?>)"
_OPENING = r"<(?:strong|b|em|i)(?:\s[^>]*)?>"
_CLOSING = r"</(?:strong|b|em|i)>"
_TIDY_EMPHASIS = [
    (re.compile(pattern, re.IGNORECASE), replacement)
    for pattern, replacement in (
        # Nothing to stress: no words inside. The two options never match the
        # same character: if they did, a run of spaces could take forever.
        (r"<(strong|b|em|i)(?:\s[^>]*)?>((?:<br\s*/?>|[^\w<&])*)</\1>", r"\2"),
        # Space just inside a tag goes outside.
        (rf"({_OPENING})({_SPACE}+)", r"\2\1"),
        (rf"({_SPACE}+)({_CLOSING})", r"\2\1"),
        # One stressed text split in two.
        (r"</(strong|b|em|i)><\1(?:\s[^>]*)?>", ""),
    )
]


# A new converter per call: HTML2Text keeps state between calls and is not
# thread-safe, and /api/sync runs in FastAPI's threadpool.
def _converter() -> html2text.HTML2Text:
    converter = html2text.HTML2Text()
    converter.ignore_images = True
    # Drops the link target, not the link text: a link written as its own URL,
    # like We Work Remotely's "To apply: https://...", keeps that URL as text.
    converter.ignore_links = True
    # No hard wrapping: one paragraph stays on one line.
    converter.body_width = 0
    converter.ul_item_mark = "-"
    return converter


# Markdown reads ** as bold only when it touches the text. Sources often leave a
# space inside the tag, or stress nothing at all, and the marks would be shown.
def _tidy_emphasis(raw_html: str) -> str:
    before = None
    # As plain spaces, html2text leaves one where there were several.
    raw_html = _HARD_SPACE.sub(" ", raw_html)
    # A span says nothing, and links are dropped anyway. Inside bold they hide a
    # space from the tag around them, and html2text loses the one before them.
    raw_html = _INVISIBLE.sub("", raw_html)
    # Until nothing changes: with one tag inside another, what leaves the inner
    # one has to leave the outer one too.
    while raw_html != before:
        before = raw_html
        for pattern, replacement in _TIDY_EMPHASIS:
            raw_html = pattern.sub(replacement, raw_html)
    return raw_html


# HTML from a source -> readable markdown. None when there is no text at all,
# so a posting without a description is null, never "".
def to_markdown(raw_html: str | None) -> str | None:
    if not raw_html:
        return None
    converted = _converter().handle(_tidy_emphasis(raw_html))
    # Trailing spaces come from <br> and &nbsp;, and leave lines that look
    # empty but are not, so blank runs could not be collapsed.
    lines = [line.rstrip() for line in converted.split("\n")]
    text = _EXTRA_BLANK_LINES.sub("\n\n", "\n".join(lines))
    # Only newlines are trimmed: html2text indents list items, and stripping the
    # first item's indent would nest every following item under it.
    return text.strip("\n") or None
