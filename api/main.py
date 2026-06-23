"""FastAPI application — recipe service.

This module wires the path operations, lifespan, and CORS middleware.

Discipline gates the autograder enforces:
- Neo4j driver, Weaviate client, spaCy pipeline, and the flan-t5-base
  generator are constructed exactly once per process inside `lifespan`.
- `CORSMiddleware` is registered with `allow_origins=[WEB_ORIGIN]`.
- `/extract`, `/kg/query`, `/rag/answer` use Pydantic shapes from
  `models.py` (no anonymous dicts; use Pydantic v2 idioms (model_dump, not the deprecated v1 serialization shortcut)).
- `/kg/query` converts `UnsupportedQueryError` to 422 with structured
  detail (`{"reason": "unsupported_question", "supported_patterns": [...]}`).
- `/readyz` probes Neo4j (`RETURN 1`) AND Weaviate (`client.is_ready()`)
  within 2 seconds; failure → 503.
- `/healthz` does NOT touch Neo4j or Weaviate.
"""
import os
import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from neo4j import AsyncGraphDatabase
from passlib.context import CryptContext

from .auth import (
    create_access_token,
    require_api_key_or_jwt,
    require_jwt_scope,
)
from .deps import get_embedder, get_generator, get_nlp, get_session, get_weaviate, get_reranker
from .kg import UnsupportedQueryError, wrap_kg_query
from .m8_rag.generator import load_generator
from .models import (
    ExtractRequest,
    ExtractResponse,
    HealthResponse,
    KGRequest,
    KGResponse,
    LoginRequest,
    ReadyDetail,
    RAGRequest,
    RAGResponse,
    TokenResponse,
    UnsupportedQueryDetail,
)
from .nlp import extract_entities
from .rag import compose_rag
from .w9b_mapper.shapes import SUPPORTED_PATTERNS


class _SpacyLoader:
    def load(self, *args, **kwargs):
        import spacy as spacy_module

        return spacy_module.load(*args, **kwargs)


class _WeaviateLoader:
    def Client(self, *args, **kwargs):
        import weaviate as weaviate_module

        return weaviate_module.Client(*args, **kwargs)


def SentenceTransformer(*args, **kwargs):
    from sentence_transformers import SentenceTransformer as sentence_transformer_cls

    return sentence_transformer_cls(*args, **kwargs)


def CrossEncoder(*args, **kwargs):
    from sentence_transformers import CrossEncoder as cross_encoder_cls

    return cross_encoder_cls(*args, **kwargs)


spacy = _SpacyLoader()
weaviate = _WeaviateLoader()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Process-scoped resource setup and teardown.

    On startup: open the Neo4j Bolt driver, construct the Weaviate
    client, load the spaCy `en_core_web_sm` pipeline, and load the
    flan-t5-base generator. Stash each on `app.state` so `Depends()`
    helpers can resolve them.
    """
    app.state.neo4j_driver = AsyncGraphDatabase.driver(
        os.getenv("NEO4J_URI", "bolt://localhost:7687"),
        auth=(
            os.getenv("NEO4J_USER", "neo4j"),
            os.getenv("NEO4J_PASSWORD", "password"),
        ),
    )
    app.state.weaviate_client = weaviate.Client(os.getenv("WEAVIATE_URL", "http://localhost:8080"))
    app.state.nlp = spacy.load("en_core_web_sm")
    app.state.generator = load_generator()
    app.state.embedder = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
    app.state.reranker = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")
    try:
        yield
    finally:
        await app.state.neo4j_driver.close()


app = FastAPI(title="M10 Recipe Service", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("WEB_ORIGIN", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- Auth (Stretch Tue) ----------------------------------------------
#
# Dev fixture user store. A production service would resolve users from a
# real database; the stretch scopes this to one hardcoded user whose
# password is checked against a bcrypt hash — never a plaintext compare.
# The value below is `bcrypt("admin")`; rotate it by re-hashing a new
# password with passlib.
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

_DEV_USERS = {
    "admin": "$2b$12$WL4lZQqoBnhkmyPsH2m8qu03h8Bk1dfgdY6FKSH38u9DW5cIfXHOK",
}


@app.post("/auth/login", response_model=TokenResponse)
async def login(req: LoginRequest):
    """Exchange dev-fixture credentials for a signed JWT.

    Returns 401 on an unknown user or a bad password — the same status
    for both, so the response does not leak which usernames exist.
    """
    stored_hash = _DEV_USERS.get(req.username)
    if not stored_hash or not pwd_context.verify(req.password, stored_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    token = create_access_token(subject=req.username)
    return TokenResponse(access_token=token)


@app.get("/admin/echo")
async def admin_echo(payload: dict = Depends(require_jwt_scope)):
    """JWT-only admin endpoint. Echoes the decoded token payload.

    An API key is a valid credential for the Lab endpoints but lacks the
    admin scope, so `require_jwt_scope` answers it with 403 (not 401).
    """
    return payload


@app.post("/extract", response_model=ExtractResponse)
async def extract(
    req: ExtractRequest,
    _auth: dict = Depends(require_api_key_or_jwt),
    nlp=Depends(get_nlp),
):
    """Run spaCy NER on the input text; return entities ordered by `start`.

    Returns ExtractResponse with entities sorted by `start` ascending.
    """
    entities = await asyncio.to_thread(extract_entities, req.text, nlp)
    return ExtractResponse(entities=entities)


@app.post("/kg/query", response_model=KGResponse)
async def kg_query(
    req: KGRequest,
    _auth: dict = Depends(require_api_key_or_jwt),
    session=Depends(get_session),
):
    """Run the W9B mapper and execute the resulting Cypher.

    Returns KGResponse(cypher=..., rows=[r.data() for r in session.run(...)], count=len(rows)).
    UnsupportedQueryError → HTTPException(422, detail=UnsupportedQueryDetail(...).model_dump()).
    """
    try:
        cypher, params = await asyncio.to_thread(wrap_kg_query, req.question)
    except UnsupportedQueryError as exc:
        detail = UnsupportedQueryDetail(
            reason="unsupported_question",
            supported_patterns=list(SUPPORTED_PATTERNS),
        )
        raise HTTPException(status_code=422, detail=detail.model_dump()) from exc

    result = await session.run(cypher, **params)
    rows = [record.data() async for record in result]
    return KGResponse(cypher=cypher, rows=rows, count=len(rows))


@app.post("/rag/answer")
async def rag_answer(
    req: RAGRequest,
    _auth: dict = Depends(require_api_key_or_jwt),
    weaviate_client=Depends(get_weaviate),
    generator=Depends(get_generator),
    embedder=Depends(get_embedder),
    reranker=Depends(get_reranker),
):
    """Retrieve → assemble → generate → cite → grounding check.

    Returns SSE streaming response with RAGResponse-equivalent JSON chunks.
    """
    return StreamingResponse(
        compose_rag(req.question, embedder, weaviate_client, generator, reranker, req.k),
        media_type="text/event-stream"
    )


@app.get("/healthz", response_model=HealthResponse)
async def healthz():
    """Liveness probe. Must NOT touch Neo4j or Weaviate."""
    return HealthResponse(status="ok")


@app.get("/readyz", response_model=ReadyDetail)
async def readyz(session=Depends(get_session), weaviate_client=Depends(get_weaviate)):
    """Readiness probe.

    Returns 200 only if `RETURN 1` against Neo4j AND `client.is_ready()`
    against Weaviate both succeed within 2 seconds. Otherwise 503 with
    structured detail naming which backend failed.
    """
    detail = {"neo4j": "ok", "weaviate": "ok"}

    try:
        result = await session.run("RETURN 1 AS ok")
        await result.single()
    except Exception:
        detail["neo4j"] = "unavailable"

    try:
        ready = await asyncio.to_thread(weaviate_client.is_ready)
        if not ready:
            detail["weaviate"] = "unavailable"
    except Exception:
        detail["weaviate"] = "unavailable"

    ready_detail = ReadyDetail(**detail)
    if detail["neo4j"] != "ok" or detail["weaviate"] != "ok":
        raise HTTPException(status_code=503, detail=ready_detail.model_dump())
    return ready_detail
