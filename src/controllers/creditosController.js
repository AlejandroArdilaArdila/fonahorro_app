const db = require('../config/db');

exports.listar = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT c.*, u.nombres, u.documento, l.nombre_linea
             FROM creditos c
             INNER JOIN usuarios u ON u.id = c.id_asociado
             INNER JOIN lineas_credito l ON l.id = c.id_linea
             ORDER BY c.fecha_desembolso DESC`
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error al listar créditos: ${error.message}` });
    }
};

exports.listarPorUsuario = async (req, res) => {
    const { id } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id)) {
        return res.status(403).json({ error: 'Sin permiso.' });
    }
    try {
        const [rows] = await db.query(
            `SELECT c.*, l.nombre_linea, l.interes
             FROM creditos c
             INNER JOIN lineas_credito l ON l.id = c.id_linea
             WHERE c.id_asociado = ?
             ORDER BY c.fecha_desembolso DESC`,
            [id]
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.obtener = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT c.*, u.nombres, u.documento, l.nombre_linea, l.interes
             FROM creditos c
             INNER JOIN usuarios u ON u.id = c.id_asociado
             INNER JOIN lineas_credito l ON l.id = c.id_linea
             WHERE c.id = ?`,
            [req.params.id]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Crédito no encontrado.' });
        if (req.user.rol !== 'admin' && req.user.id !== rows[0].id_asociado) {
            return res.status(403).json({ error: 'Sin permiso.' });
        }
        res.json(rows[0]);
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.crear = async (req, res) => {
    const { id_asociado, id_linea, monto, fecha_desembolso, plazo } = req.body;
    if (!id_asociado || !id_linea || !monto || !fecha_desembolso) {
        return res.status(400).json({ error: 'id_asociado, id_linea, monto y fecha_desembolso son requeridos.' });
    }
    try {
        // Validar línea de crédito
        const [lineas] = await db.query(
            "SELECT * FROM lineas_credito WHERE id = ? AND estado = 'activo'",
            [id_linea]
        );
        if (lineas.length === 0) return res.status(404).json({ error: 'Línea de crédito no encontrada o inactiva.' });

        const linea = lineas[0];
        if (linea.monto_minimo > 0 && monto < linea.monto_minimo) {
            return res.status(400).json({ error: `Monto mínimo para esta línea: $${linea.monto_minimo}` });
        }
        if (linea.monto_maximo > 0 && monto > linea.monto_maximo) {
            return res.status(400).json({ error: `Monto máximo para esta línea: $${linea.monto_maximo}` });
        }
        if (plazo && linea.plazo_minimo > 0 && plazo < linea.plazo_minimo) {
            return res.status(400).json({ error: `Plazo mínimo: ${linea.plazo_minimo} meses.` });
        }
        if (plazo && linea.plazo_maximo > 0 && plazo > linea.plazo_maximo) {
            return res.status(400).json({ error: `Plazo máximo: ${linea.plazo_maximo} meses.` });
        }

        const [result] = await db.query(
            `INSERT INTO creditos (id_asociado, id_linea, monto, fecha_desembolso, plazo)
             VALUES (?, ?, ?, ?, ?)`,
            [id_asociado, id_linea, monto, fecha_desembolso, plazo || 0]
        );

        // Marcar que el usuario tiene crédito en parametros_ahorro
        await db.query(
            'UPDATE parametros_ahorro SET tiene_credito = 1 WHERE id_usuario = ?',
            [id_asociado]
        );

        res.status(201).json({ mensaje: 'Crédito desembolsado.', id: result.insertId });
    } catch (error) {
        res.status(500).json({ error: `Error al crear crédito: ${error.message}` });
    }
};

// Créditos del usuario con sus pagos del año fiscal activo
exports.listarConPagos = async (req, res) => {
    const { id } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id)) {
        return res.status(403).json({ error: 'Sin permiso.' });
    }
    try {
        const [params] = await db.query(
            "SELECT id, mes_inicio, anio_fiscal FROM parametros WHERE estado = 'activo' LIMIT 1"
        );
        if (params.length === 0) return res.status(400).json({ error: 'No hay parámetros activos.' });
        const param = params[0];

        const mesInicio  = param.mes_inicio;
        const anioFiscal = Number(param.anio_fiscal);
        const fechaInicioFiscal = `${anioFiscal}-${String(mesInicio).padStart(2, '0')}-01`;
        const mesFin  = mesInicio === 1 ? 12 : mesInicio - 1;
        const anioFin = mesInicio === 1 ? anioFiscal : anioFiscal + 1;
        const fechaFinFiscal = `${anioFin}-${String(mesFin).padStart(2, '0')}-28`;

        const [creditos] = await db.query(
            `SELECT c.id, c.monto, c.fecha_desembolso, c.plazo, c.estado,
                    l.nombre_linea, l.interes
             FROM creditos c
             INNER JOIN lineas_credito l ON l.id = c.id_linea
             WHERE c.id_asociado = ?
             ORDER BY c.fecha_desembolso DESC`,
            [id]
        );

        for (const cred of creditos) {
            const [pagos] = await db.query(
                `SELECT a.id, a.mes_aporte, a.anio_aporte, a.fecha_recibido,
                        a.abono_credito, a.interes_credito, a.valor_multa_credito,
                        (a.abono_credito + a.interes_credito + a.valor_multa_credito) AS total_pago,
                        u.nombres AS receptor
                 FROM aportes a
                 LEFT JOIN usuarios u ON u.id = a.quien_registra
                 WHERE a.id_credito = ?
                   AND a.fecha_recibido >= ?
                   AND a.fecha_recibido <= ?
                 ORDER BY a.fecha_recibido DESC`,
                [cred.id, fechaInicioFiscal, fechaFinFiscal]
            );
            cred.pagos_fiscal         = pagos;
            cred.total_abono_fiscal   = pagos.reduce((s, p) => s + Number(p.abono_credito),        0);
            cred.total_interes_fiscal = pagos.reduce((s, p) => s + Number(p.interes_credito),      0);
            cred.total_multa_fiscal   = pagos.reduce((s, p) => s + Number(p.valor_multa_credito),  0);
            cred.total_fiscal         = pagos.reduce((s, p) => s + Number(p.total_pago),           0);
        }

        res.json({ creditos, anio_fiscal: anioFiscal, mes_inicio: mesInicio });
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.actualizar = async (req, res) => {
    const { id } = req.params;
    const { estado, plazo } = req.body;
    try {
        const [existe] = await db.query('SELECT * FROM creditos WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Crédito no encontrado.' });

        const campos = [];
        const valores = [];
        if (estado !== undefined) { campos.push('estado = ?'); valores.push(estado); }
        if (plazo !== undefined)  { campos.push('plazo = ?');  valores.push(plazo); }
        if (campos.length === 0) return res.status(400).json({ error: 'No hay campos para actualizar.' });

        valores.push(id);
        await db.query(`UPDATE creditos SET ${campos.join(', ')} WHERE id = ?`, valores);

        // Si se marca como pagado, actualizar parametros_ahorro
        if (estado === 'pagado' || estado === 'castigado') {
            await db.query(
                'UPDATE parametros_ahorro SET tiene_credito = 0 WHERE id_usuario = ?',
                [existe[0].id_asociado]
            );
        }

        res.json({ mensaje: 'Crédito actualizado.' });
    } catch (error) {
        res.status(500).json({ error: `Error al actualizar crédito: ${error.message}` });
    }
};
