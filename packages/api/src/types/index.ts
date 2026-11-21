import "./missing/graceful";
import "./missing/isEmail";
import "./missing/xlsxStreamWriter";

/** @public */
export type Complete<T> = {
  [P in keyof Required<T>]: Pick<T, P> extends Required<Pick<T, P>>
    ? T[P]
    : T[P] | undefined;
};

export interface GeoLocation {
  lat: number | undefined;
  lng: number | undefined;
}

export interface Address {
  co?: string | undefined;
  street1: string | undefined;
  street2?: string | undefined;
  houseNumber?: string | undefined;
  postCode?: string | undefined;
  city?: string | undefined;
  state?: string | undefined;
  country?: string | undefined;
}
