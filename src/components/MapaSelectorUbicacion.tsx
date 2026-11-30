/**
 * MapaSelectorUbicacion
 * Mapa Leaflet interactivo para que el cliente fije su punto de entrega.
 * - Clic en el mapa → mueve el pin a esa posición
 * - Pin arrastrable → actualiza al soltar
 * - Geocodificación inversa (Nominatim) para obtener la dirección legible
 * - onSeleccion(coords, direccion) se dispara cada vez que el pin cambia
 * - buscar: texto de dirección escrito por el usuario → geocodifica y mueve el pin
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";

import { agregarCapaBase } from "@/lib/mapa";
import { useNegocio } from "@/lib/negocio";
import { geocodificarDireccion } from "@/lib/geo";

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const NOMINATIM_REVERSE = "https://nominatim.openstreetmap.org/reverse";

interface Props {
  onSeleccion: (coords: [number, number], direccion: string) => void;
  /** Si el padre ya tiene coordenadas (edición), centra el mapa ahí */
  coordsIniciales?: [number, number];
  altura?: number;
  /** Selección del propio local (Admin → Mi negocio): sin círculo ni aviso de cobertura */
  sinCobertura?: boolean;
  /** Dirección escrita por el usuario: al dejar de escribir se ubica el pin en ella */
  buscar?: string;
}

export function MapaSelectorUbicacion({
  onSeleccion,
  coordsIniciales,
  altura = 320,
  sinCobertura = false,
  buscar,
}: Props) {
  const negocio = useNegocio();
  // Los efectos de Leaflet se montan una vez: leen la configuración vigente desde la ref
  const negocioRef = useRef(negocio);
  const circuloRef = useRef<any>(null);
  const localRef = useRef<any>(null);
  useEffect(() => {
    negocioRef.current = negocio;
    circuloRef.current
      ?.setLatLng(negocio.coords)
      .setRadius(negocio.radioKm * 1000)
      .setTooltipContent(`Zona de cobertura (${negocio.radioKm} km)`);
    localRef.current?.setLatLng(negocio.coords);
  }, [negocio]);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<any>(null);
  const marcadorRef = useRef<any>(null);
  const activoRef = useRef(true);

  const [cargando, setCargando] = useState(true);
  const [buscandoDir, setBuscandoDir] = useState(false);
  const [direccionSel, setDireccionSel] = useState<string>("");
  const [fueraDeZona, setFueraDeZona] = useState(false);

  // ── Geocodificación inversa ──────────────────────────────────────────────────
  const geocodInverso = useCallback(async (lat: number, lng: number): Promise<string> => {
    try {
      const params = new URLSearchParams({
        lat: String(lat),
        lon: String(lng),
        format: "json",
        "accept-language": "es",
        zoom: "18",
      });
      const res = await fetch(`${NOMINATIM_REVERSE}?${params}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      const data = await res.json();
      const addr = data.address ?? {};

      // Construir dirección legible: calle + número, barrio, distrito
      const partes: string[] = [];
      if (addr.road || addr.pedestrian || addr.footway) {
        const calle = addr.road ?? addr.pedestrian ?? addr.footway;
        partes.push(calle + (addr.house_number ? " " + addr.house_number : ""));
      }
      // Urbanización/barrio y distrito (en Lima el distrito llega como suburb o city);
      // sin repetir nombres ("Breña, Breña") y con el código postal al final
      const barrio = addr.neighbourhood ?? addr.quarter;
      if (barrio) partes.push(barrio);
      const distrito = addr.city_district ?? addr.borough ?? addr.suburb ?? addr.city ?? addr.town;
      if (distrito) partes.push(addr.postcode ? `${distrito} ${addr.postcode}` : distrito);
      for (let i = partes.length - 1; i > 0; i--) {
        if (partes.slice(0, i).some((p) => p.toLowerCase() === partes[i].toLowerCase()))
          partes.splice(i, 1);
      }

      return partes.length
        ? partes.join(", ")
        : (data.display_name ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    } catch {
      return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    }
  }, []);

  // ── Actualizar posición del pin ──────────────────────────────────────────────
  // Solo vale la respuesta de la última posición (si el pin se mueve rápido,
  // una respuesta antigua de Nominatim no debe pisar a la nueva)
  const consultaRef = useRef(0);
  // Última dirección escrita por el propio pin (para no volver a buscarla)
  const dirDesdePinRef = useRef("");
  const onSeleccionRef = useRef(onSeleccion);
  onSeleccionRef.current = onSeleccion;

  // ── Dirección escrita → pin (geocodificación directa) ───────────────────────
  const ultimaBuscadaRef = useRef("");
  useEffect(() => {
    const q = (buscar ?? "").trim();
    if (q.length < 6 || q === dirDesdePinRef.current.trim() || q === ultimaBuscadaRef.current)
      return;
    const t = setTimeout(async () => {
      ultimaBuscadaRef.current = q;
      const consulta = ++consultaRef.current;
      setBuscandoDir(true);
      const c = await geocodificarDireccion(q);
      if (!activoRef.current || consulta !== consultaRef.current) return;
      setBuscandoDir(false);
      const mapa = mapaRef.current;
      const marker = marcadorRef.current;
      if (!c || !mapa || !marker) return;
      marker.setLatLng(c);
      mapa.setView(c, 17);
      setDireccionSel(q);
      const n = negocioRef.current;
      setFueraDeZona(!sinCobertura && haversineKm(n.lat, n.lng, c[0], c[1]) > n.radioKm);
      onSeleccionRef.current(c, q);
    }, 900);
    return () => clearTimeout(t);
  }, [buscar, sinCobertura]);
  const actualizarPosicion = useCallback(
    async (lat: number, lng: number, marker: any) => {
      const consulta = ++consultaRef.current;
      setBuscandoDir(true);
      const dir = await geocodInverso(lat, lng);
      if (!activoRef.current || consulta !== consultaRef.current) return;
      dirDesdePinRef.current = dir;
      setBuscandoDir(false);
      setDireccionSel(dir);
      const n = negocioRef.current;
      setFueraDeZona(!sinCobertura && haversineKm(n.lat, n.lng, lat, lng) > n.radioKm);
      onSeleccion([lat, lng], dir);
      try {
        marker
          .bindPopup(
            `<div style="font-size:12px;max-width:200px">
              <b style="color:#f59e0b">📍 Ubicación fijada</b><br>
              <span style="color:#666">${escaparHtml(dir)}</span>
            </div>`,
          )
          .openPopup();
      } catch {
        /* el mapa puede haberse desmontado */
      }
    },
    [geocodInverso, onSeleccion, sinCobertura],
  );

  // ── Montar el mapa (solo una vez) ────────────────────────────────────────────
  useEffect(() => {
    activoRef.current = true;
    if (!contenedorRef.current) return;

    async function montar() {
      const L = (await import("leaflet")).default;
      if (!activoRef.current || !contenedorRef.current) return;

      // Destruir instancia anterior si la hubiera
      if (mapaRef.current) {
        mapaRef.current.remove();
        mapaRef.current = null;
      }

      const centro = coordsIniciales ?? negocioRef.current.coords;
      const zoom = coordsIniciales ? 17 : 15;

      const mapa = L.map(contenedorRef.current, {
        zoomControl: true,
        attributionControl: true,
      }).setView(centro, zoom);

      mapaRef.current = mapa;

      agregarCapaBase(L, mapa);

      // Zona de cobertura configurada por el admin
      const n = negocioRef.current;
      if (!sinCobertura)
        circuloRef.current = L.circle(n.coords, {
          radius: n.radioKm * 1000,
          color: "#f59e0b",
          fillColor: "#f59e0b",
          fillOpacity: 0.07,
          weight: 2,
          dashArray: "6 4",
        })
          .addTo(mapa)
          .bindTooltip(`Zona de cobertura (${n.radioKm} km)`, { sticky: true });

      // Marcador fijo del restaurante
      if (!sinCobertura)
        localRef.current = L.marker(n.coords, { icon: crearIconoRestaurante(L) })
          .addTo(mapa)
          .bindPopup(
            `<b style='color:#f59e0b'>🍗 ${n.nombre.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}</b><br><small>Punto de origen</small>`,
          );

      // Redibujado tras montar en el DOM
      setTimeout(() => {
        if (activoRef.current && mapaRef.current) mapaRef.current.invalidateSize();
      }, 120);

      // Marcador arrastrable
      const marker = L.marker(centro, {
        icon: crearIconoPin(L),
        draggable: true,
      }).addTo(mapa);
      marcadorRef.current = marker;

      // Tooltip inicial
      marker
        .bindPopup(
          `<div style="font-size:12px">
            <b>Arrastra el pin</b> o <b>toca el mapa</b><br>
            para ajustar tu ubicación
          </div>`,
        )
        .openPopup();

      // Eventos
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLatLng();
        actualizarPosicion(lat, lng, marker);
      });

      mapa.on("click", (e: any) => {
        marker.setLatLng(e.latlng);
        actualizarPosicion(e.latlng.lat, e.latlng.lng, marker);
      });

      // Si hay coords iniciales, geocodificar al abrir
      if (coordsIniciales) {
        actualizarPosicion(coordsIniciales[0], coordsIniciales[1], marker);
      }

      setCargando(false);
    }

    montar().catch(() => {
      if (activoRef.current) setCargando(false);
    });

    return () => {
      activoRef.current = false;
      if (mapaRef.current) {
        mapaRef.current.remove();
        mapaRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // montar una vez; coordsIniciales solo se usa al inicio

  return (
    <div
      className="relative isolate overflow-hidden rounded-xl border border-border"
      style={{ height: altura }}
    >
      {/* Overlay de carga */}
      {cargando && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted"
          style={{ zIndex: 1000 }}
        >
          <div className="h-6 w-6 animate-spin rounded-full border-[3px] border-accent border-t-transparent" />
          <p className="text-xs text-muted-foreground">Cargando mapa…</p>
        </div>
      )}

      {/* Advertencia fuera de zona */}
      {fueraDeZona && !cargando && (
        <div
          className="pointer-events-none absolute left-2 right-2 top-2.5 z-1001 flex items-center gap-1.5 rounded-lg bg-destructive/90 px-3 py-2 text-[11px] font-semibold text-destructive-foreground shadow"
          style={{ backdropFilter: "blur(4px)" }}
        >
          <MapPin className="h-3.5 w-3.5 flex-none" />
          Fuera de zona de cobertura ({negocio.radioKm} km). Mueve el pin dentro del círculo.
        </div>
      )}

      {/* Hint superior */}
      {!cargando && !fueraDeZona && (
        <div
          className="pointer-events-none absolute left-1/2 top-2.5 z-1000 -translate-x-1/2 whitespace-nowrap rounded-full bg-card/90 px-3 py-1 text-[11px] font-medium shadow"
          style={{ backdropFilter: "blur(4px)" }}
        >
          <MapPin className="mr-1 inline h-3 w-3 text-accent" />
          Toca el mapa o arrastra el pin
        </div>
      )}

      {/* Dirección detectada — barra inferior */}
      {(direccionSel || buscandoDir) && !cargando && (
        <div
          className="absolute bottom-2 left-2 right-2 z-1000 flex items-center gap-2 rounded-lg bg-card/95 px-3 py-2 shadow"
          style={{ backdropFilter: "blur(4px)" }}
        >
          {buscandoDir ? (
            <>
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent flex-none" />
              <span className="text-xs text-muted-foreground">Obteniendo dirección…</span>
            </>
          ) : (
            <>
              <MapPin className="h-3.5 w-3.5 flex-none text-accent" />
              <span className="text-xs font-medium leading-snug">{direccionSel}</span>
            </>
          )}
        </div>
      )}

      <div ref={contenedorRef} className="h-full w-full" />
    </div>
  );
}

// ── Icono restaurante (punto fijo de origen) ──────────────────────────────────

function crearIconoRestaurante(L: any) {
  return L.divIcon({
    html: `
      <div style="
        width:34px;height:34px;border-radius:50%;
        background:#f59e0b;border:3px solid #fff;
        box-shadow:0 2px 8px rgba(0,0,0,0.35);
        display:flex;align-items:center;justify-content:center;
        font-size:17px;line-height:1;
      ">🍗</div>
    `,
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -20],
  });
}

// ── Icono pin personalizado ────────────────────────────────────────────────────

function crearIconoPin(L: any) {
  return L.divIcon({
    html: `
      <div style="
        position:relative;
        width:32px;
        height:44px;
        filter: drop-shadow(0 3px 6px rgba(0,0,0,0.4));
      ">
        <!-- Cuerpo del pin -->
        <svg viewBox="0 0 32 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="width:32px;height:44px">
          <path d="M16 0C7.163 0 0 7.163 0 16c0 10 16 28 16 28S32 26 32 16C32 7.163 24.837 0 16 0z"
                fill="#f59e0b"/>
          <path d="M16 0C7.163 0 0 7.163 0 16c0 10 16 28 16 28S32 26 32 16C32 7.163 24.837 0 16 0z"
                fill="url(#pinGrad)"/>
          <circle cx="16" cy="16" r="7" fill="white" opacity="0.95"/>
          <circle cx="16" cy="16" r="4" fill="#f59e0b"/>
          <defs>
            <linearGradient id="pinGrad" x1="0" y1="0" x2="32" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#fbbf24"/>
              <stop offset="100%" stop-color="#d97706"/>
            </linearGradient>
          </defs>
        </svg>
      </div>
    `,
    className: "",
    iconSize: [32, 44],
    iconAnchor: [16, 44], // punta del pin en el suelo
    popupAnchor: [0, -46],
  });
}

/** Escapa texto externo (dirección de Nominatim) antes de insertarlo en el popup. */
function escaparHtml(t: string): string {
  return t.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}
