/**
 * Mapa del seguimiento en vivo para el cliente (como Rappi / PedidosYa): el local,
 * el destino, el repartidor moviéndose y la ruta que le falta recorrer.
 *
 * El mapa se crea una vez; cada actualización (10 s) solo mueve el marcador y
 * redibuja la ruta, sin perder el zoom del cliente. Encuadra solo al inicio y
 * cuando aparece el repartidor por primera vez.
 */
import { useEffect, useRef, useState } from "react";
import type { Coords } from "@/lib/gps";
import { TILE_OPCIONES, TILE_URL } from "@/lib/mapa";
import { estadoSenal } from "@/lib/vivo";

const COLOR = { vivo: "#2563eb", reciente: "#d97706", sin_senal: "#6b7280" } as const;

function pin(clase: string, texto: string) {
  return `<div class="akr-pin-wrap"><div class="akr-pin akr-pin--${clase}"><span>${texto}</span></div></div>`;
}

export function MapaEnVivo({
  local,
  destino,
  repartidor,
  ruta,
  altura = 360,
}: {
  local: Coords;
  destino: Coords;
  /** Posición actual del repartidor (null mientras no hay señal) */
  repartidor: { coords: Coords; actualizado: string | null } | null;
  /** Lo que le falta recorrer: del repartidor al destino (o del local, sin repartidor) */
  ruta: Coords[] | null;
  altura?: number | string;
}) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ref = useRef<{
    L: any;
    mapa: any;
    capa: any;
    vioRepartidor: boolean;
    encuadrado: boolean;
  } | null>(null);
  const inicial = useRef({ local, destino });
  const [listo, setListo] = useState(0);

  useEffect(() => {
    let activo = true;
    let observador: ResizeObserver | null = null;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!activo || !contenedorRef.current) return;
      const mapa = L.map(contenedorRef.current, { zoomControl: true }).setView(
        inicial.current.destino,
        14,
      );
      L.tileLayer(TILE_URL, TILE_OPCIONES).addTo(mapa);
      const capa = L.layerGroup().addTo(mapa);
      ref.current = { L, mapa, capa, vioRepartidor: false, encuadrado: false };
      observador = new ResizeObserver(() => {
        const el = contenedorRef.current;
        if (!activo || !el || el.clientWidth === 0 || el.clientHeight === 0) return;
        mapa.invalidateSize();
        setListo((n) => n + 1);
      });
      observador.observe(contenedorRef.current);
    })();
    return () => {
      activo = false;
      observador?.disconnect();
      ref.current?.mapa.remove();
      ref.current = null;
    };
  }, []);

  useEffect(() => {
    const m = ref.current;
    if (!m || !contenedorRef.current?.clientWidth) return;
    const { L, mapa, capa } = m;
    capa.clearLayers();

    if (ruta && ruta.length > 1) {
      L.polyline(ruta, { color: "#ffffff", weight: 9, opacity: 0.7 }).addTo(capa);
      L.polyline(ruta, { color: "#ea580c", weight: 5, opacity: 0.95 }).addTo(capa);
    }
    const icono = (clase: string, texto: string) =>
      L.divIcon({
        html: pin(clase, texto),
        className: "",
        iconSize: [44, 52],
        iconAnchor: [22, 48],
      });
    L.marker(local, { icon: icono("origin", "🏪"), title: "Local" }).addTo(capa);
    L.marker(destino, { icon: icono("dest", "🏠"), title: "Tu dirección" }).addTo(capa);

    if (repartidor) {
      const color = COLOR[estadoSenal(repartidor.actualizado)];
      L.circleMarker(repartidor.coords, {
        radius: 18,
        stroke: false,
        fillColor: color,
        fillOpacity: 0.2,
      }).addTo(capa);
      L.marker(repartidor.coords, {
        icon: L.divIcon({
          html: `<div style="width:36px;height:36px;border-radius:18px;background:${color};border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:18px">🛵</div>`,
          className: "",
          iconSize: [36, 36],
          iconAnchor: [18, 18],
        }),
        title: "Tu repartidor",
        zIndexOffset: 1000,
      }).addTo(capa);
    }

    // Encuadre: al inicio y cuando aparece el repartidor por primera vez
    const primeraVezRepartidor = !!repartidor && !m.vioRepartidor;
    if (!m.encuadrado || primeraVezRepartidor) {
      const pts: Coords[] = [
        destino,
        ...(repartidor ? [repartidor.coords] : [local]),
        ...(ruta ?? []),
      ];
      mapa.fitBounds(L.latLngBounds(pts).pad(0.2), { maxZoom: 16 });
      m.encuadrado = true;
      if (repartidor) m.vioRepartidor = true;
    }
  }, [local, destino, repartidor, ruta, listo]);

  return (
    <div
      ref={contenedorRef}
      role="region"
      aria-label="Mapa en vivo de tu pedido"
      className="isolate w-full overflow-hidden rounded-xl border border-border"
      style={{ height: altura }}
    />
  );
}
