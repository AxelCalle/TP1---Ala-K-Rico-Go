/**
 * api.ts — Cliente HTTP para el backend Express de Ala K' Rico GO.
 *
 * Usa JWT Bearer tokens almacenados en localStorage.
 * Si no hay backend disponible (ErrorRed), la capa de login cae al mock store.
 */

export const URL_API: string = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

const CLAVE_TOKEN = "akr-jwt-token";

// ─── Errores tipados ──────────────────────────────────────────────────────────

export class ErrorApi extends Error {
  constructor(
    public readonly status: number,
    public readonly codigo: string,
    /** Cuerpo JSON de la respuesta de error (p. ej. intentosRestantes del login) */
    public readonly datos: Record<string, unknown> = {},
  ) {
    super(codigo);
    this.name = "ErrorApi";
  }
}

export class ErrorRed extends Error {
  constructor() {
    super("Sin conexión con el servidor");
    this.name = "ErrorRed";
  }
}

// ─── Tipos ───────────────────────────────────────────────────────────────────

export type UsuarioApi = {
  id: number;
  nombre: string;
  apellido: string;
  email: string;
  role: "admin" | "driver" | "customer";
  idRole: number;
};

export type LlaveApi = {
  id: number;
  nombre: string;
  /** true: sincronizada en iCloud / Google (sirve en los otros equipos del usuario) */
  respaldada: boolean;
  creacion: string;
  ultimoUso: string | null;
};

export type RespuestaLogin = {
  token: string;
  usuario: UsuarioApi;
};

export type DatosRegistro = {
  nombre: string;
  apellido?: string;
  email: string;
  password: string;
  dni?: string;
  telefono?: string;
  idRole?: number;
};

export type PedidoApi = {
  Id_Pedido: number;
  Id_Cliente: number;
  Id_Repartidor: number | null;
  Estado: "sin_asignar" | "asignado" | "en_camino" | "entregado" | "cancelado";
  Lat_Origen: number | null;
  Lng_Origen: number | null;
  Lat_Destino: number;
  Lng_Destino: number;
  Direccion_Destino: string;
  Productos: string | null;
  Total: number | null;
  Creacion_Pedido: string;
  Asignacion_Pedido: string | null;
  Entrega_Pedido: string | null;
  Cancelacion_Pedido: string | null;
  Nombre_Cliente?: string;
  Apellido_Cliente?: string;
  Telf_Cliente?: string | null;
  Nombre_Repartidor?: string;
  Apellido_Repartidor?: string;
  /** Solo llega mientras el pedido está asignado o en camino */
  Telf_Repartidor?: string | null;
};

/** Recorrido GPS real de un día (GET /api/repartidores/:id/recorrido). */
export type RecorridoApi = {
  fecha: string;
  resumen: {
    puntos: number;
    tramos: number;
    distanciaM: number;
    duracionMin: number;
    inicio: string | null;
    fin: string | null;
  };
  puntos: {
    Lat: number;
    Lng: number;
    Precision_M: number | null;
    Id_Pedido: number | null;
    Fecha: string;
  }[];
  entregas: {
    Id_Pedido: number;
    Lat_Destino: number;
    Lng_Destino: number;
    Direccion_Destino: string;
    Entrega_Pedido: string;
    Nombre_Cliente: string | null;
    Apellido_Cliente: string | null;
  }[];
};

/** Trayecto GPS hecho para entregar un pedido (GET /api/pedidos/:id/recorrido). */
export type RecorridoPedidoApi = RecorridoApi & {
  pedido: {
    Id_Pedido: number;
    Estado: PedidoApi["Estado"];
    Id_Repartidor: number | null;
    Asignacion_Pedido: string | null;
    Entrega_Pedido: string | null;
    Nombre_Repartidor: string | null;
    Apellido_Repartidor: string | null;
  };
};

export type RepartidorApi = {
  Id_Usuario: number;
  Nombre_Usuario: string;
  Apellido_Usuario: string;
  Email_Usuario: string;
  DNI_Usuario: string | null;
  Telf_Usuario: string | null;
  Activo_Usuario: boolean;
  Lat: number | null;
  Lng: number | null;
  Ubicacion_Actualizado: string | null;
};

export type NotificacionApi = {
  Id_Notificacion: number;
  Tipo: "pedido_en_camino" | "entregado" | "cancelado" | "asignado" | "sistema";
  Mensaje: string;
  Id_Pedido: number | null;
  Leida: boolean;
  Creacion: string;
};

export type AcoConfigApi = {
  alfa: number;
  beta: number;
  rho: number;
  Q: number;
  numAnts: number;
  iterations: number;
  elite: number;
  tauMin: number;
};

export type DashboardApi = {
  kpis: {
    total_hoy: number;
    activos: number;
    entregados: number;
    cancelados: number;
    avg_minutos: number | null;
    avg_historico: number | null;
    repartidores_activos: number;
  };
  porEstado: { Estado: string; cantidad: number }[];
  recientes: PedidoApi[];
};

export type ReporteTiemposApi = {
  total: number;
  promedio: number | null;
  minimo: number | null;
  maximo: number | null;
  desviacion: number | null;
};

export type EntregaReporteApi = {
  Id_Pedido: number;
  Cliente: string | null;
  Repartidor: string | null;
  Direccion_Destino: string;
  Total: number | null;
  Creacion_Pedido: string;
  Asignacion_Pedido: string;
  Entrega_Pedido: string;
  Minutos: number;
};

export type RankingRepartidorApi = {
  Id_Usuario: number;
  Nombre: string;
  total_pedidos: number;
  entregados: number;
  avg_minutos: number | null;
  /** Promedio general histórico (referencia de la etiqueta "Atención") */
  promedio_general?: number | null;
};

/** Grupo (zona o repartidor) del análisis de retrasos (HU029). */
export type GrupoRetrasoApi = {
  id: string;
  nombre: string;
  entregas: number;
  realMin: number;
  estimadoMin: number;
  retrasoPct: number;
  demoraRecurrente: boolean;
};

export type AnalisisRetrasosApi = {
  dias: number;
  entregasAnalizadas: number;
  zonas: GrupoRetrasoApi[];
  repartidores: GrupoRetrasoApi[];
  demoras: (GrupoRetrasoApi & { tipo: "zona" | "repartidor" })[];
  recomendaciones: { parametro: string; actual: number; sugerido: number; motivo: string }[];
  alertasCreadas?: number;
};

export type PilotoFaseData = {
  fase: "FIFO" | "ACO";
  descripcion: string;
  n: number;
  tpe_promedio: number | null;
  tpe_min: number | null;
  tpe_max: number | null;
  pct_45min: number | null;
  pedidos_por_ruta?: number;
};

export type PilotoApi = {
  inicio_aco?: string;
  fifo: PilotoFaseData;
  aco: PilotoFaseData;
  mejora: {
    reduccion_min: number;
    reduccion_pct: number;
    mejora_pct_45: number;
  } | null;
};

/** @deprecated — mantenido solo para no romper importaciones antiguas */
export type PilotoFaseApi = PilotoFaseData;

export type AuditoriaApi = {
  Id_Log: number;
  Id_Usuario: number | null;
  Email_Intento: string | null;
  Evento: string;
  Detalle: string | null;
  IP: string | null;
  Timestamp: string;
  Nombre_Usuario: string | null;
  Apellido_Usuario: string | null;
  Email_Usuario: string | null;
};

export type PerfilApi = {
  Id_Usuario: number;
  Nombre_Usuario: string;
  Apellido_Usuario: string;
  Email_Usuario: string;
  DNI_Usuario: string | null;
  Telf_Usuario: string | null;
};

export type GeocacheResultado = {
  cached: boolean;
  Lat?: number;
  Lng?: number;
  Resultado?: string;
};

export type PaginatedResponse<T> = {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
};

export type AlertaAdmin = {
  Id_Alerta: number;
  Tipo: string;
  Mensaje: string;
  Datos: string | null;
  Leida: boolean;
  Creacion: string;
};

/** Configuración del negocio (GET/PUT /api/config/negocio). */
export type NegocioApi = {
  nombre: string;
  direccion: string;
  lat: number;
  lng: number;
  radioKm: number;
  /** Teléfono del local; null si el admin no lo configuró */
  telefono?: string | null;
};

export type CalificacionApi = {
  Id_Calificacion: number;
  Id_Pedido: number;
  Id_Repartidor: number;
  Puntuacion: number;
  Detalle: string | null;
  Creacion: string;
};

// ─── Helper de fetch ─────────────────────────────────────────────────────────

async function solicitar<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${URL_API}${ruta}`, {
      ...opciones,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(opciones.headers ?? {}),
      },
    });
  } catch {
    throw new ErrorRed();
  }

  const datos = await res.json().catch(() => ({ error: "respuesta_invalida" }));

  if (res.status === 401) {
    const error = (datos as { error?: string }).error;
    // Solo es sesión vencida si el middleware rechazó el token. Los demás 401 son
    // credenciales incorrectas (login, contraseña actual al cambiarla o al eliminar
    // la cuenta): se informan sin cerrar la sesión.
    if (error === "Token no proporcionado." || error === "Token inválido o expirado.") {
      const teníaToken = api.obtenerToken() !== null;
      api.limpiarToken();
      if (teníaToken && typeof window !== "undefined") window.location.href = "/login";
      throw new ErrorApi(401, "sesion_expirada", datos as Record<string, unknown>);
    }
    throw new ErrorApi(401, error ?? "no_autorizado", datos as Record<string, unknown>);
  }

  if (!res.ok) {
    throw new ErrorApi(
      res.status,
      (datos as { error?: string }).error ?? "error_desconocido",
      datos as Record<string, unknown>,
    );
  }

  return datos as T;
}

function cabeceraAuth(): Record<string, string> {
  const token = api.obtenerToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── API pública ──────────────────────────────────────────────────────────────

export const api = {
  // ── Token JWT ─────────────────────────────────────────────────────────────
  guardarToken(token: string) {
    if (typeof window !== "undefined") localStorage.setItem(CLAVE_TOKEN, token);
  },
  obtenerToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(CLAVE_TOKEN);
  },
  limpiarToken() {
    if (typeof window !== "undefined") localStorage.removeItem(CLAVE_TOKEN);
  },

  // ── Autenticación ─────────────────────────────────────────────────────────
  async login(email: string, password: string): Promise<RespuestaLogin> {
    return solicitar<RespuestaLogin>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  async registrar(datos: DatosRegistro): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(datos),
    });
  },

  async perfil(): Promise<PerfilApi> {
    return solicitar<PerfilApi>("/api/auth/perfil", { headers: cabeceraAuth() });
  },

  async actualizarPerfil(datos: {
    nombre?: string;
    apellido?: string;
    dni?: string;
    telefono?: string;
  }): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/auth/perfil", {
      method: "PUT",
      headers: cabeceraAuth(),
      body: JSON.stringify(datos),
    });
  },

  async cambiarPassword(passwordActual: string, passwordNuevo: string): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/auth/change-password", {
      method: "POST",
      headers: cabeceraAuth(),
      body: JSON.stringify({ passwordActual, passwordNuevo }),
    });
  },

  /** Elimina (anonimiza) la cuenta del cliente. Pide la contraseña actual. */
  async eliminarCuenta(password: string): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/auth/cuenta", {
      method: "DELETE",
      headers: cabeceraAuth(),
      body: JSON.stringify({ password }),
    });
  },

  // ── Llaves de acceso (Face ID, Touch ID, huella, Windows Hello, QR) ───────
  async opcionesRegistroLlave(): Promise<{ opciones: unknown; desafio: string }> {
    return solicitar("/api/auth/llaves/registro/opciones", {
      method: "POST",
      headers: cabeceraAuth(),
    });
  },
  async verificarRegistroLlave(
    desafio: string,
    respuesta: unknown,
    nombre?: string,
  ): Promise<{ ok: boolean; id: number; nombre: string }> {
    return solicitar("/api/auth/llaves/registro/verificar", {
      method: "POST",
      headers: cabeceraAuth(),
      body: JSON.stringify({ desafio, respuesta, nombre }),
    });
  },
  async misLlaves(): Promise<LlaveApi[]> {
    return solicitar<LlaveApi[]>("/api/auth/llaves", { headers: cabeceraAuth() });
  },
  async eliminarLlave(id: number): Promise<{ ok: boolean }> {
    return solicitar(`/api/auth/llaves/${id}`, { method: "DELETE", headers: cabeceraAuth() });
  },
  async opcionesIngresoLlave(): Promise<{ opciones: unknown; desafio: string }> {
    return solicitar("/api/auth/llaves/ingreso/opciones", { method: "POST" });
  },
  async verificarIngresoLlave(desafio: string, respuesta: unknown): Promise<RespuestaLogin> {
    return solicitar<RespuestaLogin>("/api/auth/llaves/ingreso/verificar", {
      method: "POST",
      body: JSON.stringify({ desafio, respuesta }),
    });
  },

  async resetPassword(email: string, passwordNuevo: string): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ email, passwordNuevo }),
    });
  },

  async ping(): Promise<boolean> {
    try {
      await solicitar("/api/health");
      return true;
    } catch {
      return false;
    }
  },

  // ── Pedidos ───────────────────────────────────────────────────────────────
  async listarPedidos(): Promise<PedidoApi[]> {
    return solicitar<PedidoApi[]>("/api/pedidos", { headers: cabeceraAuth() });
  },

  async listarPedidosAdmin(params?: {
    page?: number;
    pageSize?: number;
    estado?: string;
    grupo?: "activos" | "completados";
    sortBy?: "id" | "fecha" | "estado";
    sortDir?: "asc" | "desc";
  }): Promise<PaginatedResponse<PedidoApi>> {
    const qs = new URLSearchParams();
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    if (params?.estado) qs.set("estado", params.estado);
    if (params?.grupo) qs.set("grupo", params.grupo);
    if (params?.sortBy) qs.set("sortBy", params.sortBy);
    if (params?.sortDir) qs.set("sortDir", params.sortDir);
    const raw = await solicitar<PaginatedResponse<PedidoApi> | PedidoApi[]>(
      `/api/pedidos?${qs.toString()}`,
      { headers: cabeceraAuth() },
    );
    if (Array.isArray(raw)) {
      return { items: raw, page: 1, pageSize: raw.length, totalItems: raw.length, totalPages: 1 };
    }
    return raw;
  },

  async obtenerPedido(id: number): Promise<PedidoApi> {
    return solicitar<PedidoApi>(`/api/pedidos/${id}`, { headers: cabeceraAuth() });
  },

  /** Trayecto GPS real hecho para entregar este pedido (admin o su repartidor). */
  async obtenerRecorridoPedido(id: number): Promise<RecorridoPedidoApi> {
    return solicitar<RecorridoPedidoApi>(`/api/pedidos/${id}/recorrido`, {
      headers: cabeceraAuth(),
    });
  },

  async crearPedido(datos: {
    latDestino: number;
    lngDestino: number;
    direccionDestino: string;
    productos?: unknown[];
    total?: number;
    latOrigen?: number;
    lngOrigen?: number;
  }): Promise<{ ok: boolean; id: number }> {
    return solicitar<{ ok: boolean; id: number }>("/api/pedidos", {
      method: "POST",
      headers: cabeceraAuth(),
      body: JSON.stringify(datos),
    });
  },

  async cambiarEstadoPedido(id: number, estado: string): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/pedidos/${id}/estado`, {
      method: "PATCH",
      headers: cabeceraAuth(),
      body: JSON.stringify({ estado }),
    });
  },

  async asignarPedido(idPedido: number, idRepartidor: number | null): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/pedidos/${idPedido}/asignar`, {
      method: "PATCH",
      headers: cabeceraAuth(),
      body: JSON.stringify({ idRepartidor }),
    });
  },

  async limpiarAtascados(): Promise<{ ok: boolean; cancelados: number }> {
    return solicitar<{ ok: boolean; cancelados: number }>("/api/pedidos/limpiar-atascados", {
      method: "POST",
      headers: cabeceraAuth(),
    });
  },

  async reportarIncidencia(
    idPedido: number,
    tipo: string,
    detalle?: string,
  ): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/pedidos/${idPedido}/incidencia`, {
      method: "POST",
      headers: cabeceraAuth(),
      body: JSON.stringify({ tipo, detalle }),
    });
  },

  // ── Repartidores ──────────────────────────────────────────────────────────
  async listarRepartidores(): Promise<RepartidorApi[]> {
    return solicitar<RepartidorApi[]>("/api/repartidores", { headers: cabeceraAuth() });
  },

  async crearRepartidor(datos: {
    nombre: string;
    apellido?: string;
    email: string;
    dni: string;
    telefono?: string;
  }): Promise<{ ok: boolean; id: number; passwordAuto: string }> {
    return solicitar<{ ok: boolean; id: number; passwordAuto: string }>("/api/repartidores", {
      method: "POST",
      headers: cabeceraAuth(),
      body: JSON.stringify(datos),
    });
  },

  async editarRepartidor(
    id: number,
    datos: {
      nombre: string;
      apellido?: string;
      email: string;
      dni?: string;
      telefono?: string;
    },
  ): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/repartidores/${id}`, {
      method: "PUT",
      headers: cabeceraAuth(),
      body: JSON.stringify(datos),
    });
  },

  async toggleRepartidor(id: number): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/repartidores/${id}/toggle`, {
      method: "PATCH",
      headers: cabeceraAuth(),
    });
  },

  /** Última posición + punto del historial (AKR_Recorrido). */
  async actualizarUbicacion(
    idRepartidor: number,
    lat: number,
    lng: number,
    extra: { precision?: number; idPedido?: number } = {},
  ): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/repartidores/${idRepartidor}/ubicacion`, {
      method: "PUT",
      headers: cabeceraAuth(),
      body: JSON.stringify({ lat, lng, ...extra }),
    });
  },

  /** Recorrido GPS real de un día (hora de Lima, "YYYY-MM-DD"). Admin o el propio repartidor. */
  async obtenerRecorrido(idRepartidor: number, fecha: string): Promise<RecorridoApi> {
    return solicitar<RecorridoApi>(
      `/api/repartidores/${idRepartidor}/recorrido?fecha=${encodeURIComponent(fecha)}`,
      { headers: cabeceraAuth() },
    );
  },

  async obtenerUbicacion(
    idRepartidor: number,
  ): Promise<{ Lat: number; Lng: number; Actualizado: string }> {
    return solicitar<{ Lat: number; Lng: number; Actualizado: string }>(
      `/api/repartidores/${idRepartidor}/ubicacion`,
      { headers: cabeceraAuth() },
    );
  },

  // ── Notificaciones ────────────────────────────────────────────────────────
  async listarNotificaciones(): Promise<NotificacionApi[]> {
    return solicitar<NotificacionApi[]>("/api/notificaciones", { headers: cabeceraAuth() });
  },

  async marcarTodasLeidas(): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/notificaciones/leer-todas", {
      method: "PATCH",
      headers: cabeceraAuth(),
    });
  },

  async marcarNotifLeida(id: number): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/notificaciones/${id}/leer`, {
      method: "PATCH",
      headers: cabeceraAuth(),
    });
  },

  // ── Geocaché ──────────────────────────────────────────────────────────────
  async buscarGeocache(query: string): Promise<GeocacheResultado> {
    return solicitar<GeocacheResultado>(`/api/geocache?q=${encodeURIComponent(query)}`, {
      headers: cabeceraAuth(),
    });
  },

  async guardarGeocache(datos: {
    query: string;
    lat: number;
    lng: number;
    resultado?: unknown;
  }): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/geocache", {
      method: "POST",
      headers: cabeceraAuth(),
      body: JSON.stringify(datos),
    });
  },

  // ── Auditoría ─────────────────────────────────────────────────────────────
  async listarAuditoria(params?: {
    evento?: string;
    usuario?: string;
    desde?: string;
    hasta?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResponse<AuditoriaApi>> {
    const qs = new URLSearchParams();
    if (params?.evento) qs.set("evento", params.evento);
    if (params?.usuario) qs.set("usuario", params.usuario);
    if (params?.desde) qs.set("desde", params.desde);
    if (params?.hasta) qs.set("hasta", params.hasta);
    if (params?.page) qs.set("page", String(params.page));
    if (params?.pageSize) qs.set("pageSize", String(params.pageSize));
    return solicitar<PaginatedResponse<AuditoriaApi>>(`/api/auditoria?${qs.toString()}`, {
      headers: cabeceraAuth(),
    });
  },

  async eventosAuditoria(): Promise<string[]> {
    return solicitar<string[]>("/api/auditoria/eventos", { headers: cabeceraAuth() });
  },

  // ── Reportes ──────────────────────────────────────────────────────────────
  async dashboard(): Promise<DashboardApi> {
    return solicitar<DashboardApi>("/api/reportes/dashboard", { headers: cabeceraAuth() });
  },

  async reporteTiempos(params?: { desde?: string; hasta?: string }): Promise<ReporteTiemposApi> {
    const qs = new URLSearchParams();
    if (params?.desde) qs.set("desde", params.desde);
    if (params?.hasta) qs.set("hasta", params.hasta);
    return solicitar<ReporteTiemposApi>(`/api/reportes/tiempos?${qs.toString()}`, {
      headers: cabeceraAuth(),
    });
  },

  async reporteEntregas(params?: { desde?: string; hasta?: string }): Promise<EntregaReporteApi[]> {
    const qs = new URLSearchParams();
    if (params?.desde) qs.set("desde", params.desde);
    if (params?.hasta) qs.set("hasta", params.hasta);
    return solicitar<EntregaReporteApi[]>(`/api/reportes/entregas?${qs.toString()}`, {
      headers: cabeceraAuth(),
    });
  },

  async reporteRepartidores(): Promise<RankingRepartidorApi[]> {
    return solicitar<RankingRepartidorApi[]>("/api/reportes/repartidores", {
      headers: cabeceraAuth(),
    });
  },

  async reporteZonas(): Promise<
    { lat: number; lng: number; frecuencia: number; avg_minutos: number | null }[]
  > {
    return solicitar("/api/reportes/zonas", { headers: cabeceraAuth() });
  },

  async reportePiloto(): Promise<PilotoApi> {
    return solicitar<PilotoApi>("/api/reportes/piloto", { headers: cabeceraAuth() });
  },

  // ── Config ACO ────────────────────────────────────────────────────────────
  async obtenerAcoConfig(): Promise<AcoConfigApi> {
    return solicitar<AcoConfigApi>("/api/config/aco", { headers: cabeceraAuth() });
  },

  async guardarAcoConfig(config: Partial<AcoConfigApi>): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/config/aco", {
      method: "PUT",
      headers: cabeceraAuth(),
      body: JSON.stringify(config),
    });
  },

  // ── Rutas por calles (Mapbox con tráfico u OSRM, según el backend) ─────────
  async rutaPorCalles(puntos: string): Promise<import("./rutas").RespuestaRuta> {
    return solicitar<import("./rutas").RespuestaRuta>(
      `/api/rutas?puntos=${encodeURIComponent(puntos)}`,
      { headers: cabeceraAuth() },
    );
  },

  /** Tiempos de viaje (segundos) entre todos los pares de puntos "lng,lat;…" (2 a 10). */
  async matrizTiempos(puntos: string): Promise<import("./rutas").RespuestaMatriz> {
    return solicitar<import("./rutas").RespuestaMatriz>(
      `/api/rutas/matriz?puntos=${encodeURIComponent(puntos)}`,
      { headers: cabeceraAuth() },
    );
  },

  // ── Configuración del negocio (ubicación del local, cobertura) ────────────
  async obtenerNegocio(): Promise<NegocioApi> {
    return solicitar<NegocioApi>("/api/config/negocio");
  },

  async guardarNegocio(datos: NegocioApi): Promise<{ ok: boolean; negocio: NegocioApi }> {
    return solicitar<{ ok: boolean; negocio: NegocioApi }>("/api/config/negocio", {
      method: "PUT",
      headers: cabeceraAuth(),
      body: JSON.stringify(datos),
    });
  },

  // ── Alertas de administrador ──────────────────────────────────────────────
  async listarAlertas(): Promise<AlertaAdmin[]> {
    return solicitar<AlertaAdmin[]>("/api/alertas", { headers: cabeceraAuth() });
  },

  async alertasNoLeidas(): Promise<{ total: number }> {
    return solicitar<{ total: number }>("/api/alertas/no-leidas", { headers: cabeceraAuth() });
  },

  /** Análisis de retrasos de los últimos 30 días (sin registrar alertas). */
  async analisisRetrasos(): Promise<AnalisisRetrasosApi> {
    return solicitar<AnalisisRetrasosApi>("/api/reportes/analisis", { headers: cabeceraAuth() });
  },

  /** Ejecuta el análisis ahora y registra las alertas de demora recurrente. */
  async ejecutarAnalisisRetrasos(): Promise<AnalisisRetrasosApi> {
    return solicitar<AnalisisRetrasosApi>("/api/reportes/analisis", {
      method: "POST",
      headers: cabeceraAuth(),
    });
  },

  async leerAlerta(id: number): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>(`/api/alertas/${id}/leer`, {
      method: "PATCH",
      headers: cabeceraAuth(),
    });
  },

  async leerTodasAlertas(): Promise<{ ok: boolean }> {
    return solicitar<{ ok: boolean }>("/api/alertas/leer-todas", {
      method: "PATCH",
      headers: cabeceraAuth(),
    });
  },

  // ── Calificaciones de repartidor ──────────────────────────────────────────
  async listarCalificaciones(idRepartidor: number): Promise<CalificacionApi[]> {
    return solicitar<CalificacionApi[]>(`/api/repartidores/${idRepartidor}/calificaciones`, {
      headers: cabeceraAuth(),
    });
  },
};
