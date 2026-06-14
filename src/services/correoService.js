const nodemailer = require('nodemailer');
const db = require('../config/db');

function crearTransporte() {
    return nodemailer.createTransport({
        host: process.env.MAIL_HOST,
        port: parseInt(process.env.MAIL_PORT) || 587,
        secure: false,
        auth: {
            user: process.env.MAIL_USER,
            pass: process.env.MAIL_PASS
        },
        tls: { rejectUnauthorized: false }
    });
}

// Reemplaza {{variable}} en el cuerpo/asunto con los valores dados
function interpolar(texto, variables) {
    return texto.replace(/\{\{(\w+)\}\}/g, (_, clave) => variables[clave] ?? '');
}

async function enviarCorreo(clave, destinatario, variables = {}) {
    const [rows] = await db.query(
        "SELECT * FROM plantillas_correo WHERE clave = ? AND activo = 1 LIMIT 1",
        [clave]
    );
    if (rows.length === 0) throw new Error(`Plantilla '${clave}' no encontrada o inactiva.`);

    const plantilla = rows[0];
    const asunto = interpolar(plantilla.asunto, variables);
    const cuerpo = interpolar(plantilla.cuerpo, variables);

    if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
        console.warn(`[CORREO] Sin credenciales. Simulando envío a ${destinatario}: ${asunto}`);
        return { simulado: true, destinatario, asunto };
    }

    const transporte = crearTransporte();
    const info = await transporte.sendMail({
        from: process.env.MAIL_FROM || process.env.MAIL_USER,
        to: destinatario,
        subject: asunto,
        html: cuerpo
    });

    return { messageId: info.messageId, destinatario, asunto };
}

module.exports = { enviarCorreo };
