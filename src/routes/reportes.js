const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/reportesController');
const auth = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');

router.get('/resumen-usuario/:id',      auth, ctrl.resumenUsuario);
router.get('/estado-mes/:anio/:mes',    auth, admin, ctrl.estadoMes);
router.get('/aportes/:anio',            auth, admin, ctrl.aportesAnuales);
router.get('/saldo-fondo',              auth, admin, ctrl.saldoFondo);
router.get('/distribucion-intereses',     auth, admin, ctrl.distribucionIntereses);
router.get('/distribucion-intereses/xls', auth, admin, ctrl.distribucionInteresesXls);

module.exports = router;
