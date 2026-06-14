const db = require('../config/db');

// Recalcula totales del evento a partir de sus participaciones pagadas
async function _recalcularTotales(idEvento) {
    const [[ev]]   = await db.query('SELECT valor_costo FROM eventos WHERE id = ?', [idEvento]);
    const [[tots]] = await db.query(
        `SELECT COALESCE(SUM(valor_total),0) AS recaudado
         FROM evento_participaciones WHERE id_evento = ? AND estado_pago = 'pagado'`,
        [idEvento]
    );
    const recaudado = Number(tots.recaudado);
    const ganancia  = recaudado - Number(ev?.valor_costo || 0);
    await db.query(
        'UPDATE eventos SET total_recaudado = ?, total_ganancia = ? WHERE id = ?',
        [recaudado, ganancia, idEvento]
    );
}

// GET /eventos
exports.listar = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT e.*,
                    (SELECT COUNT(*) FROM evento_participaciones p WHERE p.id_evento = e.id) AS total_participantes,
                    (SELECT COUNT(*) FROM evento_participaciones p WHERE p.id_evento = e.id AND p.estado_pago = 'pagado') AS pagados
             FROM eventos e ORDER BY e.fecha DESC`
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// GET /eventos/:id
exports.obtener = async (req, res) => {
    try {
        const [[ev]] = await db.query('SELECT * FROM eventos WHERE id = ?', [req.params.id]);
        if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

        const [participaciones] = await db.query(
            `SELECT p.*, u.nombres, u.documento
             FROM evento_participaciones p
             INNER JOIN usuarios u ON u.id = p.id_asociado
             ORDER BY u.nombres ASC`,
            // no filter by event here — use subquery for correctness
            []
        );
        // filter in JS to avoid re-parameterizing
        ev.participaciones = participaciones.filter(p => p.id_evento === ev.id);
        res.json(ev);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// GET /eventos/:id  (with participaciones)
exports.obtenerConParticipaciones = async (req, res) => {
    try {
        const [[ev]] = await db.query('SELECT * FROM eventos WHERE id = ?', [req.params.id]);
        if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

        const [parts] = await db.query(
            `SELECT p.*, u.nombres, u.documento
             FROM evento_participaciones p
             INNER JOIN usuarios u ON u.id = p.id_asociado
             WHERE p.id_evento = ?
             ORDER BY u.nombres ASC`,
            [req.params.id]
        );
        ev.participaciones = parts;
        res.json(ev);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// POST /eventos
exports.crear = async (req, res) => {
    const { titulo, mes_corte, valor_por_cupo, valor_costo } = req.body;
    if (!titulo || !mes_corte || !valor_por_cupo) {
        return res.status(400).json({ error: 'titulo, mes_corte y valor_por_cupo son requeridos.' });
    }
    try {
        const [params] = await db.query(
            "SELECT anio_fiscal FROM parametros WHERE estado = 'activo' LIMIT 1"
        );
        if (params.length === 0) return res.status(400).json({ error: 'No hay parámetros activos.' });
        const anio_corte = Number(params[0].anio_fiscal);
        const fecha = `${anio_corte}-${String(mes_corte).padStart(2, '0')}-01`;
        const costo = valor_costo ? parseFloat(valor_costo) : 0;

        const [r] = await db.query(
            `INSERT INTO eventos (titulo, fecha, mes_corte, anio_corte, valor_por_cupo, valor_costo)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [titulo, fecha, mes_corte, anio_corte, valor_por_cupo, costo]
        );
        res.status(201).json({ id: r.insertId, anio_corte, fecha, mensaje: 'Evento creado.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// PUT /eventos/:id
exports.actualizar = async (req, res) => {
    const { titulo, mes_corte, valor_por_cupo, valor_costo, estado } = req.body;
    const campos = [], vals = [];
    if (titulo         !== undefined) { campos.push('titulo = ?');          vals.push(titulo); }
    if (valor_por_cupo !== undefined) { campos.push('valor_por_cupo = ?');  vals.push(valor_por_cupo); }
    if (valor_costo    !== undefined) { campos.push('valor_costo = ?');     vals.push(valor_costo); }
    if (estado         !== undefined) { campos.push('estado = ?');          vals.push(estado); }

    // Si cambia mes_corte, recalcular fecha a partir del año fiscal almacenado
    if (mes_corte !== undefined) {
        campos.push('mes_corte = ?');
        vals.push(mes_corte);
        // Obtener anio_corte actual del evento para recalcular fecha
        const [[ev]] = await require('../config/db').query('SELECT anio_corte FROM eventos WHERE id = ?', [req.params.id]);
        const anio = ev ? Number(ev.anio_corte) : new Date().getFullYear();
        const fecha = `${anio}-${String(mes_corte).padStart(2, '0')}-01`;
        campos.push('fecha = ?');
        vals.push(fecha);
    }

    if (campos.length === 0) return res.status(400).json({ error: 'Nada que actualizar.' });

    try {
        vals.push(req.params.id);
        await db.query(`UPDATE eventos SET ${campos.join(', ')} WHERE id = ?`, vals);
        if (valor_costo !== undefined) await _recalcularTotales(req.params.id);
        res.json({ mensaje: 'Evento actualizado.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// GET /eventos/:id/cupos-base/:idAsociado  — devuelve los cupos base del asociado
exports.cuposBase = async (req, res) => {
    try {
        const [params] = await db.query(
            `SELECT pa.valor_ahorro_mensual, p.monto_cupo
             FROM parametros_ahorro pa
             INNER JOIN parametros p ON p.id = pa.id_parametros AND p.estado = 'activo'
             WHERE pa.id_usuario = ?`,
            [req.params.idAsociado]
        );
        if (params.length === 0) return res.status(404).json({ error: 'Asociado sin parámetros activos.' });
        const { valor_ahorro_mensual, monto_cupo } = params[0];
        const cupos_base = monto_cupo > 0 ? Math.floor(Number(valor_ahorro_mensual) / Number(monto_cupo)) : 1;
        res.json({ cupos_base, valor_ahorro_mensual, monto_cupo });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// GET /eventos/:id/participaciones
exports.listarParticipaciones = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT p.*, u.nombres, u.documento
             FROM evento_participaciones p
             INNER JOIN usuarios u ON u.id = p.id_asociado
             WHERE p.id_evento = ?
             ORDER BY u.nombres ASC`,
            [req.params.id]
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// POST /eventos/:id/participaciones
exports.agregarParticipacion = async (req, res) => {
    const { id_asociado, cupos } = req.body;
    const idEvento = req.params.id;
    if (!id_asociado || !cupos) return res.status(400).json({ error: 'id_asociado y cupos son requeridos.' });

    try {
        const [[ev]] = await db.query('SELECT * FROM eventos WHERE id = ?', [idEvento]);
        if (!ev) return res.status(404).json({ error: 'Evento no encontrado.' });

        // Cupos base del asociado
        const [params] = await db.query(
            `SELECT pa.valor_ahorro_mensual, p.monto_cupo
             FROM parametros_ahorro pa
             INNER JOIN parametros p ON p.id = pa.id_parametros AND p.estado = 'activo'
             WHERE pa.id_usuario = ?`,
            [id_asociado]
        );
        const cupos_base = params.length > 0 && Number(params[0].monto_cupo) > 0
            ? Math.floor(Number(params[0].valor_ahorro_mensual) / Number(params[0].monto_cupo))
            : 1;

        const valor_total = Number(cupos) * Number(ev.valor_por_cupo);

        // Verificar que no exista ya participación
        const [existe] = await db.query(
            'SELECT id FROM evento_participaciones WHERE id_evento = ? AND id_asociado = ?',
            [idEvento, id_asociado]
        );
        if (existe.length > 0) return res.status(400).json({ error: 'El asociado ya tiene una participación en este evento.' });

        const [r] = await db.query(
            `INSERT INTO evento_participaciones (id_evento, id_asociado, cupos_base, cupos, valor_total, quien_registra)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [idEvento, id_asociado, cupos_base, cupos, valor_total, req.user.id]
        );
        res.status(201).json({ id: r.insertId, mensaje: 'Participación registrada.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// PUT /eventos/:id/participaciones/:pid
exports.actualizarParticipacion = async (req, res) => {
    const { cupos, estado_pago, fecha_pago } = req.body;
    const idEvento = req.params.id;

    try {
        const [[part]] = await db.query(
            'SELECT * FROM evento_participaciones WHERE id = ? AND id_evento = ?',
            [req.params.pid, idEvento]
        );
        if (!part) return res.status(404).json({ error: 'Participación no encontrada.' });

        const [[ev]] = await db.query('SELECT valor_por_cupo FROM eventos WHERE id = ?', [idEvento]);

        const nuevosCupos = cupos !== undefined ? Number(cupos) : Number(part.cupos);
        const nuevoValor  = nuevosCupos * Number(ev.valor_por_cupo);

        const campos = ['cupos = ?', 'valor_total = ?'];
        const vals   = [nuevosCupos, nuevoValor];

        if (estado_pago !== undefined) { campos.push('estado_pago = ?'); vals.push(estado_pago); }
        if (fecha_pago  !== undefined) { campos.push('fecha_pago = ?');  vals.push(fecha_pago); }

        vals.push(req.params.pid);
        await db.query(`UPDATE evento_participaciones SET ${campos.join(', ')} WHERE id = ?`, vals);

        await _recalcularTotales(idEvento);
        res.json({ mensaje: 'Participación actualizada.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// DELETE /eventos/:id
exports.eliminar = async (req, res) => {
    const { id } = req.params;
    try {
        const [[{ pagados }]] = await db.query(
            `SELECT COUNT(*) AS pagados FROM evento_participaciones WHERE id_evento = ? AND estado_pago = 'pagado'`,
            [id]
        );
        if (pagados > 0) {
            return res.status(400).json({ error: `No se puede eliminar: el evento tiene ${pagados} pago(s) registrado(s).` });
        }
        await db.query('DELETE FROM evento_participaciones WHERE id_evento = ?', [id]);
        await db.query('DELETE FROM eventos WHERE id = ?', [id]);
        res.json({ mensaje: 'Evento eliminado.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// DELETE /eventos/:id/participaciones/:pid
exports.eliminarParticipacion = async (req, res) => {
    const idEvento = req.params.id;
    try {
        await db.query(
            'DELETE FROM evento_participaciones WHERE id = ? AND id_evento = ?',
            [req.params.pid, idEvento]
        );
        await _recalcularTotales(idEvento);
        res.json({ mensaje: 'Participación eliminada.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// GET /eventos/usuario/:id  — eventos en que participa un usuario
exports.listarPorUsuario = async (req, res) => {
    const { id } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id)) {
        return res.status(403).json({ error: 'Sin permiso.' });
    }
    try {
        const [rows] = await db.query(
            `SELECT e.id, e.titulo, e.fecha, e.mes_corte, e.anio_corte, e.valor_por_cupo, e.estado,
                    p.id AS id_participacion, p.cupos_base, p.cupos, p.valor_total, p.estado_pago, p.fecha_pago
             FROM evento_participaciones p
             INNER JOIN eventos e ON e.id = p.id_evento
             WHERE p.id_asociado = ?
             ORDER BY e.fecha DESC`,
            [id]
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
