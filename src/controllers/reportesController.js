const db      = require('../config/db');
const ExcelJS = require('exceljs');

exports.resumenUsuario = async (req, res) => {
    const { id } = req.params;
    if (req.user.rol !== 'admin' && req.user.id !== parseInt(id)) {
        return res.status(403).json({ error: 'Sin permiso.' });
    }
    try {
        const [usuario] = await db.query(
            'SELECT id, nombres, documento, correo FROM usuarios WHERE id = ?', [id]
        );
        if (usuario.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });

        const [ahorro] = await db.query(
            'SELECT * FROM parametros_ahorro WHERE id_usuario = ?', [id]
        );

        const [creditoActivo] = await db.query(
            "SELECT c.*, l.nombre_linea, l.interes FROM creditos c INNER JOIN lineas_credito l ON l.id = c.id_linea WHERE c.id_asociado = ? AND c.estado = 'activo' LIMIT 1",
            [id]
        );

        const [totalAportes] = await db.query(
            'SELECT COUNT(*) as total_aportes, SUM(aporte) as suma_aportes, SUM(valor_multa_aporte + valor_multa_credito) as total_multas FROM aportes WHERE id_asociado = ?',
            [id]
        );

        // Aportes del año fiscal activo
        const [paramActivo] = await db.query("SELECT id, anio_fiscal FROM parametros WHERE estado = 'activo' LIMIT 1");
        let aportesFiscal = 0;
        let ganancia = { total_intereses: 0, total_multas_credito: 0, total_multas_aporte: 0, total_eventos: 0, total: 0 };
        let participacion = { total_ahorro_fondo: 0, porcentaje: 0, valor_ganado: 0 };

        if (paramActivo.length) {
            const param = paramActivo[0];

            const [af] = await db.query(
                'SELECT COALESCE(SUM(aporte), 0) AS total FROM aportes WHERE id_asociado = ? AND id_parametros = ?',
                [id, param.id]
            );
            aportesFiscal = parseFloat(af[0].total);

            // Ganancia total del fondo en el año fiscal activo
            const [[totFondo]] = await db.query(
                `SELECT COALESCE(SUM(interes_credito),    0) AS total_intereses,
                        COALESCE(SUM(valor_multa_credito), 0) AS total_multas_credito,
                        COALESCE(SUM(valor_multa_aporte),  0) AS total_multas_aporte
                   FROM aportes WHERE id_parametros = ?`, [param.id]
            );
            const [[{ ganancia_eventos }]] = await db.query(
                `SELECT COALESCE(SUM(total_ganancia), 0) AS ganancia_eventos FROM eventos WHERE anio_corte = ?`,
                [param.anio_fiscal]
            );

            const ti = parseFloat(totFondo.total_intereses);
            const mc = parseFloat(totFondo.total_multas_credito);
            const ma = parseFloat(totFondo.total_multas_aporte);
            const ev = parseFloat(ganancia_eventos);
            const totalGanancia = Math.round((ti + mc + ma + ev) * 100) / 100;

            ganancia = { total_intereses: ti, total_multas_credito: mc, total_multas_aporte: ma, total_eventos: ev, total: totalGanancia };

            // Total ahorro de todos los asociados (misma lógica que distribución)
            const [todosAhorros] = await db.query(
                `SELECT COALESCE(pa.ahorro_base, 0) + COALESCE(SUM(a.aporte), 0) AS ahorro_total
                   FROM usuarios u
                   LEFT JOIN parametros_ahorro pa ON pa.id_usuario = u.id
                   LEFT JOIN aportes a ON a.id_asociado = u.id AND a.id_parametros = ?
                  WHERE u.activo = 1
                    AND (pa.id IS NOT NULL OR EXISTS (SELECT 1 FROM aportes ax WHERE ax.id_asociado = u.id))
                  GROUP BY u.id, pa.ahorro_base`, [param.id]
            );

            const totalAhorroFondo = todosAhorros.reduce((s, r) => s + parseFloat(r.ahorro_total || 0), 0);
            const pa2 = ahorro[0] || {};
            const ahorroUsuario = parseFloat(pa2.ahorro_base || 0) + aportesFiscal;
            const pct = totalAhorroFondo > 0 ? ahorroUsuario / totalAhorroFondo * 100 : 0;
            const valorGanado = totalAhorroFondo > 0 ? ahorroUsuario / totalAhorroFondo * totalGanancia : 0;

            participacion = {
                total_ahorro_fondo: Math.round(totalAhorroFondo * 100) / 100,
                porcentaje:         Math.round(pct       * 10000) / 10000,
                valor_ganado:       Math.round(valorGanado * 100) / 100
            };
        }

        const pa = ahorro[0] || {};
        const ahorroBase    = parseFloat(pa.ahorro_base || 0);
        const ahorroAFecha  = Math.round((ahorroBase + aportesFiscal) * 100) / 100;

        res.json({
            usuario:        usuario[0],
            ahorro:         pa || null,
            credito_activo: creditoActivo[0] || null,
            estadisticas:   totalAportes[0],
            ahorro_fiscal: {
                ahorro_base:     ahorroBase,
                aportes_fiscal:  aportesFiscal,
                ahorro_a_fecha:  ahorroAFecha
            },
            ganancia,
            participacion
        });
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.estadoMes = async (req, res) => {
    const { anio, mes } = req.params;
    try {
        const [pagaron] = await db.query(
            `SELECT u.id, u.nombres, u.documento, a.aporte, a.abono_credito,
                    a.valor_multa_aporte, a.valor_multa_credito, a.fecha_recibido
             FROM aportes a
             INNER JOIN usuarios u ON u.id = a.id_asociado
             WHERE a.mes_aporte = ? AND a.anio_aporte = ?
             ORDER BY u.nombres`,
            [mes, anio]
        );

        const [noPagaron] = await db.query(
            `SELECT u.id, u.nombres, u.documento, pa.valor_ahorro_mensual
             FROM usuarios u
             INNER JOIN parametros_ahorro pa ON pa.id_usuario = u.id
             WHERE u.activo = 1
               AND u.id NOT IN (
                   SELECT id_asociado FROM aportes WHERE mes_aporte = ? AND anio_aporte = ?
               )
             ORDER BY u.nombres`,
            [mes, anio]
        );

        res.json({
            mes: parseInt(mes),
            anio: parseInt(anio),
            pagaron: { total: pagaron.length, registros: pagaron },
            pendientes: { total: noPagaron.length, registros: noPagaron }
        });
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.aportesAnuales = async (req, res) => {
    const { anio } = req.params;
    try {
        const [rows] = await db.query(
            `SELECT u.nombres, u.documento,
                    SUM(a.aporte) as total_aporte,
                    SUM(a.abono_credito) as total_abono,
                    SUM(a.valor_multa_aporte + a.valor_multa_credito) as total_multas,
                    COUNT(*) as meses_pagados
             FROM aportes a
             INNER JOIN usuarios u ON u.id = a.id_asociado
             WHERE a.anio_aporte = ?
             GROUP BY a.id_asociado, u.nombres, u.documento
             ORDER BY u.nombres`,
            [anio]
        );
        res.json({ anio: parseInt(anio), registros: rows });
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

exports.saldoFondo = async (req, res) => {
    try {
        const [totalAhorros] = await db.query(
            'SELECT SUM(total_ahorrado) as total_ahorros, COUNT(*) as total_asociados FROM parametros_ahorro'
        );
        const [totalCreditos] = await db.query(
            "SELECT COUNT(*) as creditos_activos, SUM(monto) as monto_prestado FROM creditos WHERE estado = 'activo'"
        );
        const [totalMultas] = await db.query(
            'SELECT SUM(valor_multa_aporte + valor_multa_credito) as total_multas FROM aportes'
        );
        const [param] = await db.query("SELECT * FROM parametros WHERE estado = 'activo' LIMIT 1");

        res.json({
            parametro_activo: param[0] || null,
            total_ahorros: totalAhorros[0].total_ahorros || 0,
            total_asociados: totalAhorros[0].total_asociados || 0,
            creditos_activos: totalCreditos[0].creditos_activos || 0,
            monto_prestado: totalCreditos[0].monto_prestado || 0,
            total_multas_recaudadas: totalMultas[0].total_multas || 0
        });
    } catch (error) {
        res.status(500).json({ error: `Error: ${error.message}` });
    }
};

// ── Helpers compartidos por los dos endpoints de distribución ──────────────

async function _calcularDistribucion(idParam) {
    const [[param]] = await db.query(
        'SELECT id, anio_fiscal, monto_cupo, administracion FROM parametros WHERE id = ?', [idParam]
    );

    // Intereses, multas de crédito, multas de aporte y aportes del ejercicio
    const [[totales]] = await db.query(
        `SELECT COALESCE(SUM(interes_credito),    0) AS total_intereses,
                COALESCE(SUM(valor_multa_credito), 0) AS total_multas_credito,
                COALESCE(SUM(valor_multa_aporte),  0) AS total_multas_aporte,
                COALESCE(SUM(aporte),              0) AS total_aportes_fiscal
           FROM aportes WHERE id_parametros = ?`, [idParam]
    );

    // Eventos del año fiscal: recaudado bruto, costo y ganancia neta
    const [[evt]] = await db.query(
        `SELECT COALESCE(SUM(total_recaudado), 0) AS total_recaudado_eventos,
                COALESCE(SUM(valor_costo),     0) AS total_costo_eventos,
                COALESCE(SUM(total_ganancia),  0) AS ganancia_eventos
           FROM eventos WHERE anio_corte = ?`, [param.anio_fiscal]
    );

    const total_intereses          = parseFloat(totales.total_intereses);
    const total_multas_credito     = parseFloat(totales.total_multas_credito);
    const total_multas_aporte      = parseFloat(totales.total_multas_aporte);
    const total_aportes_fiscal     = parseFloat(totales.total_aportes_fiscal);
    const total_eventos            = parseFloat(evt.ganancia_eventos);
    const total_recaudado_eventos  = parseFloat(evt.total_recaudado_eventos);
    const total_costo_eventos      = parseFloat(evt.total_costo_eventos);
    const totalDistribuir          = total_intereses + total_multas_credito + total_multas_aporte + total_eventos;

    // Todos los usuarios activos que sean asociados (tienen parametros_ahorro o algún aporte)
    // El rol de sistema no determina la participación en el fondo
    const [rows] = await db.query(
        `SELECT u.id, u.nombres, u.documento,
                COALESCE(pa.ahorro_base, 0)                                AS ahorro_base,
                COALESCE(SUM(a.aporte), 0)                                 AS aportes_fiscal,
                COALESCE(pa.ahorro_base, 0) + COALESCE(SUM(a.aporte), 0)  AS ahorro_total
           FROM usuarios u
           LEFT  JOIN parametros_ahorro pa ON pa.id_usuario = u.id
           LEFT  JOIN aportes a ON a.id_asociado = u.id AND a.id_parametros = ?
          WHERE u.activo = 1
            AND (
                pa.id IS NOT NULL
                OR EXISTS (SELECT 1 FROM aportes ax WHERE ax.id_asociado = u.id)
            )
          GROUP BY u.id, u.nombres, u.documento, pa.ahorro_base
          ORDER BY u.nombres`,
        [idParam]
    );

    const totalAhorro = rows.reduce((s, r) => s + parseFloat(r.ahorro_total), 0);

    // Administración = (aportes del ejercicio / monto_cupo) * tarifa_administracion
    const monto_cupo     = parseFloat(param.monto_cupo)     || 0;
    const tarifa_admin   = parseFloat(param.administracion) || 0;
    const total_administracion = monto_cupo > 0
        ? Math.round((total_aportes_fiscal / monto_cupo) * tarifa_admin * 100) / 100
        : 0;
    const total_neto = Math.round((totalDistribuir - total_administracion) * 100) / 100;

    const registros = rows.map(r => {
        const ahorro       = parseFloat(r.ahorro_total);
        const porcentaje   = totalAhorro > 0 ? ahorro / totalAhorro * 100          : 0;
        const distribucion = totalAhorro > 0 ? ahorro / totalAhorro * totalDistribuir : 0;
        return {
            id:              r.id,
            nombres:         r.nombres,
            documento:       r.documento,
            ahorro_base:     parseFloat(r.ahorro_base),
            aportes_fiscal:  parseFloat(r.aportes_fiscal),
            ahorro_total:    ahorro,
            porcentaje:      Math.round(porcentaje   * 10000) / 10000,
            distribucion:    Math.round(distribucion * 100)   / 100
        };
    });

    return {
        anio_fiscal:            param.anio_fiscal,
        total_intereses,
        total_multas_credito,
        total_multas_aporte,
        total_eventos,
        total_recaudado_eventos,
        total_costo_eventos,
        total_administracion,
        total_neto,
        total_distribuir:       Math.round(totalDistribuir * 100) / 100,
        total_ahorro:           totalAhorro,
        registros
    };
}

exports.distribucionIntereses = async (req, res) => {
    try {
        // Usa el año fiscal del query param si viene, si no el activo
        let paramId;
        if (req.query.id_parametros) {
            paramId = parseInt(req.query.id_parametros);
        } else {
            const [[p]] = await db.query("SELECT id FROM parametros WHERE estado = 'activo' LIMIT 1");
            if (!p) return res.status(400).json({ error: 'No hay parámetros activos.' });
            paramId = p.id;
        }
        const data = await _calcularDistribucion(paramId);
        res.json(data);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.distribucionInteresesXls = async (req, res) => {
    try {
        let paramId;
        if (req.query.id_parametros) {
            paramId = parseInt(req.query.id_parametros);
        } else {
            const [[p]] = await db.query("SELECT id FROM parametros WHERE estado = 'activo' LIMIT 1");
            if (!p) return res.status(400).json({ error: 'No hay parámetros activos.' });
            paramId = p.id;
        }
        const {
            anio_fiscal, total_intereses, total_multas_credito, total_multas_aporte,
            total_eventos, total_distribuir, total_ahorro, registros
        } = await _calcularDistribucion(paramId);

        const wb = new ExcelJS.Workbook();
        wb.creator = 'FonAhorro';
        const ws = wb.addWorksheet(`Distribución ${anio_fiscal}`);

        // Título
        ws.mergeCells('A1:G1');
        ws.getCell('A1').value = `Distribución de Rendimientos — Año Fiscal ${anio_fiscal}`;
        ws.getCell('A1').font  = { bold: true, size: 13 };
        ws.getCell('A1').alignment = { horizontal: 'center' };

        // Desglose del total a distribuir
        const ref = [
            ['Intereses cobrados:',          total_intereses],
            ['Multas de crédito:',           total_multas_credito],
            ['Multas de aporte:',            total_multas_aporte],
            ['Ganancia neta de eventos:',    total_eventos],
            ['TOTAL A DISTRIBUIR:',          total_distribuir],
            ['Total ahorro base:',           total_ahorro],
        ];
        ref.forEach(([label, val], i) => {
            const row = i + 3;
            ws.getCell(`A${row}`).value  = label;
            ws.getCell(`B${row}`).value  = val;
            ws.getCell(`B${row}`).numFmt = '"$"#,##0.00';
            ws.getCell(`A${row}`).font   = { bold: i === 4 };
            ws.getCell(`B${row}`).font   = { bold: i === 4 };
        });

        // Encabezados
        const HDR_ROW = 11;
        const hdrs = ['Nombres', 'Documento', 'Saldo base', 'Aportes año fiscal', 'Ahorro total', '% Participación', 'Valor a distribuir'];
        const hdrRow = ws.getRow(HDR_ROW);
        hdrs.forEach((h, i) => {
            const cell = hdrRow.getCell(i + 1);
            cell.value = h;
            cell.font  = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
            cell.alignment = { horizontal: i >= 2 ? 'right' : 'left' };
        });

        // Datos
        registros.forEach((r, idx) => {
            const row = ws.getRow(HDR_ROW + 1 + idx);
            row.getCell(1).value = r.nombres;
            row.getCell(2).value = r.documento;
            row.getCell(3).value = r.ahorro_base;      row.getCell(3).numFmt = '"$"#,##0.00';
            row.getCell(4).value = r.aportes_fiscal;   row.getCell(4).numFmt = '"$"#,##0.00';
            row.getCell(5).value = r.ahorro_total;     row.getCell(5).numFmt = '"$"#,##0.00';
            row.getCell(6).value = r.porcentaje / 100; row.getCell(6).numFmt = '0.0000%';
            row.getCell(7).value = r.distribucion;     row.getCell(7).numFmt = '"$"#,##0.00';
            if (idx % 2 === 1) {
                for (let c = 1; c <= 7; c++) {
                    row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F4F8' } };
                }
            }
            for (let c = 3; c <= 7; c++) {
                row.getCell(c).alignment = { horizontal: 'right' };
            }
        });

        // Fila totales
        const totRow = ws.getRow(HDR_ROW + 1 + registros.length);
        totRow.getCell(1).value = 'TOTAL';
        totRow.getCell(5).value = total_ahorro;    totRow.getCell(5).numFmt = '"$"#,##0.00';
        totRow.getCell(6).value = 1;               totRow.getCell(6).numFmt = '0.0000%';
        totRow.getCell(7).value = total_distribuir; totRow.getCell(7).numFmt = '"$"#,##0.00';
        for (let c = 1; c <= 7; c++) {
            totRow.getCell(c).font = { bold: true };
            totRow.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
        }

        // Ancho de columnas
        ws.columns = [
            { width: 32 }, { width: 16 }, { width: 16 }, { width: 18 }, { width: 16 }, { width: 16 }, { width: 20 }
        ];

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="distribucion-intereses-${anio_fiscal}.xlsx"`);
        await wb.xlsx.write(res);
        res.end();
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
