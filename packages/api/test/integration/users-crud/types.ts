/**
 * Shapes of GraphQL answers that several tests in this folder read. Each type names only what
 * the tests look at and is not checked against the schema.
 */

/** A record of an answer whose fields the test compares as a whole. */
export type Row = Record<string, unknown>;

/** `{ <root>: {...} }`: the answer of a single read or of a mutation. */
export type OneData<K extends string, R = unknown> = {
  [P in K]: Row & R;
};

/** `users`: the answer of the user list. */
export interface UsersData {
  users: {
    totalCount: number;
    users: (Row & { id: number; firstName: string; email: string })[];
  };
}
