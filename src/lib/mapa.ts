/**
 * Mapa de fondo de todos los mapas Leaflet. Conviene que venga de la misma
 * fuente de calles que las rutas; con otra, la línea de la ruta puede verse
 * corrida en cruces y rampas.
 *
 * - Con VITE_GOOGLE_MAPS_KEY (clave de NAVEGADOR, restringida a los dominios de
 *   la web y solo a "Map Tiles API"): fondo de Google, los mismos datos que las
 *   rutas con tráfico. Google exige pedir los mosaicos con una sesión
 *   (createSession), que dura días: se crea una vez y se reutiliza.
 * - Si no, con VITE_MAPBOX_TOKEN (token PÚBLICO pk., restringido a los dominios
 *   de la web): fondo de Mapbox, los mismos datos que las rutas de Mapbox.
 * - Si no hay ninguno, o fallan: CARTO Voyager (OpenStreetMap).
 */
const CLAVE_GOOGLE: string | undefined = import.meta.env.VITE_GOOGLE_MAPS_KEY || undefined;

const TOKEN_MAPBOX: string | undefined = import.meta.env.VITE_MAPBOX_TOKEN || undefined;

const CARTO = {
  url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
  opciones: {
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    maxZoom: 19,
  },
};

const MAPBOX = TOKEN_MAPBOX
  ? {
      url: `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}@2x?access_token=${TOKEN_MAPBOX}`,
      opciones: {
        attribution:
          '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      },
    }
  : null;

/** Respaldo cuando no hay Google: Mapbox si hay token, si no CARTO. */
const RESPALDO = MAPBOX ?? CARTO;

export type CapaBase = {
  url: string;
  opciones: { attribution: string; maxZoom: number; tileSize?: number };
};

const CLAVE_SESION = "akr-google-tiles";
let pendiente: Promise<CapaBase> | null = null;

function leerSesionGuardada(): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE_SESION) ?? "null");
    // Margen de 1 hora antes de que venza
    return s?.session && Number(s.expiry) * 1000 - Date.now() > 3_600_000 ? s.session : null;
  } catch {
    return null;
  }
}

async function crearSesionGoogle(clave: string): Promise<string> {
  const guardada = leerSesionGuardada();
  if (guardada) return guardada;
  const res = await fetch(
    `https://tile.googleapis.com/v1/createSession?key=${encodeURIComponent(clave)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mapType: "roadmap",
        language: "es-419",
        region: "PE",
        scale: "scaleFactor2x",
        highDpi: true,
      }),
    },
  );
  if (!res.ok) throw new Error(`Map Tiles HTTP ${res.status}`);
  const datos = (await res.json()) as { session?: string; expiry?: string };
  if (!datos.session) throw new Error("Map Tiles sin sesión");
  try {
    localStorage.setItem(CLAVE_SESION, JSON.stringify(datos));
  } catch {
    /* sin almacenamiento: se pedirá otra sesión la próxima vez */
  }
  return datos.session;
}

/** Fondo a usar: Google → Mapbox → CARTO. Se resuelve una sola vez. */
export function capaBase(): Promise<CapaBase> {
  if (!CLAVE_GOOGLE) return Promise.resolve(RESPALDO);
  pendiente ??= crearSesionGoogle(CLAVE_GOOGLE)
    .then((sesion): CapaBase => ({
      url: `https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${sesion}&key=${encodeURIComponent(CLAVE_GOOGLE)}`,
      opciones: { attribution: "Datos del mapa &copy; Google", maxZoom: 21 },
    }))
    .catch((err) => {
      console.warn("Mapa de Google no disponible, se usa el respaldo:", err);
      return RESPALDO;
    });
  return pendiente;
}

/** Agrega el fondo al mapa Leaflet (sin bloquear: el mapa se dibuja apenas llega la capa). */
export function agregarCapaBase(L: any, mapa: any): void {
  void capaBase().then((capa) => {
    // El mapa pudo cerrarse mientras se pedía la sesión
    if (mapa?._container) L.tileLayer(capa.url, capa.opciones).addTo(mapa).bringToBack();
  });
}
