const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { enviarCorreo } = require('../services/correoService');

const HORAS_EXPIRACION = 48;

function generarToken() {
    return crypto.randomBytes(48).toString('hex');
}

function fechaExpiracion() {
    const d = new Date();
    d.setHours(d.getHours() + HORAS_EXPIRACION);
    return d.toISOString().slice(0, 19).replace('T', ' ');
}

// POST /api/usuarios/:id/enviar-acceso  (admin)
exports.enviarAcceso = async (req, res) => {
    const { id } = req.params;
    try {
        const [rows] = await db.query('SELECT * FROM usuarios WHERE id = ? AND activo = 1', [id]);
        if (rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });

        const usuario = rows[0];
        if (!usuario.correo) return res.status(400).json({ error: 'El usuario no tiene correo registrado.' });

        // Invalidar tokens previos del mismo tipo
        await db.query(
            "UPDATE tokens_acceso SET usado = 1 WHERE id_usuario = ? AND tipo = 'acceso_inicial' AND usado = 0",
            [id]
        );

        const token = generarToken();
        await db.query(
            'INSERT INTO tokens_acceso (id_usuario, token, tipo, expira_en) VALUES (?, ?, ?, ?)',
            [id, token, 'acceso_inicial', fechaExpiracion()]
        );

        const link = `${process.env.FRONTEND_URL}/establecer-password.html?token=${token}`;
        await enviarCorreo('acceso_inicial', usuario.correo, {
            nombre: usuario.nombres,
            link,
            horas: HORAS_EXPIRACION,
            anio: new Date().getFullYear()
        });

        res.json({ mensaje: `Link de acceso enviado a ${usuario.correo}.` });
    } catch (e) {
        res.status(500).json({ error: `Error al enviar acceso: ${e.message}` });
    }
};

// POST /api/auth/recuperar-password  (público)
exports.solicitarRecuperacion = async (req, res) => {
    const { documento } = req.body;
    if (!documento) return res.status(400).json({ error: 'El documento es requerido.' });

    try {
        const [rows] = await db.query(
            'SELECT * FROM usuarios WHERE documento = ? AND activo = 1', [documento]
        );
        // Respuesta genérica para no revelar si el documento existe
        if (rows.length === 0) {
            return res.json({ mensaje: 'Si el documento existe, recibirás un correo con instrucciones.' });
        }

        const usuario = rows[0];
        if (!usuario.correo) {
            return res.json({ mensaje: 'Si el documento existe, recibirás un correo con instrucciones.' });
        }

        await db.query(
            "UPDATE tokens_acceso SET usado = 1 WHERE id_usuario = ? AND tipo = 'recuperar_password' AND usado = 0",
            [usuario.id]
        );

        const token = generarToken();
        await db.query(
            'INSERT INTO tokens_acceso (id_usuario, token, tipo, expira_en) VALUES (?, ?, ?, ?)',
            [usuario.id, token, 'recuperar_password', fechaExpiracion()]
        );

        const link = `${process.env.FRONTEND_URL}/establecer-password.html?token=${token}`;
        await enviarCorreo('recuperar_password', usuario.correo, {
            nombre: usuario.nombres,
            link,
            horas: HORAS_EXPIRACION,
            anio: new Date().getFullYear()
        });

        res.json({ mensaje: 'Si el documento existe, recibirás un correo con instrucciones.' });
    } catch (e) {
        res.status(500).json({ error: `Error: ${e.message}` });
    }
};

// GET /api/auth/verificar-token?token=xxx  (público)
exports.verificarToken = async (req, res) => {
    const { token } = req.query;
    if (!token) return res.status(400).json({ error: 'Token requerido.' });

    try {
        const [rows] = await db.query(
            `SELECT t.*, u.nombres, u.documento
             FROM tokens_acceso t
             INNER JOIN usuarios u ON u.id = t.id_usuario
             WHERE t.token = ? AND t.usado = 0 AND t.expira_en > NOW()`,
            [token]
        );
        if (rows.length === 0) return res.status(400).json({ error: 'Token inválido o expirado.' });

        res.json({ valido: true, nombres: rows[0].nombres, tipo: rows[0].tipo });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

// POST /api/auth/establecer-password  (público)
exports.establecerPassword = async (req, res) => {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ error: 'Token y contraseña son requeridos.' });
    if (password.length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });

    try {
        const [rows] = await db.query(
            `SELECT t.*, u.correo FROM tokens_acceso t
             INNER JOIN usuarios u ON u.id = t.id_usuario
             WHERE t.token = ? AND t.usado = 0 AND t.expira_en > NOW()`,
            [token]
        );
        if (rows.length === 0) return res.status(400).json({ error: 'Token inválido o expirado.' });

        const { id_usuario } = rows[0];
        const hashed = await bcrypt.hash(password, 10);

        await db.query('UPDATE usuarios SET password = ? WHERE id = ?', [hashed, id_usuario]);
        await db.query('UPDATE tokens_acceso SET usado = 1 WHERE token = ?', [token]);

        res.json({ mensaje: 'Contraseña establecida correctamente. Ya puedes iniciar sesión.' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};
