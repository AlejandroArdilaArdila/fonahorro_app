const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/creditosController');
const auth = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');

router.get('/',               auth, admin, ctrl.listar);
router.get('/usuario/:id',            auth, ctrl.listarPorUsuario);
router.get('/usuario/:id/con-pagos',  auth, ctrl.listarConPagos);
router.get('/:id',            auth, ctrl.obtener);
router.post('/',              auth, admin, ctrl.crear);
router.put('/:id',            auth, admin, ctrl.actualizar);

module.exports = router;
