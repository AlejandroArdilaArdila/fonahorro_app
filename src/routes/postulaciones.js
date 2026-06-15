const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/postulacionesController');
const auth    = require('../middleware/authMiddleware');
const admin   = require('../middleware/adminMiddleware');

router.get('/',       auth,        ctrl.listar);
router.post('/',      auth,        ctrl.crear);
router.put('/:id',    auth, admin, ctrl.actualizar);
router.delete('/:id', auth, admin, ctrl.eliminar);

module.exports = router;
