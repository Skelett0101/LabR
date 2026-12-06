const db = require('../config/db');

// Roles válidos del sistema (coinciden con el ENUM de la tabla usuarios)
const ROLES = ['ROLE_STUDENT', 'ROLE_TEACHER', 'ROLE_LAB_ASSISTANT', 'ROLE_ADMIN'];

class UsuarioModel {
    static get ROLES() {
        return ROLES;
    }

    // Buscar usuario por email para el login
    static async findByEmail(email) {
        const [rows] = await db.execute('SELECT * FROM usuarios WHERE email = ?', [email]);
        return rows[0] || null;
    }

    // Buscar usuario por ID
    static async findById(id) {
        const [rows] = await db.execute(
            'SELECT id, nombre, email, rol, activo, creado_en FROM usuarios WHERE id = ?',
            [id]
        );
        return rows[0] || null;
    }

    // Devuelve el usuario dueño de un email (excluyendo un id) para validar duplicados
    static async findByEmailExcepto(email, exceptoId) {
        const [rows] = await db.execute(
            'SELECT id FROM usuarios WHERE email = ? AND id <> ?',
            [email, exceptoId]
        );
        return rows[0] || null;
    }

    // Listado administrativo de usuarios con filtros opcionales
    static async listar({ rol = null, buscar = '', activo = null } = {}) {
        const condiciones = [];
        const parametros = [];

        if (rol) {
            condiciones.push('u.rol = ?');
            parametros.push(rol);
        }

        if (buscar) {
            condiciones.push('(u.nombre LIKE ? OR u.email LIKE ?)');
            parametros.push(`%${buscar}%`, `%${buscar}%`);
        }

        if (activo === 0 || activo === 1) {
            condiciones.push('u.activo = ?');
            parametros.push(activo);
        }

        const filtro = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';

        const [rows] = await db.execute(
            `SELECT u.id,
                    u.nombre,
                    u.email,
                    u.rol,
                    u.activo,
                    u.creado_en,
                    (SELECT COUNT(*) FROM solicitudes_prestamo s WHERE s.usuario_id = u.id) AS total_solicitudes
             FROM usuarios u
             ${filtro}
             ORDER BY u.rol ASC, u.nombre ASC`,
            parametros
        );

        return rows.map((usuario) => ({ ...usuario, activo: Boolean(usuario.activo) }));
    }

    // Crear nuevo usuario (la contraseña ya llega hasheada desde el controlador)
    static async create({ nombre, email, password, rol, activo = 1 }) {
        const [result] = await db.execute(
            'INSERT INTO usuarios (nombre, email, password, rol, activo) VALUES (?, ?, ?, ?, ?)',
            [nombre, email, password, rol, activo ? 1 : 0]
        );
        return result.insertId;
    }

    // Actualiza los datos editables (sin tocar la contraseña)
    static async actualizar(id, { nombre, email, rol }) {
        const [result] = await db.execute(
            'UPDATE usuarios SET nombre = ?, email = ?, rol = ? WHERE id = ?',
            [nombre, email, rol, id]
        );
        return result.affectedRows;
    }

    // Cambia la contraseña (hash bcrypt)
    static async actualizarPassword(id, hash) {
        const [result] = await db.execute(
            'UPDATE usuarios SET password = ? WHERE id = ?',
            [hash, id]
        );
        return result.affectedRows;
    }

    // Baja / alta lógica del usuario
    static async actualizarEstado(id, activo) {
        const [result] = await db.execute(
            'UPDATE usuarios SET activo = ? WHERE id = ?',
            [activo ? 1 : 0, id]
        );
        return result.affectedRows;
    }

    static async eliminar(id) {
        const [result] = await db.execute('DELETE FROM usuarios WHERE id = ?', [id]);
        return result.affectedRows;
    }

    // Dependencias que impiden borrar físicamente a un usuario
    static async contarDependencias(id) {
        const [rows] = await db.execute(
            `SELECT
                (SELECT COUNT(*) FROM solicitudes_prestamo WHERE usuario_id = ?) AS solicitudes_solicitante,
                (SELECT COUNT(*) FROM solicitudes_prestamo WHERE docente_id = ?) AS solicitudes_autorizante,
                (SELECT COUNT(*) FROM movimientos_ventanilla WHERE encargado_id = ?) AS movimientos_ventanilla`,
            [id, id, id]
        );

        const fila = rows[0] || {};
        return {
            solicitudes_solicitante: Number(fila.solicitudes_solicitante || 0),
            solicitudes_autorizante: Number(fila.solicitudes_autorizante || 0),
            movimientos_ventanilla: Number(fila.movimientos_ventanilla || 0)
        };
    }

    // Cantidad de administradores activos (protege al último ROLE_ADMIN)
    static async contarAdminsActivos() {
        const [rows] = await db.execute(
            "SELECT COUNT(*) AS total FROM usuarios WHERE rol = 'ROLE_ADMIN' AND activo = 1"
        );
        return Number((rows[0] || {}).total || 0);
    }
}

module.exports = UsuarioModel;
