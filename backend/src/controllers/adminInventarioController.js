const EquipoModel = require('../models/EquipoModel');

const MAX_CODIGO = 50;
const MAX_NOMBRE = 100;
const MAX_UBICACION = 100;
const MAX_CATEGORIA = 50;

function texto(valor) {
    if (valor === undefined || valor === null) return null;
    const limpio = String(valor).trim();
    return limpio === '' ? null : limpio;
}

function parseId(valor) {
    const id = Number(valor);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Valida y normaliza los datos de un equipo (alta y edición).
// Devuelve { datos } o { error, status }.
async function construirDatosEquipo(cuerpo) {
    const codigoInventario = texto(cuerpo.codigoInventario);
    if (!codigoInventario) return { error: 'El código de inventario es obligatorio', status: 400 };
    if (codigoInventario.length > MAX_CODIGO) {
        return { error: `El código de inventario no puede superar los ${MAX_CODIGO} caracteres`, status: 400 };
    }

    const nombre = texto(cuerpo.nombre);
    if (!nombre) return { error: 'El nombre del equipo es obligatorio', status: 400 };
    if (nombre.length > MAX_NOMBRE) {
        return { error: `El nombre no puede superar los ${MAX_NOMBRE} caracteres`, status: 400 };
    }

    const estado = cuerpo.estado === undefined || cuerpo.estado === null ? 'Disponible' : cuerpo.estado;
    if (!EquipoModel.ESTADOS_ADMINISTRABLES.includes(estado)) {
        if (estado === 'Prestado') {
            return { error: 'El estado Prestado lo asigna la ventanilla; no puede fijarse manualmente', status: 400 };
        }
        return {
            error: 'El estado del equipo no es válido',
            status: 400,
            opciones: EquipoModel.ESTADOS_ADMINISTRABLES
        };
    }

    let categoriaId = null;
    if (cuerpo.categoriaId !== undefined && cuerpo.categoriaId !== null && cuerpo.categoriaId !== '') {
        categoriaId = Number(cuerpo.categoriaId);
        if (!Number.isInteger(categoriaId) || categoriaId <= 0) {
            return { error: 'La categoría indicada no es válida', status: 400 };
        }
        const categoria = await EquipoModel.categoriaPorId(categoriaId);
        if (!categoria) return { error: 'La categoría indicada no existe', status: 400 };
    }

    const ubicacion = texto(cuerpo.ubicacion);
    if (ubicacion && ubicacion.length > MAX_UBICACION) {
        return { error: `La ubicación no puede superar los ${MAX_UBICACION} caracteres`, status: 400 };
    }

    return { datos: { codigoInventario, nombre, categoriaId, estado, ubicacion } };
}

const adminInventarioController = {
    // GET /api/admin/equipos?estado=&categoria=&buscar=
    listarEquipos: async (req, res) => {
        try {
            const { estado, categoria, buscar } = req.query;

            if (estado && !EquipoModel.ESTADOS_ADMINISTRABLES.concat('Prestado').includes(estado)) {
                return res.status(400).json({ error: 'El filtro de estado no es válido' });
            }

            let categoriaId = null;
            if (categoria !== undefined && categoria !== '') {
                categoriaId = Number(categoria);
                if (!Number.isInteger(categoriaId) || categoriaId <= 0) {
                    return res.status(400).json({ error: 'El filtro de categoría no es válido' });
                }
            }

            const textoBusqueda = typeof buscar === 'string' ? buscar.trim() : '';
            if (textoBusqueda.length > 100) {
                return res.status(400).json({ error: 'El texto de búsqueda es demasiado largo' });
            }

            const equipos = await EquipoModel.listarInventario({
                estado: estado || null,
                categoriaId,
                buscar: textoBusqueda
            });

            return res.json({
                total: equipos.length,
                disponibles: equipos.filter((equipo) => equipo.disponible).length,
                equipos
            });
        } catch (error) {
            console.error('Error en adminInventarioController.listarEquipos:', error);
            return res.status(500).json({ error: 'Error al listar el inventario' });
        }
    },

    // POST /api/admin/equipos
    crearEquipo: async (req, res) => {
        try {
            const { datos, error, status, opciones } = await construirDatosEquipo(req.body || {});
            if (error) return res.status(status).json({ error, opciones });

            const duplicado = await EquipoModel.existeCodigo(datos.codigoInventario);
            if (duplicado) {
                return res.status(409).json({ error: 'Ya existe un equipo con ese código de inventario' });
            }

            const id = await EquipoModel.crear(datos);

            return res.status(201).json({
                mensaje: 'Equipo registrado correctamente',
                equipo: await EquipoModel.findById(id)
            });
        } catch (error) {
            console.error('Error en adminInventarioController.crearEquipo:', error);
            return res.status(500).json({ error: 'Error al registrar el equipo' });
        }
    },

    // PUT /api/admin/equipos/:id
    actualizarEquipo: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del equipo no es válido' });
            }

            const equipo = await EquipoModel.findById(id);
            if (!equipo) {
                return res.status(404).json({ error: 'Equipo no encontrado' });
            }

            const { datos, error, status, opciones } = await construirDatosEquipo(req.body || {});
            if (error) return res.status(status).json({ error, opciones });

            const duplicado = await EquipoModel.existeCodigo(datos.codigoInventario, id);
            if (duplicado) {
                return res.status(409).json({ error: 'Otro equipo ya usa ese código de inventario' });
            }

            await EquipoModel.actualizar(id, datos);

            return res.json({
                mensaje: 'Equipo actualizado correctamente',
                equipo: await EquipoModel.findById(id)
            });
        } catch (error) {
            console.error('Error en adminInventarioController.actualizarEquipo:', error);
            return res.status(500).json({ error: 'Error al actualizar el equipo' });
        }
    },

    // PATCH /api/admin/equipos/:id/estado
    cambiarEstadoEquipo: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del equipo no es válido' });
            }

            const equipo = await EquipoModel.findById(id);
            if (!equipo) {
                return res.status(404).json({ error: 'Equipo no encontrado' });
            }

            const cuerpo = req.body || {};
            const estado = cuerpo.estado;
            if (!EquipoModel.ESTADOS_ADMINISTRABLES.includes(estado)) {
                if (estado === 'Prestado') {
                    return res.status(400).json({
                        error: 'El estado Prestado lo asigna la ventanilla; no puede fijarse manualmente'
                    });
                }
                return res.status(400).json({
                    error: 'El estado indicado no es válido',
                    opciones: EquipoModel.ESTADOS_ADMINISTRABLES
                });
            }

            // No permitir liberar un equipo que está en un préstamo/reserva activo.
            if (estado === 'Disponible' && equipo.estado !== 'Disponible') {
                const solicitado = await EquipoModel.estaSolicitado(id);
                if (solicitado) {
                    return res.status(409).json({
                        error: 'El equipo está en un préstamo o reserva activa y no puede marcarse como Disponible'
                    });
                }
            }

            await EquipoModel.actualizarEstado(id, estado);

            return res.json({
                mensaje: 'Estado del equipo actualizado correctamente',
                equipo: await EquipoModel.findById(id)
            });
        } catch (error) {
            console.error('Error en adminInventarioController.cambiarEstadoEquipo:', error);
            return res.status(500).json({ error: 'Error al cambiar el estado del equipo' });
        }
    },

    // DELETE /api/admin/equipos/:id  (baja física solo si no tiene historial)
    eliminarEquipo: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador del equipo no es válido' });
            }

            const equipo = await EquipoModel.findById(id);
            if (!equipo) {
                return res.status(404).json({ error: 'Equipo no encontrado' });
            }

            const historial = await EquipoModel.contarHistorial(id);
            if (historial > 0) {
                return res.status(409).json({
                    error: 'El equipo tiene historial de préstamos y no puede eliminarse; márquelo como Extraviado o Dañado',
                    total_prestamos: historial
                });
            }

            await EquipoModel.eliminar(id);
            return res.json({ mensaje: 'Equipo eliminado correctamente' });
        } catch (error) {
            console.error('Error en adminInventarioController.eliminarEquipo:', error);
            return res.status(500).json({ error: 'Error al eliminar el equipo' });
        }
    },

    // ---------- Categorías ----------

    // GET /api/admin/categorias
    listarCategorias: async (req, res) => {
        try {
            const categorias = await EquipoModel.listarCategorias();

            const conConteo = await Promise.all(categorias.map(async (categoria) => ({
                ...categoria,
                total_equipos: await EquipoModel.contarEquiposDeCategoria(categoria.id)
            })));

            return res.json({ total: conConteo.length, categorias: conConteo });
        } catch (error) {
            console.error('Error en adminInventarioController.listarCategorias:', error);
            return res.status(500).json({ error: 'Error al listar las categorías' });
        }
    },

    // POST /api/admin/categorias
    crearCategoria: async (req, res) => {
        try {
            const cuerpo = req.body || {};

            const nombre = texto(cuerpo.nombre);
            if (!nombre) return res.status(400).json({ error: 'El nombre de la categoría es obligatorio' });
            if (nombre.length > MAX_CATEGORIA) {
                return res.status(400).json({ error: `El nombre no puede superar los ${MAX_CATEGORIA} caracteres` });
            }

            const descripcion = texto(cuerpo.descripcion);

            const duplicada = await EquipoModel.existeCategoria(nombre);
            if (duplicada) {
                return res.status(409).json({ error: 'Ya existe una categoría con ese nombre' });
            }

            const id = await EquipoModel.crearCategoria({ nombre, descripcion });

            return res.status(201).json({
                mensaje: 'Categoría registrada correctamente',
                categoria: await EquipoModel.categoriaPorId(id)
            });
        } catch (error) {
            console.error('Error en adminInventarioController.crearCategoria:', error);
            return res.status(500).json({ error: 'Error al registrar la categoría' });
        }
    },

    // PUT /api/admin/categorias/:id
    actualizarCategoria: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador de la categoría no es válido' });
            }

            const categoria = await EquipoModel.categoriaPorId(id);
            if (!categoria) {
                return res.status(404).json({ error: 'Categoría no encontrada' });
            }

            const cuerpo = req.body || {};

            const nombre = texto(cuerpo.nombre);
            if (!nombre) return res.status(400).json({ error: 'El nombre de la categoría es obligatorio' });
            if (nombre.length > MAX_CATEGORIA) {
                return res.status(400).json({ error: `El nombre no puede superar los ${MAX_CATEGORIA} caracteres` });
            }

            const descripcion = texto(cuerpo.descripcion);

            const duplicada = await EquipoModel.existeCategoria(nombre, id);
            if (duplicada) {
                return res.status(409).json({ error: 'Otra categoría ya usa ese nombre' });
            }

            await EquipoModel.actualizarCategoria(id, { nombre, descripcion });

            return res.json({
                mensaje: 'Categoría actualizada correctamente',
                categoria: await EquipoModel.categoriaPorId(id)
            });
        } catch (error) {
            console.error('Error en adminInventarioController.actualizarCategoria:', error);
            return res.status(500).json({ error: 'Error al actualizar la categoría' });
        }
    },

    // DELETE /api/admin/categorias/:id  (solo si no tiene equipos asignados)
    eliminarCategoria: async (req, res) => {
        try {
            const id = parseId(req.params.id);
            if (id === null) {
                return res.status(400).json({ error: 'El identificador de la categoría no es válido' });
            }

            const categoria = await EquipoModel.categoriaPorId(id);
            if (!categoria) {
                return res.status(404).json({ error: 'Categoría no encontrada' });
            }

            const totalEquipos = await EquipoModel.contarEquiposDeCategoria(id);
            if (totalEquipos > 0) {
                return res.status(409).json({
                    error: 'La categoría tiene equipos asignados y no puede eliminarse',
                    total_equipos: totalEquipos
                });
            }

            await EquipoModel.eliminarCategoria(id);
            return res.json({ mensaje: 'Categoría eliminada correctamente' });
        } catch (error) {
            console.error('Error en adminInventarioController.eliminarCategoria:', error);
            return res.status(500).json({ error: 'Error al eliminar la categoría' });
        }
    }
};

module.exports = adminInventarioController;
