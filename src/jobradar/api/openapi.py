"""Write the API's contract to a file, for the screen's types.

    python -m jobradar.api.openapi web/openapi.json

`npm run gen:api` in web/ runs this and then generates the types.
"""

import json
import sys
from pathlib import Path

from jobradar.api.main import app

if __name__ == "__main__":
    # To a file and not to stdout: PowerShell's > would write a BOM.
    contract = json.dumps(app.openapi(), indent=2, ensure_ascii=False)
    Path(sys.argv[1]).write_text(f"{contract}\n", encoding="utf-8", newline="\n")
