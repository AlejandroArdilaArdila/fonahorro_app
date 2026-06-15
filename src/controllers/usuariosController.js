const bcrypt = require('bcryptjs');
const db = require('../config/db');

exports.listar = async (req, res) => {
    try {
        const [rows] = await db.query(
            'SELECT id, nombres, documento, correo, telefono, rol, activo, created_at FROM usuarios ORDER BY nombres'
        );
        res.json(rows);
    } catch (error) {
        res.status(500).json({ error: `Error al listar usuarios: ${error.message}` });
    }
};

exports.obtener = async (req, res) => {
    const { id } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id)) {
        return res.status(403).json({ error: 'Sin permiso para ver este usuario.' });
    }
    try {
        const [rows] = await db.query(
            'SELECT id, nombres, documento, correo, telefono, rol, activo, created_at FROM usuarios WHERE id = ?',
            [id]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });
        res.json(rows[0]);
    } catch (error) {
        res.status(500).json({ error: `Error al obtener usuario: ${error.message}` });
    }
};

exports.crear = async (req, res) => {
    const { nombres, documento, correo, telefono, password, rol } = req.body;
    if (!nombres || !documento || !password) {
        return res.status(400).json({ error: 'Nombres, documento y contraseña son requeridos.' });
    }
    try {
        const [existe] = await db.query('SELECT id FROM usuarios WHERE documento = ?', [documento]);
        if (existe.length > 0) {
            return res.status(409).json({ error: 'Ya existe un usuario con ese documento.' });
        }
        const hashed = await bcrypt.hash(password, 10);
        const rolFinal = rol === 'admin' ? 'admin' : 'usuario';
        const [result] = await db.query(
            'INSERT INTO usuarios (nombres, documento, correo, telefono, password, rol) VALUES (?, ?, ?, ?, ?, ?)',
            [nombres, documento, correo || null, telefono || null, hashed, rolFinal]
        );
        res.status(201).json({ mensaje: 'Usuario creado.', id: result.insertId });
    } catch (error) {
        res.status(500).json({ error: `Error al crear usuario: ${error.message}` });
    }
};

exports.actualizar = async (req, res) => {
    const { id } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id)) {
        return res.status(403).json({ error: 'Sin permiso para editar este usuario.' });
    }
    const { nombres, correo, telefono, rol, activo } = req.body;
    try {
        const [existe] = await db.query('SELECT id FROM usuarios WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });

        const campos = [];
        const valores = [];
        if (nombres)   { campos.push('nombres = ?');   valores.push(nombres); }
        if (correo !== undefined) { campos.push('correo = ?');  valores.push(correo); }
        if (telefono !== undefined) { campos.push('telefono = ?'); valores.push(telefono); }
        if (req.user.rol === 'admin') {
            if (rol)    { campos.push('rol = ?');    valores.push(rol === 'admin' ? 'admin' : 'usuario'); }
            if (activo !== undefined) { campos.push('activo = ?'); valores.push(activo ? 1 : 0); }
        }
        if (campos.length === 0) return res.status(400).json({ error: 'No hay campos para actualizar.' });

        valores.push(id);
        await db.query(`UPDATE usuarios SET ${campos.join(', ')} WHERE id = ?`, valores);
        res.json({ mensaje: 'Usuario actualizado.' });
    } catch (error) {
        res.status(500).json({ error: `Error al actualizar usuario: ${error.message}` });
    }
};

exports.eliminar = async (req, res) => {
    const { id } = req.params;
    try {
        const [existe] = await db.query('SELECT id FROM usuarios WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });
        await db.query('UPDATE usuarios SET activo = 0 WHERE id = ?', [id]);
        res.json({ mensaje: 'Usuario desactivado.' });
    } catch (error) {
        res.status(500).json({ error: `Error al eliminar usuario: ${error.message}` });
    }
};

exports.resetearPassword = async (req, res) => {
    const { id } = req.params;
    const { password_nueva } = req.body;
    if (!password_nueva || password_nueva.length < 6) {
        return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    }
    try {
        const bcrypt = require('bcryptjs');
        const [existe] = await db.query('SELECT id FROM usuarios WHERE id = ?', [id]);
        if (existe.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });
        const hashed = await bcrypt.hash(password_nueva, 10);
        await db.query('UPDATE usuarios SET password = ? WHERE id = ?', [hashed, id]);
        res.json({ mensaje: 'Contraseña restablecida correctamente.' });
    } catch (error) {
        res.status(500).json({ error: `Error al restablecer contraseña: ${error.message}` });
    }
};
