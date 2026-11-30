/**
 * Llaves de acceso (passkeys / WebAuthn) en el navegador.
 *
 * - En un iPhone, Mac o Android: Face ID, Touch ID, huella o rostro del equipo.
 * - En una PC sin biometría: el navegador muestra un QR; se escanea con la cámara
 *   del celular, se confirma con Face ID o huella y la PC entra.
 * La huella o la cara nunca salen del equipo; el servidor solo guarda la clave pública.
 */
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from "@simplewebauthn/browser";
import { api, type RespuestaLogin } from "./api";

export function llavesDisponibles(): boolean {
  return typeof window !== "undefined" && browserSupportsWebAuthn();
}

/** true si el usuario cerró o canceló el diálogo del sistema (no es un error real). */
export function fueCancelado(err: unknown): boolean {
  return (
    (err instanceof WebAuthnError && err.code === "ERROR_CEREMONY_ABORTED") ||
    (err instanceof Error && (err.name === "NotAllowedError" || err.name === "AbortError"))
  );
}

/** Crea una llave para el usuario con sesión iniciada. */
export async function registrarLlave(nombre?: string) {
  const { opciones, desafio } = await api.opcionesRegistroLlave();
  const respuesta = await startRegistration({ optionsJSON: opciones as never });
  return api.verificarRegistroLlave(desafio, respuesta, nombre);
}

/** Ingresa con una llave (de este equipo o, por QR, de un celular). */
export async function ingresarConLlave(): Promise<RespuestaLogin> {
  const { opciones, desafio } = await api.opcionesIngresoLlave();
  const respuesta = await startAuthentication({ optionsJSON: opciones as never });
  return api.verificarIngresoLlave(desafio, respuesta);
}
