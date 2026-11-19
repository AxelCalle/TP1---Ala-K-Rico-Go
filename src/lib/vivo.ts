/**
 * Seguimiento en vivo de repartidores (Admin): cada cuánto se actualiza y cómo
 * se muestra la antigüedad de la última ubicación GPS.
 */

/** La app envía la posición cada 5–15 s (ver driver.tsx): 15 s basta para seguirla. */
export const INTERVALO_VIVO_MS = 15_000;

/** Con señal reciente: la posición se considera "en vivo". */
export const VIVO_MAX_MS = 2 * 60_000;
/** Hasta aquí es "reciente"; más antigua, "sin señal" (dejó de navegar o perdió conexión). */
export const RECIENTE_MAX_MS = 15 * 60_000;

export type EstadoSenal = "vivo" | "reciente" | "sin_senal";

export function estadoSenal(iso: string | null | undefined, ahora = Date.now()): EstadoSenal {
  if (!iso) return "sin_senal";
  const ms = ahora - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "sin_senal";
  if (ms <= VIVO_MAX_MS) return "vivo";
  if (ms <= RECIENTE_MAX_MS) return "reciente";
  return "sin_senal";
}

/** "hace 20 s", "hace 3 min", "hace 2 h", "hace 3 días". */
export function haceCuanto(iso: string | null | undefined, ahora = Date.now()): string {
  if (!iso) return "sin datos";
  const s = Math.max(0, Math.round((ahora - new Date(iso).getTime()) / 1000));
  if (!Number.isFinite(s)) return "sin datos";
  if (s < 60) return `hace ${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return `hace ${d} día${d === 1 ? "" : "s"}`;
}

/** Seguimiento del cliente: la ruta restante se recalcula si el repartidor avanzó esto… */
export const RECALCULO_DIST_M = 150;
/** …o si pasó este tiempo (el tráfico cambia). Así se cuida la cuota de Mapbox. */
export const RECALCULO_MS = 60_000;

function metros(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** ¿Hay que pedir otra vez la ruta restante desde la posición actual? */
export function debeRecalcularRuta(
  anterior: { origen: [number, number]; t: number } | null,
  origen: [number, number],
  ahora = Date.now(),
): boolean {
  if (!anterior) return true;
  return ahora - anterior.t >= RECALCULO_MS || metros(anterior.origen, origen) >= RECALCULO_DIST_M;
}

/**
 * Minutos de llegada. Con tráfico real (Mapbox) la duración ya lo incluye; con
 * OSRM se aplica el factor horario (HU016), igual que en la ruta del repartidor.
 */
export function minutosLlegada(
  duracionS: number,
  conTrafico: boolean,
  factorTrafico: number,
): number {
  const s = conTrafico ? duracionS : duracionS * factorTrafico;
  return Math.max(1, Math.round(s / 60));
}
