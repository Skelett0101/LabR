const db = require('../config/db');
const SolicitudModel = require('./SolicitudModel');

// Estado final del equipo según el resultado técnico de la devolución
const ESTADO_EQUIPO_POR_DEVOLUCION = {
    'Buen estado': 'Disponible',
    'Con daños': 'Dañado',
    'Requiere mantenimiento': 'Mantenimiento'
};

const TIPOS_MOVIMIENTO = {
    ENTREGA: 'Check-out (Entrega)',
    DEVOLUCION: 'Check-in (Devuelta)'
};

class VentanillaModel {
    static get ESTADOS_DEVOLUCION() {
        return Object.keys(ESTADO_EQUIPO_POR_DEVOLUCION);
    }

    // Solicitudes en un estado concreto con datos del prestatario, equipos y
    // (si existe) la fecha del check-out registrado.
    static async listarSolicitudesPorEstado(estado) {
        const [rows] = await db.execute(
            `SELECT s.id,
                    s.tipo_solicitud,
                    s.estado_solicitud,
                    s.fecha_solicitud,
                    s.fecha_estimada_devolucion,
                    s.justificacion,
                    s.comentario_docente,
                    s.usuario_id,
                    s.docente_id,
                    prestatario.nombre AS solicitante,
                    prestatario.email AS solicitante_email,
                    prestatario.rol AS solicitante_rol,
                    docente.nombre AS docente,
                    COUNT(d.id) AS total_equipos,
                    GROUP_CONCAT(CONCAT(e.codigo_inventario, ' · ', e.nombre)
                                 ORDER BY e.nombre SEPARATOR ' | ') AS equipos,
                    (SELECT MAX(m.fecha_movimiento)
                     FROM movimientos_ventanilla m
                     WHERE m.solicitud_id = s.id
                       AND m.tipo_movimiento = 'Check-out (Entrega)') AS fecha_entrega,
                    (s.fecha_estimada_devolucion < NOW()) AS atrasada
             FROM solicitudes_prestamo s
             INNER JOIN usuarios prestatario ON prestatario.id = s.usuario_id
             INNER JOIN usuarios docente ON docente.id = s.docente_id
             LEFT JOIN detalle_solicitud d ON d.solicitud_id = s.id
             LEFT JOIN equipos e ON e.id = d.equipo_id
             WHERE s.estado_solicitud = ?
             GROUP BY s.id
             ORDER BY s.fecha_estimada_devolucion ASC, s.id ASC`,
            [estado]
        );

        return rows.map((solicitud) => ({ ...solicitud, atrasada: Boolean(solicitud.atrasada) }));
    }

    // Alumnos y docentes que pueden recibir un préstamo directo en ventanilla
    static async buscarPrestatarios(buscar = '') {
        const como = `%${buscar}%`;
        const [rows] = await db.execute(
            `SELECT id, nombre, email, rol
             FROM usuarios
             WHERE rol IN ('ROLE_STUDENT', 'ROLE_TEACHER')
               AND activo = 1
               AND (nombre LIKE ? OR email LIKE ?)
             ORDER BY nombre ASC
             LIMIT 20`,
            [como, como]
        );
        return rows;
    }

    static async findPrestatario(usuarioId) {
        const [rows] = await db.execute(
            `SELECT id, nombre, email, rol
             FROM usuarios
             WHERE id = ? AND rol IN ('ROLE_STUDENT', 'ROLE_TEACHER')`,
            [usuarioId]
        );
        return rows[0] || null;
    }

    // Equipos (del detalle de una solicitud) que no están físicamente disponibles.
    // Un equipo reservado sigue en estado 'Disponible'; si cambió (Dañado, Mantenimiento…)
    // el encargado no debe entregarlo.
    static async equiposEnMalEstado(solicitudId) {
        const [rows] = await db.execute(
            `SELECT e.id, e.codigo_inventario, e.nombre, e.estado
             FROM detalle_solicitud d
             INNER JOIN equipos e ON e.id = d.equipo_id
             WHERE d.solicitud_id = ? AND e.estado <> 'Disponible'`,
            [solicitudId]
        );
        return rows;
    }
    // Check-out: solicitud Autorizada -> Entregada, equipos -> Prestado y registro del movimiento.
    static async registrarCheckout({ solicitudId, encargadoId, observaciones, pruebasPreviasOk }) {
        const conexion = await db.getConnection();

        try {
            await conexion.beginTransaction();

            const [solicitudes] = await conexion.execute(
                'SELECT id, estado_solicitud FROM solicitudes_prestamo WHERE id = ? FOR UPDATE',
                [solicitudId]
            );
            if (solicitudes.length === 0) {
                const error = new Error('Solicitud no encontrada');
                error.code = 'NO_ENCONTRADA';
                throw error;
            }
            if (solicitudes[0].estado_solicitud !== 'Autorizada') {
                const error = new Error('Solo se pueden entregar solicitudes autorizadas');
                error.code = 'ESTADO_INVALIDO';
                error.estadoActual = solicitudes[0].estado_solicitud;
                throw error;
            }

            const [equipos] = await conexion.execute(
                `SELECT e.id, e.codigo_inventario, e.nombre, e.estado
                 FROM detalle_solicitud d
                 INNER JOIN equipos e ON e.id = d.equipo_id
                 WHERE d.solicitud_id = ?
                 FOR UPDATE`,
                [solicitudId]
            );
            const enMalEstado = equipos.filter((equipo) => equipo.estado !== 'Disponible');
            if (enMalEstado.length > 0) {
                const error = new Error('Uno o más equipos no están disponibles físicamente para la entrega');
                error.code = 'EQUIPOS_NO_DISPONIBLES';
                error.equipos = enMalEstado;
                throw error;
            }

            await conexion.execute(
                "UPDATE solicitudes_prestamo SET estado_solicitud = 'Entregada' WHERE id = ?",
                [solicitudId]
            );

            const marcadores = equipos.map(() => '?').join(', ');
            await conexion.execute(
                `UPDATE equipos SET estado = 'Prestado' WHERE id IN (${marcadores})`,
                equipos.map((equipo) => equipo.id)
            );

            await conexion.execute(
                `INSERT INTO movimientos_ventanilla
                     (solicitud_id, encargado_id, tipo_movimiento, pruebas_previas_ok, observaciones_entrega)
                 VALUES (?, ?, ?, ?, ?)`,
                [solicitudId, encargadoId, TIPOS_MOVIMIENTO.ENTREGA, pruebasPreviasOk ? 1 : 0, observaciones || null]
            );

            await conexion.commit();
            return true;
        } catch (error) {
            await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }
    // Check-in: solicitud Entregada -> Finalizada (sin daños) o Devuelta (con daños/mantenimiento).
    // Los equipos afectados cambian a Dañado/Mantenimiento y el resto vuelve a Disponible.
    static async registrarCheckin({
        solicitudId,
        encargadoId,
        estadoDevolucion,
        equiposAfectados = [],
        danosReportados,
        observaciones
    }) {
        const conexion = await db.getConnection();

        try {
            await conexion.beginTransaction();

            const [solicitudes] = await conexion.execute(
                'SELECT id, estado_solicitud FROM solicitudes_prestamo WHERE id = ? FOR UPDATE',
                [solicitudId]
            );
            if (solicitudes.length === 0) {
                const error = new Error('Solicitud no encontrada');
                error.code = 'NO_ENCONTRADA';
                throw error;
            }
            if (solicitudes[0].estado_solicitud !== 'Entregada') {
                const error = new Error('Solo se pueden devolver solicitudes entregadas');
                error.code = 'ESTADO_INVALIDO';
                error.estadoActual = solicitudes[0].estado_solicitud;
                throw error;
            }

            const [equipos] = await conexion.execute(
                `SELECT e.id
                 FROM detalle_solicitud d
                 INNER JOIN equipos e ON e.id = d.equipo_id
                 WHERE d.solicitud_id = ?
                 FOR UPDATE`,
                [solicitudId]
            );
            const idsSolicitud = equipos.map((equipo) => equipo.id);

            const afectados = [...new Set(equiposAfectados.map(Number))]
                .filter((id) => Number.isInteger(id) && idsSolicitud.includes(id));

            const conIncidencia = estadoDevolucion !== 'Buen estado';
            const estadoEquipoAfectado = ESTADO_EQUIPO_POR_DEVOLUCION[estadoDevolucion];

            if (afectados.length > 0) {
                const marcadores = afectados.map(() => '?').join(', ');
                await conexion.execute(
                    `UPDATE equipos SET estado = ? WHERE id IN (${marcadores})`,
                    [estadoEquipoAfectado, ...afectados]
                );
            }

            const sanos = idsSolicitud.filter((id) => !afectados.includes(id));
            if (sanos.length > 0) {
                const marcadores = sanos.map(() => '?').join(', ');
                await conexion.execute(
                    `UPDATE equipos SET estado = 'Disponible' WHERE id IN (${marcadores})`,
                    sanos
                );
            }

            await conexion.execute(
                'UPDATE solicitudes_prestamo SET estado_solicitud = ? WHERE id = ?',
                [conIncidencia ? 'Devuelta' : 'Finalizada', solicitudId]
            );

            await conexion.execute(
                `INSERT INTO movimientos_ventanilla
                     (solicitud_id, encargado_id, tipo_movimiento, pruebas_previas_ok,
                      estado_devolucion, danos_reportados, equipos_afectados, observaciones_devolucion)
                 VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
                [
                    solicitudId,
                    encargadoId,
                    TIPOS_MOVIMIENTO.DEVOLUCION,
                    estadoDevolucion,
                    conIncidencia ? danosReportados : null,
                    afectados.length > 0 ? afectados.join(',') : null,
                    observaciones || null
                ]
            );

            await conexion.commit();
            return { conIncidencia, equiposAfectados: afectados };
        } catch (error) {
            await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }
    // Préstamo directo en ventanilla (alumno o docente): nace Entregada y genera
    // el check-out en la misma transacción. Lo registra el encargado como aval.
    static async crearPrestamoDirecto({
        encargadoId,
        usuarioId,
        fechaEstimadaDevolucion,
        justificacion,
        equiposIds,
        observaciones
    }) {
        const conexion = await db.getConnection();

        try {
            await conexion.beginTransaction();

            const solicitudId = await SolicitudModel.insertar(conexion, {
                usuarioId,
                docenteId: encargadoId,
                fechaEstimadaDevolucion,
                justificacion,
                equiposIds,
                estadoInicial: 'Entregada',
                tipoSolicitud: 'Directa'
            });

            const marcadores = equiposIds.map(() => '?').join(', ');
            await conexion.execute(
                `UPDATE equipos SET estado = 'Prestado' WHERE id IN (${marcadores})`,
                equiposIds
            );

            await conexion.execute(
                `INSERT INTO movimientos_ventanilla
                     (solicitud_id, encargado_id, tipo_movimiento, pruebas_previas_ok, observaciones_entrega)
                 VALUES (?, ?, ?, 1, ?)`,
                [solicitudId, encargadoId, TIPOS_MOVIMIENTO.ENTREGA, observaciones || null]
            );

            await conexion.commit();
            return solicitudId;
        } catch (error) {
            await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }

    // Historial de movimientos de ventanilla (entregas, devoluciones y daños)
    static async listarMovimientos({ limite = 50, soloDanos = false } = {}) {
        const filtroDanos = soloDanos
            ? "AND m.tipo_movimiento = 'Check-in (Devuelta)' AND m.estado_devolucion IS NOT NULL AND m.estado_devolucion <> 'Buen estado'"
            : '';

        const limiteSeguro = Math.min(Math.max(Number.parseInt(limite, 10) || 50, 1), 200);
        const [rows] = await db.execute(
            `SELECT m.id,
                    m.solicitud_id,
                    m.tipo_movimiento,
                    m.pruebas_previas_ok,
                    m.estado_devolucion,
                    m.danos_reportados,
                    m.equipos_afectados,
                    m.observaciones_entrega,
                    m.observaciones_devolucion,
                    m.fecha_movimiento,
                    s.tipo_solicitud,
                    s.estado_solicitud,
                    prestatario.nombre AS solicitante,
                    prestatario.email AS solicitante_email,
                    encargado.nombre AS encargado
             FROM movimientos_ventanilla m
             INNER JOIN solicitudes_prestamo s ON s.id = m.solicitud_id
             INNER JOIN usuarios prestatario ON prestatario.id = s.usuario_id
             INNER JOIN usuarios encargado ON encargado.id = m.encargado_id
             WHERE 1 = 1 ${filtroDanos}
             ORDER BY m.fecha_movimiento DESC, m.id DESC
             LIMIT ${limiteSeguro}`
        );

        return rows.map((movimiento) => ({
            ...movimiento,
            pruebas_previas_ok: Boolean(movimiento.pruebas_previas_ok)
        }));
    }
}

module.exports = VentanillaModel;