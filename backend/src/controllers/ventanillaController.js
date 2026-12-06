const SolicitudModel = require('../models/SolicitudModel');
const EquipoModel = require('../models/EquipoModel');
const VentanillaModel = require('../models/VentanillaModel');

const MAX_OBSERVACION = 500;
const MAX_JUSTIFICACION = 500;

// Normaliza y elimina duplicados del arreglo de equipos recibido
function normalizarEquipos(equipos) {
    if (!Array.isArray(equipos)) return [];
    const ids = equipos
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0);
    return [...new Set(ids)];
}

// Texto opcional recortado (null si queda vacío)
function normalizarTexto(valor) {
    if (valor === undefined || valor === null) return null;
    const texto = String(valor).trim();
    return texto === '' ? null : texto;
}

// Convierte el flag de pruebas previas aceptando boolean o texto "true"/"on"
function esVerdadero(valor) {
    if (typeof valor === 'boolean') return valor;
    if (typeof valor === 'number') return valor === 1;
    if (typeof valor === 'string') return ['true', '1', 'on', 'si', 'sí'].includes(valor.toLowerCase());
    return false;
}

// Respuesta estándar para los errores de estado lanzados por el modelo
function responderErrorDeEstado(res, error, mensajeEstado) {
    if (error.code === 'NO_ENCONTRADA') {
        return res.status(404).json({ error: error.message });
    }
    if (error.code === 'ESTADO_INVALIDO') {
        return res.status(409).json({
            error: `${mensajeEstado} (estado actual: ${error.estadoActual})`
        });
    }
    if (error.code === 'EQUIPOS_NO_DISPONIBLES') {
        return res.status(409).json({
            error: 'No es posible entregar: hay equipos que no están disponibles físicamente',
            equipos: (error.equipos || []).map((equipo) => ({
                id: equipo.id,
                codigo_inventario: equipo.codigo_inventario,
                nombre: equipo.nombre,
                estado: equipo.estado
            }))
        });
    }
    if (error.code === 'EQUIPOS_OCUPADOS') {
        return res.status(409).json({
            error: 'Alguno de los equipos ya está en otra solicitud activa',
            equipos: error.equipos
        });
    }
    if (error.code === 'EQUIPOS_INVALIDOS') {
        return res.status(400).json({ error: error.message });
    }
    return null;
}

const ventanillaController = {
    // GET /api/ventanilla/pendientes  (solicitudes Autorizadas listas para entrega)
    pendientes: async (req, res) => {
        try {
            const solicitudes = await VentanillaModel.listarSolicitudesPorEstado('Autorizada');
            return res.json({ total: solicitudes.length, solicitudes });
        } catch (error) {
            console.error('Error en ventanillaController.pendientes:', error);
            return res.status(500).json({ error: 'Error al obtener las solicitudes por entregar' });
        }
    },

    // GET /api/ventanilla/activos  (solicitudes Entregadas pendientes de devolución)
    activos: async (req, res) => {
        try {
            const solicitudes = await VentanillaModel.listarSolicitudesPorEstado('Entregada');
            return res.json({
                total: solicitudes.length,
                atrasadas: solicitudes.filter((solicitud) => solicitud.atrasada).length,
                solicitudes
            });
        } catch (error) {
            console.error('Error en ventanillaController.activos:', error);
            return res.status(500).json({ error: 'Error al obtener los préstamos activos' });
        }
    },

    // GET /api/ventanilla/usuarios?buscar=carlos
    usuarios: async (req, res) => {
        try {
            const buscar = typeof req.query.buscar === 'string' ? req.query.buscar.trim() : '';
            if (buscar.length > 100) {
                return res.status(400).json({ error: 'El texto de búsqueda es demasiado largo' });
            }

            const usuarios = await VentanillaModel.buscarPrestatarios(buscar);
            return res.json({ total: usuarios.length, usuarios });
        } catch (error) {
            console.error('Error en ventanillaController.usuarios:', error);
            return res.status(500).json({ error: 'Error al buscar alumnos y docentes' });
        }
    },

    // POST /api/ventanilla/:id/checkout
    checkout: async (req, res) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({ error: 'El identificador de la solicitud no es válido' });
            }

            const cuerpo = req.body || {};
            if (!esVerdadero(cuerpo.pruebasPreviasOk)) {
                return res.status(400).json({
                    error: 'Debe confirmar las pruebas previas de hardware y software antes de entregar el equipo'
                });
            }

            const observaciones = normalizarTexto(cuerpo.observaciones);
            if (observaciones && observaciones.length > MAX_OBSERVACION) {
                return res.status(400).json({ error: `Las observaciones no pueden superar los ${MAX_OBSERVACION} caracteres` });
            }

            await VentanillaModel.registrarCheckout({
                solicitudId: id,
                encargadoId: req.usuario.id,
                observaciones,
                pruebasPreviasOk: true
            });

            return res.json({
                mensaje: 'Entrega registrada (Check-out). El equipo queda en préstamo.',
                solicitud: await SolicitudModel.findById(id)
            });
        } catch (error) {
            const respuesta = responderErrorDeEstado(res, error, 'Solo se pueden entregar solicitudes autorizadas');
            if (respuesta) return respuesta;
            console.error('Error en ventanillaController.checkout:', error);
            return res.status(500).json({ error: 'Error al registrar la entrega del equipo' });
        }
    },

    // POST /api/ventanilla/:id/checkin
    checkin: async (req, res) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({ error: 'El identificador de la solicitud no es válido' });
            }

            const cuerpo = req.body || {};
            const estadoDevolucion = normalizarTexto(cuerpo.estadoDevolucion);
            if (!estadoDevolucion || !VentanillaModel.ESTADOS_DEVOLUCION.includes(estadoDevolucion)) {
                return res.status(400).json({
                    error: 'Indique el estado técnico de la devolución',
                    opciones: VentanillaModel.ESTADOS_DEVOLUCION
                });
            }

            const equiposAfectados = normalizarEquipos(cuerpo.equiposAfectados);
            const danosReportados = normalizarTexto(cuerpo.danosReportados);
            const observaciones = normalizarTexto(cuerpo.observaciones);

            if (observaciones && observaciones.length > MAX_OBSERVACION) {
                return res.status(400).json({ error: `Las observaciones no pueden superar los ${MAX_OBSERVACION} caracteres` });
            }

            if (estadoDevolucion !== 'Buen estado') {
                if (equiposAfectados.length === 0) {
                    return res.status(400).json({ error: 'Seleccione al menos un equipo afectado por el daño o la incidencia' });
                }
                if (!danosReportados) {
                    return res.status(400).json({ error: 'Describa el daño o incidencia detectada en la devolución' });
                }
                if (danosReportados.length > MAX_OBSERVACION) {
                    return res.status(400).json({ error: `La descripción de daños no puede superar los ${MAX_OBSERVACION} caracteres` });
                }
            }

            const resultado = await VentanillaModel.registrarCheckin({
                solicitudId: id,
                encargadoId: req.usuario.id,
                estadoDevolucion,
                equiposAfectados: estadoDevolucion === 'Buen estado' ? [] : equiposAfectados,
                danosReportados,
                observaciones
            });

            return res.json({
                mensaje: resultado.conIncidencia
                    ? 'Devolución registrada con incidencia (Check-in). Los equipos afectados quedan fuera de servicio.'
                    : 'Devolución registrada correctamente (Check-in). Los equipos vuelven a estar disponibles.',
                solicitud: await SolicitudModel.findById(id)
            });
        } catch (error) {
            const respuesta = responderErrorDeEstado(res, error, 'Solo se pueden devolver solicitudes entregadas');
            if (respuesta) return respuesta;
            console.error('Error en ventanillaController.checkin:', error);
            return res.status(500).json({ error: 'Error al registrar la devolución del equipo' });
        }
    },

    // POST /api/ventanilla/prestamos-directos
    // Préstamo directo en ventanilla para alumnos (casos justificados) y docentes.
    prestamoDirecto: async (req, res) => {
        try {
            const cuerpo = req.body || {};
            const usuarioId = Number(cuerpo.usuarioId);
            if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
                return res.status(400).json({ error: 'Seleccione el alumno o docente que recibe el préstamo' });
            }

            const prestatario = await VentanillaModel.findPrestatario(usuarioId);
            if (!prestatario) {
                return res.status(404).json({ error: 'El prestatario no existe o no es alumno/docente' });
            }

            const fecha = new Date(cuerpo.fechaEstimadaDevolucion);
            if (Number.isNaN(fecha.getTime())) {
                return res.status(400).json({ error: 'La fecha estimada de devolución no es válida' });
            }
            if (fecha.getTime() <= Date.now()) {
                return res.status(400).json({ error: 'La fecha estimada de devolución debe ser posterior a la fecha actual' });
            }

            const justificacion = normalizarTexto(cuerpo.justificacion);
            if (!justificacion || justificacion.length < 10) {
                return res.status(400).json({ error: 'La justificación del préstamo directo debe tener al menos 10 caracteres' });
            }
            if (justificacion.length > MAX_JUSTIFICACION) {
                return res.status(400).json({ error: `La justificación no puede superar los ${MAX_JUSTIFICACION} caracteres` });
            }

            const equiposIds = normalizarEquipos(cuerpo.equipos);
            if (equiposIds.length === 0) {
                return res.status(400).json({ error: 'Debe seleccionar al menos un equipo del catálogo' });
            }

            if (!esVerdadero(cuerpo.pruebasPreviasOk)) {
                return res.status(400).json({
                    error: 'Debe confirmar las pruebas previas de hardware y software antes de entregar el equipo'
                });
            }

            const observaciones = normalizarTexto(cuerpo.observaciones);
            if (observaciones && observaciones.length > MAX_OBSERVACION) {
                return res.status(400).json({ error: `Las observaciones no pueden superar los ${MAX_OBSERVACION} caracteres` });
            }

            const noDisponibles = await EquipoModel.obtenerNoDisponibles(equiposIds);
            if (noDisponibles.length > 0) {
                return res.status(409).json({
                    error: 'Algunos de los equipos seleccionados no están disponibles',
                    detalle: noDisponibles.map((equipo) => ({
                        id: equipo.id,
                        codigo_inventario: equipo.codigo_inventario || null,
                        nombre: equipo.nombre || null,
                        motivo: equipo.motivo
                    }))
                });
            }

            const solicitudId = await VentanillaModel.crearPrestamoDirecto({
                encargadoId: req.usuario.id,
                usuarioId,
                fechaEstimadaDevolucion: fecha,
                justificacion,
                equiposIds,
                observaciones
            });

            return res.status(201).json({
                mensaje: `Préstamo directo registrado y entregado a ${prestatario.nombre}.`,
                solicitud: await SolicitudModel.findById(solicitudId)
            });
        } catch (error) {
            const respuesta = responderErrorDeEstado(res, error, 'No se pudo registrar el préstamo directo');
            if (respuesta) return respuesta;
            console.error('Error en ventanillaController.prestamoDirecto:', error);
            return res.status(500).json({ error: 'Error al registrar el préstamo directo en ventanilla' });
        }
    },

    // GET /api/ventanilla/movimientos?limite=50&soloDanos=1
    movimientos: async (req, res) => {
        try {
            const limite = Number.parseInt(req.query.limite, 10) || 50;
            if (limite < 1 || limite > 200) {
                return res.status(400).json({ error: 'El límite debe estar entre 1 y 200 movimientos' });
            }

            const soloDanos = esVerdadero(req.query.soloDanos);
            const movimientos = await VentanillaModel.listarMovimientos({ limite, soloDanos });

            return res.json({ total: movimientos.length, soloDanos, movimientos });
        } catch (error) {
            console.error('Error en ventanillaController.movimientos:', error);
            return res.status(500).json({ error: 'Error al obtener el historial de movimientos' });
        }
    }
};

module.exports = ventanillaController;