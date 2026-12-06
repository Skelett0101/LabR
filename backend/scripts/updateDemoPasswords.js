require('dotenv').config();

const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

// Credenciales individuales de los usuarios de prueba.
// Uso: npm run db:passwords
// Permite restaurar/actualizar las contraseñas sin borrar datos existentes.
const CUENTAS = [
    { email: 'admin@labcontrol.com', password: 'admin123' },
    { email: 'encargado@labcontrol.com', password: 'encargado123' },
    { email: 'docente@labcontrol.com', password: 'docente123' },
    { email: 'alumno@labcontrol.com', password: 'alumno123' }
];

async function actualizarPasswords() {
    let conexion;

    try {
        conexion = await mysql.createConnection({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '123456',
            database: process.env.DB_NAME || 'labcontrol_db'
        });

        for (const cuenta of CUENTAS) {
            const hash = await bcrypt.hash(cuenta.password, 10);
            const [resultado] = await conexion.execute(
                'UPDATE usuarios SET password = ? WHERE email = ?',
                [hash, cuenta.email]
            );
            const estado = resultado.affectedRows > 0 ? 'actualizado' : 'no encontrado';
            console.log(`[PASS] ${cuenta.email} -> ${estado}`);
        }

        console.log('[PASS] Contraseñas individuales aplicadas correctamente');
    } catch (error) {
        console.error('[PASS] Error al actualizar contraseñas:', error.message);
        process.exitCode = 1;
    } finally {
        if (conexion) {
            await conexion.end();
        }
    }
}

actualizarPasswords();
