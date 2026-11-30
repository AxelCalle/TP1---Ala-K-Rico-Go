// Ruta por calles entre paradas, en este orden (cada uno es respaldo del anterior):
//   1. Google Routes API con tráfico en tiempo real   (GOOGLE_MAPS_API_KEY)
//   2. Mapbox Directions con tráfico (driving-traffic) (MAPBOX_TOKEN)
//   3. OSRM público, sin tráfico
// Las claves viven solo en el servidor.
//
// La respuesta se normaliza al formato de OSRM que ya leen la web y las apps
// (geometry.coordinates [lng, lat], legs[].steps[].maneuver), más:
//   fuente: 'google' | 'mapbox' | 'osrm'   conTrafico: la duración ya incluye el tráfico

const GOOGLE = "https://routes.googleapis.com/directions/v2:computeRoutes";
const MAPBOX = "https://api.mapbox.com/directions/v5/mapbox/driving-traffic";
const OSRM = "https://router.project-osrm.org/route/v1/driving";
export const MAX_PUNTOS = 25; // origen + destino + hasta 23 paradas intermedias
const TIMEOUT_MS = 10_000;
const CACHE_MS = 60_000; // el tráfico cambia: rutas iguales se reutilizan solo 1 min
const CACHE_MAX = 200;
const cache = new Map(); // clave → { t, datos }

/** "lng,lat;lng,lat;…" → [[lng, lat], …] o { error }. */
export function parsearPuntos(texto) {
  if (typeof texto !== "string" || !texto.trim()) return { error: "Faltan las coordenadas." };
  const puntos = texto.split(";").map((p) => p.split(",").map(Number));
  if (puntos.length < 2) return { error: "Se necesitan al menos 2 puntos." };
  if (puntos.length > MAX_PUNTOS) return { error: `Máximo ${MAX_PUNTOS} puntos por ruta.` };
  for (const p of puntos) {
    if (
      p.length !== 2 ||
      !p.every(Number.isFinite) ||
      Math.abs(p[0]) > 180 ||
      Math.abs(p[1]) > 90
    ) {
      return { error: "Coordenadas inválidas (formato lng,lat;lng,lat)." };
    }
  }
  // 5 decimales (~1 m): mejora la caché sin cambiar el resultado
  return { puntos: puntos.map(([lng, lat]) => [Number(lng.toFixed(5)), Number(lat.toFixed(5))]) };
}

async function pedir(url, opciones = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...opciones, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/** Respuesta de OSRM: deja solo los campos que usan los clientes. */
export function normalizar(datos, fuente = "osrm") {
  if (datos?.code !== "Ok" || !datos.routes?.length) return null;
  const r = datos.routes[0];
  return {
    code: "Ok",
    fuente,
    conTrafico: fuente === "mapbox",
    routes: [
      {
        distance: r.distance,
        duration: r.duration,
        geometry: { type: "LineString", coordinates: r.geometry?.coordinates ?? [] },
        legs: (r.legs ?? []).map((leg) => ({
          distance: leg.distance,
          duration: leg.duration,
          steps: (leg.steps ?? []).map((s) => ({
            name: s.name ?? "",
            distance: s.distance,
            duration: s.duration,
            maneuver: {
              type: s.maneuver?.type ?? "",
              modifier: s.maneuver?.modifier,
              location: s.maneuver?.location,
              exit: s.maneuver?.exit ?? s.exit,
            },
          })),
        })),
      },
    ],
  };
}

// Maniobra de Google → [type, modifier] de OSRM (lo que dibuja la navegación)
const MANIOBRAS = {
  DEPART: ["depart"],
  STRAIGHT: ["continue", "straight"],
  NAME_CHANGE: ["new name", "straight"],
  TURN_LEFT: ["turn", "left"],
  TURN_RIGHT: ["turn", "right"],
  TURN_SLIGHT_LEFT: ["turn", "slight left"],
  TURN_SLIGHT_RIGHT: ["turn", "slight right"],
  TURN_SHARP_LEFT: ["turn", "sharp left"],
  TURN_SHARP_RIGHT: ["turn", "sharp right"],
  UTURN_LEFT: ["turn", "uturn"],
  UTURN_RIGHT: ["turn", "uturn"],
  FORK_LEFT: ["fork", "slight left"],
  FORK_RIGHT: ["fork", "slight right"],
  RAMP_LEFT: ["off ramp", "slight left"],
  RAMP_RIGHT: ["off ramp", "slight right"],
  MERGE: ["merge", "straight"],
  ROUNDABOUT_LEFT: ["roundabout", "left"],
  ROUNDABOUT_RIGHT: ["roundabout", "right"],
  ROUNDABOUT_CLOCKWISE: ["roundabout", "right"],
  ROUNDABOUT_COUNTERCLOCKWISE: ["roundabout", "left"],
  FERRY: ["notification"],
};

/** "960s" → 960 */
const segundos = (d) => (typeof d === "string" ? Number.parseFloat(d) || 0 : 0);

/** Google no da el nombre de la calle aparte: se toma de la instrucción ("… hacia Av. Perú"). */
export function calleDeInstruccion(texto = "") {
  const linea = String(texto).split("\n")[0];
  // "hacia" manda ("En la rotonda, toma … hacia Av. X"); si no, la última preposición
  const m = linea.match(/\bhacia\s+(.+)$/i) ?? linea.match(/^.*\b(?:en|por|sobre)\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

const ORDINALES = { primera: 1, segunda: 2, tercera: 3, cuarta: 4, quinta: 5 };

/** "Toma la segunda salida…" / "Toma la 2.ª salida…" → 2 */
export function salidaRotonda(texto = "") {
  const t = String(texto).toLowerCase();
  const num = t.match(/(\d+)\s*\.?\s*[ªaº°]?\s*salida/);
  if (num) return Number(num[1]);
  const ord = t.match(/(primera|segunda|tercera|cuarta|quinta)\s+salida/);
  return ord ? ORDINALES[ord[1]] : undefined;
}

const lngLat = (loc) => (loc?.latLng ? [loc.latLng.longitude, loc.latLng.latitude] : undefined);

/** Respuesta de Google Routes → forma de OSRM. */
export function normalizarGoogle(datos) {
  const r = datos?.routes?.[0];
  const coords = r?.polyline?.geoJsonLinestring?.coordinates;
  if (!r || !coords?.length) return null;
  return {
    code: "Ok",
    fuente: "google",
    conTrafico: true,
    routes: [
      {
        distance: r.distanceMeters ?? 0,
        duration: segundos(r.duration),
        geometry: { type: "LineString", coordinates: coords },
        legs: (r.legs ?? []).map((leg) => {
          const pasos = (leg.steps ?? []).map((s, i) => {
            const instr = s.navigationInstruction ?? {};
            const [type, modifier] = MANIOBRAS[instr.maneuver] ?? [
              i === 0 ? "depart" : "continue",
              "straight",
            ];
            return {
              name: calleDeInstruccion(instr.instructions),
              distance: s.distanceMeters ?? 0,
              duration: segundos(s.staticDuration),
              maneuver: {
                type,
                modifier,
                location: lngLat(s.startLocation),
                exit: type === "roundabout" ? salidaRotonda(instr.instructions) : undefined,
              },
            };
          });
          // OSRM termina cada tramo con "arrive": la navegación lo usa para anunciar la parada
          pasos.push({
            name: "",
            distance: 0,
            duration: 0,
            maneuver: { type: "arrive", location: lngLat(leg.endLocation) },
          });
          return {
            distance: leg.distanceMeters ?? 0,
            duration: segundos(leg.duration),
            steps: pasos,
          };
        }),
      },
    ],
  };
}

const CAMPOS_GOOGLE = [
  "routes.distanceMeters",
  "routes.duration",
  "routes.polyline.geoJsonLinestring",
  "routes.legs.distanceMeters",
  "routes.legs.duration",
  "routes.legs.endLocation",
  "routes.legs.steps.distanceMeters",
  "routes.legs.steps.staticDuration",
  "routes.legs.steps.startLocation",
  "routes.legs.steps.navigationInstruction",
].join(",");

const punto = ([lng, lat]) => ({ location: { latLng: { latitude: lat, longitude: lng } } });

/**
 * Calcula la ruta. `clave`: GOOGLE_MAPS_API_KEY; `token`: MAPBOX_TOKEN (vacíos ⇒ OSRM).
 * Devuelve la respuesta normalizada o null si ningún proveedor respondió.
 */
export async function calcularRuta(
  puntos,
  {
    clave = process.env.GOOGLE_MAPS_API_KEY,
    token = process.env.MAPBOX_TOKEN,
    ahora = Date.now(),
  } = {},
) {
  const coords = puntos.map((p) => p.join(",")).join(";");
  const claveCache = `${clave ? "g" : ""}${token ? "m" : ""}o|${coords}`;
  const enCache = cache.get(claveCache);
  if (enCache && ahora - enCache.t < CACHE_MS) return enCache.datos;

  let datos = null;
  if (clave) {
    try {
      const cuerpo = {
        origin: punto(puntos[0]),
        destination: punto(puntos.at(-1)),
        intermediates: puntos.slice(1, -1).map(punto),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        polylineQuality: "HIGH_QUALITY",
        polylineEncoding: "GEO_JSON_LINESTRING",
        languageCode: "es-419",
        regionCode: "PE",
        units: "METRIC",
      };
      datos = normalizarGoogle(
        await pedir(GOOGLE, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": clave,
            "X-Goog-FieldMask": CAMPOS_GOOGLE,
          },
          body: JSON.stringify(cuerpo),
        }),
      );
    } catch (err) {
      // Sin exponer la clave
      console.warn("Google Routes no respondió, se usa el respaldo:", err.message);
    }
  }
  if (!datos && token) {
    try {
      const qs = new URLSearchParams({
        geometries: "geojson",
        overview: "full",
        steps: "true",
        language: "es",
        access_token: token,
      });
      datos = normalizar(await pedir(`${MAPBOX}/${coords}?${qs}`), "mapbox");
    } catch (err) {
      // Sin exponer la URL (lleva el token)
      console.warn("Mapbox no respondió, se usa OSRM:", err.message);
    }
  }
  if (!datos) {
    try {
      datos = normalizar(
        await pedir(`${OSRM}/${coords}?overview=full&geometries=geojson&steps=true`),
        "osrm",
      );
    } catch (err) {
      console.warn("OSRM no respondió:", err.message);
    }
  }
  if (datos) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(claveCache, { t: ahora, datos });
  }
  return datos;
}

/** Solo para tests. */
export function _limpiarCache() {
  cache.clear();
}

// ─── Matriz de tiempos de viaje (para reordenar entregas con tráfico real) ───
//   1. Google Routes computeRouteMatrix con tráfico   (GOOGLE_MAPS_API_KEY)
//   2. Mapbox Matrix driving-traffic (máx. 10 puntos)  (MAPBOX_TOKEN)
//   3. OSRM table, sin tráfico
const GOOGLE_MATRIZ = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
const MAPBOX_MATRIZ = "https://api.mapbox.com/directions-matrix/v1/mapbox/driving-traffic";
const OSRM_MATRIZ = "https://router.project-osrm.org/table/v1/driving";
export const MAX_PUNTOS_MATRIZ = 10;
/** Segundos que se ponen a un par sin ruta: el ACO lo evita sin romper las sumas. */
export const INALCANZABLE = 999_999;

/** Igual que parsearPuntos, pero con el límite de la matriz (2 a 10 puntos). */
export function parsearPuntosMatriz(texto) {
  const p = parsearPuntos(texto);
  if (p.error) return p;
  if (p.puntos.length > MAX_PUNTOS_MATRIZ) {
    return { error: `Máximo ${MAX_PUNTOS_MATRIZ} puntos por matriz.` };
  }
  return p;
}

/** Celda numérica válida o INALCANZABLE; la diagonal siempre es 0. */
const celda = (v, i, j) => (i === j ? 0 : Number.isFinite(v) && v >= 0 ? v : INALCANZABLE);

/** durations n×n de Mapbox/OSRM → matriz limpia, o null si la forma no cuadra. */
export function normalizarMatriz(datos, n) {
  const d = datos?.durations;
  if (datos?.code !== "Ok" || !Array.isArray(d) || d.length !== n) return null;
  if (!d.every((fila) => Array.isArray(fila) && fila.length === n)) return null;
  return d.map((fila, i) => fila.map((v, j) => celda(v, i, j)));
}

/** Elementos de computeRouteMatrix → matriz n×n (los que faltan quedan INALCANZABLE). */
export function normalizarMatrizGoogle(datos, n) {
  if (!Array.isArray(datos) || !datos.length) return null;
  const m = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0 : INALCANZABLE)),
  );
  let alguno = false;
  for (const e of datos) {
    const i = e?.originIndex ?? 0; // Google omite los índices 0 (proto3)
    const j = e?.destinationIndex ?? 0;
    if (i >= n || j >= n || i === j) continue;
    if (e.condition && e.condition !== "ROUTE_EXISTS") continue;
    if (e.status?.code) continue; // error en ese par
    const s = segundos(e.duration);
    if (typeof e.duration === "string") {
      m[i][j] = s;
      alguno = true;
    }
  }
  return alguno ? m : null;
}

/**
 * Matriz de duraciones (segundos) entre todos los pares de puntos.
 * Devuelve { duraciones, fuente, conTrafico } o null si ningún proveedor respondió.
 */
export async function calcularMatriz(
  puntos,
  { clave = process.env.GOOGLE_MAPS_API_KEY, token = process.env.MAPBOX_TOKEN } = {},
) {
  const n = puntos.length;
  const coords = puntos.map((p) => p.join(",")).join(";");

  if (clave) {
    try {
      const wp = puntos.map((p) => ({ waypoint: punto(p) }));
      const m = normalizarMatrizGoogle(
        await pedir(GOOGLE_MATRIZ, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": clave,
            "X-Goog-FieldMask": "originIndex,destinationIndex,duration,condition,status",
          },
          body: JSON.stringify({
            origins: wp,
            destinations: wp,
            travelMode: "DRIVE",
            routingPreference: "TRAFFIC_AWARE",
          }),
        }),
        n,
      );
      if (m) return { duraciones: m, fuente: "google", conTrafico: true };
    } catch (err) {
      console.warn("Google Route Matrix no respondió, se usa el respaldo:", err.message);
    }
  }
  if (token && n <= MAX_PUNTOS_MATRIZ) {
    try {
      const qs = new URLSearchParams({ annotations: "duration", access_token: token });
      const m = normalizarMatriz(await pedir(`${MAPBOX_MATRIZ}/${coords}?${qs}`), n);
      if (m) return { duraciones: m, fuente: "mapbox", conTrafico: true };
    } catch (err) {
      // Sin exponer la URL (lleva el token)
      console.warn("Mapbox Matrix no respondió, se usa OSRM:", err.message);
    }
  }
  try {
    const m = normalizarMatriz(await pedir(`${OSRM_MATRIZ}/${coords}?annotations=duration`), n);
    if (m) return { duraciones: m, fuente: "osrm", conTrafico: false };
  } catch (err) {
    console.warn("OSRM table no respondió:", err.message);
  }
  return null;
}
