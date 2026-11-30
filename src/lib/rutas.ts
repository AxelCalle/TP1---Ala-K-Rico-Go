/**
 * Ruta por calles entre puntos [lat, lng] en orden de visita.
 *
 * Se pide al backend (GET /api/rutas), que usa Google Routes o Mapbox con tráfico real cuando
 * tiene sus claves, y OSRM si no. Si el backend no responde, se pide directo
 * al OSRM público, como antes, para que la navegación no se quede sin ruta.
 * La respuesta tiene la forma de OSRM (routes[0].geometry/legs/steps).
 */
import { api } from "./api";

const OSRM = "https://router.project-osrm.org/route/v1/driving";

export type RespuestaRuta = {
  code: string;
  /** true: la duración ya incluye el tráfico (Google o Mapbox); false: OSRM sin tráfico */
  conTrafico?: boolean;
  fuente?: "google" | "mapbox" | "osrm";

  routes: any[];
};

export async function pedirRuta(
  coords: [number, number][],
  conPasos = true,
): Promise<RespuestaRuta | null> {
  if (coords.length < 2) return null;
  const puntos = coords.map(([lat, lng]) => `${lng},${lat}`).join(";");
  try {
    const r = await api.rutaPorCalles(puntos);
    if (r?.code === "Ok" && r.routes?.length) return r;
  } catch {
    /* backend sin conexión o sin sesión: se usa OSRM directo */
  }
  try {
    const pasos = conPasos ? "&steps=true&annotations=false" : "";
    const res = await fetch(`${OSRM}/${puntos}?overview=full&geometries=geojson${pasos}`, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.code === "Ok" ? { ...data, conTrafico: false, fuente: "osrm" } : null;
  } catch {
    return null;
  }
}

export type RespuestaMatriz = {
  /** duraciones[i][j]: segundos de i a j (puede ser asimétrica) */
  duraciones: number[][];
  fuente: "google" | "mapbox" | "osrm";
  conTrafico: boolean;
};

/**
 * Matriz de tiempos de viaje en MINUTOS entre puntos [lat, lng] (2 a 10),
 * para que el ACO reordene entregas con el tráfico real. null si falla.
 */
export async function pedirMatrizMinutos(
  coords: [number, number][],
): Promise<{ minutos: number[][]; conTrafico: boolean } | null> {
  if (coords.length < 2 || coords.length > 10) return null;
  const puntos = coords.map(([lat, lng]) => `${lng},${lat}`).join(";");
  try {
    const r = await api.matrizTiempos(puntos);
    const n = coords.length;
    if (
      !Array.isArray(r?.duraciones) ||
      r.duraciones.length !== n ||
      !r.duraciones.every((f) => Array.isArray(f) && f.length === n)
    ) {
      return null;
    }
    return { minutos: r.duraciones.map((f) => f.map((s) => s / 60)), conTrafico: !!r.conTrafico };
  } catch {
    return null;
  }
}
