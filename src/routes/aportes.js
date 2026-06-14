const express = require('express');
const router = express.Router();
const ctrl    = require('../controllers/aportesController');
const recibos = require('../controllers/recibosController');
const auth  = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');

router.get('/',                        auth, admin, ctrl.listar);
router.get('/calcular',                auth, admin, ctrl.calcular);
router.get('/pendientes',              auth, admin, ctrl.pendientes);
router.get('/usuario/:id',             auth, ctrl.listarPorUsuario);
router.post('/',                       auth, admin, ctrl.registrar);
router.put('/:id',                     auth, admin, ctrl.actualizar);
router.get('/:id/recibo/html',         auth, admin, recibos.html);
router.get('/:id/recibo/pdf',          auth, recibos.pdf);   // verifica propiedad en el controller
router.post('/:id/recibo/enviar',      auth, admin, recibos.enviar);

module.exports = router;
