export const FACTORY_MAP_BOUNDS = Object.freeze({
  northWest: Object.freeze({
    latitude: 35.88840637898863,
    longitude: 128.6108686182121,
  }),
  southEast: Object.freeze({
    latitude: 35.88694753757101,
    longitude: 128.61247244594458,
  }),
});

export const FACTORY_MAP_GEOLOCATION_OPTIONS = Object.freeze({
  enableHighAccuracy: true,
  maximumAge: 5_000,
  timeout: 15_000,
});

export const FACTORY_MAP_LOW_ACCURACY_THRESHOLD_METERS = 20;
