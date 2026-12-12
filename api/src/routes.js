const router = require('express').Router();
const pool = require('./db');

// ---------- utilidades ----------
const h = (fn) => (req, res, next) => fn(req, res).catch(next);
const fail = (http, message) => Object.assign(new Error(message), { http });
const need = (body, campos) => {
  const faltan = campos.filter((c) => body[c] === undefined || body[c] === null || body[c] === '');
  if (faltan.length) throw fail(400, `Faltan campos: ${faltan.join(', ')}`);
};
const toInt = (v, nombre) => {
  const n = Number(v);
  if (!Number.isInteger(n)) throw fail(400, `${nombre} debe ser un entero`);
  return n;
};
async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

// Porcentaje de descuento (la BD solo guarda el nombre del descuento)
const DESCUENTOS = { ESTUDIANTE: 0.25, INAPAM: 0.5, MENOR: 0.5, VIAJE_REDONDO: 0.1 };

// =====================================================================
// 1. POST /api/corridas
// =====================================================================
router.post('/corridas', h(async (req, res) => {
  const b = req.body;
  need(b, ['id_ruta', 'tipo_servicio', 'fecha_hora_salida_prog']);
  const idRuta = toInt(b.id_ruta, 'id_ruta');

  const corrida = await tx(async (c) => {
    const ruta = await c.query('SELECT 1 FROM ruta WHERE id_ruta = $1', [idRuta]);
    if (!ruta.rowCount) throw fail(404, 'La ruta no existe');

    // Si no se manda llegada, se calcula con el tiempo estimado de la última escala
    const ins = await c.query(
      `INSERT INTO corrida (id_ruta, tipo_servicio, fecha_hora_salida_prog, fecha_hora_llegada_prog)
       VALUES ($1, $2, $3::timestamp,
         COALESCE($4::timestamp,
           $3::timestamp + (SELECT MAX(tiempo_est_min) FROM ruta_escala WHERE id_ruta = $1) * INTERVAL '1 minute'))
       RETURNING *`,
      [idRuta, b.tipo_servicio, b.fecha_hora_salida_prog, b.fecha_hora_llegada_prog || null]
    );
    const corr = ins.rows[0];

    // Itinerario programado: una fila por escala de la ruta
    await c.query(
      `INSERT INTO corrida_escala (id_corrida, id_ruta_escala, llegada_prog, salida_prog)
       SELECT $1, re.id_ruta_escala,
              $2::timestamp + re.tiempo_est_min * INTERVAL '1 minute',
              $2::timestamp + re.tiempo_est_min * INTERVAL '1 minute'
         FROM ruta_escala re WHERE re.id_ruta = $3 ORDER BY re.orden`,
      [corr.id_corrida, b.fecha_hora_salida_prog, idRuta]
    );

    // Autobús opcional
    if (b.id_autobus) {
      const bus = await c.query('SELECT estado FROM autobus WHERE id_autobus = $1', [b.id_autobus]);
      if (!bus.rowCount) throw fail(404, 'El autobús no existe');
      if (bus.rows[0].estado !== 'OPERATIVO') throw fail(409, 'El autobús está en mantenimiento');
      await c.query('INSERT INTO asignacion_unidad (id_corrida, id_autobus) VALUES ($1, $2)', [corr.id_corrida, b.id_autobus]);
    }

    const esc = await c.query(
      `SELECT ce.*, re.orden, t.nombre AS terminal
         FROM corrida_escala ce
         JOIN ruta_escala re ON re.id_ruta_escala = ce.id_ruta_escala
         JOIN terminal t ON t.id_terminal = re.id_terminal
        WHERE ce.id_corrida = $1 ORDER BY re.orden`, [corr.id_corrida]);
    return { ...corr, escalas: esc.rows };
  });
  res.status(201).json({ ok: true, corrida });
}));

// =====================================================================
// 2. PATCH /api/corridas/:id/cancelar   (trg_after_cancelar_corrida)
// =====================================================================
router.patch('/corridas/:id/cancelar', h(async (req, res) => {
  const id = toInt(req.params.id, 'id');
  const upd = await pool.query(`UPDATE corrida SET estado = 'CANCELADA' WHERE id_corrida = $1 RETURNING *`, [id]);
  if (!upd.rowCount) throw fail(404, 'La corrida no existe');

  const r = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM boleto WHERE id_corrida = $1 AND estado = 'CANCELADO')::int AS boletos_cancelados,
       (SELECT COUNT(*) FROM asignacion_conductor WHERE id_corrida = $1 AND estado_asignacion = 'LIBERADO')::int AS conductores_liberados,
       (SELECT COUNT(*) FROM asignacion_unidad WHERE id_corrida = $1 AND estado_asignacion = 'LIBERADO')::int AS unidades_liberadas,
       (SELECT COUNT(*) FROM asignacion_anden WHERE id_corrida = $1 AND estado_ocupacion = 'CANCELADA')::int AS andenes_cancelados,
       (SELECT COUNT(*) FROM equipaje WHERE id_corrida = $1 AND estado = 'DEVOLUCION_PENDIENTE')::int AS equipaje_devolucion_pendiente`,
    [id]);
  res.json({ ok: true, corrida: upd.rows[0], efectos_trigger: r.rows[0] });
}));

// =====================================================================
// 3. POST /api/corridas/:id/asignar-conductor   (trg_before_asignar_conductor)
// =====================================================================
router.post('/corridas/:id/asignar-conductor', h(async (req, res) => {
  const id = toInt(req.params.id, 'id');
  need(req.body, ['id_conductor', 'rol']);
  const rol = String(req.body.rol).toUpperCase();
  if (!['TITULAR', 'RELEVO'].includes(rol)) throw fail(400, "rol debe ser 'TITULAR' o 'RELEVO'");

  const corr = await pool.query('SELECT estado FROM corrida WHERE id_corrida = $1', [id]);
  if (!corr.rowCount) throw fail(404, 'La corrida no existe');
  if (corr.rows[0].estado === 'CANCELADA') throw fail(409, 'La corrida está cancelada');

  const r = await pool.query(
    `INSERT INTO asignacion_conductor (id_corrida, id_conductor, rol) VALUES ($1, $2, $3) RETURNING *`,
    [id, req.body.id_conductor, rol]);
  res.status(201).json({ ok: true, asignacion: r.rows[0] });
}));

// =====================================================================
// 4. POST /api/corridas/:id/asignar-anden   (trg_before_asignar_anden)
// =====================================================================
router.post('/corridas/:id/asignar-anden', h(async (req, res) => {
  const id = toInt(req.params.id, 'id');
  need(req.body, ['id_anden', 'hora_inicio_prog', 'hora_fin_prog']);

  const corr = await pool.query('SELECT estado FROM corrida WHERE id_corrida = $1', [id]);
  if (!corr.rowCount) throw fail(404, 'La corrida no existe');
  if (corr.rows[0].estado === 'CANCELADA') throw fail(409, 'La corrida está cancelada');

  const r = await pool.query(
    `INSERT INTO asignacion_anden (id_corrida, id_anden, hora_inicio_prog, hora_fin_prog)
     VALUES ($1, $2, $3::timestamp, $4::timestamp) RETURNING *`,
    [id, req.body.id_anden, req.body.hora_inicio_prog, req.body.hora_fin_prog]);
  res.status(201).json({ ok: true, asignacion: r.rows[0] });
}));

// =====================================================================
// 5. POST /api/boletos   (trg_before_boleto_traslape - INSERT)
// =====================================================================
router.post('/boletos', h(async (req, res) => {
  const b = req.body;
  need(b, ['id_corrida', 'id_asiento', 'orden_escala_origen', 'orden_escala_destino']);
  if (!b.id_pasajero && !b.nombre_pasajero) throw fail(400, 'Envía id_pasajero o nombre_pasajero');
  const descuento = b.descuento ? String(b.descuento).toUpperCase() : null;
  if (descuento && !(descuento in DESCUENTOS)) throw fail(400, `descuento debe ser: ${Object.keys(DESCUENTOS).join(', ')}`);

  const boleto = await tx(async (c) => {
    const corr = await c.query('SELECT id_ruta, tipo_servicio, estado FROM corrida WHERE id_corrida = $1', [b.id_corrida]);
    if (!corr.rowCount) throw fail(404, 'La corrida no existe');
    const { id_ruta, tipo_servicio, estado } = corr.rows[0];
    if (estado !== 'PROGRAMADA') throw fail(409, `No se venden boletos en una corrida ${estado}`);

    // El asiento debe pertenecer al autobús asignado (si ya hay uno)
    const bus = await c.query(
      `SELECT id_autobus FROM asignacion_unidad WHERE id_corrida = $1 AND estado_asignacion = 'ASIGNADA'`, [b.id_corrida]);
    if (bus.rowCount) {
      const as = await c.query('SELECT 1 FROM asiento WHERE id_asiento = $1 AND id_autobus = $2', [b.id_asiento, bus.rows[0].id_autobus]);
      if (!as.rowCount) throw fail(400, 'El asiento no pertenece al autobús asignado a la corrida');
    }

    const tar = await c.query(
      `SELECT precio FROM tarifa_tramo
        WHERE id_ruta = $1 AND tipo_servicio = $2 AND orden_origen = $3 AND orden_destino = $4`,
      [id_ruta, tipo_servicio, b.orden_escala_origen, b.orden_escala_destino]);
    if (!tar.rowCount) throw fail(400, 'No existe tarifa para ese tramo en la ruta de la corrida');
    const precio = Number(tar.rows[0].precio);
    const precioFinal = Math.round(precio * (1 - (descuento ? DESCUENTOS[descuento] : 0)) * 100) / 100;

    let idPasajero = b.id_pasajero;
    if (!idPasajero) {
      const p = await c.query('INSERT INTO pasajero (nombre) VALUES ($1) RETURNING id_pasajero', [b.nombre_pasajero]);
      idPasajero = p.rows[0].id_pasajero;
    }

    const ins = await c.query(
      `INSERT INTO boleto (id_corrida, id_pasajero, id_asiento, orden_escala_origen, orden_escala_destino, descuento, precio_final)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [b.id_corrida, idPasajero, b.id_asiento, b.orden_escala_origen, b.orden_escala_destino, descuento, precioFinal]);
    await c.query(`INSERT INTO pago (id_boleto, tipo, monto) VALUES ($1, 'COBRO', $2)`, [ins.rows[0].id_boleto, precioFinal]);
    return { ...ins.rows[0], precio_tarifa: precio };
  });
  res.status(201).json({ ok: true, boleto });
}));

// =====================================================================
// 6. PATCH /api/boletos/:id/cambiar-asiento   (trg_before_boleto_traslape - UPDATE)
// =====================================================================
router.patch('/boletos/:id/cambiar-asiento', h(async (req, res) => {
  const id = toInt(req.params.id, 'id');
  const b = req.body;
  if (!b.id_asiento && !b.orden_escala_origen && !b.orden_escala_destino) {
    throw fail(400, 'Envía id_asiento y/o orden_escala_origen / orden_escala_destino');
  }

  const boleto = await tx(async (c) => {
    const act = await c.query('SELECT * FROM boleto WHERE id_boleto = $1 FOR UPDATE', [id]);
    if (!act.rowCount) throw fail(404, 'El boleto no existe');
    const a = act.rows[0];
    if (!['EMITIDO', 'CONFIRMADO'].includes(a.estado)) throw fail(409, `No se puede modificar un boleto ${a.estado}`);

    const nuevo = {
      id_asiento: b.id_asiento ?? a.id_asiento,
      origen: b.orden_escala_origen ?? a.orden_escala_origen,
      destino: b.orden_escala_destino ?? a.orden_escala_destino,
    };

    const upd = await c.query(
      `UPDATE boleto SET id_asiento = $1, orden_escala_origen = $2, orden_escala_destino = $3
        WHERE id_boleto = $4 RETURNING *`,
      [nuevo.id_asiento, nuevo.origen, nuevo.destino, id]);

    await c.query(
      `INSERT INTO historial_boleto (id_boleto, tipo_cambio, detalle_anterior, detalle_nuevo)
       VALUES ($1, 'CAMBIO_ASIENTO', $2, $3)`,
      [id,
       `asiento ${a.id_asiento}, tramo ${a.orden_escala_origen}->${a.orden_escala_destino}`,
       `asiento ${nuevo.id_asiento}, tramo ${nuevo.origen}->${nuevo.destino}`]);
    return upd.rows[0];
  });
  res.json({ ok: true, boleto });
}));

// =====================================================================
// 7. POST /api/boletos/:id/equipaje
// =====================================================================
router.post('/boletos/:id/equipaje', h(async (req, res) => {
  const id = toInt(req.params.id, 'id');
  need(req.body, ['talon']);

  const bol = await pool.query('SELECT id_corrida, estado FROM boleto WHERE id_boleto = $1', [id]);
  if (!bol.rowCount) throw fail(404, 'El boleto no existe');
  if (!['EMITIDO', 'CONFIRMADO'].includes(bol.rows[0].estado)) throw fail(409, `El boleto está ${bol.rows[0].estado}`);

  const r = await pool.query(
    `INSERT INTO equipaje (id_boleto, id_corrida, talon, descripcion, peso_kg)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [id, bol.rows[0].id_corrida, req.body.talon, req.body.descripcion || null, req.body.peso_kg ?? null]);
  res.status(201).json({ ok: true, equipaje: r.rows[0] });
}));

// =====================================================================
// 8. PATCH /api/equipaje/:id/estado   (trg_after_update_equipaje)
// =====================================================================
router.patch('/equipaje/:id/estado', h(async (req, res) => {
  const id = toInt(req.params.id, 'id');
  const b = req.body;
  need(b, ['estado']);

  const cur = await pool.query('SELECT talon FROM equipaje WHERE id_equipaje = $1', [id]);
  if (!cur.rowCount) throw fail(404, 'El equipaje no existe');

  // Si se manda "talon", se compara con el registrado; si no, se respeta validado_por_talon tal cual
  let validado = b.validado_por_talon;
  if (b.talon !== undefined) validado = b.talon === cur.rows[0].talon;

  // fecha_entrega NO se autocompleta: el trigger debe poder bloquear si falta
  const r = await pool.query(
    `UPDATE equipaje SET
        estado = $1,
        validado_por_talon = COALESCE($2::boolean, validado_por_talon),
        fecha_entrega = COALESCE($3::timestamp, fecha_entrega),
        observacion_estado = COALESCE($4, observacion_estado)
      WHERE id_equipaje = $5 RETURNING *`,
    [b.estado, validado ?? null, b.fecha_entrega || null, b.observacion_estado || null, id]);

  const hist = await pool.query('SELECT * FROM historial_equipaje WHERE id_equipaje = $1 ORDER BY id_historial_equipaje', [id]);
  res.json({ ok: true, equipaje: r.rows[0], historial: hist.rows });
}));

// =====================================================================
// Consultas de apoyo para el frontend (solo lectura, para llenar selects)
// =====================================================================
const lista = (sql) => h(async (req, res) => res.json((await pool.query(sql)).rows));
router.get('/rutas', lista(`SELECT r.id_ruta, r.nombre FROM ruta r ORDER BY 1`));
router.get('/corridas', lista(`SELECT c.*, r.nombre AS ruta FROM corrida c JOIN ruta r USING (id_ruta) ORDER BY c.id_corrida DESC`));
router.get('/conductores', lista(`SELECT * FROM conductor ORDER BY id_conductor`));
router.get('/andenes', lista(`SELECT a.*, t.ciudad FROM anden a JOIN terminal t USING (id_terminal) ORDER BY a.id_anden`));
router.get('/autobuses', lista(`SELECT * FROM autobus ORDER BY id_autobus`));
router.get('/asientos', lista(`SELECT * FROM asiento ORDER BY id_autobus, id_asiento`));
router.get('/boletos', lista(`SELECT b.*, p.nombre AS pasajero FROM boleto b JOIN pasajero p USING (id_pasajero) ORDER BY b.id_boleto DESC`));
router.get('/equipaje', lista(`SELECT * FROM equipaje ORDER BY id_equipaje DESC`));
router.get('/corridas/:id/escalas', h(async (req, res) => {
  const r = await pool.query(
    `SELECT re.orden, t.nombre AS terminal FROM corrida c
       JOIN ruta_escala re ON re.id_ruta = c.id_ruta JOIN terminal t ON t.id_terminal = re.id_terminal
      WHERE c.id_corrida = $1 ORDER BY re.orden`, [toInt(req.params.id, 'id')]);
  res.json(r.rows);
}));

module.exports = router;
