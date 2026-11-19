// GET /api/pedidos/:id/recorrido — trayecto GPS real hecho para entregar un pedido.
import { describe, it, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "secreto-solo-para-tests";

const consultas = [];
let pedidoBD;
let puntosBD;

function crearRequest() {
  const inputs = {};
  return {
    input(nombre, _tipo, valor) {
      inputs[nombre] = valor;
      return this;
    },
    async query(texto) {
      consultas.push({ texto, inputs });
      if (/FROM AKR_Pedidos p\s+LEFT JOIN AKR_Usuarios r/.test(texto)) return { recordset: pedidoBD ? [pedidoBD] : [] };
      if (/FROM AKR_Recorrido/.test(texto)) return { recordset: puntosBD };
      return { recordset: [], rowsAffected: [1] };
    },
  };
}

mock.module("../db.js", {
  namedExports: {
    getPool: async () => ({ request: crearRequest }),
    sql: { Int: "Int", Float: "Float", DateTime2: "DateTime2", NVarChar: () => "NVarChar" },
  },
});

const { default: express } = await import("express");
const { default: pedidosRoutes } = await import("../routes/pedidos.js");

let servidor;
let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/pedidos", pedidosRoutes);
  await new Promise((r) => {
    servidor = app.listen(0, "127.0.0.1", r);
  });
  base = `http://127.0.0.1:${servidor.address().port}/api/pedidos`;
});
after(() => servidor.close());

const T0 = Date.UTC(2026, 10, 19, 15, 0, 0);
beforeEach(() => {
  consultas.length = 0;
  pedidoBD = {
    Id_Pedido: 7,
    Estado: "entregado",
    Id_Repartidor: 9,
    Lat_Destino: -12.06,
    Lng_Destino: -77.04,
    Direccion_Destino: "Av. X 123",
    Entrega_Pedido: new Date(T0 + 900_000).toISOString(),
    Nombre_Cliente: "Ana",
    Apellido_Cliente: "Pérez",
  };
  puntosBD = [
    { Lat: -12.07, Lng: -77.05, Precision_M: 8, Id_Pedido: 7, Fecha: new Date(T0).toISOString() },
    { Lat: -12.065, Lng: -77.045, Precision_M: 8, Id_Pedido: 7, Fecha: new Date(T0 + 60_000).toISOString() },
    { Lat: -12.06, Lng: -77.04, Precision_M: 8, Id_Pedido: 7, Fecha: new Date(T0 + 120_000).toISOString() },
  ];
});

const token = (role, id) => jwt.sign({ id, email: "x@x.pe", role }, process.env.JWT_SECRET, { algorithm: "HS256" });
const pedir = (tk, id = 7) => fetch(`${base}/${id}/recorrido`, { headers: { Authorization: `Bearer ${tk}` } });

describe("GET /api/pedidos/:id/recorrido", () => {
  it("admin: puntos del pedido, resumen y la entrega", async () => {
    const r = await pedir(token("admin", 1));
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.puntos.length, 3);
    assert.equal(j.resumen.puntos, 3);
    assert.ok(j.resumen.distanciaM > 0);
    assert.equal(j.entregas.length, 1);
    assert.equal(j.entregas[0].Id_Pedido, 7);
    assert.equal(j.pedido.Id_Repartidor, 9);
    const q = consultas.find((c) => /FROM AKR_Recorrido/.test(c.texto));
    assert.match(q.texto, /WHERE Id_Pedido = @id/);
    assert.equal(q.inputs.id, 7);
  });

  it("el repartidor asignado puede verlo; otro repartidor no", async () => {
    assert.equal((await pedir(token("driver", 9))).status, 200);
    assert.equal((await pedir(token("driver", 10))).status, 403);
  });

  it("el cliente no accede al trayecto del repartidor", async () => {
    assert.equal((await pedir(token("customer", 5))).status, 403);
  });

  it("pedido en camino: sin entrega todavía", async () => {
    pedidoBD = { ...pedidoBD, Estado: "en_camino", Entrega_Pedido: null };
    const j = await (await pedir(token("admin", 1))).json();
    assert.deepEqual(j.entregas, []);
  });

  it("pedido inexistente → 404; id inválido → 400", async () => {
    pedidoBD = null;
    assert.equal((await pedir(token("admin", 1))).status, 404);
    assert.equal((await pedir(token("admin", 1), "abc")).status, 400);
  });
});
