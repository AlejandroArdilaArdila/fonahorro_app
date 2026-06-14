const express = require('express');
const router = express.Router();
const ctrl  = require('../controllers/plantillasController');
const auth  = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');

router.get('/',       auth, admin, ctrl.listar);
router.get('/:id',    auth, admin, ctrl.obtener);
router.post('/',      auth, admin, ctrl.crear);
router.put('/:id',    auth, admin, ctrl.actualizar);
router.delete('/:id', auth, admin, ctrl.eliminar);

module.exports = router;
