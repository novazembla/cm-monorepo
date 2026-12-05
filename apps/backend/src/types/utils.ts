export type Complete<T> = {
  [P in keyof Required<T>]: Pick<T, P> extends Required<Pick<T, P>>
    ? T[P]
    : T[P] | undefined;
};

/** @public */
export type PartialRecord<K extends PropertyKey, T> = {
  [P in K]?: T;
};

/** @public */
export type MutationProgressInfo = {
  total: number;
  loaded: number;
  percent: string;
};

export type AppModule = {
  id: number;
  key: string;
  name: Record<string, string>;
  withTaxonomies: boolean;
};
