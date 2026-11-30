/**
 * Gestión de las llaves de acceso del usuario: agregar (Face ID, Touch ID,
 * huella, Windows Hello) y quitar. Se usa en el perfil del cliente y en el
 * botón "Seguridad" del panel del repartidor y del administrador.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Fingerprint, Loader2, ShieldCheck, Trash2, X } from "lucide-react";
import { api, type LlaveApi } from "@/lib/api";
import { fueCancelado, llavesDisponibles, registrarLlave } from "@/lib/llaves";

function fecha(iso: string | null) {
  if (!iso) return "Nunca";
  return new Date(iso).toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Lima",
  });
}

export function LlavesAcceso() {
  const [llaves, setLlaves] = useState<LlaveApi[] | null>(null);
  const [nombre, setNombre] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const disponible = llavesDisponibles();

  async function cargar() {
    try {
      setLlaves(await api.misLlaves());
    } catch {
      setLlaves([]);
      setMensaje({ tipo: "error", texto: "No se pudieron cargar tus llaves de acceso." });
    }
  }

  useEffect(() => {
    void cargar();
  }, []);

  async function agregar() {
    setMensaje(null);
    setTrabajando(true);
    try {
      const r = await registrarLlave(nombre.trim() || undefined);
      setNombre("");
      setMensaje({ tipo: "ok", texto: `Listo. Ya puedes ingresar con "${r.nombre}".` });
      await cargar();
    } catch (err) {
      if (!fueCancelado(err)) {
        setMensaje({
          tipo: "error",
          texto:
            err instanceof Error && err.name === "InvalidStateError"
              ? "Este equipo ya tiene una llave registrada para tu cuenta."
              : "No se pudo crear la llave. Intenta de nuevo.",
        });
      }
    } finally {
      setTrabajando(false);
    }
  }

  async function quitar(llave: LlaveApi) {
    if (!window.confirm(`¿Quitar la llave "${llave.nombre}"? Ya no podrás ingresar con ella.`))
      return;
    setMensaje(null);
    try {
      await api.eliminarLlave(llave.id);
      await cargar();
    } catch {
      setMensaje({ tipo: "error", texto: "No se pudo quitar la llave." });
    }
  }

  return (
    <section aria-labelledby="llaves-titulo" className="min-w-0 space-y-4">
      <div className="flex items-center gap-2">
        <Fingerprint className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        <h2 id="llaves-titulo" className="text-lg font-semibold">
          Ingreso sin contraseña
        </h2>
      </div>
      <div className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
        <p className="text-sm text-muted-foreground">
          Ingresa con Face ID, Touch ID, tu huella o Windows Hello. En una computadora también
          puedes escanear un QR con tu celular. Tu huella o tu rostro nunca salen de tu equipo.
        </p>

        {!disponible ? (
          <p className="rounded-md bg-secondary px-3 py-2 text-sm">
            Este navegador no admite llaves de acceso. Prueba con Safari, Chrome o Edge
            actualizados.
          </p>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="llave-nombre">
              Nombre de la llave
            </label>
            <input
              id="llave-nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={100}
              placeholder="Nombre (opcional), p. ej. Mi iPhone"
              className="min-h-11 w-full min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
            />
            <button
              type="button"
              onClick={agregar}
              disabled={trabajando}
              aria-busy={trabajando}
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-md bg-accent sm:w-auto px-4 text-sm font-semibold text-accent-foreground transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {trabajando ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Fingerprint className="h-4 w-4" aria-hidden="true" />
              )}
              Agregar llave de acceso
            </button>
          </div>
        )}

        {mensaje && (
          <p
            role={mensaje.tipo === "error" ? "alert" : "status"}
            className={`rounded-md px-3 py-2 text-sm ${
              mensaje.tipo === "error"
                ? "bg-destructive/10 text-destructive"
                : "bg-green-600/10 text-green-700 dark:text-green-400"
            }`}
          >
            {mensaje.texto}
          </p>
        )}

        {llaves === null ? (
          <p className="text-sm text-muted-foreground">Cargando…</p>
        ) : llaves.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no tienes llaves de acceso.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {llaves.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                <ShieldCheck className="h-5 w-5 shrink-0 text-green-600" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.nombre}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    Creada {fecha(l.creacion)} · Último uso {fecha(l.ultimoUso)}
                    {l.respaldada ? " · Sincronizada" : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => quitar(l)}
                  aria-label={`Quitar la llave ${l.nombre}`}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Botón "Seguridad" para la cabecera del repartidor y del administrador. */
export function BotonSeguridad() {
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    const alPresionar = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", alPresionar);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", alPresionar);
      document.body.style.overflow = overflow;
    };
  }, [abierto]);

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label="Seguridad: ingreso sin contraseña"
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Fingerprint className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Seguridad</span>
      </button>
      {abierto &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
            onClick={(e) => e.target === e.currentTarget && setAbierto(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Seguridad"
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-6"
            >
              <div className="-mb-12 flex justify-end">
                <button
                  type="button"
                  onClick={() => setAbierto(false)}
                  aria-label="Cerrar"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <LlavesAcceso />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
