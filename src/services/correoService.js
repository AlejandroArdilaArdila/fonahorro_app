const nodemailer = require('nodemailer');
const path = require('path');
const fs   = require('fs');
const db   = require('../config/db');

// Logo embebido como CID para que no sea bloqueado por clientes de correo
const LOGO_CID  = 'fonahorro-logo@fondo';
const LOGO_PATH = path.join(__dirname, '../../public/images/fonahorro-300.png');
const LOGO_URL_RE = /https?:\/\/[^\s"']*fonahorro-300\.png/g;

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
    // Reemplazar la URL del logo por la referencia CID embebida
    const cuerpo = interpolar(plantilla.cuerpo, variables)
        .replace(LOGO_URL_RE, `cid:${LOGO_CID}`);

    if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
        console.warn(`[CORREO] Sin credenciales. Simulando envío a ${destinatario}: ${asunto}`);
        return { simulado: true, destinatario, asunto };
    }

    // Adjuntos inline: el logo se incluye dentro del correo
    const attachments = [];
    if (fs.existsSync(LOGO_PATH)) {
        attachments.push({
            filename: 'fonahorro-300.png',
            path: LOGO_PATH,
            cid: LOGO_CID
        });
    }

    const transporte = crearTransporte();
    const info = await transporte.sendMail({
        from: process.env.MAIL_FROM || process.env.MAIL_USER,
        to: destinatario,
        subject: asunto,
        html: cuerpo,
        attachments
    });

    return { messageId: info.messageId, destinatario, asunto };
}

module.exports = { enviarCorreo };
