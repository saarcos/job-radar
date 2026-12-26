import re

import pytest

from jobradar.adapters.sources import sources_for


# The sync compares the start of each link with it. Without the final slash,
# https://weworkremotely.com.evil.example would start the same way.
@pytest.mark.parametrize("source", sources_for(None), ids=lambda source: source.slug)
def test_a_site_is_https_and_a_whole_host(source):
    assert re.fullmatch(r"https://[a-z.]+/", source.site)
