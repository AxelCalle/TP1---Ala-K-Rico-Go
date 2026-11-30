// Rutas de pedidos
import { Router } from 'express';
import { getPool, sql } from '../db.js';
import { verificarToken } from '../middleware/verificarToken.js';
import { registrarAuditoria } from '../middleware/auditoria.js';
import { validarTransicion } from '../lib/pedidos.js';

const router = Router();

import { obtenerNegocio } from '../lib/negocio.js';
import { resumirRecorrido } from '../lib/recorrido.js';

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
    * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
router.use(verificarToken);

// GET /api/pedidos  — lista según rol; admin: paginado con ?page=&pageSize=&estado=
router.get('/', async (req, res) => {
  try {
    const pool = await getPool();

    if (req.usuario.role === 'admin') {
      const page     = Math.max(parseInt(req.query.page,     10) || 1, 1);
      const pageSize = Math.min(Math.max(parseInt(req.query.pageSize, 10) || 20, 1), 100);
      const offset   = (page - 1) * pageSize;
      const { estado, grupo } = req.query;

      const validStates = ['sin_asignar','asignado','en_camino','entregado','cancelado'];
      const GRUPOS = {
        activos:     "p.Estado IN ('sin_asignar','asignado','en_camino')",
        completados: "p.Estado IN ('entregado','cancelado')",
      };

      let whereClause = '';
      if (estado && validStates.includes(estado)) {
        whereClause = 'WHERE p.Estado = @estado';
      } else if (grupo && GRUPOS[grupo]) {
        whereClause = `WHERE ${GRUPOS[grupo]}`;
      }

      const SORT_FIELDS = { id: 'p.Id_Pedido', fecha: 'p.Creacion_Pedido', estado: 'p.Estado' };
      const sortField = SORT_FIELDS[req.query.sortBy] ?? 'p.Creacion_Pedido';
      const sortDir   = req.query.sortDir === 'asc' ? 'ASC' : 'DESC';

      // En vista "todos" (sin grupo), los pedidos activos flotan siempre al tope
      const orderBy = (!grupo || !GRUPOS[grupo]) && !estado
        ? `CASE WHEN p.Estado IN ('sin_asignar','asignado','en_camino') THEN 0 ELSE 1 END, ${sortField} ${sortDir}`
        : `${sortField} ${sortDir}`;

      const dataReq  = pool.request()
        .input('offset',   sql.Int, offset)
        .input('pageSize', sql.Int, pageSize);
      const countReq = pool.request();
      if (estado && validStates.includes(estado)) {
        dataReq.input('estado',  sql.NVarChar(20), estado);
        countReq.input('estado', sql.NVarChar(20), estado);
      }

      const [dataRes, countRes] = await Promise.all([
        dataReq.query(`
          SELECT p.*,
            c.Nombre_Usuario   AS Nombre_Cliente,
            c.Apellido_Usuario AS Apellido_Cliente,
            r.Nombre_Usuario   AS Nombre_Repartidor,
            r.Apellido_Usuario AS Apellido_Repartidor
          FROM AKR_Pedidos p
          LEFT JOIN AKR_Usuarios c ON p.Id_Cliente    = c.Id_Usuario
          LEFT JOIN AKR_Usuarios r ON p.Id_Repartidor = r.Id_Usuario
          ${whereClause}
          ORDER BY ${orderBy}
          OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
        `),
        countReq.query(`SELECT COUNT(*) AS total FROM AKR_Pedidos p ${whereClause}`),
      ]);

      const totalItems = countRes.recordset[0].total;
      return res.json({
        items:      dataRes.recordset,
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      });
    }

    if (req.usuario.role === 'driver') {
      const result = await pool.request()
        .input('idRep', sql.Int, req.usuario.id)
        .query(`
          SELECT p.*,
            c.Nombre_Usuario   AS Nombre_Cliente,
            c.Apellido_Usuario AS Apellido_Cliente
          FROM AKR_Pedidos p
          LEFT JOIN AKR_Usuarios c ON p.Id_Cliente = c.Id_Usuario
          WHERE p.Id_Repartidor = @idRep
            AND (p.Estado IN ('asignado','en_camino')
                 -- entregas de hoy (hora de Lima) para el historial del repartidor
                 OR (p.Estado = 'entregado'
                     AND CAST(DATEADD(HOUR, -5, p.Entrega_Pedido) AS DATE)
                         = CAST(DATEADD(HOUR, -5, GETUTCDATE()) AS DATE)))
          ORDER BY p.Creacion_Pedido DESC
        `);
      return res.json(result.recordset);
    }

    // customer
    const result = await pool.request()
      .input('idCli', sql.Int, req.usuario.id)
      .query(`
        SELECT p.*,
          -- Teléfono del repartidor solo mientras el pedido está activo (HU018 / CP052)
          CASE WHEN p.Estado IN ('asignado','en_camino') THEN r.Telf_Usuario END AS Telf_Repartidor,
          r.Nombre_Usuario   AS Nombre_Repartidor,
          r.Apellido_Usuario AS Apellido_Repartidor
        FROM AKR_Pedidos p
        LEFT JOIN AKR_Usuarios r ON p.Id_Repartidor = r.Id_Usuario
        WHERE p.Id_Cliente = @idCli
        ORDER BY p.Creacion_Pedido DESC
      `);
    return res.json(result.recordset);
  } catch (err) {
    console.error('GET /pedidos:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

// GET /api/pedidos/:id
router.get('/:id', async (req, res) => {
  const idNum = parseInt(req.params.id, 10);
  if (!idNum || isNaN(idNum)) {
    return res.status(400).json({ error: 'ID de pedido inválido.' });
  }
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, idNum)
      .query(`
        SELECT p.*,
          c.Nombre_Usuario  AS Nombre_Cliente,
          c.Apellido_Usuario AS Apellido_Cliente,
          c.Telf_Usuario    AS Telf_Cliente,
          r.Nombre_Usuario  AS Nombre_Repartidor,
          r.Apellido_Usuario AS Apellido_Repartidor,
          -- Teléfono del repartidor solo mientras el pedido está activo (HU018 / CP052)
          CASE WHEN p.Estado IN ('asignado','en_camino') THEN r.Telf_Usuario END AS Telf_Repartidor
        FROM AKR_Pedidos p
        INNER JOIN AKR_Usuarios c ON p.Id_Cliente = c.Id_Usuario
        LEFT  JOIN AKR_Usuarios r ON p.Id_Repartidor = r.Id_Usuario
        WHERE p.Id_Pedido = @id
      `);

    const pedido = result.recordset[0];
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });

    // Solo el cliente dueño, su repartidor asignado, o admin pueden verlo
    if (
      req.usuario.role !== 'admin' &&
      pedido.Id_Cliente !== req.usuario.id &&
      pedido.Id_Repartidor !== req.usuario.id
    ) {
      return res.status(403).json({ error: 'Acceso denegado.' });
    }

    return res.json(pedido);
  } catch (err) {
    console.error('GET /pedidos/:id:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

// GET /api/pedidos/:id/recorrido — trayecto GPS real hecho para entregar este pedido
// (puntos de AKR_Recorrido con este Id_Pedido). Solo admin o el repartidor asignado.
// Misma forma que GET /api/repartidores/:id/recorrido, más los datos del pedido.
router.get('/:id/recorrido', async (req, res) => {
  const idNum = parseInt(req.params.id, 10);
  if (!idNum || isNaN(idNum) || idNum < 1) {
    return res.status(400).json({ error: 'ID de pedido inválido.' });
  }
  try {
    const pool = await getPool();
    const ped = await pool.request()
      .input('id', sql.Int, idNum)
      .query(`
        SELECT p.Id_Pedido, p.Estado, p.Id_Repartidor, p.Lat_Destino, p.Lng_Destino,
               p.Direccion_Destino, p.Creacion_Pedido, p.Asignacion_Pedido, p.Entrega_Pedido,
               r.Nombre_Usuario AS Nombre_Repartidor, r.Apellido_Usuario AS Apellido_Repartidor,
               c.Nombre_Usuario AS Nombre_Cliente, c.Apellido_Usuario AS Apellido_Cliente
        FROM AKR_Pedidos p
        LEFT JOIN AKR_Usuarios r ON r.Id_Usuario = p.Id_Repartidor
        LEFT JOIN AKR_Usuarios c ON c.Id_Usuario = p.Id_Cliente
        WHERE p.Id_Pedido = @id
      `);
    const pedido = ped.recordset[0];
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });
    if (req.usuario.role !== 'admin' && !(req.usuario.role === 'driver' && pedido.Id_Repartidor === req.usuario.id)) {
      return res.status(403).json({ error: 'Acceso denegado.' });
    }

    const puntos = await pool.request()
      .input('id', sql.Int, idNum)
      .query(`
        SELECT TOP (20000) Lat, Lng, Precision_M, Id_Pedido, Fecha
        FROM AKR_Recorrido
        WHERE Id_Pedido = @id
        ORDER BY Fecha, Id_Punto
      `);
    const lista = puntos.recordset;
    return res.json({
      fecha: lista[0] ? new Date(lista[0].Fecha).toISOString().slice(0, 10) : null,
      pedido,
      resumen: resumirRecorrido(lista.map((p) => ({ lat: p.Lat, lng: p.Lng, fecha: p.Fecha }))),
      puntos: lista,
      entregas: pedido.Estado === 'entregado' && pedido.Entrega_Pedido
        ? [{
            Id_Pedido: pedido.Id_Pedido,
            Lat_Destino: pedido.Lat_Destino,
            Lng_Destino: pedido.Lng_Destino,
            Direccion_Destino: pedido.Direccion_Destino,
            Entrega_Pedido: pedido.Entrega_Pedido,
            Nombre_Cliente: pedido.Nombre_Cliente,
            Apellido_Cliente: pedido.Apellido_Cliente,
          }]
        : [],
    });
  } catch (err) {
    console.error('GET /pedidos/:id/recorrido:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

// POST /api/pedidos  — crear pedido (clientes y admins)
router.post('/', async (req, res) => {
  if (!['customer', 'admin'].includes(req.usuario.role)) {
    return res.status(403).json({ error: 'Sin permiso para crear pedidos.' });
  }

  const { latDestino, lngDestino, direccionDestino, productos, total, latOrigen, lngOrigen } = req.body;

  if (!latDestino || !lngDestino || !direccionDestino) {
    return res.status(400).json({ error: 'Ubicación de destino es obligatoria.' });
  }
  if (!isFinite(latDestino) || Math.abs(latDestino) > 90)
    return res.status(400).json({ error: 'Latitud de destino inválida.' });
  if (!isFinite(lngDestino) || Math.abs(lngDestino) > 180)
    return res.status(400).json({ error: 'Longitud de destino inválida.' });
  if (latOrigen !== undefined && latOrigen !== null && (!isFinite(latOrigen) || Math.abs(latOrigen) > 90))
    return res.status(400).json({ error: 'Latitud de origen inválida.' });
  if (lngOrigen !== undefined && lngOrigen !== null && (!isFinite(lngOrigen) || Math.abs(lngOrigen) > 180))
    return res.status(400).json({ error: 'Longitud de origen inválida.' });
  if (total !== undefined && total !== null && (!isFinite(total) || total < 0))
    return res.status(400).json({ error: 'Total inválido.' });

  // Ubicación del local y radio de cobertura configurados por el admin (AKR_ConfigNegocio)
  let negocio;
  try {
    negocio = await obtenerNegocio(await getPool());
  } catch (err) {
    console.error('POST /pedidos (config negocio):', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
  const distKm = haversineKm(negocio.lat, negocio.lng, latDestino, lngDestino);
  if (distKm > negocio.radioKm) {
    return res.status(400).json({
      error: `La dirección de entrega está fuera de nuestra zona de cobertura (máximo ${negocio.radioKm} km).`,
      distanciaKm: Math.round(distKm * 10) / 10,
    });
  }

  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('idCliente',   sql.Int,          req.usuario.id)
      .input('latDest',     sql.Float,         latDestino)
      .input('lngDest',     sql.Float,         lngDestino)
      .input('direccion',   sql.NVarChar(300), direccionDestino)
      .input('productos',   sql.NVarChar(sql.MAX), productos ? JSON.stringify(productos) : null)
      .input('total',       sql.Decimal(10,2), total ?? null)
      // El origen es siempre el local configurado: un cliente con datos viejos no lo altera
      .input('latOrigen',   sql.Float,         negocio.lat)
      .input('lngOrigen',   sql.Float,         negocio.lng)
      .query(`
        INSERT INTO AKR_Pedidos
          (Id_Cliente, Lat_Destino, Lng_Destino, Direccion_Destino,
           Productos, Total, Lat_Origen, Lng_Origen)
        OUTPUT INSERTED.Id_Pedido
        VALUES
          (@idCliente, @latDest, @lngDest, @direccion,
           @productos, @total, @latOrigen, @lngOrigen)
      `);

    const id = result.recordset[0].Id_Pedido;
    await registrarAuditoria(pool, req.usuario.id, null, 'pedido_creado',
      `Pedido #${id} creado por cliente ${req.usuario.id}`, req);

    return res.status(201).json({ ok: true, id });
  } catch (err) {
    console.error('POST /pedidos:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

// PATCH /api/pedidos/:id/estado  — cambiar estado
router.patch('/:id/estado', async (req, res) => {
  const idNum = parseInt(req.params.id, 10);
  if (!idNum || isNaN(idNum) || idNum < 1) {
    return res.status(400).json({ error: 'ID de pedido inválido.' });
  }
  const { estado } = req.body;

  try {
    const pool = await getPool();

    // Obtener pedido actual
    const cur = await pool.request()
      .input('id', sql.Int, idNum)
      .query('SELECT * FROM AKR_Pedidos WHERE Id_Pedido = @id');
    const pedido = cur.recordset[0];
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado.' });

    // Propiedad del pedido: el repartidor solo sus pedidos; el cliente solo los suyos
    if (req.usuario.role === 'driver' && pedido.Id_Repartidor !== req.usuario.id) {
      return res.status(403).json({ error: 'Acceso denegado.' });
    }
    if (req.usuario.role === 'customer' && pedido.Id_Cliente !== req.usuario.id) {
      return res.status(403).json({ error: 'Acceso denegado.' });
    }

    // Transiciones permitidas por rol (sin regresar desde entregado o cancelado)
    const v = validarTransicion(req.usuario.role, pedido.Estado, estado, {
      tieneRepartidor: pedido.Id_Repartidor != null,
    });
    if (!v.ok) return res.status(v.status).json({ error: v.error });
    // Reintento sobre un estado ya aplicado: no se repiten notificaciones ni calificaciones
    if (v.sinCambios) return res.json({ ok: true, sinCambios: true });

    const now = new Date();
    const actualizado = await pool.request()
      .input('id',       sql.Int,         idNum)
      .input('actual',   sql.NVarChar(20), pedido.Estado)
      .input('estado',   sql.NVarChar(20), estado)
      .input('asignado', sql.DateTime,     estado === 'asignado'  ? now : null)
      .input('entrega',  sql.DateTime,     estado === 'entregado' ? now : null)
      .input('cancel',   sql.DateTime,     estado === 'cancelado' ? now : null)
      .input('liberar',  sql.Bit,          estado === 'sin_asignar' ? 1 : 0)
      .query(`
        UPDATE AKR_Pedidos SET
          Estado              = @estado,
          Id_Repartidor       = CASE WHEN @liberar = 1 THEN NULL ELSE Id_Repartidor END,
          Asignacion_Pedido   = CASE WHEN @liberar = 1 THEN NULL
                                     ELSE COALESCE(Asignacion_Pedido, @asignado) END,
          Entrega_Pedido      = COALESCE(Entrega_Pedido, @entrega),
          Cancelacion_Pedido  = COALESCE(Cancelacion_Pedido, @cancel)
        WHERE Id_Pedido = @id AND Estado = @actual
      `);
    // Otro usuario cambió el pedido entre la lectura y la actualización
    if (actualizado.rowsAffected[0] === 0) {
      return res.status(409).json({ error: 'El pedido cambió de estado. Recarga e inténtalo de nuevo.' });
    }

    // Crear notificación si corresponde
    // Notificaciones solo si hay cliente registrado (no pedidos WhatsApp sin cuenta)
    if (['asignado','en_camino','entregado','cancelado'].includes(estado) && pedido.Id_Cliente) {
      const mensajes = {
        asignado:   `Tu pedido #${idNum} fue asignado a un repartidor.`,
        en_camino:  `Tu pedido #${idNum} está en camino.`,
        entregado:  `Tu pedido #${idNum} fue entregado. ¡Buen provecho!`,
        cancelado:  `Tu pedido #${idNum} fue cancelado.`,
      };
      const tipoNotif = estado === 'en_camino' ? 'pedido_en_camino' : estado;
      await pool.request()
        .input('idCli',  sql.Int,          pedido.Id_Cliente)
        .input('tipo',   sql.NVarChar(30),  tipoNotif)
        .input('msg',    sql.NVarChar(300), mensajes[estado])
        .input('idPed',  sql.Int,           idNum)
        .query(`
          INSERT INTO AKR_Notificaciones (Id_Cliente, Tipo, Mensaje, Id_Pedido)
          VALUES (@idCli, @tipo, @msg, @idPed)
        `);
    }

    // Calificación automática al confirmar entrega (HU013)
    if (estado === 'entregado' && pedido.Id_Repartidor) {
      try {
        // Distancia haversine origen→destino en km
        const R = 6371;
        const φ1 = pedido.Lat_Origen  * Math.PI / 180;
        const φ2 = pedido.Lat_Destino * Math.PI / 180;
        const Δφ = φ2 - φ1;
        const Δλ = (pedido.Lng_Destino - pedido.Lng_Origen) * Math.PI / 180;
        const a = Math.sin(Δφ/2)**2 + Math.cos(φ1)*Math.cos(φ2)*Math.sin(Δλ/2)**2;
        const km = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        // ETA esperado (misma fórmula que frontend: 25 km/h)
        const etaEsperadoMin = Math.max(1, Math.round((km / 25) * 60));

        // Tiempo real desde asignación hasta entrega
        const asignacion = pedido.Asignacion_Pedido ? new Date(pedido.Asignacion_Pedido) : now;
        const tiempoRealMin = (now - asignacion) / 60000;

        // Incidencias del pedido
        const incRes = await pool.request()
          .input('idPed2', sql.Int, idNum)
          .query('SELECT COUNT(*) AS total FROM AKR_Incidencias WHERE Id_Pedido = @idPed2');
        const numInc = incRes.recordset[0].total;

        // Puntuación: base 5, penalidad por tardanza e incidencias
        const ratio = etaEsperadoMin > 0 ? tiempoRealMin / etaEsperadoMin : 1;
        let puntuacion = 5;
        if (ratio > 2.0) puntuacion -= 2;
        else if (ratio > 1.3) puntuacion -= 1;
        puntuacion = Math.max(1, puntuacion - numInc);

        const detalle =
          `ETA esperado: ${etaEsperadoMin}min | Tiempo real: ${Math.round(tiempoRealMin)}min | Incidencias: ${numInc}`;

        await pool.request()
          .input('idPedCal', sql.Int,          idNum)
          .input('idRepCal', sql.Int,          pedido.Id_Repartidor)
          .input('puntaje',  sql.TinyInt,       puntuacion)
          .input('detalle',  sql.NVarChar(200), detalle)
          .query(`
            INSERT INTO AKR_Calificaciones (Id_Pedido, Id_Repartidor, Puntuacion, Detalle)
            VALUES (@idPedCal, @idRepCal, @puntaje, @detalle)
          `);

        // Alerta al admin si calificación < 3 (HU013 Esc.3)
        if (puntuacion < 3) {
          await pool.request()
            .input('tipoAl', sql.NVarChar(60),   'calificacion_baja')
            .input('msgAl',  sql.NVarChar(500),
              `Alerta de bajo desempeño: repartidor ID ${pedido.Id_Repartidor} obtuvo ${puntuacion}/5 ` +
              `en pedido #${idNum}. ${detalle}`)
            .input('datosAl', sql.NVarChar(sql.MAX), JSON.stringify({
              idPedido: idNum, idRepartidor: pedido.Id_Repartidor, puntuacion, detalle,
            }))
            .query(`
              INSERT INTO AKR_Alertas_Admin (Tipo, Mensaje, Datos)
              VALUES (@tipoAl, @msgAl, @datosAl)
            `);
        }
      } catch (errCal) {
        console.error('Error al registrar calificación automática:', errCal.message);
      }
    }

    await registrarAuditoria(pool, req.usuario.id, null, 'estado_pedido',
      `Pedido #${idNum} → ${estado}`, req);

    return res.json({ ok: true });
  } catch (err) {
    console.error('PATCH /pedidos/:id/estado:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

// PATCH /api/pedidos/:id/asignar  — admin asigna o desasigna repartidor
router.patch('/:id/asignar', async (req, res) => {
  if (req.usuario.role !== 'admin') {
    return res.status(403).json({ error: 'Solo admin puede asignar.' });
  }

  const idPed = parseInt(req.params.id, 10);
  if (!idPed || isNaN(idPed) || idPed < 1) {
    return res.status(400).json({ error: 'ID de pedido inválido.' });
  }

  const { idRepartidor } = req.body;
  const desasignar = idRepartidor === null || idRepartidor === undefined || idRepartidor === '';

  try {
    const pool = await getPool();

    if (desasignar) {
      const r = await pool.request()
        .input('id', sql.Int, idPed)
        .query(`
          UPDATE AKR_Pedidos SET
            Id_Repartidor     = NULL,
            Estado            = 'sin_asignar',
            Asignacion_Pedido = NULL
          WHERE Id_Pedido = @id AND Estado IN ('asignado', 'sin_asignar')
        `);
      if (r.rowsAffected[0] === 0) {
        return res.status(409).json({
          error: 'Solo se puede quitar la asignación de pedidos sin asignar o asignados.',
        });
      }

      await registrarAuditoria(pool, req.usuario.id, null, 'pedido_desasignado',
        `Pedido #${idPed} desasignado`, req);
    } else {
      const repId = parseInt(idRepartidor, 10);
      if (!repId || isNaN(repId) || repId < 1) {
        return res.status(400).json({ error: 'ID de repartidor inválido.' });
      }
      // Solo repartidores activos (rol 2)
      const rep = await pool.request()
        .input('repId', sql.Int, repId)
        .query('SELECT 1 FROM AKR_Usuarios WHERE Id_Usuario = @repId AND Id_Roles = 2 AND Activo_Usuario = 1');
      if (rep.recordset.length === 0) {
        return res.status(400).json({ error: 'El repartidor no existe o está inactivo.' });
      }

      const now = new Date();
      const r = await pool.request()
        .input('id',    sql.Int,      idPed)
        .input('repId', sql.Int,      repId)
        .input('now',   sql.DateTime, now)
        .query(`
          UPDATE AKR_Pedidos SET
            Id_Repartidor     = @repId,
            Estado            = 'asignado',
            Asignacion_Pedido = @now
          WHERE Id_Pedido = @id AND Estado IN ('sin_asignar', 'asignado')
        `);
      if (r.rowsAffected[0] === 0) {
        return res.status(409).json({
          error: 'Solo se pueden asignar pedidos sin asignar o asignados.',
        });
      }

      const cur = await pool.request()
        .input('id', sql.Int, idPed)
        .query('SELECT Id_Cliente FROM AKR_Pedidos WHERE Id_Pedido = @id');
      const pedido = cur.recordset[0];

      // Notificar solo si el pedido tiene cliente registrado
      if (pedido?.Id_Cliente) {
        await pool.request()
          .input('idCli', sql.Int,          pedido.Id_Cliente)
          .input('msg',   sql.NVarChar(300), `Tu pedido #${idPed} fue asignado a un repartidor.`)
          .input('idPed', sql.Int,           idPed)
          .query(`
            INSERT INTO AKR_Notificaciones (Id_Cliente, Tipo, Mensaje, Id_Pedido)
            VALUES (@idCli, 'asignado', @msg, @idPed)
          `);
      }

      await registrarAuditoria(pool, req.usuario.id, null, 'pedido_asignado',
        `Pedido #${idPed} asignado a repartidor ${repId}`, req);
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('PATCH /pedidos/:id/asignar:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

// POST /api/pedidos/limpiar-atascados — admin: cancela todos los pedidos activos (limpieza)
router.post('/limpiar-atascados', async (req, res) => {
  if (req.usuario.role !== 'admin') {
    return res.status(403).json({ error: 'Solo admin puede hacer esto.' });
  }
  try {
    const pool = await getPool();
    const now  = new Date();
    const result = await pool.request()
      .input('cancel', sql.DateTime, now)
      .query(`
        UPDATE AKR_Pedidos SET
          Estado             = 'cancelado',
          Cancelacion_Pedido = @cancel
        OUTPUT INSERTED.Id_Pedido
        WHERE Estado IN ('en_camino','asignado','sin_asignar')
      `);
    const cancelados = result.recordset.length;
    await registrarAuditoria(pool, req.usuario.id, null, 'limpiar_atascados',
      `${cancelados} pedidos activos cancelados por admin ${req.usuario.id}`, req);
    return res.json({ ok: true, cancelados });
  } catch (err) {
    console.error('POST /pedidos/limpiar-atascados:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

// POST /api/pedidos/:id/incidencia  — repartidor reporta incidencia
router.post('/:id/incidencia', async (req, res) => {
  if (req.usuario.role !== 'driver') {
    return res.status(403).json({ error: 'Solo repartidores pueden reportar incidencias.' });
  }

  const idPedInc = parseInt(req.params.id, 10);
  if (!idPedInc || isNaN(idPedInc) || idPedInc < 1) {
    return res.status(400).json({ error: 'ID de pedido inválido.' });
  }

  const { tipo, detalle } = req.body;
  if (!tipo || String(tipo).trim().length === 0) {
    return res.status(400).json({ error: 'Tipo de incidencia requerido.' });
  }

  try {
    const pool = await getPool();

    // Verificar que el pedido esté asignado a este repartidor
    const ownership = await pool.request()
      .input('idPed', sql.Int, idPedInc)
      .input('idRep', sql.Int, req.usuario.id)
      .query(`
        SELECT 1 FROM AKR_Pedidos
        WHERE Id_Pedido = @idPed AND Id_Repartidor = @idRep
      `);
    if (ownership.recordset.length === 0) {
      return res.status(403).json({ error: 'Acceso denegado.' });
    }

    await pool.request()
      .input('idPed',   sql.Int,          idPedInc)
      .input('idRep',   sql.Int,          req.usuario.id)
      .input('tipo',    sql.NVarChar(80),  tipo)
      .input('detalle', sql.NVarChar(500), detalle ?? null)
      .query(`
        INSERT INTO AKR_Incidencias (Id_Pedido, Id_Repartidor, Tipo, Detalle)
        VALUES (@idPed, @idRep, @tipo, @detalle)
      `);

    await registrarAuditoria(pool, req.usuario.id, null, 'incidencia_reportada',
      `Pedido #${idPedInc}: ${tipo}`, req);

    // Aviso al administrador en Alertas
    await pool.request()
      .input('tipoAl',  sql.NVarChar(60),      'incidencia')
      .input('msgAl',   sql.NVarChar(500),
        `Incidencia en el pedido #${idPedInc}: ${String(tipo).slice(0, 80)}` +
        (detalle ? ` — ${String(detalle).slice(0, 300)}` : ''))
      .input('datosAl', sql.NVarChar(sql.MAX), JSON.stringify({
        idPedido: idPedInc, idRepartidor: req.usuario.id, tipo,
      }))
      .query(`
        INSERT INTO AKR_Alertas_Admin (Tipo, Mensaje, Datos)
        VALUES (@tipoAl, @msgAl, @datosAl)
      `);

    return res.status(201).json({ ok: true });
  } catch (err) {
    console.error('POST /pedidos/:id/incidencia:', err.message);
    return res.status(500).json({ error: 'Error interno.' });
  }
});

export default router;
