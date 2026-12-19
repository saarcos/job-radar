"""GET /api/sources, against a real Postgres."""


def test_only_the_sources_a_sync_reads_are_listed_by_priority(client):
    response = client.get("/api/sources")

    assert response.status_code == 200, response.text
    # Not remotive: it is seeded disabled, so no posting comes from it.
    assert response.json() == [
        {"slug": "getonboard", "name": "Get on Board"},
        {"slug": "weworkremotely", "name": "We Work Remotely"},
    ]
