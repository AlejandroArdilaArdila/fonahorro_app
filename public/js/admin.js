const Admin = (() => {

  // ── DASHBOARD ──────────────────────────────────────────
  async function cargarDashboard() {
    try {
      const saldo = await api('/reportes/saldo-fondo');
      document.getElementById('stat-ahorros').textContent   = fmt(saldo.total_ahorros);
      document.getElementById('stat-asociados').textContent = saldo.total_asociados;
      document.getElementById('stat-creditos').textContent  = saldo.creditos_activos;
      document.getElementById('stat-prestado').textContent  = fmt(saldo.monto_prestado);
      document.getElementById('stat-multas').textContent    = fmt(saldo.total_multas_recaudadas);
      document.getElementById('stat-anio').textContent      = saldo.parametro_activo?.anio_fiscal || '—';

      // Pendientes del mes actual
      const hoy = new Date();
      const pend = await api(`/aportes/pendientes?mes=${hoy.getMonth()+1}&anio=${hoy.getFullYear()}`);
      const cont = document.getElementById('pendientes-mes');
      if (pend.length === 0) {
        cont.innerHTML = '<p style="color:var(--green);font-size:.85rem">Todos los asociados han pagado este mes.</p>';
      } else {
        cont.innerHTML = pend.map(p =>
          `<div class="pendiente-row"><strong>${p.nombres}</strong><span>${p.documento}</span><span>Cuota: ${fmt(p.valor_ahorro_mensual)}</span></div>`
        ).join('');
      }
    } catch (e) { console.error('Dashboard:', e.message); }
  }

  // ── USUARIOS ──────────────────────────────────────────
  async function cargarUsuarios() {
    const tbody = document.querySelector('#tabla-usuarios tbody');
    tbody.innerHTML = '<tr><td colspan="8">Cargando...</td></tr>';
    try {
      const rows = await api('/usuarios');
      tbody.innerHTML = rows.map(u => `
        <tr>
          <td>${u.nombres}</td>
          <td>${u.documento}</td>
          <td>${u.correo || '—'}</td>
          <td>${u.telefono || '—'}</td>
          <td>${u.rol === 'admin' ? badge('Admin','navy') : badge('Usuario','gray')}</td>
          <td>${u.activo ? badge('Activo','green') : badge('Inactivo','red')}</td>
          <td>${u.correo
            ? `<button class="btn-icon" onclick="Admin.enviarAcceso(${u.id},'${u.correo}')" title="Enviar link de acceso">&#9993;</button>`
            : '<span style="color:var(--gray-400);font-size:.75rem">Sin correo</span>'}</td>
          <td style="white-space:nowrap">
            <button class="btn-icon" onclick="Admin.editarUsuario(${u.id})" title="Editar">&#9998;</button>
            <button class="btn-icon" onclick="Admin.resetearPassword(${u.id},'${u.nombres.replace(/'/g,"\\\'")}')" title="Resetear contraseña">&#128273;</button>
          </td>
        </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="8">${e.message}</td></tr>`; }
  }

  function resetearPassword(id, nombre) {
    abrirModal(
      `Resetear contraseña — ${nombre}`,
      `<div class="modal-field">
         <label>Nueva contraseña *</label>
         <input id="rp-nueva" type="password" placeholder="Mínimo 6 caracteres" autocomplete="new-password" />
       </div>
       <div class="modal-field" style="margin-top:.6rem">
         <label>Confirmar contraseña *</label>
         <input id="rp-confirma" type="password" placeholder="Repite la contraseña" autocomplete="new-password" />
       </div>`,
      async () => {
        const nueva    = document.getElementById('rp-nueva').value;
        const confirma = document.getElementById('rp-confirma').value;
        if (!nueva || nueva.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres.');
        if (nueva !== confirma)         throw new Error('Las contraseñas no coinciden.');
        await api(`/usuarios/${id}/reset-password`, { method: 'PUT', body: JSON.stringify({ password_nueva: nueva }) });
        mostrarToast('Contraseña restablecida correctamente.', 'ok');
      }
    );
  }

  async function enviarAcceso(id, correo) {
    abrirModal(
      'Enviar link de acceso',
      `<p style="font-size:.9rem;color:var(--gray-600);line-height:1.7">
         Se enviará un correo de bienvenida con el enlace para crear contraseña a:<br>
         <strong style="color:var(--navy);font-size:.98rem">${correo}</strong>
       </p>
       <p style="font-size:.8rem;color:var(--gray-400);margin-top:.9rem">
         Los enlaces de acceso anteriores quedarán invalidados automáticamente.
       </p>`,
      async () => {
        const btn = document.getElementById('modal-confirm');
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> Enviando...';
        try {
          const r = await api(`/usuarios/${id}/enviar-acceso`, { method: 'POST' });
          mostrarToast(r.mensaje, 'ok');
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Enviar correo';
          throw e;
        }
      }
    );
    document.getElementById('modal-confirm').textContent = 'Enviar correo';
  }

  function formularioUsuario(u = {}) {
    return `
      <div class="modal-field"><label>Nombres *</label><input id="f-nombres" value="${u.nombres||''}" /></div>
      <div class="modal-row">
        <div class="modal-field"><label>Documento *</label><input id="f-doc" value="${u.documento||''}" ${u.id?'disabled':''} /></div>
        <div class="modal-field"><label>Teléfono</label><input id="f-tel" value="${u.telefono||''}" /></div>
      </div>
      <div class="modal-field"><label>Correo</label><input id="f-correo" type="email" value="${u.correo||''}" /></div>
      <div class="modal-row">
        <div class="modal-field"><label>Rol</label>
          <select id="f-rol">
            <option value="usuario" ${u.rol!=='admin'?'selected':''}>Usuario</option>
            <option value="admin"   ${u.rol==='admin' ?'selected':''}>Admin</option>
          </select>
        </div>
        ${u.id ? `<div class="modal-field"><label>Estado</label>
          <select id="f-activo">
            <option value="1" ${u.activo?'selected':''}>Activo</option>
            <option value="0" ${!u.activo?'selected':''}>Inactivo</option>
          </select></div>` : `<div class="modal-field"><label>Contraseña *</label><input id="f-pass" type="password" /></div>`}
      </div>`;
  }

  document.getElementById('btn-nuevo-usuario').addEventListener('click', () => {
    abrirModal('Nuevo usuario', formularioUsuario(), async () => {
      await api('/usuarios', { method: 'POST', body: JSON.stringify({
        nombres:  document.getElementById('f-nombres').value,
        documento:document.getElementById('f-doc').value,
        correo:   document.getElementById('f-correo').value,
        telefono: document.getElementById('f-tel').value,
        rol:      document.getElementById('f-rol').value,
        password: document.getElementById('f-pass').value
      })});
      cargarUsuarios();
    });
  });

  async function editarUsuario(id) {
    const u = await api(`/usuarios/${id}`);
    abrirModal('Editar usuario', formularioUsuario(u), async () => {
      await api(`/usuarios/${id}`, { method: 'PUT', body: JSON.stringify({
        nombres:  document.getElementById('f-nombres').value,
        correo:   document.getElementById('f-correo').value,
        telefono: document.getElementById('f-tel').value,
        rol:      document.getElementById('f-rol').value,
        activo:   document.getElementById('f-activo').value === '1'
      })});
      cargarUsuarios();
    });
  }

  // ── PARÁMETROS ────────────────────────────────────────
  async function cargarParametros() {
    const tbody = document.querySelector('#tabla-parametros tbody');
    tbody.innerHTML = '<tr><td colspan="9">Cargando...</td></tr>';
    try {
      const rows = await api('/parametros');
      tbody.innerHTML = rows.map(p => `
        <tr>
          <td><strong>${p.anio_fiscal}</strong></td>
          <td>${fmt(p.monto_cupo)}</td>
          <td>${fmt(p.valor_multa_aporte)}</td>
          <td>${fmt(p.valor_multa_credito)}</td>
          <td>${fmt(p.administracion)}</td>
          <td>${p.dia_pago}</td>
          <td>${p.mes_inicio}</td>
          <td>${badgeEstado(p.estado)}</td>
          <td style="white-space:nowrap">
            <button class="btn-icon" onclick="Admin.editarParametro(${p.id})" title="Editar">&#9998;</button>
            ${p.estado !== 'activo'
              ? `<button class="btn-icon" onclick="Admin.activarParametro(${p.id},${p.anio_fiscal})" title="Activar" style="color:var(--green)">&#9654;</button>`
              : ''}
          </td>
        </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="9">${e.message}</td></tr>`; }

    cargarAfiliados();
  }

  function _formParam(p = {}) {
    return `
      <div class="modal-row">
        <div class="modal-field"><label>Año fiscal *</label>
          <input id="p-anio" type="number" value="${p.anio_fiscal || new Date().getFullYear()}" ${p.id ? 'disabled' : ''} />
        </div>
        <div class="modal-field"><label>Día de pago * <span class="hint" style="display:inline">(1-28)</span></label>
          <input id="p-dia" type="number" min="1" max="28" value="${p.dia_pago || 15}" />
        </div>
      </div>
      <div class="modal-row">
        <div class="modal-field"><label>Mes inicio * <span class="hint" style="display:inline">(1-12)</span></label>
          <input id="p-mes" type="number" min="1" max="12" value="${p.mes_inicio || 1}" />
        </div>
        <div class="modal-field"><label>Monto cupo ($)</label>
          <input id="p-cupo" type="number" min="0" value="${p.monto_cupo || 0}" />
        </div>
      </div>
      <div class="modal-row">
        <div class="modal-field"><label>Multa aporte / día ($)</label>
          <input id="p-ma" type="number" min="0" value="${p.valor_multa_aporte || 0}" />
        </div>
        <div class="modal-field"><label>Multa crédito / día ($)</label>
          <input id="p-mc" type="number" min="0" value="${p.valor_multa_credito || 0}" />
        </div>
      </div>
      <div class="modal-row">
        <div class="modal-field"><label>Administración ($)</label>
          <input id="p-adm" type="number" min="0" step="0.01" value="${p.administracion || 0}" />
        </div>
      </div>`;
  }

  document.getElementById('btn-nuevo-param').addEventListener('click', () => {
    abrirModal('Nuevo parámetro del fondo', `
      <p class="modal-error" style="display:block;margin-bottom:.8rem">
        Al crear un nuevo parámetro el actual quedará inactivo. Puedes reactivar cualquier año desde la tabla.
      </p>` + _formParam(), async () => {
      await api('/parametros', { method: 'POST', body: JSON.stringify({
        anio_fiscal:          parseInt(document.getElementById('p-anio').value),
        dia_pago:             parseInt(document.getElementById('p-dia').value),
        mes_inicio:           parseInt(document.getElementById('p-mes').value),
        monto_cupo:           parseFloat(document.getElementById('p-cupo').value)  || 0,
        valor_multa_aporte:   parseFloat(document.getElementById('p-ma').value)    || 0,
        valor_multa_credito:  parseFloat(document.getElementById('p-mc').value)    || 0,
        administracion:       parseFloat(document.getElementById('p-adm').value)   || 0
      })});
      mostrarToast('Parámetro creado y activado.', 'ok');
      cargarParametros();
    });
  });

  async function editarParametro(id) {
    const p = await api(`/parametros`).then(rows => rows.find(r => r.id === id));
    abrirModal(`Editar parámetro ${p.anio_fiscal}`, _formParam(p), async () => {
      await api(`/parametros/${id}`, { method: 'PUT', body: JSON.stringify({
        dia_pago:             parseInt(document.getElementById('p-dia').value),
        mes_inicio:           parseInt(document.getElementById('p-mes').value),
        monto_cupo:           parseFloat(document.getElementById('p-cupo').value)  || 0,
        valor_multa_aporte:   parseFloat(document.getElementById('p-ma').value)    || 0,
        valor_multa_credito:  parseFloat(document.getElementById('p-mc').value)    || 0,
        administracion:       parseFloat(document.getElementById('p-adm').value)   || 0
      })});
      mostrarToast('Parámetro actualizado.', 'ok');
      cargarParametros();
    });
  }

  async function activarParametro(id, anio) {
    abrirModal(
      'Activar parámetro',
      `<p style="font-size:.9rem;color:var(--gray-600);line-height:1.7">
         ¿Deseas activar el parámetro del año <strong style="color:var(--navy)">${anio}</strong>?<br>
         El parámetro actualmente activo quedará inactivo.
       </p>`,
      async () => {
        const btn = document.getElementById('modal-confirm');
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner"></span> Activando...';
        try {
          const r = await api(`/parametros/${id}/activar`, { method: 'PUT' });
          mostrarToast(r.mensaje, 'ok');
        } catch (e) {
          btn.disabled = false;
          btn.textContent = 'Activar';
          throw e;
        }
        cargarParametros();
      }
    );
    document.getElementById('modal-confirm').textContent = 'Activar';
  }

  async function cargarAfiliados() {
    const tbody = document.querySelector('#tabla-afiliados tbody');
    try {
      const rows = await api('/parametros-ahorro');
      tbody.innerHTML = rows.map(a => `
        <tr>
          <td>${a.nombres}</td>
          <td>${a.documento}</td>
          <td class="td-r">${fmt(a.valor_ahorro_mensual)}</td>
          <td class="td-r">${fmt(a.ahorro_base)}</td>
          <td class="td-r">${fmt(a.total_ahorrado)}</td>
          <td>${a.tiene_credito ? badge('Sí','gold') : badge('No','gray')}</td>
          <td>${fmtFecha(a.fecha_afiliacion)}</td>
          <td><button class="btn-icon" onclick="Admin.editarAfiliado(${a.id},${a.valor_ahorro_mensual},${a.ahorro_base},${a.total_ahorrado})" title="Editar">&#9998;</button></td>
        </tr>`).join('');
    } catch { tbody.innerHTML = '<tr><td colspan="7">—</td></tr>'; }
  }

  document.getElementById('btn-afiliar').addEventListener('click', async () => {
    const usuarios = await api('/usuarios');
    const params   = await api('/parametros');
    const paramActivo = params.find(p => p.estado === 'activo');
    abrirModal('Afiliar usuario al fondo', `
      <div class="modal-field"><label>Usuario *</label>
        <select id="af-usuario">${usuarios.filter(u=>u.activo).map(u=>`<option value="${u.id}">${u.nombres} (${u.documento})</option>`).join('')}</select>
      </div>
      <div class="modal-row">
        <div class="modal-field"><label>Ahorro mensual *</label><input id="af-ahorro" type="number" value="0" /></div>
        <div class="modal-field"><label>Ahorro base</label><input id="af-base" type="number" value="0" /><p class="hint">Saldo inicial trasladado de ejercicios anteriores.</p></div>
      </div>
      <div class="modal-field"><label>Fecha afiliación *</label><input id="af-fecha" type="date" value="${new Date().toISOString().slice(0,10)}" /></div>
      `, async () => {
      await api('/parametros-ahorro', { method: 'POST', body: JSON.stringify({
        id_usuario:           parseInt(document.getElementById('af-usuario').value),
        id_parametros:        paramActivo.id,
        valor_ahorro_mensual: document.getElementById('af-ahorro').value,
        ahorro_base:          document.getElementById('af-base').value,
        fecha_afiliacion:     document.getElementById('af-fecha').value
      })});
      cargarAfiliados();
    });
  });

  function editarAfiliado(id, ahorro, base, total) {
    abrirModal('Editar afiliación', `
      <div class="modal-row">
        <div class="modal-field"><label>Ahorro mensual</label><input id="af-e-ahorro" type="number" value="${ahorro}" /></div>
        <div class="modal-field"><label>Ahorro base</label><input id="af-e-base" type="number" value="${base}" /><p class="hint">Saldo inicial trasladado de ejercicios anteriores.</p></div>
      </div>
      <div class="modal-field"><label>Total ahorrado</label><input id="af-e-total" type="number" value="${total}" /><p class="hint">El admin puede ajustar este valor manualmente.</p></div>
      `, async () => {
      await api(`/parametros-ahorro/${id}`, { method: 'PUT', body: JSON.stringify({
        valor_ahorro_mensual: document.getElementById('af-e-ahorro').value,
        ahorro_base:          document.getElementById('af-e-base').value,
        total_ahorrado:       document.getElementById('af-e-total').value
      })});
      cargarAfiliados();
    });
  }

  // ── LÍNEAS DE CRÉDITO ─────────────────────────────────
  async function cargarLineas() {
    const tbody = document.querySelector('#tabla-lineas tbody');
    tbody.innerHTML = '<tr><td colspan="9">Cargando...</td></tr>';
    try {
      const rows = await api('/lineas-credito');
      tbody.innerHTML = rows.map(l => `
        <tr>
          <td>${l.nombre_linea}</td>
          <td>${l.plazo_minimo || '—'} m</td>
          <td>${l.plazo_maximo || '—'} m</td>
          <td>${fmt(l.monto_minimo)}</td>
          <td>${fmt(l.monto_maximo)}</td>
          <td>${l.interes}%</td>
          <td>${l.codeudor ? badge('Sí','gold') : badge('No','gray')}</td>
          <td>${badgeEstado(l.estado)}</td>
          <td>
            <button class="btn-icon" onclick="Admin.editarLinea(${l.id})" title="Editar">&#9998;</button>
            <button class="btn-icon danger" data-id="${l.id}" data-nombre="${(l.nombre_linea||'').replace(/"/g,'&quot;')}" onclick="Admin.eliminarLinea(this.dataset.id,this.dataset.nombre)" title="Eliminar / Inactivar">&#128465;</button>
          </td>
        </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="9">${e.message}</td></tr>`; }
  }

  function formLinea(l = {}) {
    return `
      <div class="modal-field"><label>Nombre (max 30 caracteres) *</label><input id="l-nombre" maxlength="30" value="${l.nombre_linea||''}" /></div>
      <div class="modal-row">
        <div class="modal-field"><label>Plazo mín (meses)</label><input id="l-pmin" type="number" value="${l.plazo_minimo||0}" /></div>
        <div class="modal-field"><label>Plazo máx (meses)</label><input id="l-pmax" type="number" value="${l.plazo_maximo||0}" /></div>
      </div>
      <div class="modal-row">
        <div class="modal-field"><label>Monto mín</label><input id="l-mmin" type="number" value="${l.monto_minimo||0}" /></div>
        <div class="modal-field"><label>Monto máx</label><input id="l-mmax" type="number" value="${l.monto_maximo||0}" /></div>
      </div>
      <div class="modal-row">
        <div class="modal-field"><label>Interés % (0-10)</label><input id="l-int" type="number" step="0.01" value="${l.interes||0}" /></div>
        <div class="modal-field"><label>Requiere codeudor</label>
          <select id="l-cod"><option value="0" ${!l.codeudor?'selected':''}>No</option><option value="1" ${l.codeudor?'selected':''}>Sí</option></select>
        </div>
      </div>`;
  }

  function datosLinea() {
    return {
      nombre_linea: document.getElementById('l-nombre').value,
      plazo_minimo: parseInt(document.getElementById('l-pmin').value),
      plazo_maximo: parseInt(document.getElementById('l-pmax').value),
      monto_minimo: document.getElementById('l-mmin').value,
      monto_maximo: document.getElementById('l-mmax').value,
      interes:      document.getElementById('l-int').value,
      codeudor:     document.getElementById('l-cod').value === '1'
    };
  }

  document.getElementById('btn-nueva-linea').addEventListener('click', () => {
    abrirModal('Nueva línea de crédito', formLinea(), async () => {
      await api('/lineas-credito', { method: 'POST', body: JSON.stringify(datosLinea()) });
      cargarLineas();
    });
  });

  async function editarLinea(id) {
    const l = await api(`/lineas-credito/${id}`);
    abrirModal('Editar línea', formLinea(l) + `
      <div class="modal-field"><label>Estado</label>
        <select id="l-estado"><option value="activo" ${l.estado==='activo'?'selected':''}>Activo</option><option value="inactivo" ${l.estado==='inactivo'?'selected':''}>Inactivo</option></select>
      </div>`, async () => {
      await api(`/lineas-credito/${id}`, { method: 'PUT', body: JSON.stringify({ ...datosLinea(), estado: document.getElementById('l-estado').value }) });
      cargarLineas();
    });
  }

  async function eliminarLinea(id, nombre) {
    const { isConfirmed } = await Swal.fire({
      title: '¿Eliminar línea de crédito?',
      html: `<p style="font-size:.9rem;color:#5a6270;line-height:1.6">
               Línea: <strong style="color:#1B2D6B">${nombre}</strong><br><br>
               Si no tiene créditos asociados será <strong>eliminada</strong>.<br>
               Si tiene créditos, será <strong>inactivada</strong>.
             </p>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, continuar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#1B2D6B',
      cancelButtonColor: '#9aa3af',
      reverseButtons: true
    });
    if (!isConfirmed) return;

    try {
      const r = await api(`/lineas-credito/${id}`, { method: 'DELETE' });
      await Swal.fire({
        title: r.accion === 'eliminada' ? 'Línea eliminada' : 'Línea inactivada',
        text: r.mensaje,
        icon: 'success',
        confirmButtonColor: '#1B2D6B',
        timer: 2500,
        timerProgressBar: true
      });
      cargarLineas();
    } catch (e) {
      Swal.fire({
        title: 'Error',
        text: e.message,
        icon: 'error',
        confirmButtonColor: '#1B2D6B'
      });
    }
  }

  // ── APORTES ───────────────────────────────────────────
  let _aportesData = [];   // caché del listado completo

  // Puebla los <select> de filtros con las opciones únicas del dataset
  function _apFiltrosPoblar(rows) {
    // Asociados únicos
    const selAsoc = document.getElementById('fil-asociado');
    const vistos  = new Set();
    const optsAsoc = [];
    rows.forEach(a => {
      if (!vistos.has(a.id_asociado)) {
        vistos.add(a.id_asociado);
        optsAsoc.push({ v: a.id_asociado, t: `${a.nombres} (${a.documento})` });
      }
    });
    optsAsoc.sort((a, b) => a.t.localeCompare(b.t));
    if (selAsoc) selAsoc.innerHTML = optsAsoc.map(o => `<option value="${o.v}">${o.t}</option>`).join('');

    // Receptores únicos
    const selRec = document.getElementById('fil-receptor');
    const vistosR = new Set();
    const optsRec = [];
    rows.forEach(a => {
      const key = a.quien_registra;
      if (key && !vistosR.has(key)) {
        vistosR.add(key);
        optsRec.push({ v: key, t: a.nombre_registra || `#${key}` });
      }
    });
    optsRec.sort((a, b) => a.t.localeCompare(b.t));
    if (selRec) selRec.innerHTML = optsRec.map(o => `<option value="${o.v}">${o.t}</option>`).join('');
  }

  // Filtra el texto de búsqueda dentro de un <select multiple>
  function _apFiltroSearch(inputId, selectId) {
    const input = document.getElementById(inputId);
    const sel   = document.getElementById(selectId);
    if (!input || !sel) return;
    input.addEventListener('input', () => {
      const q = input.value.toLowerCase();
      Array.from(sel.options).forEach(opt => {
        opt.hidden = q && !opt.text.toLowerCase().includes(q);
      });
    });
  }

  // Aplica los filtros sobre _aportesData y renderiza la tabla
  function _apRenderFiltrados() {
    const tbody      = document.querySelector('#tabla-aportes tbody');
    const selAsoc    = document.getElementById('fil-asociado');
    const selRec     = document.getElementById('fil-receptor');
    const desde      = document.getElementById('fil-fecha-desde').value;
    const hasta      = document.getElementById('fil-fecha-hasta').value;
    const conMulta   = document.getElementById('fil-con-multa').checked;

    const asocSel = selAsoc ? Array.from(selAsoc.selectedOptions).map(o => parseInt(o.value)) : [];
    const recSel  = selRec  ? Array.from(selRec.selectedOptions).map(o => parseInt(o.value))  : [];

    const filtrados = _aportesData.filter(a => {
      if (asocSel.length && !asocSel.includes(a.id_asociado)) return false;
      if (recSel.length  && !recSel.includes(a.quien_registra)) return false;
      const fecha = (a.fecha_recibido || '').slice(0, 10);
      if (desde && fecha < desde) return false;
      if (hasta && fecha > hasta) return false;
      if (conMulta && parseFloat(a.valor_multa_aporte || 0) === 0 && parseFloat(a.valor_multa_credito || 0) === 0) return false;
      return true;
    });

    const cols = 11;
    tbody.innerHTML = filtrados.length === 0
      ? `<tr><td colspan="${cols}">Sin registros.</td></tr>`
      : filtrados.map(a => `
        <tr>
          <td>${a.nombres}<br><small>${a.documento}</small></td>
          <td>${a.mes_aporte}/${a.anio_aporte}</td>
          <td class="td-r">${fmt(a.aporte)}</td>
          <td class="td-r">${fmt(a.interes_credito)}</td>
          <td class="td-r">${fmt(a.abono_credito)}</td>
          <td class="td-r">${parseFloat(a.valor_multa_aporte) > 0 ? `<span style="color:var(--red)">${fmt(a.valor_multa_aporte)}</span>` : '—'}</td>
          <td class="td-r">${parseFloat(a.valor_multa_credito) > 0 ? `<span style="color:var(--red)">${fmt(a.valor_multa_credito)}</span>` : '—'}</td>
          <td class="td-r">${parseFloat(a.valor_evento) > 0
            ? `<span title="${a.titulo_evento || ''}" style="color:var(--gold-dark)">${fmt(a.valor_evento)}</span>`
            : '—'}</td>
          <td>${fmtFecha(a.fecha_recibido)}</td>
          <td>${a.nombre_registra || '—'}<br><small>${a.doc_registra || ''}</small></td>
          <td style="white-space:nowrap">
            <button class="btn-icon" title="Ver / Descargar PDF" onclick="Admin.verRecibo(${a.id})">&#128196;</button>
            <button class="btn-icon" data-id="${a.id}" data-nom="${(a.nombres||'').replace(/"/g,'&quot;')}" title="Enviar soporte por correo" onclick="Admin.enviarRecibo(this)">&#9993;</button>
          </td>
        </tr>`).join('');
  }

  async function cargarAportes() {
    const tbody = document.querySelector('#tabla-aportes tbody');
    tbody.innerHTML = '<tr><td colspan="9">Cargando...</td></tr>';
    try {
      _aportesData = await api('/aportes');
      _apFiltrosPoblar(_aportesData);
      _apRenderFiltrados();
    } catch (e) { tbody.innerHTML = `<tr><td colspan="9">${e.message}</td></tr>`; }
  }

  document.getElementById('btn-filtrar-aportes').addEventListener('click', _apRenderFiltrados);

  // Búsqueda en tiempo real dentro de los multi-select
  _apFiltroSearch('fil-asociado-search', 'fil-asociado');
  _apFiltroSearch('fil-receptor-search', 'fil-receptor');

  // ── Registro de aporte ─────────────────────────────────
  const MESES_NOMBRES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  let _apCalculo = null;

  function _apHtml(afiliados) {
    const hoy = new Date().toISOString().slice(0, 10);
    return `
      <div class="modal-field">
        <label>Asociado *</label>
        <select id="ap-usuario">
          <option value="">— Selecciona —</option>
          ${afiliados.map(a => `<option value="${a.id_usuario}">${a.nombres} (${a.documento})</option>`).join('')}
        </select>
      </div>

      <div id="ap-historial-wrap" style="display:none;margin:.6rem 0">
        <p style="font-size:.72rem;font-weight:700;color:var(--gray-600);text-transform:uppercase;letter-spacing:.05em;margin-bottom:.3rem">
          Ciclo fiscal — 12 meses
        </p>
        <div id="ap-meses-grid" class="meses-grid"></div>
      </div>

      <div id="ap-credito-info" class="ap-credito-info" style="display:none"></div>

      <div class="modal-row" style="margin-top:.6rem">
        <div class="modal-field">
          <label>Fecha de pago *</label>
          <input id="ap-fecha" type="date" value="${hoy}" />
        </div>
        <div class="modal-field">
          <label>Total recibido *</label>
          <input id="ap-total" type="text" inputmode="numeric" placeholder="$ 0" autocomplete="off" />
        </div>
      </div>

      <div id="ap-ahorro-info" class="ap-credito-info" style="display:none;background:#f0f7f0;border-color:#27ae60;color:#1d6a35;margin-bottom:.5rem"></div>

      <div id="ap-evento-wrap" style="display:none;margin:.5rem 0;padding:.65rem .85rem;background:#fff8ec;border:1.5px solid var(--gold);border-radius:var(--radius)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem">
          <div>
            <strong id="ap-evento-titulo" style="font-size:.9rem;color:var(--navy)"></strong>
            <small id="ap-evento-hint" style="display:block;color:var(--gray-600);font-size:.78rem;margin-top:.15rem"></small>
          </div>
          <div class="modal-field" style="margin:0;min-width:140px">
            <label style="font-size:.72rem">Cuota evento *</label>
            <input id="ap-evento-valor" type="text" inputmode="numeric" placeholder="$ 0" autocomplete="off"
              style="font-weight:700;color:var(--navy);text-align:right" />
          </div>
        </div>
      </div>

      <div id="ap-desglose" class="ap-desglose" style="display:none">
        <p class="ap-desglose-titulo">Distribución del pago</p>
        <div class="ap-fila ap-highlight" id="ap-row-interes" style="display:none">
          <span class="ap-lbl">Intereses crédito</span>
          <span class="ap-val" id="ap-val-interes">$0</span>
        </div>
        <div class="ap-fila ap-warn" id="ap-row-multa-credito" style="display:none">
          <span class="ap-lbl">Multa crédito <small id="ap-dias-label"></small></span>
          <span class="ap-val" id="ap-val-multa-credito">$0</span>
        </div>
        <div class="ap-fila">
          <span class="ap-lbl">Aporte mensual</span>
          <span class="ap-val" id="ap-val-aporte">$0</span>
        </div>
        <div class="ap-fila ap-warn" id="ap-row-multa-aporte" style="display:none">
          <span class="ap-lbl">Multa aporte</span>
          <span class="ap-val" id="ap-val-multa-aporte">$0</span>
        </div>
        <div class="ap-fila" id="ap-row-abono" style="display:none">
          <span class="ap-lbl">Abono a capital</span>
          <span class="ap-val" id="ap-val-abono">$0</span>
        </div>
        <div class="ap-fila ap-highlight" id="ap-row-evento" style="display:none">
          <span class="ap-lbl" id="ap-lbl-evento">Cuota evento</span>
          <span class="ap-val" id="ap-val-evento">$0</span>
        </div>
        <div class="ap-total-fila">
          <span>Mínimo requerido</span>
          <span id="ap-val-minimo">$0</span>
        </div>
      </div>

      <div id="ap-aviso" style="display:none;margin-top:.5rem"></div>`;
  }

  async function _apCargarCalculo(idAsociado, fecha) {
    if (!idAsociado || !fecha) return;
    try {
      _apCalculo = await api(`/aportes/calcular?id_asociado=${idAsociado}&fecha=${fecha}`);
      _apRenderHistorial();
      _apRenderCredito();
      // Sugerir fecha del primer mes pendiente solo si aún no fue modificada manualmente
      const inputFecha = document.getElementById('ap-fecha');
      if (inputFecha && inputFecha.dataset.sugerida !== 'no') {
        inputFecha.value = _apCalculo.fecha_sugerida;
        inputFecha.dataset.sugerida = 'si';
        // Recalcular con la fecha sugerida si cambió
        if (_apCalculo.fecha_sugerida !== fecha) {
          _apCalculo = await api(`/aportes/calcular?id_asociado=${idAsociado}&fecha=${_apCalculo.fecha_sugerida}`);
          _apRenderHistorial();
        }
      }
      _apActualizarDesglose();
      _apRenderAhorro();
      _apRenderEvento();
      document.getElementById('ap-historial-wrap').style.display = '';
    } catch (e) {
      _apMostrarAviso(e.message, 'error');
    }
  }

  function _apRenderAhorro() {
    const box = document.getElementById('ap-ahorro-info');
    if (!box || !_apCalculo) return;
    const a = _apCalculo.asociado;
    box.style.display = '';
    box.innerHTML = `<strong>Ahorro a la fecha</strong> &nbsp;|&nbsp;
      Base: ${fmt(a.ahorro_base)} &nbsp;+&nbsp;
      Aportes año fiscal: ${fmt(a.total_aportes_fiscal)} &nbsp;=&nbsp;
      <strong>${fmt(a.ahorro_a_fecha)}</strong>`;
  }

  function _apRenderEvento() {
    const wrap = document.getElementById('ap-evento-wrap');
    if (!wrap) return;
    const ev = _apCalculo?.evento;
    if (!ev) {
      wrap.style.display = 'none';
      _apActualizarDesglose();
      return;
    }
    wrap.style.display = '';
    document.getElementById('ap-evento-titulo').textContent = ev.titulo;
    document.getElementById('ap-evento-hint').textContent =
      `${ev.cupos_base} cupos × ${fmt(ev.valor_por_cupo)}/cupo` +
      (ev.ya_pagado ? ' — ✓ Ya pagado' : '');
    const inp = document.getElementById('ap-evento-valor');
    if (inp) {
      const sugerido = ev.ya_pagado ? 0 : ev.valor_sugerido;
      inp.value = sugerido > 0 ? '$ ' + Number(sugerido).toLocaleString('es-CO') : '';
      inp.disabled = !!ev.ya_pagado;
      // Usar oninput (asignación directa) para evitar listeners duplicados
      inp.oninput = _apMascara;
    }
    _apActualizarDesglose();
  }

  function _apRenderHistorial() {
    if (!_apCalculo) return;
    const grid = document.getElementById('ap-meses-grid');
    if (!grid) return;
    grid.innerHTML = _apCalculo.meses_fiscales.map(m => {
      const esActual = m.numMes === _apCalculo.mes_actual.mesAporte
                    && m.calAnio === _apCalculo.mes_actual.anioAporte;
      const cls = m.pagado ? 'pagado' : esActual ? 'actual' : 'pendiente';
      const icono = m.pagado ? '✓' : esActual ? '●' : '';
      const titulo = m.pagado
        ? `Pagado ${fmtFecha(m.fechaPago)}`
        : esActual ? 'Mes a registrar' : 'Pendiente';
      return `<div class="mes-pill ${cls}" title="${titulo}">
        ${MESES_NOMBRES[m.calMes - 1]}<br><small>${m.calAnio}</small> ${icono}
      </div>`;
    }).join('');
  }

  function _apRenderCredito() {
    const box = document.getElementById('ap-credito-info');
    if (!box) return;
    const c = _apCalculo?.credito;
    if (!c) { box.style.display = 'none'; return; }
    box.style.display = '';
    box.innerHTML = `<strong>Crédito activo — ${c.nombre_linea}</strong><br>
      Monto: ${fmt(c.monto_original)} &nbsp;|&nbsp;
      Abonos: ${fmt(c.total_abonos)} &nbsp;|&nbsp;
      Saldo: <strong>${fmt(c.saldo_pendiente)}</strong> &nbsp;|&nbsp;
      Interés mensual (${c.tasa_interes}%): <strong>${fmt(c.interes_mensual)}</strong>`;
  }

  function _apParseMonto(input) {
    return parseInt((input?.value || '').replace(/\./g, '').replace(/\D/g, ''), 10) || 0;
  }

  function _apMascara(e) {
    const input  = e.target;
    const digits = input.value.replace(/\D/g, '');
    const num    = parseInt(digits, 10) || 0;
    // Guardar posición del cursor para no saltar al final
    const selEnd = input.selectionEnd;
    const prevLen = input.value.length;
    input.value  = num > 0 ? '$ ' + num.toLocaleString('es-CO') : '';
    const diff   = input.value.length - prevLen;
    input.setSelectionRange(selEnd + diff, selEnd + diff);
    _apActualizarDesglose();
  }

  function _apActualizarDesglose() {
    if (!_apCalculo) return;
    const total = _apParseMonto(document.getElementById('ap-total'));
    const c     = _apCalculo.calculo;
    const r     = v => Math.round(v * 100) / 100;

    // Leer valor del evento antes de la cascada para incluirlo en el orden
    const valorEvento = _apCalculo.evento && !_apCalculo.evento.ya_pagado
      ? _apParseMonto(document.getElementById('ap-evento-valor'))
      : 0;

    // Distribuir en orden: interés → multas → aporte → evento → abono (solo excedente)
    let rest = r(Math.max(0, total));
    const interes   = r(Math.min(rest, c.interes_credito));   rest = r(rest - interes);
    const multaC    = r(Math.min(rest, c.multa_credito));      rest = r(rest - multaC);
    const aporte    = r(Math.min(rest, c.aporte));             rest = r(rest - aporte);
    const multaA    = r(Math.min(rest, c.multa_aporte));       rest = r(rest - multaA);
    const evento    = r(Math.min(rest, valorEvento));          rest = r(rest - evento);
    const abono     = _apCalculo.asociado.tiene_credito ? rest : 0;

    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = fmt(val); };
    set('ap-val-interes',       interes);
    set('ap-val-multa-credito', multaC);
    set('ap-val-aporte',        aporte);
    set('ap-val-multa-aporte',  multaA);
    set('ap-val-abono',         abono);
    set('ap-val-evento',        evento);
    // Mínimo = regular mínimo + cuota evento
    set('ap-val-minimo',        c.total_minimo + valorEvento);

    const dias = c.diasTarde;
    const lbl  = document.getElementById('ap-dias-label');
    if (lbl) lbl.textContent = dias > 0 ? `(${dias} días tarde)` : '';

    // Etiqueta dinámica del evento
    const lblEv = document.getElementById('ap-lbl-evento');
    if (lblEv && _apCalculo.evento) lblEv.textContent = `Cuota: ${_apCalculo.evento.titulo}`;

    // Mostrar/ocultar filas según aplique
    const show = (id, cond) => { const el = document.getElementById(id); if (el) el.style.display = cond ? '' : 'none'; };
    show('ap-row-interes',       c.interes_credito > 0);
    show('ap-row-multa-credito', c.multa_credito   > 0);
    show('ap-row-multa-aporte',  c.multa_aporte    > 0);
    show('ap-row-abono',         _apCalculo.asociado.tiene_credito);
    show('ap-row-evento',        !!_apCalculo.evento && !_apCalculo.evento.ya_pagado);

    document.getElementById('ap-desglose').style.display = '';

    // Avisos
    if (_apCalculo.mes_actual.yaPagado) {
      _apMostrarAviso('Este mes ya tiene un aporte registrado.', 'error');
    } else if (total > 0 && total < c.total_minimo) {
      _apMostrarAviso(`El monto mínimo requerido es ${fmt(c.total_minimo + valorEvento)}.`, 'warn');
    } else {
      _apOcultarAviso();
    }
  }

  function _apMostrarAviso(msg, tipo) {
    const el = document.getElementById('ap-aviso');
    if (!el) return;
    el.style.display = '';
    el.className = tipo === 'error' ? 'modal-error' : 'modal-error';
    el.style.background  = tipo === 'error' ? '' : '#fef9ed';
    el.style.color       = tipo === 'error' ? '' : '#d4891a';
    el.style.borderColor = tipo === 'error' ? '' : '#F5A623';
    el.textContent = msg;
  }
  function _apOcultarAviso() {
    const el = document.getElementById('ap-aviso');
    if (el) el.style.display = 'none';
  }

  document.getElementById('btn-registrar-aporte').addEventListener('click', async () => {
    const afiliados = await api('/parametros-ahorro');

    abrirModal('Registrar aporte', _apHtml(afiliados), async () => {
      const idAsociado = parseInt(document.getElementById('ap-usuario').value);
      const fecha      = document.getElementById('ap-fecha').value;
      const total      = _apParseMonto(document.getElementById('ap-total'));

      if (!idAsociado) throw new Error('Selecciona un asociado.');
      if (!fecha)      throw new Error('Ingresa la fecha de pago.');
      if (!total || total <= 0) throw new Error('Ingresa el total recibido.');

      const evWrap = document.getElementById('ap-evento-wrap');
      const evVisible = evWrap && evWrap.style.display !== 'none';
      const valorEvento = evVisible ? _apParseMonto(document.getElementById('ap-evento-valor')) : 0;
      const id_evento   = (evVisible && valorEvento > 0) ? _apCalculo?.evento?.id : null;

      const result = await api('/aportes', { method: 'POST', body: JSON.stringify({
        id_asociado:    idAsociado,
        fecha_recibido: fecha,
        total_recibido: total,
        id_evento,
        valor_evento:   valorEvento
      })});

      const d = result.detalle;
      mostrarToast(
        `Aporte registrado — Total: ${fmt(d.total_recibido)} | Aporte: ${fmt(d.aporte)}` +
        (d.interes_credito > 0 ? ` | Intereses: ${fmt(d.interes_credito)}` : '') +
        (d.abono_capital   > 0 ? ` | Abono: ${fmt(d.abono_capital)}`  : '') +
        (d.valor_evento    > 0 ? ` | Evento: ${fmt(d.valor_evento)}`   : ''),
        'ok', 6000
      );
      cargarAportes();
    }, 'wide');

    // Listeners dinámicos (después de que el modal inyecta el HTML)
    setTimeout(() => {
      const selUsuario = document.getElementById('ap-usuario');
      const inputFecha = document.getElementById('ap-fecha');
      const inputTotal = document.getElementById('ap-total');

      selUsuario?.addEventListener('change', () => {
        _apCalculo = null;
        document.getElementById('ap-historial-wrap').style.display = 'none';
        document.getElementById('ap-desglose').style.display = 'none';
        document.getElementById('ap-credito-info').style.display = 'none';
        if (inputFecha) inputFecha.dataset.sugerida = '';
        _apCargarCalculo(selUsuario.value, inputFecha?.value);
      });

      inputFecha?.addEventListener('change', () => {
        if (inputFecha.dataset.sugerida === 'si') inputFecha.dataset.sugerida = 'no';
        const id = document.getElementById('ap-usuario').value;
        if (id) _apCargarCalculo(id, inputFecha.value);
      });

      inputTotal?.addEventListener('input', _apMascara);
    }, 0);
  });

  // ── CRÉDITOS ADMIN ────────────────────────────────────
  async function cargarCreditosAdmin() {
    const tbody = document.querySelector('#tabla-creditos tbody');
    tbody.innerHTML = '<tr><td colspan="7">Cargando...</td></tr>';
    try {
      const rows = await api('/creditos');
      tbody.innerHTML = rows.length === 0
        ? '<tr><td colspan="7">Sin créditos.</td></tr>'
        : rows.map(c => `
          <tr>
            <td>${c.nombres}<br><small>${c.documento}</small></td>
            <td>${c.nombre_linea}</td>
            <td>${fmt(c.monto)}</td>
            <td>${fmtFecha(c.fecha_desembolso)}</td>
            <td>${c.plazo ? c.plazo + ' m' : 'Libre'}</td>
            <td>${badgeEstado(c.estado)}</td>
            <td><button class="btn-icon" onclick="Admin.editarCredito(${c.id},'${c.estado}')" title="Editar">&#9998;</button></td>
          </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="7">${e.message}</td></tr>`; }
  }

  document.getElementById('btn-nuevo-credito').addEventListener('click', async () => {
    const afiliados = await api('/parametros-ahorro');
    const lineas    = await api('/lineas-credito');
    abrirModal('Nuevo crédito', `
      <div class="modal-field"><label>Asociado *</label>
        <select id="cr-usuario">${afiliados.map(a=>`<option value="${a.id_usuario}">${a.nombres} (${a.documento})</option>`).join('')}</select>
      </div>
      <div class="modal-field"><label>Línea de crédito *</label>
        <select id="cr-linea">${lineas.filter(l=>l.estado==='activo').map(l=>`<option value="${l.id}">${l.nombre_linea} — ${l.interes}% — hasta ${fmt(l.monto_maximo)}</option>`).join('')}</select>
      </div>
      <div class="modal-row">
        <div class="modal-field"><label>Monto *</label><input id="cr-monto" type="number" value="0" /></div>
        <div class="modal-field"><label>Plazo (meses)</label><input id="cr-plazo" type="number" value="0" /><p class="hint">0 = pago libre</p></div>
      </div>
      <div class="modal-field"><label>Fecha desembolso *</label><input id="cr-fecha" type="date" value="${new Date().toISOString().slice(0,10)}" /></div>
      `, async () => {
      await api('/creditos', { method: 'POST', body: JSON.stringify({
        id_asociado:     parseInt(document.getElementById('cr-usuario').value),
        id_linea:        parseInt(document.getElementById('cr-linea').value),
        monto:           document.getElementById('cr-monto').value,
        plazo:           parseInt(document.getElementById('cr-plazo').value),
        fecha_desembolso:document.getElementById('cr-fecha').value
      })});
      cargarCreditosAdmin();
    });
  });

  function editarCredito(id, estadoActual) {
    abrirModal('Actualizar crédito', `
      <div class="modal-field"><label>Estado</label>
        <select id="cr-estado">
          <option value="activo"    ${estadoActual==='activo'   ?'selected':''}>Activo</option>
          <option value="pagado"    ${estadoActual==='pagado'   ?'selected':''}>Pagado</option>
          <option value="castigado" ${estadoActual==='castigado'?'selected':''}>Castigado</option>
        </select>
      </div>`, async () => {
      await api(`/creditos/${id}`, { method: 'PUT', body: JSON.stringify({ estado: document.getElementById('cr-estado').value }) });
      cargarCreditosAdmin();
    });
  }

  // ── REPORTES ──────────────────────────────────────────
  function iniciarReportes() {
    const hoy = new Date();
    document.getElementById('rpt-mes').value   = hoy.getMonth() + 1;
    document.getElementById('rpt-anio').value  = hoy.getFullYear();
    document.getElementById('rpt-anio2').value = hoy.getFullYear();

    document.getElementById('btn-rpt-mes').addEventListener('click', async () => {
      const mes  = document.getElementById('rpt-mes').value;
      const anio = document.getElementById('rpt-anio').value;
      try {
        const d = await api(`/reportes/estado-mes/${anio}/${mes}`);
        document.getElementById('rpt-mes-resultado').innerHTML = `
          <p style="margin:.5rem 0;font-size:.85rem">
            Pagaron: <strong>${d.pagaron.total}</strong> &nbsp;|&nbsp; Pendientes: <strong style="color:var(--red)">${d.pendientes.total}</strong>
          </p>
          <div class="table-wrap" style="margin-top:.5rem">
            <table><thead><tr><th>Nombre</th><th>Documento</th><th>Aporte</th><th>Fecha</th></tr></thead>
            <tbody>${d.pagaron.registros.map(r=>`<tr><td>${r.nombres}</td><td>${r.documento}</td><td>${fmt(r.aporte)}</td><td>${fmtFecha(r.fecha_recibido)}</td></tr>`).join('')}</tbody></table>
          </div>`;
      } catch (e) { document.getElementById('rpt-mes-resultado').innerHTML = `<p style="color:red">${e.message}</p>`; }
    });

    document.getElementById('btn-rpt-anual').addEventListener('click', async () => {
      const anio = document.getElementById('rpt-anio2').value;
      try {
        const d = await api(`/reportes/aportes/${anio}`);
        document.getElementById('rpt-anual-resultado').innerHTML = `
          <div class="table-wrap" style="margin-top:.5rem">
            <table><thead><tr><th>Nombre</th><th>Meses pagados</th><th>Total aporte</th><th>Total abono</th><th>Multas</th></tr></thead>
            <tbody>${d.registros.map(r=>`<tr><td>${r.nombres}</td><td>${r.meses_pagados}</td><td>${fmt(r.total_aporte)}</td><td>${fmt(r.total_abono)}</td><td>${fmt(r.total_multas)}</td></tr>`).join('')}</tbody></table>
          </div>`;
      } catch (e) { document.getElementById('rpt-anual-resultado').innerHTML = `<p style="color:red">${e.message}</p>`; }
    });

    // ── Distribución de intereses ──────────────────────────────────────
    let _distParamActual = null;

    // Poblar selector de años fiscales
    api('/parametros').then(params => {
      const sel = document.getElementById('rpt-dist-param');
      if (!sel) return;
      params.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.anio_fiscal}${p.estado === 'activo' ? ' (activo)' : ''}`;
        if (p.estado === 'activo') opt.selected = true;
        sel.appendChild(opt);
      });
    }).catch(() => {});

    document.getElementById('btn-rpt-dist').addEventListener('click', async () => {
      const idParam = document.getElementById('rpt-dist-param').value;
      const divRes  = document.getElementById('rpt-dist-resultado');
      const btnXls  = document.getElementById('btn-rpt-dist-xls');
      divRes.innerHTML = '<p style="color:var(--gray-400);font-size:.85rem">Cargando...</p>';
      btnXls.style.display = 'none';
      try {
        const d = await api(`/reportes/distribucion-intereses?id_parametros=${idParam}`);
        _distParamActual = idParam;

        const rows = d.registros.map(r => `
          <tr>
            <td>${r.nombres}</td>
            <td>${r.documento}</td>
            <td class="td-r">${fmt(r.ahorro_base)}</td>
            <td class="td-r">${fmt(r.aportes_fiscal)}</td>
            <td class="td-r"><strong>${fmt(r.ahorro_total)}</strong></td>
            <td class="td-r">${r.porcentaje.toFixed(4)}%</td>
            <td class="td-r" style="color:var(--green);font-weight:600">${fmt(r.distribucion)}</td>
          </tr>`).join('');

        const totalAhorro = d.registros.reduce((s, r) => s + r.ahorro_total, 0);
        const totalDist   = d.registros.reduce((s, r) => s + r.distribucion, 0);

        divRes.innerHTML = `
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.6rem;margin-bottom:1rem">
            <div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:8px;padding:.6rem .9rem">
              <div style="font-size:.75rem;color:var(--gray-400);text-transform:uppercase;letter-spacing:.04em">Intereses</div>
              <div style="font-size:1rem;font-weight:600">${fmt(d.total_intereses)}</div>
            </div>
            <div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:8px;padding:.6rem .9rem">
              <div style="font-size:.75rem;color:var(--gray-400);text-transform:uppercase;letter-spacing:.04em">Multas crédito</div>
              <div style="font-size:1rem;font-weight:600">${fmt(d.total_multas_credito)}</div>
            </div>
            <div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:8px;padding:.6rem .9rem">
              <div style="font-size:.75rem;color:var(--gray-400);text-transform:uppercase;letter-spacing:.04em">Multas aporte</div>
              <div style="font-size:1rem;font-weight:600">${fmt(d.total_multas_aporte)}</div>
            </div>
            <div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:8px;padding:.6rem .9rem">
              <div style="font-size:.75rem;color:var(--gray-400);text-transform:uppercase;letter-spacing:.04em">Ganancia eventos</div>
              <div style="font-size:1rem;font-weight:600">${fmt(d.total_eventos)}</div>
            </div>
            <div style="background:var(--blue-50,#eff6ff);border:2px solid var(--blue-300,#93c5fd);border-radius:8px;padding:.6rem .9rem">
              <div style="font-size:.75rem;color:var(--blue-500,#3b82f6);text-transform:uppercase;letter-spacing:.04em;font-weight:600">Total a distribuir</div>
              <div style="font-size:1.1rem;font-weight:700;color:var(--green)">${fmt(d.total_distribuir)}</div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.6rem;margin-bottom:1.2rem">
            <div style="background:var(--gray-50);border:1px solid var(--gray-200);border-radius:8px;padding:.7rem 1rem">
              <div style="font-size:.72rem;color:var(--gray-400);text-transform:uppercase;letter-spacing:.05em;font-weight:600;margin-bottom:.3rem">Recaudo eventos</div>
              <div style="display:flex;gap:.5rem;align-items:baseline;flex-wrap:wrap">
                <span style="font-size:.78rem;color:var(--gray-500)">Recibido</span>
                <span style="font-size:1rem;font-weight:700;color:var(--green)">${fmt(d.total_recaudado_eventos)}</span>
                <span style="font-size:.78rem;color:var(--gray-400)">|</span>
                <span style="font-size:.78rem;color:var(--gray-500)">Costo</span>
                <span style="font-size:1rem;font-weight:700;color:var(--red)">${fmt(d.total_costo_eventos)}</span>
              </div>
            </div>
            <div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:.7rem 1rem">
              <div style="font-size:.72rem;color:#c2410c;text-transform:uppercase;letter-spacing:.05em;font-weight:600;margin-bottom:.3rem">Administración</div>
              <div style="font-size:1rem;font-weight:700;color:#ea580c">${fmt(d.total_administracion)}</div>
              <div style="font-size:.72rem;color:var(--gray-400);margin-top:.2rem">Descuento por gestión del fondo</div>
            </div>
            <div style="background:#f0fdf4;border:2px solid #86efac;border-radius:8px;padding:.7rem 1rem">
              <div style="font-size:.72rem;color:#15803d;text-transform:uppercase;letter-spacing:.05em;font-weight:600;margin-bottom:.3rem">Neto tras administración</div>
              <div style="font-size:1.15rem;font-weight:800;color:#16a34a">${fmt(d.total_neto)}</div>
              <div style="font-size:.72rem;color:var(--gray-400);margin-top:.2rem">Total distribuir − administración</div>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr>
                <th>Asociado</th>
                <th>Documento</th>
                <th class="th-r">Saldo base</th>
                <th class="th-r">Aportes año fiscal</th>
                <th class="th-r">Ahorro total</th>
                <th class="th-r">% Participación</th>
                <th class="th-r">Valor a distribuir</th>
              </tr></thead>
              <tbody>${rows}</tbody>
              <tfoot>
                <tr style="font-weight:600;border-top:2px solid var(--gray-200)">
                  <td colspan="4">TOTAL</td>
                  <td class="td-r">${fmt(totalAhorro)}</td>
                  <td class="td-r">100.0000%</td>
                  <td class="td-r" style="color:var(--green)">${fmt(totalDist)}</td>
                </tr>
              </tfoot>
            </table>
          </div>`;
        btnXls.style.display = '';
      } catch (e) {
        divRes.innerHTML = `<p style="color:var(--red)">${e.message}</p>`;
      }
    });

    document.getElementById('btn-rpt-dist-xls').addEventListener('click', () => {
      if (!_distParamActual) return;
      const token = localStorage.getItem('fondo_token');
      const a = document.createElement('a');
      a.href = `${CONFIG.BASE_URL}/reportes/distribucion-intereses/xls?id_parametros=${_distParamActual}&token=${encodeURIComponent(token)}`;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    });
  }

  // ── PLANTILLAS ────────────────────────────────────────
  let _quill = null;

  async function cargarPlantillas() {
    const tbody = document.querySelector('#tabla-plantillas tbody');
    tbody.innerHTML = '<tr><td colspan="6">Cargando...</td></tr>';
    try {
      const rows = await api('/plantillas');
      tbody.innerHTML = rows.map(p => `
        <tr>
          <td><code style="font-size:.8rem;background:var(--gray-100);padding:.1rem .4rem;border-radius:4px">${p.clave}</code></td>
          <td>${p.nombre}</td>
          <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.asunto}</td>
          <td>${p.activo ? badge('Activa','green') : badge('Inactiva','gray')}</td>
          <td style="font-size:.8rem;color:var(--gray-400)">${fmtFecha(p.updated_at)}</td>
          <td>
            <button class="btn-icon" onclick="Admin.editarPlantilla(${p.id})" title="Editar">&#9998;</button>
            <button class="btn-icon danger" onclick="Admin.eliminarPlantilla(${p.id})" title="Eliminar">&#128465;</button>
          </td>
        </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="6">${e.message}</td></tr>`; }
  }

  function formPlantilla(p = {}) {
    const esc = s => (s||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
    return `
      <div class="modal-row">
        <div class="modal-field"><label>Clave única *</label>
          <input id="pl-clave" value="${esc(p.clave)}" ${p.id?'disabled':''} placeholder="ej: bienvenida" />
          <p class="hint">Sin espacios, usa guiones_bajos. No se puede cambiar.</p>
        </div>
        <div class="modal-field"><label>Estado</label>
          <select id="pl-activo">
            <option value="1" ${p.activo!==0?'selected':''}>Activa</option>
            <option value="0" ${p.activo===0?'selected':''}>Inactiva</option>
          </select>
        </div>
      </div>
      <div class="modal-field"><label>Nombre descriptivo *</label>
        <input id="pl-nombre" value="${esc(p.nombre)}" />
      </div>
      <div class="modal-field"><label>Asunto *</label>
        <input id="pl-asunto" value="${esc(p.asunto)}" />
        <p class="hint">Variables: <code>{{nombre}}</code> <code>{{link}}</code> <code>{{horas}}</code> <code>{{anio}}</code></p>
      </div>
      <div class="modal-field">
        <label>Cuerpo del correo *</label>
        <div class="editor-tabs">
          <button class="editor-tab active" data-tab="wysiwyg" type="button">&#9997; Editor Web</button>
          <button class="editor-tab" data-tab="html" type="button">&lt;/&gt; Editor HTML</button>
          <button class="editor-tab" data-tab="preview" type="button">&#128065; Vista Previa</button>
        </div>
        <div id="editor-panel-wysiwyg" class="editor-panel active">
          <div id="quill-editor"></div>
        </div>
        <div id="editor-panel-html" class="editor-panel">
          <textarea id="pl-cuerpo"></textarea>
        </div>
        <div id="editor-panel-preview" class="editor-panel">
          <p style="font-size:.75rem;color:var(--gray-400);margin-bottom:.5rem">Variables de ejemplo: nombre=Juan Pérez, link=#, horas=24</p>
          <iframe id="preview-frame"></iframe>
        </div>
        <p class="hint" style="margin-top:.4rem">Variables: <code>{{nombre}}</code> <code>{{link}}</code> <code>{{horas}}</code> <code>{{anio}}</code></p>
      </div>`;
  }

  // HTML con tablas/DOCTYPE: Quill lo vaciaría; detectarlo para usar HTML tab por defecto
  function _esHtmlComplejo(html) {
    return /<(table|html|body|head|!DOCTYPE)/i.test(html);
  }

  function _activarTab(tab) {
    document.querySelectorAll('.editor-tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.editor-panel').forEach(p => p.classList.remove('active'));
    document.querySelector(`.editor-tab[data-tab="${tab}"]`).classList.add('active');
    document.getElementById(`editor-panel-${tab}`).classList.add('active');
  }

  function _initEditorTabs(initialHtml) {
    document.getElementById('modal-box').classList.add('editor-xl');

    // El textarea es la fuente de verdad: siempre tiene el HTML completo
    const ta = document.getElementById('pl-cuerpo');
    if (ta) ta.value = initialHtml;

    const complejo = _esHtmlComplejo(initialHtml);

    if (window.Quill) {
      _quill = new Quill('#quill-editor', {
        theme: 'snow',
        modules: {
          toolbar: [
            ['bold', 'italic', 'underline', 'strike'],
            [{ color: [] }, { background: [] }],
            ['link', 'blockquote'],
            [{ list: 'ordered' }, { list: 'bullet' }],
            [{ align: [] }],
            ['clean']
          ]
        }
      });

      if (complejo) {
        // Quill no puede renderizar email HTML — mostrar aviso en su panel
        _quill.root.innerHTML = '<p><em>Esta plantilla usa HTML avanzado (tablas, DOCTYPE…). Usa la pestaña <strong>Editor HTML</strong> para modificarla o <strong>Vista Previa</strong> para verla.</em></p>';
      } else {
        _quill.root.innerHTML = initialHtml;
      }
    }

    // Activar pestaña correcta según complejidad del HTML
    _activarTab(complejo ? 'html' : 'wysiwyg');

    // Lógica de tabs
    document.querySelectorAll('.editor-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const to   = btn.dataset.tab;
        const from = document.querySelector('.editor-tab.active')?.dataset.tab;

        // Sincronizar: si se sale de wysiwyg, volcar a textarea
        if (from === 'wysiwyg' && _quill && !_esHtmlComplejo(_quill.root.innerHTML)) {
          document.getElementById('pl-cuerpo').value = _quill.root.innerHTML;
        }
        // Si se entra a wysiwyg, cargar desde textarea (solo si no es complejo)
        if (to === 'wysiwyg' && _quill) {
          const html = document.getElementById('pl-cuerpo').value;
          if (_esHtmlComplejo(html)) {
            // No cambiar de tab, mostrar alerta
            const box = document.getElementById('modal-body');
            let alerta = box.querySelector('.editor-alerta');
            if (!alerta) {
              alerta = document.createElement('div');
              alerta.className = 'editor-alerta modal-error';
              box.prepend(alerta);
            }
            alerta.textContent = 'El HTML de esta plantilla es demasiado complejo para el Editor Web. Usa Editor HTML.';
            setTimeout(() => alerta?.remove(), 3500);
            return;
          }
          _quill.root.innerHTML = html;
        }
        // Para preview: leer textarea (fuente de verdad)
        if (to === 'preview') {
          _renderPreview(document.getElementById('pl-cuerpo').value);
        }

        _activarTab(to);
      });
    });

    // Limpiar al cerrar modal (X, Cancelar, o Guardar exitoso)
    const overlay = document.getElementById('modal-overlay');
    const observer = new MutationObserver(() => {
      if (overlay.classList.contains('hidden')) {
        document.getElementById('modal-box').classList.remove('editor-xl');
        _quill = null;
        observer.disconnect();
      }
    });
    observer.observe(overlay, { attributes: true, attributeFilter: ['class'] });
  }

  function _renderPreview(html) {
    const sample = html
      .replace(/\{\{nombre\}\}/g, 'Juan Pérez')
      .replace(/\{\{link\}\}/g, '#vista-previa')
      .replace(/\{\{horas\}\}/g, '24')
      .replace(/\{\{anio\}\}/g, new Date().getFullYear());
    document.getElementById('preview-frame').srcdoc = sample;
  }

  function _getBodyHtml() {
    const active = document.querySelector('.editor-tab.active')?.dataset.tab;
    // Si está en wysiwyg y no es HTML complejo, sincronizar Quill → textarea primero
    if (active === 'wysiwyg' && _quill) {
      const quillHtml = _quill.root.innerHTML;
      if (!_esHtmlComplejo(quillHtml)) {
        document.getElementById('pl-cuerpo').value = quillHtml;
      }
    }
    // El textarea siempre es la fuente de verdad
    return document.getElementById('pl-cuerpo').value;
  }

  document.getElementById('btn-nueva-plantilla').addEventListener('click', () => {
    abrirModal('Nueva plantilla de correo', formPlantilla(), async () => {
      await api('/plantillas', { method: 'POST', body: JSON.stringify({
        clave:  document.getElementById('pl-clave').value.trim().replace(/\s+/g,'_'),
        nombre: document.getElementById('pl-nombre').value,
        asunto: document.getElementById('pl-asunto').value,
        cuerpo: _getBodyHtml()
      })});
      cargarPlantillas();
    });
    _initEditorTabs('');
  });

  async function editarPlantilla(id) {
    const p = await api(`/plantillas/${id}`);
    abrirModal('Editar plantilla', formPlantilla(p), async () => {
      await api(`/plantillas/${id}`, { method: 'PUT', body: JSON.stringify({
        nombre: document.getElementById('pl-nombre').value,
        asunto: document.getElementById('pl-asunto').value,
        cuerpo: _getBodyHtml(),
        activo: document.getElementById('pl-activo').value === '1'
      })});
      cargarPlantillas();
    });
    _initEditorTabs(p.cuerpo || '');
  }

  async function eliminarPlantilla(id) {
    if (!confirm('¿Eliminar esta plantilla? Esta acción no se puede deshacer.')) return;
    try {
      await api(`/plantillas/${id}`, { method: 'DELETE' });
      cargarPlantillas();
    } catch (e) { alert(e.message); }
  }

  // ── RECIBOS ───────────────────────────────────────────
  function verRecibo(idAporte) {
    const token = localStorage.getItem('fondo_token');
    // Descarga directamente el PDF
    const a = document.createElement('a');
    a.href = `${CONFIG.BASE_URL}/aportes/${idAporte}/recibo/pdf?token=${encodeURIComponent(token)}`;
    a.download = '';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function enviarRecibo(btn) {
    const id  = btn.dataset.id;
    const nom = btn.dataset.nom;
    if (!confirm(`¿Enviar soporte de pago a ${nom} por correo electrónico?`)) return;
    const orig = btn.innerHTML;
    btn.innerHTML = '⌛';
    btn.disabled = true;
    try {
      const r = await api(`/aportes/${id}/recibo/enviar`, { method: 'POST' });
      mostrarToast(r.simulado ? `Simulación — correo a ${r.destinatario}` : `Correo enviado a ${r.destinatario}`, 'ok', 5000);
    } catch (e) {
      mostrarToast(e.message, 'err', 5000);
    } finally {
      btn.innerHTML = orig;
      btn.disabled = false;
    }
  }

  // ── INIT ──────────────────────────────────────────────
  // ── EVENTOS ──────────────────────────────────────────────────────────────

  let _evIdActual = null;
  const MESES_EV = ['Enero','Febrero','Marzo','Abril','Mayo','Junio',
                    'Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

  async function cargarEventos() {
    const tbody = document.querySelector('#tabla-eventos tbody');
    tbody.innerHTML = '<tr><td colspan="9">Cargando...</td></tr>';
    document.getElementById('evento-detalle').classList.add('hidden');
    _evIdActual = null;
    try {
      const rows = await api('/eventos');
      if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9">No hay eventos registrados.</td></tr>';
        return;
      }
      tbody.innerHTML = rows.map(e => `<tr>
        <td><a href="#" class="link-ev-detalle" data-id="${e.id}" data-titulo="${e.titulo.replace(/"/g,'&quot;')}">${e.titulo}</a></td>
        <td>${fmtFecha(e.fecha)}</td>
        <td>${MESES_EV[(e.mes_corte||1)-1]} ${e.anio_corte}</td>
        <td class="td-r">${fmt(e.valor_por_cupo)}</td>
        <td class="td-r">${fmt(e.total_recaudado)}</td>
        <td class="td-r">${fmt(e.valor_costo)}</td>
        <td class="td-r" style="color:${Number(e.total_ganancia)>=0?'var(--green)':'var(--red)'}">${fmt(e.total_ganancia)}</td>
        <td>${badgeEstado(e.estado)}</td>
        <td style="display:flex;gap:.25rem">
          <button class="btn-icon" title="Editar"    onclick="Admin.editarEvento(${e.id})">&#9998;</button>
          <button class="btn-icon" title="Eliminar"  onclick="Admin.eliminarEvento(${e.id}, '${e.titulo.replace(/'/g,"\\'")}')">&#128465;</button>
        </td>
      </tr>`).join('');

      tbody.querySelectorAll('.link-ev-detalle').forEach(a => {
        a.addEventListener('click', ev => {
          ev.preventDefault();
          _abrirDetalleEvento(Number(a.dataset.id), a.dataset.titulo);
        });
      });
    } catch (e) { tbody.innerHTML = `<tr><td colspan="9">${e.message}</td></tr>`; }
  }

  async function _abrirDetalleEvento(idEvento, titulo) {
    _evIdActual = idEvento;
    const panel = document.getElementById('evento-detalle');
    document.getElementById('evento-detalle-titulo').textContent = `Participaciones — ${titulo}`;
    panel.classList.remove('hidden');
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    await _cargarParticipaciones(idEvento);
  }

  async function _cargarParticipaciones(idEvento) {
    const tbody = document.querySelector('#tabla-ev-participaciones tbody');
    tbody.innerHTML = '<tr><td colspan="8">Cargando...</td></tr>';
    try {
      const [[ev], parts] = await Promise.all([
        api(`/eventos/${idEvento}`).then(d => [d]),
        api(`/eventos/${idEvento}/participaciones`)
      ]);
      document.getElementById('ev-costo').value = ev.valor_costo || 0;

      if (parts.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8">Sin participaciones aún.</td></tr>';
        return;
      }
      tbody.innerHTML = parts.map(p => `<tr>
        <td>${p.nombres}</td>
        <td>${p.documento}</td>
        <td class="td-r">${p.cupos_base}</td>
        <td class="td-r">
          <input type="number" class="inp-cupos" min="1" value="${p.cupos}"
            style="width:60px;text-align:right" data-pid="${p.id}" />
        </td>
        <td class="td-r">${fmt(p.valor_total)}</td>
        <td>
          <select class="sel-estado-pago" data-pid="${p.id}">
            <option value="pendiente" ${p.estado_pago==='pendiente'?'selected':''}>Pendiente</option>
            <option value="pagado"    ${p.estado_pago==='pagado'   ?'selected':''}>Pagado</option>
          </select>
        </td>
        <td><input type="date" class="inp-fecha-pago" data-pid="${p.id}"
              value="${p.fecha_pago ? (p.fecha_pago instanceof Date ? p.fecha_pago.toISOString().slice(0,10) : String(p.fecha_pago).slice(0,10)) : ''}"
              style="width:130px" /></td>
        <td style="display:flex;gap:.3rem">
          <button class="btn-secondary btn-sm btn-ev-guardar" data-pid="${p.id}" title="Guardar">&#10003;</button>
          <button class="btn-icon btn-ev-eliminar" data-pid="${p.id}" title="Eliminar">&#128465;</button>
        </td>
      </tr>`).join('');

      tbody.querySelectorAll('.btn-ev-guardar').forEach(btn => {
        btn.addEventListener('click', () => _guardarParticipacion(idEvento, btn.dataset.pid));
      });
      tbody.querySelectorAll('.btn-ev-eliminar').forEach(btn => {
        btn.addEventListener('click', () => _eliminarParticipacion(idEvento, btn.dataset.pid));
      });
    } catch (e) { tbody.innerHTML = `<tr><td colspan="8">${e.message}</td></tr>`; }
  }

  async function _guardarParticipacion(idEvento, pid) {
    const fila   = document.querySelector(`.btn-ev-guardar[data-pid="${pid}"]`).closest('tr');
    const cupos  = Number(fila.querySelector('.inp-cupos').value);
    const estado = fila.querySelector('.sel-estado-pago').value;
    const fecha  = fila.querySelector('.inp-fecha-pago').value || null;
    try {
      await api(`/eventos/${idEvento}/participaciones/${pid}`, {
        method: 'PUT',
        body: JSON.stringify({ cupos, estado_pago: estado, fecha_pago: fecha })
      });
      mostrarToast('Participación actualizada.', 'ok');
      await _cargarParticipaciones(idEvento);
      cargarEventos();
    } catch (e) { mostrarToast(e.message, 'err'); }
  }

  async function _eliminarParticipacion(idEvento, pid) {
    if (!confirm('¿Eliminar esta participación?')) return;
    try {
      await api(`/eventos/${idEvento}/participaciones/${pid}`, { method: 'DELETE' });
      mostrarToast('Participación eliminada.', 'ok');
      _cargarParticipaciones(idEvento);
      cargarEventos();
    } catch (e) { mostrarToast(e.message, 'err'); }
  }

  function editarEvento(id) {
    api(`/eventos/${id}`).then(d => {
      const mesCorte  = d.mes_corte  || 1;
      const anioCorte = d.anio_corte || new Date().getFullYear();
      const body = `
        <div class="modal-error hidden"></div>
        <p style="font-size:.82rem;color:var(--gray-400);margin-bottom:.75rem">Año fiscal: <strong>${anioCorte}</strong></p>
        <div class="field"><label>Título</label>
          <input id="ev-ed-titulo" class="input" value="${d.titulo.replace(/"/g,'&quot;')}" /></div>
        <div class="field"><label>Mes de corte</label>
          <select id="ev-ed-mes" class="input">
            ${MESES_EV.map((m,i)=>`<option value="${i+1}" ${mesCorte===i+1?'selected':''}>${m}</option>`).join('')}
          </select></div>
        <div class="field"><label>Valor por cupo</label>
          <input id="ev-ed-valor" class="input" type="number" min="0" value="${d.valor_por_cupo}" /></div>
        <div class="field"><label>Costo del evento</label>
          <input id="ev-ed-costo" class="input" type="number" min="0" value="${d.valor_costo || 0}" /></div>
        <div class="field"><label>Estado</label>
          <select id="ev-ed-estado" class="input">
            <option value="activo"  ${d.estado==='activo' ?'selected':''}>Activo</option>
            <option value="cerrado" ${d.estado==='cerrado'?'selected':''}>Cerrado</option>
          </select></div>`;
      abrirModal('Editar evento', body, async () => {
        const titulo      = document.getElementById('ev-ed-titulo').value.trim();
        const mes_corte   = Number(document.getElementById('ev-ed-mes').value);
        const valor       = Number(document.getElementById('ev-ed-valor').value);
        const valor_costo = Number(document.getElementById('ev-ed-costo').value) || 0;
        const estado      = document.getElementById('ev-ed-estado').value;
        if (!titulo || !valor) throw new Error('Completa todos los campos obligatorios.');
        await api(`/eventos/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ titulo, mes_corte, valor_por_cupo: valor, valor_costo, estado })
        });
        mostrarToast('Evento actualizado.', 'ok');
        cargarEventos();
      });
    }).catch(e => mostrarToast(e.message, 'err'));
  }

  async function eliminarEvento(id, titulo) {
    if (!confirm(`¿Eliminar el evento "${titulo}"?\nSolo se puede eliminar si no tiene pagos registrados.`)) return;
    try {
      await api(`/eventos/${id}`, { method: 'DELETE' });
      mostrarToast('Evento eliminado.', 'ok');
      cargarEventos();
    } catch (e) { mostrarToast(e.message, 'err'); }
  }

  function _initEventos() {
    document.getElementById('btn-nuevo-evento').addEventListener('click', async () => {
      // Obtener mes_inicio del parámetro activo para mostrar el año fiscal
      let anioFiscal = new Date().getFullYear();
      try { const p = await api('/parametros'); const act = p.find(x=>x.estado==='activo'); if(act) anioFiscal = act.anio_fiscal; } catch(_){}
      const mesActual = new Date().getMonth() + 1;
      const body = `
        <div class="modal-error hidden"></div>
        <p style="font-size:.82rem;color:var(--gray-400);margin-bottom:.75rem">Año fiscal activo: <strong>${anioFiscal}</strong></p>
        <div class="field"><label>Título</label>
          <input id="ev-titulo" class="input" placeholder="Nombre del evento" /></div>
        <div class="field"><label>Mes de corte</label>
          <select id="ev-mes" class="input">
            ${MESES_EV.map((m,i)=>`<option value="${i+1}" ${mesActual===i+1?'selected':''}>${m}</option>`).join('')}
          </select></div>
        <div class="field"><label>Valor por cupo</label>
          <input id="ev-valor" class="input" type="number" min="1" placeholder="0" /></div>
        <div class="field"><label>Costo del evento</label>
          <input id="ev-costo-crear" class="input" type="number" min="0" placeholder="0" /></div>`;
      abrirModal('Nuevo evento', body, async () => {
        const titulo      = document.getElementById('ev-titulo').value.trim();
        const mes_corte   = Number(document.getElementById('ev-mes').value);
        const valor       = Number(document.getElementById('ev-valor').value);
        const valor_costo = Number(document.getElementById('ev-costo-crear').value) || 0;
        if (!titulo || !valor) throw new Error('Completa título y valor por cupo.');
        await api('/eventos', {
          method: 'POST',
          body: JSON.stringify({ titulo, mes_corte, valor_por_cupo: valor, valor_costo })
        });
        mostrarToast('Evento creado.', 'ok');
        cargarEventos();
      });
    });

    document.getElementById('btn-ev-guardar-costo').addEventListener('click', async () => {
      if (!_evIdActual) return;
      const valor_costo = Number(document.getElementById('ev-costo').value) || 0;
      try {
        await api(`/eventos/${_evIdActual}`, {
          method: 'PUT', body: JSON.stringify({ valor_costo })
        });
        mostrarToast('Costo actualizado.', 'ok');
        cargarEventos();
        _cargarParticipaciones(_evIdActual);
      } catch (e) { mostrarToast(e.message, 'err'); }
    });

    document.getElementById('btn-ev-agregar-part').addEventListener('click', async () => {
      if (!_evIdActual) return;
      // Cargar asociados y datos del evento
      const [asociados, evData] = await Promise.all([
        api('/usuarios').catch(() => []),
        api(`/eventos/${_evIdActual}`)
      ]);
      const yaInscritos = new Set((evData.participaciones || []).map(p => p.id_asociado));
      const disponibles = asociados.filter(u => u.rol !== 'admin' && !yaInscritos.has(u.id));

      const body = `
        <div class="modal-error hidden"></div>
        <div class="field"><label>Asociado</label>
          <select id="ev-part-asoc" class="input">
            <option value="">— Seleccionar —</option>
            ${disponibles.map(u => `<option value="${u.id}">${u.nombres} (${u.documento})</option>`).join('')}
          </select></div>
        <div class="field"><label>Cupos base <span id="ev-part-base-hint" style="color:var(--gray-400);font-size:.8rem"></span></label>
          <input id="ev-part-cupos-base" class="input" type="number" readonly disabled style="background:var(--gray-100)" /></div>
        <div class="field"><label>Cupos a participar</label>
          <input id="ev-part-cupos" class="input" type="number" min="1" value="1" /></div>
        <div class="field"><label>Valor total <span id="ev-part-valor-hint" style="font-weight:700;color:var(--navy)"></span></label></div>`;

      abrirModal('Agregar participación', body, async () => {
        const id_asociado = Number(document.getElementById('ev-part-asoc').value);
        const cupos       = Number(document.getElementById('ev-part-cupos').value);
        if (!id_asociado || cupos < 1) throw new Error('Selecciona un asociado y define los cupos.');
        await api(`/eventos/${_evIdActual}/participaciones`, {
          method: 'POST', body: JSON.stringify({ id_asociado, cupos })
        });
        mostrarToast('Participación registrada.', 'ok');
        _cargarParticipaciones(_evIdActual);
        cargarEventos();
      });

      // Carga cupos base al cambiar asociado
      document.getElementById('ev-part-asoc').addEventListener('change', async function() {
        const idAsoc = this.value;
        const hint   = document.getElementById('ev-part-base-hint');
        const inpBase= document.getElementById('ev-part-cupos-base');
        const inpCupos = document.getElementById('ev-part-cupos');
        if (!idAsoc) { inpBase.value = ''; hint.textContent = ''; return; }
        try {
          const d = await api(`/eventos/${_evIdActual}/cupos-base/${idAsoc}`);
          inpBase.value   = d.cupos_base;
          inpCupos.value  = d.cupos_base;
          hint.textContent= `(${fmt(d.valor_ahorro_mensual)} / ${fmt(d.monto_cupo)})`;
          _actualizarValorHint(evData.valor_por_cupo);
        } catch { inpBase.value = 1; inpCupos.value = 1; }
      });

      document.getElementById('ev-part-cupos').addEventListener('input', function() {
        _actualizarValorHint(evData.valor_por_cupo);
      });

      function _actualizarValorHint(valorCupo) {
        const cupos = Number(document.getElementById('ev-part-cupos').value) || 0;
        document.getElementById('ev-part-valor-hint').textContent = fmt(cupos * valorCupo);
      }
    });
  }

  // ── FIN EVENTOS ──────────────────────────────────────────────────────────

  function init() {
    // Inicializar filtro de fecha: primer día del mes actual → hoy
    const hoy    = new Date();
    const primerDia = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString().slice(0, 10);
    const hoyStr    = hoy.toISOString().slice(0, 10);
    const elDesde = document.getElementById('fil-fecha-desde');
    const elHasta = document.getElementById('fil-fecha-hasta');
    if (elDesde) elDesde.value = primerDia;
    if (elHasta) elHasta.value = hoyStr;
    iniciarReportes();
    _initEventos();
  }

  // ── POSTULACIONES ────────────────────────────────────────
  async function cargarPostulaciones() {
    const tbody = document.querySelector('#tabla-postulaciones tbody');
    tbody.innerHTML = '<tr><td colspan="7">Cargando...</td></tr>';
    let usuarios = [];
    try {
      usuarios = await api('/usuarios');
    } catch (_) {}
    try {
      const rows = await api('/postulaciones');
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="color:var(--gray-400)">Sin postulaciones registradas.</td></tr>';
        return;
      }
      tbody.innerHTML = rows.map(p => `
        <tr>
          <td>${p.nombres}</td>
          <td>${p.documento}</td>
          <td>${fmtFecha(p.fecha_solicitud)}</td>
          <td class="td-r"><strong>${fmt(p.monto_solicitado)}</strong></td>
          <td>${p.estado === 'Tramitado'
              ? badge('Tramitado', 'green')
              : badge('Solicitado', 'gray')}</td>
          <td style="font-size:.82rem;color:var(--gray-500);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
              title="${(p.observaciones||'').replace(/"/g,'&quot;')}">${p.observaciones || '—'}</td>
          <td style="white-space:nowrap">
            <button class="btn-icon" onclick="Admin.editarPostulacion(${p.id})" title="Editar">&#9998;</button>
            <button class="btn-icon" onclick="Admin.eliminarPostulacion(${p.id})" title="Eliminar" style="color:var(--red)">&#10006;</button>
          </td>
        </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="7">${e.message}</td></tr>`; }

    // Guardar lista de usuarios para el select del modal
    cargarPostulaciones._usuarios = usuarios;
  }

  function editarPostulacion(id) {
    api('/postulaciones').then(rows => {
      const p   = rows.find(r => r.id === id);
      if (!p) return mostrarToast('Postulación no encontrada.', 'err');
      const us  = cargarPostulaciones._usuarios || [];
      const optsUsuarios = us.map(u =>
        `<option value="${u.id}" ${u.id === p.id_asociado ? 'selected' : ''}>${u.nombres} (${u.documento})</option>`
      ).join('');
      abrirModal(`Editar postulación #${p.id}`, `
        <div class="modal-row">
          <div class="modal-field"><label>Asociado *</label>
            <select id="ep-usuario">${optsUsuarios}</select>
          </div>
          <div class="modal-field"><label>Fecha solicitud *</label>
            <input id="ep-fecha" type="date" value="${(p.fecha_solicitud||'').slice(0,10)}" />
          </div>
        </div>
        <div class="modal-row">
          <div class="modal-field"><label>Monto solicitado *</label>
            <input id="ep-monto" type="number" min="0" step="1000" value="${p.monto_solicitado}" />
          </div>
          <div class="modal-field"><label>Estado *</label>
            <select id="ep-estado">
              <option value="Solicitado" ${p.estado==='Solicitado'?'selected':''}>Solicitado</option>
              <option value="Tramitado"  ${p.estado==='Tramitado' ?'selected':''}>Tramitado</option>
            </select>
          </div>
        </div>
        <div class="modal-field"><label>Observaciones</label>
          <textarea id="ep-obs" rows="3" style="width:100%;resize:vertical">${p.observaciones||''}</textarea>
        </div>`,
        async () => {
          const monto = parseFloat(document.getElementById('ep-monto').value);
          if (!monto || monto <= 0) throw new Error('Ingresa un monto válido.');
          await api(`/postulaciones/${id}`, { method: 'PUT', body: JSON.stringify({
            id_asociado:     parseInt(document.getElementById('ep-usuario').value),
            fecha_solicitud: document.getElementById('ep-fecha').value,
            monto_solicitado: monto,
            estado:          document.getElementById('ep-estado').value,
            observaciones:   document.getElementById('ep-obs').value.trim() || null
          })});
          mostrarToast('Postulación actualizada.', 'ok');
          cargarPostulaciones();
        }
      );
    }).catch(e => mostrarToast(e.message, 'err'));
  }

  function eliminarPostulacion(id) {
    abrirModal(
      'Eliminar postulación',
      `<p style="font-size:.9rem;color:var(--gray-600);line-height:1.7">¿Confirmas eliminar la postulación <strong>#${id}</strong>?<br>Esta acción no se puede deshacer.</p>`,
      async () => {
        await api(`/postulaciones/${id}`, { method: 'DELETE' });
        mostrarToast('Postulación eliminada.', 'ok');
        cargarPostulaciones();
      }
    );
  }

  return {
    init,
    cargarDashboard,
    cargarUsuarios,
    editarUsuario,
    resetearPassword,
    enviarAcceso,
    cargarParametros,
    editarAfiliado,
    cargarLineas,
    editarLinea,
    eliminarLinea,
    cargarAportes,
    verRecibo,
    enviarRecibo,
    cargarCreditosAdmin,
    editarCredito,
    cargarPostulaciones,
    editarPostulacion,
    eliminarPostulacion,
    editarParametro,
    activarParametro,
    cargarPlantillas,
    editarPlantilla,
    eliminarPlantilla,
    cargarEventos,
    editarEvento,
    eliminarEvento
  };
})();
