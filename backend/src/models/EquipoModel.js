const db = require('../config/db');

class EquipoModel {
    // Categorías disponibles para filtrar el catálogo
    static async listarCategorias() {
        const [rows] = await db.execute(
            'SELECT id, nombre, descripcion FROM categorias ORDER BY nombre ASC'
        );
        return rows;
    }

    // Catálogo de equipos con disponibilidad calculada.
    // Un equipo está "solicitado" si pertenece a una solicitud activa (Pendiente/Autorizada/Entregada).
    static async listarCatalogo({ categoriaId = null, buscar = '' } = {}) {
        const condiciones = [];
        const parametros = [];

        if (categoriaId) {
            condiciones.push('e.categoria_id = ?');
            parametros.push(categoriaId);
        }

        if (buscar) {
            condiciones.push('(e.nombre LIKE ? OR e.codigo_inventario LIKE ? OR c.nombre LIKE ?)');
            parametros.push(`%${buscar}%`, `%${buscar}%`, `%${buscar}%`);
        }

        const filtro = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';

        const [rows] = await db.execute(
            `SELECT e.id,
                    e.codigo_inventario,
                    e.nombre,
                    e.estado,
                    e.ubicacion,
                    e.categoria_id,
                    c.nombre AS categoria,
                    EXISTS (
                        SELECT 1
                        FROM detalle_solicitud d
                        INNER JOIN solicitudes_prestamo s ON s.id = d.solicitud_id
                        WHERE d.equipo_id = e.id
                          AND s.estado_solicitud IN ('Pendiente', 'Autorizada', 'Entregada')
                    ) AS solicitado
             FROM equipos e
             LEFT JOIN categorias c ON c.id = e.categoria_id
             ${filtro}
             ORDER BY c.nombre ASC, e.nombre ASC`,
            parametros
        );

        return rows.map((equipo) => ({
            ...equipo,
            solicitado: Boolean(equipo.solicitado),
            disponible: equipo.estado === 'Disponible' && !equipo.solicitado
        }));
    }

    static async findById(id) {
        const [rows] = await db.execute(
            `SELECT e.id, e.codigo_inventario, e.nombre, e.estado, e.ubicacion,
                    e.categoria_id, c.nombre AS categoria
             FROM equipos e
             LEFT JOIN categorias c ON c.id = e.categoria_id
             WHERE e.id = ?`,
            [id]
        );
        return rows[0] || null;
    }

    // Devuelve solo los equipos que NO se pueden solicitar (no existen, no están disponibles o ya están ocupados)
    static async obtenerNoDisponibles(ids) {
        if (!ids.length) return [];

        const marcadores = ids.map(() => '?').join(', ');
        const [rows] = await db.execute(
            `SELECT e.id, e.codigo_inventario, e.nombre, e.estado,
                    EXISTS (
                        SELECT 1
                        FROM detalle_solicitud d
                        INNER JOIN solicitudes_prestamo s ON s.id = d.solicitud_id
                        WHERE d.equipo_id = e.id
                          AND s.estado_solicitud IN ('Pendiente', 'Autorizada', 'Entregada')
                    ) AS solicitado
             FROM equipos e
             WHERE e.id IN (${marcadores})`,
            ids
        );

        const encontrados = new Map(rows.map((row) => [row.id, row]));

        return ids
            .map((id) => {
                const equipo = encontrados.get(id);
                if (!equipo) {
                    return { id, motivo: 'El equipo no existe en el inventario' };
                }
                if (equipo.estado !== 'Disponible') {
                    return { ...equipo, motivo: `Estado actual: ${equipo.estado}` };
                }
                if (equipo.solicitado) {
                    return { ...equipo, motivo: 'Ya está incluido en otra solicitud activa' };
                }
                return null;
            })
            .filter(Boolean);
    }

    // ---------- Módulo Administrador: inventario ----------

    // Estados que el administrador puede fijar manualmente (Prestado lo controla la ventanilla)
    static get ESTADOS_ADMINISTRABLES() {
        return ['Disponible', 'Dañado', 'Mantenimiento', 'Extraviado'];
    }

    // Inventario completo (incluye equipos no disponibles) con disponibilidad calculada
    static async listarInventario({ estado = null, categoriaId = null, buscar = '' } = {}) {
        const condiciones = [];
        const parametros = [];

        if (estado) {
            condiciones.push('e.estado = ?');
            parametros.push(estado);
        }

        if (categoriaId) {
            condiciones.push('e.categoria_id = ?');
            parametros.push(categoriaId);
        }

        if (buscar) {
            condiciones.push('(e.nombre LIKE ? OR e.codigo_inventario LIKE ? OR e.ubicacion LIKE ?)');
            parametros.push(`%${buscar}%`, `%${buscar}%`, `%${buscar}%`);
        }

        const filtro = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';

        const [rows] = await db.execute(
            `SELECT e.id,
                    e.codigo_inventario,
                    e.nombre,
                    e.estado,
                    e.ubicacion,
                    e.categoria_id,
                    e.creado_en,
                    c.nombre AS categoria,
                    EXISTS (
                        SELECT 1
                        FROM detalle_solicitud d
                        INNER JOIN solicitudes_prestamo s ON s.id = d.solicitud_id
                        WHERE d.equipo_id = e.id
                          AND s.estado_solicitud IN ('Pendiente', 'Autorizada', 'Entregada')
                    ) AS solicitado,
                    (SELECT COUNT(DISTINCT d2.solicitud_id)
                     FROM detalle_solicitud d2
                     WHERE d2.equipo_id = e.id) AS total_prestamos
             FROM equipos e
             LEFT JOIN categorias c ON c.id = e.categoria_id
             ${filtro}
             ORDER BY c.nombre ASC, e.nombre ASC`,
            parametros
        );

        return rows.map((equipo) => ({
            ...equipo,
            solicitado: Boolean(equipo.solicitado),
            disponible: equipo.estado === 'Disponible' && !equipo.solicitado
        }));
    }

    // ¿El código de inventario ya existe (excluyendo un id)?
    static async existeCodigo(codigo, exceptoId = null) {
        const parametros = [codigo];
        let sql = 'SELECT id FROM equipos WHERE codigo_inventario = ?';

        if (exceptoId) {
            sql += ' AND id <> ?';
            parametros.push(exceptoId);
        }

        const [rows] = await db.execute(sql, parametros);
        return Boolean(rows[0]);
    }

    static async crear({ codigoInventario, nombre, categoriaId, estado, ubicacion }) {
        const [result] = await db.execute(
            `INSERT INTO equipos (codigo_inventario, nombre, categoria_id, estado, ubicacion)
             VALUES (?, ?, ?, ?, ?)`,
            [codigoInventario, nombre, categoriaId, estado, ubicacion]
        );
        return result.insertId;
    }

    static async actualizar(id, { codigoInventario, nombre, categoriaId, estado, ubicacion }) {
        const [result] = await db.execute(
            `UPDATE equipos
             SET codigo_inventario = ?, nombre = ?, categoria_id = ?, estado = ?, ubicacion = ?
             WHERE id = ?`,
            [codigoInventario, nombre, categoriaId, estado, ubicacion, id]
        );
        return result.affectedRows;
    }

    static async actualizarEstado(id, estado) {
        const [result] = await db.execute(
            'UPDATE equipos SET estado = ? WHERE id = ?',
            [estado, id]
        );
        return result.affectedRows;
    }

    // ¿El equipo pertenece a alguna solicitud activa?
    static async estaSolicitado(id) {
        const [rows] = await db.execute(
            `SELECT 1
             FROM detalle_solicitud d
             INNER JOIN solicitudes_prestamo s ON s.id = d.solicitud_id
             WHERE d.equipo_id = ?
               AND s.estado_solicitud IN ('Pendiente', 'Autorizada', 'Entregada')
             LIMIT 1`,
            [id]
        );
        return Boolean(rows[0]);
    }

    // Historial de préstamos (impediría borrar el equipo sin perder trazabilidad)
    static async contarHistorial(id) {
        const [rows] = await db.execute(
            'SELECT COUNT(*) AS total FROM detalle_solicitud WHERE equipo_id = ?',
            [id]
        );
        return Number((rows[0] || {}).total || 0);
    }

    static async eliminar(id) {
        const [result] = await db.execute('DELETE FROM equipos WHERE id = ?', [id]);
        return result.affectedRows;
    }

    // ---------- Módulo Administrador: categorías ----------

    static async categoriaPorId(id) {
        const [rows] = await db.execute(
            'SELECT id, nombre, descripcion FROM categorias WHERE id = ?',
            [id]
        );
        return rows[0] || null;
    }

    static async existeCategoria(nombre, exceptoId = null) {
        const parametros = [nombre];
        let sql = 'SELECT id FROM categorias WHERE nombre = ?';

        if (exceptoId) {
            sql += ' AND id <> ?';
            parametros.push(exceptoId);
        }

        const [rows] = await db.execute(sql, parametros);
        return Boolean(rows[0]);
    }

    static async crearCategoria({ nombre, descripcion }) {
        const [result] = await db.execute(
            'INSERT INTO categorias (nombre, descripcion) VALUES (?, ?)',
            [nombre, descripcion]
        );
        return result.insertId;
    }

    static async actualizarCategoria(id, { nombre, descripcion }) {
        const [result] = await db.execute(
            'UPDATE categorias SET nombre = ?, descripcion = ? WHERE id = ?',
            [nombre, descripcion, id]
        );
        return result.affectedRows;
    }

    static async contarEquiposDeCategoria(id) {
        const [rows] = await db.execute(
            'SELECT COUNT(*) AS total FROM equipos WHERE categoria_id = ?',
            [id]
        );
        return Number((rows[0] || {}).total || 0);
    }

    static async eliminarCategoria(id) {
        const [result] = await db.execute('DELETE FROM categorias WHERE id = ?', [id]);
        return result.affectedRows;
    }
}

module.exports = EquipoModel;
