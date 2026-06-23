/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { ExtractRequest } from '../models/ExtractRequest';
import type { ExtractResponse } from '../models/ExtractResponse';
import type { HealthResponse } from '../models/HealthResponse';
import type { KGRequest } from '../models/KGRequest';
import type { KGResponse } from '../models/KGResponse';
import type { RAGRequest } from '../models/RAGRequest';
import type { RAGResponse } from '../models/RAGResponse';
import type { ReadyDetail } from '../models/ReadyDetail';
import type { CancelablePromise } from '../core/CancelablePromise';
import { OpenAPI } from '../core/OpenAPI';
import { request as __request } from '../core/request';
export class DefaultService {
    /**
     * Extract
     * Run spaCy NER on the input text; return entities ordered by `start`.
     *
     * Returns ExtractResponse with entities sorted by `start` ascending.
     * @param requestBody
     * @returns ExtractResponse Successful Response
     * @throws ApiError
     */
    public static extractExtractPost(
        requestBody: ExtractRequest,
    ): CancelablePromise<ExtractResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/extract',
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Kg Query
     * Run the W9B mapper and execute the resulting Cypher.
     *
     * Returns KGResponse(cypher=..., rows=[r.data() for r in session.run(...)], count=len(rows)).
     * UnsupportedQueryError → HTTPException(422, detail=UnsupportedQueryDetail(...).model_dump()).
     * @param requestBody
     * @returns KGResponse Successful Response
     * @throws ApiError
     */
    public static kgQueryKgQueryPost(
        requestBody: KGRequest,
    ): CancelablePromise<KGResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/kg/query',
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Rag Answer
     * Retrieve → assemble → generate → cite → grounding check.
     *
     * Returns RAGResponse with citations populated when a grounded answer
     * is available, or the SENTINEL with empty citations when retrieval
     * or citation extraction fails.
     * @param requestBody
     * @returns RAGResponse Successful Response
     * @throws ApiError
     */
    public static ragAnswerRagAnswerPost(
        requestBody: RAGRequest,
    ): CancelablePromise<RAGResponse> {
        return __request(OpenAPI, {
            method: 'POST',
            url: '/rag/answer',
            body: requestBody,
            mediaType: 'application/json',
            errors: {
                422: `Validation Error`,
            },
        });
    }
    /**
     * Healthz
     * Liveness probe. Must NOT touch Neo4j or Weaviate.
     * @returns HealthResponse Successful Response
     * @throws ApiError
     */
    public static healthzHealthzGet(): CancelablePromise<HealthResponse> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/healthz',
        });
    }
    /**
     * Readyz
     * Readiness probe.
     *
     * Returns 200 only if `RETURN 1` against Neo4j AND `client.is_ready()`
     * against Weaviate both succeed within 2 seconds. Otherwise 503 with
     * structured detail naming which backend failed.
     * @returns ReadyDetail Successful Response
     * @throws ApiError
     */
    public static readyzReadyzGet(): CancelablePromise<ReadyDetail> {
        return __request(OpenAPI, {
            method: 'GET',
            url: '/readyz',
        });
    }
}
