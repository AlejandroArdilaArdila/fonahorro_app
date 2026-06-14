const db = require('../config/db');

exports.listar = async (req, res) => {
    try {
        const soloActivas = req.user.rol !== 'admin';
        const sql = soloActivas
            ? "SELECT * FROM lineas_credito WHERE estado = 'activo' ORDER BY nombre_linea"
            : 'SELECT * FROM lineas_credito ORDER BY nombre_linea';
        const [rows] = await db.query(sql);
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error al listar líneas: ${error.message}` });
    }
};

exports.obtener = async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM lineas_credito WHERE id = ?', [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Línea de crédito no encontrada.' });
        res.json(rows[0]);
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.crear = async (req, res) => {
    const { nombre_linea, plazo_minimo, plazo_maximo, monto_minimo, monto_maximo, interes, codeudor } = req.body;
    if (!nombre_linea) return res.status(400).json({ error: 'nombre_linea es requerido.' });
    if (nombre_linea.length > 30) return res.status(400).json({ error: 'nombre_linea máximo 30 caracteres.' });
    if (interes < 0 || interes > 10) return res.status(400).json({ error: 'interes debe ser entre 0 y 10.' });
    try {
        const [result] = await db.query(
            `INSERT INTO lineas_credito
             (nombre_linea, plazo_minimo, plazo_maximo, monto_minimo, monto_maximo, interes, codeudor)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                nombre_linea,
                plazo_minimo || 0,
                plazo_maximo || 0,
                monto_minimo || 0,
                monto_maximo || 0,
                interes || 0,
                codeudor ? 1 : 0
            ]
        );
        res.status(201).json({ mensaje: 'Línea de crédito creada.', id: result.insertId });
    } catch (error) {
        res.status(500).json({ error: `Error al crear línea: ${error.message}` });
    }
};

exports.actualizar = async (req, res) => {
    const { id } = req.params;
    const { nombre_linea, plazo_minimo, plazo_maximo, monto_minimo, monto_maximo, interes, codeudor, estado } = req.body;
    try {
        const [existe] = await db.query('SELECT id FROM lineas_credito WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Línea no encontrada.' });

        const campos = [];
        const valores = [];
        if (nombre_linea !== undefined) { campos.push('nombre_linea = ?');  valores.push(nombre_linea); }
        if (plazo_minimo !== undefined)  { campos.push('plazo_minimo = ?');  valores.push(plazo_minimo); }
        if (plazo_maximo !== undefined)  { campos.push('plazo_maximo = ?');  valores.push(plazo_maximo); }
        if (monto_minimo !== undefined)  { campos.push('monto_minimo = ?');  valores.push(monto_minimo); }
        if (monto_maximo !== undefined)  { campos.push('monto_maximo = ?');  valores.push(monto_maximo); }
        if (interes !== undefined)       { campos.push('interes = ?');       valores.push(interes); }
        if (codeudor !== undefined)      { campos.push('codeudor = ?');      valores.push(codeudor ? 1 : 0); }
        if (estado !== undefined)        { campos.push('estado = ?');        valores.push(estado); }
        if (campos.length === 0) return res.status(400).json({ error: 'No hay campos para actualizar.' });

        valores.push(id);
        await db.query(`UPDATE lineas_credito SET ${campos.join(', ')} WHERE id = ?`, valores);
        res.json({ mensaje: 'Línea de crédito actualizada.' });
    } catch (error) {
        res.status(500).json({ error: `Error al actualizar: ${error.message}` });
    }
};

exports.eliminar = async (req, res) => {
    const { id } = req.params;
    try {
        const [existe] = await db.query('SELECT id FROM lineas_credito WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Línea no encontrada.' });

        // Verificar si tiene algún crédito asociado (cualquier estado)
        const [creditos] = await db.query('SELECT id FROM creditos WHERE id_linea = ? LIMIT 1', [id]);

        if (creditos.length === 0) {
            // Sin créditos: eliminar físicamente
            await db.query('DELETE FROM lineas_credito WHERE id = ?', [id]);
            return res.json({ accion: 'eliminada', mensaje: 'Línea de crédito eliminada.' });
        }

        // Con créditos: solo inactivar
        await db.query("UPDATE lineas_credito SET estado = 'inactivo' WHERE id = ?", [id]);
        res.json({ accion: 'inactivada', mensaje: 'La línea tiene créditos asociados y fue inactivada.' });
    } catch (error) {
        res.status(500).json({ error: `Error al eliminar: ${error.message}` });
    }
};
