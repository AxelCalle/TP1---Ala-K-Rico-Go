import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { FormEvent, useEffect, useState } from "react";
import { Fingerprint, Loader2 } from "lucide-react";
import { LogoIcon } from "../components/Logo";
import { store } from "@/lib/store";
import { api, ErrorApi, ErrorRed, type RespuestaLogin } from "@/lib/api";
import { fueCancelado, ingresarConLlave, llavesDisponibles } from "@/lib/llaves";
import { correoValido, errorCorreo } from "@/lib/validacion";
import { inputCls, ErrorMsg, TogglePass } from "@/components/FormBits";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Iniciar sesión — Ala K' Rico GO" },
      {
        name: "description",
        content: "Accede a Ala K' Rico GO para gestionar o entregar pedidos.",
      },
    ],
  }),
  component: LoginPage,
});

// ─── Página ───────────────────────────────────────────────────────────────────

function LoginPage() {
  const [modo, setModo] = useState<"login" | "registro">("login");

  return (
    // min-h-dvh: altura real del viewport (respeta barras del navegador y teclado virtual en móvil)
    <div className="grid min-h-dvh md:grid-cols-2">
      {/* Panel lateral decorativo — solo md+. En móvil se reemplaza por la cabecera compacta.
          overflow-hidden contiene el watermark (13rem, nowrap) y las brasas. */}
      <div className="login-panel relative hidden min-w-0 flex-col justify-between overflow-hidden p-8 text-white md:flex lg:p-10">
        {/* Watermark diagonal */}
        <div className="login-watermark" aria-hidden="true">
          ALITAS
        </div>

        {/* Brasas flotantes */}
        {[
          { l: "12%", b: "8%", s: "5px", dur: "3.0s", delay: "0s" },
          { l: "22%", b: "6%", s: "3px", dur: "3.8s", delay: "0.6s" },
          { l: "35%", b: "10%", s: "6px", dur: "2.8s", delay: "1.1s" },
          { l: "48%", b: "5%", s: "4px", dur: "4.0s", delay: "0.3s" },
          { l: "60%", b: "9%", s: "3px", dur: "3.3s", delay: "1.5s" },
          { l: "72%", b: "7%", s: "5px", dur: "2.6s", delay: "0.8s" },
          { l: "83%", b: "4%", s: "4px", dur: "3.6s", delay: "0.2s" },
          { l: "28%", b: "15%", s: "3px", dur: "4.2s", delay: "1.8s" },
          { l: "55%", b: "13%", s: "4px", dur: "3.1s", delay: "2.2s" },
        ].map((e, i) => (
          <span
            key={i}
            className="ember absolute"
            aria-hidden="true"
            style={{
              left: e.l,
              bottom: e.b,
              width: e.s,
              height: e.s,
              ["--dur" as string]: e.dur,
              ["--delay" as string]: e.delay,
            }}
          />
        ))}

        {/* Logo — top */}
        <Link
          to="/"
          aria-label="Ala K' Rico GO — ir al inicio"
          className="relative z-10 flex w-fit items-center gap-2.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <LogoIcon size={38} />
          <span
            className="font-display text-2xl"
            style={{ color: "var(--amber)", letterSpacing: "0.08em" }}
          >
            GO
          </span>
        </Link>

        {/* Headline editorial — bottom */}
        <div className="relative z-10 space-y-4">
          <p
            className="text-xs font-bold uppercase tracking-[0.25em]"
            style={{ color: "var(--amber)" }}
          >
            Delivery de alitas ·
          </p>

          <h2 className="text-4xl font-bold leading-[1.05] tracking-tight text-white lg:text-5xl">
            {modo === "login" ? (
              <>
                Caliente.
                <br />
                <span style={{ color: "var(--flame-lt)" }}>En tu puerta.</span>
              </>
            ) : (
              <>
                Únete
                <br />
                <span style={{ color: "var(--flame-lt)" }}>al sabor.</span>
              </>
            )}
          </h2>

          <p className="max-w-80 text-sm leading-relaxed text-white/55">
            {modo === "login"
              ? "La ruta más rápida desde la parrilla hasta tu casa."
              : "Crea tu cuenta y rastrea tus alitas en tiempo real."}
          </p>
        </div>

        {/* Footer */}
        <p className="relative z-10 text-xs text-white/30"></p>
      </div>

      {/* Columna del formulario. En móvil: cabecera compacta de marca + formulario
          arriba (sin centrar verticalmente, así entra sin scroll en 375×667). */}
      <div className="flex min-w-0 flex-col bg-background">
        {/* Cabecera compacta — solo móvil (conserva marca y paleta del panel) */}
        <header className="login-panel safe-top relative overflow-hidden text-white md:hidden">
          <div className="mx-auto flex w-full max-w-sm items-center justify-between gap-3 px-4 py-3">
            <Link
              to="/"
              aria-label="Ala K' Rico GO — ir al inicio"
              className="flex min-w-0 items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <LogoIcon size={28} />
              <span
                className="font-display text-xl"
                style={{ color: "var(--amber)", letterSpacing: "0.08em" }}
              >
                GO
              </span>
            </Link>
            <p
              className="truncate text-[0.7rem] font-bold uppercase tracking-[0.2em]"
              style={{ color: "var(--amber)" }}
            >
              Delivery de alitas
            </p>
          </div>
        </header>

        <main className="pb-safe-3 flex flex-1 flex-col items-center px-4 pt-5 sm:px-6 sm:pt-8 md:justify-center">
          {modo === "login" ? (
            <FormLogin onCambiarModo={() => setModo("registro")} />
          ) : (
            <FormRegistro onCambiarModo={() => setModo("login")} />
          )}
        </main>
      </div>
    </div>
  );
}

// ─── Formulario Iniciar Sesión ────────────────────────────────────────────────

function FormLogin({ onCambiarModo }: { onCambiarModo: () => void }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verPass, setVerPass] = useState(false);
  const [error, setError] = useState("");
  const [bloqueado, setBloqueado] = useState(false);
  const [bloqueoHasta, setBloqueoHasta] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [cargandoLlave, setCargandoLlave] = useState(false);
  const [conLlaves, setConLlaves] = useState(false);
  useEffect(() => setConLlaves(llavesDisponibles()), []);

  // Al vencer el bloqueo de 15 min se reactiva el botón sin recargar la página
  useEffect(() => {
    if (!bloqueoHasta) return;
    const t = setTimeout(
      () => {
        setBloqueado(false);
        setBloqueoHasta(0);
        setError("");
      },
      Math.max(0, bloqueoHasta - Date.now()),
    );
    return () => clearTimeout(t);
  }, [bloqueoHasta]);

  function mostrarBloqueo(hasta: number) {
    setBloqueado(true);
    setBloqueoHasta(hasta);
    const min = Math.ceil((hasta - Date.now()) / 60_000);
    setError(
      `Cuenta bloqueada por demasiados intentos fallidos. ` +
        `Intenta de nuevo en ${min} minuto${min === 1 ? "" : "s"}.`,
    );
  }

  function entrar(respuesta: RespuestaLogin) {
    api.guardarToken(respuesta.token);
    store.setApiSession(respuesta.usuario);
    navigate({
      to:
        respuesta.usuario.role === "driver"
          ? "/driver"
          : respuesta.usuario.role === "customer"
            ? "/cliente"
            : "/admin",
    });
  }

  // Face ID / Touch ID / huella / Windows Hello, o QR con el celular en una PC
  async function handleLlave() {
    setError("");
    setCargandoLlave(true);
    try {
      entrar(await ingresarConLlave());
    } catch (err) {
      if (fueCancelado(err)) return;
      if (err instanceof ErrorApi && err.status === 401) {
        setError("No reconocimos esa llave de acceso. Ingresa con tu contraseña.");
      } else if (err instanceof ErrorApi && err.status === 429) {
        setError("Demasiados intentos desde esta conexión. Intenta de nuevo en 15 minutos.");
      } else if (err instanceof ErrorRed) {
        setError("Sin conexión con el servidor. Verifica tu conexión e intenta de nuevo.");
      } else {
        setError("No se pudo ingresar con la llave de acceso. Intenta de nuevo.");
      }
    } finally {
      setCargandoLlave(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBloqueado(false);

    if (!correoValido(email) || password.length < 4) {
      setError("Ingresa un correo válido y una contraseña de 4 o más caracteres.");
      return;
    }

    // ── 1. Verificar bloqueo frontal antes de intentar ────────────────────
    const lockedUntil = store.getBloqueo(email.trim());
    if (lockedUntil) {
      mostrarBloqueo(lockedUntil);
      return;
    }

    setCargando(true);

    try {
      // ── 2. Intentar autenticación con el backend real ─────────────────
      const respuesta = await api.login(email.trim(), password);

      // Éxito: guardar token, limpiar intentos fallidos y sincronizar la sesión
      store.limpiarFallos(email.trim());
      api.guardarToken(respuesta.token);
      store.setApiSession(respuesta.usuario);

      navigate({
        to:
          respuesta.usuario.role === "driver"
            ? "/driver"
            : respuesta.usuario.role === "customer"
              ? "/cliente"
              : "/admin",
      });
    } catch (err) {
      if (err instanceof ErrorApi && err.status === 423) {
        // ── Cuenta bloqueada en el servidor (vale en cualquier navegador) ─
        const segundos = Number(err.datos.segundosRestantes) || 15 * 60;
        const hasta = Date.now() + segundos * 1000;
        store.bloquearHasta(email.trim(), hasta);
        mostrarBloqueo(hasta);
      } else if (err instanceof ErrorApi && err.status === 401) {
        // ── Credenciales incorrectas — registrar intento fallido frontal ─
        store.registrarFallo(email.trim());
        // El servidor cuenta los fallos del correo en todos los navegadores
        const delServidor = err.datos.intentosRestantes;
        const restantes =
          typeof delServidor === "number"
            ? Math.min(delServidor, store.remainingAttempts(email.trim()))
            : store.remainingAttempts(email.trim());
        const nuevoBloqueo = store.getBloqueo(email.trim());
        if (nuevoBloqueo) {
          mostrarBloqueo(nuevoBloqueo);
        } else if (restantes <= 2 && restantes > 0) {
          setError(
            `Correo o contraseña incorrectos. ` +
              `Te ${restantes === 1 ? "queda" : "quedan"} ${restantes} intento${restantes === 1 ? "" : "s"} antes de que la cuenta se bloquee 15 min.`,
          );
        } else {
          setError("Correo o contraseña incorrectos.");
        }
      } else if (err instanceof ErrorRed) {
        // ── Sin conexión al servidor ───────────────────────────────────────
        // Admin y repartidores requieren backend — sus credenciales están
        // hasheadas en la base de datos y no pueden verificarse offline.
        setError("Sin conexión con el servidor. Verifica tu conexión e intenta de nuevo.");
      } else if (err instanceof ErrorApi && err.status === 429) {
        // Límite de intentos del servidor (por conexión)
        setError("Demasiados intentos desde esta conexión. Intenta de nuevo en 15 minutos.");
      } else {
        // ── Error inesperado del servidor ──────────────────────────────────
        setError("Error del servidor. Intenta de nuevo en un momento.");
      }
    } finally {
      setCargando(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-labelledby="login-titulo"
      className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-5 shadow-(--shadow-elegant) sm:space-y-5 sm:p-8"
    >
      <div>
        <h1 id="login-titulo" className="text-2xl font-semibold tracking-tight">
          Bienvenido
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Usa tu correo y contraseña para entrar.
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-medium">
          Correo electrónico
        </label>
        <input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          required
          aria-invalid={!!error && !bloqueado}
          aria-describedby={error ? "login-error" : undefined}
          maxLength={120}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            // Otro correo: se quita el aviso de bloqueo del correo anterior
            if (bloqueado) {
              setBloqueado(false);
              setBloqueoHasta(0);
              setError("");
            }
          }}
          className={inputCls}
          placeholder="tu@correo.com"
        />
      </div>

      <div className="space-y-2">
        {/* flex-wrap: a 320px o con zoom el enlace baja de línea en vez de desbordar */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <label htmlFor="password" className="text-sm font-medium">
            Contraseña
          </label>
          <Link
            to="/forgot-password"
            className="-my-1 rounded-sm py-1 text-xs text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <div className="relative">
          <input
            id="password"
            type={verPass ? "text" : "password"}
            autoComplete="current-password"
            enterKeyHint="go"
            required
            maxLength={120}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!error && !bloqueado}
            aria-describedby={error ? "login-error" : undefined}
            className={`${inputCls} pr-11`}
            placeholder="••••••••"
          />
          <TogglePass ver={verPass} toggle={() => setVerPass((v) => !v)} controls="password" />
        </div>
      </div>

      {error && (
        <div
          id="login-error"
          role="alert"
          aria-live="assertive"
          className={`rounded-md px-3 py-2 text-sm ${
            bloqueado
              ? "bg-orange-500/10 text-orange-700 dark:text-orange-400"
              : "bg-destructive/10 text-destructive"
          }`}
        >
          {bloqueado && (
            <span className="mr-1.5" aria-hidden="true">
              🔒
            </span>
          )}
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={bloqueado || cargando}
        aria-busy={cargando}
        className={`${btnPrimary} inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        {cargando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {cargando ? "Verificando…" : "Iniciar sesión"}
      </button>

      {conLlaves && (
        <button
          type="button"
          onClick={handleLlave}
          disabled={cargandoLlave || cargando}
          aria-busy={cargandoLlave}
          className={`${btnSecondary} inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {cargandoLlave ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Fingerprint className="h-4 w-4" aria-hidden="true" />
          )}
          Ingresar con Face ID, huella o QR
        </button>
      )}

      <Divider label="¿Nuevo aquí?" />

      <button type="button" onClick={onCambiarModo} className={btnSecondary}>
        Crear cuenta
      </button>

      <p className="text-center text-xs text-muted-foreground">
        <Link
          to="/"
          className="inline-block rounded-sm py-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span aria-hidden="true">← </span>Volver al inicio
        </Link>
      </p>
    </form>
  );
}

// ─── Formulario Crear Cuenta (solo clientes) ─────────────────────────────────

function FormRegistro({ onCambiarModo }: { onCambiarModo: () => void }) {
  const navigate = useNavigate();
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [verPass, setVerPass] = useState(false);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (nombre.trim().length < 2) {
      setError("Ingresa tu nombre.");
      return;
    }
    if (!correoValido(email)) {
      setError(errorCorreo(email));
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirmar) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setCargando(true);

    try {
      await api.registrar({
        nombre: nombre.trim(),
        apellido: apellido.trim() || undefined,
        email: email.trim(),
        password,
        telefono: phone.trim() || undefined,
        idRole: 3,
      });

      const respuesta = await api.login(email.trim(), password);
      api.guardarToken(respuesta.token);
      store.setApiSession(respuesta.usuario);
      navigate({ to: "/cliente" });
    } catch (err) {
      if (err instanceof ErrorApi && err.status === 409) {
        setError("Ya existe una cuenta con ese correo.");
      } else if (err instanceof ErrorRed) {
        const resultado = store.registerCustomer(nombre.trim(), email.trim(), password, phone);
        if (resultado === "email_taken") {
          setError("Ya existe una cuenta con ese correo.");
          return;
        }
        api.limpiarToken();
        const loginResult = store.login(email.trim(), password);
        if (loginResult.status === "ok") navigate({ to: "/cliente" });
      } else {
        setError("Error del servidor. Intenta de nuevo en un momento.");
      }
    } finally {
      setCargando(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-labelledby="registro-titulo"
      className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-5 shadow-(--shadow-elegant) sm:p-8"
    >
      <div>
        <h1 id="registro-titulo" className="text-2xl font-semibold tracking-tight">
          Crear cuenta
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Regístrate para hacer pedidos y rastrear tus alitas.
        </p>
      </div>

      {/* Nombre + Apellido — 1 columna en móvil, 2 desde sm (min-w-0 evita desborde) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <div className="space-y-1.5">
          <label htmlFor="reg-nombre" className="text-sm font-medium">
            Nombres <Req />
          </label>
          <input
            id="reg-nombre"
            type="text"
            autoComplete="given-name"
            autoCapitalize="words"
            enterKeyHint="next"
            required
            maxLength={80}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            className={inputCls}
            placeholder="Juan"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="reg-apellido" className="text-sm font-medium">
            Apellidos
          </label>
          <input
            id="reg-apellido"
            type="text"
            autoComplete="family-name"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={80}
            value={apellido}
            onChange={(e) => setApellido(e.target.value)}
            className={inputCls}
            placeholder="Pérez"
          />
        </div>
      </div>

      {/* Correo */}
      <div className="space-y-1.5">
        <label htmlFor="reg-email" className="text-sm font-medium">
          Correo electrónico <Req />
        </label>
        <input
          id="reg-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          required
          maxLength={120}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputCls}
          placeholder="tu@correo.com"
        />
      </div>

      {/* Teléfono */}
      <div className="space-y-1.5">
        <label htmlFor="reg-phone" className="text-sm font-medium">
          Teléfono <span className="text-xs text-muted-foreground">(opcional)</span>
        </label>
        <input
          id="reg-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          enterKeyHint="next"
          maxLength={20}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className={inputCls}
          placeholder="+51 999 999 999"
        />
      </div>

      {/* Contraseña */}
      <div className="space-y-1.5">
        <label htmlFor="reg-password" className="text-sm font-medium">
          Contraseña <Req />
        </label>
        <div className="relative">
          <input
            id="reg-password"
            type={verPass ? "text" : "password"}
            autoComplete="new-password"
            enterKeyHint="next"
            required
            minLength={8}
            maxLength={100}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${inputCls} pr-11`}
            placeholder="Mínimo 8 caracteres"
          />
          <TogglePass ver={verPass} toggle={() => setVerPass((v) => !v)} controls="reg-password" />
        </div>
      </div>

      {/* Confirmar contraseña */}
      <div className="space-y-1.5">
        <label htmlFor="reg-confirmar" className="text-sm font-medium">
          Confirmar contraseña <Req />
        </label>
        <input
          id="reg-confirmar"
          type={verPass ? "text" : "password"}
          autoComplete="new-password"
          enterKeyHint="done"
          required
          maxLength={100}
          value={confirmar}
          onChange={(e) => setConfirmar(e.target.value)}
          aria-invalid={!!confirmar && password !== confirmar}
          aria-describedby={confirmar && password !== confirmar ? "reg-confirmar-msg" : undefined}
          className={inputCls}
          placeholder="Repite tu contraseña"
        />
        {confirmar && password !== confirmar && (
          <p id="reg-confirmar-msg" className="text-xs text-destructive">
            Las contraseñas no coinciden.
          </p>
        )}
      </div>

      {error && <ErrorMsg>{error}</ErrorMsg>}

      <button
        type="submit"
        disabled={cargando}
        aria-busy={cargando}
        className={`${btnAccent} inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        {cargando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {cargando ? "Creando cuenta…" : "Crear cuenta"}
      </button>

      <Divider label="¿Ya tienes cuenta?" />

      <button type="button" onClick={onCambiarModo} className={btnSecondary}>
        Iniciar sesión
      </button>

      <p className="text-center text-xs text-muted-foreground">
        <Link
          to="/"
          className="inline-block rounded-sm py-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span aria-hidden="true">← </span>Volver al inicio
        </Link>
      </p>
    </form>
  );
}

// ─── Helpers visuales ────────────────────────────────────────────────────────

const btnPrimary =
  "w-full rounded-md bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const btnAccent =
  "w-full rounded-md bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const btnSecondary =
  "w-full rounded-md border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Req() {
  return (
    <>
      <span className="text-destructive" aria-hidden="true">
        *
      </span>
      <span className="sr-only">(obligatorio)</span>
    </>
  );
}

function Divider({ label }: { label: string }) {
  return (
    <div className="relative flex items-center gap-3 py-1">
      <div className="h-px flex-1 bg-border" aria-hidden="true" />
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="h-px flex-1 bg-border" aria-hidden="true" />
    </div>
  );
}
