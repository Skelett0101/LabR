require('dotenv').config();

// Pruebas de integración del Módulo de Encargado de Laboratorio (Ventanilla).
// Requiere el servidor corriendo (npm start).
// Uso: npm run test:encargado

const API_URL = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}/api`;

let aprobadas = 0;
let fallidas = 0;
const solicitudesCreadas = [];
const equiposUsados = [];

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

async function estadoEquipo(token, equipoId) {
    const { datos } = await peticion('/equipos', { token });
    const equipo = (datos.equipos || []).find((item) => item.id === equipoId);
    return equipo || null;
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

        if (equiposUsados.length > 0) {
            const ids = [...new Set(equiposUsados)];
            const marcadores = ids.map(() => '?').join(', ');
            await pool.execute(
                `UPDATE equipos SET estado = 'Disponible' WHERE id IN (${marcadores})`,
                ids
            );
            console.log(`[LIMPIEZA] Equipos de prueba restaurados a Disponible: ${ids.join(', ')}`);
        }
    } catch (error) {
        console.error('[LIMPIEZA] No se pudieron limpiar los datos de prueba:', error.message);
    } finally {
        await pool.end();
    }
}
async function ejecutar() {
    console.log(`\n=== Pruebas del Módulo de Encargado de Laboratorio ===\nAPI: ${API_URL}\n`);

    // ---------- 1. Autenticación ----------
    console.log('1) Autenticación');
    const alumno = await login('alumno@labcontrol.com', 'alumno123');
    const docente = await login('docente@labcontrol.com', 'docente123');
    const encargado = await login('encargado@labcontrol.com', 'encargado123');
    const admin = await login('admin@labcontrol.com', 'admin123');

    verificar(Boolean(alumno.token && docente.token && encargado.token && admin.token),
        'Login de alumno, docente, encargado y administrador');
    verificar(encargado.usuario.rol === 'ROLE_LAB_ASSISTANT',
        'El encargado de laboratorio tiene rol ROLE_LAB_ASSISTANT');

    // ---------- 2. Control de acceso ----------
    console.log('\n2) Control de acceso al módulo de ventanilla');
    const sinToken = await peticion('/ventanilla/pendientes');
    verificar(sinToken.status === 401, 'GET /ventanilla/pendientes sin token responde 401',
        `status ${sinToken.status}`);

    const comoAlumno = await peticion('/ventanilla/pendientes', { token: alumno.token });
    verificar(comoAlumno.status === 403, 'ROLE_STUDENT no accede a ventanilla (403)',
        `status ${comoAlumno.status}`);

    const comoDocente = await peticion('/ventanilla/activos', { token: docente.token });
    verificar(comoDocente.status === 403, 'ROLE_TEACHER no accede a ventanilla (403)',
        `status ${comoDocente.status}`);

    const comoAdmin = await peticion('/ventanilla/movimientos', { token: admin.token });
    verificar(comoAdmin.status === 200, 'ROLE_ADMIN puede supervisar los movimientos',
        `status ${comoAdmin.status}`);

    // ---------- 3. Prestatarios del mostrador ----------
    console.log('\n3) Búsqueda de prestatarios en ventanilla');
    const busqueda = await peticion('/ventanilla/usuarios?buscar=Carlos', { token: encargado.token });
    verificar(busqueda.status === 200 &&
        (busqueda.datos.usuarios || []).some((u) => u.email === 'alumno@labcontrol.com'),
        'La búsqueda encuentra al alumno por nombre', JSON.stringify(busqueda.datos).slice(0, 200));
    // ---------- 4. Solicitud autorizada ----------
    console.log('\n4) Flujo de entrega de una solicitud autorizada');
    const catalogo = await peticion('/equipos', { token: encargado.token });
    const disponibles = (catalogo.datos.equipos || []).filter((equipo) => equipo.disponible);
    verificar(disponibles.length >= 2, 'Hay al menos 2 equipos disponibles para las pruebas',
        `disponibles: ${disponibles.length}`);

    const equiposSolicitud = disponibles.slice(0, 2).map((equipo) => equipo.id);
    equiposUsados.push(equiposSolicitud[0], equiposSolicitud[1]);

    const creacion = await peticion('/solicitudes', {
        metodo: 'POST',
        token: alumno.token,
        cuerpo: {
            docenteId: docente.usuario.id,
            fechaEstimadaDevolucion: fechaFutura(3),
            justificacion: 'Práctica de laboratorio para validar la ventanilla de préstamos.',
            equipos: equiposSolicitud
        }
    });
    verificar(creacion.status === 201, 'El alumno crea una solicitud para la ventanilla',
        JSON.stringify(creacion.datos).slice(0, 200));

    const idSolicitud = creacion.datos.solicitud.id;
    solicitudesCreadas.push(idSolicitud);

    const autorizacion = await peticion(`/solicitudes/${idSolicitud}/autorizar`, {
        metodo: 'PATCH',
        token: docente.token
    });
    verificar(autorizacion.status === 200 &&
        autorizacion.datos.solicitud.estado_solicitud === 'Autorizada',
        'El docente autoriza la solicitud', JSON.stringify(autorizacion.datos).slice(0, 200));

    const pendientes = await peticion('/ventanilla/pendientes', { token: encargado.token });
    const pendiente = (pendientes.datos.solicitudes || []).find((s) => s.id === idSolicitud);
    verificar(Boolean(pendiente), 'La solicitud autorizada aparece en /ventanilla/pendientes',
        JSON.stringify(pendientes.datos).slice(0, 200));
    verificar(Boolean(pendiente) && pendiente.tipo_solicitud === 'Estudiante' &&
        Number(pendiente.total_equipos) === equiposSolicitud.length,
        'La bandeja de entrega informa el tipo de solicitud y el número de equipos');

    // ---------- 5. Check-out ----------
    console.log('\n5) Registro de entrega (Check-out)');
    const checkoutSinPruebas = await peticion(`/ventanilla/${idSolicitud}/checkout`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: { observaciones: 'Intento sin confirmar pruebas previas.' }
    });
    verificar(checkoutSinPruebas.status === 400,
        'Entregar sin confirmar pruebas previas responde 400',
        `status ${checkoutSinPruebas.status}`);

    const checkout = await peticion(`/ventanilla/${idSolicitud}/checkout`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: { pruebasPreviasOk: true, observaciones: 'Equipos entregados con cargadores.' }
    });
    verificar(checkout.status === 200 && checkout.datos.solicitud.estado_solicitud === 'Entregada',
        'La entrega deja la solicitud en estado Entregada',
        JSON.stringify(checkout.datos).slice(0, 200));

    const equipoPrestado = await estadoEquipo(encargado.token, equiposSolicitud[0]);
    verificar(Boolean(equipoPrestado) && equipoPrestado.estado === 'Prestado',
        'Al entregar, el equipo pasa a estado Prestado', JSON.stringify(equipoPrestado));

    const checkoutDoble = await peticion(`/ventanilla/${idSolicitud}/checkout`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: { pruebasPreviasOk: true }
    });
    verificar(checkoutDoble.status === 409,
        'No se puede entregar dos veces la misma solicitud (409)', `status ${checkoutDoble.status}`);

    const activos = await peticion('/ventanilla/activos', { token: encargado.token });
    const activo = (activos.datos.solicitudes || []).find((s) => s.id === idSolicitud);
    verificar(Boolean(activo) && activo.atrasada === false,
        'La solicitud entregada aparece en préstamos activos sin atraso',
        JSON.stringify(activos.datos).slice(0, 200));
    // ---------- 6. Check-in con incidencia ----------
    console.log('\n6) Registro de devolución (Check-in)');
    const checkinSinEquipos = await peticion(`/ventanilla/${idSolicitud}/checkin`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: { estadoDevolucion: 'Con daños', danosReportados: 'Pantalla rayada.' }
    });
    verificar(checkinSinEquipos.status === 400,
        'Informar daños sin equipos afectados responde 400', `status ${checkinSinEquipos.status}`);

    const checkinSinDanos = await peticion(`/ventanilla/${idSolicitud}/checkin`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: { estadoDevolucion: 'Con daños', equiposAfectados: [equiposSolicitud[0]] }
    });
    verificar(checkinSinDanos.status === 400,
        'Informar daños sin descripción responde 400', `status ${checkinSinDanos.status}`);

    const checkin = await peticion(`/ventanilla/${idSolicitud}/checkin`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: {
            estadoDevolucion: 'Con daños',
            equiposAfectados: [equiposSolicitud[0]],
            danosReportados: 'Pantalla rayada y bisagra floja.',
            observaciones: 'Se envía a revisión técnica.'
        }
    });
    verificar(checkin.status === 200 && checkin.datos.solicitud.estado_solicitud === 'Devuelta',
        'La devolución deja la solicitud en estado Devuelta',
        JSON.stringify(checkin.datos).slice(0, 200));

    const equipoDanado = await estadoEquipo(encargado.token, equiposSolicitud[0]);
    verificar(Boolean(equipoDanado) && equipoDanado.estado === 'Dañado',
        'El equipo afectado pasa a estado Dañado', JSON.stringify(equipoDanado));

    const equipoIntacto = await estadoEquipo(encargado.token, equiposSolicitud[1]);
    verificar(Boolean(equipoIntacto) && equipoIntacto.estado === 'Disponible',
        'Los equipos sin daños vuelven a estar Disponibles', JSON.stringify(equipoIntacto));

    const checkinDoble = await peticion(`/ventanilla/${idSolicitud}/checkin`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: { estadoDevolucion: 'Buen estado' }
    });
    verificar(checkinDoble.status === 409,
        'No se puede devolver dos veces la misma solicitud (409)', `status ${checkinDoble.status}`);

    // ---------- 7. Préstamo directo ----------
    console.log('\n7) Préstamo directo en ventanilla');
    // El segundo equipo quedó disponible tras el Check-in del punto 6.
    const equipoMostrador = equiposSolicitud[1];
    const directoInvalido = await peticion('/ventanilla/prestamos-directos', {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: {
            usuarioId: 999999,
            pruebasPreviasOk: true,
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Préstamo directo a un usuario inexistente.',
            equipos: [equipoMostrador]
        }
    });
    verificar(directoInvalido.status === 400 || directoInvalido.status === 404,
        'Un prestatario inexistente impide el préstamo directo',
        `status ${directoInvalido.status}`);

    const directoSinPruebas = await peticion('/ventanilla/prestamos-directos', {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: {
            usuarioId: alumno.usuario.id,
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Préstamo directo sin verificar pruebas de hardware.',
            equipos: [equipoMostrador]
        }
    });
    verificar(directoSinPruebas.status === 400,
        'El préstamo directo exige confirmar pruebas previas', `status ${directoSinPruebas.status}`);

    const directo = await peticion('/ventanilla/prestamos-directos', {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: {
            usuarioId: alumno.usuario.id,
            pruebasPreviasOk: true,
            observaciones: 'Hardware y software verificados en el mostrador.',
            fechaEstimadaDevolucion: fechaFutura(2),
            justificacion: 'Préstamo directo justificado por el encargado de laboratorio.',
            equipos: [equipoMostrador]
        }
    });
    verificar(directo.status === 201 && directo.datos.solicitud.estado_solicitud === 'Entregada',
        'El préstamo directo queda registrado como Entregada',
        JSON.stringify(directo.datos).slice(0, 200));
    verificar(directo.status === 201 && directo.datos.solicitud.tipo_solicitud === 'Directa',
        'El préstamo directo se marca con tipo Directa');

    const idDirecto = directo.datos.solicitud.id;
    solicitudesCreadas.push(idDirecto);

    const equipoMostradorPrestado = await estadoEquipo(encargado.token, equipoMostrador);
    verificar(Boolean(equipoMostradorPrestado) && equipoMostradorPrestado.estado === 'Prestado',
        'El equipo del préstamo directo queda Prestado', JSON.stringify(equipoMostradorPrestado));

    const devolucionDirecto = await peticion(`/ventanilla/${idDirecto}/checkin`, {
        metodo: 'POST',
        token: encargado.token,
        cuerpo: { estadoDevolucion: 'Buen estado' }
    });
    verificar(devolucionDirecto.status === 200 &&
        devolucionDirecto.datos.solicitud.estado_solicitud === 'Finalizada',
        'La devolución de un préstamo directo finaliza la solicitud',
        JSON.stringify(devolucionDirecto.datos).slice(0, 200));

    const equipoMostradorDevuelto = await estadoEquipo(encargado.token, equipoMostrador);
    verificar(Boolean(equipoMostradorDevuelto) && equipoMostradorDevuelto.estado === 'Disponible',
        'El equipo devuelto en buen estado vuelve a Disponible', JSON.stringify(equipoMostradorDevuelto));
    // ---------- 8. Movimientos e incidencias ----------
    console.log('\n8) Historial de movimientos y daños');
    const movimientos = await peticion('/ventanilla/movimientos?limite=50', { token: encargado.token });
    const lista = movimientos.datos.movimientos || [];
    verificar(movimientos.status === 200 && lista.length >= 4,
        'GET /ventanilla/movimientos devuelve el historial de la ventanilla',
        JSON.stringify(movimientos.datos).slice(0, 200));

    const deLaSolicitud = lista.filter((m) => m.solicitud_id === idSolicitud);
    verificar(deLaSolicitud.some((m) => m.tipo_movimiento === 'Check-out (Entrega)') &&
        deLaSolicitud.some((m) => m.tipo_movimiento === 'Check-in (Devuelta)'),
        'El historial registra el Check-out y el Check-in de la solicitud');

    const entrega = deLaSolicitud.find((m) => m.tipo_movimiento === 'Check-out (Entrega)');
    verificar(Boolean(entrega) && entrega.pruebas_previas_ok === true,
        'El Check-out guarda las pruebas previas y las observaciones');

    const incidencia = deLaSolicitud.find((m) => m.tipo_movimiento === 'Check-in (Devuelta)');
    verificar(Boolean(incidencia) && incidencia.estado_devolucion === 'Con daños' &&
        Boolean(incidencia.danos_reportados) && Boolean(incidencia.equipos_afectados),
        'El Check-in con daños guarda estado, daños y equipos afectados',
        JSON.stringify(incidencia).slice(0, 200));

    const soloDanos = await peticion('/ventanilla/movimientos?limite=50&soloDanos=1', { token: encargado.token });
    const incidencias = soloDanos.datos.movimientos || [];
    verificar(soloDanos.status === 200 && incidencias.length >= 1 &&
        incidencias.every((m) => m.estado_devolucion && m.estado_devolucion !== 'Buen estado'),
        'El filtro soloDanos devuelve únicamente devoluciones con incidencias',
        JSON.stringify(soloDanos.datos).slice(0, 200));

    const limiteInvalido = await peticion('/ventanilla/movimientos?limite=9999', { token: encargado.token });
    verificar(limiteInvalido.status === 400,
        'Un límite fuera de rango (1-200) responde 400', `status ${limiteInvalido.status}`);
}

(async () => {
    let exitoso = false;
    try {
        exitoso = await ejecutar();
    } catch (error) {
        console.error(`\n[ERROR] ${error.message}\n`);
    } finally {
        console.log(`\n=== Resultado: ${aprobadas} aprobadas, ${fallidas} fallidas ===\n`);
        await limpiarDatosDePrueba();
        process.exitCode = exitoso && fallidas === 0 ? 0 : 1;
    }
})();


