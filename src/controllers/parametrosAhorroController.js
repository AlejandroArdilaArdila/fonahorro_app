const db = require('../config/db');

exports.listar = async (req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT pa.*, u.nombres, u.documento
             FROM parametros_ahorro pa
             INNER JOIN usuarios u ON u.id = pa.id_usuario
             ORDER BY u.nombres`
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error al listar: ${error.message}` });
    }
};

exports.obtenerPorUsuario = async (req, res) => {
    const { id_usuario } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id_usuario)) {
        return res.status(403).json({ error: 'Sin permiso.' });
    }
    try {
        const [rows] = await db.query(
            `SELECT pa.*, u.nombres, u.documento
             FROM parametros_ahorro pa
             INNER JOIN usuarios u ON u.id = pa.id_usuario
             WHERE pa.id_usuario = ?`,
            [id_usuario]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'No encontrado.' });
        res.json(rows[0]);
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.afiliar = async (req, res) => {
    const { id_usuario, id_parametros, valor_ahorro_mensual, ahorro_base, fecha_afiliacion } = req.body;
    if (!id_usuario || !id_parametros || valor_ahorro_mensual === undefined || !fecha_afiliacion) {
        return res.status(400).json({ error: 'id_usuario, id_parametros, valor_ahorro_mensual y fecha_afiliacion son requeridos.' });
    }
    try {
        const [existeUsuario] = await db.query('SELECT id FROM usuarios WHERE id = ? AND activo = 1', [id_usuario]);
        if (existeUsuario.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });

        const [yaAfiliado] = await db.query('SELECT id FROM parametros_ahorro WHERE id_usuario = ?', [id_usuario]);
        if (yaAfiliado.length > 0) return res.status(409).json({ error: 'El usuario ya está afiliado.' });

        const [result] = await db.query(
            `INSERT INTO parametros_ahorro (id_usuario, id_parametros, valor_ahorro_mensual, ahorro_base, fecha_afiliacion)
             VALUES (?, ?, ?, ?, ?)`,
            [id_usuario, id_parametros, valor_ahorro_mensual, ahorro_base ?? 0, fecha_afiliacion]
        );
        res.status(201).json({ mensaje: 'Usuario afiliado al fondo.', id: result.insertId });
    } catch (error) {
        res.status(500).json({ error: `Error al afiliar: ${error.message}` });
    }
};

exports.actualizar = async (req, res) => {
    const { id } = req.params;
    const { valor_ahorro_mensual, ahorro_base, tiene_credito, total_ahorrado } = req.body;
    try {
        const [existe] = await db.query('SELECT id FROM parametros_ahorro WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Registro no encontrado.' });

        const campos = [];
        const valores = [];
        if (valor_ahorro_mensual !== undefined) { campos.push('valor_ahorro_mensual = ?'); valores.push(valor_ahorro_mensual); }
        if (ahorro_base !== undefined)          { campos.push('ahorro_base = ?');          valores.push(ahorro_base); }
        if (tiene_credito !== undefined)        { campos.push('tiene_credito = ?');        valores.push(tiene_credito ? 1 : 0); }
        if (total_ahorrado !== undefined)       { campos.push('total_ahorrado = ?');       valores.push(total_ahorrado); }
        if (campos.length === 0) return res.status(400).json({ error: 'No hay campos para actualizar.' });

        valores.push(id);
        await db.query(`UPDATE parametros_ahorro SET ${campos.join(', ')} WHERE id = ?`, valores);
        res.json({ mensaje: 'Parámetro de ahorro actualizado.' });
    } catch (error) {
        res.status(500).json({ error: `Error al actualizar: ${error.message}` });
    }
};
