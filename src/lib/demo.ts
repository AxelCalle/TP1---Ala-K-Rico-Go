/**
 * Modo demostración: muestra herramientas solo para exposiciones y pruebas (p. ej. «Simular»
 * en la navegación del repartidor, CP093). Se activa abriendo cualquier página con ?demo=1
 * y se mantiene durante la sesión del navegador; ?demo=0 lo desactiva.
 */
const CLAVE = "akr_modo_demo";

export function modoDemo(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const p = new URLSearchParams(window.location.search).get("demo");
    if (p === "1") sessionStorage.setItem(CLAVE, "1");
    if (p === "0") sessionStorage.removeItem(CLAVE);
    return sessionStorage.getItem(CLAVE) === "1";
  } catch {
    return new URLSearchParams(window.location.search).get("demo") === "1";
  }
}
