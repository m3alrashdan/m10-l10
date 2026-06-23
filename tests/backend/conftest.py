"""Backend test fixtures with mocked external services.

Neo4j, Weaviate, spaCy, the cross-encoder reranker, and the flan-t5-base
generator are constructed in `api.main.lifespan`. The autograder
substitutes the lifespan with a mock that injects controllable doubles
so tests run hermetically.

The doubles mirror the *async* surface the path operations use after the
Tier 2 refactor: the Neo4j driver yields an async session (`async with`,
`await session.run(...)`, `async for record in result`), and `/rag/answer`
streams tokens through a `TextIteratorStreamer`. The fake generator drives
a fake streamer (patched over `transformers.TextIteratorStreamer`) so the
streaming path runs without loading flan-t5-base.
"""
import os
import queue
import sys
from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

# Used to count how many times each resource is constructed. Hosted in
# a sibling module so the test file and the conftest plugin share the
# same dict object — see _construction_counters.py for rationale.
from tests.backend._construction_counters import construction_counts  # noqa: E402


# ---------- Neo4j (async) -------------------------------------------

class _FakeRecord:
    def __init__(self, payload):
        self._payload = payload

    def data(self):
        return dict(self._payload)


class _FakeResult:
    """Async result: supports `async for` and `await .single()`."""

    def __init__(self, records):
        self._records = list(records)

    def __aiter__(self):
        self._iter = iter(self._records)
        return self

    async def __anext__(self):
        try:
            return _FakeRecord(next(self._iter))
        except StopIteration:
            raise StopAsyncIteration

    async def single(self):
        return _FakeRecord(self._records[0]) if self._records else None


class _FakeSession:
    """Async session usable as `async with driver.session() as s`."""

    def __init__(self, store):
        self._store = store

    async def run(self, cypher, **params):
        self._store["last_cypher"] = cypher
        self._store["last_params"] = params
        # Behavior is overridden per-test via `store["rows"]`.
        return _FakeResult(self._store.get("rows", []))

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


class _FakeDriver:
    def __init__(self, store):
        self._store = store
        construction_counts["neo4j"] += 1

    def session(self):
        return _FakeSession(self._store)

    async def close(self):
        pass


# ---------- Weaviate -------------------------------------------------

class _FakeWeaviateQueryBuilder:
    def __init__(self, store):
        self._store = store

    def with_near_vector(self, _):
        return self

    def with_limit(self, _):
        return self

    def with_additional(self, _):
        return self

    def do(self):
        chunks = self._store.get("weaviate_chunks", [])
        return {"data": {"Get": {"Chunk": chunks}}}


class _FakeWeaviateQuery:
    def __init__(self, store):
        self._store = store

    def get(self, *_args, **_kw):
        return _FakeWeaviateQueryBuilder(self._store)


class _FakeWeaviateClient:
    def __init__(self, store):
        self._store = store
        self.query = _FakeWeaviateQuery(store)
        construction_counts["weaviate"] += 1

    def is_ready(self):
        return self._store.get("weaviate_ready", True)


# ---------- spaCy ----------------------------------------------------

class _FakeNlp:
    def __init__(self, store):
        self._store = store
        construction_counts["nlp"] += 1

    def __call__(self, text):
        return _FakeDoc(self._store.get("entities", []))


class _FakeDoc:
    def __init__(self, ents):
        self.ents = [_FakeEnt(**e) for e in ents]


class _FakeEnt:
    def __init__(self, text, label, start_char, end_char):
        self.text = text
        self.label_ = label
        self.start_char = start_char
        self.end_char = end_char


# ---------- Reranker (cross-encoder) --------------------------------

class _FakeReranker:
    """Mock cross-encoder. `predict(pairs)` returns one logit per pair.

    A high constant logit keeps the post-sigmoid rerank score (and thus
    the answer confidence) above the 0.6 multi-hop threshold, so the
    direct retrieval path is exercised by default.
    """

    def __init__(self, store):
        self._store = store

    def predict(self, pairs):
        return [self._store.get("rerank_logit", 5.0) for _ in pairs]


# ---------- Generator + streaming -----------------------------------

class _FakeStreamer:
    """Stand-in for transformers.TextIteratorStreamer.

    A thread-safe queue the fake generator pushes decoded text into. The
    consuming coroutine iterates it exactly like the real streamer.
    """

    _END = object()

    def __init__(self, *_args, **_kw):
        self._q = queue.Queue()

    def put_text(self, text):
        self._q.put(text)

    def end(self):
        self._q.put(self._END)

    def __iter__(self):
        return self

    def __next__(self):
        item = self._q.get()
        if item is _FakeStreamer._END:
            raise StopIteration
        return item


class _FakeGenerator:
    """Callable matching the flan-t5 pipeline surface used by compose_rag.

    Exposes `.tokenizer` (read when constructing the streamer) and, when
    called with `streamer=`, pushes the per-test answer text into it.
    """

    def __init__(self, store):
        self._store = store
        self.tokenizer = object()
        construction_counts["generator"] += 1

    def __call__(self, prompt, streamer=None, **_kw):
        text = self._store.get("answer", "I cannot answer this from the available sources")
        if streamer is not None:
            streamer.put_text(text)
            streamer.end()
        return [{"generated_text": text}]


# ---------- Embedder -------------------------------------------------

class _FakeEmbedder:
    """Mock sentence-transformers embedder.

    `encode(text)` returns a stable zero vector — the fake Weaviate
    `with_near_vector` ignores the value anyway and returns the
    pre-seeded chunks from the per-test store.
    """

    def __init__(self, store):
        self._store = store
        construction_counts["embedder"] += 1

    def encode(self, _text):
        # Return an ndarray-like with .tolist().
        import numpy as np

        return np.zeros(384, dtype=float)


@pytest.fixture
def store():
    """Mutable per-test state shared with the fake clients."""
    construction_counts.update(
        {"neo4j": 0, "weaviate": 0, "nlp": 0, "generator": 0, "embedder": 0}
    )
    return {}


@pytest.fixture
def client(store, monkeypatch):
    """TestClient against the app with mocked external resources."""
    import transformers

    from api import main as main_module

    # compose_rag does `from transformers import TextIteratorStreamer` at
    # call time; redirect it to the queue-backed fake so streaming runs
    # without flan-t5-base.
    monkeypatch.setattr(transformers, "TextIteratorStreamer", _FakeStreamer, raising=False)

    fake_driver = _FakeDriver(store)
    fake_weaviate = _FakeWeaviateClient(store)
    fake_nlp = _FakeNlp(store)
    fake_gen = _FakeGenerator(store)
    fake_embedder = _FakeEmbedder(store)
    fake_reranker = _FakeReranker(store)

    @asynccontextmanager
    async def _lifespan(app):
        app.state.neo4j_driver = fake_driver
        app.state.weaviate_client = fake_weaviate
        app.state.nlp = fake_nlp
        app.state.generator = fake_gen
        app.state.embedder = fake_embedder
        app.state.reranker = fake_reranker
        yield

    main_module.app.router.lifespan_context = _lifespan

    # The Tue stretch (auth layer) gates the Lab endpoints behind an
    # API-key-OR-JWT dependency. These backend tests exercise the
    # endpoints' business logic, not the auth contract (that lives in
    # tests/auth), so bypass the gate with a dependency override — the
    # standard FastAPI pattern for testing protected routes. Guarded by
    # try/except so the fixture still works on a branch without api/auth.
    try:
        from api.auth import require_api_key_or_jwt
    except ImportError:
        require_api_key_or_jwt = None
    else:
        main_module.app.dependency_overrides[require_api_key_or_jwt] = (
            lambda: {"auth": "test-override"}
        )

    try:
        with TestClient(main_module.app) as c:
            yield c
    finally:
        if require_api_key_or_jwt is not None:
            main_module.app.dependency_overrides.pop(require_api_key_or_jwt, None)
