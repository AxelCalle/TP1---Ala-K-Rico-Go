/**
 * Seguimiento en vivo para el cliente (como Rappi / PedidosYa): posición del
 * repartidor cada 10 s, ruta restante hasta su dirección (con tráfico real si el
 * backend tiene Mapbox) y tiempo de llegada calculado con esa ruta.
 */
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { factorTrafico } from "./aco";
import { api, type PedidoApi } from "./api";
import { pedirRuta } from "./rutas";
import { debeRecalcularRuta, minutosLlegada } from "./vivo";

export const INTERVALO_CLIENTE_MS = 10_000;

export type SeguimientoVivo = {
  /** El pedido tiene repartidor y va (o irá) en camino */
  activo: boolean;
  repartidor: { coords: [number, number]; actualizado: string | null } | null;
  /** Lo que falta recorrer, en [lat, lng] */
  ruta: [number, number][] | null;
  distanciaM: number | null;
  minutos: number | null;
  conTrafico: boolean;
};

export function useSeguimientoVivo(
  pedido: PedidoApi | undefined,
  local: [number, number],
): SeguimientoVivo {
  const activo =
    !!pedido?.Id_Repartidor && (pedido.Estado === "asignado" || pedido.Estado === "en_camino");
  const destino: [number, number] | null = pedido ? [pedido.Lat_Destino, pedido.Lng_Destino] : null;

  const ubic = useQuery({
    queryKey: ["ubicacion-repartidor", pedido?.Id_Repartidor],
    queryFn: () => api.obtenerUbicacion(pedido!.Id_Repartidor!),
    enabled: activo,
    refetchInterval: INTERVALO_CLIENTE_MS,
    retry: false,
  });
  const repartidor =
    activo && ubic.data
      ? {
          coords: [ubic.data.Lat, ubic.data.Lng] as [number, number],
          actualizado: ubic.data.Actualizado,
        }
      : null;

  const [ruta, setRuta] = useState<Omit<SeguimientoVivo, "activo" | "repartidor">>({
    ruta: null,
    distanciaM: null,
    minutos: null,
    conTrafico: false,
  });
  const ultimo = useRef<{ origen: [number, number]; t: number } | null>(null);
  const lat = repartidor?.coords[0];
  const lng = repartidor?.coords[1];

  // La ruta sale del repartidor (o del local mientras aún no hay señal). Se pide
  // de nuevo solo si avanzó 150 m o pasó un minuto, para cuidar la cuota de Mapbox.
  useEffect(() => {
    if (!activo || !destino) return;
    const origen: [number, number] = lat != null && lng != null ? [lat, lng] : local;
    if (!debeRecalcularRuta(ultimo.current, origen)) return;
    ultimo.current = { origen, t: Date.now() };
    let vigente = true;
    pedirRuta([origen, destino], false).then((r) => {
      if (!vigente || !r) return;
      const ruta0 = r.routes[0];
      setRuta({
        ruta: ruta0.geometry.coordinates.map(
          ([x, y]: [number, number]) => [y, x] as [number, number],
        ),
        distanciaM: ruta0.distance ?? null,
        minutos:
          ruta0.duration != null
            ? minutosLlegada(ruta0.duration, !!r.conTrafico, factorTrafico())
            : null,
        conTrafico: !!r.conTrafico,
      });
    });
    return () => {
      vigente = false;
    };
    // destino/local son estables por pedido. dataUpdatedAt (cada 10 s) hace que la regla
    // de "cada minuto" también se evalúe con el repartidor detenido (el tráfico cambia)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, lat, lng, pedido?.Id_Pedido, ubic.dataUpdatedAt]);

  return { activo, repartidor, ...ruta };
}
