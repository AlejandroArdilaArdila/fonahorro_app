// Formatear moneda
function fmt(valor) {
  if (valor === null || valor === undefined) return '—';
  return Number(valor).toLocaleString('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 });
}

// Formatear fecha
function fmtFecha(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('es-CO');
}

// Petición autenticada
async function api(path, options = {}) {
  const token = localStorage.getItem('fondo_token');
  const res = await fetch(CONFIG.BASE_URL + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(options.headers || {})
    }
  });
  const data = await res.json();
  if (!res.ok) {
    const esExpiracion = res.status === 401 ||
      (res.status === 403 && /token|acceso denegado/i.test(data.error || ''));
    if (esExpiracion) _sesionExpirada();
    throw new Error(data.error || 'Error en la petición');
  }
  return data;
}

let _sesionExpiradaActiva = false;
function _sesionExpirada() {
  if (_sesionExpiradaActiva) return;
  _sesionExpiradaActiva = true;
  localStorage.removeItem('fondo_token');
  localStorage.removeItem('fondo_user');
  mostrarToast('Sesión expirada. Ingresa nuevamente.', 'err', 4000);
  setTimeout(() => {
    _sesionExpiradaActiva = false;
    const appEl   = document.getElementById('app-screen');
    const loginEl = document.getElementById('login-screen');
    if (appEl)   appEl.classList.add('hidden');
    if (loginEl) loginEl.classList.remove('hidden');
    const errEl = document.getElementById('login-error');
    if (errEl) {
      errEl.textContent = 'Tu sesión expiró. Por favor ingresa nuevamente.';
      errEl.classList.remove('hidden');
    }
    const passEl = document.getElementById('login-pass');
    if (passEl) passEl.value = '';
  }, 1500);
}

// Mostrar modal genérico  (extraClass: clase CSS opcional para #modal-box)
function abrirModal(titulo, bodyHTML, onConfirm, extraClass) {
  const box = document.getElementById('modal-box');
  document.getElementById('modal-title').textContent = titulo;
  document.getElementById('modal-body').innerHTML = bodyHTML;
  document.getElementById('modal-overlay').classList.remove('hidden');
  if (extraClass) box.classList.add(extraClass);

  const confirm = document.getElementById('modal-confirm');
  const cancel  = document.getElementById('modal-cancel');
  const close   = document.getElementById('modal-close');

  // Siempre resetear el botón al abrir (puede quedar deshabilitado de un envío anterior)
  confirm.disabled = false;
  confirm.textContent = 'Guardar';

  const cleanup = () => {
    document.getElementById('modal-overlay').classList.add('hidden');
    if (extraClass) box.classList.remove(extraClass);
  };

  confirm.onclick = async () => {
    try {
      await onConfirm();
      cleanup();
    } catch (e) {
      const err = document.querySelector('#modal-body .modal-error');
      if (err) err.textContent = e.message;
      else {
        const d = document.createElement('div');
        d.className = 'modal-error';
        d.textContent = e.message;
        document.getElementById('modal-body').prepend(d);
      }
    }
  };
  cancel.onclick = cleanup;
  close.onclick  = cleanup;
}

// Toast de notificación  (tipo: 'ok' | 'err')
function mostrarToast(msg, tipo = 'ok', duracion = 4000) {
  let c = document.getElementById('toast-container');
  if (!c) {
    c = document.createElement('div');
    c.id = 'toast-container';
    document.body.appendChild(c);
  }
  const t = document.createElement('div');
  t.className = 'toast' + (tipo === 'err' ? ' err' : '');
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transform = 'translateX(16px)';
    setTimeout(() => t.remove(), 320);
  }, duracion);
}

// Badge de estado
function badge(texto, tipo) {
  return `<span class="badge badge-${tipo}">${texto}</span>`;
}

function badgeEstado(estado) {
  if (estado === 'activo')   return badge('Activo',   'green');
  if (estado === 'inactivo') return badge('Inactivo', 'gray');
  if (estado === 'pagado')   return badge('Pagado',   'navy');
  if (estado === 'castigado')return badge('Castigado','red');
  return badge(estado, 'gray');
}
