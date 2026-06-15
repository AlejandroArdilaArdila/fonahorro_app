const db = require('../config/db');

exports.listar = async (req, res) => {
    try {
        const esAdmin = req.user.rol === 'admin';
        const where   = esAdmin ? '' : 'WHERE p.id_asociado = ?';
        const params  = esAdmin ? [] : [req.user.id];
        const [rows] = await db.query(
            `SELECT p.*, u.nombres, u.documento
               FROM postulaciones_credito p
               INNER JOIN usuarios u ON u.id = p.id_asociado
             ${where}
             ORDER BY p.fecha_solicitud DESC, p.id DESC`,
            params
        );
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.crear = async (req, res) => {
    const { monto_solicitado, fecha_solicitud } = req.body;
    if (!monto_solicitado || parseFloat(monto_solicitado) <= 0)
        return res.status(400).json({ error: 'Monto solicitado inválido.' });
    try {
        const fecha = fecha_solicitud || new Date().toISOString().slice(0, 10);
        const [r] = await db.query(
            `INSERT INTO postulaciones_credito (id_asociado, fecha_solicitud, monto_solicitado, estado)
             VALUES (?, ?, ?, 'Solicitado')`,
            [req.user.id, fecha, parseFloat(monto_solicitado)]
        );
        res.status(201).json({ id: r.insertId, mensaje: 'Postulación registrada.' });
    } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.actualizar = async (req, res) => {
    const { id } = req.params;
    const { id_asociado, fecha_solicitud, monto_solicitado, estado, observaciones } = req.body;
    try {
        const [existe] = await db.query('SELECT id FROM postulaciones_credito WHERE id = ?', [id]);
        if (!existe.length) return res.status(404).json({ error: 'Postulación no encontrada.' });

        const campos = [], vals = [];
        if (id_asociado      !== undefined) { campos.push('id_asociado = ?');      vals.push(id_asociado); }
        if (fecha_solicitud   !== undefined) { campos.push('fecha_solicitud = ?');  vals.push(fecha_solicitud); }
        if (monto_solicitado  !== undefined) { campos.push('monto_solicitado = ?'); vals.push(parseFloat(monto_solicitado)); }
        if (estado            !== undefined) { campos.push('estado = ?');           vals.push(estado); }
        if (observaciones     !== undefined) { campos.push('observaciones = ?');    vals.push(observaciones); }
        if (!campos.length) return res.status(400).json({ error: 'Sin campos para actualizar.' });

        vals.push(id);
        await db.query(`UPDATE postulaciones_credito SET ${campos.join(', ')} WHERE id = ?`, vals);
        res.json({ mensaje: 'Postulación actualizada.' });
    } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.eliminar = async (req, res) => {
    const { id } = req.params;
    try {
        const [r] = await db.query('DELETE FROM postulaciones_credito WHERE id = ?', [id]);
        if (!r.affectedRows) return res.status(404).json({ error: 'Postulación no encontrada.' });
        res.json({ mensaje: 'Postulación eliminada.' });
    } catch (e) { res.status(500).json({ error: e.message }); }
};
