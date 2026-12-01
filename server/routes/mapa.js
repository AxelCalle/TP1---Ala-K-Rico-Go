// Mosaicos del mapa de fondo a través del servidor: el token de Mapbox
// (MAPBOX_TOKEN) se queda en el backend y nunca llega al navegador ni al APK.
//
//   GET /api/mapa/:z/:x/:y  → PNG de Mapbox streets-v12 (@2x, 256 px)
//
// Para que nadie use la cuota de Mapbox a través de este proxy:
//   - solo zoom 10–19 y solo mosaicos que tocan Lima Metropolitana y Callao;
//   - fuera de eso, sin token o si Mapbox falla → redirección a CARTO (sin clave),
//     así el mapa nunca queda en blanco;
//   - límite propio de solicitudes por IP y caché en memoria.
// No requiere sesión: Leaflet pide las imágenes con <img> (sin cabecera Authorization).
import { Router } from "express";

const router = Router();

const MAPBOX_TILES = "https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256";
const CARTO = "https://a.basemaps.cartocdn.com/rastertiles/voyager";

/** Lima Metropolitana + Callao (con margen). */
export const LIMA = { latMin: -12.6, latMax: -11.55, lngMin: -77.25, lngMax: -76.6 };
const ZOOM_MIN = 10;
const ZOOM_MAX = 19;

const CACHE_MAX = 600;
const CACHE_MS = 24 * 60 * 60 * 1000;
/** clave "z/x/y" → { t, tipo, datos } (Map conserva el orden de inserción: LRU simple) */
const cache = new Map();

/** Límites geográficos de un mosaico XYZ (Web Mercator). */
export function limitesMosaico(z, x, y) {
  const n = 2 ** z;
  const lng = (xx) => (xx / n) * 360 - 180;
  const lat = (yy) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) * 180) / Math.PI;
  return { lngMin: lng(x), lngMax: lng(x + 1), latMax: lat(y), latMin: lat(y + 1) };
}

/** true si el mosaico es válido y toca Lima en un zoom permitido. */
export function mosaicoPermitido(z, x, y) {
  if (![z, x, y].every(Number.isInteger)) return false;
  if (z < ZOOM_MIN || z > ZOOM_MAX) return false;
  const n = 2 ** z;
  if (x < 0 || y < 0 || x >= n || y >= n) return false;
  const b = limitesMosaico(z, x, y);
  return (
    b.lngMax >= LIMA.lngMin &&
    b.lngMin <= LIMA.lngMax &&
    b.latMax >= LIMA.latMin &&
    b.latMin <= LIMA.latMax
  );
}

function urlCarto(z, x, y) {
  return `${CARTO}/${z}/${x}/${y}@2x.png`;
}

/** Vacía la caché (solo pruebas). */
export function limpiarCacheMapa() {
  cache.clear();
}

router.get("/:z/:x/:y", async (req, res) => {
  const [z, x, y] = [req.params.z, req.params.x, String(req.params.y).replace(/\.png$/, "")].map(
    (v) => (/^\d{1,7}$/.test(v) ? Number(v) : NaN),
  );
  if (![z, x, y].every(Number.isInteger))
    return res.status(400).json({ error: "Mosaico inválido." });

  // Las imágenes se cargan desde la web (otro origen) y desde el WebView del APK
  res.set("Cross-Origin-Resource-Policy", "cross-origin");

  const token = process.env.MAPBOX_TOKEN;
  if (!token || !mosaicoPermitido(z, x, y)) {
    res.set("Cache-Control", "public, max-age=86400");
    return res.redirect(302, urlCarto(z, x, y));
  }

  const clave = `${z}/${x}/${y}`;
  const guardado = cache.get(clave);
  if (guardado && Date.now() - guardado.t < CACHE_MS) {
    cache.delete(clave);
    cache.set(clave, guardado);
    res.set({ "Content-Type": guardado.tipo, "Cache-Control": "public, max-age=86400" });
    return res.send(guardado.datos);
  }

  try {
    const r = await fetch(
      `${MAPBOX_TILES}/${z}/${x}/${y}@2x?access_token=${encodeURIComponent(token)}`,
      {
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const tipo = r.headers.get("content-type") || "image/png";
    const datos = Buffer.from(await r.arrayBuffer());
    cache.set(clave, { t: Date.now(), tipo, datos });
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    res.set({ "Content-Type": tipo, "Cache-Control": "public, max-age=86400" });
    return res.send(datos);
  } catch (err) {
    // Nunca se registra la URL: lleva el token
    console.warn(`GET /mapa ${clave}: Mapbox no respondió (${err.message}); se usa CARTO`);
    res.set("Cache-Control", "no-store");
    return res.redirect(302, urlCarto(z, x, y));
  }
});

export default router;
