"""GET /api/sources, against a real Postgres."""


def test_only_the_sources_a_sync_reads_are_listed_by_priority(client):
    response = client.get("/api/sources")

    assert response.status_code == 200, response.text
    # Not remotive, which was left out, nor linkedin, whose postings the user
    # sends by hand: both are seeded disabled.
    assert response.json() == [
        {"slug": "getonboard", "name": "Get on Board"},
        {"slug": "weworkremotely", "name": "We Work Remotely"},
        {"slug": "himalayas", "name": "Himalayas"},
    ]
