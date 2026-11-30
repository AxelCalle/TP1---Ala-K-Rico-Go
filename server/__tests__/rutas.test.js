// /api/rutas: Google Routes con tráfico cuando hay GOOGLE_MAPS_API_KEY, OSRM de respaldo.
// fetch se simula: no se llama a ningún proveedor real.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "secreto-solo-para-tests";
delete process.env.GOOGLE_MAPS_API_KEY;
delete process.env.MAPBOX_TOKEN;

const {
  parsearPuntos,
  calcularRuta,
  normalizar,
  normalizarGoogle,
  calleDeInstruccion,
  salidaRotonda,
  _limpiarCache,
  calcularMatriz,
  parsearPuntosMatriz,
  INALCANZABLE,
} = await import("../lib/rutas.js");

// Respuesta de OSRM
const RESP = () => ({
  code: "Ok",
  routes: [
    {
      distance: 13100,
      duration: 960,
      geometry: {
        coordinates: [
          [-76.97, -12.15],
          [-77.03, -12.09],
        ],
      },
      legs: [
        {
          distance: 13100,
          duration: 960,
          steps: [
            {
              name: "Av. Tomás Marsano",
              distance: 500,
              duration: 60,
              maneuver: { type: "depart", location: [-76.97, -12.15] },
            },
            {
              name: "",
              distance: 0,
              duration: 0,
              maneuver: { type: "roundabout", modifier: "right", exit: 2, location: [-77, -12.1] },
            },
          ],
        },
      ],
    },
  ],
});

const ll = (lng, lat) => ({ latLng: { latitude: lat, longitude: lng } });

// Respuesta de Google Routes (solo los campos pedidos en la FieldMask)
const GOOGLE_RESP = () => ({
  routes: [
    {
      distanceMeters: 13100,
      duration: "1140s",
      polyline: {
        geoJsonLinestring: {
          type: "LineString",
          coordinates: [
            [-76.97, -12.15],
            [-77, -12.1],
            [-77.03, -12.09],
          ],
        },
      },
      legs: [
        {
          distanceMeters: 13100,
          duration: "1140s",
          endLocation: ll(-77.03, -12.09),
          steps: [
            {
              distanceMeters: 500,
              staticDuration: "60s",
              startLocation: ll(-76.97, -12.15),
              navigationInstruction: {
                maneuver: "DEPART",
                instructions: "Dirígete al norte por Av. Tomás Marsano",
              },
            },
            {
              distanceMeters: 300,
              staticDuration: "40s",
              startLocation: ll(-77, -12.1),
              navigationInstruction: {
                maneuver: "ROUNDABOUT_RIGHT",
                instructions: "En la rotonda, toma la segunda salida hacia Av. Angamos",
              },
            },
            {
              distanceMeters: 200,
              staticDuration: "30s",
              startLocation: ll(-77.02, -12.095),
              navigationInstruction: {
                maneuver: "TURN_LEFT",
                instructions: "Gira a la izquierda hacia Jr. Áncash\nDestino a la derecha",
              },
            },
          ],
        },
      ],
    },
  ],
});

let llamadas = [];
let respuestas = [];
const fetchReal = globalThis.fetch;
before(() => {
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith("http://127.0.0.1")) return fetchReal(url, opts);
    llamadas.push({ url: String(url), opts });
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

const P = [
  [-76.9715, -12.1555],
  [-77.0, -12.12],
  [-77.0315, -12.0905],
];

describe("parsearPuntos", () => {
  it("acepta 2 a 25 puntos y redondea a 5 decimales", () => {
    assert.deepEqual(parsearPuntos("-76.971512,-12.155534;-77.03,-12.09").puntos, [
      [-76.97151, -12.15553],
      [-77.03, -12.09],
    ]);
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
  it("con clave usa Google Routes con tráfico y la clave va en la cabecera, no en la URL", async () => {
    respuestas.push({ body: GOOGLE_RESP() });
    const r = await calcularRuta(P, { clave: "AIza-prueba" });
    assert.equal(r.fuente, "google");
    assert.equal(r.conTrafico, true);
    const { url, opts } = llamadas[0];
    assert.equal(url, "https://routes.googleapis.com/directions/v2:computeRoutes");
    assert.equal(opts.method, "POST");
    assert.equal(opts.headers["X-Goog-Api-Key"], "AIza-prueba");
    assert.match(opts.headers["X-Goog-FieldMask"], /routes\.polyline\.geoJsonLinestring/);
    const cuerpo = JSON.parse(opts.body);
    assert.equal(cuerpo.routingPreference, "TRAFFIC_AWARE");
    assert.equal(cuerpo.polylineEncoding, "GEO_JSON_LINESTRING");
    // lng,lat del cliente → latitude/longitude de Google, en orden
    assert.deepEqual(cuerpo.origin.location.latLng, { latitude: -12.1555, longitude: -76.9715 });
    assert.deepEqual(cuerpo.intermediates[0].location.latLng, { latitude: -12.12, longitude: -77 });
    assert.deepEqual(cuerpo.destination.location.latLng, {
      latitude: -12.0905,
      longitude: -77.0315,
    });
    assert.ok(!JSON.stringify(r).includes("AIza-prueba"), "la clave no viaja al cliente");
  });

  it("sin clave usa OSRM (sin tráfico)", async () => {
    respuestas.push({ body: RESP() });
    const r = await calcularRuta(P, { clave: "" });
    assert.equal(r.fuente, "osrm");
    assert.equal(r.conTrafico, false);
    assert.match(llamadas[0].url, /router\.project-osrm\.org/);
    assert.equal(r.routes[0].legs[0].steps[1].maneuver.exit, 2);
  });

  it("si Google falla (error, HTTP 403 o sin rutas) cae a OSRM", async () => {
    respuestas.push(new Error("timeout"), { body: RESP() });
    assert.equal((await calcularRuta(P, { clave: "k" })).fuente, "osrm");
    _limpiarCache();
    respuestas.push({ ok: false, status: 403, body: {} }, { body: RESP() });
    assert.equal((await calcularRuta(P, { clave: "k" })).fuente, "osrm");
    _limpiarCache();
    respuestas.push({ body: {} }, { body: RESP() });
    assert.equal((await calcularRuta(P, { clave: "k" })).fuente, "osrm");
  });

  it("orden de respaldo: Google → Mapbox (con tráfico) → OSRM", async () => {
    respuestas.push(new Error("google caído"), { body: RESP() });
    const r = await calcularRuta(P, { clave: "k", token: "sk.prueba" });
    assert.equal(r.fuente, "mapbox");
    assert.equal(r.conTrafico, true);
    assert.ok(llamadas[1].url.includes("mapbox/driving-traffic/-76.9715,-12.1555;"));
    assert.ok(!JSON.stringify(r).includes("sk.prueba"), "el token no viaja al cliente");
    _limpiarCache();
    respuestas.push({ body: RESP() });
    assert.equal((await calcularRuta(P, { clave: "", token: "sk.prueba" })).fuente, "mapbox");
    _limpiarCache();
    respuestas.push(new Error("g"), new Error("m"), { body: RESP() });
    assert.equal((await calcularRuta(P, { clave: "k", token: "sk.x" })).fuente, "osrm");
  });

  it("si ningún proveedor responde → null", async () => {
    respuestas.push(new Error("caído"), new Error("caído"));
    assert.equal(await calcularRuta(P, { clave: "k" }), null);
  });

  it("reutiliza la misma ruta por 1 minuto", async () => {
    respuestas.push({ body: GOOGLE_RESP() });
    await calcularRuta(P, { clave: "k", ahora: 1000 });
    await calcularRuta(P, { clave: "k", ahora: 30_000 });
    assert.equal(llamadas.length, 1);
    respuestas.push({ body: GOOGLE_RESP() });
    await calcularRuta(P, { clave: "k", ahora: 70_000 });
    assert.equal(llamadas.length, 2);
  });

  it("respuesta sin rutas → null en normalizar", () => {
    assert.equal(normalizar({ code: "NoRoute" }), null);
    assert.equal(normalizarGoogle({ routes: [] }), null);
  });
});

describe("normalizarGoogle (a la forma de OSRM)", () => {
  const r = normalizarGoogle(GOOGLE_RESP()).routes[0];
  it("duración en segundos y geometría [lng, lat]", () => {
    assert.equal(r.duration, 1140);
    assert.equal(r.distance, 13100);
    assert.deepEqual(r.geometry.coordinates[0], [-76.97, -12.15]);
  });
  it("traduce las maniobras y la calle", () => {
    const [salida, rotonda, giro, llegada] = r.legs[0].steps;
    assert.equal(salida.maneuver.type, "depart");
    assert.equal(salida.name, "Av. Tomás Marsano");
    assert.deepEqual(salida.maneuver.location, [-76.97, -12.15]);
    assert.equal(rotonda.maneuver.type, "roundabout");
    assert.equal(rotonda.maneuver.exit, 2);
    assert.equal(rotonda.name, "Av. Angamos");
    assert.equal(giro.maneuver.type, "turn");
    assert.equal(giro.maneuver.modifier, "left");
    assert.equal(giro.name, "Jr. Áncash");
    // cada tramo termina en "arrive", como OSRM
    assert.equal(llegada.maneuver.type, "arrive");
    assert.deepEqual(llegada.maneuver.location, [-77.03, -12.09]);
  });
  it("calle y salida de rotonda desde el texto", () => {
    assert.equal(calleDeInstruccion("Continúa por Av. Brasil"), "Av. Brasil");
    assert.equal(calleDeInstruccion("Gira a la derecha"), "");
    assert.equal(salidaRotonda("Toma la 3.ª salida"), 3);
    assert.equal(salidaRotonda("toma la primera salida"), 1);
    assert.equal(salidaRotonda("Sigue recto"), undefined);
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

  const token = jwt.sign({ id: 3, email: "r@x.pe", role: "driver" }, process.env.JWT_SECRET, {
    algorithm: "HS256",
  });

  it("sin sesión → 401", async () => {
    assert.equal((await fetch(`${base}?puntos=-77,-12;-77.1,-12.1`)).status, 401);
  });
  it("puntos inválidos → 400", async () => {
    assert.equal(
      (await fetch(`${base}?puntos=x`, { headers: { Authorization: `Bearer ${token}` } })).status,
      400,
    );
  });
  it("con sesión devuelve la ruta normalizada", async () => {
    respuestas.push({ body: RESP() });
    const r = await fetch(`${base}?puntos=-77,-12;-77.1,-12.1`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.code, "Ok");
    assert.equal(j.routes[0].geometry.coordinates.length, 2);
  });
  it("si no hay proveedor disponible → 502", async () => {
    respuestas.push(new Error("caído"), new Error("caído"));
    const r = await fetch(`${base}?puntos=-77,-12;-77.2,-12.2`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(r.status, 502);
  });
});

describe("calcularMatriz (tiempos de viaje para reordenar entregas)", () => {
  const OSRM_TABLA = () => ({
    code: "Ok",
    durations: [
      [0, 300, null],
      [310, 0, 200],
      [400, 210, 0],
    ],
  });

  it("con clave usa Google computeRouteMatrix con tráfico; índices 0 omitidos y pares sin ruta", async () => {
    respuestas.push({
      body: [
        { destinationIndex: 1, duration: "120s", condition: "ROUTE_EXISTS" },
        { destinationIndex: 2, duration: "500s", condition: "ROUTE_EXISTS" },
        { originIndex: 1, duration: "130s", condition: "ROUTE_EXISTS" },
        { originIndex: 1, destinationIndex: 2, condition: "ROUTE_NOT_FOUND" },
        { originIndex: 2, duration: "510s", condition: "ROUTE_EXISTS" },
        { originIndex: 2, destinationIndex: 1, duration: "90s", condition: "ROUTE_EXISTS" },
      ],
    });
    const r = await calcularMatriz(P, { clave: "AIza-prueba", token: "" });
    assert.equal(r.fuente, "google");
    assert.equal(r.conTrafico, true);
    assert.deepEqual(r.duraciones, [
      [0, 120, 500],
      [130, 0, INALCANZABLE],
      [510, 90, 0],
    ]);
    const { url, opts } = llamadas[0];
    assert.equal(url, "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix");
    assert.equal(opts.headers["X-Goog-Api-Key"], "AIza-prueba");
    const cuerpo = JSON.parse(opts.body);
    assert.equal(cuerpo.routingPreference, "TRAFFIC_AWARE");
    assert.equal(cuerpo.origins.length, 3);
    assert.deepEqual(cuerpo.origins[0].waypoint.location.latLng, {
      latitude: -12.1555,
      longitude: -76.9715,
    });
  });

  it("si Google falla usa Mapbox driving-traffic con annotations=duration", async () => {
    respuestas.push(new Error("caído"), { body: OSRM_TABLA() });
    const r = await calcularMatriz(P, { clave: "AIza-prueba", token: "pk.prueba" });
    assert.equal(r.fuente, "mapbox");
    assert.equal(r.conTrafico, true);
    assert.equal(r.duraciones[0][2], INALCANZABLE); // null → inalcanzable
    assert.match(llamadas[1].url, /directions-matrix\/v1\/mapbox\/driving-traffic\//);
    assert.match(llamadas[1].url, /annotations=duration/);
  });

  it("sin claves (o si todo lo demás falla) usa OSRM table, sin tráfico", async () => {
    respuestas.push({ ok: false, status: 429, body: {} }, { body: OSRM_TABLA() });
    const r = await calcularMatriz(P, { clave: "", token: "pk.prueba" });
    assert.equal(r.fuente, "osrm");
    assert.equal(r.conTrafico, false);
    assert.match(llamadas[1].url, /^https:\/\/router\.project-osrm\.org\/table\/v1\/driving\//);
    assert.deepEqual(r.duraciones[1], [310, 0, 200]);
  });

  it("matriz con forma incorrecta se descarta; si nadie responde → null", async () => {
    respuestas.push({ body: { code: "Ok", durations: [[0, 1]] } });
    assert.equal(await calcularMatriz(P, { clave: "", token: "" }), null);
  });

  it("parsearPuntosMatriz limita a 10 puntos", () => {
    const once = Array.from({ length: 11 }, (_, i) => `-77.${i},-12`).join(";");
    assert.match(parsearPuntosMatriz(once).error, /Máximo 10/);
    assert.equal(parsearPuntosMatriz("-77,-12;-77.1,-12.1").puntos.length, 2);
  });
});

describe("GET /api/rutas/matriz", () => {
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
    base = `http://127.0.0.1:${servidor.address().port}/api/rutas/matriz`;
  });
  after(() => servidor.close());
  const token = jwt.sign({ id: 3, email: "r@x.pe", role: "driver" }, process.env.JWT_SECRET, {
    algorithm: "HS256",
  });
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  it("sin sesión → 401", async () => {
    assert.equal((await fetch(`${base}?puntos=-77,-12;-77.1,-12.1`)).status, 401);
  });
  it("puntos inválidos → 400", async () => {
    assert.equal((await fetch(`${base}?puntos=-77,-12`, auth)).status, 400);
  });
  it("con sesión devuelve duraciones (OSRM sin claves)", async () => {
    respuestas.push({
      body: {
        code: "Ok",
        durations: [
          [0, 60],
          [70, 0],
        ],
      },
    });
    const r = await fetch(`${base}?puntos=-77,-12;-77.1,-12.1`, auth);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), {
      duraciones: [
        [0, 60],
        [70, 0],
      ],
      fuente: "osrm",
      conTrafico: false,
    });
  });
  it("si no hay proveedor → 502", async () => {
    respuestas.push(new Error("caído"));
    assert.equal((await fetch(`${base}?puntos=-77,-12;-77.1,-12.1`, auth)).status, 502);
  });
});
