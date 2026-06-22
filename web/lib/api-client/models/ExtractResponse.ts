/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import type { Entity } from './Entity';
/**
 * Response body for POST /extract.
 *
 * Per the Evaluation Methodology, the returned list is ordered by
 * start offset ascending.
 */
export type ExtractResponse = {
    entities: Array<Entity>;
};

