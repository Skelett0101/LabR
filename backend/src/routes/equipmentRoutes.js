const express = require('express');
const router = express.Router();

const equipmentController = require('../controllers/equipmentController');
const authMiddleware = require('../middlewares/authMiddleware');

// Todas las rutas de catálogo requieren sesión iniciada
router.use(authMiddleware.verificarToken);

// El orden importa: /categorias debe declararse antes que /:id
router.get('/categorias', equipmentController.getCategorias);
router.get('/', equipmentController.getCatalogo);
router.get('/:id', equipmentController.getEquipo);

module.exports = router;
