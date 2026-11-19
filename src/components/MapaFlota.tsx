/**
 * Mapa en vivo de la flota (Admin → Repartidores): última posición GPS de cada
 * repartidor (AKR_Ubicaciones) y el local. Color según la antigüedad de la señal:
 * azul en vivo (≤ 2 min), ámbar reciente (≤ 15 min), gris sin señal.
 *
 * Como MapaRecorrido, el mapa se crea una vez y solo se redibujan los marcadores
 * en cada actualización, sin perder el zoom del admin.
 */
import { useEffect, useRef, useState } from "react";
import type { RepartidorApi } from "@/lib/api";
import type { Coords } from "@/lib/gps";
import { TILE_OPCIONES, TILE_URL } from "@/lib/mapa";
import { estadoSenal, haceCuanto } from "@/lib/vivo";

const COLOR = { vivo: "#2563eb", reciente: "#d97706", sin_senal: "#6b7280" } as const;

function escaparHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

function iniciales(nombre: string): string {
  return (
    nombre
      .split(" ")
      .filter(Boolean)
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

export function MapaFlota({
  repartidores,
  local,
  nombreLocal,
  onVerRecorrido,
  altura = 360,
}: {
  repartidores: RepartidorApi[];
  local: Coords;
  nombreLocal: string;
  /** Al tocar "Ver recorrido" en el globo de un repartidor */
  onVerRecorrido?: (r: RepartidorApi) => void;
  altura?: number;
}) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapaRef = useRef<{ L: any; mapa: any; capa: any; encuadrado: boolean } | null>(null);
  const localRef = useRef(local);
  const onVerRef = useRef(onVerRecorrido);
  const [listo, setListo] = useState(0);

  useEffect(() => {
    onVerRef.current = onVerRecorrido;
  }, [onVerRecorrido]);

  useEffect(() => {
    let activo = true;
    let observador: ResizeObserver | null = null;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!activo || !contenedorRef.current) return;
      const mapa = L.map(contenedorRef.current).setView(localRef.current, 13);
      L.tileLayer(TILE_URL, TILE_OPCIONES).addTo(mapa);
      const capa = L.layerGroup().addTo(mapa);
      mapaRef.current = { L, mapa, capa, encuadrado: false };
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
      mapaRef.current?.mapa.remove();
      mapaRef.current = null;
    };
  }, []);

  useEffect(() => {
    const m = mapaRef.current;
    if (!m || !contenedorRef.current?.clientWidth) return;
    const { L, mapa, capa } = m;
    capa.clearLayers();

    L.marker(local, {
      icon: L.divIcon({
        html: `<div class="akr-pin-wrap"><div class="akr-pin akr-pin--origin"><span>🏪</span></div></div>`,
        className: "",
        iconSize: [44, 52],
        iconAnchor: [22, 48],
      }),
      title: nombreLocal,
    })
      .bindTooltip(escaparHtml(nombreLocal))
      .addTo(capa);

    const limites: Coords[] = [local];
    for (const r of repartidores) {
      if (r.Lat == null || r.Lng == null) continue;
      const coords: Coords = [r.Lat, r.Lng];
      const nombre = `${r.Nombre_Usuario} ${r.Apellido_Usuario ?? ""}`.trim();
      const color = COLOR[estadoSenal(r.Ubicacion_Actualizado)];
      const boton = document.createElement("div");
      boton.innerHTML =
        `<strong>${escaparHtml(nombre)}</strong><br>GPS ${haceCuanto(r.Ubicacion_Actualizado)}` +
        `${r.Activo_Usuario ? "" : "<br><em>Inactivo</em>"}<br>` +
        `<button type="button" style="margin-top:6px;padding:4px 8px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer">Ver recorrido</button>`;
      boton.querySelector("button")?.addEventListener("click", () => onVerRef.current?.(r));
      L.marker(coords, {
        icon: L.divIcon({
          html: `<div style="width:34px;height:34px;border-radius:17px;background:${color};color:#fff;border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:700 12px sans-serif">${escaparHtml(iniciales(nombre))}</div>`,
          className: "",
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
        title: nombre,
      })
        .bindTooltip(`${escaparHtml(nombre)} · ${haceCuanto(r.Ubicacion_Actualizado)}`, {
          direction: "top",
          offset: [0, -16],
        })
        .bindPopup(boton)
        .addTo(capa);
      limites.push(coords);
    }

    if (!m.encuadrado && limites.length > 1) {
      mapa.fitBounds(L.latLngBounds(limites).pad(0.2), { maxZoom: 16 });
      m.encuadrado = true;
    }
  }, [repartidores, local, nombreLocal, listo]);

  return (
    <div
      ref={contenedorRef}
      role="region"
      aria-label="Mapa en vivo de los repartidores"
      className="isolate w-full overflow-hidden rounded-xl border border-border"
      style={{ height: altura }}
    />
  );
}
