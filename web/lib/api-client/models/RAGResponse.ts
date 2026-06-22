/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { Citation } from './Citation';
/**
 * Response body for POST /rag/answer.
 *
 * Grounding contract: when `answer` is not the empty-retrieval
 * sentinel, `len(citations) > 0` is required.
 */
export type RAGResponse = {
    answer: string;
    citations: Array<Citation>;
    confidence: number;
};

