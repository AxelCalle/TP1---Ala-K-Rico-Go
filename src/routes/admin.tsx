import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LineChart,
  Line,
  Legend,
  ReferenceLine,
} from "recharts";
import {
  AlertTriangle,
  BarChart2,
  Bell,
  Check,
  ClipboardList,
  Copy,
  Download,
  Edit2,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  Route as IconoRuta,
  Settings,
  ShieldOff,
  Truck,
  UserCheck,
  UserX,
  Route as RouteIcon,
} from "lucide-react";
import { LogoIcon } from "../components/Logo";
import { BotonSeguridad } from "../components/LlavesAcceso";
import { store, useStore, SAUCES, type Sauce, type OrderStatus, type AcoConfig } from "@/lib/store";
import { ESTADO_PEDIDO_ES } from "@/lib/constants";
import { CLAVE_NEGOCIO, useNegocio } from "@/lib/negocio";
import { api, ErrorApi } from "@/lib/api";
import { correoValido, errorCorreo, TELEFONO_RE, ERROR_TELEFONO } from "@/lib/validacion";
import { descargarXlsx } from "@/lib/excel";
import { MapaSelectorUbicacion } from "@/components/MapaSelectorUbicacion";
import { MapaRecorrido } from "@/components/MapaRecorrido";
import { MapaFlota } from "@/components/MapaFlota";
import { estadoSenal, haceCuanto, INTERVALO_VIVO_MS } from "@/lib/vivo";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "Administrador — Ala K' Rico GO" }],
  }),
  beforeLoad: () => {
    if (typeof window === "undefined") return;
    const session = store.get().session;
    if (!session || session.role !== "admin") {
      throw redirect({ to: "/login" });
    }
  },
  component: PaginaAdmin,
});

// ─── Tipos ────────────────────────────────────────────────────────────────────

type SeccionAdmin =
  "dashboard" | "pedidos" | "repartidores" | "reportes" | "configuracion" | "alertas";

/** Etiqueta visible de cada tab (también se usa para enlazar tab ↔ panel por id) */
const SECCION_LABEL: Record<SeccionAdmin, string> = {
  dashboard: "Dashboard",
  pedidos: "Pedidos",
  repartidores: "Repartidores",
  reportes: "Reportes",
  configuracion: "Configuración",
  alertas: "Alertas",
};

// ─── Traducciones ─────────────────────────────────────────────────────────────

const ESTADO_PEDIDO = ESTADO_PEDIDO_ES;

function fmtMin(min: number | null | undefined): string {
  if (min == null) return "—";
  const m = Math.round(min);
  if (m < 60) return `${m}min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}min`;
}

// ─── Responsive helpers ───────────────────────────────────────────────────────

/** true si el viewport es < sm (640px). Se actualiza al rotar/redimensionar. */
function useEsMovil(): boolean {
  const [esMovil, setEsMovil] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const onChange = () => setEsMovil(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return esMovil;
}

// ─── Página principal ─────────────────────────────────────────────────────────

function PaginaAdmin() {
  const navigate = useNavigate();
  const session = useStore((s) => s.session);
  const [seccion, setSeccion] = useState<SeccionAdmin>("dashboard");
  const [montado, setMontado] = useState(false);
  const [alertasNoLeidas, setAlertasNoLeidas] = useState(0);

  useEffect(() => {
    api
      .alertasNoLeidas()
      .then((r) => setAlertasNoLeidas(r.total))
      .catch(() => {});
    const interval = setInterval(() => {
      api
        .alertasNoLeidas()
        .then((r) => setAlertasNoLeidas(r.total))
        .catch(() => {});
    }, 60_000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    setMontado(true);
  }, []);

  useEffect(() => {
    if (montado && (!session || session.role !== "admin")) {
      navigate({ to: "/login" });
    }
  }, [session, navigate, montado]);

  if (!montado || !session || session.role !== "admin") return null;

  function cerrarSesion() {
    store.logout();
    navigate({ to: "/" });
  }

  return (
    <div className="flex min-h-screen min-h-dvh flex-col overflow-x-clip bg-background">
      {/* Header + tabs: sticky como bloque (safe-area iOS arriba) */}
      <div className="safe-top sticky top-0 z-40 border-b border-border bg-card">
        <header>
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6 sm:py-4">
            <Link
              to="/"
              aria-label="Ala K' Rico GO — inicio"
              className="flex min-w-0 items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogoIcon size={28} />
              <span className="font-display text-base tracking-wide">GO</span>
              <span className="ml-1 truncate rounded-sm bg-secondary px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-secondary-foreground sm:ml-2 sm:text-xs">
                Admin<span className="hidden min-[380px]:inline">istrador</span>
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              <span className="hidden max-w-[16rem] truncate text-sm text-muted-foreground md:inline">
                {session?.email ?? "invitado"}
              </span>
              <BotonSeguridad />
              <button
                type="button"
                onClick={cerrarSesion}
                aria-label="Cerrar sesión"
                className="inline-flex min-w-11 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          </div>
        </header>

        {/* Navegación de secciones: scroll horizontal con snap en móvil */}
        <nav aria-label="Secciones del panel" className="border-t border-border">
          <div
            role="tablist"
            aria-label="Secciones"
            className="mx-auto flex max-w-6xl snap-x snap-mandatory scroll-px-4 overflow-x-auto scrollbar-none px-2 sm:px-6"
          >
            <NavBtn
              activo={seccion === "dashboard"}
              onClick={() => setSeccion("dashboard")}
              icon={<LayoutDashboard className="h-4 w-4" />}
              label="Dashboard"
            />
            <NavBtn
              activo={seccion === "pedidos"}
              onClick={() => setSeccion("pedidos")}
              icon={<ClipboardList className="h-4 w-4" />}
              label="Pedidos"
            />
            <NavBtn
              activo={seccion === "repartidores"}
              onClick={() => setSeccion("repartidores")}
              icon={<Truck className="h-4 w-4" />}
              label="Repartidores"
            />
            <NavBtn
              activo={seccion === "reportes"}
              onClick={() => setSeccion("reportes")}
              icon={<BarChart2 className="h-4 w-4" />}
              label="Reportes"
            />
            <NavBtn
              activo={seccion === "configuracion"}
              onClick={() => setSeccion("configuracion")}
              icon={<Settings className="h-4 w-4" />}
              label="Configuración"
            />
            <NavBtn
              activo={seccion === "alertas"}
              onClick={() => setSeccion("alertas")}
              icon={
                <span className="relative">
                  <Bell className="h-4 w-4" />
                  {alertasNoLeidas > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-destructive-foreground">
                      {alertasNoLeidas > 9 ? "9+" : alertasNoLeidas}
                    </span>
                  )}
                </span>
              }
              label="Alertas"
              extraLabel={alertasNoLeidas > 0 ? `(${alertasNoLeidas} sin leer)` : undefined}
            />
          </div>
        </nav>
      </div>

      <main
        id="admin-panel"
        role="tabpanel"
        aria-labelledby={`tab-${SECCION_LABEL[seccion]}`}
        className="mx-auto w-full min-w-0 max-w-6xl px-4 py-5 sm:px-6 sm:py-8"
      >
        {seccion === "dashboard" && <SeccionDashboard />}
        {seccion === "pedidos" && <SeccionPedidos />}
        {seccion === "repartidores" && <SeccionRepartidores />}
        {seccion === "reportes" && <SeccionReportes />}
        {seccion === "configuracion" && <SeccionConfiguracion />}
        {seccion === "alertas" && (
          <SeccionAlertas
            onCambio={() =>
              api
                .alertasNoLeidas()
                .then((r) => setAlertasNoLeidas(r.total))
                .catch(() => {})
            }
          />
        )}
      </main>

      <footer className="safe-bottom mt-auto border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2">
            <LogoIcon size={18} />
            <span className="text-xs font-medium text-muted-foreground">
              Ala K' Rico GO — Panel Administrativo
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Optimización de rutas ACO · {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECCIÓN: DASHBOARD (HU030)
// ═══════════════════════════════════════════════════════════════════════════════

function SeccionDashboard() {
  const [dash, setDash] = useState<import("@/lib/api").DashboardApi | null>(null);
  const [pedidos, setPedidos] = useState<import("@/lib/api").PedidoApi[]>([]);
  const [cargando, setCargando] = useState(true);
  // Gráficos: más bajos y con menos ticks en móvil
  const esMovil = useEsMovil();
  const altoGrafico = esMovil ? 220 : 260;
  const tickEje = { fontSize: 11 };

  useEffect(() => {
    Promise.all([
      api
        .dashboard()
        .then(setDash)
        .catch(() => {}),
      api
        .listarPedidosAdmin({ pageSize: 100 })
        .then((r) => setPedidos(r.items ?? []))
        .catch(() => {}),
    ]).finally(() => setCargando(false));
  }, []);

  const kpis = dash?.kpis;

  const CHART_COLORS: Record<string, string> = {
    "Sin asignar": "var(--amber)",
    Asignados: "var(--accent)",
    "En camino": "var(--primary)",
    Entregados: "oklch(0.60 0.17 150)",
    Cancelados: "var(--destructive)",
  };

  const pedidosPorEstado = dash?.porEstado
    ? [
        {
          label: "Sin asignar",
          count: dash.porEstado.find((e) => e.Estado === "sin_asignar")?.cantidad ?? 0,
          color: "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400",
        },
        {
          label: "Asignados",
          count: dash.porEstado.find((e) => e.Estado === "asignado")?.cantidad ?? 0,
          color: "bg-accent/20 text-accent",
        },
        {
          label: "En camino",
          count: dash.porEstado.find((e) => e.Estado === "en_camino")?.cantidad ?? 0,
          color: "bg-primary/15 text-primary",
        },
        {
          label: "Entregados",
          count: dash.porEstado.find((e) => e.Estado === "entregado")?.cantidad ?? 0,
          color: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        },
        {
          label: "Cancelados",
          count: dash.porEstado.find((e) => e.Estado === "cancelado")?.cantidad ?? 0,
          color: "bg-destructive/15 text-destructive",
        },
      ]
    : [];

  const recientes = dash?.recientes ?? [];

  const totalSistema = pedidosPorEstado.reduce((s, e) => s + e.count, 0);
  const entregadosTotal = pedidosPorEstado.find((e) => e.label === "Entregados")?.count ?? 0;
  const canceladosTotal = pedidosPorEstado.find((e) => e.label === "Cancelados")?.count ?? 0;
  const tasaHistorica = totalSistema > 0 ? Math.round((entregadosTotal / totalSistema) * 100) : 0;

  const porSemana = (() => {
    const MAX_MIN = 1440;
    const mapa = new Map<string, { suma: number; count: number }>();
    pedidos.forEach((p) => {
      if (!p.Entrega_Pedido || !p.Creacion_Pedido) return;
      const mins =
        (new Date(p.Entrega_Pedido).getTime() - new Date(p.Creacion_Pedido).getTime()) / 60000;
      if (mins <= 0 || mins > MAX_MIN) return;
      const d = new Date(p.Creacion_Pedido);
      d.setHours(0, 0, 0, 0);
      const offset = d.getDay() === 0 ? -6 : 1 - d.getDay();
      d.setDate(d.getDate() + offset);
      const key = d.toISOString().slice(0, 10);
      if (!mapa.has(key)) mapa.set(key, { suma: 0, count: 0 });
      const w = mapa.get(key)!;
      w.suma += mins;
      w.count++;
    });
    return Array.from(mapa.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, { suma, count }]) => {
        const lunes = new Date(key + "T00:00:00");
        const label = lunes.toLocaleDateString("es-PE", { day: "numeric", month: "short" });
        return { semana: label, avg: Math.round(suma / count), n: count };
      });
  })();

  const porMes = (() => {
    const mapa = new Map<string, { total: number; entregados: number; cancelados: number }>();
    pedidos.forEach((p) => {
      const key = p.Creacion_Pedido?.slice(0, 7);
      if (!key) return;
      if (!mapa.has(key)) mapa.set(key, { total: 0, entregados: 0, cancelados: 0 });
      const m = mapa.get(key)!;
      m.total++;
      if (p.Estado === "entregado") m.entregados++;
      if (p.Estado === "cancelado") m.cancelados++;
    });
    return Array.from(mapa.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, vals]) => {
        const [y, mo] = key.split("-");
        const label = new Date(+y, +mo - 1).toLocaleDateString("es-PE", {
          month: "short",
          year: "2-digit",
        });
        return { mes: label, ...vals };
      });
  })();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Resumen operativo en tiempo real.</p>
      </div>

      <div aria-live="polite" aria-busy={cargando} aria-label="Estado del dashboard">
        {cargando ? (
          <div className="flex items-center gap-2 text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando datos...
          </div>
        ) : (
          <div className="space-y-6">
            {/* KPIs principales */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <KpiCard titulo="Pedidos hoy" valor={kpis?.total_hoy ?? 0} sufijo="" highlight />
              <KpiCard titulo="Activos ahora" valor={kpis?.activos ?? 0} sufijo="" />
              <KpiCard
                titulo="Repartidores activos"
                valor={kpis?.repartidores_activos ?? 0}
                sufijo=""
              />
              <KpiCard titulo="Entregados hoy" valor={kpis?.entregados ?? 0} sufijo="" highlight />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <KpiCard
                titulo={
                  kpis?.avg_minutos != null ? "Tiempo promedio hoy" : "Tiempo promedio histórico"
                }
                valor={
                  kpis?.avg_minutos != null
                    ? fmtMin(kpis.avg_minutos)
                    : kpis?.avg_historico != null
                      ? fmtMin(kpis.avg_historico)
                      : "Sin datos"
                }
                sufijo=""
              />
              <KpiCard titulo="Total pedidos sistema" valor={totalSistema} sufijo="" />
            </div>

            {/* Distribución por estado */}
            <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
              <h2 className="mb-4 text-base font-semibold">Distribución por estado</h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
                {pedidosPorEstado.map((e) => (
                  <div
                    key={e.label}
                    className={`min-w-0 rounded-xl px-3 py-3 text-center sm:px-4 ${e.color}`}
                  >
                    <div className="text-2xl font-bold tabular-nums">{e.count}</div>
                    <div className="mt-0.5 break-words text-xs font-medium">{e.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Totales históricos */}
            <div>
              <h2 className="mb-3 text-base font-semibold">Totales históricos</h2>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <KpiCard titulo="Total en sistema" valor={totalSistema} sufijo="" />
                <KpiCard titulo="Total entregados" valor={entregadosTotal} sufijo="" />
                <KpiCard titulo="Total cancelados" valor={canceladosTotal} sufijo="" />
                <KpiCard
                  titulo="Tasa de éxito histórica"
                  valor={`${tasaHistorica}%`}
                  sufijo=""
                  highlight
                />
              </div>
            </div>

            {/* Evolución mensual */}
            {porMes.length > 0 && (
              <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
                <h2 className="mb-4 text-base font-semibold">Evolución mensual de pedidos</h2>
                <ResponsiveContainer width="100%" height={altoGrafico}>
                  <LineChart data={porMes} margin={{ top: 4, right: 8, bottom: 0, left: -4 }}>
                    <XAxis
                      dataKey="mes"
                      tick={tickEje}
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                      minTickGap={esMovil ? 12 : 20}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={tickEje}
                      axisLine={false}
                      tickLine={false}
                      width={esMovil ? 26 : 32}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                        fontSize: "13px",
                      }}
                      labelStyle={{ fontWeight: 600 }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      iconSize={10}
                      wrapperStyle={{ fontSize: "11px", paddingTop: 8 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="total"
                      name="Total"
                      stroke="var(--accent)"
                      strokeWidth={2}
                      dot={{ r: esMovil ? 2 : 3 }}
                      activeDot={{ r: 5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="entregados"
                      name="Entregados"
                      stroke="oklch(0.60 0.17 150)"
                      strokeWidth={2}
                      dot={{ r: esMovil ? 2 : 3 }}
                      activeDot={{ r: 5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="cancelados"
                      name="Cancelados"
                      stroke="var(--destructive)"
                      strokeWidth={2}
                      dot={{ r: esMovil ? 2 : 3 }}
                      activeDot={{ r: 5 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Evolución semanal del tiempo promedio */}
            {porSemana.length >= 2 && (
              <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
                <div className="mb-1 flex flex-wrap items-start justify-between gap-2 sm:gap-4">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold">
                      Tiempo promedio de entrega — por semana
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Minutos desde creación hasta entrega · excluye pedidos &gt; 24 h
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground">
                    SLA: 45 min
                  </span>
                </div>
                <ResponsiveContainer width="100%" height={altoGrafico}>
                  <LineChart data={porSemana} margin={{ top: 16, right: 8, bottom: 0, left: -4 }}>
                    <XAxis
                      dataKey="semana"
                      tick={tickEje}
                      axisLine={false}
                      tickLine={false}
                      interval="preserveStartEnd"
                      minTickGap={esMovil ? 12 : 20}
                    />
                    <YAxis
                      tick={tickEje}
                      axisLine={false}
                      tickLine={false}
                      width={esMovil ? 32 : 36}
                      tickFormatter={(v) => `${v}m`}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                      labelStyle={{ fontWeight: 600, marginBottom: "2px" }}
                      formatter={(v: number, name: string) =>
                        name === "Promedio" ? [`${v} min`, name] : [v, name]
                      }
                    />
                    <Legend
                      verticalAlign="bottom"
                      iconSize={10}
                      wrapperStyle={{ fontSize: "11px", paddingTop: 8 }}
                    />
                    <ReferenceLine
                      y={45}
                      stroke="var(--destructive)"
                      strokeDasharray="4 3"
                      strokeWidth={1.5}
                      label={{
                        value: "45 min",
                        position: "insideTopRight",
                        fontSize: 10,
                        fill: "var(--destructive)",
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="avg"
                      name="Promedio"
                      stroke="var(--accent)"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "var(--accent)", strokeWidth: 0 }}
                      activeDot={{ r: 6 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="n"
                      name="Pedidos"
                      stroke="var(--muted-foreground)"
                      strokeWidth={1.5}
                      strokeDasharray="4 2"
                      dot={{ r: 2 }}
                      activeDot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Gráfico pedidos por estado */}
            <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
              <h2 className="mb-4 text-base font-semibold">Pedidos por estado</h2>
              <ResponsiveContainer width="100%" height={altoGrafico}>
                <BarChart
                  data={pedidosPorEstado}
                  barCategoryGap={esMovil ? "20%" : "30%"}
                  margin={{ top: 4, right: 4, bottom: 0, left: -4 }}
                >
                  {/* Las 5 categorías siempre visibles; en móvil se inclinan para no encimarse */}
                  <XAxis
                    dataKey="label"
                    tick={tickEje}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={esMovil ? -35 : 0}
                    textAnchor={esMovil ? "end" : "middle"}
                    height={esMovil ? 58 : 30}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={tickEje}
                    axisLine={false}
                    tickLine={false}
                    width={esMovil ? 26 : 32}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                    contentStyle={{
                      background: "var(--card)",
                      border: "1px solid var(--border)",
                      borderRadius: "8px",
                      fontSize: "13px",
                    }}
                    labelStyle={{ fontWeight: 600 }}
                  />
                  <Bar dataKey="count" name="Pedidos" radius={[4, 4, 0, 0]}>
                    {pedidosPorEstado.map((e) => (
                      <Cell
                        key={e.label}
                        fill={CHART_COLORS[e.label] ?? "var(--muted-foreground)"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Últimos pedidos */}
            <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
              <h2 className="mb-4 text-base font-semibold">Últimos pedidos</h2>
              {recientes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin pedidos registrados.</p>
              ) : (
                <ul className="space-y-2">
                  {recientes.map((p) => (
                    <li
                      key={p.Id_Pedido}
                      className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2.5 text-sm sm:px-4"
                    >
                      {/* Mobile: nombre arriba, #id · fecha abajo. sm+: todo en una fila */}
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                        <span className="order-2 font-mono text-xs text-muted-foreground sm:order-1 sm:shrink-0">
                          #{p.Id_Pedido}
                          <span className="sm:hidden"> · {p.Creacion_Pedido?.slice(0, 10)}</span>
                        </span>
                        <span className="order-1 min-w-0 truncate font-medium sm:order-2 sm:flex-1">
                          {p.Nombre_Cliente ?? "Cliente"}
                        </span>
                        <span className="order-3 hidden shrink-0 text-xs text-muted-foreground sm:inline">
                          {p.Creacion_Pedido?.slice(0, 10)}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${ESTADO_COLOR[p.Estado] ?? ""}`}
                      >
                        {ESTADO_PEDIDO[p.Estado] ?? p.Estado}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({
  titulo,
  valor,
  sufijo,
  highlight,
}: {
  titulo: string;
  valor: string | number;
  sufijo?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl border p-3.5 sm:p-5 ${highlight ? "border-accent/40 bg-accent/5" : "border-border bg-card"}`}
    >
      <p className="break-words text-[11px] font-medium uppercase leading-tight tracking-wide text-muted-foreground sm:text-xs">
        {titulo}
      </p>
      <p
        className={`mt-1.5 break-words text-2xl font-bold tabular-nums leading-tight sm:mt-2 sm:text-3xl ${highlight ? "text-accent" : ""}`}
      >
        {valor}
        {sufijo}
      </p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECCIÓN: REPORTES (HU026 / HU027)
// ═══════════════════════════════════════════════════════════════════════════════

function SeccionReportes() {
  type T = import("@/lib/api").ReporteTiemposApi;
  type R = import("@/lib/api").RankingRepartidorApi;
  type P = import("@/lib/api").PedidoApi;
  type A = import("@/lib/api").AuditoriaApi;

  const [tiempos, setTiempos] = useState<T | null>(null);
  const [ranking, setRanking] = useState<R[]>([]);
  const [pedidos, setPedidos] = useState<P[]>([]);
  const [piloto, setPiloto] = useState<import("@/lib/api").PilotoApi | null>(null);
  const [auditoria, setAuditoria] = useState<A[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errCarga, setErrCarga] = useState<string | null>(null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [errFiltro, setErrFiltro] = useState<string | null>(null);
  // Período con el que se calcularon los indicadores mostrados (lo usa "Exportar a Excel")
  const [periodo, setPeriodo] = useState<{ desde?: string; hasta?: string }>({});
  const [exportando, setExportando] = useState(false);
  const [errExportar, setErrExportar] = useState<string | null>(null);
  // Filtros del log de auditoría (HU019): fechas del período + usuario + tipo de acción
  const [audUsuario, setAudUsuario] = useState("");
  const [audEvento, setAudEvento] = useState("");
  const [eventos, setEventos] = useState<string[]>([]);
  const [cargandoAud, setCargandoAud] = useState(false);
  const [errAud, setErrAud] = useState<string | null>(null);

  // Días completos en hora de Lima (UTC-5, sin horario de verano), ambos incluidos
  const cargarAuditoria = (
    filtros: { desde?: string; hasta?: string; usuario?: string; evento?: string } = {},
  ) => {
    setCargandoAud(true);
    setErrAud(null);
    return api
      .listarAuditoria({
        pageSize: 50,
        desde: filtros.desde ? `${filtros.desde}T00:00:00-05:00` : undefined,
        hasta: filtros.hasta ? `${filtros.hasta}T23:59:59.999-05:00` : undefined,
        usuario: filtros.usuario?.trim() || undefined,
        evento: filtros.evento || undefined,
      })
      .then((r) => setAuditoria(r.items ?? []))
      .catch(() => setErrAud("No se pudo cargar el log de auditoría."))
      .finally(() => setCargandoAud(false));
  };

  const cargarTiempos = (d?: string, h?: string) => {
    setErrFiltro(null);
    if (d && h && d > h) {
      setErrFiltro('La fecha "desde" no puede ser posterior a "hasta".');
      return Promise.resolve();
    }
    return api
      .reporteTiempos(d || h ? { desde: d, hasta: h } : undefined)
      .then((t) => {
        setTiempos(t);
        setPeriodo({ desde: d, hasta: h });
      })
      .catch((e: unknown) =>
        setErrFiltro(
          e instanceof ErrorApi && e.status === 400 && e.codigo
            ? e.codigo
            : "No se pudieron cargar los tiempos de entrega.",
        ),
      );
  };

  useEffect(() => {
    setCargando(true);
    setErrCarga(null);
    Promise.all([
      cargarTiempos(),
      api
        .reporteRepartidores()
        .then(setRanking)
        .catch(() => {}),
      api
        .listarPedidosAdmin({ pageSize: 20 })
        .then((r) => setPedidos(r.items ?? []))
        .catch((e: unknown) => {
          const msg = e instanceof Error ? e.message : String(e);
          setErrCarga((prev) => (prev ? prev : `Historial: ${msg}`));
        }),
      api
        .reportePiloto()
        .then(setPiloto)
        .catch(() => {}),
      cargarAuditoria(),
      api
        .eventosAuditoria()
        .then(setEventos)
        .catch(() => {}),
    ]).finally(() => setCargando(false));
  }, []);

  // Aplica el período a los indicadores y al log de auditoría
  const aplicarPeriodo = (d?: string, h?: string) => {
    void cargarTiempos(d, h);
    if (!(d && h && d > h)) {
      void cargarAuditoria({ desde: d, hasta: h, usuario: audUsuario, evento: audEvento });
    }
  };

  const fmtLima = (ts: string | null | undefined) =>
    ts
      ? new Date(ts).toLocaleString("es-PE", {
          timeZone: "America/Lima",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
  const fmtDia = (d?: string) => (d ? d.split("-").reverse().join("/") : "");

  // Exportar a Excel (HU026): indicadores del período mostrado + detalle de cada entrega
  async function exportarExcel() {
    setExportando(true);
    setErrExportar(null);
    try {
      const entregas = await api.reporteEntregas(periodo);
      const textoPeriodo =
        periodo.desde || periodo.hasta
          ? `${fmtDia(periodo.desde) || "inicio"} al ${fmtDia(periodo.hasta) || "hoy"} (hora de Lima)`
          : "Todo el historial";
      descargarXlsx(`reporte-tiempos_${periodo.desde ?? "inicio"}_${periodo.hasta ?? "hoy"}.xlsx`, [
        {
          nombre: "Resumen",
          anchos: [28, 40],
          negritas: [0, 3],
          filas: [
            ["Reporte de tiempos de entrega — Ala K' Rico GO"],
            ["Período", textoPeriodo],
            ["Generado", fmtLima(new Date().toISOString())],
            ["Indicador", "Valor (minutos)"],
            ["Total entregas", tiempos?.total ?? 0],
            ["Promedio", tiempos?.promedio ?? null],
            ["Mínimo", tiempos?.minimo ?? null],
            ["Máximo", tiempos?.maximo ?? null],
            ["Desviación estándar", tiempos?.desviacion ?? null],
          ],
        },
        {
          nombre: "Entregas",
          anchos: [12, 26, 26, 44, 10, 18, 18, 18, 14],
          negritas: [0],
          filas: [
            [
              "Pedido",
              "Cliente",
              "Repartidor",
              "Dirección",
              "Total (S/)",
              "Creación",
              "Asignación",
              "Entrega",
              "Tiempo (min)",
            ],
            ...entregas.map((e) => [
              `AKA-${String(e.Id_Pedido).padStart(4, "0")}`,
              e.Cliente || "—",
              e.Repartidor || "—",
              e.Direccion_Destino,
              e.Total ?? null,
              fmtLima(e.Creacion_Pedido),
              fmtLima(e.Asignacion_Pedido),
              fmtLima(e.Entrega_Pedido),
              e.Minutos,
            ]),
          ],
        },
      ]);
    } catch {
      setErrExportar("No se pudo generar el Excel. Intenta de nuevo.");
    } finally {
      setExportando(false);
    }
  }

  // Referencia histórica (no depende del filtro de fechas): la entrega el servidor
  const promGlobal = ranking[0]?.promedio_general ?? 0;

  // Filas derivadas (se comparten entre la vista de cards móvil y la tabla desktop)
  const filasRanking = ranking.map((r, i) => ({
    r,
    pos: i + 1,
    bajDesempeno: promGlobal > 0 && r.avg_minutos != null && r.avg_minutos > promGlobal * 1.3,
  }));
  const filasHistorial = pedidos.slice(0, 20).map((p) => ({
    p,
    tpe:
      p.Entrega_Pedido && p.Creacion_Pedido
        ? Math.round(
            (new Date(p.Entrega_Pedido).getTime() - new Date(p.Creacion_Pedido).getTime()) / 60000,
          )
        : null,
    repNombre: p.Nombre_Repartidor
      ? `${p.Nombre_Repartidor} ${p.Apellido_Repartidor ?? ""}`.trim()
      : null,
    fecha: new Date(p.Creacion_Pedido).toLocaleDateString("es-PE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
  }));
  const fmtTimestamp = (ts: string) =>
    new Date(ts).toLocaleString("es-PE", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

  const EVENTO_COLOR: Record<string, string> = {
    login_exitoso: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    login_fallido: "bg-destructive/10 text-destructive",
    token_invalido: "bg-destructive/10 text-destructive",
    acceso_sin_token: "bg-destructive/10 text-destructive",
    repartidor_creado: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
    pedido_creado: "bg-accent/10 text-accent",
    config_aco_actualizada: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Reportes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Estadísticas en tiempo real desde SQL Server.
        </p>
      </div>

      {cargando && (
        <div
          className="flex items-center gap-2 text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando datos…
        </div>
      )}

      {errCarga && !cargando && (
        <p
          role="alert"
          className="break-words rounded-md bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          Error al cargar datos: {errCarga}
        </p>
      )}

      {/* ── Filtro de fechas: 2 columnas en móvil, fila en sm+ ─────────────── */}
      <div className="grid grid-cols-2 items-end gap-3 rounded-xl border border-border bg-card p-4 sm:flex sm:flex-wrap sm:gap-4">
        <label className="min-w-0 space-y-1 text-sm">
          <span className="block text-muted-foreground">Desde</span>
          <input
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="block min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 sm:min-h-10 sm:w-auto"
          />
        </label>
        <label className="min-w-0 space-y-1 text-sm">
          <span className="block text-muted-foreground">Hasta</span>
          <input
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            className="block min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 sm:min-h-10 sm:w-auto"
          />
        </label>
        <button
          type="button"
          onClick={() => aplicarPeriodo(desde || undefined, hasta || undefined)}
          className={`rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-1 ${desde || hasta ? "" : "col-span-2"}`}
        >
          Aplicar filtro
        </button>
        {errFiltro && (
          <p role="alert" className="col-span-2 text-sm text-destructive sm:basis-full">
            {errFiltro}
          </p>
        )}
        {(desde || hasta) && (
          <button
            type="button"
            onClick={() => {
              setDesde("");
              setHasta("");
              aplicarPeriodo();
            }}
            className="rounded-md border border-border px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:border-transparent"
          >
            Limpiar
          </button>
        )}
      </div>

      {/* ── Tiempos de entrega (HU026) ─────────────────────────────────────── */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Tiempos de entrega (entregas completadas)</h2>
          <button
            type="button"
            onClick={exportarExcel}
            disabled={exportando || !tiempos}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium transition hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-10"
          >
            {exportando ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            Exportar a Excel
          </button>
        </div>
        {errExportar && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {errExportar}
          </p>
        )}
        {!tiempos || tiempos.total === 0 ? (
          <p className="text-sm text-muted-foreground">
            Sin entregas completadas en el período seleccionado.
          </p>
        ) : (
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: "Total entregas", val: tiempos.total, color: "" },
              { label: "Promedio", val: fmtMin(tiempos.promedio), color: "text-accent" },
              { label: "Mínimo", val: fmtMin(tiempos.minimo), color: "text-emerald-600" },
              { label: "Máximo", val: fmtMin(tiempos.maximo), color: "text-primary" },
              {
                label: "Desv. estándar",
                val: tiempos.desviacion != null ? fmtMin(tiempos.desviacion) : "—",
                color: "",
              },
            ].map((c) => (
              <div
                key={c.label}
                className="min-w-0 rounded-xl border border-border bg-muted/30 p-3 text-center sm:p-4"
              >
                <p className="break-words text-[11px] uppercase tracking-wide text-muted-foreground sm:text-xs">
                  {c.label}
                </p>
                <p
                  className={`mt-1 break-words text-xl font-bold tabular-nums sm:text-2xl ${c.color}`}
                >
                  {c.val}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Comparativa FIFO vs ACO (tesis) ───────────────────────────────── */}
      {piloto && (
        <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 className="mb-1 text-base font-semibold">Comparativa piloto — FIFO vs ACO</h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Ambas fases calculadas desde los pedidos entregados · FIFO: despacho manual (AS-IS) ·
            ACO: con ACO-DeliRoute
            {piloto.inicio_aco
              ? ` desde el ${piloto.inicio_aco.split("-").reverse().join("/")}`
              : ""}
          </p>

          {/* Tarjetas FIFO / ACO */}
          <div className="grid gap-4 sm:grid-cols-2">
            {([piloto.fifo, piloto.aco] as const).map((f) => (
              <div
                key={f.fase}
                className={`min-w-0 rounded-xl border p-4 sm:p-5 ${f.fase === "ACO" ? "border-accent/40 bg-accent/5" : "border-border bg-muted/20"}`}
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span
                      className={`rounded-md px-2.5 py-0.5 text-sm font-bold ${f.fase === "ACO" ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground"}`}
                    >
                      {f.fase}
                    </span>
                    <p className="mt-1.5 text-xs text-muted-foreground">{f.descripcion}</p>
                  </div>
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                    {f.n} pedidos
                  </span>
                </div>
                <div className="space-y-2 text-sm tabular-nums [&>div]:gap-3">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">TPE promedio</span>
                    <span className="font-bold">
                      {f.tpe_promedio != null ? fmtMin(f.tpe_promedio) : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">TPE mínimo</span>
                    <span>{f.tpe_min != null ? fmtMin(f.tpe_min) : "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">TPE máximo</span>
                    <span>{f.tpe_max != null ? fmtMin(f.tpe_max) : "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Entregas ≤ 45 min</span>
                    <span
                      className={`font-semibold ${(f.pct_45min ?? 0) >= 50 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}
                    >
                      {f.pct_45min != null ? `${f.pct_45min}%` : "—"}
                    </span>
                  </div>
                  {f.pedidos_por_ruta != null && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Pedidos por ruta</span>
                      <span>{f.pedidos_por_ruta}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Resumen de mejora */}
          {piloto.mejora && (
            <div className="mt-4 grid gap-3 tabular-nums sm:grid-cols-3 rounded-xl bg-accent/5 border border-accent/20 p-4">
              <div className="text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">
                  Reducción TPE
                </p>
                <p className="mt-0.5 text-2xl font-bold text-accent">
                  −{piloto.mejora.reduccion_min} min
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">
                  Mejora relativa
                </p>
                <p className="mt-0.5 text-2xl font-bold text-accent">
                  −{piloto.mejora.reduccion_pct}%
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wide">
                  Más entregas ≤ 45 min
                </p>
                <p className="mt-0.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                  +{piloto.mejora.mejora_pct_45}pp
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Análisis de retrasos (HU029) ───────────────────────────────────── */}
      <AnalisisRetrasos />

      {/* ── Ranking repartidores (HU027) ──────────────────────────────────── */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-4 text-base font-semibold">Desempeño de repartidores</h2>

        {ranking.length === 0 && !cargando && <VacioLista>Sin datos de repartidores.</VacioLista>}

        {/* Mobile: cards */}
        {filasRanking.length > 0 && (
          <ul className="space-y-2 sm:hidden">
            {filasRanking.map(({ r, pos, bajDesempeno }) => (
              <CardMovil key={r.Id_Usuario}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium">
                      <span className="mr-1.5 font-mono text-xs text-muted-foreground">#{pos}</span>
                      {r.Nombre}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">ID #{r.Id_Usuario}</p>
                  </div>
                  <BadgeDesempeno bajo={bajDesempeno} />
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 tabular-nums">
                  <DatoCard etiqueta="Asignados">{r.total_pedidos}</DatoCard>
                  <DatoCard etiqueta="Entregados">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {r.entregados}
                    </span>
                  </DatoCard>
                  <DatoCard etiqueta="TPE prom.">
                    {r.avg_minutos != null ? (
                      <span className={bajDesempeno ? "font-semibold text-destructive" : ""}>
                        {fmtMin(r.avg_minutos)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </DatoCard>
                </dl>
              </CardMovil>
            ))}
          </ul>
        )}

        {/* sm+: tabla (scroll interno controlado si no entra) */}
        {filasRanking.length > 0 && (
          <div className="hidden overflow-x-auto rounded-lg border border-border sm:block">
            <table className="w-full min-w-[540px] text-sm">
              <thead className="bg-secondary text-secondary-foreground">
                <tr className="text-left">
                  <Encabezado>#</Encabezado>
                  <Encabezado>Repartidor</Encabezado>
                  <Encabezado>Total asignados</Encabezado>
                  <Encabezado>Entregados</Encabezado>
                  <Encabezado>TPE promedio</Encabezado>
                  <Encabezado>Alerta</Encabezado>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {filasRanking.map(({ r, pos, bajDesempeno }) => (
                  <tr key={r.Id_Usuario} className="border-t border-border">
                    <Celda className="font-mono text-xs text-muted-foreground">#{pos}</Celda>
                    <Celda>
                      <div className="font-medium">{r.Nombre}</div>
                      <div className="text-xs text-muted-foreground font-mono">
                        ID #{r.Id_Usuario}
                      </div>
                    </Celda>
                    <Celda>{r.total_pedidos}</Celda>
                    <Celda>
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        {r.entregados}
                      </span>
                    </Celda>
                    <Celda>
                      {r.avg_minutos != null ? (
                        <span className={bajDesempeno ? "text-destructive font-semibold" : ""}>
                          {fmtMin(r.avg_minutos)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </Celda>
                    <Celda>
                      <BadgeDesempeno bajo={bajDesempeno} />
                    </Celda>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Historial de pedidos (HU028) ──────────────────────────────────── */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-4 text-base font-semibold">Historial de pedidos (últimos 20)</h2>

        {pedidos.length === 0 && !cargando && <VacioLista>Sin pedidos registrados.</VacioLista>}

        {/* Mobile: cards */}
        {filasHistorial.length > 0 && (
          <ul className="space-y-2 sm:hidden">
            {filasHistorial.map(({ p, tpe, repNombre, fecha }) => (
              <CardMovil key={p.Id_Pedido}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium">
                      {p.Nombre_Cliente} {p.Apellido_Cliente}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      #{p.Id_Pedido} · {fecha}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${ESTADO_COLOR[p.Estado] ?? ""}`}
                  >
                    {ESTADO_PEDIDO[p.Estado] ?? p.Estado}
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2">
                  <DatoCard etiqueta="Repartidor">
                    {repNombre ?? <span className="text-muted-foreground">—</span>}
                  </DatoCard>
                  <DatoCard etiqueta="TPE">
                    {tpe != null ? fmtMin(tpe) : <span className="text-muted-foreground">—</span>}
                  </DatoCard>
                </dl>
              </CardMovil>
            ))}
          </ul>
        )}

        {/* sm+: tabla */}
        {filasHistorial.length > 0 && (
          <div className="hidden overflow-x-auto rounded-lg border border-border sm:block">
            <table className="w-full min-w-[480px] text-sm">
              <thead className="bg-secondary text-secondary-foreground">
                <tr className="text-left">
                  <Encabezado>#</Encabezado>
                  <Encabezado>Cliente</Encabezado>
                  <Encabezado>Repartidor</Encabezado>
                  <Encabezado>Estado</Encabezado>
                  <Encabezado>TPE</Encabezado>
                  <Encabezado>Fecha</Encabezado>
                </tr>
              </thead>
              <tbody>
                {filasHistorial.map(({ p, tpe, repNombre, fecha }) => (
                  <tr key={p.Id_Pedido} className="border-t border-border">
                    <Celda className="font-mono text-xs text-muted-foreground">
                      #{p.Id_Pedido}
                    </Celda>
                    <Celda>
                      {p.Nombre_Cliente} {p.Apellido_Cliente}
                    </Celda>
                    <Celda>{repNombre ?? <span className="text-muted-foreground">—</span>}</Celda>
                    <Celda>
                      <span
                        className={`whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${ESTADO_COLOR[p.Estado] ?? ""}`}
                      >
                        {ESTADO_PEDIDO[p.Estado] ?? p.Estado}
                      </span>
                    </Celda>
                    <Celda className="tabular-nums">
                      {tpe != null ? fmtMin(tpe) : <span className="text-muted-foreground">—</span>}
                    </Celda>
                    <Celda className="text-xs text-muted-foreground whitespace-nowrap">
                      {fecha}
                    </Celda>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Log de auditoría (HU019) ──────────────────────────────────────── */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
        <h2 className="mb-1 text-base font-semibold">Log de auditoría (últimos 50 eventos)</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          Período:{" "}
          {periodo.desde || periodo.hasta
            ? `${fmtDia(periodo.desde) || "inicio"} al ${fmtDia(periodo.hasta) || "hoy"}`
            : "todo el historial"}{" "}
          (usa el filtro de fechas de arriba)
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void cargarAuditoria({ ...periodo, usuario: audUsuario, evento: audEvento });
          }}
          className="mb-4 grid grid-cols-1 items-end gap-3 sm:flex sm:flex-wrap"
        >
          <label className="min-w-0 space-y-1 text-sm sm:w-64">
            <span className="block text-muted-foreground">Usuario</span>
            <input
              type="search"
              value={audUsuario}
              maxLength={100}
              onChange={(e) => setAudUsuario(e.target.value)}
              placeholder="Nombre o correo"
              className={clsInput}
            />
          </label>
          <label className="min-w-0 space-y-1 text-sm sm:w-56">
            <span className="block text-muted-foreground">Tipo de acción</span>
            <select
              value={audEvento}
              onChange={(e) => setAudEvento(e.target.value)}
              className={clsInput}
            >
              <option value="">Todas</option>
              {eventos.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={cargandoAud}
            className={`min-h-11 sm:min-h-10 ${clsBtnAccent}`}
          >
            {cargandoAud ? "Filtrando…" : "Filtrar"}
          </button>
          {(audUsuario || audEvento) && (
            <button
              type="button"
              onClick={() => {
                setAudUsuario("");
                setAudEvento("");
                void cargarAuditoria(periodo);
              }}
              className="min-h-11 rounded-md px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-10"
            >
              Limpiar
            </button>
          )}
        </form>

        {errAud && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {errAud}
          </p>
        )}

        {auditoria.length === 0 && !cargando && !cargandoAud && !errAud && (
          <VacioLista>Sin eventos para los filtros seleccionados.</VacioLista>
        )}

        {/* Mobile / tablet: lista compacta (detalle completo, sin truncar) */}
        {auditoria.length > 0 && (
          <ul className="space-y-2 md:hidden">
            {auditoria.map((a) => (
              <CardMovil key={a.Id_Log}>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <span
                    className={`break-all rounded px-1.5 py-0.5 text-xs font-medium ${EVENTO_COLOR[a.Evento] ?? "bg-muted text-muted-foreground"}`}
                  >
                    {a.Evento}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {fmtTimestamp(a.Timestamp)}
                  </span>
                </div>
                <p className="mt-1.5 break-words text-sm">
                  {a.Nombre_Usuario ?? a.Email_Intento ?? (
                    <span className="text-muted-foreground">—</span>
                  )}
                </p>
                {a.Detalle && (
                  <p className="mt-0.5 break-words text-xs text-muted-foreground">{a.Detalle}</p>
                )}
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  IP: {a.IP ?? "—"}
                </p>
              </CardMovil>
            ))}
          </ul>
        )}

        {/* md+: tabla (detalle truncado con title para ver completo) */}
        {auditoria.length > 0 && (
          <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-secondary text-secondary-foreground">
                <tr className="text-left">
                  <Encabezado>Timestamp</Encabezado>
                  <Encabezado>Usuario</Encabezado>
                  <Encabezado>Evento</Encabezado>
                  <Encabezado>Detalle</Encabezado>
                  <Encabezado>IP</Encabezado>
                </tr>
              </thead>
              <tbody>
                {auditoria.map((a) => (
                  <tr key={a.Id_Log} className="border-t border-border">
                    <Celda className="text-xs text-muted-foreground whitespace-nowrap">
                      {fmtTimestamp(a.Timestamp)}
                    </Celda>
                    <Celda className="text-xs break-words">
                      {a.Nombre_Usuario ?? a.Email_Intento ?? (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </Celda>
                    <Celda>
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-medium ${EVENTO_COLOR[a.Evento] ?? "bg-muted text-muted-foreground"}`}
                      >
                        {a.Evento}
                      </span>
                    </Celda>
                    <Celda className="max-w-xs text-xs text-muted-foreground truncate">
                      <span title={a.Detalle ?? undefined}>{a.Detalle ?? "—"}</span>
                    </Celda>
                    <Celda className="font-mono text-xs text-muted-foreground">{a.IP ?? "—"}</Celda>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECCIÓN: CONFIGURACIÓN ACO (HU025)
// ═══════════════════════════════════════════════════════════════════════════════

const ACO_RANGOS: Record<
  keyof AcoConfig,
  { min: number; max: number; step: number; label: string }
> = {
  alfa: { min: 0.5, max: 5, step: 0.1, label: "Alfa (α) — Peso de feromonas" },
  beta: { min: 0.5, max: 5, step: 0.1, label: "Beta (β) — Peso heurístico" },
  rho: { min: 0.01, max: 0.9, step: 0.01, label: "Rho (ρ) — Tasa de evaporación" },
  Q: { min: 0.1, max: 10, step: 0.1, label: "Q — Constante de feromona" },
  numAnts: { min: 5, max: 100, step: 1, label: "Número de hormigas" },
  iterations: { min: 10, max: 200, step: 5, label: "Iteraciones" },
  elite: { min: 0, max: 10, step: 1, label: "Refuerzo élite" },
  tauMin: { min: 0.001, max: 0.5, step: 0.001, label: "Tau mínimo (piso de feromona)" },
};

const ACO_AYUDA: Record<
  keyof AcoConfig,
  { icono: string; desc: string; subir: string; bajar: string }
> = {
  alfa: {
    icono: "🐜",
    desc: "Qué tanto influye el historial de rutas exitosas al elegir el camino. Valores altos hacen que el algoritmo confíe más en la experiencia acumulada.",
    subir: "Sigue más rutas ya probadas y exitosas.",
    bajar: "Explora más caminos nuevos y menos conocidos.",
  },
  beta: {
    icono: "📍",
    desc: "Qué tanto importa la distancia directa al destino. Valores altos priorizan ir siempre hacia el punto más cercano.",
    subir: "Favorece las rutas más cortas en distancia.",
    bajar: "Permite rodeos si el historial indica que son mejores.",
  },
  rho: {
    icono: "💨",
    desc: "Qué tan rápido se 'olvidan' las rutas malas con el tiempo (evaporación). Controla el equilibrio entre explorar y explotar.",
    subir: "Olvida rápido, explora más rutas distintas.",
    bajar: "Recuerda más rutas pasadas, converge más rápido.",
  },
  Q: {
    icono: "⚗️",
    desc: 'Cuánta señal deja una hormiga al completar una buena ruta. Es el "premio" que se deposita en el camino elegido.',
    subir: "Refuerza más las rutas buenas encontradas.",
    bajar: "Refuerzo más suave, decisiones más equilibradas.",
  },
  numAnts: {
    icono: "🔢",
    desc: "Cuántas rutas distintas se prueban al mismo tiempo en cada ciclo de búsqueda. Más hormigas = más opciones evaluadas.",
    subir: "Más variedad y precisión, pero el cálculo tarda más.",
    bajar: "Más rápido, pero puede pasar por alto buenas rutas.",
  },
  iterations: {
    icono: "🔄",
    desc: "Cuántas veces repite el proceso completo antes de entregar el resultado final. Es el límite de tiempo de búsqueda.",
    subir: "Más tiempo de cálculo, mejor calidad de ruta.",
    bajar: "Resultado más rápido, posiblemente menos óptimo.",
  },
  elite: {
    icono: "⭐",
    desc: "Cuánto refuerzo extra recibe la mejor ruta encontrada hasta el momento. Útil para consolidar soluciones buenas. 0 = desactivado.",
    subir: "La mejor ruta acumula señal más fuerte y se impone.",
    bajar: "Todas las rutas compiten en igualdad de condiciones.",
  },
  tauMin: {
    icono: "📊",
    desc: "Nivel mínimo de señal que mantiene cualquier ruta, aunque nunca haya sido usada. Evita que el algoritmo se quede atascado.",
    subir: "Garantiza exploración de rutas poco usadas.",
    bajar: "Las rutas malas casi desaparecen del mapa.",
  },
};

function GuiaACO({ activo }: { activo: keyof AcoConfig | null }) {
  return (
    // Solo sticky en lg (2 columnas); top-32 deja libre el header+tabs sticky
    <div className="rounded-xl border border-border bg-card overflow-hidden lg:sticky lg:top-32">
      <div className="border-b border-border bg-muted/40 px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Guía de parámetros
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Haz clic en un campo para ver su explicación resaltada.
        </p>
      </div>
      <div className="divide-y divide-border">
        {(Object.keys(ACO_AYUDA) as (keyof AcoConfig)[]).map((campo) => {
          const ayuda = ACO_AYUDA[campo];
          const rango = ACO_RANGOS[campo];
          const esActivo = activo === campo;
          return (
            <div
              key={campo}
              className={`px-4 py-3 transition-colors ${
                esActivo
                  ? "bg-accent/8 border-l-2 border-l-accent"
                  : "border-l-2 border-l-transparent"
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-base leading-none">{ayuda.icono}</span>
                <span
                  className={`text-xs font-semibold ${esActivo ? "text-accent" : "text-foreground"}`}
                >
                  {rango.label}
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed mb-2">{ayuda.desc}</p>
              <div className="flex flex-col gap-1">
                <span className="text-xs">
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    ↑ Subir:{" "}
                  </span>
                  <span className="text-muted-foreground">{ayuda.subir}</span>
                </span>
                <span className="text-xs">
                  <span className="font-medium text-amber-600 dark:text-amber-400">↓ Bajar: </span>
                  <span className="text-muted-foreground">{ayuda.bajar}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Mi negocio (HU nueva — pymes): ubicación del local (origen de todas las rutas
 * ACO), dirección, nombre y radio de cobertura. Solo el administrador; el
 * backend valida y audita (PUT /api/config/negocio).
 */
function ConfigNegocio() {
  const negocio = useNegocio();
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({ nombre: "", direccion: "", radioKm: "", telefono: "" });
  const [coords, setCoords] = useState<[number, number] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [guardando, setGuardando] = useState(false);

  function abrir() {
    setForm({
      nombre: negocio.nombre,
      direccion: negocio.direccion,
      radioKm: String(negocio.radioKm),
      telefono: negocio.telefono ?? "",
    });
    setCoords(negocio.coords);
    setError(null);
    setOk(false);
    setEditando(true);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!coords) return setError("Fija la ubicación del local en el mapa.");
    const radio = Number(form.radioKm.replace(",", "."));
    if (!Number.isFinite(radio) || radio <= 0 || radio > 50)
      return setError("El radio debe estar entre 0,1 y 50 km.");
    setGuardando(true);
    setError(null);
    try {
      const r = await api.guardarNegocio({
        nombre: form.nombre.trim(),
        direccion: form.direccion.trim(),
        lat: coords[0],
        lng: coords[1],
        radioKm: radio,
        telefono: form.telefono.trim() || null,
      });
      qc.setQueryData(CLAVE_NEGOCIO, r.negocio);
      setOk(true);
      setEditando(false);
    } catch (err) {
      setError(err instanceof ErrorApi ? err.codigo : "No se pudo guardar. Revisa tu conexión.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section aria-labelledby="titulo-negocio" className="space-y-3">
      <div>
        <h1 id="titulo-negocio" className="text-xl font-semibold sm:text-2xl">
          Mi negocio
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ubicación del local desde donde salen los pedidos: es el origen de las rutas ACO y el
          centro de la zona de cobertura.
        </p>
      </div>
      {ok && (
        <p role="status" className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">
          Configuración guardada. Los nuevos pedidos y rutas usarán esta ubicación.
        </p>
      )}
      {!editando ? (
        <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Nombre del local</dt>
              <dd className="font-medium">{negocio.nombre}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Radio de cobertura</dt>
              <dd className="font-medium">{negocio.radioKm} km</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Teléfono del local</dt>
              <dd className="font-medium">
                {negocio.telefono ?? (
                  <span className="text-destructive">
                    Sin teléfono: el botón «Llamar al restaurante» no se muestra
                  </span>
                )}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Dirección</dt>
              <dd className="font-medium">{negocio.direccion}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Coordenadas</dt>
              <dd className="font-mono text-xs">
                {negocio.lat.toFixed(6)}, {negocio.lng.toFixed(6)}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={abrir}
            className="mt-4 inline-flex h-11 items-center rounded-md bg-accent px-4 text-sm font-semibold text-accent-foreground hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Editar ubicación del local
          </button>
        </div>
      ) : (
        <form
          onSubmit={guardar}
          className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo label="Nombre del local">
              <input
                required
                minLength={2}
                maxLength={100}
                value={form.nombre}
                onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                className={clsInput}
              />
            </Campo>
            <Campo label="Radio de cobertura (km)">
              <input
                required
                inputMode="decimal"
                value={form.radioKm}
                onChange={(e) => setForm({ ...form, radioKm: e.target.value })}
                className={clsInput}
              />
            </Campo>
            <Campo label="Teléfono del local (para «Llamar al restaurante»)">
              <input
                type="tel"
                inputMode="tel"
                maxLength={20}
                placeholder="987 654 321"
                value={form.telefono}
                onChange={(e) => setForm({ ...form, telefono: e.target.value })}
                className={clsInput}
              />
            </Campo>
            <Campo label="Dirección del local (agrega la numeración si no aparece)" completo>
              <input
                placeholder="Jr. Requena 123, Breña"
                required
                minLength={5}
                maxLength={300}
                value={form.direccion}
                onChange={(e) => setForm({ ...form, direccion: e.target.value })}
                className={clsInput}
              />
            </Campo>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Mueve el pin hasta la puerta del local</p>
            <MapaSelectorUbicacion
              sinCobertura
              coordsIniciales={negocio.coords}
              altura={300}
              onSeleccion={(c, dir) => {
                setCoords(c);
                // Al mover el pin, la dirección se actualiza; luego se puede completar a mano
                if (dir) setForm((f) => ({ ...f, direccion: dir.slice(0, 300) }));
              }}
            />
            {coords && (
              <p className="font-mono text-xs text-muted-foreground">
                {coords[0].toFixed(6)}, {coords[1].toFixed(6)}
              </p>
            )}
          </div>
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Los pedidos ya creados conservan su origen. Las rutas que los repartidores ya generaron
            se actualizan cuando vuelvan a calcularlas.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="submit"
              disabled={guardando}
              className="inline-flex h-11 items-center justify-center rounded-md bg-accent px-4 text-sm font-semibold text-accent-foreground disabled:opacity-50"
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
            <button
              type="button"
              onClick={() => setEditando(false)}
              className="inline-flex h-11 items-center justify-center rounded-md border border-border px-4 text-sm"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function SeccionConfiguracion() {
  const acoConfig = useStore((s) => s.acoConfig);
  const [local, setLocal] = useState<AcoConfig>({ ...acoConfig });
  const [guardada, setGuardada] = useState<AcoConfig>({ ...acoConfig });
  const [errores, setErrores] = useState<Partial<Record<keyof AcoConfig, string>>>({});
  const [guardado, setGuardado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [errorApi, setErrorApi] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [campoActivo, setCampoActivo] = useState<keyof AcoConfig | null>(null);
  const [guiaVisible, setGuiaVisible] = useState(false);

  useEffect(() => {
    api
      .obtenerAcoConfig()
      .then((cfg) => {
        setLocal(cfg);
        setGuardada(cfg);
        store.updateAcoConfig(cfg);
      })
      .catch(() => {})
      .finally(() => setCargando(false));
  }, []);

  function handleChange(campo: keyof AcoConfig, val: string) {
    const num = parseFloat(val);
    setLocal((prev) => ({ ...prev, [campo]: isNaN(num) ? prev[campo] : num }));
    setErrores((prev) => {
      const copia = { ...prev };
      delete copia[campo];
      return copia;
    });
    setGuardado(false);
    setErrorApi(null);
  }

  function validar(): boolean {
    const nuevosErrores: Partial<Record<keyof AcoConfig, string>> = {};
    (Object.keys(ACO_RANGOS) as (keyof AcoConfig)[]).forEach((k) => {
      const rango = ACO_RANGOS[k];
      if (local[k] < rango.min || local[k] > rango.max) {
        nuevosErrores[k] = `Debe estar entre ${rango.min} y ${rango.max}.`;
      }
    });
    setErrores(nuevosErrores);
    return Object.keys(nuevosErrores).length === 0;
  }

  async function handleGuardar(e: FormEvent) {
    e.preventDefault();
    if (!validar()) return;
    setGuardando(true);
    setErrorApi(null);
    try {
      await api.guardarAcoConfig(local);
      setGuardada({ ...local });
      store.updateAcoConfig(local);
      setGuardado(true);
      setTimeout(() => setGuardado(false), 3000);
    } catch (err) {
      setErrorApi(
        err instanceof ErrorApi && err.status === 400 && err.codigo
          ? err.codigo
          : "No se pudo guardar en el servidor.",
      );
    }
    setGuardando(false);
  }

  function handleReset() {
    setLocal({ ...guardada });
    setErrores({});
    setGuardado(false);
    setErrorApi(null);
  }

  return (
    <div className="space-y-8">
      <ConfigNegocio />
      <div>
        <h1 className="text-xl font-semibold sm:text-2xl">Configuración ACO</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ajusta los parámetros del algoritmo de optimización de rutas (Ant Colony Optimization).
        </p>
      </div>

      {cargando ? (
        <div
          role="status"
          className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card p-6 text-center text-muted-foreground sm:flex-row sm:p-10"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span className="text-sm">Cargando configuración desde el servidor…</span>
        </div>
      ) : (
        <div
          className={`grid min-w-0 gap-6 items-start ${guiaVisible ? "lg:grid-cols-[minmax(0,1fr)_290px]" : ""}`}
        >
          {/* ── Formulario ── */}
          <form
            onSubmit={handleGuardar}
            className="min-w-0 rounded-xl border border-border bg-card p-4 space-y-6 sm:p-6"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                Haz clic en un campo para ver su descripción.
              </p>
              <button
                type="button"
                onClick={() => setGuiaVisible((v) => !v)}
                aria-expanded={guiaVisible}
                className="w-full shrink-0 rounded-md border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
              >
                {guiaVisible ? "Ocultar guía" : "Ver guía de parámetros"}
              </button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 sm:gap-6">
              {(Object.keys(ACO_RANGOS) as (keyof AcoConfig)[]).map((campo) => {
                const rango = ACO_RANGOS[campo];
                const porcentaje = ((local[campo] - rango.min) / (rango.max - rango.min)) * 100;
                return (
                  <div
                    key={campo}
                    className={`min-w-0 rounded-lg border p-4 space-y-3 cursor-pointer transition-colors ${
                      campoActivo === campo
                        ? "border-accent bg-accent/5"
                        : "border-border hover:border-accent/40"
                    }`}
                    onClick={() => setCampoActivo(campo)}
                  >
                    {/* Encabezado: label + valor actual */}
                    <div className="flex items-center justify-between gap-2">
                      <span
                        id={`aco-label-${campo}`}
                        className="min-w-0 break-words text-sm font-medium leading-tight"
                      >
                        {ACO_AYUDA[campo]?.icono} {rango.label}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <input
                          type="number"
                          inputMode="decimal"
                          step={rango.step}
                          min={rango.min}
                          max={rango.max}
                          value={local[campo]}
                          onChange={(e) => handleChange(campo, e.target.value)}
                          onFocus={() => setCampoActivo(campo)}
                          aria-labelledby={`aco-label-${campo}`}
                          aria-invalid={errores[campo] ? true : undefined}
                          aria-describedby={errores[campo] ? `aco-error-${campo}` : undefined}
                          className={`min-h-10 w-24 rounded-md border px-2 py-1 text-right text-sm font-semibold tabular-nums bg-background focus:outline-none focus:ring-2 focus:ring-ring sm:min-h-0 sm:w-20 ${
                            errores[campo]
                              ? "border-destructive text-destructive"
                              : "border-border text-accent"
                          }`}
                        />
                      </div>
                    </div>

                    {/* Slider */}
                    <div className="relative">
                      <input
                        type="range"
                        min={rango.min}
                        max={rango.max}
                        step={rango.step}
                        value={local[campo]}
                        onChange={(e) => handleChange(campo, e.target.value)}
                        onFocus={() => setCampoActivo(campo)}
                        aria-labelledby={`aco-label-${campo}`}
                        className="w-full h-2 rounded-full appearance-none cursor-pointer bg-border accent-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1"
                        style={{
                          background: `linear-gradient(to right, var(--accent) ${porcentaje}%, var(--border) ${porcentaje}%)`,
                        }}
                      />
                      <div className="flex justify-between mt-1">
                        <span className="text-[10px] text-muted-foreground">{rango.min}</span>
                        <span className="text-[10px] text-muted-foreground">{rango.max}</span>
                      </div>
                    </div>

                    {errores[campo] && (
                      <p
                        id={`aco-error-${campo}`}
                        role="alert"
                        className="text-xs text-destructive"
                      >
                        {errores[campo]}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {errorApi && <MensajeError>{errorApi}</MensajeError>}

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              {guardado && (
                <span
                  role="status"
                  className="text-sm font-medium text-emerald-600 dark:text-emerald-400"
                >
                  ✓ Guardado. Se aplica en el próximo cálculo ACO.
                </span>
              )}
              <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row sm:gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  className={`${clsBtnSecundario} w-full sm:w-auto`}
                >
                  Restaurar
                </button>
                <button
                  type="submit"
                  disabled={guardando}
                  className={`${clsBtnAccent} inline-flex w-full items-center justify-center gap-2 disabled:opacity-60 sm:w-auto`}
                >
                  {guardando ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Guardando…
                    </>
                  ) : (
                    "Guardar configuración"
                  )}
                </button>
              </div>
            </div>
          </form>

          {/* ── Guía lateral ── */}
          {guiaVisible && <GuiaACO activo={campoActivo} />}
        </div>
      )}

      {/* Valores actuales en sistema */}
      <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm sm:p-5">
        <p className="mb-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
          Valores en uso
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(ACO_RANGOS) as (keyof AcoConfig)[]).map((k) => (
            <div
              key={k}
              className="min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-center"
            >
              <p className="break-words text-xs text-muted-foreground">{k}</p>
              <p className="break-words font-semibold tabular-nums">{acoConfig[k]}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECCIÓN: PEDIDOS
// ═══════════════════════════════════════════════════════════════════════════════

type FiltroEstado = "todos" | "activos" | "completados";

function SeccionPedidos() {
  const [pedidos, setPedidos] = useState<import("@/lib/api").PedidoApi[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [repartidores, setRepartidores] = useState<import("@/lib/api").RepartidorApi[]>([]);
  const [conteoSistema, setConteoSistema] = useState<{
    activos: number;
    completados: number;
    total: number;
  }>({ activos: 0, completados: 0, total: 0 });
  const [cargando, setCargando] = useState(true);
  const [sortBy, setSortBy] = useState<"id" | "fecha" | "estado">("fecha");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [errCarga, setErrCarga] = useState<string | null>(null);
  const [errAccion, setErrAccion] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [copiado, setCopiado] = useState<number | null>(null);
  const [recorridoDe, setRecorridoDe] = useState<import("@/lib/api").PedidoApi | null>(null);
  const [filtro, setFiltro] = useState<FiltroEstado>("todos");
  const [confirm, setConfirm] = useState<{
    mensaje: string;
    detalle?: string;
    accion: () => void;
  } | null>(null);
  const [pageSize, setPageSize] = useState(20);

  const grupoFiltro: "activos" | "completados" | undefined =
    filtro === "activos" ? "activos" : filtro === "completados" ? "completados" : undefined;

  const cargar = (p = page, g = grupoFiltro, sb = sortBy, sd = sortDir, ps = pageSize) => {
    setCargando(true);
    setErrCarga(null);
    Promise.allSettled([
      api.listarPedidosAdmin({ page: p, pageSize: ps, grupo: g, sortBy: sb, sortDir: sd }),
      api.listarRepartidores(),
    ])
      .then(([pedRes, repRes]) => {
        if (pedRes.status === "fulfilled") {
          setPedidos(pedRes.value.items ?? []);
          setTotalItems(pedRes.value.totalItems);
          setTotalPages(pedRes.value.totalPages);
        } else {
          const msg =
            pedRes.reason instanceof Error ? pedRes.reason.message : String(pedRes.reason);
          setErrCarga(`Error al cargar pedidos: ${msg}`);
        }
        if (repRes.status === "fulfilled") {
          setRepartidores(repRes.value);
        }
      })
      .finally(() => setCargando(false));
  };

  // Carga los conteos reales del sistema (activos/completados/total) desde el dashboard
  useEffect(() => {
    api
      .dashboard()
      .then((d) => {
        const porEstado = d.porEstado ?? [];
        const activos = porEstado
          .filter((e) => ["sin_asignar", "asignado", "en_camino"].includes(e.Estado))
          .reduce((s, e) => s + e.cantidad, 0);
        const completados = porEstado
          .filter((e) => ["entregado", "cancelado"].includes(e.Estado))
          .reduce((s, e) => s + e.cantidad, 0);
        const total = porEstado.reduce((s, e) => s + e.cantidad, 0);
        setConteoSistema({ activos, completados, total });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    cargar(page, grupoFiltro, sortBy, sortDir, pageSize);
  }, [page, filtro, sortBy, sortDir, pageSize]); // eslint-disable-line react-hooks/exhaustive-deps

  async function ejecutarLimpiarAtascados() {
    try {
      const r = await api.limpiarAtascados();
      setPage(1);
      cargar(1, grupoFiltro, sortBy, sortDir, pageSize);
      // Refrescar conteos del dashboard
      api
        .dashboard()
        .then((d) => {
          const porEstado = d.porEstado ?? [];
          const activos = porEstado
            .filter((e) => ["sin_asignar", "asignado", "en_camino"].includes(e.Estado))
            .reduce((s, e) => s + e.cantidad, 0);
          const completados = porEstado
            .filter((e) => ["entregado", "cancelado"].includes(e.Estado))
            .reduce((s, e) => s + e.cantidad, 0);
          const total = porEstado.reduce((s, e) => s + e.cantidad, 0);
          setConteoSistema({ activos, completados, total });
        })
        .catch(() => {});
      alert(
        `${r.cancelados} pedido${r.cancelados !== 1 ? "s" : ""} cancelado${r.cancelados !== 1 ? "s" : ""}.`,
      );
    } catch {
      alert("Error al cancelar pedidos.");
    }
  }

  function confirmarLimpiarAtascados() {
    const activos = conteoSistema.activos;
    if (activos === 0) {
      alert("No hay pedidos activos para cancelar.");
      return;
    }
    setConfirm({
      mensaje: `¿Cancelar todos los pedidos activos (${activos})?`,
      detalle: "Esto incluye pedidos sin asignar, asignados y en camino. No se puede deshacer.",
      accion: ejecutarLimpiarAtascados,
    });
  }

  function mensajeError(e: unknown, generico: string) {
    return e instanceof ErrorApi && e.status < 500 && e.codigo ? e.codigo : generico;
  }

  async function ejecutarCambioEstado(id: number, estado: string) {
    setErrAccion(null);
    try {
      await api.cambiarEstadoPedido(id, estado);
    } catch (e) {
      setErrAccion(mensajeError(e, "No se pudo cambiar el estado del pedido."));
    }
    cargar(page);
  }

  function cambiarEstado(id: number, estadoNuevo: string, estadoActual: string) {
    const etiquetas: Record<string, string> = {
      sin_asignar: "Sin asignar",
      asignado: "Asignado",
      en_camino: "En camino",
      entregado: "Entregado",
      cancelado: "Cancelado",
    };
    setConfirm({
      mensaje: `¿Cambiar pedido AKA-${String(id).padStart(4, "0")} a "${etiquetas[estadoNuevo] ?? estadoNuevo}"?`,
      detalle: `Estado actual: ${etiquetas[estadoActual] ?? estadoActual}`,
      accion: () => ejecutarCambioEstado(id, estadoNuevo),
    });
  }

  async function ejecutarAsignacion(idPedido: number, idRepartidor: number | null) {
    setErrAccion(null);
    try {
      await api.asignarPedido(idPedido, idRepartidor);
    } catch (e) {
      setErrAccion(mensajeError(e, "No se pudo actualizar la asignación del pedido."));
    }
    cargar(page);
  }

  function asignarRepartidor(
    idPedido: number,
    idRepartidor: number | null,
    nombreRepartidor?: string,
  ) {
    const msg = idRepartidor
      ? `¿Asignar el pedido AKA-${String(idPedido).padStart(4, "0")} a ${nombreRepartidor ?? "este repartidor"}?`
      : `¿Quitar la asignación del pedido AKA-${String(idPedido).padStart(4, "0")}?`;
    setConfirm({ mensaje: msg, accion: () => ejecutarAsignacion(idPedido, idRepartidor) });
  }

  function copiarSeguimiento(id: number) {
    navigator.clipboard?.writeText(`${window.location.origin}/seguimiento/${id}`);
    setCopiado(id);
    setTimeout(() => setCopiado(null), 1500);
  }

  const repsActivos = repartidores.filter((r) => r.Activo_Usuario);

  function toggleSort(col: "id" | "fecha" | "estado") {
    if (sortBy === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
    setPage(1);
  }

  const ESTADOS_ACTIVOS = ["sin_asignar", "asignado", "en_camino"];
  const ESTADOS_COMPLETADOS = ["entregado", "cancelado"];

  // El servidor ya filtra por grupo — no re-filtramos para no ocultar filas
  const pedidosFiltrados = pedidos;

  const TABS: { key: FiltroEstado; label: string; count: number }[] = [
    { key: "activos", label: "Activos", count: conteoSistema.activos },
    { key: "completados", label: "Completados", count: conteoSistema.completados },
    { key: "todos", label: "Todos", count: conteoSistema.total },
  ];

  // Helpers de presentación compartidos por cards (móvil/tablet) y tabla (lg+)
  const fmtFechaPedido = (iso: string) => {
    const d = new Date(iso);
    return (
      d.toLocaleDateString("es-PE", { day: "2-digit", month: "short" }) +
      " " +
      d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })
    );
  };
  const nombreRepartidor = (p: import("@/lib/api").PedidoApi) =>
    p.Nombre_Repartidor ? `${p.Nombre_Repartidor} ${p.Apellido_Repartidor ?? ""}`.trim() : "—";

  // Render helpers (funciones, no componentes, para no re-montar el <select> en cada render)
  function renderSelectRepartidor(p: import("@/lib/api").PedidoApi) {
    return (
      <select
        aria-label={`Asignar repartidor para pedido ${p.Id_Pedido}`}
        value={p.Id_Repartidor ?? ""}
        onChange={(e) => {
          const rid = e.target.value ? Number(e.target.value) : null;
          const rep = repsActivos.find((r) => r.Id_Usuario === rid);
          const nombre = rep
            ? `${rep.Nombre_Usuario} ${rep.Apellido_Usuario?.split(" ")[0] ?? ""}`.trim()
            : undefined;
          asignarRepartidor(p.Id_Pedido, rid, nombre);
        }}
        className="min-h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 lg:min-h-0"
      >
        <option value="">Sin asignar</option>
        {repsActivos.map((r) => (
          <option key={r.Id_Usuario} value={r.Id_Usuario}>
            {r.Nombre_Usuario} {r.Apellido_Usuario?.split(" ")[0]}
          </option>
        ))}
      </select>
    );
  }

  function renderBadgeCompletado(estado: string) {
    return (
      <span
        className={`inline-block whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ${
          estado === "entregado"
            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
            : "bg-muted text-muted-foreground"
        }`}
      >
        {estado === "entregado" ? "Entregado" : "Cancelado"}
      </span>
    );
  }

  return (
    <>
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold sm:text-2xl">Tablero de pedidos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {cargando
              ? "Cargando…"
              : `${conteoSistema.activos} activo${conteoSistema.activos !== 1 ? "s" : ""} · ${conteoSistema.completados} completado${conteoSistema.completados !== 1 ? "s" : ""} · ${conteoSistema.total} total`}
          </p>
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          {conteoSistema.activos > 0 && (
            <button
              type="button"
              onClick={confirmarLimpiarAtascados}
              aria-label={`Cancelar todos los pedidos activos (${conteoSistema.activos})`}
              className="inline-flex min-w-11 shrink-0 items-center justify-center gap-2 rounded-md border border-destructive/40 px-3 py-2.5 text-sm font-semibold text-destructive transition hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4"
              title="Cancela todos los pedidos activos (limpieza de pruebas)"
            >
              <ShieldOff className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Cancelar activos</span>
              <span className="rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-destructive">
                {conteoSistema.activos}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground shadow-[var(--shadow-amber)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> Nuevo pedido
          </button>
        </div>
      </div>

      {errAccion && (
        <p
          role="alert"
          className="mt-4 break-words rounded-md bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          {errAccion}
        </p>
      )}
      {errCarga && !cargando && (
        <p
          role="alert"
          className="mt-4 break-words rounded-md bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          {errCarga}
        </p>
      )}

      {/* Filtros (segmented control): ancho completo en móvil */}
      <div
        role="group"
        aria-label="Filtrar pedidos"
        className="mt-5 flex w-full gap-1 rounded-lg border border-border bg-secondary p-1 sm:w-fit"
      >
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            aria-pressed={filtro === tab.key}
            onClick={() => {
              setFiltro(tab.key);
              setPage(1);
            }}
            className={`flex min-w-0 flex-1 flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-md px-1.5 py-1.5 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none sm:flex-nowrap sm:px-3 sm:text-sm ${
              filtro === tab.key
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                filtro === tab.key ? "bg-accent/20 text-accent" : "bg-muted text-muted-foreground"
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Vista de cards (móvil y tablet, < lg): 1 col en móvil, 2 en md.
          9 columnas no entran sin scroll por debajo de lg, así que la tabla solo va en lg+. */}
      <div className="mt-4 lg:hidden" aria-busy={cargando}>
        {cargando ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-12 text-sm text-muted-foreground"
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Cargando pedidos…
          </div>
        ) : pedidosFiltrados.length === 0 ? (
          <VacioLista>
            {filtro === "activos"
              ? "No hay pedidos activos en este momento."
              : "No hay pedidos en esta categoría."}
          </VacioLista>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {pedidosFiltrados.map((p) => {
              const completado = ESTADOS_COMPLETADOS.includes(p.Estado);
              return (
                <li
                  key={p.Id_Pedido}
                  className={`flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 ${completado ? "opacity-70" : ""}`}
                >
                  {/* Identificador + fecha */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      AKA-{String(p.Id_Pedido).padStart(4, "0")}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {fmtFechaPedido(p.Creacion_Pedido)}
                    </span>
                  </div>
                  {/* Cliente + dirección */}
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">
                      {p.Nombre_Cliente} {p.Apellido_Cliente}
                    </p>
                    {p.Direccion_Destino && (
                      <p className="mt-0.5 break-words text-xs text-muted-foreground">
                        {p.Direccion_Destino}
                      </p>
                    )}
                  </div>
                  {/* Productos */}
                  <div className="min-w-0 text-xs">
                    <ResumenProductos raw={p.Productos} />
                  </div>
                  {/* Estado + repartidor (acción principal) */}
                  {completado ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {renderBadgeCompletado(p.Estado)}
                      <span className="min-w-0 break-words text-xs text-muted-foreground">
                        {nombreRepartidor(p)}
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
                      <label className="min-w-0 space-y-1">
                        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Estado
                        </span>
                        <SelectEstado
                          estado={p.Estado}
                          onChange={(s) => cambiarEstado(p.Id_Pedido, s, p.Estado)}
                        />
                      </label>
                      <label className="min-w-0 space-y-1">
                        <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          Repartidor
                        </span>
                        {renderSelectRepartidor(p)}
                      </label>
                    </div>
                  )}
                  {/* Acción secundaria */}
                  <button
                    type="button"
                    onClick={() => copiarSeguimiento(p.Id_Pedido)}
                    aria-label={`Copiar enlace de seguimiento del pedido ${p.Id_Pedido}`}
                    className="mt-auto inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {copiado === p.Id_Pedido ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />{" "}
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copiar enlace de
                        seguimiento
                      </>
                    )}
                  </button>
                  {tieneRecorrido(p) && (
                    <button
                      type="button"
                      onClick={() => setRecorridoDe(p)}
                      aria-label={`Ver recorrido del pedido ${p.Id_Pedido}`}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" /> Ver recorrido
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Tabla (desktop lg+) */}
      <div className="mt-4 hidden overflow-x-auto rounded-xl border border-border bg-card lg:block">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-secondary text-secondary-foreground">
            <tr className="text-left">
              <Encabezado
                className="w-10"
                onClick={() => toggleSort("id")}
                sorted={sortBy === "id" ? sortDir : null}
              >
                #
              </Encabezado>
              <Encabezado className="w-28">Pedido</Encabezado>
              <Encabezado className="min-w-[9rem]">Cliente</Encabezado>
              <Encabezado className="w-[11rem]">Dirección</Encabezado>
              <Encabezado className="w-[11rem]">Productos</Encabezado>
              <Encabezado
                className="w-36"
                onClick={() => toggleSort("estado")}
                sorted={sortBy === "estado" ? sortDir : null}
              >
                Estado
              </Encabezado>
              <Encabezado className="w-52">Repartidor</Encabezado>
              <Encabezado
                className="w-32"
                onClick={() => toggleSort("fecha")}
                sorted={sortBy === "fecha" ? sortDir : null}
              >
                Fecha
              </Encabezado>
              <Encabezado className="w-24">Enlace</Encabezado>
            </tr>
          </thead>
          <tbody>
            {cargando ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center">
                  <Loader2
                    className="mx-auto h-5 w-5 animate-spin text-muted-foreground"
                    aria-label="Cargando pedidos"
                  />
                </td>
              </tr>
            ) : pedidosFiltrados.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center text-sm text-muted-foreground">
                  {filtro === "activos"
                    ? "No hay pedidos activos en este momento."
                    : "No hay pedidos en esta categoría."}
                </td>
              </tr>
            ) : (
              pedidosFiltrados.map((p, idx) => {
                const completado = ESTADOS_COMPLETADOS.includes(p.Estado);
                const fechaStr = fmtFechaPedido(p.Creacion_Pedido);
                return (
                  <tr
                    key={p.Id_Pedido}
                    className={`border-t border-border transition-colors ${completado ? "opacity-60" : "hover:bg-muted/30"}`}
                  >
                    <Celda className="w-10 text-center">
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {(page - 1) * pageSize + idx + 1}
                      </span>
                    </Celda>
                    <Celda className="w-28">
                      <span className="font-mono text-xs text-muted-foreground">
                        AKA-{String(p.Id_Pedido).padStart(4, "0")}
                      </span>
                    </Celda>
                    <Celda className="min-w-[9rem]">
                      <div className="font-medium">
                        {p.Nombre_Cliente} {p.Apellido_Cliente}
                      </div>
                    </Celda>
                    <Celda className="w-[11rem]">
                      <div
                        className="max-w-[11rem] truncate text-xs text-muted-foreground"
                        title={p.Direccion_Destino ?? undefined}
                      >
                        {p.Direccion_Destino}
                      </div>
                    </Celda>
                    <Celda className="w-[11rem]">
                      <ResumenProductos raw={p.Productos} />
                    </Celda>
                    <Celda className="w-36">
                      {completado ? (
                        renderBadgeCompletado(p.Estado)
                      ) : (
                        <SelectEstado
                          estado={p.Estado}
                          onChange={(s) => cambiarEstado(p.Id_Pedido, s, p.Estado)}
                        />
                      )}
                    </Celda>
                    <Celda className="w-52">
                      {completado ? (
                        <span className="text-xs text-muted-foreground">{nombreRepartidor(p)}</span>
                      ) : (
                        renderSelectRepartidor(p)
                      )}
                    </Celda>
                    <Celda className="w-32 whitespace-nowrap text-xs text-muted-foreground">
                      {fechaStr}
                    </Celda>
                    <Celda>
                      <button
                        type="button"
                        onClick={() => copiarSeguimiento(p.Id_Pedido)}
                        aria-label={`Copiar enlace de seguimiento del pedido ${p.Id_Pedido}`}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2.5 py-1.5 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {copiado === p.Id_Pedido ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />{" "}
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copiar
                          </>
                        )}
                      </button>
                      {tieneRecorrido(p) && (
                        <button
                          type="button"
                          onClick={() => setRecorridoDe(p)}
                          aria-label={`Ver recorrido del pedido ${p.Id_Pedido}`}
                          className="ml-1.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-border px-2.5 py-1.5 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <RouteIcon className="h-3.5 w-3.5" aria-hidden="true" /> Recorrido
                        </button>
                      )}
                    </Celda>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginación */}
      <nav
        aria-label="Paginación de pedidos"
        className="mt-4 flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
          <span aria-live="polite" aria-atomic="true" className="tabular-nums">
            {totalItems} pedido{totalItems !== 1 ? "s" : ""}
            {totalPages > 1 && ` · página ${page} de ${totalPages}`}
          </span>
          <label className="flex items-center gap-1.5">
            <span className="text-xs">por página:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                const ps = Number(e.target.value);
                setPageSize(ps);
                setPage(1);
              }}
              className="min-h-11 rounded-md border border-input bg-background px-2 py-1 text-xs outline-none ring-ring/30 transition focus:border-ring focus:ring-2 sm:min-h-0"
            >
              {[10, 20, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        {totalPages > 1 && (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="flex-1 rounded-md border border-border px-3 py-1.5 text-sm font-medium transition hover:bg-secondary disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
            >
              ← Anterior
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="flex-1 rounded-md border border-border px-3 py-1.5 text-sm font-medium transition hover:bg-secondary disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none"
            >
              Siguiente →
            </button>
          </div>
        )}
      </nav>

      {abierto && (
        <DialogNuevoPedido
          onClose={() => {
            setAbierto(false);
            cargar(1);
          }}
        />
      )}

      {confirm && (
        <ConfirmDialog
          mensaje={confirm.mensaje}
          detalle={confirm.detalle}
          onConfirmar={() => {
            confirm.accion();
            setConfirm(null);
          }}
          onCancelar={() => setConfirm(null)}
        />
      )}

      {recorridoDe && (
        <DialogRecorridoPedido pedido={recorridoDe} onClose={() => setRecorridoDe(null)} />
      )}
    </>
  );
}

/** Pedidos con trayecto posible: ya tienen repartidor y salieron (o están por salir). */
function tieneRecorrido(p: import("@/lib/api").PedidoApi): boolean {
  return !!p.Id_Repartidor && ["asignado", "en_camino", "entregado"].includes(p.Estado);
}

/**
 * Trayecto GPS real hecho para entregar un pedido (AKR_Recorrido.Id_Pedido).
 * Si el pedido sigue en camino, se actualiza cada 15 s y muestra dónde va el repartidor.
 */
function DialogRecorridoPedido({
  pedido: p,
  onClose,
}: {
  pedido: import("@/lib/api").PedidoApi;
  onClose: () => void;
}) {
  const negocio = useNegocio();
  const [datos, setDatos] = useState<import("@/lib/api").RecorridoPedidoApi | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [posicion, setPosicion] = useState<{
    coords: [number, number];
    actualizado: string | null;
  } | null>(null);
  const enVivo = p.Estado === "asignado" || p.Estado === "en_camino";
  const codigo = `AKA-${String(p.Id_Pedido).padStart(4, "0")}`;

  useEffect(() => {
    let activo = true;
    const cargar = (primera: boolean) => {
      api
        .obtenerRecorridoPedido(p.Id_Pedido)
        .then((d) => {
          if (activo) setDatos(d);
        })
        .catch((e: unknown) => {
          if (activo && primera) setError(e instanceof Error ? e.message : "No se pudo cargar.");
        })
        .finally(() => {
          if (activo && primera) setCargando(false);
        });
      if (enVivo && p.Id_Repartidor) {
        api
          .obtenerUbicacion(p.Id_Repartidor)
          .then((u) => {
            if (activo) setPosicion({ coords: [u.Lat, u.Lng], actualizado: u.Actualizado });
          })
          .catch(() => {});
      }
    };
    cargar(true);
    if (!enVivo)
      return () => {
        activo = false;
      };
    const id = setInterval(() => cargar(false), INTERVALO_VIVO_MS);
    return () => {
      activo = false;
      clearInterval(id);
    };
  }, [p.Id_Pedido, p.Id_Repartidor, enVivo]);

  const res = datos?.resumen;
  const km = res ? (res.distanciaM / 1000).toFixed(1).replace(".", ",") : "0";
  const repartidor = datos?.pedido.Nombre_Repartidor
    ? `${datos.pedido.Nombre_Repartidor} ${datos.pedido.Apellido_Repartidor ?? ""}`.trim()
    : (p.Nombre_Repartidor ?? "Repartidor");

  return (
    <Overlay onClose={onClose} tituloId="dlg-recorrido-pedido" ancho="3xl">
      <h2 id="dlg-recorrido-pedido" className="text-lg font-semibold">
        Recorrido del pedido {codigo}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {repartidor} · trayecto GPS real registrado hacia esta entrega (hora de Lima).
      </p>
      {enVivo && (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-600" />
          </span>
          <span className="font-medium">En vivo</span>
          <span className="text-muted-foreground">
            · última señal GPS {posicion ? haceCuanto(posicion.actualizado) : "sin datos"}
          </span>
        </p>
      )}

      {error && (
        <div className="mt-4">
          <MensajeError>{error}</MensajeError>
        </div>
      )}

      {cargando ? (
        <div
          role="status"
          className="mt-4 flex h-[360px] items-center justify-center gap-2 rounded-xl border border-border bg-muted text-sm text-muted-foreground"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Cargando recorrido…
        </div>
      ) : datos ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Distancia real", `${km} km`],
              ["En movimiento", `${res?.duracionMin ?? 0} min`],
              ["Salida", horaLima(res?.inicio ?? null)],
              ["Entrega", horaLima(datos.pedido.Entrega_Pedido)],
            ].map(([etiqueta, valor]) => (
              <div key={etiqueta} className="rounded-lg border border-border bg-background p-3">
                <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
                <dd className="mt-0.5 text-base font-semibold leading-snug tabular-nums">
                  {valor}
                </dd>
              </div>
            ))}
          </dl>
          {datos.puntos.length === 0 && (
            <p className="mt-3 rounded-md bg-secondary px-3 py-2 text-sm text-muted-foreground">
              No hay posiciones GPS registradas para este pedido. Se registran mientras el
              repartidor comparte su ubicación (app AntEats, o la web con la pantalla encendida).
            </p>
          )}
          <div className="mt-3">
            <MapaRecorrido
              recorrido={datos}
              centro={[p.Lat_Destino, p.Lng_Destino]}
              posicion={enVivo ? posicion : null}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Línea azul: recorrido real · punto verde: inicio · pin verde: entrega
            {enVivo ? " · punto azul: dónde va ahora" : ""}.
          </p>
        </>
      ) : null}
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECCIÓN: REPARTIDORES
// ═══════════════════════════════════════════════════════════════════════════════

function SeccionRepartidores() {
  const negocio = useNegocio();
  const [repartidores, setRepartidores] = useState<import("@/lib/api").RepartidorApi[]>([]);
  const [cargando, setCargando] = useState(true);
  const [modalNuevo, setModalNuevo] = useState(false);
  const [editando, setEditando] = useState<import("@/lib/api").RepartidorApi | null>(null);
  const [viendoRecorrido, setViendoRecorrido] = useState<import("@/lib/api").RepartidorApi | null>(
    null,
  );

  const cargar = () => {
    setCargando(true);
    api
      .listarRepartidores()
      .then(setRepartidores)
      .catch(() => {})
      .finally(() => setCargando(false));
  };
  useEffect(() => {
    cargar();
    // Seguimiento en vivo: refresca las posiciones sin mostrar el indicador de carga
    const id = setInterval(() => {
      api
        .listarRepartidores()
        .then(setRepartidores)
        .catch(() => {});
    }, INTERVALO_VIVO_MS);
    return () => clearInterval(id);
  }, []);

  const total = repartidores.length;
  const activos = repartidores.filter((r) => r.Activo_Usuario).length;
  const enVivo = repartidores.filter((r) => estadoSenal(r.Ubicacion_Actualizado) === "vivo").length;

  return (
    <>
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold sm:text-2xl">Gestión de repartidores</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {activos} activo{activos !== 1 ? "s" : ""} · {total} registrado{total !== 1 ? "s" : ""}{" "}
            en total.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalNuevo(true)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground shadow-[var(--shadow-amber)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" /> Nuevo repartidor
        </button>
      </div>

      {/* Mapa en vivo de la flota (se actualiza cada 15 s) */}
      <section aria-labelledby="titulo-flota" className="mt-6 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="titulo-flota" className="flex items-center gap-2 text-base font-semibold">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-600" />
            </span>
            Repartidores en vivo
          </h2>
          <p className="text-xs text-muted-foreground">
            {enVivo} con señal en los últimos 2 min · se actualiza cada 15 s
          </p>
        </div>
        <MapaFlota
          repartidores={repartidores.filter((r) => r.Activo_Usuario)}
          local={negocio.coords}
          nombreLocal={negocio.nombre}
          onVerRecorrido={setViendoRecorrido}
        />
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-blue-600" aria-hidden="true" /> En vivo (≤
            2 min)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" aria-hidden="true" /> Reciente
            (≤ 15 min)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-gray-500" aria-hidden="true" /> Sin señal
          </span>
          <span>Toca un repartidor para ver su recorrido de hoy.</span>
        </p>
      </section>

      {/* Vista de cards (móvil/tablet < lg) — repartidores. 1 col móvil, 2 en md */}
      <div className="mt-6 lg:hidden" aria-busy={cargando}>
        {cargando ? (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card py-12 text-sm text-muted-foreground"
          >
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Cargando repartidores…
          </div>
        ) : repartidores.length === 0 ? (
          <VacioLista>Aún no hay repartidores registrados.</VacioLista>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {repartidores.map((r) => {
              const activo = r.Activo_Usuario;
              const nombre = `${r.Nombre_Usuario} ${r.Apellido_Usuario}`.trim();
              return (
                <li
                  key={r.Id_Usuario}
                  className={`flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 ${activo ? "" : "opacity-70"}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar nombre={nombre} activo={activo} />
                      <div className="min-w-0">
                        <div className="break-words font-medium leading-tight">{nombre}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          ID #{r.Id_Usuario}
                        </div>
                      </div>
                    </div>
                    <PastillaActivo activo={activo} />
                  </div>
                  <dl className="grid grid-cols-2 gap-2">
                    <DatoCard etiqueta="DNI">{r.DNI_Usuario ?? "—"}</DatoCard>
                    <DatoCard etiqueta="Teléfono">{r.Telf_Usuario ?? "—"}</DatoCard>
                    <DatoCard etiqueta="Correo" completo>
                      <span className="break-all">{r.Email_Usuario}</span>
                    </DatoCard>
                  </dl>
                  <div className="mt-auto flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditando(r)}
                      aria-label={`Editar repartidor ${nombre}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Edit2 className="h-3.5 w-3.5" aria-hidden="true" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setViendoRecorrido(r)}
                      aria-label={`Ver recorrido de ${nombre}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-border px-3 py-2 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <IconoRuta className="h-3.5 w-3.5" aria-hidden="true" /> Recorrido
                    </button>
                    <button
                      type="button"
                      onClick={() => api.toggleRepartidor(r.Id_Usuario).then(cargar)}
                      aria-label={
                        activo ? `Desactivar repartidor ${nombre}` : `Activar repartidor ${nombre}`
                      }
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        activo
                          ? "border border-destructive/40 text-destructive hover:bg-destructive/10"
                          : "border border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                      }`}
                    >
                      {activo ? (
                        <>
                          <UserX className="h-3.5 w-3.5" aria-hidden="true" /> Desactivar
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Activar
                        </>
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Tabla de repartidores (desktop lg+) */}
      <div className="mt-6 hidden overflow-x-auto rounded-xl border border-border bg-card lg:block">
        <table className="w-full min-w-[800px] text-sm">
          <thead className="bg-secondary text-secondary-foreground">
            <tr className="text-left">
              <Encabezado className="min-w-[12rem]">Repartidor</Encabezado>
              <Encabezado className="w-24">DNI</Encabezado>
              <Encabezado className="min-w-[12rem]">Correo</Encabezado>
              <Encabezado className="w-32">Teléfono</Encabezado>
              <Encabezado className="w-16">Zona</Encabezado>
              <Encabezado className="w-24">Estado</Encabezado>
              <Encabezado className="w-72">Acciones</Encabezado>
            </tr>
          </thead>
          <tbody>
            {cargando ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center">
                  <Loader2
                    className="mx-auto h-5 w-5 animate-spin text-muted-foreground"
                    aria-label="Cargando repartidores"
                  />
                </td>
              </tr>
            ) : (
              repartidores.map((r) => {
                const activo = r.Activo_Usuario;
                const nombre = `${r.Nombre_Usuario} ${r.Apellido_Usuario}`.trim();
                return (
                  <tr
                    key={r.Id_Usuario}
                    className={`border-t border-border ${activo ? "" : "opacity-60"}`}
                  >
                    <Celda>
                      <div className="flex items-center gap-3">
                        <Avatar nombre={nombre} activo={activo} />
                        <div>
                          <div className="font-medium leading-tight">{nombre}</div>
                          <div className="text-xs text-muted-foreground font-mono">
                            ID #{r.Id_Usuario}
                          </div>
                        </div>
                      </div>
                    </Celda>
                    <Celda className="w-24 whitespace-nowrap text-muted-foreground">
                      {r.DNI_Usuario ?? "—"}
                    </Celda>
                    <Celda className="min-w-[12rem]">
                      <div
                        className="max-w-[16rem] truncate text-muted-foreground"
                        title={r.Email_Usuario}
                      >
                        {r.Email_Usuario}
                      </div>
                    </Celda>
                    <Celda className="w-32 whitespace-nowrap text-muted-foreground">
                      {r.Telf_Usuario ?? "—"}
                    </Celda>
                    <Celda>
                      <span className="text-muted-foreground">—</span>
                    </Celda>
                    <Celda>
                      <PastillaActivo activo={activo} />
                    </Celda>
                    <Celda>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditando(r)}
                          aria-label={`Editar repartidor ${nombre}`}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Edit2 className="h-3.5 w-3.5" aria-hidden="true" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setViendoRecorrido(r)}
                          aria-label={`Ver recorrido de ${nombre}`}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <IconoRuta className="h-3.5 w-3.5" aria-hidden="true" /> Recorrido
                        </button>
                        <button
                          type="button"
                          onClick={() => api.toggleRepartidor(r.Id_Usuario).then(cargar)}
                          aria-label={
                            activo
                              ? `Desactivar repartidor ${nombre}`
                              : `Activar repartidor ${nombre}`
                          }
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            activo
                              ? "border border-destructive/40 text-destructive hover:bg-destructive/10"
                              : "border border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10"
                          }`}
                        >
                          {activo ? (
                            <>
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" /> Desactivar
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Activar
                            </>
                          )}
                        </button>
                      </div>
                    </Celda>
                  </tr>
                );
              })
            )}
            {!cargando && repartidores.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-muted-foreground">
                  Aún no hay repartidores registrados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Modales */}
      {modalNuevo && (
        <DialogNuevoRepartidor
          onClose={() => {
            setModalNuevo(false);
            cargar();
          }}
        />
      )}
      {editando && (
        <DialogEditarRepartidor
          repartidor={editando}
          onClose={() => {
            setEditando(null);
            cargar();
          }}
        />
      )}
      {viendoRecorrido && (
        <DialogRecorrido repartidor={viendoRecorrido} onClose={() => setViendoRecorrido(null)} />
      )}
    </>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MODAL: RECORRIDO GPS REAL DEL REPARTIDOR (historial AKR_Recorrido)
// ═══════════════════════════════════════════════════════════════════════════════

/** Fecha de hoy en Lima ("YYYY-MM-DD"), igual que el servidor. */
function hoyLima(): string {
  return new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function horaLima(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("es-PE", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Lima",
  });
}

function DialogRecorrido({
  repartidor: r,
  onClose,
}: {
  repartidor: import("@/lib/api").RepartidorApi;
  onClose: () => void;
}) {
  const negocio = useNegocio();
  const [fecha, setFecha] = useState(hoyLima);
  const [datos, setDatos] = useState<import("@/lib/api").RecorridoApi | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const nombre = `${r.Nombre_Usuario} ${r.Apellido_Usuario}`.trim();
  const esHoy = fecha === hoyLima();
  const [posicion, setPosicion] = useState<{
    coords: [number, number];
    actualizado: string | null;
  } | null>(null);
  const [actualizadoEn, setActualizadoEn] = useState<number | null>(null);
  const [, setReloj] = useState(0);

  // Hoy: recorrido y posición actual se refrescan cada 15 s (sin el indicador de carga)
  useEffect(() => {
    if (!esHoy) {
      setPosicion(null);
      return;
    }
    let activo = true;
    const refrescar = () => {
      api
        .obtenerRecorrido(r.Id_Usuario, fecha)
        .then((d) => {
          if (!activo) return;
          setDatos(d);
          setActualizadoEn(Date.now());
        })
        .catch(() => {});
      api
        .obtenerUbicacion(r.Id_Usuario)
        .then((u) => {
          if (activo) setPosicion({ coords: [u.Lat, u.Lng], actualizado: u.Actualizado });
        })
        .catch(() => {
          if (activo) setPosicion(null);
        });
    };
    refrescar();
    const id = setInterval(refrescar, INTERVALO_VIVO_MS);
    // Reloj de 5 s para que "hace X s" avance entre actualizaciones
    const reloj = setInterval(() => setReloj((n) => n + 1), 5_000);
    return () => {
      activo = false;
      clearInterval(id);
      clearInterval(reloj);
    };
  }, [esHoy, r.Id_Usuario, fecha]);

  useEffect(() => {
    let activo = true;
    setCargando(true);
    setError("");
    api
      .obtenerRecorrido(r.Id_Usuario, fecha)
      .then((d) => {
        if (activo) setDatos(d);
      })
      .catch((e: unknown) => {
        if (!activo) return;
        setDatos(null);
        setError(e instanceof Error ? e.message : "No se pudo cargar el recorrido.");
      })
      .finally(() => {
        if (activo) setCargando(false);
      });
    return () => {
      activo = false;
    };
  }, [r.Id_Usuario, fecha]);

  const res = datos?.resumen;
  const km = res ? (res.distanciaM / 1000).toFixed(1).replace(".", ",") : "0";

  return (
    <Overlay onClose={onClose} tituloId="dlg-recorrido" ancho="3xl">
      <h2 id="dlg-recorrido" className="text-lg font-semibold">
        Recorrido de {nombre}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Posiciones GPS registradas mientras usaba «Navegar con GPS» (hora de Lima).
      </p>
      {esHoy && (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-600" />
          </span>
          <span className="font-medium">En vivo</span>
          <span className="text-muted-foreground">
            · última señal GPS {posicion ? haceCuanto(posicion.actualizado) : "sin datos"}
            {actualizadoEn
              ? ` · actualizado ${haceCuanto(new Date(actualizadoEn).toISOString())}`
              : ""}
          </span>
        </p>
      )}

      <label className="mt-4 block max-w-xs text-sm font-medium">
        Día
        <input
          type="date"
          value={fecha}
          max={hoyLima()}
          onChange={(e) => {
            if (e.target.value) setFecha(e.target.value);
          }}
          className="mt-1 block h-11 w-full rounded-md border border-border bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </label>

      {error && (
        <div className="mt-4">
          <MensajeError>{error}</MensajeError>
        </div>
      )}

      {cargando ? (
        <div
          role="status"
          className="mt-4 flex h-[360px] items-center justify-center gap-2 rounded-xl border border-border bg-muted text-sm text-muted-foreground"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Cargando recorrido…
        </div>
      ) : datos ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Distancia", `${km} km`],
              ["En movimiento", `${res?.duracionMin ?? 0} min`],
              ["Horario", `${horaLima(res?.inicio ?? null)} – ${horaLima(res?.fin ?? null)}`],
              ["Entregas", String(datos.entregas.length)],
            ].map(([etiqueta, valor]) => (
              <div key={etiqueta} className="rounded-lg border border-border bg-background p-3">
                <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
                <dd className="mt-0.5 text-base font-semibold leading-snug tabular-nums">
                  {valor}
                </dd>
              </div>
            ))}
          </dl>
          {datos.puntos.length === 0 && (
            <p className="mt-3 rounded-md bg-secondary px-3 py-2 text-sm text-muted-foreground">
              No hay posiciones registradas este día.
              {datos.entregas.length > 0 && " Se muestran solo las entregas."} El recorrido se
              registra cuando el repartidor usa «Navegar con GPS».
            </p>
          )}
          {res && res.tramos > 1 && (
            <p className="mt-3 text-xs text-muted-foreground">
              El recorrido tiene {res.tramos} tramos: hubo cortes de señal de más de 5 minutos y no
              se dibuja una línea en esos huecos.
            </p>
          )}
          <div className="mt-3">
            <MapaRecorrido
              recorrido={datos}
              centro={negocio.coords}
              posicion={esHoy ? posicion : null}
            />
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1 w-5 rounded bg-blue-600" aria-hidden="true" /> Recorrido real
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-green-600" aria-hidden="true" /> Inicio
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-600" aria-hidden="true" /> Última
              posición
            </span>
            <span>Pins numerados: entregas en orden</span>
          </p>
        </>
      ) : null}

      <PieDialog>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-border px-4 py-2.5 text-sm font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Cerrar
        </button>
      </PieDialog>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MODAL: NUEVO REPARTIDOR  (HU004 escenarios 1 y 2)
// ═══════════════════════════════════════════════════════════════════════════════

function DialogNuevoRepartidor({ onClose }: { onClose: () => void }) {
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [dni, setDni] = useState("");
  const [correo, setCorreo] = useState("");
  const [telefono, setTelefono] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const [credenciales, setCredenciales] = useState<{ correo: string; password: string } | null>(
    null,
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (nombre.trim().length < 2) {
      setError("Ingresa el nombre.");
      return;
    }
    if (!dni.trim()) {
      setError("El DNI es obligatorio.");
      return;
    }
    if (!/^\d{8}$/.test(dni.trim())) {
      setError("El DNI debe tener 8 dígitos.");
      return;
    }
    if (!correoValido(correo)) {
      setError(errorCorreo(correo));
      return;
    }
    if (!TELEFONO_RE.test(telefono.trim())) {
      setError(ERROR_TELEFONO);
      return;
    }
    setEnviando(true);
    try {
      const res = await api.crearRepartidor({
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        email: correo.trim(),
        dni: dni.trim(),
        telefono: telefono.trim(),
      });
      setCredenciales({ correo: correo.trim(), password: res.passwordAuto });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(
        msg.includes("email_taken")
          ? "Ya existe una cuenta con ese correo."
          : "Error al registrar. Verifica los datos.",
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Overlay onClose={onClose} tituloId="dlg-nuevo-repartidor">
      {!credenciales ? (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <h2 id="dlg-nuevo-repartidor" className="text-xl font-semibold">
              Nuevo repartidor
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Completa los datos. El sistema generará las credenciales de acceso.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo label="Nombre(s)">
              <input
                required
                maxLength={80}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={clsInput}
                placeholder="Juan"
              />
            </Campo>
            <Campo label="Apellidos">
              <input
                maxLength={80}
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                className={clsInput}
                placeholder="Pérez García"
              />
            </Campo>
            <Campo label="DNI">
              <input
                required
                maxLength={8}
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                className={clsInput}
                placeholder="12345678"
              />
            </Campo>
            <Campo label="Teléfono">
              <input
                required
                type="tel"
                inputMode="numeric"
                maxLength={9}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className={clsInput}
                placeholder="987654321"
              />
            </Campo>
            <Campo label="Correo electrónico" completo>
              <input
                required
                type="email"
                maxLength={120}
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                className={clsInput}
                placeholder="juan@correo.com"
              />
            </Campo>
          </div>

          {error && <MensajeError>{error}</MensajeError>}

          <PieDialog>
            <button type="button" onClick={onClose} className={clsBtnSecundario}>
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className={`${clsBtnAccent} inline-flex items-center justify-center gap-2 disabled:opacity-60`}
            >
              {enviando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Registrando…
                </>
              ) : (
                "Registrar repartidor"
              )}
            </button>
          </PieDialog>
        </form>
      ) : (
        /* Pantalla de credenciales generadas */
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-emerald-500/15 text-emerald-600">
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="dlg-nuevo-repartidor" className="text-xl font-semibold">
                Repartidor registrado
              </h2>
              <p className="text-sm text-muted-foreground">
                Comparte estas credenciales de acceso.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/50 p-4 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-muted-foreground shrink-0">Correo</span>
              <span className="font-mono font-medium break-all">{credenciales.correo}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-muted-foreground shrink-0">Contraseña inicial</span>
              <span className="font-mono font-semibold break-all text-accent">
                {credenciales.password}
              </span>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            El repartidor puede cambiar su contraseña desde "¿Olvidaste tu contraseña?" en el inicio
            de sesión.
          </p>

          <PieDialog>
            <button onClick={onClose} className={clsBtnAccent}>
              Entendido
            </button>
          </PieDialog>
        </div>
      )}
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MODAL: EDITAR / DESACTIVAR REPARTIDOR  (HU005 los 3 escenarios)
// ═══════════════════════════════════════════════════════════════════════════════

function DialogEditarRepartidor({
  repartidor: r,
  onClose,
}: {
  repartidor: import("@/lib/api").RepartidorApi;
  onClose: () => void;
}) {
  const [nombre, setNombre] = useState(r.Nombre_Usuario);
  const [apellido, setApellido] = useState(r.Apellido_Usuario);
  const [dni, setDni] = useState(r.DNI_Usuario ?? "");
  const [correo, setCorreo] = useState(r.Email_Usuario);
  const [telefono, setTelefono] = useState(r.Telf_Usuario ?? "");
  const [guardado, setGuardado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorEdit, setErrorEdit] = useState("");
  const [confirmarDesactivar, setConfirmarDesactivar] = useState(false);

  const activo = r.Activo_Usuario;

  async function handleGuardar(e: FormEvent) {
    e.preventDefault();
    setErrorEdit("");
    if (!correoValido(correo)) {
      setErrorEdit(errorCorreo(correo));
      return;
    }
    if (!TELEFONO_RE.test(telefono.trim())) {
      setErrorEdit(ERROR_TELEFONO);
      return;
    }
    if (dni.trim() && !/^\d{8}$/.test(dni.trim())) {
      setErrorEdit("El DNI debe tener 8 dígitos.");
      return;
    }
    setGuardando(true);
    try {
      await api.editarRepartidor(r.Id_Usuario, {
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        email: correo.trim(),
        dni: dni.trim(),
        telefono: telefono.trim(),
      });
      setGuardado(true);
      setTimeout(() => {
        setGuardado(false);
        onClose();
      }, 1200);
    } catch (err) {
      setErrorEdit(
        err instanceof ErrorApi && err.codigo === "email_taken"
          ? "Ya existe una cuenta con ese correo."
          : err instanceof ErrorApi && err.status === 400 && err.codigo
            ? err.codigo
            : "No se pudieron guardar los cambios. Intenta de nuevo.",
      );
    } finally {
      setGuardando(false);
    }
  }

  async function handleToggleActivo() {
    await api.toggleRepartidor(r.Id_Usuario).catch(() => {});
    onClose();
  }

  return (
    <Overlay onClose={onClose} tituloId="dlg-editar-repartidor">
      <div className="space-y-6 pb-safe-3">
        {/* Encabezado */}
        <div className="flex items-center gap-3">
          <Avatar
            nombre={`${r.Nombre_Usuario} ${r.Apellido_Usuario}`.trim()}
            activo={activo}
            size="lg"
          />
          <div className="min-w-0">
            <h2 id="dlg-editar-repartidor" className="text-xl font-semibold">
              Editar repartidor
            </h2>
            <p className="text-sm text-muted-foreground font-mono">ID #{r.Id_Usuario}</p>
          </div>
        </div>

        {/* Formulario de edición */}
        <form onSubmit={handleGuardar} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo label="Nombre(s)">
              <input
                required
                maxLength={80}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={clsInput}
              />
            </Campo>
            <Campo label="Apellidos">
              <input
                maxLength={80}
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                className={clsInput}
              />
            </Campo>
            <Campo label="DNI">
              <input
                maxLength={8}
                value={dni}
                onChange={(e) => setDni(e.target.value)}
                className={clsInput}
                placeholder="12345678"
              />
            </Campo>
            <Campo label="Teléfono">
              <input
                required
                type="tel"
                inputMode="numeric"
                maxLength={9}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className={clsInput}
                placeholder="987654321"
              />
            </Campo>
            <Campo label="Correo electrónico" completo>
              <input
                type="email"
                maxLength={120}
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                className={clsInput}
              />
            </Campo>
          </div>

          {errorEdit && <MensajeError>{errorEdit}</MensajeError>}

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            {guardado && (
              <span
                role="status"
                className="text-sm font-medium text-emerald-600 dark:text-emerald-400"
              >
                ✓ Cambios guardados
              </span>
            )}
            <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row sm:gap-3">
              <button
                type="button"
                onClick={onClose}
                className={`${clsBtnSecundario} w-full sm:w-auto`}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardando}
                className={`${clsBtnAccent} inline-flex w-full items-center justify-center gap-2 disabled:opacity-60 sm:w-auto`}
              >
                {guardando ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Guardando…
                  </>
                ) : (
                  "Guardar cambios"
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Zona de peligro */}
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <ShieldOff className="h-4 w-4" aria-hidden="true" />
            Zona de peligro
          </div>

          {!confirmarDesactivar ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <p className="text-xs text-muted-foreground">
                {activo
                  ? "Desactivar la cuenta impide que el repartidor inicie sesión. Sus pedidos asignados no se modifican."
                  : "Reactivar la cuenta permite que el repartidor vuelva a iniciar sesión."}
              </p>
              <button
                type="button"
                onClick={() => setConfirmarDesactivar(true)}
                className={`w-full flex-none rounded-md px-3 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto ${
                  activo
                    ? "bg-destructive text-destructive-foreground hover:opacity-90"
                    : "bg-emerald-600 text-white hover:opacity-90 dark:bg-emerald-500"
                }`}
              >
                {activo ? "Desactivar cuenta" : "Reactivar cuenta"}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-medium">
                ¿Confirmas que quieres {activo ? "desactivar" : "reactivar"} la cuenta de{" "}
                <span className="text-foreground">
                  {r.Nombre_Usuario} {r.Apellido_Usuario}
                </span>
                ?
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setConfirmarDesactivar(false)}
                  className={`${clsBtnSecundario} w-full sm:w-auto`}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleToggleActivo}
                  className={`w-full rounded-md px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto ${
                    activo ? "bg-destructive" : "bg-emerald-600"
                  }`}
                >
                  Sí, {activo ? "desactivar" : "reactivar"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// MODAL: NUEVO PEDIDO (sin cambios funcionales)
// ═══════════════════════════════════════════════════════════════════════════════

function DialogNuevoPedido({ onClose }: { onClose: () => void }) {
  const [cliente, setCliente] = useState("");
  const [telefono, setTelefono] = useState("");
  const [alitas, setAlitas] = useState(12);
  const [salsa, setSalsa] = useState<Sauce>("Buffalo");
  const [notas, setNotas] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [coords, setCoords] = useState<[number, number] | null>(null);
  const [direccion, setDireccion] = useState("");

  // Origen: el local configurado en Admin → Configuración → Mi negocio
  const negocio = useNegocio();

  function handleSeleccionMapa(c: [number, number], dir: string) {
    setCoords(c);
    setDireccion(dir);
    setError("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!cliente.trim() || alitas < 1) return;
    if (!coords) {
      setError("Fija el punto de entrega en el mapa.");
      return;
    }

    setEnviando(true);
    try {
      await api.crearPedido({
        latDestino: coords[0],
        lngDestino: coords[1],
        direccionDestino:
          direccion.slice(0, 200) || `${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}`,
        productos: [
          {
            nombre: `${alitas} alitas - ${salsa}`,
            cliente: cliente.trim(),
            telefono: telefono.trim(),
            notas: notas.trim() || undefined,
          },
        ],
        latOrigen: negocio.lat,
        lngOrigen: negocio.lng,
      });
      onClose();
    } catch {
      setError("Error al guardar el pedido. Intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Overlay onClose={onClose} tituloId="dlg-nuevo-pedido">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <h2 id="dlg-nuevo-pedido" className="text-xl font-semibold">
            Nuevo pedido de alitas
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Completa los datos del cliente y la salsa.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Nombre del cliente">
            <input
              required
              maxLength={100}
              value={cliente}
              onChange={(e) => setCliente(e.target.value)}
              className={clsInput}
            />
          </Campo>
          <Campo label="Teléfono">
            <input
              maxLength={40}
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className={clsInput}
              placeholder="+51 999 999 999"
            />
          </Campo>
          <Campo label="Cantidad de alitas">
            <input
              required
              type="number"
              min={1}
              max={200}
              value={alitas}
              onChange={(e) => setAlitas(parseInt(e.target.value || "0", 10))}
              className={clsInput}
            />
          </Campo>
          <Campo label="Salsa">
            <select
              value={salsa}
              onChange={(e) => setSalsa(e.target.value as Sauce)}
              className={clsInput}
            >
              {SAUCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Campo>
          <Campo label="Notas" completo>
            <input
              maxLength={200}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              className={clsInput}
              placeholder="Tocar dos veces, ranch extra…"
            />
          </Campo>
        </div>

        {/* Selector de ubicación en mapa */}
        <div className="space-y-2">
          <p className="text-sm font-medium">Punto de entrega</p>
          <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <span className="text-accent" aria-hidden="true">
              📍
            </span>
            {coords ? (
              <span className="min-w-0 break-words text-foreground">
                {direccion || `${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}`}
              </span>
            ) : (
              <span>Toca el mapa o arrastra el pin para fijar el punto de entrega</span>
            )}
          </div>
          <MapaSelectorUbicacion onSeleccion={handleSeleccionMapa} altura={280} />
        </div>

        {error && <MensajeError>{error}</MensajeError>}

        <PieDialog>
          <button type="button" onClick={onClose} disabled={enviando} className={clsBtnSecundario}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={enviando}
            className={`${clsBtnAccent} inline-flex items-center justify-center gap-2 disabled:opacity-60`}
          >
            {enviando ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Guardando…
              </>
            ) : (
              "Registrar pedido"
            )}
          </button>
        </PieDialog>
      </form>
    </Overlay>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// COMPONENTES COMPARTIDOS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Contenedor de modal con fondo oscuro.
 * Mobile: bottom sheet (pegado abajo, esquinas superiores redondeadas, máx 92dvh).
 * sm+: diálogo centrado. El cuerpo hace scroll interno; los botones de acción
 * van en <PieDialog>, que queda sticky al fondo del panel.
 * Cierra con Escape y con click en el backdrop.
 */
function Overlay({
  children,
  onClose,
  titulo,
  tituloId,
  ancho = "lg",
}: {
  children: React.ReactNode;
  onClose: () => void;
  /** Etiqueta accesible si el diálogo no tiene un encabezado visible con id */
  titulo?: string;
  /** id del <h2> visible del diálogo (aria-labelledby) */
  tituloId?: string;
  /** Ancho máximo en sm+ ("3xl" para diálogos con mapa) */
  ancho?: "lg" | "3xl";
}) {
  // Ref para no re-suscribir el listener en cada render (onClose suele ser inline)
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCloseRef.current();
    }
    document.addEventListener("keydown", onKey);
    // Bloquea el scroll del body mientras el modal está abierto
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflowPrevio;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        aria-label={tituloId ? undefined : titulo}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-[var(--shadow-elegant)] sm:rounded-2xl ${ancho === "3xl" ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
      >
        {/* Asa visual del bottom sheet (solo móvil) */}
        <div aria-hidden="true" className="flex justify-center pt-2 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-6 sm:pt-6">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * Pie de acciones de un diálogo: sticky al fondo del área scrolleable del Overlay.
 * Mobile: botones full-width apilados (primario arriba); sm+: alineados a la derecha.
 */
function PieDialog({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 -mx-4 mt-5 flex flex-col-reverse gap-2 border-t border-border bg-card px-4 pt-3 pb-safe-3 sm:-mx-6 sm:flex-row sm:justify-end sm:gap-3 sm:px-6 [&>button]:w-full sm:[&>button]:w-auto">
      {children}
    </div>
  );
}

/** Mensaje de error de formulario/diálogo (anunciado por lectores de pantalla) */
function MensajeError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  );
}

/** Diálogo de confirmación genérico */
function ConfirmDialog({
  mensaje,
  detalle,
  labelConfirmar = "Confirmar",
  destructivo = false,
  onConfirmar,
  onCancelar,
}: {
  mensaje: string;
  detalle?: string;
  labelConfirmar?: string;
  destructivo?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  return (
    <Overlay onClose={onCancelar} tituloId="confirm-dialog-titulo">
      <div className="space-y-4">
        <h2 id="confirm-dialog-titulo" className="text-base font-semibold">
          {mensaje}
        </h2>
        {detalle && <p className="text-sm text-muted-foreground">{detalle}</p>}
      </div>
      <PieDialog>
        <button onClick={onCancelar} className={clsBtnSecundario}>
          Cancelar
        </button>
        <button
          onClick={onConfirmar}
          className={
            destructivo
              ? "rounded-md bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              : clsBtnAccent
          }
        >
          {labelConfirmar}
        </button>
      </PieDialog>
    </Overlay>
  );
}

/** Avatar circular con iniciales */
function Avatar({
  nombre,
  activo,
  size = "md",
}: {
  nombre: string;
  activo: boolean;
  size?: "md" | "lg";
}) {
  const initiales = nombre
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  const dim = size === "lg" ? "h-12 w-12 text-base" : "h-9 w-9 text-sm";
  return (
    <span
      className={`grid flex-none place-items-center rounded-full font-semibold ${dim} ${
        activo ? "bg-accent/20 text-accent" : "bg-muted text-muted-foreground"
      }`}
    >
      {initiales || "?"}
    </span>
  );
}

/** Pastilla estado activo/inactivo */
function PastillaActivo({ activo }: { activo: boolean }) {
  return (
    <span
      aria-label={activo ? "Estado: activo" : "Estado: inactivo"}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
        activo
          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
          : "bg-muted text-muted-foreground"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${activo ? "bg-emerald-500" : "bg-muted-foreground"}`}
      />
      {activo ? "Activo" : "Inactivo"}
    </span>
  );
}

/** Select inline para cambiar el estado de un pedido */
const ESTADOS_PEDIDO: { value: OrderStatus; label: string }[] = [
  { value: "sin_asignar", label: "Sin asignar" },
  { value: "asignado", label: "Asignado" },
  { value: "en_camino", label: "En camino" },
  { value: "entregado", label: "Entregado" },
  { value: "cancelado", label: "Cancelado" },
];

const ESTADO_COLOR: Record<string, string> = {
  sin_asignar: "bg-muted text-muted-foreground border-border",
  asignado: "bg-accent/15 text-accent border-accent/30",
  en_camino: "bg-primary/15 text-primary border-primary/30",
  entregado: "bg-emerald-500/15 text-emerald-700 border-emerald-400/30 dark:text-emerald-300",
};

function SelectEstado({
  estado,
  onChange,
}: {
  estado: string;
  onChange: (s: OrderStatus) => void;
}) {
  return (
    <select
      value={estado}
      aria-label="Cambiar estado del pedido"
      onChange={(e) => onChange(e.target.value as OrderStatus)}
      className={`min-h-11 w-full min-w-0 rounded-md border px-2 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-ring/40 lg:min-h-0 lg:w-auto ${
        ESTADO_COLOR[estado] ?? "bg-muted text-muted-foreground border-border"
      }`}
    >
      {ESTADOS_PEDIDO.map((s) => (
        <option key={s.value} value={s.value}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

/**
 * Tab de navegación entre secciones. Siempre muestra ícono + texto completo (sin truncar);
 * en móvil la barra hace scroll horizontal con snap y la tab activa se auto-desplaza a la vista.
 */
function NavBtn({
  activo,
  onClick,
  icon,
  label,
  extraLabel,
}: {
  activo: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  /** Texto adicional solo para lectores de pantalla (p.ej. contador de no leídas) */
  extraLabel?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  // Al activarse, asegura que la tab quede visible dentro del scroller horizontal
  useEffect(() => {
    if (activo) ref.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activo]);

  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      id={`tab-${label}`}
      onClick={onClick}
      aria-selected={activo}
      aria-controls="admin-panel"
      className={`inline-flex shrink-0 snap-start items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:gap-2 sm:px-4 ${
        activo
          ? "border-accent text-accent"
          : "border-transparent text-muted-foreground hover:text-foreground"
      }`}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
      <span>{label}</span>
      {extraLabel && <span className="sr-only">{extraLabel}</span>}
    </button>
  );
}

// ─── Helpers de tabla ─────────────────────────────────────────────────────────

function Encabezado({
  children,
  className = "",
  onClick,
  sorted,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  sorted?: "asc" | "desc" | null;
}) {
  if (onClick) {
    // Ordenable: botón dentro del th para que sea accesible por teclado
    return (
      <th
        scope="col"
        aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}
        className={`px-4 py-3 text-xs font-semibold uppercase tracking-wide ${className}`}
      >
        <button
          type="button"
          onClick={onClick}
          className="inline-flex min-h-8 items-center gap-1 rounded-sm uppercase tracking-wide select-none hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {children}
          <span aria-hidden="true" className="text-[10px] leading-none text-muted-foreground/70">
            {sorted === "asc" ? "▲" : sorted === "desc" ? "▼" : "↕"}
          </span>
        </button>
      </th>
    );
  }
  return (
    <th
      scope="col"
      className={`px-4 py-3 text-xs font-semibold uppercase tracking-wide ${className}`}
    >
      {children}
    </th>
  );
}
function Celda({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <td className={`px-4 py-3 align-middle ${className}`}>{children}</td>;
}

// ─── Helpers de vista móvil (cards en lugar de tablas) ───────────────────────

/** Card de una fila de tabla en móvil */
function CardMovil({ children }: { children: React.ReactNode }) {
  return (
    <li className="min-w-0 rounded-lg border border-border bg-background/60 p-3 text-sm">
      {children}
    </li>
  );
}

/** Par etiqueta/valor dentro de una CardMovil (usar dentro de un <dl>) */
function DatoCard({
  etiqueta,
  children,
  completo,
}: {
  etiqueta: string;
  children: React.ReactNode;
  completo?: boolean;
}) {
  return (
    <div className={`min-w-0 ${completo ? "col-span-full" : ""}`}>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {etiqueta}
      </dt>
      <dd className="mt-0.5 break-words text-sm">{children}</dd>
    </div>
  );
}

/** Estado vacío de una lista/tabla */
function VacioLista({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

/** Badge de alerta de desempeño del ranking */
function BadgeDesempeno({ bajo }: { bajo: boolean }) {
  return bajo ? (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
      <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Atención
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
      OK
    </span>
  );
}

function ResumenProductos({ raw }: { raw: string | null | undefined }) {
  if (!raw) return <span className="text-muted-foreground">—</span>;
  try {
    const lista = JSON.parse(raw);
    const p0 = Array.isArray(lista) ? lista[0] : lista;
    if (!p0) return <span className="text-muted-foreground">—</span>;

    // Formato cliente: { alitas, salsa, notas }
    if (p0.alitas) {
      const texto = `${p0.alitas} alitas${p0.salsa ? ` · ${p0.salsa}` : ""}`;
      return (
        <div className="space-y-0.5">
          <div className="text-xs font-medium">{texto}</div>
          {p0.notas && (
            <div className="text-[10px] text-muted-foreground break-words lg:max-w-[10rem] lg:truncate">
              {p0.notas}
            </div>
          )}
        </div>
      );
    }
    // Formato admin: { nombre, cliente, notas }
    if (p0.nombre) {
      return (
        <div className="space-y-0.5">
          <div className="text-xs font-medium break-words lg:max-w-[10rem] lg:truncate">
            {p0.nombre}
          </div>
          {p0.notas && (
            <div className="text-[10px] text-muted-foreground break-words lg:max-w-[10rem] lg:truncate">
              {p0.notas}
            </div>
          )}
        </div>
      );
    }
    // Fallback legible
    const resumen = Object.entries(p0)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join(" · ");
    return (
      <div className="text-xs break-words lg:max-w-[10rem] lg:truncate" title={resumen}>
        {resumen || "—"}
      </div>
    );
  } catch {
    return (
      <span className="text-[10px] text-muted-foreground break-words lg:max-w-[10rem] lg:truncate">
        {raw}
      </span>
    );
  }
}

// ─── Helpers de formulario ────────────────────────────────────────────────────

// min-h-11 en móvil (target táctil 44px), min-h-10 en sm+
const clsInput =
  "min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none ring-ring/30 transition focus:border-ring focus:ring-2 sm:min-h-10";
const clsBtnAccent =
  "rounded-md bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const clsBtnSecundario =
  "rounded-md border border-border px-4 py-2 text-sm font-medium transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Campo({
  label,
  children,
  completo,
}: {
  label: string;
  children: React.ReactNode;
  completo?: boolean;
}) {
  return (
    <label className={`block min-w-0 space-y-1.5 ${completo ? "sm:col-span-2" : ""}`}>
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// ANÁLISIS DE RETRASOS (HU029)
// ═══════════════════════════════════════════════════════════════════════════════

const NOMBRE_PARAMETRO: Record<string, string> = { beta: "β (beta)", iterations: "Iteraciones" };

function AnalisisRetrasos() {
  const [datos, setDatos] = useState<import("@/lib/api").AnalisisRetrasosApi | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ejecutando, setEjecutando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    api
      .analisisRetrasos()
      .then(setDatos)
      .catch(() => setError("No se pudo cargar el análisis de retrasos."))
      .finally(() => setCargando(false));
  }, []);

  async function ejecutar() {
    setEjecutando(true);
    setError(null);
    setAviso(null);
    try {
      const r = await api.ejecutarAnalisisRetrasos();
      setDatos(r);
      const n = r.alertasCreadas ?? 0;
      setAviso(
        n > 0
          ? `Análisis ejecutado: ${n} alerta${n === 1 ? "" : "s"} nueva${n === 1 ? "" : "s"} en Alertas.`
          : "Análisis ejecutado: sin alertas nuevas.",
      );
    } catch {
      setError("No se pudo ejecutar el análisis. Intenta de nuevo.");
    }
    setEjecutando(false);
  }

  const grupos = (titulo: string, filas: import("@/lib/api").GrupoRetrasoApi[]) => (
    <div className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold">{titulo}</h3>
      {filas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin entregas en el período.</p>
      ) : (
        <ul className="space-y-2">
          {filas.map((g) => (
            <li
              key={g.id}
              className={`rounded-lg border p-3 ${g.demoraRecurrente ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/30"}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words text-sm font-medium">{g.nombre}</span>
                {g.demoraRecurrente && (
                  <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">
                    Demora recurrente
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                {g.entregas} entrega{g.entregas === 1 ? "" : "s"} · Real {g.realMin} min · Estimado{" "}
                {g.estimadoMin} min ·{" "}
                <span className={g.retrasoPct > 30 ? "font-semibold text-destructive" : ""}>
                  {g.retrasoPct > 0 ? "+" : ""}
                  {g.retrasoPct} %
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Análisis de retrasos</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Últimos {datos?.dias ?? 30} días · tiempo real promedio (asignación → entrega) frente al
            estimado (el mayor entre los 20 min comunicados al cliente y el trayecto a 25 km/h con
            el factor de tráfico). Demora recurrente: más de 30 % con 3 o más entregas. Se ejecuta
            automáticamente cada día.
          </p>
        </div>
        <button
          type="button"
          onClick={ejecutar}
          disabled={ejecutando || cargando}
          className={`${clsBtnAccent} w-full shrink-0 sm:w-auto`}
        >
          {ejecutando ? "Analizando…" : "Ejecutar análisis ahora"}
        </button>
      </div>
      {aviso && (
        <p
          role="status"
          className="mb-3 rounded-md bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {aviso}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {cargando ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Analizando entregas…
        </p>
      ) : datos ? (
        <div className="space-y-5">
          <p className="text-sm text-muted-foreground">
            Entregas analizadas:{" "}
            <strong className="text-foreground">{datos.entregasAnalizadas}</strong>
          </p>
          <div className="grid gap-5 lg:grid-cols-2">
            {grupos("Por zona (distancia al local)", datos.zonas)}
            {grupos("Por repartidor", datos.repartidores)}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Recomendación de parámetros del ACO</h3>
            {datos.recomendaciones.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {datos.demoras.some((dm) => dm.tipo === "zona")
                  ? "Los parámetros ya están en sus valores máximos recomendados: revisa la asignación de pedidos y los tiempos de preparación."
                  : "Sin demoras recurrentes por zona: no se sugieren cambios en la configuración."}
              </p>
            ) : (
              <ul className="space-y-2">
                {datos.recomendaciones.map((r) => (
                  <li
                    key={r.parametro}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
                  >
                    <strong>
                      {NOMBRE_PARAMETRO[r.parametro] ?? r.parametro}: de {r.actual} a {r.sugerido}
                    </strong>
                    <span className="block text-xs text-muted-foreground">{r.motivo}</span>
                  </li>
                ))}
                <li className="text-xs text-muted-foreground">
                  Puedes aplicarlas en Configuración ACO.
                </li>
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SECCIÓN: ALERTAS DE BAJO DESEMPEÑO (HU013 Esc.3 / HU022)
// ═══════════════════════════════════════════════════════════════════════════════

const TIPO_ALERTA: Record<string, string> = {
  calificacion_baja: "Calificación baja",
  incidencia: "Incidencia",
  retraso_recurrente: "Demora recurrente",
};

function SeccionAlertas({ onCambio }: { onCambio?: () => void }) {
  const [alertas, setAlertas] = useState<import("@/lib/api").AlertaAdmin[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);

  const cargar = () => {
    setCargando(true);
    api
      .listarAlertas()
      .then(setAlertas)
      .catch(() => setError("No se pudieron cargar las alertas."))
      .finally(() => setCargando(false));
  };

  useEffect(() => {
    cargar();
  }, []);

  // La alerta solo se marca como leída si el servidor lo confirmó
  const marcarTodas = async () => {
    setErrorAccion(null);
    try {
      await api.leerTodasAlertas();
      setAlertas((prev) => prev.map((a) => ({ ...a, Leida: true })));
      onCambio?.();
    } catch {
      setErrorAccion("No se pudieron marcar las alertas. Intenta de nuevo.");
    }
  };

  const marcarUna = async (id: number) => {
    setErrorAccion(null);
    try {
      await api.leerAlerta(id);
      setAlertas((prev) => prev.map((a) => (a.Id_Alerta === id ? { ...a, Leida: true } : a)));
      onCambio?.();
    } catch {
      setErrorAccion("No se pudo marcar la alerta. Intenta de nuevo.");
    }
  };

  const noLeidas = alertas.filter((a) => !a.Leida).length;

  if (cargando) {
    return (
      <div role="status" className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" /> Cargando alertas…
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="flex flex-col gap-3 rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </span>
        <button
          type="button"
          onClick={() => {
            setError(null);
            cargar();
          }}
          className={`${clsBtnSecundario} w-full text-foreground sm:w-auto`}
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold sm:text-2xl">Alertas de desempeño</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Alertas automáticas por calificación baja, incidencias reportadas y demoras recurrentes
            {noLeidas > 0 && (
              <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">
                {noLeidas} sin leer
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button type="button" onClick={cargar} className={`${clsBtnSecundario} w-full sm:w-auto`}>
            Actualizar
          </button>
          {noLeidas > 0 && (
            <button
              type="button"
              onClick={marcarTodas}
              className={`${clsBtnAccent} w-full sm:w-auto`}
            >
              Marcar todas como leídas
            </button>
          )}
        </div>
      </div>

      {errorAccion && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {errorAccion}
        </p>
      )}

      {alertas.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          <Bell className="mx-auto mb-3 h-8 w-8 opacity-30" aria-hidden="true" />
          <p className="font-semibold text-foreground">No hay alertas</p>
          <p className="mx-auto mt-1 max-w-sm leading-relaxed">
            Todas las entregas recientes tienen calificación de 3 o más. Aquí aparecerán las
            entregas con calificación baja, las incidencias que reporten los repartidores y las
            demoras recurrentes que detecte el análisis diario.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {alertas.map((alerta) => (
            <li
              key={alerta.Id_Alerta}
              className={`rounded-lg border p-3 transition sm:p-4 ${
                alerta.Leida
                  ? "border-border bg-card opacity-70"
                  : "border-destructive/40 bg-destructive/5"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Bell
                    aria-hidden="true"
                    className={`mt-0.5 h-4 w-4 shrink-0 ${alerta.Leida ? "text-muted-foreground" : "text-destructive"}`}
                  />
                  <div className="min-w-0">
                    {TIPO_ALERTA[alerta.Tipo] && (
                      <p className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {TIPO_ALERTA[alerta.Tipo]}
                      </p>
                    )}
                    <p className="break-words text-sm font-medium leading-snug">
                      {!alerta.Leida && <span className="sr-only">No leída: </span>}
                      {alerta.Mensaje}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(alerta.Creacion).toLocaleString("es-PE", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>
                {!alerta.Leida && (
                  <button
                    type="button"
                    onClick={() => marcarUna(alerta.Id_Alerta)}
                    title="Marcar como leída"
                    aria-label="Marcar alerta como leída"
                    className="inline-flex min-w-11 shrink-0 items-center justify-center rounded-md border border-border p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
