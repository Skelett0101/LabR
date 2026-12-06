const jwt = require('jsonwebtoken');

const authMiddleware = {
    // Middleware para verificar token JWT
    verificarToken: (req, res, next) => {
        const authHeader = req.headers['authorization'];
        const token = authHeader && authHeader.split(' ')[1]; // Formato: Bearer TOKEN

        if (!token) {
            return res.status(401).json({ error: 'Acceso denegado: Token no proporcionado' });
        }

        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET || 'labcontrol_secret_jwt_key_2026');
            req.usuario = decoded;
            next();
        } catch (error) {
            return res.status(403).json({ error: 'Token inválido o expirado' });
        }
    },

    // Middleware para verificar roles permitidos
    verificarRoles: (...rolesPermitidos) => {
        return (req, res, next) => {
            if (!req.usuario || !rolesPermitidos.includes(req.usuario.rol)) {
                return res.status(403).json({ error: 'Acceso denegado: Permisos insuficientes' });
            }
            next();
        };
    }
};

module.exports = authMiddleware;
