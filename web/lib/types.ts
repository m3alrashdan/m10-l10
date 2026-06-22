// Canonical TypeScript contract for the API response/request shapes.
//
// Tier 1 generates a typed client into `web/lib/api-client/` straight
// from the FastAPI OpenAPI schema; the pages import and call that client
// (see pages/*.tsx). These interfaces are the hand-maintained mirror the
// generated models are checked against — each generated model in
// `api-client/models/` carries a doc comment pointing back here, so field
// names must stay in lockstep with `api/models.py` — snake_case exactly
// as the backend returns them, with no camelCase drift.

export interface Entity {
  text: string;
  label: string;
  start: number;
  end: number;
}

export interface ExtractRequest {
  text: string;
}

export interface ExtractResponse {
  entities: Entity[];
}

export interface KGRequest {
  question: string;
}

export interface KGResponse {
  cypher: string;
  rows: Array<Record<string, any>>;
  count: number;
}

export interface Citation {
  chunk_id: number;
  score: number;
}

export interface RAGRequest {
  question: string;
  k?: number;
}

export interface RAGResponse {
  answer: string;
  citations: Citation[];
  confidence: number;
}

export interface HealthResponse {
  status: string;
}

export interface ReadyDetail {
  neo4j: string;
  weaviate: string;
}
