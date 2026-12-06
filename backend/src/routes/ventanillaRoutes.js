const express = require('express');
const router = express.Router();

const ventanillaController = require('../controllers/ventanillaController');
const authMiddleware = require('../middlewares/authMiddleware');

// Módulo de Ventanilla: exclusivo del Encargado de Laboratorio y del Administrador
router.use(authMiddleware.verificarToken);
router.use(authMiddleware.verificarRoles('ROLE_LAB_ASSISTANT', 'ROLE_ADMIN'));

// Rutas fijas (deben declararse antes de las rutas con :id)
router.get('/pendientes', ventanillaController.pendientes);
router.get('/activos', ventanillaController.activos);
router.get('/usuarios', ventanillaController.usuarios);
router.get('/movimientos', ventanillaController.movimientos);
router.post('/prestamos-directos', ventanillaController.prestamoDirecto);

// Check-out y check-in de una solicitud
router.post('/:id/checkout', ventanillaController.checkout);
router.post('/:id/checkin', ventanillaController.checkin);

module.exports = router;