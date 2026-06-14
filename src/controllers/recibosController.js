const db          = require('../config/db');
const nodemailer  = require('nodemailer');
const PDFDocument = require('pdfkit');
const path        = require('path');
const fs          = require('fs');

const LOGO_PATH = path.join(__dirname, '../../public/images/fonahorro-300.png');

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const NAVY  = '#1B2D6B';
const GOLD  = '#F5A623';
const RED   = '#c0392b';
const GRAY  = '#555555';

// ── Helpers de formato ─────────────────────────────────────
const fmt = v => Number(v || 0).toLocaleString('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 });

function fmtF(iso) {
    if (!iso) return '—';
    // MySQL puede devolver Date o string
    const str = iso instanceof Date ? iso.toISOString().slice(0, 10) : String(iso).slice(0, 10);
    const d   = new Date(str + 'T12:00:00');
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' });
}

// ── Obtiene todos los datos de un aporte para el recibo ────
async function getDatosRecibo(idAporte) {
    const [rows] = await db.query(
        `SELECT a.*,
                u.nombres, u.documento, u.correo,
                r.nombres  AS nombre_registra,
                p.anio_fiscal, p.mes_inicio, p.dia_pago,
                pa.ahorro_base, pa.valor_ahorro_mensual,
                e.titulo   AS titulo_evento
         FROM aportes a
         INNER JOIN usuarios u          ON u.id  = a.id_asociado
         LEFT  JOIN usuarios r          ON r.id  = a.quien_registra
         INNER JOIN parametros p        ON p.id  = a.id_parametros
         INNER JOIN parametros_ahorro pa ON pa.id_usuario = a.id_asociado
         LEFT  JOIN eventos e           ON e.id  = a.id_evento
         WHERE a.id = ?`,
        [idAporte]
    );
    if (!rows.length) throw new Error('Aporte no encontrado.');
    const a = rows[0];

    // Aportes del ejercicio fiscal hasta e incluyendo este pago
    const [totRow] = await db.query(
        `SELECT COALESCE(SUM(aporte), 0) AS total_aportes
         FROM aportes WHERE id_asociado = ? AND id_parametros = ? AND fecha_recibido <= ?`,
        [a.id_asociado, a.id_parametros, a.fecha_recibido]
    );
    const ahorroBase         = parseFloat(a.ahorro_base || 0);
    const totalAportesFiscal = parseFloat(totRow[0].total_aportes);
    const ahorroAntes        = Math.round((ahorroBase + totalAportesFiscal - parseFloat(a.aporte)) * 100) / 100;
    const ahorroTotal        = Math.round((ahorroBase + totalAportesFiscal) * 100) / 100;

    // Crédito vinculado a este aporte
    let credito = null;
    if (a.id_credito) {
        const [cRows] = await db.query(
            `SELECT c.*, lc.nombre_linea, lc.interes
             FROM creditos c INNER JOIN lineas_credito lc ON lc.id = c.id_linea
             WHERE c.id = ?`,
            [a.id_credito]
        );
        if (cRows.length) {
            const c = cRows[0];
            const [pag] = await db.query(
                `SELECT COALESCE(SUM(interes_credito),     0) AS total_intereses,
                        COALESCE(SUM(abono_credito),       0) AS total_abonos,
                        COALESCE(SUM(valor_multa_credito), 0) AS total_multas,
                        COUNT(*)                               AS num_pagos
                 FROM aportes WHERE id_credito = ? AND id_parametros = ? AND fecha_recibido <= ?`,
                [a.id_credito, a.id_parametros, a.fecha_recibido]
            );
            const totalAbonos = parseFloat(pag[0].total_abonos);
            credito = {
                nombre_linea:    c.nombre_linea,
                monto_original:  parseFloat(c.monto),
                fecha_desembolso: c.fecha_desembolso,
                tasa:            parseFloat(c.interes),
                total_intereses: parseFloat(pag[0].total_intereses),
                total_abonos:    totalAbonos,
                total_multas:    parseFloat(pag[0].total_multas),
                num_pagos:       parseInt(pag[0].num_pagos),
                saldo_pendiente: Math.max(0, parseFloat(c.monto) - totalAbonos),
                estado:          c.estado
            };
        }
    }

    const valorEvento   = parseFloat(a.valor_evento || 0);
    const totalRecibido = parseFloat(a.aporte)
        + parseFloat(a.interes_credito || 0)
        + parseFloat(a.abono_credito || 0)
        + parseFloat(a.valor_multa_aporte || 0)
        + parseFloat(a.valor_multa_credito || 0)
        + valorEvento;

    return {
        id:               a.id,
        id_asociado:      a.id_asociado,
        nombres:          a.nombres,
        documento:        a.documento,
        correo:           a.correo,
        nombre_registra:  a.nombre_registra || '—',
        fecha_recibido:   a.fecha_recibido,
        mes_aporte:       a.mes_aporte,
        anio_aporte:      a.anio_aporte,
        anio_fiscal:      a.anio_fiscal,
        mes_inicio:       a.mes_inicio,
        total_recibido:   totalRecibido,
        interes_credito:  parseFloat(a.interes_credito || 0),
        multa_credito:    parseFloat(a.valor_multa_credito || 0),
        aporte:           parseFloat(a.aporte),
        multa_aporte:     parseFloat(a.valor_multa_aporte || 0),
        abono_capital:    parseFloat(a.abono_credito || 0),
        valor_evento:     valorEvento,
        titulo_evento:    a.titulo_evento || null,
        ahorro_base:      ahorroBase,
        ahorro_antes:     ahorroAntes,
        total_aportes_fiscal: totalAportesFiscal,
        ahorro_total:     ahorroTotal,
        credito
    };
}

// ── Genera HTML del recibo ─────────────────────────────────
function generarHtml(d, paraEmail = false) {
    const tieneMulta   = d.multa_aporte > 0 || d.multa_credito > 0;
    const tieneCredito = !!d.credito;
    const tieneEvento  = d.valor_evento > 0 && d.titulo_evento;
    const mesNombre    = MESES[d.mes_aporte - 1] || `Mes ${d.mes_aporte}`;

    const fila = (lbl, val, cls = '') =>
        `<tr><td class="lbl">${lbl}</td><td class="val ${cls}">${val}</td></tr>`;

    const seccion = (titulo, filas) =>
        `<div class="seccion"><div class="sec-titulo">${titulo}</div><table class="det">${filas}</table></div>`;

    const desglose = [
        tieneCredito && d.interes_credito > 0 ? fila('Intereses crédito',  fmt(d.interes_credito),  'highlight') : '',
        tieneCredito && d.multa_credito > 0   ? fila('Multa crédito',      fmt(d.multa_credito),    'warn') : '',
        fila('Aporte mensual',                  fmt(d.aporte)),
        d.multa_aporte > 0                    ? fila('Multa aporte',       fmt(d.multa_aporte),     'warn') : '',
        tieneCredito && d.abono_capital > 0   ? fila('Abono a capital',    fmt(d.abono_capital),    'highlight') : '',
        tieneEvento                           ? fila(`Evento: ${d.titulo_evento}`, fmt(d.valor_evento), 'highlight') : '',
        `<tr class="total-row"><td>Total recibido</td><td class="val-r">${fmt(d.total_recibido)}</td></tr>`
    ].filter(Boolean).join('');

    const ahorroRows = [
        fila('Ahorro base (saldo inicial)',              fmt(d.ahorro_base)),
        fila('Aportes año fiscal (antes de este pago)', fmt(d.ahorro_antes - d.ahorro_base)),
        fila('Este aporte',                              fmt(d.aporte)),
        `<tr class="total-row"><td>Total ahorro acumulado</td><td class="val-r">${fmt(d.ahorro_total)}</td></tr>`
    ].join('');

    const creditoSection = tieneCredito ? seccion('Detalle de crédito — año fiscal', [
        fila('Línea de crédito',             d.credito.nombre_linea),
        fila('Fecha desembolso',             fmtF(d.credito.fecha_desembolso)),
        fila('Monto original',               fmt(d.credito.monto_original)),
        fila('Tasa mensual',                 d.credito.tasa + ' %'),
        fila('Pagos realizados (año fiscal)',d.credito.num_pagos),
        fila('Total intereses pagados',      fmt(d.credito.total_intereses),  'highlight'),
        d.credito.total_multas > 0 ? fila('Total multas de crédito', fmt(d.credito.total_multas), 'warn') : '',
        fila('Total abonos a capital',       fmt(d.credito.total_abonos),     'highlight'),
        `<tr class="total-row ${d.credito.estado === 'pagado' ? 'pagado' : ''}">
           <td>Saldo pendiente${d.credito.estado === 'pagado' ? ' ✓ Cancelado' : ''}</td>
           <td class="val-r">${fmt(d.credito.saldo_pendiente)}</td>
         </tr>`
    ].filter(Boolean).join('')) : '';

    const printBtn = paraEmail ? '' :
        `<div style="text-align:center;margin:1.5rem 0 0">
           <button onclick="window.print()" style="background:${NAVY};color:#fff;border:none;padding:.7rem 2.2rem;border-radius:6px;font-size:.95rem;cursor:pointer;font-family:inherit">
             Imprimir / Guardar PDF
           </button>
         </div>`;

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Recibo de aporte #${d.id} — ${d.nombres}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap');
  *  { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:Inter,sans-serif; background:#f0f2f8; color:#1a1a2e; font-size:14px; }
  .page { max-width:680px; margin:2rem auto; background:#fff; border-radius:10px; overflow:hidden; box-shadow:0 2px 20px rgba(0,0,0,.12); }

  /* Cabecera */
  .header { background:${NAVY}; color:#fff; padding:1.4rem 2rem; display:flex; align-items:center; gap:1.2rem; }
  .header img { height:50px; }
  .header-txt h1 { font-size:1.2rem; font-weight:700; }
  .header-txt p  { font-size:.8rem; opacity:.8; margin-top:.15rem; }
  .badge { background:${GOLD}; color:#fff; border-radius:20px; padding:.2rem .85rem; font-size:.75rem; font-weight:700; display:inline-block; margin-top:.4rem; }

  /* Asociado */
  .asociado { background:#eef1f9; padding:.9rem 2rem; display:flex; justify-content:space-between; align-items:center; }
  .asociado-nm { font-size:1rem; font-weight:700; color:${NAVY}; }
  .asociado small { color:#666; font-size:.8rem; display:block; margin-top:.1rem; }

  /* Meta fila */
  .meta { display:grid; grid-template-columns:repeat(3,1fr); padding:.65rem 2rem; background:#f8f9fc; border-bottom:1px solid #e5e7eb; }
  .meta-item { display:flex; flex-direction:column; gap:.15rem; padding:.1rem .5rem; }
  .meta-item:not(:last-child) { border-right:1px solid #e0e4f0; }
  .meta-lbl { font-size:.7rem; color:#888; text-transform:uppercase; letter-spacing:.05em; }
  .meta-val { font-size:.9rem; font-weight:700; color:${NAVY}; }

  /* Cuerpo */
  .body { padding:1.4rem 2rem; }
  .aviso { background:#fff3f3; border-left:3px solid ${RED}; padding:.5rem .8rem; font-size:.8rem; color:${RED}; margin-bottom:1rem; border-radius:0 4px 4px 0; }
  .seccion { margin-bottom:1.1rem; }
  .sec-titulo { font-weight:700; font-size:.75rem; text-transform:uppercase; letter-spacing:.06em; color:${NAVY}; border-bottom:2px solid ${NAVY}; padding-bottom:.3rem; margin-bottom:.4rem; }
  .det { width:100%; border-collapse:collapse; }
  .det td { padding:.32rem .4rem; font-size:.87rem; }
  .det tr:nth-child(even) td { background:#f7f8fc; }
  .lbl { color:#555; width:58%; }
  .val { font-weight:600; text-align:right; font-variant-numeric:tabular-nums; }
  .highlight { color:${NAVY}; }
  .warn { color:${RED}; }
  .pagado { color:#27ae60; }
  .total-row td { font-weight:700; font-size:.95rem; border-top:2px solid ${NAVY}; color:${NAVY}; padding-top:.45rem; }
  .val-r { text-align:right !important; font-variant-numeric:tabular-nums; }

  .footer { text-align:center; font-size:.7rem; color:#aaa; padding:.8rem 2rem 1.2rem; border-top:1px solid #eee; }
  @media print {
    body { background:#fff; font-size:12px; }
    .page { box-shadow:none; margin:0; border-radius:0; max-width:100%; }
    button { display:none !important; }
    @page { size:A4; margin:1cm; }
  }
</style>
</head>
<body>
<div class="page">

  <div class="header">
    <img src="${paraEmail ? 'cid:logo-fonahorro' : 'https://fondo.waplicaciones.co/images/fonahorro-300.png'}" alt="FonAhorro">
    <div class="header-txt">
      <h1>FonAhorro</h1>
      <p>Fondo de Ahorro y Crédito</p>
      <span class="badge">Soporte de pago #${d.id}</span>
    </div>
  </div>

  <div class="asociado">
    <div>
      <div class="asociado-nm">${d.nombres}</div>
      <small>Documento: ${d.documento}</small>
    </div>
    <div style="text-align:right">
      <small style="color:#666">Ejercicio fiscal ${d.anio_fiscal}</small>
    </div>
  </div>

  <div class="meta">
    <div class="meta-item">
      <span class="meta-lbl">Mes / Año</span>
      <span class="meta-val">${MESES[d.mes_aporte - 1]} / ${d.anio_aporte}</span>
    </div>
    <div class="meta-item" style="text-align:center">
      <span class="meta-lbl">Fecha de pago</span>
      <span class="meta-val">${fmtF(d.fecha_recibido)}</span>
    </div>
    <div class="meta-item" style="text-align:right">
      <span class="meta-lbl">Recibido por</span>
      <span class="meta-val" style="font-size:.82rem">${d.nombre_registra}</span>
    </div>
  </div>

  <div class="body">
    ${tieneMulta ? `<div class="aviso">⚠ Este pago incluye multa por mora.</div>` : ''}
    ${seccion('Desglose del pago', desglose)}
    ${seccion('Ahorro acumulado', ahorroRows)}
    ${creditoSection}
  </div>

  ${printBtn}

  <div class="footer">
    Generado el ${new Date().toLocaleDateString('es-CO',{day:'2-digit',month:'long',year:'numeric'})} a las ${new Date().toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'})} — FonAhorro © ${new Date().getFullYear()}
  </div>
</div>
</body>
</html>`;
}

// ── Genera PDF con pdfkit ──────────────────────────────────
function generarPDF(d) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        const doc = new PDFDocument({ size: 'A4', margin: 50, info: {
            Title: `Soporte de pago #${d.id} — ${d.nombres}`,
            Author: 'FonAhorro'
        }});

        doc.on('data',  c => chunks.push(c));
        doc.on('end',   ()  => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const W  = doc.page.width  - 100; // ancho útil
        const pX = 50;                    // margen izq
        const navy  = '#1B2D6B';
        const gold  = '#F5A623';
        const red   = '#c0392b';
        const light = '#eef1f9';

        // ── Cabecera ──
        doc.rect(pX - 50, 0, doc.page.width, 80).fill(navy);
        doc.fillColor('#fff').fontSize(18).font('Helvetica-Bold')
           .text('FonAhorro', pX, 22);
        doc.fontSize(9).font('Helvetica')
           .text('Fondo de Ahorro y Crédito', pX, 44);

        // Badge soporte
        doc.roundedRect(pX, 56, 140, 16, 8).fill(gold);
        doc.fillColor('#fff').fontSize(8).font('Helvetica-Bold')
           .text(`Soporte de pago #${d.id}`, pX + 6, 60);

        // ── Asociado ──
        let y = 95;
        doc.rect(pX - 50, y, doc.page.width, 38).fill(light);
        doc.fillColor(navy).fontSize(12).font('Helvetica-Bold')
           .text(d.nombres, pX, y + 6, { width: W * 0.7 });
        doc.fillColor('#666').fontSize(8).font('Helvetica')
           .text(`Documento: ${d.documento}`, pX, y + 22);
        doc.fillColor('#888').fontSize(8)
           .text(`Ejercicio fiscal ${d.anio_fiscal}`, pX + W - 80, y + 6, { width: 80, align: 'right' });

        // ── Meta (3 columnas) ──
        y += 48;
        const cw = W / 3;
        const metaItems = [
            { lbl: 'MES / AÑO',      val: `${MESES[d.mes_aporte - 1]} / ${d.anio_aporte}` },
            { lbl: 'FECHA DE PAGO',  val: fmtF(d.fecha_recibido) },
            { lbl: 'RECIBIDO POR',   val: d.nombre_registra }
        ];
        doc.rect(pX - 50, y, doc.page.width, 34).fill('#f8f9fc').stroke('#e0e4f0');
        metaItems.forEach((m, i) => {
            const x = pX + i * cw;
            doc.fillColor('#888').fontSize(7).font('Helvetica')
               .text(m.lbl, x, y + 5, { width: cw - 4 });
            doc.fillColor(navy).fontSize(9).font('Helvetica-Bold')
               .text(m.val, x, y + 16, { width: cw - 4 });
            if (i < 2) doc.moveTo(x + cw, y + 4).lineTo(x + cw, y + 30).stroke('#dde1ec');
        });

        // ── Helper: sección ──
        y += 42;
        const secTitulo = (titulo) => {
            doc.fillColor(navy).fontSize(8).font('Helvetica-Bold')
               .text(titulo.toUpperCase(), pX, y, { width: W });
            doc.moveTo(pX, y + 11).lineTo(pX + W, y + 11).lineWidth(1.5).stroke(navy);
            y += 16;
        };

        const fila = (lbl, val, bold = false, color = '#333', alineaDer = false) => {
            doc.fillColor('#555').fontSize(8.5).font('Helvetica')
               .text(lbl, pX, y + 2, { width: W * 0.60 });
            doc.fillColor(bold ? color : '#333')
               .font(bold ? 'Helvetica-Bold' : 'Helvetica')
               .text(val, pX + W * 0.60, y + 2, { width: W * 0.40, align: 'right' });
            y += 16;
        };

        const filaTotal = (lbl, val, color = navy) => {
            doc.moveTo(pX, y).lineTo(pX + W, y).lineWidth(1).stroke(navy);
            y += 4;
            doc.fillColor(color).fontSize(10).font('Helvetica-Bold')
               .text(lbl, pX, y, { width: W * 0.60 });
            doc.fillColor(color).font('Helvetica-Bold')
               .text(val, pX + W * 0.60, y, { width: W * 0.40, align: 'right' });
            y += 18;
        };

        // Aviso multa
        if (d.multa_aporte > 0 || d.multa_credito > 0) {
            doc.rect(pX, y, W, 16).fill('#fff3f3');
            doc.fillColor(red).fontSize(8).font('Helvetica-Bold')
               .text('⚠  Este pago incluye multa por mora.', pX + 4, y + 4, { width: W - 8 });
            y += 22;
        }

        // ── Desglose del pago ──
        secTitulo('Desglose del pago');
        if (d.credito && d.interes_credito > 0) fila('Intereses crédito', fmt(d.interes_credito), true, navy);
        if (d.credito && d.multa_credito > 0)   fila('Multa crédito',     fmt(d.multa_credito),   true, red);
        fila('Aporte mensual',                   fmt(d.aporte));
        if (d.multa_aporte > 0)                 fila('Multa aporte',      fmt(d.multa_aporte),    true, red);
        if (d.credito && d.abono_capital > 0)   fila('Abono a capital',   fmt(d.abono_capital),   true, navy);
        if (d.valor_evento > 0 && d.titulo_evento) fila(`Evento: ${d.titulo_evento}`, fmt(d.valor_evento), true, navy);
        filaTotal('Total recibido', fmt(d.total_recibido));

        // ── Ahorro acumulado ──
        secTitulo('Ahorro acumulado');
        fila('Ahorro base (saldo inicial)',               fmt(d.ahorro_base));
        fila('Aportes año fiscal (antes de este pago)',   fmt(d.ahorro_antes - d.ahorro_base));
        fila('Este aporte',                               fmt(d.aporte));
        filaTotal('Total ahorro acumulado', fmt(d.ahorro_total));

        // ── Crédito ──
        if (d.credito) {
            const c = d.credito;
            secTitulo('Detalle de crédito — año fiscal');
            fila('Línea de crédito',              c.nombre_linea);
            fila('Fecha desembolso',              fmtF(c.fecha_desembolso));
            fila('Monto original',                fmt(c.monto_original));
            fila('Tasa mensual',                  c.tasa + ' %');
            fila('Pagos realizados (año fiscal)', String(c.num_pagos));
            fila('Total intereses pagados',       fmt(c.total_intereses), true, navy);
            if (c.total_multas > 0) fila('Total multas de crédito', fmt(c.total_multas), true, red);
            fila('Total abonos a capital',        fmt(c.total_abonos),    true, navy);
            const lblSaldo = 'Saldo pendiente' + (c.estado === 'pagado' ? ' ✓ Cancelado' : '');
            filaTotal(lblSaldo, fmt(c.saldo_pendiente), c.estado === 'pagado' ? '#27ae60' : navy);
        }

        // ── Footer ──
        const yFoot = doc.page.height - 50;
        doc.moveTo(pX, yFoot).lineTo(pX + W, yFoot).lineWidth(0.5).stroke('#ddd');
        doc.fillColor('#aaa').fontSize(7).font('Helvetica')
           .text(
             `Generado el ${new Date().toLocaleDateString('es-CO',{day:'2-digit',month:'long',year:'numeric'})} a las ${new Date().toLocaleTimeString('es-CO',{hour:'2-digit',minute:'2-digit'})} — FonAhorro © ${new Date().getFullYear()}`,
             pX, yFoot + 6, { width: W, align: 'center' }
           );

        doc.end();
    });
}

// ── GET /aportes/:id/recibo/html ──────────────────────────
exports.html = async (req, res) => {
    try {
        const datos = await getDatosRecibo(req.params.id);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(generarHtml(datos, false));
    } catch (e) {
        res.status(404).send(`<p style="font-family:sans-serif;padding:2rem;color:red">${e.message}</p>`);
    }
};

// ── GET /aportes/:id/recibo/pdf ───────────────────────────
// Accesible por admin o por el propio asociado del aporte
exports.pdf = async (req, res) => {
    try {
        const datos = await getDatosRecibo(req.params.id);
        // Verificar propiedad si no es admin
        if (req.user.rol !== 'admin' && req.user.id !== datos.id_asociado) {
            return res.status(403).json({ error: 'Sin permiso para este aporte.' });
        }
        const mesNom   = MESES[datos.mes_aporte - 1] || `Mes${datos.mes_aporte}`;
        const filename = `soporte_${mesNom}_${datos.anio_aporte}_${datos.documento}.pdf`
            .replace(/\s+/g, '_');
        const buffer   = await generarPDF(datos);
        res.setHeader('Content-Type',        'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Length',      buffer.length);
        res.send(buffer);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

// ── POST /aportes/:id/recibo/enviar ──────────────────────
exports.enviar = async (req, res) => {
    try {
        const datos = await getDatosRecibo(req.params.id);
        if (!datos.correo) return res.status(400).json({ error: 'El asociado no tiene correo registrado.' });

        const mesNom   = MESES[datos.mes_aporte - 1] || `Mes ${datos.mes_aporte}`;
        const filename = `soporte_${mesNom}_${datos.anio_aporte}_${datos.documento}.pdf`.replace(/\s+/g,'_');
        const asunto   = `FonAhorro — Soporte de pago ${mesNom} ${datos.anio_aporte}`;
        const htmlBody = generarHtml(datos, true);
        const pdfBuf   = await generarPDF(datos);

        if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
            console.warn(`[CORREO] Simulando envío de recibo #${datos.id} a ${datos.correo}`);
            return res.json({ simulado: true, destinatario: datos.correo, asunto });
        }

        const transporte = nodemailer.createTransport({
            host: process.env.MAIL_HOST,
            port: parseInt(process.env.MAIL_PORT) || 587,
            secure: false,
            auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
            tls: { rejectUnauthorized: false }
        });

        const attachments = [
            {
                filename,
                content:     pdfBuf,
                contentType: 'application/pdf'
            }
        ];

        // Logo embebido como CID para que aparezca sin necesidad de descarga
        if (fs.existsSync(LOGO_PATH)) {
            attachments.push({
                filename:    'fonahorro-logo.png',
                path:        LOGO_PATH,
                cid:         'logo-fonahorro',
                contentDisposition: 'inline'
            });
        }

        const info = await transporte.sendMail({
            from:    process.env.MAIL_FROM || process.env.MAIL_USER,
            to:      datos.correo,
            subject: asunto,
            html:    htmlBody,
            attachments
        });

        res.json({ mensaje: `Soporte enviado a ${datos.correo}`, messageId: info.messageId });
    } catch (e) {
        res.status(500).json({ error: `Error al enviar: ${e.message}` });
    }
};
