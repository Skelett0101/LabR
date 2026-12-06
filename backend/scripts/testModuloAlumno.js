require('dotenv').config();

// Pruebas de integración del Módulo de Alumno.
// Requiere el servidor corriendo (npm start).
// Uso: npm run test:alumno

const API_URL = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}/api`;

let aprobadas = 0;
let fallidas = 0;
const solicitudesCreadas = [];

function ok(descripcion) {
    aprobadas += 1;
    console.log(`  [OK]    ${descripcion}`);
}

function fallo(descripcion, detalle) {
    fallidas += 1;
    console.log(`  [FALLO] ${descripcion}${detalle ? ' -> ' + detalle : ''}`);
}

function verificar(condicion, descripcion, detalle) {
    if (condicion) ok(descripcion);
    else fallo(descripcion, detalle);
}

async function peticion(ruta, { metodo = 'GET', token, cuerpo } = {}) {
    const respuesta = await fetch(`${API_URL}${ruta}`, {
        method: metodo,
        headers: Object.assign(
            { 'Content-Type': 'application/json' },
            token ? { Authorization: `Bearer ${token}` } : {}
        ),
        body: cuerpo ? JSON.stringify(cuerpo) : undefined
    });

    let datos = null;
    try {
        datos = await respuesta.json();
    } catch (error) {
        datos = null;
    }

    return { status: respuesta.status, datos };
}

async function login(email, password) {
    const { status, datos } = await peticion('/auth/login', {
        metodo: 'POST',
        cuerpo: { email, password }
    });
    if (status !== 200) throw new Error(`Login fallido para ${email} (status ${status})`);
    return datos.token;
}

function fechaFutura(dias = 2) {
    const fecha = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}T10:00`;
}

async function ejecutar() {
    console.log(`\n=== Pruebas del Módulo de Alumno ===\nAPI: ${API_URL}\n`);

    // ---------- 1. Autenticación por rol ----------
    console.log('1) Autenticación');
    const tokenAlumno = await login('alumno@labcontrol.com', 'alumno123');
    const tokenDocente = await login('docente@labcontrol.com', 'docente123');
    const tokenAdmin = await login('admin@labcontrol.com', 'admin123');
    verificar(Boolean(tokenAlumno && tokenDocente && tokenAdmin), 'Login de alumno, docente y administrador');

    // ---------- 2. Catálogo ----------
    console.log('\n2) Catálogo y disponibilidad');
    const categorias = await peticion('/equipos/categorias', { token: tokenAlumno });
    verificar(categorias.status === 200 && Array.isArray(categorias.datos.categorias),
        'GET /equipos/categorias devuelve las categorías', JSON.stringify(categorias.datos));
    verificar(categorias.datos && categorias.datos.categorias.length >= 3,
        'Existen al menos 3 categorías de ejemplo');

    const catalogo = await peticion('/equipos', { token: tokenAlumno });
    verificar(catalogo.status === 200 && Array.isArray(catalogo.datos.equipos),
        'GET /equipos devuelve el catálogo', JSON.stringify(catalogo.datos));

    const equipos = (catalogo.datos && catalogo.datos.equipos) || [];
    verificar(equipos.length >= 4, `El catálogo tiene ${equipos.length} equipos`);
    verificar(equipos.every((e) => typeof e.disponible === 'boolean'),
        'Cada equipo expone su disponibilidad calculada');

    const filtrado = await peticion(`/equipos?categoria=${categorias.datos.categorias[0].id}`, { token: tokenAlumno });
    verificar(filtrado.status === 200 && filtrado.datos.equipos.length > 0
        && filtrado.datos.equipos.every((e) => e.categoria_id === categorias.datos.categorias[0].id),
        'El filtro por categoría funciona');

    const busqueda = await peticion('/equipos?buscar=Laptop', { token: tokenAlumno });
    verificar(busqueda.status === 200 && busqueda.datos.equipos.length > 0,
        'La búsqueda por texto funciona');

    const sinToken = await peticion('/equipos');
    verificar(sinToken.status === 401, 'GET /equipos sin token responde 401', `status ${sinToken.status}`);

    // ---------- 3. Docentes ----------
    console.log('\n3) Docentes que autorizan');
    const docentes = await peticion('/solicitudes/docentes', { token: tokenAlumno });
    verificar(docentes.status === 200 && docentes.datos.docentes.length >= 1,
        'GET /solicitudes/docentes devuelve docentes', JSON.stringify(docentes.datos));
    const docenteId = docentes.datos.docentes[0].id;

    // ---------- 4. Creación de solicitud ----------
    console.log('\n4) Creación de solicitudes');
    const disponibles = equipos.filter((e) => e.disponible).slice(0, 2);
    verificar(disponibles.length === 2, 'Hay al menos 2 equipos disponibles para solicitar');

    const crear = await peticion('/solicitudes', {
        metodo: 'POST',
        token: tokenAlumno,
        cuerpo: {
            docenteId,
            fechaEstimadaDevolucion: fechaFutura(3),
            justificacion: 'Práctica de laboratorio de redes (prueba automatizada).',
            equipos: disponibles.map((e) => e.id)
        }
    });
    verificar(crear.status === 201, 'POST /solicitudes crea la solicitud', JSON.stringify(crear.datos));
    verificar(crear.datos && crear.datos.solicitud && crear.datos.solicitud.estado_solicitud === 'Pendiente',
        'La solicitud nace en estado Pendiente');
    verificar(crear.datos && crear.datos.solicitud.equipos.length === disponibles.length,
        'La solicitud guarda el detalle de equipos');

    const idSolicitud = crear.datos && crear.datos.solicitud ? crear.datos.solicitud.id : null;
    if (idSolicitud) solicitudesCreadas.push(idSolicitud);

    const sinEquipos = await peticion('/solicitudes', {
        metodo: 'POST',
        token: tokenAlumno,
        cuerpo: { docenteId, fechaEstimadaDevolucion: fechaFutura(3), justificacion: 'Intento sin equipos seleccionados.' }
    });
    verificar(sinEquipos.status === 400, 'Sin equipos responde 400', `status ${sinEquipos.status}`);

    const fechaPasada = await peticion('/solicitudes', {
        metodo: 'POST',
        token: tokenAlumno,
        cuerpo: {
            docenteId,
            fechaEstimadaDevolucion: '2020-01-01T10:00',
            justificacion: 'Fecha inválida en el pasado para la prueba.',
            equipos: [disponibles[0].id]
        }
    });
    verificar(fechaPasada.status === 400, 'Fecha pasada responde 400', `status ${fechaPasada.status}`);

    // El usuario id 1 del seed es el administrador, no un docente
    const docenteInvalido = await peticion('/solicitudes', {
        metodo: 'POST',
        token: tokenAlumno,
        cuerpo: {
            docenteId: 1,
            fechaEstimadaDevolucion: fechaFutura(3),
            justificacion: 'Docente inválido (el id 1 es administrador).',
            equipos: [disponibles[0].id]
        }
    });
    verificar(docenteInvalido.status === 404, 'Docente no válido responde 404', `status ${docenteInvalido.status}`);

    const duplicada = await peticion('/solicitudes', {
        metodo: 'POST',
        token: tokenAlumno,
        cuerpo: {
            docenteId,
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Intento de duplicar los mismos equipos solicitados.',
            equipos: disponibles.map((e) => e.id)
        }
    });
    verificar(duplicada.status === 409, 'Equipos ya solicitados responde 409', `status ${duplicada.status}`);

    const catalogoPosterior = await peticion('/equipos', { token: tokenAlumno });
    const ocupados = catalogoPosterior.datos.equipos.filter((e) => disponibles.some((d) => d.id === e.id));
    verificar(ocupados.every((e) => e.solicitado && !e.disponible),
        'Los equipos solicitados dejan de figurar como disponibles');

    // ---------- 5. Restricciones por rol ----------
    console.log('\n5) Restricciones por rol');
    const docenteCrea = await peticion('/solicitudes', {
        metodo: 'POST',
        token: tokenDocente,
        cuerpo: {
            docenteId,
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Un docente no debe usar este endpoint de alumno.',
            equipos: [disponibles[0].id]
        }
    });
    verificar(docenteCrea.status === 403, 'ROLE_TEACHER no puede crear solicitudes de alumno (403)',
        `status ${docenteCrea.status}`);

    // ---------- 6. Consulta e historial ----------
    console.log('\n6) Consulta de solicitudes');
    const misSolicitudes = await peticion('/solicitudes/mis-solicitudes', { token: tokenAlumno });
    verificar(misSolicitudes.status === 200 && misSolicitudes.datos.solicitudes.length >= 1,
        'GET /solicitudes/mis-solicitudes devuelve el historial del alumno');

    const detalle = await peticion(`/solicitudes/${idSolicitud}`, { token: tokenAlumno });
    verificar(detalle.status === 200 && detalle.datos.solicitud.id === idSolicitud,
        'GET /solicitudes/:id devuelve el detalle al dueño', JSON.stringify(detalle.datos));

    const detalleAdmin = await peticion(`/solicitudes/${idSolicitud}`, { token: tokenAdmin });
    verificar(detalleAdmin.status === 200, 'ROLE_ADMIN puede consultar la solicitud', `status ${detalleAdmin.status}`);

    const detalleDocente = await peticion(`/solicitudes/${idSolicitud}`, { token: tokenDocente });
    verificar(detalleDocente.status === 200, 'ROLE_TEACHER puede consultar la solicitud', `status ${detalleDocente.status}`);

    const inexistente = await peticion('/solicitudes/999999', { token: tokenAlumno });
    verificar(inexistente.status === 404, 'Solicitud inexistente responde 404', `status ${inexistente.status}`);

    // ---------- 7. Cancelación ----------
    console.log('\n7) Cancelación de solicitudes');
    const cancelar = await peticion(`/solicitudes/${idSolicitud}/cancelar`, {
        metodo: 'PATCH',
        token: tokenAlumno
    });
    verificar(cancelar.status === 200 && cancelar.datos.solicitud.estado_solicitud === 'Cancelada',
        'PATCH /solicitudes/:id/cancelar deja la solicitud en Cancelada', JSON.stringify(cancelar.datos));

    const cancelarDeNuevo = await peticion(`/solicitudes/${idSolicitud}/cancelar`, {
        metodo: 'PATCH',
        token: tokenAlumno
    });
    verificar(cancelarDeNuevo.status === 409, 'No se puede cancelar dos veces (409)', `status ${cancelarDeNuevo.status}`);

    const cancelarDocente = await peticion(`/solicitudes/${idSolicitud}/cancelar`, {
        metodo: 'PATCH',
        token: tokenDocente
    });
    verificar(cancelarDocente.status === 403, 'ROLE_TEACHER no puede cancelar (403)', `status ${cancelarDocente.status}`);

    const catalogoFinal = await peticion('/equipos', { token: tokenAlumno });
    const liberados = catalogoFinal.datos.equipos.filter((e) => disponibles.some((d) => d.id === e.id));
    verificar(liberados.every((e) => e.disponible),
        'Al cancelar, los equipos vuelven a estar disponibles');

    // ---------- Resultado ----------
    console.log(`\n=== Resultado: ${aprobadas} aprobadas, ${fallidas} fallidas ===\n`);
    return fallidas === 0;
}

async function limpiarDatosDePrueba() {
    if (solicitudesCreadas.length === 0) return;

    const pool = require('../src/config/db');
    try {
        const marcadores = solicitudesCreadas.map(() => '?').join(', ');
        await pool.execute(`DELETE FROM solicitudes_prestamo WHERE id IN (${marcadores})`, solicitudesCreadas);
        console.log(`[LIMPIEZA] Solicitudes de prueba eliminadas: ${solicitudesCreadas.join(', ')}`);
    } catch (error) {
        console.error('[LIMPIEZA] No se pudieron eliminar las solicitudes de prueba:', error.message);
    } finally {
        await pool.end();
    }
}

(async () => {
    let exitoso = false;
    try {
        exitoso = await ejecutar();
    } catch (error) {
        console.error(`\n[ERROR] ${error.message}\n`);
    } finally {
        await limpiarDatosDePrueba();
        process.exitCode = exitoso ? 0 : 1;
    }
})();
