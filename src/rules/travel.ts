export type TravelCoordinates = readonly [latitude: number, longitude: number];

/** Stable IDs map to approximate locations; translated/user-edited labels never select coordinates. */
export interface LeagueTravelPolicy {
  clubLocations: Readonly<Record<string, TravelCoordinates>>;
  cityLocations: Readonly<Record<string, TravelCoordinates>>;
}
