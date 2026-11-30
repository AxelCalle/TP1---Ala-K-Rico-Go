// Ruta por calles con tráfico (Mapbox) o sin él (OSRM). Requiere sesión para
// que la cuota del proveedor no quede abierta a cualquiera.
import { Router } from "express";
import { verificarToken } from "../middleware/verificarToken.js";
import { calcularMatriz, calcularRuta, parsearPuntos, parsearPuntosMatriz } from "../lib/rutas.js";

const router = Router();
router.use(verificarToken);

// GET /api/rutas/matriz?puntos=lng,lat;…  (2 a 10 puntos) → tiempos de viaje en segundos
router.get("/matriz", async (req, res) => {
  const p = parsearPuntosMatriz(req.query.puntos);
  if (p.error) return res.status(400).json({ error: p.error });
  try {
    const matriz = await calcularMatriz(p.puntos);
    if (!matriz)
      return res.status(502).json({ error: "No se pudo calcular la matriz de tiempos." });
    return res.json(matriz);
  } catch (err) {
    console.error("GET /rutas/matriz:", err.message);
    return res.status(500).json({ error: "Error interno." });
  }
});

// GET /api/rutas?puntos=lng,lat;lng,lat;…  (2 a 25 puntos, en orden de visita)
router.get("/", async (req, res) => {
  const p = parsearPuntos(req.query.puntos);
  if (p.error) return res.status(400).json({ error: p.error });
  try {
    const ruta = await calcularRuta(p.puntos);
    if (!ruta) return res.status(502).json({ error: "No se pudo calcular la ruta por calles." });
    return res.json(ruta);
  } catch (err) {
    console.error("GET /rutas:", err.message);
    return res.status(500).json({ error: "Error interno." });
  }
});

export default router;
