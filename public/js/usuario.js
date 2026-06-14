const Usuario = (() => {

  async function cargarResumen() {
    const id = Auth.getUser().id;
    try {
      const d = await api(`/reportes/resumen-usuario/${id}`);

      document.getElementById('res-mensual').textContent  = fmt(d.ahorro?.valor_ahorro_mensual);
      document.getElementById('res-aportes').textContent  = d.estadisticas?.total_aportes || 0;

      if (d.credito_activo) {
        document.getElementById('res-credito').innerHTML =
          `${fmt(d.credito_activo.monto)}<br><small style="font-size:.7rem;color:var(--gray-400)">${d.credito_activo.nombre_linea}</small>`;
      } else {
        document.getElementById('res-credito').textContent = 'Sin crédito';
      }

      // Bloque de ahorro año fiscal
      const af = d.ahorro_fiscal || {};
      document.getElementById('res-ahorro-base').textContent   = fmt(af.ahorro_base);
      document.getElementById('res-ahorro-fiscal').textContent = fmt(af.aportes_fiscal);
      document.getElementById('res-ahorro-total').textContent  = fmt(af.ahorro_a_fecha);

      // Bloque de rendimientos
      const g = d.ganancia     || {};
      const p = d.participacion || {};
      document.getElementById('res-ganancia-total').textContent = fmt(g.total);
      document.getElementById('res-ganancia-detalle').innerHTML = [
        g.total_intereses      > 0 ? `Intereses: <strong>${fmt(g.total_intereses)}</strong>`           : '',
        g.total_multas_credito > 0 ? `Multas crédito: <strong>${fmt(g.total_multas_credito)}</strong>` : '',
        g.total_multas_aporte  > 0 ? `Multas aporte: <strong>${fmt(g.total_multas_aporte)}</strong>`   : '',
        g.total_eventos        > 0 ? `Eventos: <strong>${fmt(g.total_eventos)}</strong>`               : ''
      ].filter(Boolean).join('<br>');
      document.getElementById('res-pct-participacion').textContent = (p.porcentaje || 0).toFixed(4) + '%';
      document.getElementById('res-valor-ganado').textContent      = fmt(p.valor_ganado);
    } catch (e) { console.error('Resumen:', e.message); }
  }

  function _descargarReciboUsuario(idAporte) {
    const token = localStorage.getItem('fondo_token');
    const a = document.createElement('a');
    a.href = `${CONFIG.BASE_URL}/aportes/${idAporte}/recibo/pdf?token=${encodeURIComponent(token)}`;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function cargarMisAportes() {
    const id    = Auth.getUser().id;
    const tbody = document.querySelector('#tabla-mis-aportes tbody');
    const cols  = 9;
    tbody.innerHTML = `<tr><td colspan="${cols}">Cargando...</td></tr>`;
    try {
      const rows = await api(`/aportes/usuario/${id}`);
      if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${cols}">Aún no tiene aportes registrados.</td></tr>`;
        return;
      }
      tbody.innerHTML = rows.map(a => {
        const valorEv = Number(a.valor_evento || 0);
        const total   = Number(a.aporte) + Number(a.interes_credito || 0) + Number(a.abono_credito)
                      + Number(a.valor_multa_aporte) + Number(a.valor_multa_credito) + valorEv;
        return `<tr>
          <td>${a.mes_aporte}/${a.anio_aporte}</td>
          <td class="td-r">${fmt(a.aporte)}</td>
          <td class="td-r">${fmt(a.abono_credito)}</td>
          <td class="td-r">${Number(a.valor_multa_aporte) > 0 ? `<span style="color:var(--red)">${fmt(a.valor_multa_aporte)}</span>` : '—'}</td>
          <td class="td-r">${Number(a.valor_multa_credito) > 0 ? `<span style="color:var(--red)">${fmt(a.valor_multa_credito)}</span>` : '—'}</td>
          <td class="td-r">${valorEv > 0 ? `<span title="${a.titulo_evento || ''}" style="color:var(--gold-dark)">${fmt(valorEv)}</span>` : '—'}</td>
          <td class="td-r"><strong>${fmt(total)}</strong></td>
          <td>${fmtFecha(a.fecha_recibido)}</td>
          <td><button class="btn-icon" title="Descargar soporte PDF" onclick="Usuario.descargarRecibo(${a.id})">&#128196;</button></td>
        </tr>`;
      }).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="${cols}">${e.message}</td></tr>`; }
  }

  function _creditoCardHtml(cred, anioFiscal) {
    const meses = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

    const pagosHtml = cred.pagos_fiscal.length === 0
      ? `<p style="color:var(--gray-400);font-size:.85rem;padding:.5rem 0">Sin pagos en el año fiscal ${anioFiscal}</p>`
      : `<div class="table-wrap" style="margin-top:.75rem">
          <table>
            <thead>
              <tr>
                <th>Mes/Año</th>
                <th>Fecha pago</th>
                <th class="th-r">Abono capital</th>
                <th class="th-r">Interés</th>
                <th class="th-r">Multa</th>
                <th class="th-r">Total pagado</th>
                <th>Recibido por</th>
              </tr>
            </thead>
            <tbody>
              ${cred.pagos_fiscal.map(p => `
                <tr>
                  <td>${meses[(p.mes_aporte || 1) - 1]} / ${p.anio_aporte}</td>
                  <td>${fmtFecha(p.fecha_recibido)}</td>
                  <td class="td-r">${fmt(p.abono_credito)}</td>
                  <td class="td-r">${Number(p.interes_credito) > 0 ? fmt(p.interes_credito) : '—'}</td>
                  <td class="td-r">${Number(p.valor_multa_credito) > 0 ? `<span style="color:var(--red)">${fmt(p.valor_multa_credito)}</span>` : '—'}</td>
                  <td class="td-r"><strong>${fmt(p.total_pago)}</strong></td>
                  <td>${p.receptor || '—'}</td>
                </tr>`).join('')}
            </tbody>
            <tfoot>
              <tr style="font-weight:600;border-top:2px solid var(--gray-200)">
                <td colspan="2">Total año fiscal ${anioFiscal}</td>
                <td class="td-r">${fmt(cred.total_abono_fiscal)}</td>
                <td class="td-r">${cred.total_interes_fiscal > 0 ? fmt(cred.total_interes_fiscal) : '—'}</td>
                <td class="td-r">${cred.total_multa_fiscal > 0 ? fmt(cred.total_multa_fiscal) : '—'}</td>
                <td class="td-r">${fmt(cred.total_fiscal)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>`;

    return `<div class="credito-card">
      <div class="credito-card-header">
        <div class="credito-card-titulo">
          <span class="credito-linea">${cred.nombre_linea}</span>
          ${badgeEstado(cred.estado)}
        </div>
        <div class="credito-card-meta">
          <span><strong>Monto:</strong> ${fmt(cred.monto)}</span>
          <span><strong>Desembolso:</strong> ${fmtFecha(cred.fecha_desembolso)}</span>
          <span><strong>Plazo:</strong> ${cred.plazo ? cred.plazo + ' meses' : 'Pago libre'}</span>
          <span><strong>Interés:</strong> ${cred.interes}% mensual</span>
        </div>
      </div>
      <div class="credito-card-pagos">
        <h4 style="margin:0 0 .25rem;font-size:.85rem;color:var(--gray-500);text-transform:uppercase;letter-spacing:.05em">
          Pagos año fiscal ${anioFiscal}
        </h4>
        ${pagosHtml}
      </div>
    </div>`;
  }

  async function cargarMiCredito() {
    const id   = Auth.getUser().id;
    const cont = document.getElementById('mi-credito-content');
    try {
      const data = await api(`/creditos/usuario/${id}/con-pagos`);
      const { creditos, anio_fiscal } = data;

      if (!creditos || creditos.length === 0) {
        cont.innerHTML = '<p class="no-credito">No tiene créditos registrados.</p>';
        return;
      }

      cont.innerHTML = creditos.map(c => _creditoCardHtml(c, anio_fiscal)).join('');
    } catch (e) { cont.innerHTML = `<p style="color:var(--red)">${e.message}</p>`; }
  }

  const MESES_U = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                   'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

  async function cargarMisEventos() {
    const id    = Auth.getUser().id;
    const tbody = document.querySelector('#tabla-mis-eventos tbody');
    const cols  = 8;
    tbody.innerHTML = `<tr><td colspan="${cols}">Cargando...</td></tr>`;
    try {
      const rows = await api(`/eventos/usuario/${id}`);
      if (rows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="${cols}">No tiene participaciones en eventos.</td></tr>`;
        return;
      }
      tbody.innerHTML = rows.map(r => `<tr>
        <td>${r.titulo}</td>
        <td>${fmtFecha(r.fecha)}</td>
        <td>${MESES_U[(r.mes_corte||1)-1]} ${r.anio_corte}</td>
        <td class="td-r">${r.cupos_base}</td>
        <td class="td-r">${r.cupos}</td>
        <td class="td-r"><strong>${fmt(r.valor_total)}</strong></td>
        <td>${r.estado_pago === 'pagado'
          ? '<span class="badge badge-green">Pagado</span>'
          : '<span class="badge badge-gray">Pendiente</span>'}</td>
        <td>${r.fecha_pago ? fmtFecha(r.fecha_pago) : '—'}</td>
      </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="${cols}">${e.message}</td></tr>`; }
  }

  return { cargarResumen, cargarMisAportes, cargarMiCredito, cargarMisEventos, descargarRecibo: _descargarReciboUsuario };
})();
