const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const UsuarioModel = require('../models/UsuarioModel');

const authController = {
    // Controlador de Login
    login: async (req, res) => {
        try {
            const { email, password } = req.body;

            if (!email || !password) {
                return res.status(400).json({ error: 'Por favor, ingrese email y contraseña' });
            }

            const emailNormalizado = String(email).trim().toLowerCase();

            // Buscar usuario en el modelo
            const usuario = await UsuarioModel.findByEmail(emailNormalizado);

            if (!usuario) {
                return res.status(401).json({ error: 'Credenciales inválidas' });
            }

            // Los usuarios dados de baja por el administrador no pueden iniciar sesión
            if (Number(usuario.activo) === 0) {
                return res.status(403).json({
                    error: 'Usuario inactivo. Contacte al administrador del sistema.'
                });
            }

            // Verificación de contraseña: soporta hash bcrypt y texto plano (datos legados)
            const esHashBcrypt = typeof usuario.password === 'string' && usuario.password.startsWith('$2');
            const isMatch = esHashBcrypt
                ? await bcrypt.compare(password, usuario.password)
                : password === usuario.password;

            if (!isMatch) {
                return res.status(401).json({ error: 'Credenciales inválidas' });
            }

            // Generación de Token JWT
            const payload = {
                id: usuario.id,
                nombre: usuario.nombre,
                email: usuario.email,
                rol: usuario.rol
            };

            const token = jwt.sign(
                payload,
                process.env.JWT_SECRET || 'labcontrol_secret_jwt_key_2026',
                { expiresIn: '8h' }
            );

            return res.json({
                mensaje: 'Inicio de sesión exitoso',
                token,
                usuario: {
                    id: usuario.id,
                    nombre: usuario.nombre,
                    email: usuario.email,
                    rol: usuario.rol
                }
            });
        } catch (error) {
            console.error('Error en authController.login:', error);
            return res.status(500).json({ error: 'Error interno del servidor en el inicio de sesión' });
        }
    },

    // Perfil del usuario autenticado
    getPerfil: async (req, res) => {
        try {
            const usuario = await UsuarioModel.findById(req.usuario.id);
            if (!usuario) {
                return res.status(404).json({ error: 'Usuario no encontrado' });
            }
            return res.json({ usuario });
        } catch (error) {
            console.error('Error en authController.getPerfil:', error);
            return res.status(500).json({ error: 'Error al obtener el perfil' });
        }
    }
};

module.exports = authController;
