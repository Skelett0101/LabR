const path = require('path');
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const equipmentRoutes = require('./routes/equipmentRoutes');
const requestRoutes = require('./routes/requestRoutes');
const ventanillaRoutes = require('./routes/ventanillaRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();

// ---------- Configuración global ----------
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ---------- Vista (V de MVC) ----------
// Página de login servida por Express para pruebas inmediatas.
// En la fase de frontend, React consumirá las mismas rutas /api/auth.
app.get('/login', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

// Panel del módulo de Alumno (vista de pruebas del módulo)
app.get('/alumno', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'alumno.html'));
});

// Panel del módulo de Docente (autorización de solicitudes y solicitudes de cátedra)
app.get('/docente', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'docente.html'));
});

// Panel del módulo de Encargado de Laboratorio (ventanilla: check-out / check-in)
app.get('/encargado', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'encargado.html'));
});

// Panel del módulo de Administrador (usuarios, inventario, categorías y reportes)
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

app.get('/', (req, res) => {
    res.redirect('/login');
});

// ---------- Rutas de la API ----------
app.get('/api/health', (req, res) => {
    res.status(200).json({
        estado: 'OK',
        servicio: 'LabControl API',
        fecha: new Date().toISOString()
    });
});

app.use('/api/auth', authRoutes);
app.use('/api/equipos', equipmentRoutes);
app.use('/api/solicitudes', requestRoutes);
app.use('/api/ventanilla', ventanillaRoutes);
app.use('/api/admin', adminRoutes);

// ---------- Manejo de rutas no encontradas ----------
app.use((req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});

// ---------- Manejo global de errores ----------
app.use((err, req, res, next) => {
    console.error('Error no controlado:', err);
    res.status(500).json({ error: 'Error interno del servidor' });
});

module.exports = app;
