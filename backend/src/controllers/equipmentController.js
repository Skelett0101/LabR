const EquipoModel = require('../models/EquipoModel');

const equipmentController = {
    // GET /api/equipos/categorias
    getCategorias: async (req, res) => {
        try {
            const categorias = await EquipoModel.listarCategorias();
            return res.json({ categorias });
        } catch (error) {
            console.error('Error en equipmentController.getCategorias:', error);
            return res.status(500).json({ error: 'Error al obtener las categorías' });
        }
    },

    // GET /api/equipos?categoria=1&buscar=laptop
    getCatalogo: async (req, res) => {
        try {
            let categoriaId = null;

            if (req.query.categoria) {
                categoriaId = Number(req.query.categoria);
                if (!Number.isInteger(categoriaId) || categoriaId <= 0) {
                    return res.status(400).json({ error: 'El filtro de categoría no es válido' });
                }
            }

            const buscar = typeof req.query.buscar === 'string' ? req.query.buscar.trim() : '';
            if (buscar.length > 100) {
                return res.status(400).json({ error: 'El texto de búsqueda es demasiado largo' });
            }

            const equipos = await EquipoModel.listarCatalogo({ categoriaId, buscar });

            return res.json({
                total: equipos.length,
                disponibles: equipos.filter((equipo) => equipo.disponible).length,
                equipos
            });
        } catch (error) {
            console.error('Error en equipmentController.getCatalogo:', error);
            return res.status(500).json({ error: 'Error al obtener el catálogo de equipos' });
        }
    },

    // GET /api/equipos/:id
    getEquipo: async (req, res) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({ error: 'El identificador del equipo no es válido' });
            }

            const equipo = await EquipoModel.findById(id);
            if (!equipo) {
                return res.status(404).json({ error: 'Equipo no encontrado' });
            }

            return res.json({ equipo });
        } catch (error) {
            console.error('Error en equipmentController.getEquipo:', error);
            return res.status(500).json({ error: 'Error al obtener el equipo' });
        }
    }
};

module.exports = equipmentController;
