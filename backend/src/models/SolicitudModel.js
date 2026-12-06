const db = require('../config/db');

class SolicitudModel {
    // Docentes disponibles para autorizar una solicitud
    static async listarDocentes() {
        const [rows] = await db.execute(
            "SELECT id, nombre, email FROM usuarios WHERE rol = 'ROLE_TEACHER' ORDER BY nombre ASC"
        );
        return rows;
    }

    static async docenteExiste(docenteId) {
        const [rows] = await db.execute(
            "SELECT id, nombre, email FROM usuarios WHERE id = ? AND rol = 'ROLE_TEACHER'",
            [docenteId]
        );
        return rows[0] || null;
    }

    // Crea la solicitud + su detalle en una transacción.
    // estadoInicial = 'Autorizada' se usa para las solicitudes de cátedra del docente
    // (no requieren autorización de otro docente, pasan directo a ventanilla).
    static async crear(opciones) {
        const conexion = await db.getConnection();

        try {
            await conexion.beginTransaction();
            const solicitudId = await SolicitudModel.insertar(conexion, opciones);
            await conexion.commit();
            return solicitudId;
        } catch (error) {
            await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }

    // Inserta la solicitud dentro de una transacción ya abierta por el llamador.
    // Bloquea los equipos para impedir que dos usuarios soliciten el mismo equipo a la vez.
    // Lo reutiliza el módulo Encargado para registrar préstamos directos en ventanilla.
    static async insertar(conexion, {
        usuarioId,
        docenteId,
        fechaEstimadaDevolucion,
        justificacion,
        equiposIds,
        estadoInicial = 'Pendiente',
        tipoSolicitud = 'Estudiante'
    }) {
        const marcadores = equiposIds.map(() => '?').join(', ');

        const [bloqueados] = await conexion.execute(
            `SELECT id FROM equipos WHERE id IN (${marcadores}) FOR UPDATE`,
            equiposIds
        );
        if (bloqueados.length !== equiposIds.length) {
            const error = new Error('Uno o más equipos no existen en el inventario');
            error.code = 'EQUIPOS_INVALIDOS';
            throw error;
        }

        const [ocupados] = await conexion.execute(
            `SELECT DISTINCT d.equipo_id
             FROM detalle_solicitud d
             INNER JOIN solicitudes_prestamo s ON s.id = d.solicitud_id
             WHERE d.equipo_id IN (${marcadores})
               AND s.estado_solicitud IN ('Pendiente', 'Autorizada', 'Entregada')`,
            equiposIds
        );
        if (ocupados.length > 0) {
            const error = new Error('Uno o más equipos ya están en una solicitud activa');
            error.code = 'EQUIPOS_OCUPADOS';
            error.equipos = ocupados.map((fila) => fila.equipo_id);
            throw error;
        }

        const [resultado] = await conexion.execute(
            `INSERT INTO solicitudes_prestamo
                 (usuario_id, docente_id, tipo_solicitud, fecha_estimada_devolucion, justificacion, estado_solicitud)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [usuarioId, docenteId, tipoSolicitud, fechaEstimadaDevolucion, justificacion, estadoInicial]
        );

        const solicitudId = resultado.insertId;

        for (const equipoId of equiposIds) {
            await conexion.execute(
                'INSERT INTO detalle_solicitud (solicitud_id, equipo_id) VALUES (?, ?)',
                [solicitudId, equipoId]
            );
        }

        return solicitudId;
    }

    // Historial de solicitudes del alumno autenticado
    static async listarPorUsuario(usuarioId) {
        const [rows] = await db.execute(
            `SELECT s.id,
                    s.tipo_solicitud,
                    s.estado_solicitud,
                    s.fecha_solicitud,
                    s.fecha_estimada_devolucion,
                    s.justificacion,
                    docente.nombre AS docente,
                    COUNT(d.id) AS total_equipos,
                    GROUP_CONCAT(CONCAT(e.codigo_inventario, ' · ', e.nombre)
                                 ORDER BY e.nombre SEPARATOR ' | ') AS equipos
             FROM solicitudes_prestamo s
             INNER JOIN usuarios docente ON docente.id = s.docente_id
             LEFT JOIN detalle_solicitud d ON d.solicitud_id = s.id
             LEFT JOIN equipos e ON e.id = d.equipo_id
             WHERE s.usuario_id = ?
             GROUP BY s.id
             ORDER BY s.fecha_solicitud DESC, s.id DESC`,
            [usuarioId]
        );
        return rows;
    }

    // Solicitudes asignadas a un docente para su autorización/rechazo (módulo Docente).
    // Incluye todos los estados para que el docente conserve el historial de sus decisiones.
    static async listarPorDocente(docenteId = null) {
        const filtro = docenteId ? 'WHERE s.docente_id = ?' : '';
        const parametros = docenteId ? [docenteId] : [];

        const [rows] = await db.execute(
            `SELECT s.id,
                    s.tipo_solicitud,
                    s.estado_solicitud,
                    s.fecha_solicitud,
                    s.fecha_estimada_devolucion,
                    s.fecha_decision,
                    s.justificacion,
                    s.comentario_docente,
                    s.usuario_id,
                    s.docente_id,
                    alumno.nombre AS alumno,
                    alumno.email AS alumno_email,
                    COUNT(d.id) AS total_equipos,
                    GROUP_CONCAT(CONCAT(e.codigo_inventario, ' · ', e.nombre)
                                 ORDER BY e.nombre SEPARATOR ' | ') AS equipos
             FROM solicitudes_prestamo s
             INNER JOIN usuarios alumno ON alumno.id = s.usuario_id
             LEFT JOIN detalle_solicitud d ON d.solicitud_id = s.id
             LEFT JOIN equipos e ON e.id = d.equipo_id
             ${filtro}
             GROUP BY s.id
             ORDER BY FIELD(s.estado_solicitud, 'Pendiente', 'Autorizada', 'Entregada',
                            'Devuelta', 'Finalizada', 'Rechazada', 'Cancelada'),
                      s.fecha_solicitud DESC, s.id DESC`,
            parametros
        );
        return rows;
    }

    // Vista global de solicitudes (solo ROLE_ADMIN)
    static async listarTodas() {
        return SolicitudModel.listarPorDocente(null);
    }

    // Registra la decisión del docente sobre una solicitud Pendiente.
    // Devuelve las filas afectadas (0 = ya fue decidida o no le pertenece).
    static async decidir(id, docenteId, estado, comentario) {
        const [resultado] = await db.execute(
            `UPDATE solicitudes_prestamo
             SET estado_solicitud = ?,
                 comentario_docente = ?,
                 fecha_decision = NOW()
             WHERE id = ? AND docente_id = ? AND estado_solicitud = 'Pendiente'`,
            [estado, comentario || null, id, docenteId]
        );
        return resultado.affectedRows;
    }

    // Solicitud completa con el detalle de equipos
    static async findById(id) {
        const [solicitudes] = await db.execute(
            `SELECT s.id,
                    s.usuario_id,
                    s.docente_id,
                    s.tipo_solicitud,
                    s.estado_solicitud,
                    s.fecha_solicitud,
                    s.fecha_estimada_devolucion,
                    s.justificacion,
                    s.comentario_docente,
                    s.fecha_decision,
                    alumno.nombre AS alumno,
                    alumno.email AS alumno_email,
                    docente.nombre AS docente,
                    docente.email AS docente_email
             FROM solicitudes_prestamo s
             INNER JOIN usuarios alumno ON alumno.id = s.usuario_id
             INNER JOIN usuarios docente ON docente.id = s.docente_id
             WHERE s.id = ?`,
            [id]
        );

        if (solicitudes.length === 0) return null;

        const [equipos] = await db.execute(
            `SELECT d.equipo_id,
                    e.codigo_inventario,
                    e.nombre,
                    e.estado,
                    c.nombre AS categoria
             FROM detalle_solicitud d
             INNER JOIN equipos e ON e.id = d.equipo_id
             LEFT JOIN categorias c ON c.id = e.categoria_id
             WHERE d.solicitud_id = ?
             ORDER BY e.nombre ASC`,
            [id]
        );

        return { ...solicitudes[0], equipos };
    }

    // Cancela (soft delete) una solicitud propia.
    // estadosPermitidos: ['Pendiente'] para alumnos; ['Pendiente','Autorizada'] para docentes.
    static async cancelar(id, usuarioId, estadosPermitidos = ['Pendiente']) {
        const marcadores = estadosPermitidos.map(() => '?').join(', ');
        const [resultado] = await db.execute(
            `UPDATE solicitudes_prestamo
             SET estado_solicitud = 'Cancelada'
             WHERE id = ? AND usuario_id = ? AND estado_solicitud IN (${marcadores})`,
            [id, usuarioId, ...estadosPermitidos]
        );
        return resultado.affectedRows;
    }
}

module.exports = SolicitudModel;
