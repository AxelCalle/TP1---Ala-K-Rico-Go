import { describe, expect, it } from "vitest";
import { debeRecalcularRuta, estadoSenal, haceCuanto, minutosLlegada } from "@/lib/vivo";

const AHORA = Date.UTC(2026, 10, 18, 15, 0, 0);
const antes = (ms: number) => new Date(AHORA - ms).toISOString();

describe("haceCuanto", () => {
  it.each([
    [0, "hace 0 s"],
    [20_000, "hace 20 s"],
    [3 * 60_000 + 10_000, "hace 3 min"],
    [2 * 3_600_000, "hace 2 h"],
    [24 * 3_600_000, "hace 1 día"],
    [3 * 24 * 3_600_000, "hace 3 días"],
  ])("%i ms → %s", (ms, texto) => expect(haceCuanto(antes(ms), AHORA)).toBe(texto));

  it("sin fecha o fecha inválida", () => {
    expect(haceCuanto(null, AHORA)).toBe("sin datos");
    expect(haceCuanto("no-es-fecha", AHORA)).toBe("sin datos");
  });

  it("un reloj adelantado del servidor no da tiempos negativos", () => {
    expect(haceCuanto(new Date(AHORA + 5_000).toISOString(), AHORA)).toBe("hace 0 s");
  });
});

describe("estadoSenal", () => {
  it.each([
    [30_000, "vivo"],
    [2 * 60_000, "vivo"],
    [5 * 60_000, "reciente"],
    [15 * 60_000, "reciente"],
    [16 * 60_000, "sin_senal"],
  ])("%i ms → %s", (ms, estado) => expect(estadoSenal(antes(ms), AHORA)).toBe(estado));

  it("sin ubicación → sin_senal", () => expect(estadoSenal(null, AHORA)).toBe("sin_senal"));
});

describe("ruta restante del seguimiento del cliente", () => {
  const P: [number, number] = [-12.06, -77.04];
  it("primera vez siempre calcula", () => expect(debeRecalcularRuta(null, P, AHORA)).toBe(true));
  it("no recalcula si avanzó poco y pasó poco tiempo", () =>
    expect(debeRecalcularRuta({ origen: P, t: AHORA - 20_000 }, [-12.0601, -77.04], AHORA)).toBe(
      false,
    ));
  it("recalcula si avanzó 150 m o más", () =>
    expect(debeRecalcularRuta({ origen: P, t: AHORA - 5_000 }, [-12.0615, -77.04], AHORA)).toBe(
      true,
    ));
  it("recalcula cada minuto aunque esté detenido (tráfico)", () =>
    expect(debeRecalcularRuta({ origen: P, t: AHORA - 60_000 }, P, AHORA)).toBe(true));
  it("minutos de llegada: con tráfico real no se multiplica; con OSRM sí", () => {
    expect(minutosLlegada(600, true, 1.5)).toBe(10);
    expect(minutosLlegada(600, false, 1.5)).toBe(15);
    expect(minutosLlegada(10, true, 1)).toBe(1);
  });
});
