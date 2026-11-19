// /api/rutas: Mapbox con tráfico cuando hay MAPBOX_TOKEN, OSRM de respaldo.
// fetch se simula: no se llama a ningún proveedor real.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "secreto-solo-para-tests";

const { parsearPuntos, calcularRuta, normalizar, _limpiarCache } = await import("../lib/rutas.js");

const RESP = (extra = {}) => ({
  code: "Ok",
  routes: [
    {
      distance: 13100,
      duration: 960,
      geometry: { coordinates: [[-76.97, -12.15], [-77.03, -12.09]] },
      legs: [
        {
          distance: 13100,
          duration: 960,
          steps: [
            { name: "Av. Tomás Marsano", distance: 500, duration: 60, maneuver: { type: "depart", location: [-76.97, -12.15] } },
            { name: "", distance: 0, duration: 0, exit: 2, maneuver: { type: "roundabout", modifier: "right", location: [-77, -12.1] } },
          ],
        },
      ],
      ...extra,
    },
  ],
});

let llamadas = [];
let respuestas = [];
const fetchReal = globalThis.fetch;
before(() => {
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith("http://127.0.0.1")) return fetchReal(url, opts);
    llamadas.push(String(url));
    const r = respuestas.shift();
    if (r instanceof Error) throw r;
    return { ok: r.ok ?? true, status: r.status ?? 200, json: async () => r.body };
  };
});
after(() => {
  globalThis.fetch = fetchReal;
});
beforeEach(() => {
  llamadas = [];
  respuestas = [];
  _limpiarCache();
});

const P = [[-76.9715, -12.1555], [-77.0315, -12.0905]];

describe("parsearPuntos", () => {
  it("acepta 2 a 25 puntos y redondea a 5 decimales", () => {
    assert.deepEqual(parsearPuntos("-76.971512,-12.155534;-77.03,-12.09").puntos, [[-76.97151, -12.15553], [-77.03, -12.09]]);
  });
  for (const [caso, txt] of [
    ["vacío", ""],
    ["un solo punto", "-77,-12"],
    ["latitud fuera de rango", "-77,-95;-77,-12"],
    ["texto", "a,b;c,d"],
    ["26 puntos", Array(26).fill("-77,-12").join(";")],
  ])
    it(`rechaza: ${caso}`, () => assert.ok(parsearPuntos(txt).error));
});

describe("calcularRuta", () => {
  it("con token usa Mapbox driving-traffic y marca conTrafico", async () => {
    respuestas.push({ body: RESP() });
    const r = await calcularRuta(P, { token: "sk.prueba" });
    assert.equal(r.fuente, "mapbox");
    assert.equal(r.conTrafico, true);
    assert.match(llamadas[0], /mapbox\/driving-traffic\/-76\.9715,-12\.1555;-77\.0315,-12\.0905\?/);
    assert.match(llamadas[0], /geometries=geojson/);
    assert.match(llamadas[0], /language=es/);
    // La salida de la rotonda de Mapbox (en el paso) queda en la maniobra, como en OSRM
    assert.equal(r.routes[0].legs[0].steps[1].maneuver.exit, 2);
    assert.ok(!JSON.stringify(r).includes("sk.prueba"), "el token no viaja al cliente");
  });

  it("sin token usa OSRM (sin tráfico)", async () => {
    respuestas.push({ body: RESP() });
    const r = await calcularRuta(P, { token: "" });
    assert.equal(r.fuente, "osrm");
    assert.equal(r.conTrafico, false);
    assert.match(llamadas[0], /router\.project-osrm\.org/);
  });

  it("si Mapbox falla (error o HTTP 401) cae a OSRM", async () => {
    respuestas.push(new Error("timeout"), { body: RESP() });
    assert.equal((await calcularRuta(P, { token: "sk.x" })).fuente, "osrm");
    _limpiarCache();
    respuestas.push({ ok: false, status: 401, body: {} }, { body: RESP() });
    assert.equal((await calcularRuta(P, { token: "sk.x" })).fuente, "osrm");
  });

  it("si ningún proveedor responde → null", async () => {
    respuestas.push(new Error("caído"), new Error("caído"));
    assert.equal(await calcularRuta(P, { token: "sk.x" }), null);
  });

  it("reutiliza la misma ruta por 1 minuto", async () => {
    respuestas.push({ body: RESP() });
    await calcularRuta(P, { token: "sk.x", ahora: 1000 });
    await calcularRuta(P, { token: "sk.x", ahora: 30_000 });
    assert.equal(llamadas.length, 1);
    respuestas.push({ body: RESP() });
    await calcularRuta(P, { token: "sk.x", ahora: 70_000 });
    assert.equal(llamadas.length, 2);
  });

  it("respuesta sin rutas → null en normalizar", () => {
    assert.equal(normalizar({ code: "NoRoute" }, "mapbox"), null);
  });
});

describe("GET /api/rutas", () => {
  let servidor;
  let base;
  before(async () => {
    const { default: express } = await import("express");
    const { default: rutas } = await import("../routes/rutas.js");
    const app = express();
    app.use("/api/rutas", rutas);
    await new Promise((r) => {
      servidor = app.listen(0, "127.0.0.1", r);
    });
    base = `http://127.0.0.1:${servidor.address().port}/api/rutas`;
  });
  after(() => servidor.close());

  const token = jwt.sign({ id: 3, email: "r@x.pe", role: "driver" }, process.env.JWT_SECRET, { algorithm: "HS256" });

  it("sin sesión → 401", async () => {
    assert.equal((await fetch(`${base}?puntos=-77,-12;-77.1,-12.1`)).status, 401);
  });
  it("puntos inválidos → 400", async () => {
    assert.equal((await fetch(`${base}?puntos=x`, { headers: { Authorization: `Bearer ${token}` } })).status, 400);
  });
  it("con sesión devuelve la ruta normalizada", async () => {
    respuestas.push({ body: RESP() });
    const r = await fetch(`${base}?puntos=-77,-12;-77.1,-12.1`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.code, "Ok");
    assert.equal(j.routes[0].geometry.coordinates.length, 2);
  });
  it("si no hay proveedor disponible → 502", async () => {
    respuestas.push(new Error("caído"), new Error("caído"));
    const r = await fetch(`${base}?puntos=-77,-12;-77.2,-12.2`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(r.status, 502);
  });
});
