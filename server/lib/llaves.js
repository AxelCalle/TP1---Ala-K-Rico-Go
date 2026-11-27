// Llaves de acceso (passkeys / WebAuthn): configuración y desafíos.
//
// El desafío viaja firmado (JWT de 5 min) en vez de guardarse en el servidor, así
// funciona con varias instancias. Para que un desafío no se use dos veces, se
// recuerda su id hasta que vence.
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";

const DURACION_S = 5 * 60;
const usados = new Map(); // jti → vencimiento (ms)

/**
 * Dominio (rpID) y orígenes permitidos. La llave queda atada al dominio: una
 * página falsa en otro dominio no puede usarla (resistencia al phishing).
 *   WEBAUTHN_RP_ID=anteats-pruebas.vercel.app
 *   WEBAUTHN_ORIGENES=https://anteats-pruebas.vercel.app
 */
export function configLlaves(env = process.env) {
  const rpID = env.WEBAUTHN_RP_ID || "localhost";
  const origenes = (env.WEBAUTHN_ORIGENES || "http://localhost:5173,http://localhost:8081")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return { rpID, rpName: env.WEBAUTHN_RP_NAME || "AntEats", origenes };
}

/** Firma el desafío para devolverlo al cliente. `tipo`: 'registro' | 'ingreso'. */
export function firmarDesafio(challenge, tipo, idUsuario = null) {
  return jwt.sign({ challenge, tipo, idUsuario }, process.env.JWT_SECRET, {
    expiresIn: DURACION_S,
    jwtid: randomUUID(),
    algorithm: "HS256",
  });
}

/**
 * Verifica y consume el desafío. Devuelve el challenge o null si es inválido,
 * venció, es de otro tipo o de otro usuario, o ya se usó.
 */
export function consumirDesafio(token, tipo, idUsuario = null, ahora = Date.now()) {
  let datos;
  try {
    datos = jwt.verify(String(token ?? ""), process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
  if (datos.tipo !== tipo || (datos.idUsuario ?? null) !== (idUsuario ?? null)) return null;
  for (const [jti, vence] of usados) if (vence < ahora) usados.delete(jti);
  if (usados.has(datos.jti)) return null;
  usados.set(datos.jti, datos.exp * 1000);
  return datos.challenge;
}

/** Nombre de la llave: el que da el usuario, o uno deducido del navegador. */
export function nombreLlave(nombre, userAgent = "") {
  const limpio = String(nombre ?? "")
    .trim()
    .slice(0, 100);
  if (limpio) return limpio;
  const ua = String(userAgent);
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Macintosh/i.test(ua)) return "Mac";
  if (/Windows/i.test(ua)) return "Windows";
  return "Llave de acceso";
}

/** Solo para tests. */
export function _limpiarDesafios() {
  usados.clear();
}
