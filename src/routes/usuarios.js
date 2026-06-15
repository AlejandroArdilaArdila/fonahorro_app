const express = require('express');
const router = express.Router();
const ctrl  = require('../controllers/usuariosController');
const { enviarAcceso } = require('../controllers/tokenController');
const auth  = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');

router.get('/',                       auth, admin, ctrl.listar);
router.get('/:id',                    auth, ctrl.obtener);
router.post('/',                      auth, admin, ctrl.crear);
router.put('/:id',                    auth, ctrl.actualizar);
router.delete('/:id',                 auth, admin, ctrl.eliminar);
router.post('/:id/enviar-acceso',     auth, admin, enviarAcceso);
router.put('/:id/reset-password',     auth, admin, ctrl.resetearPassword);

module.exports = router;
