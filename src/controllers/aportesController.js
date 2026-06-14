const db = require('../config/db');

function calcularMulta(diaRecibido, diaPago, valorMulta) {
    const diasTarde = Math.max(0, diaRecibido - diaPago);
    return Math.round(diasTarde * parseFloat(valorMulta) * 100) / 100;
}

function calcularMesAporte(mesInicio, fechaStr) {
    const mesActual = new Date(fechaStr + 'T12:00:00').getMonth() + 1;
    let mes = mesActual - mesInicio + 1;
    if (mes <= 0) mes += 12;
    return mes;
}

// Genera los 12 meses del ciclo fiscal con calMes (1-12) y calAnio
function mesesFiscalesList(mesInicio, anioFiscal) {
    const lista = [];
    for (let i = 0; i < 12; i++) {
        let calMes = parseInt(mesInicio) + i;
        let calAnio = parseInt(anioFiscal);
        if (calMes > 12) { calMes -= 12; calAnio++; }
        lista.push({ numMes: i + 1, calMes, calAnio });
    }
    return lista;
}

// Obtiene el crédito activo del asociado con saldo e interés mensual calculados
async function getCreditoActivo(idAsociado) {
    const [creds] = await db.query(
        `SELECT c.*, lc.interes, lc.nombre_linea
         FROM creditos c
         INNER JOIN lineas_credito lc ON lc.id = c.id_linea
         WHERE c.id_asociado = ? AND c.estado = 'activo'
         LIMIT 1`,
        [idAsociado]
    );
    if (creds.length === 0) return null;
    const cred = creds[0];

    const [row] = await db.query(
        'SELECT COALESCE(SUM(abono_credito), 0) AS total_abonos FROM aportes WHERE id_credito = ?',
        [cred.id]
    );
    const totalAbonos   = parseFloat(row[0].total_abonos) || 0;
    const saldoPendiente = Math.max(0, parseFloat(cred.monto) - totalAbonos);
    const interesMensual = Math.round(saldoPendiente * (parseFloat(cred.interes) / 100) * 100) / 100;

    // fecha_desembolso puede ser Date o string según el driver
    const fd = cred.fecha_desembolso instanceof Date
        ? cred.fecha_desembolso
        : new Date(String(cred.fecha_desembolso).slice(0, 10) + 'T12:00:00');

    return {
        id:                cred.id,
        nombre_linea:      cred.nombre_linea,
        monto_original:    parseFloat(cred.monto),
        total_abonos:      totalAbonos,
        saldo_pendiente:   saldoPendiente,
        tasa_interes:      parseFloat(cred.interes),
        interes_mensual:   interesMensual,
        mes_desembolso:    fd.getMonth() + 1,
        anio_desembolso:   fd.getFullYear()
    };
}

// ── GET /aportes/calcular?id_asociado=X&fecha=YYYY-MM-DD ──────────────────
exports.calcular = async (req, res) => {
    const { id_asociado, fecha } = req.query;
    if (!id_asociado || !fecha)
        return res.status(400).json({ error: 'id_asociado y fecha son requeridos.' });

    try {
        const [params] = await db.query("SELECT * FROM parametros WHERE estado = 'activo' LIMIT 1");
        if (params.length === 0) return res.status(400).json({ error: 'No hay parámetro activo.' });
        const param = params[0];

        const [paRows] = await db.query(
            `SELECT pa.*, u.nombres, u.documento
             FROM parametros_ahorro pa
             INNER JOIN usuarios u ON u.id = pa.id_usuario
             WHERE pa.id_usuario = ?`,
            [id_asociado]
        );
        if (paRows.length === 0) return res.status(400).json({ error: 'Usuario no afiliado.' });
        const pa = paRows[0];

        // Historial de aportes del ciclo fiscal activo
        const [aportes] = await db.query(
            `SELECT mes_aporte, anio_aporte, fecha_recibido
             FROM aportes
             WHERE id_asociado = ? AND id_parametros = ?
             ORDER BY anio_aporte, mes_aporte`,
            [id_asociado, param.id]
        );

        // Ahorro a la fecha: ahorro_base + suma de aportes del ejercicio fiscal
        const [ahorroRows] = await db.query(
            `SELECT COALESCE(SUM(aporte), 0) AS total_aportes_fiscal
             FROM aportes WHERE id_asociado = ? AND id_parametros = ?`,
            [id_asociado, param.id]
        );
        const ahorroBase         = parseFloat(pa.ahorro_base || 0);
        const totalAportesFiscal = parseFloat(ahorroRows[0].total_aportes_fiscal);
        const ahorroAFecha       = Math.round((ahorroBase + totalAportesFiscal) * 100) / 100;

        // 12 meses del ciclo marcados como pagados/pendientes
        const meses = mesesFiscalesList(param.mes_inicio, param.anio_fiscal);
        const mesesConEstado = meses.map(m => {
            const ap = aportes.find(a => a.mes_aporte === m.numMes && a.anio_aporte === m.calAnio);
            return { ...m, pagado: !!ap, fechaPago: ap?.fecha_recibido || null };
        });

        // Calcular mes correspondiente a la fecha dada
        const fechaDate  = new Date(fecha + 'T12:00:00');
        const diaFecha   = fechaDate.getDate();
        const mesAporte  = calcularMesAporte(param.mes_inicio, fecha);
        const anioAporte = fechaDate.getFullYear();
        const yaPagado   = aportes.some(a => a.mes_aporte === mesAporte && a.anio_aporte === anioAporte);

        // Multas según días de atraso
        const diasTarde    = Math.max(0, diaFecha - param.dia_pago);
        const cupos        = parseFloat(pa.valor_ahorro_mensual) / parseFloat(param.monto_cupo);
        const multaAporte  = Math.round(diasTarde * cupos * parseFloat(param.valor_multa_aporte) * 100) / 100;
        const multaCredito = pa.tiene_credito
            ? calcularMulta(diaFecha, param.dia_pago, param.valor_multa_credito)
            : 0;

        // Crédito activo e interés mensual (interés mes vencido: no cobrar si es el mismo mes del desembolso)
        const credito = pa.tiene_credito ? await getCreditoActivo(id_asociado) : null;
        const mismoMesDesembolso = credito &&
            credito.mes_desembolso === (fechaDate.getMonth() + 1) &&
            credito.anio_desembolso === anioAporte;
        const interesMensual = (credito && !mismoMesDesembolso) ? credito.interes_mensual : 0;

        const totalMinimo = Math.round(
            (interesMensual + multaCredito + parseFloat(pa.valor_ahorro_mensual) + multaAporte) * 100
        ) / 100;

        // Fecha sugerida: día de pago del primer mes no pagado
        const primerPendiente = mesesConEstado.find(m => !m.pagado);
        let fechaSugerida = fecha;
        if (primerPendiente) {
            const d = String(param.dia_pago).padStart(2, '0');
            const m = String(primerPendiente.calMes).padStart(2, '0');
            fechaSugerida = `${primerPendiente.calAnio}-${m}-${d}`;
        }

        // Buscar evento activo para el mes/año calendario del aporte
        // (mes_corte guarda mes calendario, no posición fiscal)
        const calMes  = fechaDate.getMonth() + 1;
        const calAnio = fechaDate.getFullYear();
        const [evRows] = await db.query(
            `SELECT e.id, e.titulo, e.valor_por_cupo
             FROM eventos e
             WHERE e.mes_corte = ? AND e.anio_corte = ? AND e.estado = 'activo'
             LIMIT 1`,
            [calMes, calAnio]
        );
        let evento = null;
        if (evRows.length > 0) {
            const ev = evRows[0];
            const cupos_base = parseFloat(param.monto_cupo) > 0
                ? Math.floor(parseFloat(pa.valor_ahorro_mensual) / parseFloat(param.monto_cupo))
                : 1;
            // Verificar si ya existe participación del asociado en ese evento
            const [partRows] = await db.query(
                'SELECT id, cupos, valor_total, estado_pago FROM evento_participaciones WHERE id_evento = ? AND id_asociado = ?',
                [ev.id, id_asociado]
            );
            const part = partRows[0] || null;
            evento = {
                id:              ev.id,
                titulo:          ev.titulo,
                valor_por_cupo:  parseFloat(ev.valor_por_cupo),
                cupos_base,
                valor_sugerido:  part ? parseFloat(part.valor_total) : cupos_base * parseFloat(ev.valor_por_cupo),
                ya_pagado:       part?.estado_pago === 'pagado',
                id_participacion: part?.id || null
            };
        }

        res.json({
            asociado: {
                id:                   parseInt(id_asociado),
                nombre:               pa.nombres,
                documento:            pa.documento,
                valor_ahorro_mensual: parseFloat(pa.valor_ahorro_mensual),
                ahorro_base:          ahorroBase,
                total_aportes_fiscal: totalAportesFiscal,
                ahorro_a_fecha:       ahorroAFecha,
                tiene_credito:        !!pa.tiene_credito
            },
            parametro: {
                dia_pago:             param.dia_pago,
                mes_inicio:           param.mes_inicio,
                anio_fiscal:          param.anio_fiscal,
                valor_multa_aporte:   parseFloat(param.valor_multa_aporte),
                valor_multa_credito:  parseFloat(param.valor_multa_credito)
            },
            meses_fiscales: mesesConEstado,
            mes_actual:     { mesAporte, anioAporte, yaPagado },
            calculo: {
                diasTarde,
                interes_credito: interesMensual,
                multa_credito:   multaCredito,
                aporte:          parseFloat(pa.valor_ahorro_mensual),
                multa_aporte:    multaAporte,
                total_minimo:    totalMinimo
            },
            credito,
            evento,
            fecha_sugerida: fechaSugerida
        });
    } catch (error) {
        res.status(500).json({ error: `Error al calcular: ${error.message}` });
    }
};

// ── POST /aportes ─────────────────────────────────────────────────────────
exports.registrar = async (req, res) => {
    const { id_asociado, fecha_recibido, total_recibido } = req.body;
    if (!id_asociado || !fecha_recibido || total_recibido === undefined)
        return res.status(400).json({ error: 'id_asociado, fecha_recibido y total_recibido son requeridos.' });

    try {
        const [params] = await db.query("SELECT * FROM parametros WHERE estado = 'activo' LIMIT 1");
        if (params.length === 0) return res.status(400).json({ error: 'No hay parámetro activo.' });
        const param = params[0];

        const [paRows] = await db.query('SELECT * FROM parametros_ahorro WHERE id_usuario = ?', [id_asociado]);
        if (paRows.length === 0) return res.status(400).json({ error: 'El usuario no está afiliado.' });
        const pa = paRows[0];

        const diaRecibido = new Date(fecha_recibido + 'T12:00:00').getDate();
        const mesAporte   = calcularMesAporte(param.mes_inicio, fecha_recibido);
        const anioAporte  = new Date(fecha_recibido + 'T12:00:00').getFullYear();

        const [duplo] = await db.query(
            'SELECT id FROM aportes WHERE id_asociado = ? AND mes_aporte = ? AND anio_aporte = ?',
            [id_asociado, mesAporte, anioAporte]
        );
        if (duplo.length > 0)
            return res.status(409).json({ error: `Ya existe un aporte registrado para el mes ${mesAporte}/${anioAporte}.` });

        // Calcular valores
        const cuposCalc        = parseFloat(pa.valor_ahorro_mensual) / parseFloat(param.monto_cupo);
        const multaAporteCalc  = Math.round(Math.max(0, diaRecibido - param.dia_pago) * cuposCalc * parseFloat(param.valor_multa_aporte) * 100) / 100;
        const multaCreditoCalc = pa.tiene_credito
            ? calcularMulta(diaRecibido, param.dia_pago, param.valor_multa_credito)
            : 0;

        const credito    = pa.tiene_credito ? await getCreditoActivo(id_asociado) : null;
        // Interés mes vencido: no cobrar si el desembolso fue en el mismo mes del aporte
        const mismoMes   = credito &&
            credito.mes_desembolso === (new Date(fecha_recibido + 'T12:00:00').getMonth() + 1) &&
            credito.anio_desembolso === anioAporte;
        const interesCalc = (credito && !mismoMes) ? credito.interes_mensual : 0;
        const aporteReq     = parseFloat(pa.valor_ahorro_mensual);

        const id_evento    = req.body.id_evento    ? parseInt(req.body.id_evento)    : null;
        const valor_evento = req.body.valor_evento ? parseFloat(req.body.valor_evento) : 0;

        // Distribución en orden: interés → multa crédito → aporte → multa aporte → abono capital
        // El valor del evento se descuenta primero — es un rubro separado que no entra en la distribución del aporte
        const r = (v) => Math.round(v * 100) / 100;
        const baseDistribucion = r(Math.max(0, parseFloat(total_recibido) - valor_evento));
        let restante = baseDistribucion;

        const interesPagado      = r(Math.min(restante, interesCalc));      restante = r(restante - interesPagado);
        const multaCreditoPagada = r(Math.min(restante, multaCreditoCalc)); restante = r(restante - multaCreditoPagada);
        const aportePagado       = aporteReq;                               restante = r(Math.max(0, restante - r(Math.min(restante, aporteReq))));
        const multaAportePagada  = r(Math.min(restante, multaAporteCalc));  restante = r(restante - multaAportePagada);
        const abonoCapital       = pa.tiene_credito ? restante : 0;

        const [result] = await db.query(
            `INSERT INTO aportes
             (id_asociado, id_parametros, id_credito, id_evento, valor_evento,
              aporte, interes_credito, abono_credito,
              valor_multa_aporte, valor_multa_credito, fecha_recibido, quien_registra, mes_aporte, anio_aporte)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                id_asociado, param.id, credito?.id || null, id_evento, valor_evento,
                aportePagado, interesPagado, abonoCapital,
                multaAportePagada, multaCreditoPagada,
                fecha_recibido, req.user.id, mesAporte, anioAporte
            ]
        );

        // Si hay evento, marcar participación como pagada (crear si no existía)
        if (id_evento && valor_evento > 0) {
            const [partExiste] = await db.query(
                'SELECT id FROM evento_participaciones WHERE id_evento = ? AND id_asociado = ?',
                [id_evento, id_asociado]
            );
            if (partExiste.length > 0) {
                await db.query(
                    `UPDATE evento_participaciones SET estado_pago = 'pagado', fecha_pago = ?, valor_total = ?
                     WHERE id = ?`,
                    [fecha_recibido, valor_evento, partExiste[0].id]
                );
            } else {
                // Crear participación si el asociado no tenía una previa
                const [evRow] = await db.query('SELECT valor_por_cupo FROM eventos WHERE id = ?', [id_evento]);
                const vpc = evRow[0] ? parseFloat(evRow[0].valor_por_cupo) : 0;
                const cupos_base = vpc > 0 ? Math.round(valor_evento / vpc) : 1;
                await db.query(
                    `INSERT INTO evento_participaciones (id_evento, id_asociado, cupos_base, cupos, valor_total, estado_pago, fecha_pago, quien_registra)
                     VALUES (?, ?, ?, ?, ?, 'pagado', ?, ?)`,
                    [id_evento, id_asociado, cupos_base, cupos_base, valor_evento, fecha_recibido, req.user.id]
                );
            }
            // Recalcular totales del evento
            const [[ev2]] = await db.query('SELECT valor_costo FROM eventos WHERE id = ?', [id_evento]);
            const [[tots]] = await db.query(
                `SELECT COALESCE(SUM(valor_total),0) AS rec FROM evento_participaciones WHERE id_evento = ? AND estado_pago='pagado'`,
                [id_evento]
            );
            const rec = Number(tots.rec);
            await db.query('UPDATE eventos SET total_recaudado = ?, total_ganancia = ? WHERE id = ?',
                [rec, rec - Number(ev2?.valor_costo || 0), id_evento]);
        }

        await db.query(
            'UPDATE parametros_ahorro SET total_ahorrado = total_ahorrado + ? WHERE id_usuario = ?',
            [aportePagado, id_asociado]
        );

        res.status(201).json({
            mensaje: 'Aporte registrado.',
            id: result.insertId,
            detalle: {
                total_recibido:  parseFloat(total_recibido),
                interes_credito: interesPagado,
                multa_credito:   multaCreditoPagada,
                aporte:          aportePagado,
                multa_aporte:    multaAportePagada,
                abono_capital:   abonoCapital,
                valor_evento
            }
        });
    } catch (error) {
        res.status(500).json({ error: `Error al registrar aporte: ${error.message}` });
    }
};

// ── GET /aportes ──────────────────────────────────────────────────────────
exports.listar = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT a.*, u.nombres, u.documento,
                    r.nombres AS nombre_registra, r.documento AS doc_registra,
                    e.titulo  AS titulo_evento
             FROM aportes a
             INNER JOIN usuarios u ON u.id = a.id_asociado
             LEFT  JOIN usuarios r ON r.id = a.quien_registra
             LEFT  JOIN eventos  e ON e.id = a.id_evento
             ORDER BY a.fecha_recibido DESC`
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error al listar aportes: ${error.message}` });
    }
};

// ── GET /aportes/usuario/:id ──────────────────────────────────────────────
exports.listarPorUsuario = async (req, res) => {
    const { id } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id))
        return res.status(403).json({ error: 'Sin permiso.' });
    try {
        const [rows] = await db.query(
            `SELECT a.*, p.anio_fiscal, e.titulo AS titulo_evento
             FROM aportes a
             INNER JOIN parametros p ON p.id = a.id_parametros
             LEFT  JOIN eventos   e ON e.id  = a.id_evento
             WHERE a.id_asociado = ?
             ORDER BY a.fecha_recibido DESC`,
            [id]
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

// ── GET /aportes/pendientes ───────────────────────────────────────────────
exports.pendientes = async (req, res) => {
    const { mes, anio } = req.query;
    const mesActual  = mes  || new Date().getMonth() + 1;
    const anioActual = anio || new Date().getFullYear();
    try {
        const [rows] = await db.query(
            `SELECT u.id, u.nombres, u.documento, pa.valor_ahorro_mensual
             FROM usuarios u
             INNER JOIN parametros_ahorro pa ON pa.id_usuario = u.id
             WHERE u.activo = 1
               AND u.id NOT IN (
                   SELECT DISTINCT id_asociado FROM aportes
                   WHERE mes_aporte = ? AND anio_aporte = ?
               )
             ORDER BY u.nombres`,
            [mesActual, anioActual]
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

// ── PUT /aportes/:id ──────────────────────────────────────────────────────
exports.actualizar = async (req, res) => {
    const { id } = req.params;
    const { abono_credito, valor_multa_aporte, valor_multa_credito, fecha_recibido } = req.body;
    try {
        const [existe] = await db.query('SELECT id FROM aportes WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Aporte no encontrado.' });

        const campos = [], valores = [];
        if (abono_credito !== undefined)     { campos.push('abono_credito = ?');     valores.push(abono_credito); }
        if (valor_multa_aporte !== undefined) { campos.push('valor_multa_aporte = ?'); valores.push(valor_multa_aporte); }
        if (valor_multa_credito !== undefined){ campos.push('valor_multa_credito = ?'); valores.push(valor_multa_credito); }
        if (fecha_recibido !== undefined)    { campos.push('fecha_recibido = ?');    valores.push(fecha_recibido); }
        if (!campos.length) return res.status(400).json({ error: 'Sin campos para actualizar.' });

        valores.push(id);
        await db.query(`UPDATE aportes SET ${campos.join(', ')} WHERE id = ?`, valores);
        res.json({ mensaje: 'Aporte actualizado.' });
    } catch (error) {
        res.status(500).json({ error: `Error al actualizar: ${error.message}` });
    }
};
