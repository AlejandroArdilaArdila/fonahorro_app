const BingoAdmin = (() => {

  let _socket = null;
  let _sala   = null;
  let _cantados    = [];
  let _ultimoNum   = null;
  let _ultimaLetra = null;

  // ── Helper de API (usa el token de FonAhorro) ─────────────
  async function _api(path, options = {}) {
    const token = localStorage.getItem('fondo_token');
    const res = await fetch(CONFIG.BINGO_URL + path, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(options.headers || {})
      }
    });
    let data;
    try { data = await res.json(); } catch { data = {}; }
    if (!res.ok) throw new Error(data.message || data.error || `Error ${res.status}`);
    return data;
  }

  // ── Socket.IO ─────────────────────────────────────────────
  function _conectarSocket() {
    if (_socket?.connected) return;
    if (_socket) { _socket.disconnect(); _socket = null; }
    const token = localStorage.getItem('fondo_token');
    try {
      _socket = io(CONFIG.BINGO_URL, {
        auth: { token: 'Bearer ' + token },
        transports: ['websocket', 'polling']
      });
      _socket.on('connect', () => console.log('[Bingo] Socket conectado'));
      _socket.on('connect_error', e => console.warn('[Bingo] Socket error:', e.message));

      _socket.on('bingo_actualizado', ({ numeroGenerado }) => {
        _ultimoNum   = numeroGenerado;
        _ultimaLetra = _letraDe(numeroGenerado);
        if (!_cantados.includes(numeroGenerado)) _cantados.push(numeroGenerado);
        _refrescarJuego();
      });

      _socket.on('bingo_ganador', (data) => {
        if (data) {
          mostrarToast(`¡BINGO! — ${data.nombre} (cartón #${data.idCarton})`, 'ok', 6000);
          _cargarSalaActiva();
        }
      });

      _socket.on('usuarios_conectados', ({ total, usuarios }) => {
        const el    = document.getElementById('bingo-conectados-count');
        const lista = document.getElementById('bingo-conectados-lista');
        if (el) el.textContent = total;
        if (lista) {
          lista.innerHTML = usuarios.length === 0
            ? '<span style="color:var(--gray-400);font-size:.75rem">Ninguno</span>'
            : usuarios.map(u => `<span class="badge badge-gray" style="font-size:.72rem">${u.nombre || u.cedula}</span>`).join(' ');
        }
      });
    } catch (e) { console.warn('[Bingo] No se pudo conectar socket:', e.message); }
  }

  function _desconectarSocket() {
    if (_socket) { _socket.disconnect(); _socket = null; }
  }

  // ── Entry point ───────────────────────────────────────────
  async function cargar() {
    const sec = document.getElementById('view-bingo-admin');
    if (!sec) return;
    _renderLayout(sec);
    await Promise.all([_cargarSalaActiva(), _cargarParticipantes()]);
    _conectarSocket();
  }

  // ── Layout principal ──────────────────────────────────────
  function _renderLayout(sec) {
    sec.innerHTML = `
      <div class="view-header">
        <h1>🎱 Bingo</h1>
      </div>

      <div class="bingo-tabs">
        <button class="bingo-tab active" data-tab="juego">Control del juego</button>
        <button class="bingo-tab"        data-tab="participantes">Participantes</button>
      </div>

      <!-- TAB JUEGO -->
      <div id="bingo-tab-juego" class="bingo-tab-content">
        <div id="bingo-sala-banner"></div>
        <div id="bingo-juego-main" class="hidden">
          <div class="bingo-juego-grid">

            <div class="bingo-control-panel">
              <div class="bingo-ultimo-card">
                <div class="bingo-ultimo-letra" id="bingo-ul">—</div>
                <div class="bingo-ultimo-num"   id="bingo-un">—</div>
                <div class="bingo-count-row">
                  <span id="bingo-cnt">0</span> / 75 cantados
                </div>
              </div>

              <button class="btn-primary bingo-btn-cantar" id="btn-bingo-cantar">
                🎱 Cantar número
              </button>

              <div class="bingo-conectados-card">
                <div class="bingo-conectados-titulo">Conectados ahora</div>
                <div class="bingo-conectados-num" id="bingo-conectados-count">0</div>
                <div id="bingo-conectados-lista" style="margin-top:.4rem;display:flex;flex-wrap:wrap;gap:.3rem"></div>
              </div>

              <button class="btn-secondary" id="btn-bingo-liberar"
                style="width:100%;font-size:.82rem;color:var(--red);border-color:var(--red)">
                Liberar / resetear bingo
              </button>
            </div>

            <div>
              <div style="background:var(--white);border-radius:var(--radius-lg);border:1.5px solid var(--gray-200);padding:1rem;margin-bottom:1rem">
                <div id="bingo-tablero"></div>
              </div>
              <div style="background:var(--white);border-radius:var(--radius-lg);border:1.5px solid var(--gray-200);padding:1rem">
                <div style="font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--navy);margin-bottom:.75rem">
                  Top cartones más cerca del bingo
                </div>
                <div id="bingo-top"></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB PARTICIPANTES -->
      <div id="bingo-tab-participantes" class="bingo-tab-content hidden">
        <div class="view-header" style="margin-top:1rem">
          <h2 style="font-size:1rem">Participantes</h2>
          <div style="display:flex;gap:.5rem">
            <button class="btn-secondary" id="btn-bingo-reload-part" style="font-size:.82rem">↺ Recargar</button>
            <button class="btn-primary"   id="btn-bingo-nuevo-part">+ Nuevo participante</button>
          </div>
        </div>
        <div class="table-wrap">
          <table id="tabla-bingo-part">
            <thead><tr>
              <th>Nombre</th>
              <th>Cédula</th>
              <th class="th-r">Cartones asignados</th>
              <th>Acciones</th>
            </tr></thead>
            <tbody><tr><td colspan="4">Cargando...</td></tr></tbody>
          </table>
        </div>
      </div>`;

    sec.querySelectorAll('.bingo-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        sec.querySelectorAll('.bingo-tab').forEach(t => t.classList.remove('active'));
        sec.querySelectorAll('.bingo-tab-content').forEach(c => c.classList.add('hidden'));
        tab.classList.add('active');
        document.getElementById(`bingo-tab-${tab.dataset.tab}`).classList.remove('hidden');
      });
    });

    document.getElementById('btn-bingo-cantar').addEventListener('click', _cantarNumero);
    document.getElementById('btn-bingo-liberar').addEventListener('click', _liberarBingo);
    document.getElementById('btn-bingo-nuevo-part').addEventListener('click', _modalNuevoParticipante);
    document.getElementById('btn-bingo-reload-part').addEventListener('click', _cargarParticipantes);
  }

  // ── Toggle estado ─────────────────────────────────────────
  async function _toggleEstado() {
    const btn = document.getElementById('btn-bingo-toggle');
    if (btn) { btn.disabled = true; btn.textContent = '...'; }
    try {
      const data = await _api('/api/bingo/toggleEstado', { method: 'POST' });
      mostrarToast(data.message, 'ok');
      _cantados = []; _ultimoNum = null; _ultimaLetra = null;
      await _cargarSalaActiva();
    } catch (e) { mostrarToast(e.message, 'err'); }
    finally { if (btn) { btn.disabled = false; } }
  }

  // ── Sala activa ───────────────────────────────────────────
  async function _cargarSalaActiva() {
    const banner = document.getElementById('bingo-sala-banner');
    const main   = document.getElementById('bingo-juego-main');
    if (!banner) return;

    try {
      _sala = await _api('/api/bingo/salaActiva');
      const numerosRaw = await _api('/api/bingo/getNumerosCantados', { method: 'POST' });
      _cantados = Array.isArray(numerosRaw) ? numerosRaw : [];

      if (_cantados.length > 0) {
        _ultimoNum   = _cantados[_cantados.length - 1];
        _ultimaLetra = _letraDe(_ultimoNum);
      } else {
        _ultimoNum = null; _ultimaLetra = null;
      }

      const ganadorTag = _sala.cantado
        ? `<span style="background:var(--gold-dark);color:#fff;padding:.2rem .7rem;border-radius:20px;font-size:.75rem;font-weight:700">¡Con ganador!</span>`
        : `<span style="background:rgba(255,255,255,.18);padding:.2rem .7rem;border-radius:20px;font-size:.75rem">${_cantados.length}/75 números</span>`;

      banner.innerHTML = `
        <div style="background:var(--navy);color:#fff;padding:1rem 1.5rem;border-radius:var(--radius-lg);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem">
          <div>
            <div style="font-size:.68rem;opacity:.7;text-transform:uppercase;letter-spacing:.05em">Bingo activo</div>
            <div style="font-size:1.1rem;font-weight:700;margin-top:.1rem">${_sala.titulo || 'Sin título'}</div>
            <div style="font-size:.8rem;opacity:.75;margin-top:.15rem">${_sala.fecha ? new Date(_sala.fecha).toLocaleDateString('es-CO',{day:'2-digit',month:'long',year:'numeric'}) : ''}</div>
          </div>
          <div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap">
            ${ganadorTag}
            <button id="btn-bingo-toggle" class="btn-secondary"
              style="font-size:.78rem;color:var(--red);border-color:var(--red);padding:.3rem .8rem">
              ⏸ Desactivar bingo
            </button>
          </div>
        </div>`;

      document.getElementById('btn-bingo-toggle').addEventListener('click', _toggleEstado);
      main.classList.remove('hidden');
      _renderTablero();
      _renderUltimo();
      await _cargarTop();
    } catch {
      // Sin sala activa — buscar si hay salas inactivas para reactivar
      _sala = null; _cantados = []; _ultimoNum = null; _ultimaLetra = null;
      let btnExtra = '';
      try {
        const inactivas = await _api('/api/bingo/ultimaSala');
        if (inactivas) btnExtra = `<button class="btn-secondary" id="btn-bingo-reactivar" style="font-size:.82rem">↺ Reactivar "${inactivas.titulo}"</button>`;
      } catch { /* sin sala previa */ }

      banner.innerHTML = `
        <div style="background:var(--white);border-radius:var(--radius-lg);border:1.5px solid var(--gray-200);padding:1.5rem;margin-bottom:1rem">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.75rem">
            <p style="color:var(--gray-400);font-size:.9rem;margin:0">El bingo está <strong>inactivo</strong>. Los usuarios no pueden acceder.</p>
            <div style="display:flex;gap:.5rem;flex-wrap:wrap">
              ${btnExtra}
              <button class="btn-primary" id="btn-bingo-crear-sala">+ Crear nueva sala</button>
            </div>
          </div>
        </div>`;

      if (main) main.classList.add('hidden');
      document.getElementById('btn-bingo-crear-sala').addEventListener('click', _modalCrearSala);
      const btnReact = document.getElementById('btn-bingo-reactivar');
      if (btnReact) btnReact.addEventListener('click', _toggleEstado);
    }
  }

  function _refrescarJuego() {
    _renderTablero();
    _renderUltimo();
    _cargarTop();
  }

  // ── Tablero ───────────────────────────────────────────────
  function _renderTablero() {
    const el = document.getElementById('bingo-tablero');
    if (!el) return;
    const cantadosSet = new Set(_cantados);
    const cols   = ['B','I','N','G','O'];
    const rangos = { B:[1,15], I:[16,30], N:[31,45], G:[46,60], O:[61,75] };

    let html = '<div class="bingo-grid">';
    cols.forEach(l => { html += `<div class="bingo-th">${l}</div>`; });
    for (let row = 0; row < 15; row++) {
      cols.forEach(l => {
        const n       = rangos[l][0] + row;
        const cantado  = cantadosSet.has(n);
        const esUltimo = n === _ultimoNum;
        html += `<div class="bingo-cell${cantado ? ' cantado' : ''}${esUltimo ? ' ultimo' : ''}">${n}</div>`;
      });
    }
    html += '</div>';
    el.innerHTML = html;
  }

  function _renderUltimo() {
    const elN = document.getElementById('bingo-un');
    const elL = document.getElementById('bingo-ul');
    const elC = document.getElementById('bingo-cnt');
    if (elN) elN.textContent = _ultimoNum ?? '—';
    if (elL) elL.textContent = _ultimaLetra ?? '—';
    if (elC) elC.textContent = _cantados.length;
  }

  function _letraDe(n) {
    if (n <= 15) return 'B';
    if (n <= 30) return 'I';
    if (n <= 45) return 'N';
    if (n <= 60) return 'G';
    return 'O';
  }

  // ── Cantar ────────────────────────────────────────────────
  async function _cantarNumero() {
    const btn = document.getElementById('btn-bingo-cantar');
    if (btn) { btn.disabled = true; btn.textContent = 'Cantando...'; }
    try {
      const data = await _api('/api/bingo/cantarNumero', { method: 'POST' });
      _ultimoNum   = data.numero;
      _ultimaLetra = data.letra || _letraDe(data.numero);
      if (!_cantados.includes(data.numero)) _cantados.push(data.numero);
      _refrescarJuego();
    } catch (e) { mostrarToast(e.message, 'err'); }
    finally {
      if (btn) { btn.disabled = false; btn.textContent = '🎱 Cantar número'; }
    }
  }

  // ── Liberar ───────────────────────────────────────────────
  async function _liberarBingo() {
    if (!confirm('¿Liberar el bingo? Esto eliminará el ganador declarado.')) return;
    try {
      await _api('/api/bingo/liberarBingo', { method: 'POST' });
      mostrarToast('Bingo liberado.', 'ok');
      _cantados = []; _ultimoNum = null; _ultimaLetra = null;
      await _cargarSalaActiva();
    } catch (e) { mostrarToast(e.message, 'err'); }
  }

  // ── Top cercanos ──────────────────────────────────────────
  async function _cargarTop() {
    const el = document.getElementById('bingo-top');
    if (!el) return;
    try {
      const data = await _api('/api/bingo/topCartonesCercanos');
      const top  = Array.isArray(data) ? data : [];
      if (top.length === 0) {
        el.innerHTML = '<p style="color:var(--gray-400);font-size:.85rem">Sin cartones generados aún.</p>';
        return;
      }
      const medallas = ['🥇','🥈','🥉'];
      el.innerHTML = top.map((c, i) => `
        <div style="display:flex;align-items:center;gap:.75rem;padding:.55rem 0;${i > 0 ? 'border-top:1px solid var(--gray-100)' : ''}">
          <span style="font-size:1.4rem">${medallas[i] || (i+1)}</span>
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:.88rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.nombre || c.cedula}</div>
            <div style="font-size:.72rem;color:var(--gray-400)">Cartón #${c.idCarton} · ${c.faltantes} faltantes</div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-weight:700;color:var(--green);font-size:1rem">${c.cantados}</div>
            <div style="font-size:.68rem;color:var(--gray-400)">cantados</div>
          </div>
        </div>`).join('');
    } catch { el.innerHTML = '<p style="color:var(--gray-400);font-size:.85rem">Sin datos.</p>'; }
  }

  // ── Modal crear sala ──────────────────────────────────────
  function _modalCrearSala() {
    abrirModal('Crear sala de Bingo', `
      <div class="modal-error hidden"></div>
      <div class="field"><label>Título del bingo</label>
        <input id="bs-titulo" class="input" placeholder="Ej: Bingo junio 2026" /></div>
      <div class="field"><label>Fecha</label>
        <input id="bs-fecha" class="input" type="date" value="${new Date().toISOString().slice(0,10)}" /></div>`,
    async () => {
      const titulo = document.getElementById('bs-titulo').value.trim();
      const fecha  = document.getElementById('bs-fecha').value;
      if (!titulo || !fecha) throw new Error('Completa todos los campos.');
      await _api('/api/bingo/crearSala', {
        method: 'POST',
        body: JSON.stringify({ titulo, fecha, estado: 1 })
      });
      mostrarToast('Sala creada.', 'ok');
      await _cargarSalaActiva();
    });
  }

  // ── Participantes ─────────────────────────────────────────
  async function _cargarParticipantes() {
    const tbody = document.querySelector('#tabla-bingo-part tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="4">Cargando...</td></tr>';
    try {
      const rows = await _api('/api/user/listar');
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="4">No hay participantes registrados.</td></tr>';
        return;
      }
      tbody.innerHTML = rows.map(u => `
        <tr>
          <td>${u.nombre}${u.es_admin ? ' <span class="badge badge-gray" style="font-size:.65rem">admin</span>' : ''}</td>
          <td>${u.cedula}</td>
          <td class="td-r"><strong>${u.cartones}</strong></td>
          <td style="display:flex;gap:.3rem;flex-wrap:wrap">
            <button class="btn-sm btn-secondary" onclick="BingoAdmin.agregarCarton('${u.cedula}','${u.nombre.replace(/'/g,"\\'")}')">+ Cartón</button>
            <button class="btn-sm btn-secondary" onclick="BingoAdmin.quitarCarton('${u.cedula}','${u.nombre.replace(/'/g,"\\'")}',${u.cartones})">- Cartón</button>
            <button class="btn-sm btn-secondary" onclick="BingoAdmin.generarCartones('${u.cedula}')">🎱 Generar</button>
            <button class="btn-sm btn-secondary" onclick="BingoAdmin.cambiarPass('${u.cedula}','${u.nombre.replace(/'/g,"\\'")}')">🔑 Pass</button>
          </td>
        </tr>`).join('');
    } catch (e) { tbody.innerHTML = `<tr><td colspan="4" style="color:var(--red)">${e.message}</td></tr>`; }
  }

  // ── Modal nuevo participante ──────────────────────────────
  function _modalNuevoParticipante() {
    abrirModal('Nuevo participante de Bingo', `
      <div class="modal-error hidden"></div>
      <div class="field"><label>Nombre completo</label>
        <input id="bp-nombre"   class="input" placeholder="Nombre completo" /></div>
      <div class="field"><label>Cédula</label>
        <input id="bp-cedula"   class="input" type="number" placeholder="Número de cédula" /></div>
      <div class="field"><label>Contraseña inicial</label>
        <input id="bp-pass"     class="input" type="password" placeholder="Contraseña" /></div>
      <div class="field"><label>Número de cartones asignados</label>
        <input id="bp-cartones" class="input" type="number" min="1" value="1" /></div>`,
    async () => {
      const nombre   = document.getElementById('bp-nombre').value.trim();
      const cedula   = document.getElementById('bp-cedula').value.trim();
      const password = document.getElementById('bp-pass').value;
      const cartones = parseInt(document.getElementById('bp-cartones').value) || 1;
      if (!nombre || !cedula || !password) throw new Error('Completa todos los campos.');
      await _api('/api/user/register', {
        method: 'POST',
        body: JSON.stringify({ nombre, cedula, password, cartones })
      });
      mostrarToast('Participante registrado.', 'ok');
      _cargarParticipantes();
    });
  }

  // ── Acciones públicas ─────────────────────────────────────
  async function agregarCarton(cedula, nombre) {
    abrirModal('Agregar cartones', `
      <div class="modal-error hidden"></div>
      <p style="margin-bottom:.75rem;font-size:.9rem"><strong>${nombre}</strong> (${cedula})</p>
      <div class="field"><label>Cantidad a agregar</label>
        <input id="bp-inc" class="input" type="number" min="1" value="1" /></div>`,
    async () => {
      const inc = parseInt(document.getElementById('bp-inc').value) || 1;
      if (inc < 1) throw new Error('Ingresa un número mayor a 0.');
      await _api('/api/user/addCarton', { method: 'POST', body: JSON.stringify({ cedulaUsuario: cedula, incremento: inc }) });
      mostrarToast(`+${inc} cartón(es) agregado(s).`, 'ok');
      _cargarParticipantes();
    });
  }

  async function quitarCarton(cedula, nombre, actual) {
    abrirModal('Quitar cartones', `
      <div class="modal-error hidden"></div>
      <p style="margin-bottom:.75rem;font-size:.9rem"><strong>${nombre}</strong> (${cedula}) — tiene <strong>${actual}</strong> cartones</p>
      <div class="field"><label>Cantidad a quitar</label>
        <input id="bp-dec" class="input" type="number" min="1" max="${actual}" value="1" /></div>`,
    async () => {
      const dec = parseInt(document.getElementById('bp-dec').value) || 1;
      if (dec < 1) throw new Error('Ingresa un número mayor a 0.');
      await _api('/api/user/subtractCarton', { method: 'POST', body: JSON.stringify({ cedulaUsuario: cedula, decremento: dec }) });
      mostrarToast(`-${dec} cartón(es) removido(s).`, 'ok');
      _cargarParticipantes();
    });
  }

  async function generarCartones(cedula) {
    try {
      const data = await _api('/api/bingo/crearCartonesUsuario', {
        method: 'POST',
        body: JSON.stringify({ cedulaUsuario: cedula })
      });
      mostrarToast(data.message || 'Cartones generados.', 'ok');
    } catch (e) { mostrarToast(e.message, 'err'); }
  }

  function cambiarPass(cedula, nombre) {
    abrirModal('Cambiar contraseña', `
      <div class="modal-error hidden"></div>
      <p style="margin-bottom:.75rem;font-size:.9rem">Cambiar contraseña de <strong>${nombre}</strong> (${cedula})</p>
      <div class="field"><label>Nueva contraseña</label>
        <input id="bp-new-pass"  class="input" type="password" placeholder="Nueva contraseña" /></div>
      <div class="field"><label>Confirmar contraseña</label>
        <input id="bp-conf-pass" class="input" type="password" placeholder="Confirmar contraseña" /></div>`,
    async () => {
      const np = document.getElementById('bp-new-pass').value;
      const cp = document.getElementById('bp-conf-pass').value;
      if (!np) throw new Error('Ingresa la nueva contraseña.');
      if (np !== cp) throw new Error('Las contraseñas no coinciden.');
      await _api('/api/user/changePassword', { method: 'POST', body: JSON.stringify({ cedula, passwordNueva: np }) });
      mostrarToast('Contraseña actualizada.', 'ok');
    });
  }

  function destruir() { _desconectarSocket(); }

  return { cargar, destruir, agregarCarton, quitarCarton, generarCartones, cambiarPass };
})();
