const Auth = (() => {
  function getUser()  { const u = localStorage.getItem('fondo_user');  return u ? JSON.parse(u) : null; }
  function getToken() { return localStorage.getItem('fondo_token'); }
  function isAdmin()  { const u = getUser(); return u && u.rol === 'admin'; }

  function guardar(token, usuario) {
    localStorage.setItem('fondo_token', token);
    localStorage.setItem('fondo_user',  JSON.stringify(usuario));
  }

  function cerrar() {
    localStorage.removeItem('fondo_token');
    localStorage.removeItem('fondo_user');
  }

  async function login(documento, password) {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ documento, password })
    });
    guardar(data.token, data.usuario);
    return data.usuario;
  }

  function iniciado() {
    if (!getToken() || !getUser()) return false;
    try {
      const payload = JSON.parse(atob(getToken().split('.')[1]));
      return payload.exp * 1000 > Date.now();
    } catch { return false; }
  }

  return { login, cerrar, getUser, getToken, isAdmin, iniciado };
})();

// Formulario de login
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');
  errEl.textContent = '';
  try {
    const doc  = document.getElementById('login-doc').value.trim();
    const pass = document.getElementById('login-pass').value;
    await Auth.login(doc, pass);
    App.iniciar();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

document.getElementById('btn-logout').addEventListener('click', () => {
  Auth.cerrar();
  document.getElementById('app-screen').classList.add('hidden');
  document.getElementById('login-screen').classList.remove('hidden');
});

// ── Cambiar contraseña (usuario autenticado) ──
document.getElementById('btn-cambiar-pass').addEventListener('click', () => {
  abrirModal(
    'Cambiar contraseña',
    `<div class="modal-field">
       <label>Contraseña actual *</label>
       <input id="cp-actual" type="password" placeholder="Contraseña actual" autocomplete="current-password" />
     </div>
     <div class="modal-field" style="margin-top:.6rem">
       <label>Nueva contraseña *</label>
       <input id="cp-nueva" type="password" placeholder="Mínimo 6 caracteres" autocomplete="new-password" />
     </div>
     <div class="modal-field" style="margin-top:.6rem">
       <label>Confirmar nueva contraseña *</label>
       <input id="cp-confirma" type="password" placeholder="Repite la nueva contraseña" autocomplete="new-password" />
     </div>`,
    async () => {
      const actual   = document.getElementById('cp-actual').value;
      const nueva    = document.getElementById('cp-nueva').value;
      const confirma = document.getElementById('cp-confirma').value;
      if (!actual)              throw new Error('Ingresa tu contraseña actual.');
      if (!nueva || nueva.length < 6) throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
      if (nueva !== confirma)   throw new Error('Las contraseñas no coinciden.');
      await api('/auth/cambiar-password', { method: 'PUT', body: JSON.stringify({ password_actual: actual, password_nueva: nueva }) });
      mostrarToast('Contraseña cambiada correctamente.', 'ok');
    }
  );
});

// ── Flujo recuperar contraseña ──
(function () {
  const loginCard  = document.querySelector('#login-screen .login-card');
  const panelRec   = document.getElementById('panel-recuperar');
  const recDoc     = document.getElementById('rec-doc');
  const recMsg     = document.getElementById('rec-msg');
  const btnEnviar  = document.getElementById('btn-rec-enviar');

  document.getElementById('link-recuperar').addEventListener('click', (e) => {
    e.preventDefault();
    loginCard.classList.add('hidden');
    panelRec.classList.remove('hidden');
    recDoc.value = '';
    recMsg.className = 'hidden';
    recMsg.textContent = '';
  });

  document.getElementById('link-volver-login').addEventListener('click', (e) => {
    e.preventDefault();
    panelRec.classList.add('hidden');
    loginCard.classList.remove('hidden');
  });

  btnEnviar.addEventListener('click', async () => {
    const doc = recDoc.value.trim();
    recMsg.className = 'hidden';
    recMsg.textContent = '';

    if (!doc) {
      recMsg.textContent = 'Ingresa tu número de documento.';
      recMsg.className = 'err';
      return;
    }

    btnEnviar.disabled = true;
    btnEnviar.textContent = 'Enviando…';

    try {
      const res  = await fetch(`${CONFIG.BASE_URL}/auth/recuperar-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documento: doc })
      });
      const data = await res.json();
      recMsg.textContent = data.mensaje || 'Si el documento existe en nuestra base de datos, recibirás un correo con instrucciones.';
      recMsg.className = 'ok';
    } catch {
      recMsg.textContent = 'Error de conexión. Intenta de nuevo.';
      recMsg.className = 'err';
    } finally {
      btnEnviar.disabled = false;
      btnEnviar.textContent = 'Enviar instrucciones';
    }
  });
})();
