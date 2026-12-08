const bcrypt = require('bcryptjs');
const UsuarioModel = require('../models/UsuarioModel');

const MIN_PASSWORD = 8;
const MAX_NOMBRE = 120;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Normaliza y valida el correo. Devuelve { email } o { error }.
function normalizarEmail(valor) {
    if (valor === undefined || valor === null) return { error: 'El correo electrónico es obligatorio' };
    const email = String(valor).trim().toLowerCase();
    if (email === '') return { error: 'El correo electrónico es obligatorio' };
    if (email.length > 150) return { error: 'El correo electrónico es demasiado largo' };
    if (!RE_EMAIL.test(email)) return { error: 'El correo electrónico no es válido' };
    return { email };
}

// Normaliza y valida el nombre completo. Devuelve { nombre } o { error }.
function normalizarNombre(valor) {
    if (valor === undefined || valor === null) return { error: 'El nombre es obligatorio' };
    const nombre = String(valor).trim();
    if (nombre.length < 2) return { error: 'El nombre debe tener al menos 2 caracteres' };
    if (nombre.length > MAX_NOMBRE) return { error: `El nombre no puede superar los ${MAX_NOMBRE} caracteres` };
    return { nombre };
}

// Interpreta un flag boolean-style; devuelve null si es ambiguo.
function parseActivo(valor) {
    if (valor === true || valor === 1) return 1;
    if (valor === false || valor === 0) return 0;
    if (typeof valor === 'string') {
        const v = valor.trim().toLowerCase();
        if (['1', 'true', 'si', 'sí', 'on'].includes(v)) return 1;
        if (['0', 'false', 'no', 'off'].includes(v)) return 0;
    }
    return null;
}

// Valida el identificador de la ruta; devuelve null si es inválido.
function parseId(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Normaliza el flag activo a booleano para una respuesta consistente de la API
function normalizarUsuario(usuario) {
    if (!usuario) return usuario;
    return { ...usuario, activo: Boolean(usuario.activo) };
}

const adminUsuariosController = {
    // GET /api/admin/usuarios?rol=&buscar=&activo=
    listar: async (req, res) => {
        try {
            const { rol, buscar } = req.query;

            if (rol && !UsuarioModel.ROLES.includes(rol)) {
                return res.status(400).json({
                    error: 'El rol solicitado no es válido',
                    roles: UsuarioModel.ROLES
                });
            }

            const texto = typeof buscar === 'string' ? buscar.trim() : '';
            if (texto.length > 100) {
                return res.status(400).json({ error: 'El texto de búsqueda es demasiado largo' });
            }

            let activo = null;
            if (req.query.activo !== undefined && req.query.activo !== '') {
                activo = parseActivo(req.query.activo);
                if (activo === null) {
                    return res.status(400).json({ error: 'El filtro de estado (activo) no es válido' });
                }
            }

            const usuarios = await UsuarioModel.listar({ rol: rol || null, buscar: texto, activo });
            return res.json({ total: usuarios.length, usuarios });
        } catch (error) {
            console.error('Error en adminUsuariosController.listar:', error);
            return res.status(500).json({ error: 'Error al listar los usuarios' });
        }
    },

    // GET /api/admin/usuarios/:id
    detalle: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del usuario no es válido' });
            }

            const usuario = await UsuarioModel.findById(id);
            if (!usuario) {
                return res.status(404).json({ error: 'Usuario no encontrado' });
            }

            return res.json({ usuario: normalizarUsuario(usuario) });
        } catch (error) {
            console.error('Error en adminUsuariosController.detalle:', error);
            return res.status(500).json({ error: 'Error al obtener el usuario' });
        }
    },

    // POST /api/admin/usuarios
    crear: async (req, res) => {
        try {
            const cuerpo = req.body || {};

            const { nombre, error: errorNombre } = normalizarNombre(cuerpo.nombre);
            if (errorNombre) return res.status(400).json({ error: errorNombre });

            const { email, error: errorEmail } = normalizarEmail(cuerpo.email);
            if (errorEmail) return res.status(400).json({ error: errorEmail });

            const password = cuerpo.password === undefined || cuerpo.password === null ? '' : String(cuerpo.password);
            if (password.length < MIN_PASSWORD) {
                return res.status(400).json({ error: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres` });
            }

            const rol = cuerpo.rol;
            if (!UsuarioModel.ROLES.includes(rol)) {
                return res.status(400).json({ error: 'El rol indicado no es válido', roles: UsuarioModel.ROLES });
            }

            const duplicado = await UsuarioModel.findByEmail(email);
            if (duplicado) {
                return res.status(409).json({ error: 'Ya existe un usuario registrado con ese correo electrónico' });
            }

            const hash = await bcrypt.hash(password, 10);
            const id = await UsuarioModel.create({ nombre, email, password: hash, rol, activo: 1 });

            return res.status(201).json({
                mensaje: 'Usuario creado correctamente',
                usuario: normalizarUsuario(await UsuarioModel.findById(id))
            });
        } catch (error) {
            console.error('Error en adminUsuariosController.crear:', error);
            return res.status(500).json({ error: 'Error al crear el usuario' });
        }
    },

    // PUT /api/admin/usuarios/:id  (nombre, email y rol; no toca la contraseña)
    actualizar: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del usuario no es válido' });
            }

            const usuario = await UsuarioModel.findById(id);
            if (!usuario) {
                return res.status(404).json({ error: 'Usuario no encontrado' });
            }

            const cuerpo = req.body || {};

            const { nombre, error: errorNombre } = normalizarNombre(cuerpo.nombre);
            if (errorNombre) return res.status(400).json({ error: errorNombre });

            const { email, error: errorEmail } = normalizarEmail(cuerpo.email);
            if (errorEmail) return res.status(400).json({ error: errorEmail });

            const rol = cuerpo.rol;
            if (!UsuarioModel.ROLES.includes(rol)) {
                return res.status(400).json({ error: 'El rol indicado no es válido', roles: UsuarioModel.ROLES });
            }

            const duplicado = await UsuarioModel.findByEmailExcepto(email, id);
            if (duplicado) {
                return res.status(409).json({ error: 'Otro usuario ya usa ese correo electrónico' });
            }

            // No permitir degradar al último administrador activo.
            if (usuario.rol === 'ROLE_ADMIN' && usuario.activo && rol !== 'ROLE_ADMIN') {
                const adminsActivos = await UsuarioModel.contarAdminsActivos();
                if (adminsActivos <= 1) {
                    return res.status(409).json({
                        error: 'No es posible cambiar el rol del último administrador activo del sistema'
                    });
                }
            }

            await UsuarioModel.actualizar(id, { nombre, email, rol });

            return res.json({
                mensaje: 'Usuario actualizado correctamente',
                usuario: normalizarUsuario(await UsuarioModel.findById(id))
            });
        } catch (error) {
            console.error('Error en adminUsuariosController.actualizar:', error);
            return res.status(500).json({ error: 'Error al actualizar el usuario' });
        }
    },

    // PATCH /api/admin/usuarios/:id/password
    cambiarPassword: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del usuario no es válido' });
            }

            const usuario = await UsuarioModel.findById(id);
            if (!usuario) {
                return res.status(404).json({ error: 'Usuario no encontrado' });
            }

            const cuerpo = req.body || {};
            const password = cuerpo.password === undefined || cuerpo.password === null ? '' : String(cuerpo.password);
            if (password.length < MIN_PASSWORD) {
                return res.status(400).json({ error: `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres` });
            }

            const hash = await bcrypt.hash(password, 10);
            await UsuarioModel.actualizarPassword(id, hash);

            return res.json({ mensaje: 'Contraseña actualizada correctamente' });
        } catch (error) {
            console.error('Error en adminUsuariosController.cambiarPassword:', error);
            return res.status(500).json({ error: 'Error al actualizar la contraseña' });
        }
    },

    // PATCH /api/admin/usuarios/:id/estado  (baja / alta lógica)
    cambiarEstado: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del usuario no es válido' });
            }

            const usuario = await UsuarioModel.findById(id);
            if (!usuario) {
                return res.status(404).json({ error: 'Usuario no encontrado' });
            }

            const cuerpo = req.body || {};
            const activo = parseActivo(cuerpo.activo);
            if (activo === null) {
                return res.status(400).json({ error: 'Debe indicar el nuevo estado (activo: true/false)' });
            }

            if (activo === 0) {
                if (id === req.usuario.id) {
                    return res.status(400).json({ error: 'No puede desactivar su propia cuenta' });
                }
                if (usuario.rol === 'ROLE_ADMIN') {
                    const adminsActivos = await UsuarioModel.contarAdminsActivos();
                    if (adminsActivos <= 1) {
                        return res.status(409).json({
                            error: 'No es posible desactivar al último administrador activo del sistema'
                        });
                    }
                }
            }

            await UsuarioModel.actualizarEstado(id, activo === 1);

            return res.json({
                mensaje: activo === 1 ? 'Usuario activado correctamente' : 'Usuario desactivado correctamente',
                usuario: normalizarUsuario(await UsuarioModel.findById(id))
            });
        } catch (error) {
            console.error('Error en adminUsuariosController.cambiarEstado:', error);
            return res.status(500).json({ error: 'Error al cambiar el estado del usuario' });
        }
    },

    // DELETE /api/admin/usuarios/:id  (baja física solo si no tiene historial)
    eliminar: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del usuario no es válido' });
            }

            const usuario = await UsuarioModel.findById(id);
            if (!usuario) {
                return res.status(404).json({ error: 'Usuario no encontrado' });
            }

            if (id === req.usuario.id) {
                return res.status(400).json({ error: 'No puede eliminar su propia cuenta' });
            }

            if (usuario.rol === 'ROLE_ADMIN') {
                const adminsActivos = await UsuarioModel.contarAdminsActivos();
                if (adminsActivos <= 1) {
                    return res.status(409).json({
                        error: 'No es posible eliminar al último administrador activo del sistema'
                    });
                }
            }

            const dependencias = await UsuarioModel.contarDependencias(id);
            const total = dependencias.solicitudes_solicitante +
                dependencias.solicitudes_autorizante +
                dependencias.movimientos_ventanilla;

            if (total > 0) {
                return res.status(409).json({
                    error: 'El usuario tiene historial de préstamos y no puede eliminarse; desactívelo en su lugar',
                    dependencias
                });
            }

            await UsuarioModel.eliminar(id);
            return res.json({ mensaje: 'Usuario eliminado correctamente' });
        } catch (error) {
            console.error('Error en adminUsuariosController.eliminar:', error);
            return res.status(500).json({ error: 'Error al eliminar el usuario' });
        }
    }
};

module.exports = adminUsuariosController;
