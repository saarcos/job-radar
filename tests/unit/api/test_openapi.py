import json
from pathlib import Path

from jobradar.api.main import app

CONTRACT = Path(__file__).resolve().parents[3] / "web" / "openapi.json"


def test_the_contract_the_screen_is_typed_from_is_up_to_date():
    # web/src/api/schema.d.ts is generated from this file: if it is stale, the
    # screen compiles against fields the API no longer sends.
    stored = json.loads(CONTRACT.read_text(encoding="utf-8"))

    assert stored == app.openapi(), "run `npm run gen:api` in web/ and commit"
