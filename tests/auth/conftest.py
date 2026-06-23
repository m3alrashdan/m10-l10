"""Local-run defaults for the auth suite.

The stretch autograder workflow sets these in its `env:` block; the
`setdefault`s below let `pytest tests/auth` run locally without an env
prefix. They are no-ops under CI (which sets the same vars explicitly)
and use the exact values `test_auth.py` falls back to, so the running
app and the tests agree on the signing secret and API key.

`USE_TF=0` forces transformers onto its PyTorch backend, so loading
flan-t5-base in the lifespan never imports the TF/Keras path — which
crashes on machines that happen to have TensorFlow + Keras 3 installed
(CI installs neither, so this is purely a local-dev safeguard).

Set before any test imports `api.main`, so the app reads these values.
"""
import os

os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("API_KEY_VALID", "ci-test-api-key")
os.environ.setdefault("JWT_SECRET", "ci-test-jwt-secret-do-not-use-in-prod-xxxxxxxx")
os.environ.setdefault("JWT_ALGORITHM", "HS256")
