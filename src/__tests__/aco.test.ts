import { describe, expect, it } from "vitest";
import { ejecutarACO_TSP, type Stop } from "@/lib/aco";

const depot: Stop = { id: "depot", lat: -12.0278, lng: -77.0896, label: "Local" };
const p = (id: string, lat: number, lng: number): Stop => ({ id, lat, lng, label: id });

describe("ejecutarACO_TSP — garantía ACO ≤ FIFO (CP068)", () => {
  it("nunca devuelve una ruta más larga que el orden de llegada", () => {
    // Llegada en zigzag: el FIFO va y vuelve entre zonas alejadas
    const stops = [
      depot,
      p("1", -12.0031, -77.085),
      p("2", -12.0142, -77.1098),
      p("3", -11.9855, -77.0672),
      p("4", -12.0098, -77.0903),
      p("5", -11.9712, -77.0648),
    ];
    for (let k = 0; k < 10; k++) {
      const r = ejecutarACO_TSP(stops)!;
      expect(r.distanciaKm).toBeLessThanOrEqual(r.distanciaFifoKm);
      expect(r.orden[0].id).toBe("depot");
      expect(new Set(r.orden.map((s) => s.id)).size).toBe(stops.length);
    }
  });

  it("si el ACO no mejora (1 iteración, 1 hormiga), usa el orden FIFO", () => {
    // Paradas en línea recta en orden de llegada: el FIFO ya es óptimo
    const stops = [
      depot,
      ...[1, 2, 3, 4, 5, 6].map((i) => p(String(i), -12.0278 + i * 0.005, -77.0896)),
    ];
    const r = ejecutarACO_TSP(stops, { numAnts: 1, iterations: 1 })!;
    expect(r.distanciaKm).toBe(r.distanciaFifoKm);
    expect(r.orden.map((s) => s.id)).toEqual(stops.map((s) => s.id));
  });
});

describe("ejecutarACO_TSP — con tiempos reales (costos en minutos)", () => {
  // Cuatro puntos casi juntos: por Haversine da igual el orden; los costos mandan
  const stops = [
    depot,
    p("a", -12.028, -77.0897),
    p("b", -12.0281, -77.0898),
    p("c", -12.0282, -77.0899),
  ];

  it("sigue la matriz de tiempos (asimétrica) y no la distancia", () => {
    // Orden recibido 0→a→b→c cuesta 30+30+30 = 90; el mejor es 0→c→b→a = 1+1+1 = 3
    const M = 30;
    const costos = [
      [0, M, M, 1],
      [M, 0, M, M],
      [M, 1, 0, M],
      [M, M, 1, 0],
    ];
    const r = ejecutarACO_TSP(stops, {}, { costos })!;
    expect(r.orden.map((s) => s.id)).toEqual(["depot", "c", "b", "a"]);
    expect(r.usaOrdenFifo).toBe(false);
    expect(r.minutos).toBe(3);
    expect(r.minutosFifo).toBe(90);
    expect(r.etaMin).toBe(3);
    expect(r.etaAcumulado).toEqual([0, 1, 2, 3]);
  });

  it("usa el orden recibido si ya es el mejor y acumula los minutos reales", () => {
    const costos = [
      [0, 5, 50, 50],
      [50, 0, 7, 50],
      [50, 50, 0, 4],
      [50, 50, 50, 0],
    ];
    const r = ejecutarACO_TSP(stops, {}, { costos })!;
    expect(r.orden.map((s) => s.id)).toEqual(["depot", "a", "b", "c"]);
    expect(r.etaAcumulado).toEqual([0, 5, 12, 16]);
    expect(r.minutos).toBe(16);
  });

  it("ignora una matriz de tamaño incorrecto (vuelve a Haversine)", () => {
    const r = ejecutarACO_TSP(stops, {}, { costos: [[0]] })!;
    expect(r.minutos).toBeUndefined();
  });
});
