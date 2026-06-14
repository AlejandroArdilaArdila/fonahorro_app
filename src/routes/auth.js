const express = require('express');
const router = express.Router();
const { login, cambiarPassword } = require('../controllers/authController');
const { solicitarRecuperacion, verificarToken, establecerPassword } = require('../controllers/tokenController');
const auth = require('../middleware/authMiddleware');

router.post('/login',                login);
router.put('/cambiar-password',      auth, cambiarPassword);
router.post('/recuperar-password',   solicitarRecuperacion);
router.get('/verificar-token',       verificarToken);
router.post('/establecer-password',  establecerPassword);

module.exports = router;
