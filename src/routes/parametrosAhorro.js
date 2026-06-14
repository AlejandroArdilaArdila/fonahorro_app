const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/parametrosAhorroController');
const auth = require('../middleware/authMiddleware');
const admin = require('../middleware/adminMiddleware');

router.get('/',                    auth, admin, ctrl.listar);
router.get('/usuario/:id_usuario', auth, ctrl.obtenerPorUsuario);
router.post('/',                   auth, admin, ctrl.afiliar);
router.put('/:id',                 auth, admin, ctrl.actualizar);

module.exports = router;
