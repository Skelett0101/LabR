const express = require('express');
const router = express.Router();

const authMiddleware = require('../middlewares/authMiddleware');
const adminUsuariosController = require('../controllers/adminUsuariosController');
const adminInventarioController = require('../controllers/adminInventarioController');
const reporteController = require('../controllers/reporteController');

// Módulo de Administrador: exclusivo del rol ROLE_ADMIN
router.use(authMiddleware.verificarToken);
router.use(authMiddleware.verificarRoles('ROLE_ADMIN'));

// ---------- Gestión de usuarios ----------
router.get('/usuarios', adminUsuariosController.listar);
router.post('/usuarios', adminUsuariosController.crear);
router.get('/usuarios/:id', adminUsuariosController.detalle);
router.put('/usuarios/:id', adminUsuariosController.actualizar);
router.patch('/usuarios/:id/password', adminUsuariosController.cambiarPassword);
router.patch('/usuarios/:id/estado', adminUsuariosController.cambiarEstado);
router.delete('/usuarios/:id', adminUsuariosController.eliminar);

// ---------- Inventario de equipos ----------
router.get('/equipos', adminInventarioController.listarEquipos);
router.post('/equipos', adminInventarioController.crearEquipo);
router.put('/equipos/:id', adminInventarioController.actualizarEquipo);
router.patch('/equipos/:id/estado', adminInventarioController.cambiarEstadoEquipo);
router.delete('/equipos/:id', adminInventarioController.eliminarEquipo);

// ---------- Categorías ----------
router.get('/categorias', adminInventarioController.listarCategorias);
router.post('/categorias', adminInventarioController.crearCategoria);
router.put('/categorias/:id', adminInventarioController.actualizarCategoria);
router.delete('/categorias/:id', adminInventarioController.eliminarCategoria);

// ---------- Reportes ----------
router.get('/reportes/resumen', reporteController.resumen);
router.get('/reportes/equipos', reporteController.equiposMasPrestados);
router.get('/reportes/danos', reporteController.danos);
router.get('/reportes/usuarios', reporteController.usuarios);

module.exports = router;
