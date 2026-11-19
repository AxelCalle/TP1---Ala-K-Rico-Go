/**
 * Mapa de fondo de todos los mapas Leaflet. Debe venir de la misma fuente de
 * calles que las rutas (OpenStreetMap); con otra fuente (p. ej. Esri) la línea
 * de la ruta se ve corrida en cruces y rampas.
 *
 * - Con VITE_MAPBOX_TOKEN (token PÚBLICO pk., restringido a los dominios de la
 *   web): fondo de Mapbox, los mismos datos que las rutas con tráfico.
 * - Sin token: CARTO Voyager (OpenStreetMap).
 */
const TOKEN_MAPBOX: string | undefined = import.meta.env.VITE_MAPBOX_TOKEN || undefined;

export const MAPA_CON_MAPBOX = !!TOKEN_MAPBOX;

export const TILE_URL = TOKEN_MAPBOX
  ? `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}@2x?access_token=${TOKEN_MAPBOX}`
  : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";

export const TILE_ATTRIBUTION = TOKEN_MAPBOX
  ? '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

/** Opciones comunes para L.tileLayer(TILE_URL, TILE_OPCIONES). */
export const TILE_OPCIONES = { attribution: TILE_ATTRIBUTION, maxZoom: 19 } as const;
