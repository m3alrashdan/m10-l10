/* generated using openapi-typescript-codegen -- do not edit */
/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
/**
 * Response body for POST /kg/query.
 */
export type KGResponse = {
    cypher: string;
    rows: Array<Record<string, any>>;
    count: number;
};

