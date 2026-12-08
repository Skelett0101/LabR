const db = require('../config/db');

// Convierte un valor en entero acotado. Se usa para interpolar el LIMIT
// (mysql2 no siempre admite LIMIT con placeholder en sentencias preparadas).
function limiteSeguro(valor, defecto = 10, maximo = 100) {
    const numero = Number.parseInt(valor, 10);
    if (!Number.isInteger(numero)) return defecto;
    return Math.min(Math.max(numero, 1), maximo);
}

class ReporteModel {
    // Tablero de indicadores globales del sistema
    static async resumen() {
        const [porRolActivo] = await db.execute(
            'SELECT rol, activo, COUNT(*) AS total FROM usuarios GROUP BY rol, activo'
        );
        const [porEstadoEquipo] = await db.execute(
            'SELECT estado, COUNT(*) AS total FROM equipos GROUP BY estado'
        );
        const [porEstadoSolicitud] = await db.execute(
            'SELECT estado_solicitud, COUNT(*) AS total FROM solicitudes_prestamo GROUP BY estado_solicitud'
        );
        const [porTipoSolicitud] = await db.execute(
            'SELECT tipo_solicitud, COUNT(*) AS total FROM solicitudes_prestamo GROUP BY tipo_solicitud'
        );
        const [porMovimiento] = await db.execute(
            'SELECT tipo_movimiento, COUNT(*) AS total FROM movimientos_ventanilla GROUP BY tipo_movimiento'
        );
        const [incidencias] = await db.execute(
            `SELECT COUNT(*) AS total
             FROM movimientos_ventanilla
             WHERE estado_devolucion IS NOT NULL AND estado_devolucion <> 'Buen estado'`
        );

        const usuariosPorRol = {};
        let usuariosTotales = 0;
        let usuariosActivos = 0;
        let usuariosInactivos = 0;

        for (const fila of porRolActivo) {
            const total = Number(fila.total);
            usuariosTotales += total;
            if (fila.activo) usuariosActivos += total;
            else usuariosInactivos += total;

            if (!usuariosPorRol[fila.rol]) usuariosPorRol[fila.rol] = 0;
            usuariosPorRol[fila.rol] += total;
        }

        const equiposPorEstado = {};
        let equiposTotales = 0;
        for (const fila of porEstadoEquipo) {
            equiposPorEstado[fila.estado] = Number(fila.total);
            equiposTotales += Number(fila.total);
        }

        const solicitudesPorEstado = {};
        let solicitudesTotales = 0;
        for (const fila of porEstadoSolicitud) {
            solicitudesPorEstado[fila.estado_solicitud] = Number(fila.total);
            solicitudesTotales += Number(fila.total);
        }

        const solicitudesPorTipo = {};
        for (const fila of porTipoSolicitud) {
            solicitudesPorTipo[fila.tipo_solicitud] = Number(fila.total);
        }

        const ventanillaPorTipo = {};
        for (const fila of porMovimiento) {
            ventanillaPorTipo[fila.tipo_movimiento] = Number(fila.total);
        }

        return {
            usuarios: {
                total: usuariosTotales,
                activos: usuariosActivos,
                inactivos: usuariosInactivos,
                porRol: usuariosPorRol
            },
            equipos: {
                total: equiposTotales,
                disponibles: equiposPorEstado.Disponible || 0,
                porEstado: equiposPorEstado
            },
            solicitudes: {
                total: solicitudesTotales,
                porEstado: solicitudesPorEstado,
                porTipo: solicitudesPorTipo
            },
            ventanilla: {
                entregas: ventanillaPorTipo['Check-out (Entrega)'] || 0,
                devoluciones: ventanillaPorTipo['Check-in (Devuelta)'] || 0,
                incidencias: Number(incidencias[0].total) || 0
            }
        };
    }
    // Equipos con más préstamos entregados (histórico)
    static async equiposMasPrestados({ limite = 10 } = {}) {
        const tope = limiteSeguro(limite, 10, 100);
        const [rows] = await db.execute(
            `SELECT e.id,
                    e.codigo_inventario,
                    e.nombre,
                    e.estado,
                    c.nombre AS categoria,
                    COUNT(DISTINCT s.id) AS total_prestamos
             FROM equipos e
             LEFT JOIN categorias c ON c.id = e.categoria_id
             LEFT JOIN detalle_solicitud d ON d.equipo_id = e.id
             LEFT JOIN solicitudes_prestamo s
                    ON s.id = d.solicitud_id
                   AND s.estado_solicitud IN ('Entregada', 'Devuelta', 'Finalizada')
             GROUP BY e.id
             ORDER BY total_prestamos DESC, e.nombre ASC
             LIMIT ${tope}`
        );
        return rows.map((fila) => ({ ...fila, total_prestamos: Number(fila.total_prestamos) }));
    }

    // Devoluciones con incidencia registradas en ventanilla (más recientes primero)
    static async danosRecientes({ limite = 10 } = {}) {
        const tope = limiteSeguro(limite, 10, 100);
        const [rows] = await db.execute(
            `SELECT m.id,
                    m.solicitud_id,
                    m.estado_devolucion,
                    m.danos_reportados,
                    m.equipos_afectados,
                    m.fecha_movimiento,
                    prestatario.nombre AS solicitante,
                    prestatario.email AS solicitante_email,
                    encargado.nombre AS encargado
             FROM movimientos_ventanilla m
             INNER JOIN solicitudes_prestamo s ON s.id = m.solicitud_id
             INNER JOIN usuarios prestatario ON prestatario.id = s.usuario_id
             INNER JOIN usuarios encargado ON encargado.id = m.encargado_id
             WHERE m.estado_devolucion IS NOT NULL AND m.estado_devolucion <> 'Buen estado'
             ORDER BY m.fecha_movimiento DESC, m.id DESC
             LIMIT ${tope}`
        );
        return rows;
    }

    // Ranking de prestatarios (alumnos y docentes) por actividad de préstamo
    static async usuariosRanking({ limite = 10 } = {}) {
        const tope = limiteSeguro(limite, 10, 100);
        const [rows] = await db.execute(
            `SELECT u.id,
                    u.nombre,
                    u.email,
                    u.rol,
                    COUNT(DISTINCT s.id) AS total_solicitudes,
                    COUNT(DISTINCT CASE WHEN s.estado_solicitud IN ('Entregada', 'Devuelta', 'Finalizada')
                                        THEN s.id END) AS entregadas,
                    COUNT(DISTINCT CASE WHEN m.estado_devolucion IS NOT NULL
                                         AND m.estado_devolucion <> 'Buen estado'
                                        THEN m.solicitud_id END) AS con_incidencia
             FROM usuarios u
             INNER JOIN solicitudes_prestamo s ON s.usuario_id = u.id
             LEFT JOIN movimientos_ventanilla m ON m.solicitud_id = s.id
             WHERE u.rol IN ('ROLE_STUDENT', 'ROLE_TEACHER')
             GROUP BY u.id
             ORDER BY total_solicitudes DESC, u.nombre ASC
             LIMIT ${tope}`
        );
        return rows.map((fila) => ({
            ...fila,
            total_solicitudes: Number(fila.total_solicitudes),
            entregadas: Number(fila.entregadas),
            con_incidencia: Number(fila.con_incidencia)
        }));
    }
}

module.exports = ReporteModel;


