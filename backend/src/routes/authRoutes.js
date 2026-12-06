const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authMiddleware = require('../middlewares/authMiddleware');

// Ruta pública de Login
router.post('/login', authController.login);

// Ruta protegida de Perfil
router.get('/perfil', authMiddleware.verificarToken, authController.getPerfil);

module.exports = router;
