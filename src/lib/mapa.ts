/**
 * Mapa de fondo de todos los mapas Leaflet.
 *
 * Los mosaicos se piden al backend (GET /api/mapa/{z}/{x}/{y}), que los trae de
 * Mapbox con su propio token: el navegador nunca recibe ninguna clave (no aparece
 * en el código ni en las solicitudes que se ven al inspeccionar). Fuera de Lima,
 * sin token en el servidor o si Mapbox falla, el backend redirige a CARTO
 * (OpenStreetMap), así el mapa nunca queda en blanco.
 */
import { URL_API } from "./api";

export type CapaBase = {
  url: string;
  opciones: { attribution: string; maxZoom: number; tileSize?: number };
};

const CAPA: CapaBase = {
  url: `${URL_API}/api/mapa/{z}/{x}/{y}`,
  opciones: {
    attribution:
      '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    maxZoom: 19,
  },
};

/** Fondo a usar (proxy del backend). */
export function capaBase(): Promise<CapaBase> {
  return Promise.resolve(CAPA);
}

/** Agrega el fondo al mapa Leaflet (sin bloquear: el mapa se dibuja apenas llega la capa). */
export function agregarCapaBase(L: any, mapa: any): void {
  void capaBase().then((capa) => {
    // El mapa pudo cerrarse mientras tanto
    if (mapa?._container) L.tileLayer(capa.url, capa.opciones).addTo(mapa).bringToBack();
  });
}
