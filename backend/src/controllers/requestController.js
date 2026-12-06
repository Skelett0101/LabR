const SolicitudModel = require('../models/SolicitudModel');
const EquipoModel = require('../models/EquipoModel');

// Normaliza y elimina duplicados del arreglo de equipos recibido
function normalizarEquipos(equipos) {
    if (!Array.isArray(equipos)) return [];
    const ids = equipos
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0);
    return [...new Set(ids)];
}

// Comentario opcional del docente (motivo de rechazo / observación)
function normalizarComentario(valor) {
    if (valor === undefined || valor === null) return null;
    const texto = String(valor).trim();
    return texto === '' ? null : texto;
}

// Decide (autoriza o rechaza) una solicitud en estado Pendiente.
// Solo el docente asignado o un administrador pueden registrar la decisión.
async function decidirSolicitud(req, res, estadoFinal) {
    const esRechazo = estadoFinal === 'Rechazada';

    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ error: 'El identificador de la solicitud no es válido' });
        }

        const comentario = esRechazo ? normalizarComentario(req.body && req.body.comentario) : null;
        if (esRechazo && !comentario) {
            return res.status(400).json({ error: 'Indique el motivo del rechazo para que el alumno conozca la decisión' });
        }
        if (comentario && comentario.length > 500) {
            return res.status(400).json({ error: 'El comentario no puede superar los 500 caracteres' });
        }

        const solicitud = await SolicitudModel.findById(id);
        if (!solicitud) {
            return res.status(404).json({ error: 'Solicitud no encontrada' });
        }

        if (req.usuario.rol === 'ROLE_TEACHER' && solicitud.docente_id !== req.usuario.id) {
            return res.status(403).json({ error: 'Solo puede decidir sobre las solicitudes que le fueron asignadas' });
        }

        if (solicitud.estado_solicitud !== 'Pendiente') {
            return res.status(409).json({
                error: `Solo se pueden decidir solicitudes en estado Pendiente (estado actual: ${solicitud.estado_solicitud})`
            });
        }

        const filasAfectadas = await SolicitudModel.decidir(id, solicitud.docente_id, estadoFinal, comentario);
        if (filasAfectadas === 0) {
            return res.status(409).json({ error: 'La solicitud ya fue decidida por otro usuario' });
        }

        return res.json({
            mensaje: esRechazo
                ? 'Solicitud rechazada. Los equipos quedan disponibles nuevamente.'
                : 'Solicitud autorizada. El alumno puede acudir a ventanilla para la entrega.',
            solicitud: await SolicitudModel.findById(id)
        });
    } catch (error) {
        console.error(`Error en requestController.decidirSolicitud (${estadoFinal}):`, error);
        return res.status(500).json({ error: 'Error al registrar la decisión de la solicitud' });
    }
}

const requestController = {
    // GET /api/solicitudes/docentes
    getDocentes: async (req, res) => {
        try {
            const docentes = await SolicitudModel.listarDocentes();
            return res.json({ docentes });
        } catch (error) {
            console.error('Error en requestController.getDocentes:', error);
            return res.status(500).json({ error: 'Error al obtener la lista de docentes' });
        }
    },

    // POST /api/solicitudes  (solo ROLE_STUDENT)
    crearSolicitud: async (req, res) => {
        try {
            const { docenteId, fechaEstimadaDevolucion, justificacion, equipos } = req.body || {};

            if (!docenteId || !fechaEstimadaDevolucion || !justificacion) {
                return res.status(400).json({
                    error: 'Debe indicar el docente que autoriza, la fecha estimada de devolución y la justificación'
                });
            }

            const docente = await SolicitudModel.docenteExiste(Number(docenteId));
            if (!docente) {
                return res.status(404).json({ error: 'El docente seleccionado no existe o no puede autorizar préstamos' });
            }

            const fecha = new Date(fechaEstimadaDevolucion);
            if (Number.isNaN(fecha.getTime())) {
                return res.status(400).json({ error: 'La fecha estimada de devolución no es válida' });
            }
            if (fecha.getTime() <= Date.now()) {
                return res.status(400).json({ error: 'La fecha estimada de devolución debe ser posterior a la fecha actual' });
            }

            const textoJustificacion = String(justificacion).trim();
            if (textoJustificacion.length < 10) {
                return res.status(400).json({ error: 'La justificación debe tener al menos 10 caracteres' });
            }

            const equiposIds = normalizarEquipos(equipos);
            if (equiposIds.length === 0) {
                return res.status(400).json({ error: 'Debe seleccionar al menos un equipo del catálogo' });
            }

            const noDisponibles = await EquipoModel.obtenerNoDisponibles(equiposIds);
            if (noDisponibles.length > 0) {
                return res.status(409).json({
                    error: 'Algunos de los equipos seleccionados ya no están disponibles',
                    detalle: noDisponibles.map((equipo) => ({
                        id: equipo.id,
                        codigo_inventario: equipo.codigo_inventario || null,
                        nombre: equipo.nombre || null,
                        motivo: equipo.motivo
                    }))
                });
            }

            const solicitudId = await SolicitudModel.crear({
                usuarioId: req.usuario.id,
                docenteId: docente.id,
                fechaEstimadaDevolucion: fecha,
                justificacion: textoJustificacion,
                equiposIds
            });

            const solicitud = await SolicitudModel.findById(solicitudId);

            return res.status(201).json({
                mensaje: 'Solicitud registrada. Queda pendiente de autorización por el docente.',
                solicitud
            });
        } catch (error) {
            console.error('Error en requestController.crearSolicitud:', error);

            if (error.code === 'EQUIPOS_OCUPADOS') {
                return res.status(409).json({
                    error: 'Alguno de los equipos fue solicitado por otro usuario. Actualice el catálogo e intente nuevamente.',
                    equipos: error.equipos
                });
            }
            if (error.code === 'EQUIPOS_INVALIDOS') {
                return res.status(400).json({ error: error.message });
            }

            return res.status(500).json({ error: 'Error al registrar la solicitud de préstamo' });
        }
    },

    // POST /api/solicitudes/catedra  (solo ROLE_TEACHER)
    // Solicitud propia del docente: nace Autorizada y pasa directo a ventanilla.
    crearCatedra: async (req, res) => {
        try {
            const { fechaEstimadaDevolucion, justificacion, equipos } = req.body || {};

            if (!fechaEstimadaDevolucion || !justificacion) {
                return res.status(400).json({
                    error: 'Debe indicar la fecha estimada de devolución y la justificación'
                });
            }

            const fecha = new Date(fechaEstimadaDevolucion);
            if (Number.isNaN(fecha.getTime())) {
                return res.status(400).json({ error: 'La fecha estimada de devolución no es válida' });
            }
            if (fecha.getTime() <= Date.now()) {
                return res.status(400).json({ error: 'La fecha estimada de devolución debe ser posterior a la fecha actual' });
            }

            const textoJustificacion = String(justificacion).trim();
            if (textoJustificacion.length < 10) {
                return res.status(400).json({ error: 'La justificación debe tener al menos 10 caracteres' });
            }

            const equiposIds = normalizarEquipos(equipos);
            if (equiposIds.length === 0) {
                return res.status(400).json({ error: 'Debe seleccionar al menos un equipo del catálogo' });
            }

            const noDisponibles = await EquipoModel.obtenerNoDisponibles(equiposIds);
            if (noDisponibles.length > 0) {
                return res.status(409).json({
                    error: 'Algunos de los equipos seleccionados ya no están disponibles',
                    detalle: noDisponibles.map((equipo) => ({
                        id: equipo.id,
                        codigo_inventario: equipo.codigo_inventario || null,
                        nombre: equipo.nombre || null,
                        motivo: equipo.motivo
                    }))
                });
            }

            const solicitudId = await SolicitudModel.crear({
                usuarioId: req.usuario.id,
                docenteId: req.usuario.id,
                fechaEstimadaDevolucion: fecha,
                justificacion: textoJustificacion,
                equiposIds,
                estadoInicial: 'Autorizada',
                tipoSolicitud: 'Cátedra'
            });

            return res.status(201).json({
                mensaje: 'Solicitud de cátedra registrada y autorizada. Acuda a ventanilla del laboratorio para la entrega.',
                solicitud: await SolicitudModel.findById(solicitudId)
            });
        } catch (error) {
            console.error('Error en requestController.crearCatedra:', error);

            if (error.code === 'EQUIPOS_OCUPADOS') {
                return res.status(409).json({
                    error: 'Alguno de los equipos fue solicitado por otro usuario. Actualice el catálogo e intente nuevamente.',
                    equipos: error.equipos
                });
            }
            if (error.code === 'EQUIPOS_INVALIDOS') {
                return res.status(400).json({ error: error.message });
            }

            return res.status(500).json({ error: 'Error al registrar la solicitud de cátedra' });
        }
    },

    // GET /api/solicitudes/por-autorizar  (ROLE_TEACHER asignado / ROLE_ADMIN)
    porAutorizar: async (req, res) => {
        try {
            const solicitudes = req.usuario.rol === 'ROLE_ADMIN'
                ? await SolicitudModel.listarTodas()
                : await SolicitudModel.listarPorDocente(req.usuario.id);

            return res.json({
                total: solicitudes.length,
                pendientes: solicitudes.filter((solicitud) => solicitud.estado_solicitud === 'Pendiente').length,
                solicitudes
            });
        } catch (error) {
            console.error('Error en requestController.porAutorizar:', error);
            return res.status(500).json({ error: 'Error al obtener las solicitudes asignadas' });
        }
    },

    // PATCH /api/solicitudes/:id/autorizar
    autorizarSolicitud: (req, res) => decidirSolicitud(req, res, 'Autorizada'),

    // PATCH /api/solicitudes/:id/rechazar
    rechazarSolicitud: (req, res) => decidirSolicitud(req, res, 'Rechazada'),

    // GET /api/solicitudes/mis-solicitudes
    misSolicitudes: async (req, res) => {
        try {
            const solicitudes = await SolicitudModel.listarPorUsuario(req.usuario.id);
            return res.json({ total: solicitudes.length, solicitudes });
        } catch (error) {
            console.error('Error en requestController.misSolicitudes:', error);
            return res.status(500).json({ error: 'Error al obtener las solicitudes del usuario' });
        }
    },

    // GET /api/solicitudes/:id
    getSolicitud: async (req, res) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({ error: 'El identificador de la solicitud no es válido' });
            }

            const solicitud = await SolicitudModel.findById(id);
            if (!solicitud) {
                return res.status(404).json({ error: 'Solicitud no encontrada' });
            }

            const rolesConAcceso = ['ROLE_ADMIN', 'ROLE_LAB_ASSISTANT', 'ROLE_TEACHER'];
            if (solicitud.usuario_id !== req.usuario.id && !rolesConAcceso.includes(req.usuario.rol)) {
                return res.status(403).json({ error: 'No tiene permiso para consultar esta solicitud' });
            }

            return res.json({ solicitud });
        } catch (error) {
            console.error('Error en requestController.getSolicitud:', error);
            return res.status(500).json({ error: 'Error al obtener la solicitud' });
        }
    },

    // PATCH /api/solicitudes/:id/cancelar  (solo ROLE_STUDENT, dueño y en estado Pendiente)
    cancelarSolicitud: async (req, res) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({ error: 'El identificador de la solicitud no es válido' });
            }

            const solicitud = await SolicitudModel.findById(id);
            if (!solicitud) {
                return res.status(404).json({ error: 'Solicitud no encontrada' });
            }

            if (solicitud.usuario_id !== req.usuario.id) {
                return res.status(403).json({ error: 'Solo puede cancelar sus propias solicitudes' });
            }

            // El alumno solo cancela mientras está Pendiente; el docente puede anular
            // su propia solicitud de cátedra mientras no haya sido entregada.
            const estadosPermitidos = req.usuario.rol === 'ROLE_TEACHER'
                ? ['Pendiente', 'Autorizada']
                : ['Pendiente'];

            if (!estadosPermitidos.includes(solicitud.estado_solicitud)) {
                return res.status(409).json({
                    error: `No se puede cancelar una solicitud en estado ${solicitud.estado_solicitud}`
                });
            }

            const filasAfectadas = await SolicitudModel.cancelar(id, req.usuario.id, estadosPermitidos);
            if (filasAfectadas === 0) {
                return res.status(409).json({ error: 'La solicitud ya no puede ser cancelada' });
            }

            return res.json({
                mensaje: 'Solicitud cancelada correctamente',
                solicitud: await SolicitudModel.findById(id)
            });
        } catch (error) {
            console.error('Error en requestController.cancelarSolicitud:', error);
            return res.status(500).json({ error: 'Error al cancelar la solicitud' });
        }
    }
};

module.exports = requestController;
