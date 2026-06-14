const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

exports.login = async (req, res) => {
    const { documento, password } = req.body;
    if (!documento || !password) {
        return res.status(400).json({ error: 'Documento y contraseña son requeridos.' });
    }
    try {
        const [rows] = await db.query(
            'SELECT * FROM usuarios WHERE documento = ? AND activo = 1',
            [documento]
        );
        if (rows.length === 0) {
            return res.status(400).json({ error: 'Credenciales incorrectas.' });
        }
        const usuario = rows[0];
        const isMatch = await bcrypt.compare(password, usuario.password);
        if (!isMatch) {
            return res.status(400).json({ error: 'Credenciales incorrectas.' });
        }

        const token = jwt.sign(
            { id: usuario.id, documento: usuario.documento, rol: usuario.rol },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.json({
            token,
            usuario: {
                id: usuario.id,
                nombres: usuario.nombres,
                documento: usuario.documento,
                correo: usuario.correo,
                rol: usuario.rol
            }
        });
    } catch (error) {
        res.status(500).json({ error: `Error en login: ${error.message}` });
    }
};

exports.cambiarPassword = async (req, res) => {
    const { password_actual, password_nueva } = req.body;
    const id = req.user.id;
    if (!password_actual || !password_nueva) {
        return res.status(400).json({ error: 'Se requieren ambas contraseñas.' });
    }
    if (password_nueva.length < 6) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    }
    try {
        const [rows] = await db.query('SELECT password FROM usuarios WHERE id = ?', [id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });

        const isMatch = await bcrypt.compare(password_actual, rows[0].password);
        if (!isMatch) return res.status(400).json({ error: 'Contraseña actual incorrecta.' });

        const hashed = await bcrypt.hash(password_nueva, 10);
        await db.query('UPDATE usuarios SET password = ? WHERE id = ?', [hashed, id]);
        res.json({ mensaje: 'Contraseña actualizada correctamente.' });
    } catch (error) {
        res.status(500).json({ error: `Error al cambiar contraseña: ${error.message}` });
    }
};
