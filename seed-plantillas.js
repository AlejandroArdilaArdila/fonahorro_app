/**
 * Inserta/actualiza las plantillas de correo predeterminadas de FonAhorro.
 * Uso: node seed-plantillas.js
 */
const mysql = require('mysql2/promise');
require('dotenv').config();

const LOGO = 'https://fondo.waplicaciones.co/images/fonahorro-300.png';
const AÑO = '{{anio}}';

// ── PLANTILLA 1: Bienvenida / Acceso inicial ────────────────────────────────
const CUERPO_ACCESO = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#f0f2f5;font-family:'Segoe UI',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f2f5;padding:32px 0">
  <tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">

      <!-- Cabecera -->
      <tr>
        <td align="center" style="background:#1B2D6B;padding:32px 40px 24px">
          <img src="${LOGO}" alt="FonAhorro" width="110" style="display:block;margin:0 auto 0" />
          <p style="margin:16px 0 0;color:#F5A623;font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase">Fondo de Ahorro y Crédito</p>
        </td>
      </tr>

      <!-- Franja dorada -->
      <tr><td style="height:4px;background:linear-gradient(90deg,#F5A623,#d4891a)"></td></tr>

      <!-- Cuerpo -->
      <tr>
        <td style="padding:40px 48px 32px">
          <h1 style="margin:0 0 8px;font-size:22px;color:#1B2D6B;font-weight:700">¡Bienvenido, {{nombre}}!</h1>
          <p style="margin:0 0 24px;font-size:15px;color:#5a6270;line-height:1.6">
            Tu cuenta en <strong>FonAhorro</strong> ha sido activada. A continuación encontrarás el enlace para crear tu contraseña y acceder por primera vez.
          </p>

          <!-- Aviso de tiempo -->
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px">
            <tr>
              <td style="background:#fef9ed;border-left:4px solid #F5A623;border-radius:0 8px 8px 0;padding:14px 18px">
                <p style="margin:0;font-size:14px;color:#d4891a;font-weight:600">
                  &#9200; Este enlace expira en <strong>{{horas}} horas</strong>
                </p>
              </td>
            </tr>
          </table>

          <!-- Botón -->
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="center" style="padding:8px 0 32px">
                <a href="{{link}}" style="display:inline-block;background:#1B2D6B;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 40px;border-radius:8px;letter-spacing:.03em">
                  Crear mi contraseña
                </a>
              </td>
            </tr>
          </table>

          <p style="margin:0 0 8px;font-size:13px;color:#9aa3af;line-height:1.6">
            Si el botón no funciona, copia y pega este enlace en tu navegador:
          </p>
          <p style="margin:0;font-size:12px;color:#1B2D6B;word-break:break-all">{{link}}</p>
        </td>
      </tr>

      <!-- Separador -->
      <tr><td style="padding:0 48px"><hr style="border:none;border-top:1px solid #e2e6ea;margin:0"></td></tr>

      <!-- Pie -->
      <tr>
        <td style="padding:24px 48px;text-align:center">
          <p style="margin:0 0 4px;font-size:12px;color:#9aa3af">
            Si no solicitaste este acceso, ignora este correo.
          </p>
          <p style="margin:0;font-size:12px;color:#c5cad3">&copy; ${AÑO} FonAhorro — Fondo de Ahorro y Crédito</p>
        </td>
      </tr>

    </table>
  </td></tr>
</table>
</body>
</html>`;

// ── PLANTILLA 2: Recuperar contraseña ──────────────────────────────────────
const CUERPO_RECUPERAR = `<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#f0f2f5;font-family:'Segoe UI',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f2f5;padding:32px 0">
  <tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">

      <!-- Cabecera -->
      <tr>
        <td align="center" style="background:#1B2D6B;padding:32px 40px 24px">
          <img src="${LOGO}" alt="FonAhorro" width="110" style="display:block;margin:0 auto" />
          <p style="margin:16px 0 0;color:#F5A623;font-size:13px;font-weight:600;letter-spacing:.08em;text-transform:uppercase">Fondo de Ahorro y Crédito</p>
        </td>
      </tr>

      <!-- Franja dorada -->
      <tr><td style="height:4px;background:linear-gradient(90deg,#F5A623,#d4891a)"></td></tr>

      <!-- Cuerpo -->
      <tr>
        <td style="padding:40px 48px 32px">
          <h1 style="margin:0 0 8px;font-size:22px;color:#1B2D6B;font-weight:700">Restablecer contraseña</h1>
          <p style="margin:0 0 24px;font-size:15px;color:#5a6270;line-height:1.6">
            Hola <strong>{{nombre}}</strong>, recibimos una solicitud para restablecer la contraseña de tu cuenta en <strong>FonAhorro</strong>.
          </p>

          <!-- Aviso de tiempo -->
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:28px">
            <tr>
              <td style="background:#fef9ed;border-left:4px solid #F5A623;border-radius:0 8px 8px 0;padding:14px 18px">
                <p style="margin:0;font-size:14px;color:#d4891a;font-weight:600">
                  &#9200; Este enlace expira en <strong>{{horas}} horas</strong>
                </p>
              </td>
            </tr>
          </table>

          <!-- Botón -->
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td align="center" style="padding:8px 0 32px">
                <a href="{{link}}" style="display:inline-block;background:#1B2D6B;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 40px;border-radius:8px;letter-spacing:.03em">
                  Restablecer contraseña
                </a>
              </td>
            </tr>
          </table>

          <p style="margin:0 0 8px;font-size:13px;color:#9aa3af;line-height:1.6">
            Si el botón no funciona, copia y pega este enlace en tu navegador:
          </p>
          <p style="margin:0 0 24px;font-size:12px;color:#1B2D6B;word-break:break-all">{{link}}</p>

          <!-- Advertencia -->
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="background:#fdf0ef;border-left:4px solid #e74c3c;border-radius:0 8px 8px 0;padding:14px 18px">
                <p style="margin:0;font-size:13px;color:#c0392b;line-height:1.5">
                  <strong>&#128274; No solicitaste este cambio?</strong><br>
                  Ignora este correo — tu contraseña actual no se verá afectada.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <!-- Separador -->
      <tr><td style="padding:0 48px"><hr style="border:none;border-top:1px solid #e2e6ea;margin:0"></td></tr>

      <!-- Pie -->
      <tr>
        <td style="padding:24px 48px;text-align:center">
          <p style="margin:0;font-size:12px;color:#c5cad3">&copy; ${AÑO} FonAhorro — Fondo de Ahorro y Crédito</p>
        </td>
      </tr>

    </table>
  </td></tr>
</table>
</body>
</html>`;

// ── Plantillas a insertar ───────────────────────────────────────────────────
const PLANTILLAS = [
  {
    clave:  'acceso_inicial',
    nombre: 'Bienvenida — Acceso inicial',
    asunto: 'Bienvenido a FonAhorro, {{nombre}} — Tu acceso está listo',
    cuerpo: CUERPO_ACCESO
  },
  {
    clave:  'recuperar_password',
    nombre: 'Recuperación de contraseña',
    asunto: 'Restablece tu contraseña en FonAhorro',
    cuerpo: CUERPO_RECUPERAR
  }
];

async function seed() {
  const conn = await mysql.createConnection({
    host:     process.env.DB_HOST,
    user:     process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port:     process.env.DB_PORT
  });

  for (const p of PLANTILLAS) {
    await conn.query(
      `INSERT INTO plantillas_correo (clave, nombre, asunto, cuerpo, activo)
       VALUES (?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), asunto = VALUES(asunto), cuerpo = VALUES(cuerpo)`,
      [p.clave, p.nombre, p.asunto, p.cuerpo]
    );
    console.log(`✓ Plantilla '${p.clave}' insertada/actualizada.`);
  }

  await conn.end();
  console.log('\nListo. Las 2 plantillas están disponibles en el panel de administración.');
}

seed().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
