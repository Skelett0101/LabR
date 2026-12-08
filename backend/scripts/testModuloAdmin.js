require('dotenv').config();

// Pruebas de integración del Módulo de Administrador.
// Requiere el servidor corriendo (npm start).
// Uso: npm run test:admin

const API_URL = process.env.API_URL || `http://localhost:${process.env.PORT || 5000}/api`;

let aprobadas = 0;
let fallidas = 0;
const usuariosCreados = [];
const equiposCreados = [];
const categoriasCreadas = [];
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

async function limpiarDatosDePrueba() {
    const pool = require('../src/config/db');

    try {
        for (const id of solicitudesCreadas) {
            try { await pool.execute('DELETE FROM solicitudes_prestamo WHERE id = ?', [id]); } catch (e) { /* ignorado */ }
        }
        for (const id of equiposCreados) {
            try { await pool.execute('DELETE FROM equipos WHERE id = ?', [id]); } catch (e) { /* ignorado */ }
        }
        for (const id of categoriasCreadas) {
            try { await pool.execute('DELETE FROM categorias WHERE id = ?', [id]); } catch (e) { /* ignorado */ }
        }
        for (const id of usuariosCreados) {
            try { await pool.execute('DELETE FROM usuarios WHERE id = ?', [id]); } catch (e) { /* ignorado */ }
        }
        console.log('[LIMPIEZA] Datos de prueba procesados.');
    } catch (error) {
        console.error('[LIMPIEZA] No se pudieron limpiar los datos de prueba:', error.message);
    } finally {
        await pool.end();
    }
}

async function ejecutar() {
    console.log(`\n=== Pruebas del Módulo de Administrador ===\nAPI: ${API_URL}\n`);

    // ---------- 1. Autenticación ----------
    console.log('1) Autenticación');
    const alumno = await login('alumno@labcontrol.com', 'alumno123');
    const docente = await login('docente@labcontrol.com', 'docente123');
    const encargado = await login('encargado@labcontrol.com', 'encargado123');
    const admin = await login('admin@labcontrol.com', 'admin123');

    verificar(Boolean(alumno.token && docente.token && encargado.token && admin.token),
        'Login de alumno, docente, encargado y administrador');
    verificar(admin.usuario.rol === 'ROLE_ADMIN',
        'El administrador tiene rol ROLE_ADMIN', admin.usuario.rol);

    // ---------- 2. Control de acceso ----------
    console.log('\n2) Control de acceso al módulo de administración');
    const sinToken = await peticion('/admin/usuarios');
    verificar(sinToken.status === 401, 'GET /admin/usuarios sin token responde 401', `status ${sinToken.status}`);

    const comoAlumno = await peticion('/admin/usuarios', { token: alumno.token });
    verificar(comoAlumno.status === 403, 'ROLE_STUDENT no accede a administración (403)', `status ${comoAlumno.status}`);

    const comoDocente = await peticion('/admin/usuarios', { token: docente.token });
    verificar(comoDocente.status === 403, 'ROLE_TEACHER no accede a administración (403)', `status ${comoDocente.status}`);

    const comoEncargado = await peticion('/admin/usuarios', { token: encargado.token });
    verificar(comoEncargado.status === 403, 'ROLE_LAB_ASSISTANT no accede a administración (403)', `status ${comoEncargado.status}`);

    const comoAdmin = await peticion('/admin/usuarios', { token: admin.token });
    verificar(comoAdmin.status === 200 && Array.isArray(comoAdmin.datos.usuarios),
        'ROLE_ADMIN puede listar usuarios', `status ${comoAdmin.status}`);

    // ---------- 2b. Preparación de historial real ----------
    // Crea una solicitud (como alumno) para que exista historial de préstamo y
    // poder comprobar las protecciones de borrado de usuarios y equipos.
    console.log('\n2b) Preparación de historial de préstamo');
    const catalogoAlumno = await peticion('/equipos', { token: alumno.token });
    const equipoLibre = (catalogoAlumno.datos.equipos || []).find((e) => e.disponible);
    verificar(Boolean(equipoLibre), 'Hay un equipo disponible para generar historial',
        `disponibles: ${(catalogoAlumno.datos.equipos || []).filter((e) => e.disponible).length}`);

    if (equipoLibre) {
        const fechaHistorial = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
        const crearHistorial = await peticion('/solicitudes', {
            metodo: 'POST',
            token: alumno.token,
            cuerpo: {
                docenteId: docente.usuario.id,
                fechaEstimadaDevolucion: fechaHistorial,
                justificacion: 'Solicitud de apoyo para validar el módulo de administración.',
                equipos: [equipoLibre.id]
            }
        });
        verificar(crearHistorial.status === 201, 'Se crea una solicitud para generar historial',
            JSON.stringify(crearHistorial.datos).slice(0, 200));
        if (crearHistorial.status === 201) {
            solicitudesCreadas.push(crearHistorial.datos.solicitud.id);
        }
    }

    // ---------- 3. Listado y detalle de usuarios ----------
    console.log('\n3) Listado y detalle de usuarios');
    verificar((comoAdmin.datos.usuarios || []).length >= 4,
        'El listado de usuarios incluye al menos las cuentas base',
        `total: ${(comoAdmin.datos.usuarios || []).length}`);

    const soloAdmins = await peticion('/admin/usuarios?rol=ROLE_ADMIN', { token: admin.token });
    verificar(soloAdmins.status === 200 &&
        (soloAdmins.datos.usuarios || []).every((u) => u.rol === 'ROLE_ADMIN'),
        'El filtro por rol devuelve solo administradores');

    const rolInvalido = await peticion('/admin/usuarios?rol=ROLE_INVALIDO', { token: admin.token });
    verificar(rolInvalido.status === 400, 'Un rol de filtro inválido responde 400', `status ${rolInvalido.status}`);

    const detalleInexistente = await peticion('/admin/usuarios/999999', { token: admin.token });
    verificar(detalleInexistente.status === 404, 'El detalle de un usuario inexistente responde 404',
        `status ${detalleInexistente.status}`);

    // ---------- 4. Alta de usuario ----------
    console.log('\n4) Alta de usuario');
    const sufijo = Date.now();
    const emailNuevo = `prueba_admin_${sufijo}@labcontrol.com`;

    const creacionInvalida = await peticion('/admin/usuarios', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { nombre: 'Usuario Prueba', email: emailNuevo, password: '123', rol: 'ROLE_STUDENT' }
    });
    verificar(creacionInvalida.status === 400, 'Una contraseña corta impide el alta (400)',
        `status ${creacionInvalida.status}`);

    const creacionRolInvalido = await peticion('/admin/usuarios', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { nombre: 'Usuario Prueba', email: emailNuevo, password: 'password123', rol: 'ROLE_INVALIDO' }
    });
    verificar(creacionRolInvalido.status === 400, 'Un rol inválido impide el alta (400)',
        `status ${creacionRolInvalido.status}`);

    const creacion = await peticion('/admin/usuarios', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { nombre: 'Usuario Prueba Admin', email: emailNuevo, password: 'password123', rol: 'ROLE_STUDENT' }
    });
    verificar(creacion.status === 201 && Boolean(creacion.datos.usuario),
        'El administrador crea un usuario correctamente', JSON.stringify(creacion.datos).slice(0, 200));

    const usuarioCreado = creacion.datos.usuario;
    usuariosCreados.push(usuarioCreado.id);

    const creacionDuplicada = await peticion('/admin/usuarios', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { nombre: 'Otro', email: emailNuevo, password: 'password123', rol: 'ROLE_STUDENT' }
    });
    verificar(creacionDuplicada.status === 409, 'Un correo duplicado responde 409',
        `status ${creacionDuplicada.status}`);

    // ---------- 5. Edición de usuario ----------
    console.log('\n5) Edición de usuario');
    const edicion = await peticion(`/admin/usuarios/${usuarioCreado.id}`, {
        metodo: 'PUT',
        token: admin.token,
        cuerpo: { nombre: 'Usuario Editado', email: emailNuevo, rol: 'ROLE_TEACHER' }
    });
    verificar(edicion.status === 200 && edicion.datos.usuario.rol === 'ROLE_TEACHER',
        'El administrador edita nombre y rol del usuario', JSON.stringify(edicion.datos).slice(0, 200));

    const edicionDuplicada = await peticion(`/admin/usuarios/${usuarioCreado.id}`, {
        metodo: 'PUT',
        token: admin.token,
        cuerpo: { nombre: 'Usuario Editado', email: 'alumno@labcontrol.com', rol: 'ROLE_TEACHER' }
    });
    verificar(edicionDuplicada.status === 409, 'Editar con un correo ya usado responde 409',
        `status ${edicionDuplicada.status}`);

    // ---------- 6. Cambio de contraseña ----------
    console.log('\n6) Cambio de contraseña');
    const passCorta = await peticion(`/admin/usuarios/${usuarioCreado.id}/password`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { password: '123' }
    });
    verificar(passCorta.status === 400, 'Una contraseña corta responde 400', `status ${passCorta.status}`);

    const passOk = await peticion(`/admin/usuarios/${usuarioCreado.id}/password`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { password: 'nuevaClave123' }
    });
    verificar(passOk.status === 200, 'El administrador cambia la contraseña', `status ${passOk.status}`);

    // ---------- 7. Baja / alta lógica ----------
    console.log('\n7) Baja y alta lógica');
    const desactivar = await peticion(`/admin/usuarios/${usuarioCreado.id}/estado`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { activo: false }
    });
    verificar(desactivar.status === 200 && desactivar.datos.usuario.activo === false,
        'El administrador desactiva el usuario', JSON.stringify(desactivar.datos).slice(0, 200));

    const loginInactivo = await peticion('/auth/login', {
        metodo: 'POST',
        cuerpo: { email: emailNuevo, password: 'nuevaClave123' }
    });
    verificar(loginInactivo.status === 403, 'Un usuario inactivo no puede iniciar sesión (403)',
        `status ${loginInactivo.status}`);

    const estadoInvalido = await peticion(`/admin/usuarios/${usuarioCreado.id}/estado`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: {}
    });
    verificar(estadoInvalido.status === 400, 'Cambiar estado sin indicar activo responde 400',
        `status ${estadoInvalido.status}`);

    const reactivar = await peticion(`/admin/usuarios/${usuarioCreado.id}/estado`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { activo: true }
    });
    verificar(reactivar.status === 200 && reactivar.datos.usuario.activo === true,
        'El administrador reactiva el usuario', `status ${reactivar.status}`);

    const autoBaja = await peticion(`/admin/usuarios/${admin.usuario.id}/estado`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { activo: false }
    });
    verificar(autoBaja.status === 400, 'El administrador no puede desactivarse a sí mismo (400)',
        `status ${autoBaja.status}`);

    const degradarUltimoAdmin = await peticion(`/admin/usuarios/${admin.usuario.id}`, {
        metodo: 'PUT',
        token: admin.token,
        cuerpo: { nombre: admin.usuario.nombre, email: admin.usuario.email, rol: 'ROLE_STUDENT' }
    });
    verificar(degradarUltimoAdmin.status === 409,
        'No se puede degradar al último administrador activo (409)', `status ${degradarUltimoAdmin.status}`);

    // ---------- 8. Eliminación de usuarios ----------
    console.log('\n8) Eliminación de usuarios');
    const listaParaBorrar = await peticion('/admin/usuarios', { token: admin.token });
    const conHistorial = (listaParaBorrar.datos.usuarios || []).find((u) => Number(u.total_solicitudes) > 0);
    if (conHistorial) {
        const borrarHistorial = await peticion(`/admin/usuarios/${conHistorial.id}`, {
            metodo: 'DELETE',
            token: admin.token
        });
        verificar(borrarHistorial.status === 409,
            'No se puede eliminar un usuario con historial de préstamos (409)',
            `status ${borrarHistorial.status}`);
    } else {
        ok('No hay usuarios con historial para probar la protección de borrado (omitido)');
    }

    const autoEliminar = await peticion(`/admin/usuarios/${admin.usuario.id}`, {
        metodo: 'DELETE',
        token: admin.token
    });
    verificar(autoEliminar.status === 400, 'El administrador no puede eliminarse a sí mismo (400)',
        `status ${autoEliminar.status}`);

    const eliminar = await peticion(`/admin/usuarios/${usuarioCreado.id}`, {
        metodo: 'DELETE',
        token: admin.token
    });
    verificar(eliminar.status === 200, 'El administrador elimina un usuario sin historial',
        `status ${eliminar.status}`);

    // ---------- 9. Inventario: listado ----------
    console.log('\n9) Inventario de equipos');
    const equipos = await peticion('/admin/equipos', { token: admin.token });
    verificar(equipos.status === 200 && Array.isArray(equipos.datos.equipos),
        'El administrador lista el inventario', `status ${equipos.status}`);

    const estadoInvalidoFiltro = await peticion('/admin/equipos?estado=Inexistente', { token: admin.token });
    verificar(estadoInvalidoFiltro.status === 400, 'Un filtro de estado inválido responde 400',
        `status ${estadoInvalidoFiltro.status}`);

    // ---------- 10. Categorías ----------
    console.log('\n10) Categorías');
    const categorias = await peticion('/admin/categorias', { token: admin.token });
    verificar(categorias.status === 200 && Array.isArray(categorias.datos.categorias) &&
        categorias.datos.categorias.length >= 1,
        'El administrador lista las categorías', `status ${categorias.status}`);

    const nombreCategoria = `Categoría Prueba ${sufijo}`;
    const crearCategoria = await peticion('/admin/categorias', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { nombre: nombreCategoria, descripcion: 'Categoría creada por la prueba automática.' }
    });
    verificar(crearCategoria.status === 201 && Boolean(crearCategoria.datos.categoria),
        'El administrador crea una categoría', JSON.stringify(crearCategoria.datos).slice(0, 200));

    const categoriaCreada = crearCategoria.datos.categoria;
    categoriasCreadas.push(categoriaCreada.id);

    const categoriaDuplicada = await peticion('/admin/categorias', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { nombre: nombreCategoria }
    });
    verificar(categoriaDuplicada.status === 409, 'Una categoría duplicada responde 409',
        `status ${categoriaDuplicada.status}`);

    // ---------- 11. Alta y edición de equipos ----------
    console.log('\n11) Alta y edición de equipos');
    const codigoNuevo = `TST-${sufijo}`;
    const crearEquipo = await peticion('/admin/equipos', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: {
            codigoInventario: codigoNuevo,
            nombre: 'Equipo de Prueba Admin',
            categoriaId: categoriaCreada.id,
            estado: 'Disponible',
            ubicacion: 'Laboratorio Test'
        }
    });
    verificar(crearEquipo.status === 201 && Boolean(crearEquipo.datos.equipo),
        'El administrador registra un equipo', JSON.stringify(crearEquipo.datos).slice(0, 200));

    const equipoCreado = crearEquipo.datos.equipo;
    equiposCreados.push(equipoCreado.id);

    const equipoDuplicado = await peticion('/admin/equipos', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { codigoInventario: codigoNuevo, nombre: 'Equipo Duplicado', estado: 'Disponible' }
    });
    verificar(equipoDuplicado.status === 409, 'Un código de inventario duplicado responde 409',
        `status ${equipoDuplicado.status}`);

    const equipoPrestadoForzado = await peticion('/admin/equipos', {
        metodo: 'POST',
        token: admin.token,
        cuerpo: { codigoInventario: `TST-P-${sufijo}`, nombre: 'Equipo Prestado', estado: 'Prestado' }
    });
    verificar(equipoPrestadoForzado.status === 400, 'No se puede crear un equipo en estado Prestado (400)',
        `status ${equipoPrestadoForzado.status}`);

    const editarEquipo = await peticion(`/admin/equipos/${equipoCreado.id}`, {
        metodo: 'PUT',
        token: admin.token,
        cuerpo: {
            codigoInventario: codigoNuevo,
            nombre: 'Equipo Editado',
            categoriaId: categoriaCreada.id,
            estado: 'Disponible',
            ubicacion: 'Laboratorio Test 2'
        }
    });
    verificar(editarEquipo.status === 200, 'El administrador edita el equipo', `status ${editarEquipo.status}`);

    // ---------- 12. Cambio de estado de equipo ----------
    console.log('\n12) Cambio de estado de equipo');
    const aDanado = await peticion(`/admin/equipos/${equipoCreado.id}/estado`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { estado: 'Dañado' }
    });
    verificar(aDanado.status === 200 && aDanado.datos.equipo.estado === 'Dañado',
        'El administrador marca un equipo como Dañado', JSON.stringify(aDanado.datos).slice(0, 200));

    const aPrestado = await peticion(`/admin/equipos/${equipoCreado.id}/estado`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { estado: 'Prestado' }
    });
    verificar(aPrestado.status === 400, 'No se puede marcar manualmente como Prestado (400)',
        `status ${aPrestado.status}`);

    const aDisponible = await peticion(`/admin/equipos/${equipoCreado.id}/estado`, {
        metodo: 'PATCH',
        token: admin.token,
        cuerpo: { estado: 'Disponible' }
    });
    verificar(aDisponible.status === 200 && aDisponible.datos.equipo.estado === 'Disponible',
        'El administrador repara un equipo (Disponible)', `status ${aDisponible.status}`);

    // ---------- 13. Eliminación de equipos ----------
    console.log('\n13) Eliminación de equipos');
    const conHistorialEquipo = (equipos.datos.equipos || []).find((e) => Number(e.total_prestamos) > 0);
    if (conHistorialEquipo) {
        const borrarEquipoHistorial = await peticion(`/admin/equipos/${conHistorialEquipo.id}`, {
            metodo: 'DELETE',
            token: admin.token
        });
        verificar(borrarEquipoHistorial.status === 409,
            'No se puede eliminar un equipo con historial (409)', `status ${borrarEquipoHistorial.status}`);
    } else {
        ok('No hay equipos con historial para probar la protección de borrado (omitido)');
    }

    // ---------- 14. Eliminación de categorías ----------
    console.log('\n14) Eliminación de categorías');
    const conEquipos = (categorias.datos.categorias || []).find((c) => Number(c.total_equipos) > 0);
    if (conEquipos) {
        const borrarCategoriaConEquipos = await peticion(`/admin/categorias/${conEquipos.id}`, {
            metodo: 'DELETE',
            token: admin.token
        });
        verificar(borrarCategoriaConEquipos.status === 409,
            'No se puede eliminar una categoría con equipos (409)', `status ${borrarCategoriaConEquipos.status}`);
    } else {
        ok('No hay categorías con equipos para probar la protección de borrado (omitido)');
    }

    const borrarEquipo = await peticion(`/admin/equipos/${equipoCreado.id}`, {
        metodo: 'DELETE',
        token: admin.token
    });
    verificar(borrarEquipo.status === 200, 'El administrador elimina un equipo sin historial',
        `status ${borrarEquipo.status}`);

    const borrarCategoria = await peticion(`/admin/categorias/${categoriaCreada.id}`, {
        metodo: 'DELETE',
        token: admin.token
    });
    verificar(borrarCategoria.status === 200, 'El administrador elimina una categoría vacía',
        `status ${borrarCategoria.status}`);

    // ---------- 15. Reportes ----------
    console.log('\n15) Reportes e indicadores');
    const resumen = await peticion('/admin/reportes/resumen', { token: admin.token });
    verificar(resumen.status === 200 && Boolean(resumen.datos.resumen) &&
        Boolean(resumen.datos.resumen.usuarios) && Boolean(resumen.datos.resumen.equipos) &&
        Boolean(resumen.datos.resumen.solicitudes) && Boolean(resumen.datos.resumen.ventanilla),
        'El resumen del sistema devuelve usuarios, equipos, solicitudes y ventanilla',
        JSON.stringify(resumen.datos).slice(0, 200));

    const topEquipos = await peticion('/admin/reportes/equipos?limite=5', { token: admin.token });
    verificar(topEquipos.status === 200 && Array.isArray(topEquipos.datos.equipos) &&
        (topEquipos.datos.equipos || []).length <= 5,
        'El reporte de equipos más prestados respeta el límite', `status ${topEquipos.status}`);

    const reporteDanos = await peticion('/admin/reportes/danos?limite=5', { token: admin.token });
    verificar(reporteDanos.status === 200 && Array.isArray(reporteDanos.datos.danos),
        'El reporte de daños responde 200', `status ${reporteDanos.status}`);

    const rankingUsuarios = await peticion('/admin/reportes/usuarios?limite=5', { token: admin.token });
    verificar(rankingUsuarios.status === 200 && Array.isArray(rankingUsuarios.datos.usuarios) &&
        (rankingUsuarios.datos.usuarios || []).length <= 5,
        'El ranking de usuarios respeta el límite', `status ${rankingUsuarios.status}`);

    const limiteInvalido = await peticion('/admin/reportes/equipos?limite=999', { token: admin.token });
    verificar(limiteInvalido.status === 400, 'Un límite fuera de rango (1-100) responde 400',
        `status ${limiteInvalido.status}`);
}

(async () => {
    try {
        await ejecutar();
    } catch (error) {
        console.error(`\n[ERROR] ${error.message}\n`);
        fallidas += 1;
    } finally {
        console.log(`\n=== Resultado: ${aprobadas} aprobadas, ${fallidas} fallidas ===\n`);
        await limpiarDatosDePrueba();
        process.exitCode = fallidas === 0 ? 0 : 1;
    }
})();
