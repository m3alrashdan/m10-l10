import json
import os
import sys

# Need to mock the lifespan dependencies to load the app without running into import errors for sentence-transformers etc if not installed
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from api.main import app

with open("openapi.json", "w") as f:
    json.dump(app.openapi(), f)
