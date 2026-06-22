/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Request body for POST /rag/answer.
 *
 * The question field has a length constraint; `k` is a bounded
 * integer with a default.
 */
export type RAGRequest = {
    question: string;
    'k'?: number;
};

