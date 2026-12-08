require('dotenv').config();

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const RUTA_RAIZ = path.resolve(__dirname, '..', '..');
const RUTA_SCHEMA = path.join(RUTA_RAIZ, 'database', 'schema.sql');
const RUTA_SEED = path.join(RUTA_RAIZ, 'database', 'seed.sql');

// Devuelve (en minúsculas) las columnas existentes de una tabla
async function obtenerColumnas(conexion, tabla) {
    const [filas] = await conexion.query(
        `SELECT column_name AS columna FROM information_schema.columns
         WHERE table_schema = ? AND table_name = ?`,
        [process.env.DB_NAME || 'labcontrol_db', tabla]
    );
    return filas.map((fila) => fila.columna.toLowerCase());
}

// Migración idempotente: agrega la columna solo si no existe.
// Devuelve true cuando la columna tuvo que crearse.
async function agregarColumnaSiFalta(conexion, tabla, columna, definicion) {
    const existentes = await obtenerColumnas(conexion, tabla);
    if (existentes.includes(columna.toLowerCase())) return false;

    await conexion.query(`ALTER TABLE ${tabla} ADD COLUMN ${definicion}`);
    console.log(`[DB] Migración aplicada (${tabla}.${columna})`);
    return true;
}

// Inicializa la base de datos de forma idempotente:
// 1) crea la base y las tablas si no existen
// 2) inserta los datos de prueba SOLO si la tabla usuarios está vacía
async function inicializarBaseDeDatos() {
    let conexion;

    try {
        conexion = await mysql.createConnection({
            host: process.env.DB_HOST || 'localhost',
            user: process.env.DB_USER || 'root',
            password: process.env.DB_PASSWORD || '123456',
            allowPublicKeyRetrieval: true,
            multipleStatements: true
        });

        console.log('[DB] Conexión establecida con MySQL');

        const schemaSql = fs.readFileSync(RUTA_SCHEMA, 'utf8');
        await conexion.query(schemaSql);
        console.log('[DB] Esquema aplicado (tablas verificadas/creadas)');

        // Migración idempotente: agrega el estado 'Cancelada' a solicitudes existentes
        await conexion.query(
            `ALTER TABLE solicitudes_prestamo
             MODIFY COLUMN estado_solicitud
             ENUM('Pendiente', 'Autorizada', 'Rechazada', 'Entregada', 'Devuelta', 'Cancelada', 'Finalizada')
             DEFAULT 'Pendiente'`
        );
        console.log('[DB] Migración aplicada (estado_solicitud incluye Cancelada)');

        // Migración idempotente: columnas de decisión del docente (módulo Docente)
        await agregarColumnaSiFalta(conexion, 'solicitudes_prestamo', 'comentario_docente',
            'comentario_docente TEXT NULL AFTER justificacion');
        await agregarColumnaSiFalta(conexion, 'solicitudes_prestamo', 'fecha_decision',
            'fecha_decision DATETIME NULL AFTER comentario_docente');

        // Migración idempotente: tipo de solicitud (módulo Encargado / préstamos directos).
        // Al crear la columna se clasifican las solicitudes antiguas de cátedra
        // (el solicitante es el propio docente autorizante).
        const tipoCreado = await agregarColumnaSiFalta(conexion, 'solicitudes_prestamo', 'tipo_solicitud',
            "tipo_solicitud ENUM('Estudiante', 'Cátedra', 'Directa') NOT NULL DEFAULT 'Estudiante' AFTER docente_id");
        if (tipoCreado) {
            await conexion.query(
                "UPDATE solicitudes_prestamo SET tipo_solicitud = 'Cátedra' WHERE usuario_id = docente_id"
            );
            console.log('[DB] Migración aplicada (solicitudes de cátedra clasificadas)');
        }

        // Migración idempotente: baja lógica de usuarios (módulo Administrador)
        await agregarColumnaSiFalta(conexion, 'usuarios', 'activo',
            'activo TINYINT(1) NOT NULL DEFAULT 1 AFTER rol');

        // Migración idempotente: resultado técnico del check-in (módulo Encargado)
        await agregarColumnaSiFalta(conexion, 'movimientos_ventanilla', 'estado_devolucion',
            "estado_devolucion ENUM('Buen estado', 'Con daños', 'Requiere mantenimiento') NULL AFTER pruebas_previas_ok");
        await agregarColumnaSiFalta(conexion, 'movimientos_ventanilla', 'danos_reportados',
            'danos_reportados TEXT NULL AFTER estado_devolucion');
        await agregarColumnaSiFalta(conexion, 'movimientos_ventanilla', 'equipos_afectados',
            'equipos_afectados VARCHAR(255) NULL AFTER danos_reportados');

        const nombreBd = process.env.DB_NAME || 'labcontrol_db';
        const [usuarios] = await conexion.query(
            `SELECT COUNT(*) AS total FROM \`${nombreBd}\`.usuarios`
        );
        const totalUsuarios = usuarios[0].total;

        if (totalUsuarios === 0) {
            const seedSql = fs.readFileSync(RUTA_SEED, 'utf8');
            await conexion.query(seedSql);
            console.log('[DB] Datos iniciales insertados (seed.sql)');
        } else {
            console.log(`[DB] La tabla usuarios ya contiene ${totalUsuarios} registro(s). Seed omitido para no duplicar datos.`);
        }

        const [tablas] = await conexion.query(
            `SELECT table_name AS tabla FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name`,
            [nombreBd]
        );
        console.log(`[DB] Tablas en ${nombreBd}: ${tablas.map(t => t.tabla).join(', ')}`);

        const [roles] = await conexion.query(
            `SELECT rol, COUNT(*) AS total FROM \`${nombreBd}\`.usuarios GROUP BY rol`
        );
        roles.forEach(r => console.log(`[DB]   ${r.rol}: ${r.total} usuario(s)`));

        console.log('[DB] Inicialización finalizada correctamente');
    } catch (error) {
        console.error('[DB] Error al inicializar la base de datos:', error.message);
        process.exitCode = 1;
    } finally {
        if (conexion) {
            await conexion.end();
        }
    }
}

inicializarBaseDeDatos();
