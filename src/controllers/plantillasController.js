const db = require('../config/db');

exports.listar = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT id, clave, nombre, asunto, activo, updated_at FROM plantillas_correo ORDER BY nombre');
        res.json(rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.obtener = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM plantillas_correo WHERE id = ?', [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Plantilla no encontrada.' });
        res.json(rows[0]);
    } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.crear = async (req, res) => {
    const { clave, nombre, asunto, cuerpo } = req.body;
    if (!clave || !nombre || !asunto || !cuerpo)
        return res.status(400).json({ error: 'clave, nombre, asunto y cuerpo son requeridos.' });
    try {
        const [result] = await db.query(
            'INSERT INTO plantillas_correo (clave, nombre, asunto, cuerpo) VALUES (?, ?, ?, ?)',
            [clave, nombre, asunto, cuerpo]
        );
        res.status(201).json({ mensaje: 'Plantilla creada.', id: result.insertId });
    } catch (e) {
        if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: `Ya existe una plantilla con clave '${clave}'.` });
        res.status(500).json({ error: e.message });
    }
};

exports.actualizar = async (req, res) => {
    const { nombre, asunto, cuerpo, activo } = req.body;
    try {
        const [existe] = await db.query('SELECT id FROM plantillas_correo WHERE id = ?', [req.params.id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Plantilla no encontrada.' });

        const campos = [], valores = [];
        if (nombre  !== undefined) { campos.push('nombre = ?');  valores.push(nombre); }
        if (asunto  !== undefined) { campos.push('asunto = ?');  valores.push(asunto); }
        if (cuerpo  !== undefined) { campos.push('cuerpo = ?');  valores.push(cuerpo); }
        if (activo  !== undefined) { campos.push('activo = ?');  valores.push(activo ? 1 : 0); }
        if (!campos.length) return res.status(400).json({ error: 'Sin campos para actualizar.' });

        valores.push(req.params.id);
        await db.query(`UPDATE plantillas_correo SET ${campos.join(', ')} WHERE id = ?`, valores);
        res.json({ mensaje: 'Plantilla actualizada.' });
    } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.eliminar = async (req, res) => {
    try {
        await db.query('DELETE FROM plantillas_correo WHERE id = ?', [req.params.id]);
        res.json({ mensaje: 'Plantilla eliminada.' });
    } catch (e) { res.status(500).json({ error: e.message }); }
};
