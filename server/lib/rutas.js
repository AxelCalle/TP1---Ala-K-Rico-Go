// Ruta por calles entre paradas. Con MAPBOX_TOKEN usa Mapbox Directions con
// tráfico actual e histórico (perfil driving-traffic); sin token, o si Mapbox
// falla, usa el OSRM público de siempre. La clave vive solo en el servidor.
//
// La respuesta se normaliza al formato de OSRM que ya leen la web y las apps
// (geometry.coordinates [lng, lat], legs[].steps[].maneuver), más:
//   fuente: 'mapbox' | 'osrm'   conTrafico: la duración ya incluye el tráfico

const MAPBOX = 'https://api.mapbox.com/directions/v5/mapbox/driving-traffic';
const OSRM = 'https://router.project-osrm.org/route/v1/driving';
export const MAX_PUNTOS = 25; // límite de Mapbox por solicitud
const TIMEOUT_MS = 10_000;
const CACHE_MS = 60_000; // el tráfico cambia: rutas iguales se reutilizan solo 1 min
const CACHE_MAX = 200;
const cache = new Map(); // clave → { t, datos }

/** "lng,lat;lng,lat;…" → [[lng, lat], …] o { error }. */
export function parsearPuntos(texto) {
  if (typeof texto !== 'string' || !texto.trim()) return { error: 'Faltan las coordenadas.' };
  const puntos = texto.split(';').map((p) => p.split(',').map(Number));
  if (puntos.length < 2) return { error: 'Se necesitan al menos 2 puntos.' };
  if (puntos.length > MAX_PUNTOS) return { error: `Máximo ${MAX_PUNTOS} puntos por ruta.` };
  for (const p of puntos) {
    if (p.length !== 2 || !p.every(Number.isFinite) || Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) {
      return { error: 'Coordenadas inválidas (formato lng,lat;lng,lat).' };
    }
  }
  // 5 decimales (~1 m): mejora la caché sin cambiar el resultado
  return { puntos: puntos.map(([lng, lat]) => [Number(lng.toFixed(5)), Number(lat.toFixed(5))]) };
}

async function pedir(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/** Deja solo los campos que usan los clientes, con la forma de OSRM. */
export function normalizar(datos, fuente) {
  if (datos?.code !== 'Ok' || !datos.routes?.length) return null;
  const r = datos.routes[0];
  return {
    code: 'Ok',
    fuente,
    conTrafico: fuente === 'mapbox',
    routes: [
      {
        distance: r.distance,
        duration: r.duration,
        geometry: { type: 'LineString', coordinates: r.geometry?.coordinates ?? [] },
        legs: (r.legs ?? []).map((leg) => ({
          distance: leg.distance,
          duration: leg.duration,
          steps: (leg.steps ?? []).map((s) => ({
            name: s.name ?? '',
            distance: s.distance,
            duration: s.duration,
            maneuver: {
              type: s.maneuver?.type ?? '',
              modifier: s.maneuver?.modifier,
              location: s.maneuver?.location,
              // Mapbox informa la salida de la rotonda en el paso; OSRM, en la maniobra
              exit: s.maneuver?.exit ?? s.exit,
            },
          })),
        })),
      },
    ],
  };
}

/**
 * Calcula la ruta. `token` es MAPBOX_TOKEN (vacío ⇒ OSRM).
 * Devuelve la respuesta normalizada o null si ningún proveedor respondió.
 */
export async function calcularRuta(puntos, { token = process.env.MAPBOX_TOKEN, ahora = Date.now() } = {}) {
  const coords = puntos.map((p) => p.join(',')).join(';');
  const clave = `${token ? 'm' : 'o'}|${coords}`;
  const enCache = cache.get(clave);
  if (enCache && ahora - enCache.t < CACHE_MS) return enCache.datos;

  let datos = null;
  if (token) {
    try {
      const qs = new URLSearchParams({
        geometries: 'geojson',
        overview: 'full',
        steps: 'true',
        language: 'es',
        access_token: token,
      });
      datos = normalizar(await pedir(`${MAPBOX}/${coords}?${qs}`), 'mapbox');
    } catch (err) {
      // Sin exponer la URL (lleva el token)
      console.warn('Mapbox no respondió, se usa OSRM:', err.message);
    }
  }
  if (!datos) {
    try {
      datos = normalizar(await pedir(`${OSRM}/${coords}?overview=full&geometries=geojson&steps=true`), 'osrm');
    } catch (err) {
      console.warn('OSRM no respondió:', err.message);
    }
  }
  if (datos) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(clave, { t: ahora, datos });
  }
  return datos;
}

/** Solo para tests. */
export function _limpiarCache() {
  cache.clear();
}
