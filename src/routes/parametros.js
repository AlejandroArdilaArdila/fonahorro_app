const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/parametrosController');
const auth = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');

router.get('/activo', auth, ctrl.obtenerActivo);
router.get('/',       auth, admin, ctrl.listar);
router.post('/',      auth, admin, ctrl.crear);
router.put('/:id/activar', auth, admin, ctrl.activar);
router.put('/:id',         auth, admin, ctrl.actualizar);

module.exports = router;
