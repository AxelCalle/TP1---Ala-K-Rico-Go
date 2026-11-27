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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
