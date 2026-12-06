require('dotenv').config();

// Pruebas de integración del Módulo de Docente.
// Requiere el servidor corriendo (npm start).
// Uso: npm run test:docente

const bcrypt = require('bcryptjs');

const API_URL = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}/api`;
const EMAIL_SUPLENTE = 'docente.suplente@labcontrol.com';
const PASSWORD_SUPLENTE = 'suplente123';

let aprobadas = 0;
let fallidas = 0;
let suplenteId = null;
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
    return { token: datos.token, usuario: datos.usuario };
}

function fechaFutura(dias = 2) {
    const fecha = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}T10:00`;
}

// Segundo docente (temporal) para comprobar que un docente solo decide
// sobre las solicitudes que le fueron asignadas.
async function asegurarDocenteSuplente() {
    const pool = require('../src/config/db');
    const hash = await bcrypt.hash(PASSWORD_SUPLENTE, 10);

    const [existentes] = await pool.execute('SELECT id FROM usuarios WHERE email = ?', [EMAIL_SUPLENTE]);

    if (existentes.length > 0) {
        suplenteId = existentes[0].id;
        await pool.execute('UPDATE usuarios SET password = ? WHERE id = ?', [hash, suplenteId]);
    } else {
        const [resultado] = await pool.execute(
            `INSERT INTO usuarios (nombre, email, password, rol)
             VALUES (?, ?, ?, 'ROLE_TEACHER')`,
            ['Docente Suplente (pruebas)', EMAIL_SUPLENTE, hash]
        );
        suplenteId = resultado.insertId;
    }

    console.log(`[PREPARACIÓN] Docente suplente de pruebas listo (id ${suplenteId})`);
    return suplenteId;
}

async function limpiarDatosDePrueba() {
    const pool = require('../src/config/db');

    try {
        if (solicitudesCreadas.length > 0) {
            const marcadores = solicitudesCreadas.map(() => '?').join(', ');
            await pool.execute(
                `DELETE FROM solicitudes_prestamo WHERE id IN (${marcadores})`,
                solicitudesCreadas
            );
            console.log(`[LIMPIEZA] Solicitudes de prueba eliminadas: ${solicitudesCreadas.join(', ')}`);
        }

        if (suplenteId) {
            await pool.execute('DELETE FROM usuarios WHERE id = ? AND email = ?', [suplenteId, EMAIL_SUPLENTE]);
            console.log('[LIMPIEZA] Docente suplente de pruebas eliminado');
        }
    } catch (error) {
        console.error('[LIMPIEZA] No se pudieron eliminar los datos de prueba:', error.message);
    } finally {
        await pool.end();
    }
}
async function ejecutar() {
    console.log(`\n=== Pruebas del Módulo de Docente ===\nAPI: ${API_URL}\n`);

    // ---------- 1. Autenticación ----------
    console.log('1) Autenticación y preparación');
    const alumno = await login('alumno@labcontrol.com', 'alumno123');
    const docente = await login('docente@labcontrol.com', 'docente123');
    const admin = await login('admin@labcontrol.com', 'admin123');
    await asegurarDocenteSuplente();
    const suplente = await login(EMAIL_SUPLENTE, PASSWORD_SUPLENTE);

    verificar(Boolean(alumno.token && docente.token && admin.token && suplente.token),
        'Login de alumno, docente titular, docente suplente y administrador');
    verificar(docente.usuario.rol === 'ROLE_TEACHER' && suplente.usuario.rol === 'ROLE_TEACHER',
        'Los usuarios de prueba de docente tienen rol ROLE_TEACHER');

    // ---------- 2. Catálogo ----------
    console.log('\n2) Catálogo y control de acceso');
    const sinToken = await peticion('/equipos');
    verificar(sinToken.status === 401, 'GET /equipos sin token responde 401', `status ${sinToken.status}`);

    const catalogo = await peticion('/equipos', { token: docente.token });
    verificar(catalogo.status === 200 && Array.isArray(catalogo.datos.equipos),
        'GET /equipos devuelve el catálogo al docente', JSON.stringify(catalogo.datos).slice(0, 200));

    const disponibles = (catalogo.datos.equipos || []).filter((equipo) => equipo.disponible);
    verificar(disponibles.length >= 3,
        'Hay al menos 3 equipos disponibles para ejecutar las pruebas', `disponibles: ${disponibles.length}`);

    const equiposSolicitud = disponibles.slice(0, 2).map((equipo) => equipo.id);
    const equipoRechazo = disponibles[2].id;
    const equipoCatedra = disponibles[2].id;

    // ---------- 3. Solicitud del alumno ----------
    console.log('\n3) Solicitud de alumno asignada al docente');
    const creacion = await peticion('/solicitudes', {
        metodo: 'POST',
        token: alumno.token,
        cuerpo: {
            docenteId: docente.usuario.id,
            fechaEstimadaDevolucion: fechaFutura(3),
            justificacion: 'Práctica de laboratorio para validar la autorización del docente.',
            equipos: equiposSolicitud
        }
    });
    verificar(creacion.status === 201 && creacion.datos.solicitud.estado_solicitud === 'Pendiente',
        'El alumno crea una solicitud en estado Pendiente', JSON.stringify(creacion.datos).slice(0, 200));

    const idSolicitud = creacion.datos.solicitud.id;
    solicitudesCreadas.push(idSolicitud);

    verificar(creacion.datos.solicitud.docente_id === docente.usuario.id,
        'La solicitud queda asignada al docente seleccionado');

    const bandejaDocente = await peticion('/solicitudes/por-autorizar', { token: docente.token });
    const asignada = (bandejaDocente.datos.solicitudes || []).find((s) => s.id === idSolicitud);
    verificar(bandejaDocente.status === 200 && Boolean(asignada),
        'GET /solicitudes/por-autorizar muestra la solicitud al docente asignado',
        JSON.stringify(bandejaDocente.datos).slice(0, 200));
    verificar(Boolean(asignada) && asignada.alumno === alumno.usuario.nombre &&
        asignada.total_equipos === equiposSolicitud.length,
        'La bandeja incluye el alumno solicitante y el número de equipos');

    const bandejaSuplente = await peticion('/solicitudes/por-autorizar', { token: suplente.token });
    verificar(!(bandejaSuplente.datos.solicitudes || []).some((s) => s.id === idSolicitud),
        'Otro docente no ve solicitudes que no le fueron asignadas');

    const bandejaAlumno = await peticion('/solicitudes/por-autorizar', { token: alumno.token });
    verificar(bandejaAlumno.status === 403,
        'ROLE_STUDENT no puede consultar la bandeja (403)', `status ${bandejaAlumno.status}`);

    const bandejaAdmin = await peticion('/solicitudes/por-autorizar', { token: admin.token });
    verificar(bandejaAdmin.status === 200 &&
        (bandejaAdmin.datos.solicitudes || []).some((s) => s.id === idSolicitud),
        'ROLE_ADMIN puede supervisar todas las solicitudes');
    // ---------- 4. Autorización ----------
    console.log('\n4) Autorización de solicitudes');
    const autorizaAlumno = await peticion(`/solicitudes/${idSolicitud}/autorizar`, {
        metodo: 'PATCH',
        token: alumno.token
    });
    verificar(autorizaAlumno.status === 403,
        'ROLE_STUDENT no puede autorizar solicitudes (403)', `status ${autorizaAlumno.status}`);

    const autorizaSuplente = await peticion(`/solicitudes/${idSolicitud}/autorizar`, {
        metodo: 'PATCH',
        token: suplente.token
    });
    verificar(autorizaSuplente.status === 403,
        'Un docente no asignado no puede autorizar (403)', `status ${autorizaSuplente.status}`);

    const inexistente = await peticion('/solicitudes/999999/autorizar', {
        metodo: 'PATCH',
        token: docente.token
    });
    verificar(inexistente.status === 404,
        'Autorizar una solicitud inexistente responde 404', `status ${inexistente.status}`);

    const autorizacion = await peticion(`/solicitudes/${idSolicitud}/autorizar`, {
        metodo: 'PATCH',
        token: docente.token
    });
    verificar(autorizacion.status === 200 && autorizacion.datos.solicitud.estado_solicitud === 'Autorizada',
        'El docente asignado autoriza la solicitud', JSON.stringify(autorizacion.datos).slice(0, 200));
    verificar(Boolean(autorizacion.datos.solicitud.fecha_decision),
        'La autorización registra la fecha de decisión');

    const autorizacionDoble = await peticion(`/solicitudes/${idSolicitud}/autorizar`, {
        metodo: 'PATCH',
        token: docente.token
    });
    verificar(autorizacionDoble.status === 409,
        'No se puede autorizar dos veces la misma solicitud (409)', `status ${autorizacionDoble.status}`);

    const detalleAlumno = await peticion(`/solicitudes/${idSolicitud}`, { token: alumno.token });
    verificar(detalleAlumno.status === 200 && detalleAlumno.datos.solicitud.estado_solicitud === 'Autorizada',
        'El alumno ve su solicitud en estado Autorizada');

    // ---------- 5. Rechazo ----------
    console.log('\n5) Rechazo de solicitudes');
    const creacionRechazo = await peticion('/solicitudes', {
        metodo: 'POST',
        token: alumno.token,
        cuerpo: {
            docenteId: docente.usuario.id,
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Segunda solicitud para validar el flujo de rechazo del docente.',
            equipos: [equipoRechazo]
        }
    });
    verificar(creacionRechazo.status === 201,
        'El alumno crea una segunda solicitud para rechazarla', JSON.stringify(creacionRechazo.datos).slice(0, 200));

    const idRechazo = creacionRechazo.datos.solicitud.id;
    solicitudesCreadas.push(idRechazo);

    const rechazoSinMotivo = await peticion(`/solicitudes/${idRechazo}/rechazar`, {
        metodo: 'PATCH',
        token: docente.token,
        cuerpo: {}
    });
    verificar(rechazoSinMotivo.status === 400,
        'Rechazar sin motivo responde 400', `status ${rechazoSinMotivo.status}`);

    const motivoRechazo = 'El equipo está reservado para una práctica de otra cátedra.';
    const rechazo = await peticion(`/solicitudes/${idRechazo}/rechazar`, {
        metodo: 'PATCH',
        token: docente.token,
        cuerpo: { comentario: motivoRechazo }
    });
    verificar(rechazo.status === 200 && rechazo.datos.solicitud.estado_solicitud === 'Rechazada',
        'El docente rechaza la solicitud', JSON.stringify(rechazo.datos).slice(0, 200));
    verificar(rechazo.datos.solicitud.comentario_docente === motivoRechazo,
        'El motivo del rechazo queda registrado en la solicitud');

    const rechazoDoble = await peticion(`/solicitudes/${idRechazo}/rechazar`, {
        metodo: 'PATCH',
        token: docente.token,
        cuerpo: { comentario: 'Segundo intento de rechazo.' }
    });
    verificar(rechazoDoble.status === 409,
        'No se puede rechazar dos veces la misma solicitud (409)', `status ${rechazoDoble.status}`);

    const catalogoTrasRechazo = await peticion('/equipos', { token: alumno.token });
    const equipoLiberado = (catalogoTrasRechazo.datos.equipos || []).find((e) => e.id === equipoRechazo);
    verificar(equipoLiberado && equipoLiberado.disponible,
        'Al rechazar la solicitud, el equipo vuelve a estar disponible');
    // ---------- 6. Solicitud de cátedra ----------
    console.log('\n6) Solicitud de cátedra del docente');
    const catedraAlumno = await peticion('/solicitudes/catedra', {
        metodo: 'POST',
        token: alumno.token,
        cuerpo: {
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Un alumno no debe crear solicitudes de cátedra.',
            equipos: [equipoCatedra]
        }
    });
    verificar(catedraAlumno.status === 403,
        'ROLE_STUDENT no puede crear solicitudes de cátedra (403)', `status ${catedraAlumno.status}`);

    const catedraFechaPasada = await peticion('/solicitudes/catedra', {
        metodo: 'POST',
        token: docente.token,
        cuerpo: {
            fechaEstimadaDevolucion: '2020-01-01T10:00',
            justificacion: 'Fecha inválida para la prueba de cátedra.',
            equipos: [equipoCatedra]
        }
    });
    verificar(catedraFechaPasada.status === 400,
        'Fecha pasada en solicitud de cátedra responde 400', `status ${catedraFechaPasada.status}`);

    const catedraSinEquipos = await peticion('/solicitudes/catedra', {
        metodo: 'POST',
        token: docente.token,
        cuerpo: {
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Solicitud sin equipos para la prueba de cátedra.',
            equipos: []
        }
    });
    verificar(catedraSinEquipos.status === 400,
        'Solicitud de cátedra sin equipos responde 400', `status ${catedraSinEquipos.status}`);

    const catedraCorta = await peticion('/solicitudes/catedra', {
        metodo: 'POST',
        token: docente.token,
        cuerpo: {
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'corta',
            equipos: [equipoCatedra]
        }
    });
    verificar(catedraCorta.status === 400,
        'Justificación demasiado corta responde 400', `status ${catedraCorta.status}`);

    const catedra = await peticion('/solicitudes/catedra', {
        metodo: 'POST',
        token: docente.token,
        cuerpo: {
            fechaEstimadaDevolucion: fechaFutura(4),
            justificacion: 'Demostración práctica de topologías de red para la cátedra.',
            equipos: [equipoCatedra]
        }
    });
    verificar(catedra.status === 201 && catedra.datos.solicitud.estado_solicitud === 'Autorizada',
        'El docente registra una solicitud de cátedra pre-autorizada', JSON.stringify(catedra.datos).slice(0, 200));

    const idCatedra = catedra.datos.solicitud.id;
    solicitudesCreadas.push(idCatedra);

    verificar(catedra.datos.solicitud.usuario_id === docente.usuario.id &&
        catedra.datos.solicitud.docente_id === docente.usuario.id,
        'La solicitud de cátedra queda a nombre del propio docente');

    const catedraDuplicada = await peticion('/solicitudes/catedra', {
        metodo: 'POST',
        token: docente.token,
        cuerpo: {
            fechaEstimadaDevolucion: fechaFutura(3),
            justificacion: 'Intento de solicitar un equipo ya ocupado por la cátedra.',
            equipos: [equipoCatedra]
        }
    });
    verificar(catedraDuplicada.status === 409,
        'Solicitar un equipo ya ocupado responde 409', `status ${catedraDuplicada.status}`);

    const misDocente = await peticion('/solicitudes/mis-solicitudes', { token: docente.token });
    verificar(misDocente.status === 200 &&
        (misDocente.datos.solicitudes || []).some((s) => s.id === idCatedra),
        'GET /solicitudes/mis-solicitudes incluye la cátedra del docente');
    // ---------- 7. Cancelación ----------
    console.log('\n7) Cancelación de solicitudes');
    const cancelaDocenteAjena = await peticion(`/solicitudes/${idRechazo}/cancelar`, {
        metodo: 'PATCH',
        token: docente.token
    });
    verificar(cancelaDocenteAjena.status === 403,
        'El docente no puede anular solicitudes de alumnos (403)', `status ${cancelaDocenteAjena.status}`);

    const cancelaAlumnoAjena = await peticion(`/solicitudes/${idCatedra}/cancelar`, {
        metodo: 'PATCH',
        token: alumno.token
    });
    verificar(cancelaAlumnoAjena.status === 403,
        'Un alumno no puede anular la cátedra del docente (403)', `status ${cancelaAlumnoAjena.status}`);

    const anulacion = await peticion(`/solicitudes/${idCatedra}/cancelar`, {
        metodo: 'PATCH',
        token: docente.token
    });
    verificar(anulacion.status === 200 && anulacion.datos.solicitud.estado_solicitud === 'Cancelada',
        'El docente anula su solicitud de cátedra autorizada', JSON.stringify(anulacion.datos).slice(0, 200));

    const anulacionDoble = await peticion(`/solicitudes/${idCatedra}/cancelar`, {
        metodo: 'PATCH',
        token: docente.token
    });
    verificar(anulacionDoble.status === 409,
        'No se puede anular dos veces la cátedra (409)', `status ${anulacionDoble.status}`);

    const catalogoFinal = await peticion('/equipos', { token: docente.token });
    const equipoCatedraFinal = (catalogoFinal.datos.equipos || []).find((e) => e.id === equipoCatedra);
    verificar(equipoCatedraFinal && equipoCatedraFinal.disponible,
        'Al anular la cátedra, el equipo vuelve a estar disponible');

    // ---------- Resultado ----------
    console.log(`\n=== Resultado: ${aprobadas} aprobadas, ${fallidas} fallidas ===\n`);
    return fallidas === 0;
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
