// Llaves de acceso (passkeys): base de datos y verificación WebAuthn simuladas.
// Lo criptográfico lo prueba @simplewebauthn; aquí se prueba el flujo y la seguridad
// alrededor: desafíos de un solo uso, dueño de la llave, cuenta inactiva, sesión.
import { describe, it, before, after, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = "secreto-solo-para-tests";
process.env.WEBAUTHN_RP_ID = "anteats.test";
process.env.WEBAUTHN_ORIGENES = "https://anteats.test";

const consultas = [];
let llavesUsuario = [];
let filaIngreso = null;
let verificarRegistro;
let verificarIngreso;
let ultimasOpcionesVerificacion;

function crearRequest() {
  const inputs = {};
  return {
    input(nombre, _tipo, valor) {
      inputs[nombre] = valor;
      return this;
    },
    async query(texto) {
      consultas.push({ texto, inputs });
      if (/SELECT Credencial_Id, Transportes FROM AKR_LlavesAcceso/.test(texto))
        return { recordset: llavesUsuario };
      if (/INSERT INTO AKR_LlavesAcceso/.test(texto))
        return { recordset: [{ Id_Llave: 7 }], rowsAffected: [1] };
      if (/FROM AKR_LlavesAcceso l/.test(texto))
        return { recordset: filaIngreso ? [filaIngreso] : [] };
      if (/DELETE FROM AKR_LlavesAcceso/.test(texto))
        return { recordset: [], rowsAffected: [inputs.id === 7 ? 1 : 0] };
      if (/Id_Llave AS id/.test(texto)) return { recordset: [{ id: 7, nombre: "iPhone" }] };
      return { recordset: [], rowsAffected: [1] };
    },
  };
}

mock.module("../db.js", {
  namedExports: {
    getPool: async () => ({ request: crearRequest }),
    sql: {
      Int: "Int",
      BigInt: "BigInt",
      Bit: "Bit",
      NVarChar: () => "NVarChar",
      VarBinary: () => "VarBinary",
    },
  },
});

mock.module("@simplewebauthn/server", {
  namedExports: {
    generateRegistrationOptions: async (o) => ({
      challenge: "reto-registro",
      rp: { id: o.rpID },
      user: { name: o.userName },
      excludeCredentials: o.excludeCredentials,
      authenticatorSelection: o.authenticatorSelection,
    }),
    generateAuthenticationOptions: async (o) => ({
      challenge: "reto-ingreso",
      rpId: o.rpID,
      userVerification: o.userVerification,
    }),
    verifyRegistrationResponse: async (o) => {
      ultimasOpcionesVerificacion = o;
      return verificarRegistro(o);
    },
    verifyAuthenticationResponse: async (o) => {
      ultimasOpcionesVerificacion = o;
      return verificarIngreso(o);
    },
  },
});

const { default: express } = await import("express");
const { default: llaves } = await import("../routes/llaves.js");
const { consumirDesafio, firmarDesafio, nombreLlave, _limpiarDesafios } =
  await import("../lib/llaves.js");

let servidor;
let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth/llaves", llaves);
  await new Promise((r) => {
    servidor = app.listen(0, "127.0.0.1", r);
  });
  base = `http://127.0.0.1:${servidor.address().port}/api/auth/llaves`;
});
after(() => servidor.close());
beforeEach(() => {
  consultas.length = 0;
  llavesUsuario = [];
  filaIngreso = null;
  ultimasOpcionesVerificacion = null;
  _limpiarDesafios();
  verificarRegistro = () => ({
    verified: true,
    registrationInfo: {
      credential: {
        id: "cred-1",
        publicKey: new Uint8Array([1, 2, 3]),
        counter: 0,
        transports: ["internal", "hybrid"],
      },
      credentialBackedUp: true,
    },
  });
  verificarIngreso = () => ({ verified: true, authenticationInfo: { newCounter: 5 } });
});

const tokenDe = (id = 3) =>
  jwt.sign(
    { id, email: "ana@x.pe", role: "customer", nombre: "Ana", apellido: "Ruiz" },
    process.env.JWT_SECRET,
    { algorithm: "HS256" },
  );
const json = (cuerpo, token) => ({
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(cuerpo ?? {}),
});

describe("desafíos", () => {
  it("se usan una sola vez y solo para su tipo y usuario", () => {
    const t = firmarDesafio("abc", "registro", 3);
    assert.equal(consumirDesafio(t, "ingreso", 3), null, "otro tipo");
    assert.equal(consumirDesafio(t, "registro", 4), null, "otro usuario");
    assert.equal(consumirDesafio(t, "registro", 3), "abc");
    assert.equal(consumirDesafio(t, "registro", 3), null, "ya usado");
  });
  it("rechaza desafíos vencidos o mal firmados", () => {
    const vencido = jwt.sign(
      { challenge: "x", tipo: "ingreso", idUsuario: null, exp: Math.floor(Date.now() / 1000) - 10 },
      process.env.JWT_SECRET,
    );
    assert.equal(consumirDesafio(vencido, "ingreso"), null);
    assert.equal(
      consumirDesafio(jwt.sign({ challenge: "x", tipo: "ingreso" }, "otro-secreto"), "ingreso"),
      null,
    );
    assert.equal(consumirDesafio("basura", "ingreso"), null);
  });
  it("nombre de la llave: el del usuario o el del equipo", () => {
    assert.equal(nombreLlave(" Mi iPhone ", ""), "Mi iPhone");
    assert.equal(
      nombreLlave("", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"),
      "iPhone",
    );
    assert.equal(nombreLlave(undefined, "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "Windows");
  });
});

describe("registro de llave", () => {
  it("sin sesión → 401", async () => {
    assert.equal((await fetch(`${base}/registro/opciones`, json({}))).status, 401);
  });

  it("opciones: dominio configurado, verificación biométrica obligatoria y excluye llaves existentes", async () => {
    llavesUsuario = [{ Credencial_Id: "vieja", Transportes: "internal" }];
    const r = await fetch(`${base}/registro/opciones`, json({}, tokenDe()));
    assert.equal(r.status, 200);
    const { opciones, desafio } = await r.json();
    assert.equal(opciones.rp.id, "anteats.test");
    assert.deepEqual(opciones.authenticatorSelection, {
      residentKey: "required",
      userVerification: "required",
    });
    assert.deepEqual(opciones.excludeCredentials, [{ id: "vieja", transports: ["internal"] }]);
    assert.ok(desafio);
  });

  it("verificar: guarda la clave pública y no acepta el mismo desafío dos veces", async () => {
    const t = tokenDe();
    const { desafio } = await (await fetch(`${base}/registro/opciones`, json({}, t))).json();
    const r = await fetch(
      `${base}/registro/verificar`,
      json({ desafio, respuesta: { id: "cred-1" }, nombre: "iPhone de Ana" }, t),
    );
    assert.equal(r.status, 201);
    assert.deepEqual(await r.json(), { ok: true, id: 7, nombre: "iPhone de Ana" });
    assert.equal(ultimasOpcionesVerificacion.expectedChallenge, "reto-registro");
    assert.deepEqual(ultimasOpcionesVerificacion.expectedOrigin, ["https://anteats.test"]);
    assert.equal(ultimasOpcionesVerificacion.requireUserVerification, true);
    const insert = consultas.find((c) => /INSERT INTO AKR_LlavesAcceso/.test(c.texto));
    assert.equal(insert.inputs.usuario, 3);
    assert.equal(insert.inputs.cred, "cred-1");
    assert.equal(insert.inputs.transportes, "internal,hybrid");
    assert.equal(insert.inputs.respaldada, 1);
    // Repetir el mismo desafío
    const otra = await fetch(
      `${base}/registro/verificar`,
      json({ desafio, respuesta: { id: "cred-1" } }, t),
    );
    assert.equal(otra.status, 400);
  });

  it("el desafío de un usuario no sirve para otro", async () => {
    const { desafio } = await (
      await fetch(`${base}/registro/opciones`, json({}, tokenDe(3)))
    ).json();
    const r = await fetch(
      `${base}/registro/verificar`,
      json({ desafio, respuesta: { id: "c" } }, tokenDe(4)),
    );
    assert.equal(r.status, 400);
  });

  it("llave que no verifica → 400 y no se guarda", async () => {
    verificarRegistro = () => {
      throw new Error("origen inesperado");
    };
    const t = tokenDe();
    const { desafio } = await (await fetch(`${base}/registro/opciones`, json({}, t))).json();
    const r = await fetch(
      `${base}/registro/verificar`,
      json({ desafio, respuesta: { id: "c" } }, t),
    );
    assert.equal(r.status, 400);
    assert.ok(!consultas.some((c) => /INSERT INTO AKR_LlavesAcceso/.test(c.texto)));
  });
});

describe("ingreso con llave", () => {
  const FILA = {
    Id_Llave: 7,
    Credencial_Id: "cred-1",
    Clave_Publica: Buffer.from([1, 2, 3]),
    Contador: 2,
    Transportes: "internal,hybrid",
    Id_Usuario: 3,
    Nombre_Usuario: "Ana",
    Apellido_Usuario: "Ruiz",
    Email_Usuario: "ana@x.pe",
    Activo_Usuario: true,
    Id_Roles: 2,
    Nombre_Role: "Repartidor",
  };
  const pedirDesafio = async () => await (await fetch(`${base}/ingreso/opciones`, json({}))).json();

  it("opciones sin sesión, con verificación biométrica obligatoria", async () => {
    const { opciones, desafio } = await pedirDesafio();
    assert.equal(opciones.rpId, "anteats.test");
    assert.equal(opciones.userVerification, "required");
    assert.ok(desafio);
  });

  it("llave válida → sesión igual que el login con contraseña, y actualiza el contador", async () => {
    filaIngreso = FILA;
    const { desafio } = await pedirDesafio();
    const r = await fetch(
      `${base}/ingreso/verificar`,
      json({ desafio, respuesta: { id: "cred-1" } }),
    );
    assert.equal(r.status, 200);
    const { token, usuario } = await r.json();
    assert.equal(usuario.role, "driver");
    assert.equal(usuario.email, "ana@x.pe");
    const datos = jwt.verify(token, process.env.JWT_SECRET);
    assert.equal(datos.id, 3);
    assert.equal(datos.amr, "llave");
    assert.equal(ultimasOpcionesVerificacion.credential.counter, 2);
    const upd = consultas.find((c) => /UPDATE AKR_LlavesAcceso SET Contador/.test(c.texto));
    assert.equal(upd.inputs.contador, 5);
  });

  it("llave desconocida o cuenta inactiva → 401 con el mismo mensaje", async () => {
    let { desafio } = await pedirDesafio();
    let r = await fetch(`${base}/ingreso/verificar`, json({ desafio, respuesta: { id: "nada" } }));
    assert.equal(r.status, 401);
    assert.equal((await r.json()).error, "llave_no_reconocida");
    filaIngreso = { ...FILA, Activo_Usuario: false };
    ({ desafio } = await pedirDesafio());
    r = await fetch(`${base}/ingreso/verificar`, json({ desafio, respuesta: { id: "cred-1" } }));
    assert.equal(r.status, 401);
    assert.equal((await r.json()).error, "llave_no_reconocida");
  });

  it("firma inválida (o llave clonada con contador menor) → 401, sin sesión", async () => {
    filaIngreso = FILA;
    verificarIngreso = () => {
      throw new Error("contador inesperado");
    };
    const { desafio } = await pedirDesafio();
    const r = await fetch(
      `${base}/ingreso/verificar`,
      json({ desafio, respuesta: { id: "cred-1" } }),
    );
    assert.equal(r.status, 401);
    assert.ok(!consultas.some((c) => /UPDATE AKR_LlavesAcceso SET Contador/.test(c.texto)));
  });

  it("sin desafío o desafío reutilizado → 400", async () => {
    filaIngreso = FILA;
    assert.equal(
      (await fetch(`${base}/ingreso/verificar`, json({ respuesta: { id: "cred-1" } }))).status,
      400,
    );
    const { desafio } = await pedirDesafio();
    assert.equal(
      (await fetch(`${base}/ingreso/verificar`, json({ desafio, respuesta: { id: "cred-1" } })))
        .status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/ingreso/verificar`, json({ desafio, respuesta: { id: "cred-1" } })))
        .status,
      400,
    );
  });
});

describe("mis llaves", () => {
  it("lista y borra solo llaves propias", async () => {
    const t = tokenDe();
    const lista = await fetch(base, { headers: { Authorization: `Bearer ${t}` } });
    assert.deepEqual(await lista.json(), [{ id: 7, nombre: "iPhone" }]);
    const ok = await fetch(`${base}/7`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${t}` },
    });
    assert.equal(ok.status, 200);
    const del = consultas.find((c) => /DELETE FROM AKR_LlavesAcceso/.test(c.texto));
    assert.match(del.texto, /Id_Usuario = @usuario/);
    assert.equal(del.inputs.usuario, 3);
    const ajena = await fetch(`${base}/99`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${t}` },
    });
    assert.equal(ajena.status, 404);
  });
});
