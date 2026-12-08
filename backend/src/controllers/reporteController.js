const ReporteModel = require('../models/ReporteModel');

// Lee y valida el parámetro de límite (1-100). Devuelve { limite } o { error }.
function leerLimite(valor, defecto = 10) {
    if (valor === undefined || valor === null || valor === '') return { limite: defecto };
    const numero = Number(valor);
    if (!Number.isInteger(numero) || numero < 1 || numero > 100) {
        return { error: 'El límite debe ser un número entero entre 1 y 100' };
    }
    return { limite: numero };
}

const reporteController = {
    // GET /api/admin/reportes/resumen
    resumen: async (req, res) => {
        try {
            const resumen = await ReporteModel.resumen();
            return res.json({ resumen });
        } catch (error) {
            console.error('Error en reporteController.resumen:', error);
            return res.status(500).json({ error: 'Error al generar el resumen del sistema' });
        }
    },

    // GET /api/admin/reportes/equipos?limite=10
    equiposMasPrestados: async (req, res) => {
        try {
            const { limite, error } = leerLimite(req.query.limite, 10);
            if (error) return res.status(400).json({ error });

            const equipos = await ReporteModel.equiposMasPrestados({ limite });
            return res.json({ total: equipos.length, equipos });
        } catch (error) {
            console.error('Error en reporteController.equiposMasPrestados:', error);
            return res.status(500).json({ error: 'Error al generar el reporte de equipos' });
        }
    },

    // GET /api/admin/reportes/danos?limite=10
    danos: async (req, res) => {
        try {
            const { limite, error } = leerLimite(req.query.limite, 10);
            if (error) return res.status(400).json({ error });

            const danos = await ReporteModel.danosRecientes({ limite });
            return res.json({ total: danos.length, danos });
        } catch (error) {
            console.error('Error en reporteController.danos:', error);
            return res.status(500).json({ error: 'Error al generar el reporte de daños' });
        }
    },

    // GET /api/admin/reportes/usuarios?limite=10
    usuarios: async (req, res) => {
        try {
            const { limite, error } = leerLimite(req.query.limite, 10);
            if (error) return res.status(400).json({ error });

            const usuarios = await ReporteModel.usuariosRanking({ limite });
            return res.json({ total: usuarios.length, usuarios });
        } catch (error) {
            console.error('Error en reporteController.usuarios:', error);
            return res.status(500).json({ error: 'Error al generar el ranking de usuarios' });
        }
    }
};

module.exports = reporteController;
