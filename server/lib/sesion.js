// Emisión de la sesión (JWT) tras un ingreso válido: contraseña o llave de acceso.
import jwt from "jsonwebtoken";

/** Nombre del rol en la base → clave interna que usan la web y las apps. */
export function rolInterno(nombreRole) {
  const nombre = String(nombreRole ?? "").toLowerCase();
  if (nombre.includes("admin")) return "admin";
  if (nombre.includes("repartidor")) return "driver";
  return "customer";
}

/**
 * Fila de AKR_Usuarios (con Nombre_Role) → { token, usuario }.
 * `metodo` queda en el token para auditoría ('password' | 'llave').
 */
export function emitirSesion(usuario, metodo = "password") {
  const role = rolInterno(usuario.Nombre_Role);
  const payload = {
    id: usuario.Id_Usuario,
    email: usuario.Email_Usuario,
    role,
    idRole: usuario.Id_Roles,
    nombre: usuario.Nombre_Usuario,
    apellido: usuario.Apellido_Usuario,
    amr: metodo,
  };
  const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "8h" });
  return {
    token,
    usuario: {
      id: usuario.Id_Usuario,
      nombre: usuario.Nombre_Usuario,
      apellido: usuario.Apellido_Usuario,
      email: usuario.Email_Usuario,
      role,
      idRole: usuario.Id_Roles,
    },
  };
}
