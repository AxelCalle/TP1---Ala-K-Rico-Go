// /api/mapa: proxy de mosaicos de Mapbox. fetch se simula: no se llama a Mapbox.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";

const TOKEN = "pk.token-de-prueba";
process.env.MAPBOX_TOKEN = TOKEN;

const {
  default: mapa,
  mosaicoPermitido,
  limitesMosaico,
  limpiarCacheMapa,
} = await import("../routes/mapa.js");

// Mosaico z=14 que cae en San Martín de Porres (-12.0278, -77.0895)
function mosaicoDe(lat, lng, z) {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { z, x, y };
}
const SMP = mosaicoDe(-12.0278, -77.0895, 14);
const CUSCO = mosaicoDe(-13.53, -71.97, 14);

let servidor;
let base;
const fetchReal = globalThis.fetch;
let llamadas = [];
let respuestaMapbox;

before(async () => {
  const app = express();
  app.use("/api/mapa", mapa);
  await new Promise((ok) => {
    servidor = app.listen(0, ok);
  });
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => {
  globalThis.fetch = fetchReal;
  servidor.close();
});
beforeEach(() => {
  limpiarCacheMapa();
  llamadas = [];
  respuestaMapbox = () =>
    new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
      headers: { "content-type": "image/png" },
    });
  // Solo se simulan las llamadas a Mapbox; las de la prueba al servidor local son reales
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.mapbox.com")) {
      llamadas.push(String(url));
      return respuestaMapbox();
    }
    return fetchReal(url, init);
  };
});

const pedir = (m) => fetchReal(`${base}/api/mapa/${m.z}/${m.x}/${m.y}`, { redirect: "manual" });

describe("mosaicoPermitido", () => {
  it("acepta Lima en zoom 10–19 y rechaza otras zonas o zooms", () => {
    assert.equal(mosaicoPermitido(SMP.z, SMP.x, SMP.y), true);
    assert.equal(mosaicoPermitido(CUSCO.z, CUSCO.x, CUSCO.y), false);
    const lejos = mosaicoDe(-12.0278, -77.0895, 8);
    assert.equal(mosaicoPermitido(lejos.z, lejos.x, lejos.y), false);
    assert.equal(mosaicoPermitido(14, -1, 5), false);
    assert.equal(mosaicoPermitido(14, 2 ** 14, 5), false);
  });

  it("limitesMosaico contiene el punto de origen", () => {
    const b = limitesMosaico(SMP.z, SMP.x, SMP.y);
    assert.ok(b.latMin <= -12.0278 && -12.0278 <= b.latMax);
    assert.ok(b.lngMin <= -77.0895 && -77.0895 <= b.lngMax);
  });
});

describe("GET /api/mapa/:z/:x/:y", () => {
  it("sirve el mosaico de Mapbox sin exponer el token y lo cachea", async () => {
    const r = await pedir(SMP);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.equal(r.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.match(r.headers.get("cache-control"), /max-age=86400/);
    const cuerpo = Buffer.from(await r.arrayBuffer());
    assert.equal(cuerpo.toString("latin1").includes(TOKEN), false);
    for (const [, v] of r.headers) assert.equal(v.includes(TOKEN), false);
    assert.equal(llamadas.length, 1);
    assert.ok(llamadas[0].includes(`/${SMP.z}/${SMP.x}/${SMP.y}@2x`));

    await pedir(SMP);
    assert.equal(llamadas.length, 1, "la segunda vez sale de la caché");
  });

  it("fuera de Lima redirige a CARTO sin llamar a Mapbox", async () => {
    const r = await pedir(CUSCO);
    assert.equal(r.status, 302);
    assert.match(r.headers.get("location"), /^https:\/\/a\.basemaps\.cartocdn\.com\//);
    assert.equal(llamadas.length, 0);
  });

  it("si Mapbox falla redirige a CARTO y no cachea", async () => {
    respuestaMapbox = () => new Response("x", { status: 503 });
    const r = await pedir(SMP);
    assert.equal(r.status, 302);
    assert.equal(r.headers.get("location").includes(TOKEN), false);
    respuestaMapbox = () =>
      new Response(Buffer.from([1]), { headers: { "content-type": "image/png" } });
    assert.equal((await pedir(SMP)).status, 200);
  });

  it("sin MAPBOX_TOKEN usa CARTO", async () => {
    delete process.env.MAPBOX_TOKEN;
    try {
      const r = await pedir(SMP);
      assert.equal(r.status, 302);
      assert.equal(llamadas.length, 0);
    } finally {
      process.env.MAPBOX_TOKEN = TOKEN;
    }
  });

  it("rechaza coordenadas no numéricas", async () => {
    const r = await fetchReal(`${base}/api/mapa/14/abc/1`, { redirect: "manual" });
    assert.equal(r.status, 400);
  });
});
