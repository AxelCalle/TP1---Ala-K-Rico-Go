/**
 * Mapa del recorrido GPS real de un repartidor (historial AKR_Recorrido):
 * la línea azul es por donde pasó; los pins verdes, las entregas del día.
 * Con `posicion` (seguimiento en vivo) muestra además dónde está ahora.
 *
 * El mapa se crea una sola vez: cuando llegan datos nuevos (cada 15 s en vivo)
 * solo se redibujan las capas, sin perder el zoom ni el desplazamiento del admin.
 */
import { useEffect, useRef, useState } from "react";
import type { RecorridoApi } from "@/lib/api";
import type { Coords } from "@/lib/gps";
import { tramosRecorrido } from "@/lib/recorrido";
import { TILE_OPCIONES, TILE_URL } from "@/lib/mapa";
import { estadoSenal, haceCuanto } from "@/lib/vivo";

function escaparHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

/** Color del marcador de posición actual según la antigüedad del dato GPS. */
const COLOR_SENAL = { vivo: "#2563eb", reciente: "#d97706", sin_senal: "#6b7280" } as const;

export function MapaRecorrido({
  recorrido,
  centro,
  posicion,
  altura = 360,
}: {
  recorrido: RecorridoApi;
  /** Centro si no hay puntos (p. ej. el local) */
  centro: Coords;
  /** Última ubicación conocida (AKR_Ubicaciones), para el seguimiento en vivo */
  posicion?: { coords: Coords; actualizado: string | null } | null;
  altura?: number;
}) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapaRef = useRef<{ L: any; mapa: any; capa: any; encuadrado: boolean } | null>(null);
  const centroRef = useRef(centro);
  // Cambia cuando el mapa ya tiene tamaño, para dibujar los datos que ya había
  const [listo, setListo] = useState(0);

  // 1) Crear el mapa una sola vez
  useEffect(() => {
    let activo = true;
    let observador: ResizeObserver | null = null;
    (async () => {
      const L = (await import("leaflet")).default;
      if (!activo || !contenedorRef.current) return;
      const mapa = L.map(contenedorRef.current).setView(centroRef.current, 14);
      L.tileLayer(TILE_URL, TILE_OPCIONES).addTo(mapa);
      const capa = L.layerGroup().addTo(mapa);
      mapaRef.current = { L, mapa, capa, encuadrado: false };
      // Dentro de un diálogo el contenedor puede no tener tamaño todavía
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

  // 2) Dibujar (o redibujar) el recorrido, las entregas y la posición actual
  useEffect(() => {
    const m = mapaRef.current;
    const el = contenedorRef.current;
    if (!m || !el || el.clientWidth === 0) return;
    const { L, mapa, capa } = m;
    capa.clearLayers();

    const limites: Coords[] = [];
    const tramos = tramosRecorrido(recorrido.puntos);
    for (const tramo of tramos) {
      L.polyline(tramo, { color: "#ffffff", weight: 8, opacity: 0.7 }).addTo(capa);
      L.polyline(tramo, { color: "#2563eb", weight: 4, opacity: 0.95 }).addTo(capa);
      limites.push(...tramo);
    }
    const primero = tramos[0]?.[0];
    const ultimo = tramos.at(-1)?.at(-1);
    if (primero) {
      L.circleMarker(primero, {
        radius: 7,
        color: "#fff",
        weight: 2,
        fillColor: "#16a34a",
        fillOpacity: 1,
      })
        .bindTooltip("Inicio del recorrido")
        .addTo(capa);
    }
    if (ultimo && !posicion) {
      L.circleMarker(ultimo, {
        radius: 7,
        color: "#fff",
        weight: 2,
        fillColor: "#dc2626",
        fillOpacity: 1,
      })
        .bindTooltip("Última posición")
        .addTo(capa);
    }

    recorrido.entregas.forEach((e, i) => {
      const coords: Coords = [e.Lat_Destino, e.Lng_Destino];
      limites.push(coords);
      const cliente = `${e.Nombre_Cliente ?? ""} ${e.Apellido_Cliente ?? ""}`.trim();
      const hora = new Date(e.Entrega_Pedido).toLocaleTimeString("es-PE", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "America/Lima",
      });
      L.marker(coords, {
        icon: L.divIcon({
          html: `<div class="akr-pin-wrap"><div class="akr-pin akr-pin--done"><span>${i + 1}</span></div></div>`,
          className: "",
          iconSize: [44, 52],
          iconAnchor: [22, 48],
        }),
        title: `Entrega ${i + 1}: pedido ${e.Id_Pedido}`,
      })
        .bindPopup(
          `<strong>Pedido #${e.Id_Pedido}</strong><br>${escaparHtml(cliente || "Cliente")}<br>${escaparHtml(e.Direccion_Destino ?? "")}<br>Entregado ${hora}`,
        )
        .addTo(capa);
    });

    // Posición actual (en vivo): azul si es reciente, ámbar o gris si la señal es vieja
    if (posicion) {
      const color = COLOR_SENAL[estadoSenal(posicion.actualizado)];
      L.circleMarker(posicion.coords, {
        radius: 16,
        stroke: false,
        fillColor: color,
        fillOpacity: 0.2,
      }).addTo(capa);
      L.circleMarker(posicion.coords, {
        radius: 8,
        color: "#fff",
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
      })
        .bindTooltip(`Ahora · ${haceCuanto(posicion.actualizado)}`, {
          permanent: true,
          direction: "top",
          offset: [0, -10],
        })
        .addTo(capa);
      limites.push(posicion.coords);
    }

    // Encuadre automático solo la primera vez: después se respeta el zoom del admin
    if (!m.encuadrado && limites.length) {
      mapa.fitBounds(L.latLngBounds(limites).pad(0.15), { maxZoom: 17 });
      m.encuadrado = true;
    }
  }, [recorrido, posicion, listo]);

  return (
    <div
      ref={contenedorRef}
      role="region"
      aria-label="Mapa del recorrido real del repartidor"
      className="isolate w-full overflow-hidden rounded-xl border border-border"
      style={{ height: altura }}
    />
  );
}
