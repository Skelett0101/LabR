const express = require('express');
const router = express.Router();

const requestController = require('../controllers/requestController');
const authMiddleware = require('../middlewares/authMiddleware');

// Todas las rutas requieren sesión iniciada
router.use(authMiddleware.verificarToken);

// Rutas fijas primero (evitan que se interpreten como /:id)
router.get('/docentes', requestController.getDocentes);
router.get('/mis-solicitudes', requestController.misSolicitudes);
router.get(
    '/por-autorizar',
    authMiddleware.verificarRoles('ROLE_TEACHER', 'ROLE_ADMIN'),
    requestController.porAutorizar
);

// Crear solicitudes: el alumno indica el docente que autoriza;
// el docente crea su solicitud de cátedra (nace autorizada).
router.post('/', authMiddleware.verificarRoles('ROLE_STUDENT'), requestController.crearSolicitud);
router.post('/catedra', authMiddleware.verificarRoles('ROLE_TEACHER'), requestController.crearCatedra);

// Decisión del docente asignado (o del administrador como supervisor)
router.patch(
    '/:id/autorizar',
    authMiddleware.verificarRoles('ROLE_TEACHER', 'ROLE_ADMIN'),
    requestController.autorizarSolicitud
);
router.patch(
    '/:id/rechazar',
    authMiddleware.verificarRoles('ROLE_TEACHER', 'ROLE_ADMIN'),
    requestController.rechazarSolicitud
);

// Cancelar: el alumno dueño (solo Pendiente) y el docente dueño de su cátedra
router.patch(
    '/:id/cancelar',
    authMiddleware.verificarRoles('ROLE_STUDENT', 'ROLE_TEACHER'),
    requestController.cancelarSolicitud
);

// Consulta de una solicitud (el dueño o roles con supervisión)
router.get('/:id', requestController.getSolicitud);

module.exports = router;
