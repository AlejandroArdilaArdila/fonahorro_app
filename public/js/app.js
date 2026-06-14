const App = (() => {

  // Mapa: nombre-de-vista → función que carga datos
  const cargadores = {
    // Admin
    'dashboard':      () => Admin.cargarDashboard(),
    'usuarios':       () => Admin.cargarUsuarios(),
    'parametros':     () => Admin.cargarParametros(),
    'lineas':         () => Admin.cargarLineas(),
    'aportes-admin':  () => Admin.cargarAportes(),
    'creditos-admin': () => Admin.cargarCreditosAdmin(),
    'eventos-admin':  () => Admin.cargarEventos(),
    'reportes':       () => {},
    'plantillas':     () => Admin.cargarPlantillas(),
    // Usuario
    'mi-resumen':     () => Usuario.cargarResumen(),
    'mis-aportes':    () => Usuario.cargarMisAportes(),
    'mi-credito':     () => Usuario.cargarMiCredito(),
    'mis-eventos':    () => Usuario.cargarMisEventos()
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
    } else {
      document.getElementById('nav-admin').classList.add('hidden');
      document.getElementById('nav-usuario').classList.remove('hidden');
      mostrarVista('mi-resumen');
    }

    // Delegación de clics en nav
    document.querySelectorAll('.nav-item').forEach(link => {
      link.onclick = (e) => {
        e.preventDefault();
        mostrarVista(link.dataset.view);
      };
    });
  }

  // Arrancar al cargar la página
  document.addEventListener('DOMContentLoaded', () => {
    if (Auth.iniciado()) {
      iniciar();
    }
  });

  return { iniciar, mostrarVista };
})();
