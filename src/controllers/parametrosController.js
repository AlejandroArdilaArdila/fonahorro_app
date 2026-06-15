const db = require('../config/db');

exports.obtenerActivo = async (req, res) => {
    try {
        const [rows] = await db.query("SELECT * FROM parametros WHERE estado = 'activo' LIMIT 1");
        if (rows.length === 0) return res.status(404).json({ error: 'No hay parámetro activo.' });
        res.json(rows[0]);
    } catch (error) {
        res.status(500).json({ error: `Error al obtener parámetro: ${error.message}` });
    }
};

exports.listar = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM parametros ORDER BY anio_fiscal DESC');
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error al listar parámetros: ${error.message}` });
    }
};

exports.crear = async (req, res) => {
    const { anio_fiscal, monto_cupo, valor_multa_aporte, valor_multa_credito, administracion, dia_pago, mes_inicio } = req.body;
    if (!anio_fiscal || dia_pago === undefined || mes_inicio === undefined) {
        return res.status(400).json({ error: 'anio_fiscal, dia_pago y mes_inicio son requeridos.' });
    }
    if (dia_pago < 1 || dia_pago > 28) {
        return res.status(400).json({ error: 'dia_pago debe estar entre 1 y 28.' });
    }
    if (mes_inicio < 1 || mes_inicio > 12) {
        return res.status(400).json({ error: 'mes_inicio debe estar entre 1 y 12.' });
    }
    try {
        // Desactivar el parámetro activo anterior
        await db.query("UPDATE parametros SET estado = 'inactivo' WHERE estado = 'activo'");

        const [result] = await db.query(
            `INSERT INTO parametros
             (anio_fiscal, monto_cupo, valor_multa_aporte, valor_multa_credito, administracion, dia_pago, mes_inicio, estado)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'activo')`,
            [anio_fiscal, monto_cupo || 0, valor_multa_aporte || 0, valor_multa_credito || 0, administracion || 0, dia_pago, mes_inicio]
        );
        res.status(201).json({ mensaje: 'Parámetro creado y activado.', id: result.insertId });
    } catch (error) {
        res.status(500).json({ error: `Error al crear parámetro: ${error.message}` });
    }
};

exports.activar = async (req, res) => {
    const { id } = req.params;
    try {
        const [existe] = await db.query('SELECT id FROM parametros WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Parámetro no encontrado.' });

        await db.query("UPDATE parametros SET estado = 'inactivo' WHERE estado = 'activo'");
        await db.query("UPDATE parametros SET estado = 'activo' WHERE id = ?", [id]);
        res.json({ mensaje: 'Parámetro activado correctamente.' });
    } catch (error) {
        res.status(500).json({ error: `Error al activar parámetro: ${error.message}` });
    }
};

exports.actualizar = async (req, res) => {
    const { id } = req.params;
    const { monto_cupo, valor_multa_aporte, valor_multa_credito, administracion, dia_pago, mes_inicio } = req.body;
    try {
        const [existe] = await db.query('SELECT id FROM parametros WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Parámetro no encontrado.' });

        const campos = [];
        const valores = [];
        if (monto_cupo !== undefined)        { campos.push('monto_cupo = ?');           valores.push(monto_cupo); }
        if (valor_multa_aporte !== undefined) { campos.push('valor_multa_aporte = ?');   valores.push(valor_multa_aporte); }
        if (valor_multa_credito !== undefined){ campos.push('valor_multa_credito = ?');  valores.push(valor_multa_credito); }
        if (administracion !== undefined)     { campos.push('administracion = ?');       valores.push(administracion); }
        if (dia_pago !== undefined)           { campos.push('dia_pago = ?');             valores.push(dia_pago); }
        if (mes_inicio !== undefined)         { campos.push('mes_inicio = ?');           valores.push(mes_inicio); }
        if (campos.length === 0) return res.status(400).json({ error: 'No hay campos para actualizar.' });

        valores.push(id);
        await db.query(`UPDATE parametros SET ${campos.join(', ')} WHERE id = ?`, valores);
        res.json({ mensaje: 'Parámetro actualizado.' });
    } catch (error) {
        res.status(500).json({ error: `Error al actualizar parámetro: ${error.message}` });
    }
};
