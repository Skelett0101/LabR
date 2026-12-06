require('dotenv').config();

const app = require('./src/app');
const pool = require('./src/config/db');

const PORT = process.env.PORT || 5000;

// Verifica la conexión a MySQL antes de levantar el servidor
async function iniciarServidor() {
    try {
        const conexion = await pool.getConnection();
        await conexion.query('SELECT 1');
        conexion.release();
        console.log(`[DB] Conexión exitosa a MySQL (${process.env.DB_HOST}/${process.env.DB_NAME})`);

        app.listen(PORT, () => {
            console.log(`[API] LabControl Backend corriendo en http://localhost:${PORT}`);
            console.log(`[VISTA] Login disponible en http://localhost:${PORT}/login`);
        });
    } catch (error) {
        console.error('[DB] No fue posible conectar con MySQL:', error.message);
        console.error('Verifique que el servicio MySQL esté activo y las credenciales del archivo .env');
        process.exit(1);
    }
}

iniciarServidor();
