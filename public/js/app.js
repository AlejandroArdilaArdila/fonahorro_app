const App = (() => {

  // Mapa: nombre-de-vista → función que carga datos
  const cargadores = {
    // Admin
    'dashboard':      () => Admin.cargarDashboard(),
    'usuarios':       () => Admin.cargarUsuarios(),
    'parametros':     () => Admin.cargarParametros(),
    'lineas':         () => Admin.cargarLineas(),
    'aportes-admin':  () => Admin.cargarAportes(),
    'creditos-admin':   () => Admin.cargarCreditosAdmin(),
    'postulaciones':    () => Admin.cargarPostulaciones(),
    'eventos-admin':  () => Admin.cargarEventos(),
    'reportes':       () => {},
    'plantillas':     () => Admin.cargarPlantillas(),
    'bingo-admin':    () => BingoAdmin.cargar(),
    // Usuario
    'mi-resumen':     () => Usuario.cargarResumen(),
    'mis-aportes':    () => Usuario.cargarMisAportes(),
    'mi-credito':     () => Usuario.cargarMiCredito(),
    'mis-eventos':    () => Usuario.cargarMisEventos(),
    'bingo-juego':    () => BingoJuego.cargar()
  };

  function mostrarVista(nombre) {
    // Ocultar todas las vistas
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    // Desactivar todos los nav-items
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    // Mostrar la vista pedida
    const sec = document.getElementById(`view-${nombre}`);
    if (sec) sec.classList.remove('hidden');

    // Activar el nav-item correspondiente
    const link = document.querySelector(`.nav-item[data-view="${nombre}"]`);
    if (link) link.classList.add('active');

    // Llamar al cargador de datos si existe
    if (cargadores[nombre]) cargadores[nombre]();
  }

  function iniciar() {
    if (!Auth.iniciado()) {
      document.getElementById('login-screen').classList.remove('hidden');
      document.getElementById('app-screen').classList.add('hidden');
      return;
    }

    const usuario = Auth.getUser();

    // Mostrar la pantalla principal
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-screen').classList.remove('hidden');

    // Nombre en sidebar
    document.getElementById('user-name').textContent = usuario.nombres;

    // Mostrar nav según rol
    if (Auth.isAdmin()) {
      document.getElementById('nav-admin').classList.remove('hidden');
      document.getElementById('nav-usuario').classList.add('hidden');
      mostrarVista('dashboard');
      Admin.init();
      _actualizarNavBingo();
    } else {
      document.getElementById('nav-admin').classList.add('hidden');
      document.getElementById('nav-usuario').classList.remove('hidden');
      mostrarVista('mi-resumen');
      _actualizarNavBingo();
    }

    // Delegación de clics en nav
    document.querySelectorAll('.nav-item').forEach(link => {
      link.onclick = (e) => {
        e.preventDefault();
        mostrarVista(link.dataset.view);
      };
    });
  }

  // Muestra u oculta los ítems Bingo en el nav según si hay sala activa
  async function _actualizarNavBingo() {
    const navItems = document.querySelectorAll('.nav-item[data-view="bingo-juego"]');
    if (!navItems.length) return;
    try {
      const res = await fetch(CONFIG.BINGO_URL + '/api/bingo/salaActiva', {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('fondo_token') }
      });
      navItems.forEach(item => item.classList.toggle('hidden', !res.ok));
    } catch {
      navItems.forEach(item => item.classList.add('hidden'));
    }
  }

  // ── Hamburger móvil ──────────────────────────────────────
  (function _initHamburger() {
    const sidebar  = document.getElementById('sidebar');
    const overlay  = document.getElementById('sidebar-overlay');
    const btnHamb  = document.getElementById('btn-hamburger');
    if (!btnHamb) return;

    function openSidebar()  { sidebar.classList.add('open');    overlay.classList.add('visible'); }
    function closeSidebar() { sidebar.classList.remove('open'); overlay.classList.remove('visible'); }

    btnHamb.addEventListener('click', () =>
      sidebar.classList.contains('open') ? closeSidebar() : openSidebar()
    );
    overlay.addEventListener('click', closeSidebar);

    // Cerrar al elegir una opción
    document.querySelectorAll('.nav-item').forEach(link => {
      link.addEventListener('click', closeSidebar);
    });
  })();

  // Arrancar al cargar la página
  document.addEventListener('DOMContentLoaded', () => {
    if (Auth.iniciado()) {
      iniciar();
    }
  });

  return { iniciar, mostrarVista, actualizarNavBingo: _actualizarNavBingo };
})();
