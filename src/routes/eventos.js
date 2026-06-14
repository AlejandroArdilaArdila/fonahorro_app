const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/eventosController');
const auth    = require('../middleware/authMiddleware');
const admin   = require('../middleware/adminMiddleware');

router.get('/',                                     auth, admin, ctrl.listar);
router.post('/',                                    auth, admin, ctrl.crear);
router.get('/usuario/:id',                          auth, ctrl.listarPorUsuario);
router.get('/:id',                                  auth, admin, ctrl.obtenerConParticipaciones);
router.put('/:id',                                  auth, admin, ctrl.actualizar);
router.delete('/:id',                               auth, admin, ctrl.eliminar);
router.get('/:id/cupos-base/:idAsociado',           auth, admin, ctrl.cuposBase);
router.get('/:id/participaciones',                  auth, admin, ctrl.listarParticipaciones);
router.post('/:id/participaciones',                 auth, admin, ctrl.agregarParticipacion);
router.put('/:id/participaciones/:pid',             auth, admin, ctrl.actualizarParticipacion);
router.delete('/:id/participaciones/:pid',          auth, admin, ctrl.eliminarParticipacion);

module.exports = router;
