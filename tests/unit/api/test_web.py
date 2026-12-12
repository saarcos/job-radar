from fastapi import FastAPI
from fastapi.testclient import TestClient

from jobradar.api.main import serve_web

# What a browser sends when the user types an address.
BROWSER = {"accept": "text/html,application/xhtml+xml"}


def client_for(dist) -> TestClient:
    app = FastAPI()

    @app.get("/api/jobs")
    def read_jobs() -> list[str]:
        return ["from the API"]

    serve_web(app, dist)
    return TestClient(app)


def build(tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<title>Job Radar</title>")
    (dist / "assets" / "index.js").write_text("console.log(1)")
    return dist


def test_every_address_of_the_screen_gets_the_same_page(tmp_path):
    # /jobs/665 exists only in the browser: reloading it must not be a 404.
    client = client_for(build(tmp_path))

    for path in ("/", "/jobs/665?profile=2&status=new"):
        response = client.get(path, headers=BROWSER)
        assert response.status_code == 200
        assert response.text == "<title>Job Radar</title>"


def test_the_api_still_answers_next_to_the_screen(tmp_path):
    client = client_for(build(tmp_path))

    assert client.get("/api/jobs").json() == ["from the API"]
    # fetch() sends */*: an unknown endpoint is an error, not a page.
    assert client.get("/api/nope", headers={"accept": "*/*"}).status_code == 404
    assert client.get("/docs", headers=BROWSER).status_code == 200


def test_a_missing_asset_is_a_404(tmp_path):
    client = client_for(build(tmp_path))

    assert client.get("/assets/index.js").status_code == 200
    assert client.get("/assets/gone.js").status_code == 404


def test_without_a_build_only_the_api_is_served(tmp_path):
    client = client_for(tmp_path / "dist")

    assert client.get("/api/jobs").status_code == 200
    assert client.get("/", headers=BROWSER).status_code == 404
