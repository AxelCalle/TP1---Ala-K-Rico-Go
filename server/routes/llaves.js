// Llaves de acceso (passkeys): ingresar con Face ID, Touch ID, huella o Windows
// Hello, o escaneando con el celular el QR que muestra el navegador.
//
//   POST   /api/auth/llaves/registro/opciones   (sesión)  → opciones para crear la llave
//   POST   /api/auth/llaves/registro/verificar  (sesión)  → guarda la clave pública
//   GET    /api/auth/llaves                     (sesión)  → mis llaves
//   DELETE /api/auth/llaves/:id                 (sesión)  → quitar una llave
//   POST   /api/auth/llaves/ingreso/opciones              → desafío para ingresar
//   POST   /api/auth/llaves/ingreso/verificar             → sesión (igual que /login)
import { Router } from "express";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import { getPool, sql } from "../db.js";
import { verificarToken } from "../middleware/verificarToken.js";
import { registrarAuditoria } from "../middleware/auditoria.js";
import { configLlaves, firmarDesafio, consumirDesafio, nombreLlave } from "../lib/llaves.js";
import { emitirSesion } from "../lib/sesion.js";

const router = Router();
const MAX_LLAVES = 10;
const TRANSPORTES = new Set(["internal", "hybrid", "usb", "nfc", "ble", "smart-card", "cable"]);

const transportesDe = (texto) =>
  texto
    ? String(texto)
        .split(",")
        .filter((t) => TRANSPORTES.has(t))
    : undefined;

// ---------------------------------------------------------------------------
// Registro (el usuario ya inició sesión con su contraseña)
// ---------------------------------------------------------------------------
router.post("/registro/opciones", verificarToken, async (req, res) => {
  try {
    const { rpID, rpName } = configLlaves();
    const pool = await getPool();
    const existentes = await pool
      .request()
      .input("id", sql.Int, req.usuario.id)
      .query("SELECT Credencial_Id, Transportes FROM AKR_LlavesAcceso WHERE Id_Usuario = @id");
    if (existentes.recordset.length >= MAX_LLAVES) {
      return res.status(409).json({ error: `Máximo ${MAX_LLAVES} llaves por cuenta.` });
    }
    const nombreVisible = `${req.usuario.nombre ?? ""} ${req.usuario.apellido ?? ""}`.trim();
    const opciones = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: req.usuario.email,
      userDisplayName: nombreVisible || req.usuario.email,
      // Identificador opaco (no el correo): lo guarda el teléfono junto a la llave
      userID: new TextEncoder().encode(`u${req.usuario.id}`),
      attestationType: "none",
      // No volver a registrar una llave que ya tiene
      excludeCredentials: existentes.recordset.map((l) => ({
        id: l.Credencial_Id,
        transports: transportesDe(l.Transportes),
      })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    return res.json({
      opciones,
      desafio: firmarDesafio(opciones.challenge, "registro", req.usuario.id),
    });
  } catch (err) {
    console.error("Error en llaves/registro/opciones:", err.message);
    return res.status(500).json({ error: "Error interno del servidor." });
  }
});

router.post("/registro/verificar", verificarToken, async (req, res) => {
  const { desafio, respuesta, nombre } = req.body ?? {};
  const challenge = consumirDesafio(desafio, "registro", req.usuario.id);
  if (!challenge || !respuesta) return res.status(400).json({ error: "desafio_invalido" });

  const { rpID, origenes } = configLlaves();
  let verificacion;
  try {
    verificacion = await verifyRegistrationResponse({
      response: respuesta,
      expectedChallenge: challenge,
      expectedOrigin: origenes,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (err) {
    return res.status(400).json({ error: "llave_invalida", detalle: err.message });
  }
  if (!verificacion.verified || !verificacion.registrationInfo) {
    return res.status(400).json({ error: "llave_invalida" });
  }

  const { credential, credentialBackedUp } = verificacion.registrationInfo;
  const etiqueta = nombreLlave(nombre, req.headers["user-agent"]);
  try {
    const pool = await getPool();
    const r = await pool
      .request()
      .input("usuario", sql.Int, req.usuario.id)
      .input("cred", sql.NVarChar(512), credential.id)
      .input("clave", sql.VarBinary(1024), Buffer.from(credential.publicKey))
      .input("contador", sql.BigInt, credential.counter ?? 0)
      .input("transportes", sql.NVarChar(100), (credential.transports ?? []).join(",") || null)
      .input("nombre", sql.NVarChar(100), etiqueta)
      .input("respaldada", sql.Bit, credentialBackedUp ? 1 : 0).query(`INSERT INTO AKR_LlavesAcceso
                (Id_Usuario, Credencial_Id, Clave_Publica, Contador, Transportes, Nombre, Respaldada)
              OUTPUT INSERTED.Id_Llave
              VALUES (@usuario, @cred, @clave, @contador, @transportes, @nombre, @respaldada)`);
    await registrarAuditoria(
      pool,
      req.usuario.id,
      req.usuario.email,
      "llave_registrada",
      etiqueta,
      req,
    );
    return res.status(201).json({ ok: true, id: r.recordset[0]?.Id_Llave, nombre: etiqueta });
  } catch (err) {
    if (err.number === 2601 || err.number === 2627)
      return res.status(409).json({ error: "llave_duplicada" });
    console.error("Error en llaves/registro/verificar:", err.message);
    return res.status(500).json({ error: "Error interno del servidor." });
  }
});

// ---------------------------------------------------------------------------
// Mis llaves
// ---------------------------------------------------------------------------
router.get("/", verificarToken, async (req, res) => {
  try {
    const pool = await getPool();
    const r = await pool.request().input("id", sql.Int, req.usuario.id)
      .query(`SELECT Id_Llave AS id, Nombre AS nombre, Respaldada AS respaldada,
                     Creacion AS creacion, Ultimo_Uso AS ultimoUso
              FROM AKR_LlavesAcceso WHERE Id_Usuario = @id ORDER BY Creacion DESC`);
    return res.json(r.recordset);
  } catch (err) {
    console.error("Error en GET llaves:", err.message);
    return res.status(500).json({ error: "Error interno del servidor." });
  }
});

router.delete("/:id", verificarToken, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Id inválido." });
  try {
    const pool = await getPool();
    // Solo una llave propia
    const r = await pool
      .request()
      .input("id", sql.Int, id)
      .input("usuario", sql.Int, req.usuario.id)
      .query("DELETE FROM AKR_LlavesAcceso WHERE Id_Llave = @id AND Id_Usuario = @usuario");
    if (!r.rowsAffected?.[0]) return res.status(404).json({ error: "No encontrada." });
    await registrarAuditoria(
      pool,
      req.usuario.id,
      req.usuario.email,
      "llave_eliminada",
      `Llave ${id}`,
      req,
    );
    return res.json({ ok: true });
  } catch (err) {
    console.error("Error en DELETE llaves:", err.message);
    return res.status(500).json({ error: "Error interno del servidor." });
  }
});

// ---------------------------------------------------------------------------
// Ingreso sin contraseña
// ---------------------------------------------------------------------------
router.post("/ingreso/opciones", async (_req, res) => {
  try {
    const { rpID } = configLlaves();
    // Sin allowCredentials: el teléfono ofrece las llaves que tenga para este dominio
    // (y el navegador muestra el QR para usar las de otro celular)
    const opciones = await generateAuthenticationOptions({ rpID, userVerification: "required" });
    return res.json({ opciones, desafio: firmarDesafio(opciones.challenge, "ingreso") });
  } catch (err) {
    console.error("Error en llaves/ingreso/opciones:", err.message);
    return res.status(500).json({ error: "Error interno del servidor." });
  }
});

router.post("/ingreso/verificar", async (req, res) => {
  const { desafio, respuesta } = req.body ?? {};
  const challenge = consumirDesafio(desafio, "ingreso");
  if (!challenge || typeof respuesta?.id !== "string")
    return res.status(400).json({ error: "desafio_invalido" });

  try {
    const pool = await getPool();
    const r = await pool.request().input("cred", sql.NVarChar(512), respuesta.id.slice(0, 512))
      .query(`SELECT l.Id_Llave, l.Credencial_Id, l.Clave_Publica, l.Contador, l.Transportes,
                     u.Id_Usuario, u.Nombre_Usuario, u.Apellido_Usuario, u.Email_Usuario,
                     u.Activo_Usuario, u.Id_Roles, ro.Nombre_Role
              FROM AKR_LlavesAcceso l
              JOIN AKR_Usuarios u ON u.Id_Usuario = l.Id_Usuario
              JOIN AKR_Roles ro ON ro.Id_Role = u.Id_Roles
              WHERE l.Credencial_Id = @cred`);
    const fila = r.recordset[0];
    // Misma respuesta para llave desconocida y cuenta inactiva
    if (!fila || !fila.Activo_Usuario) {
      await registrarAuditoria(
        pool,
        fila?.Id_Usuario ?? null,
        fila?.Email_Usuario ?? "",
        "login_fallido",
        fila ? "Llave de cuenta inactiva" : "Llave desconocida",
        req,
      );
      return res.status(401).json({ error: "llave_no_reconocida" });
    }

    const { rpID, origenes } = configLlaves();
    let verificacion;
    try {
      verificacion = await verifyAuthenticationResponse({
        response: respuesta,
        expectedChallenge: challenge,
        expectedOrigin: origenes,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: {
          id: fila.Credencial_Id,
          publicKey: new Uint8Array(fila.Clave_Publica),
          counter: Number(fila.Contador),
          transports: transportesDe(fila.Transportes),
        },
      });
    } catch (err) {
      verificacion = { verified: false, error: err.message };
    }
    if (!verificacion.verified) {
      await registrarAuditoria(
        pool,
        fila.Id_Usuario,
        fila.Email_Usuario,
        "login_fallido",
        `Llave rechazada${verificacion.error ? `: ${verificacion.error}` : ""}`.slice(0, 500),
        req,
      );
      return res.status(401).json({ error: "llave_no_reconocida" });
    }

    await pool
      .request()
      .input("id", sql.Int, fila.Id_Llave)
      .input("contador", sql.BigInt, verificacion.authenticationInfo?.newCounter ?? 0)
      .query(
        "UPDATE AKR_LlavesAcceso SET Contador = @contador, Ultimo_Uso = SYSUTCDATETIME() WHERE Id_Llave = @id",
      );

    const sesion = emitirSesion(fila, "llave");
    await registrarAuditoria(
      pool,
      fila.Id_Usuario,
      fila.Email_Usuario,
      "login_exitoso",
      `Rol: ${sesion.usuario.role} (llave de acceso)`,
      req,
    );
    return res.json(sesion);
  } catch (err) {
    console.error("Error en llaves/ingreso/verificar:", err.message);
    return res.status(500).json({ error: "Error interno del servidor." });
  }
});

export default router;
