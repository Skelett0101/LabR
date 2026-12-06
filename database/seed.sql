USE labcontrol_db;

-- Inserción de usuarios de prueba. Cada usuario tiene su PROPIA contraseña,
-- almacenada con hash bcrypt (no en texto plano).
-- Credenciales completas documentadas en crenidcles.md (raíz del proyecto):
-- Admin:     admin@labcontrol.com     / admin123
-- Encargado: encargado@labcontrol.com / encargado123
-- Docente:   docente@labcontrol.com   / docente123
-- Alumno:    alumno@labcontrol.com    / alumno123

-- Contraseña individual por usuario (almacenada con hash bcrypt):
-- admin@labcontrol.com      -> admin123
-- encargado@labcontrol.com  -> encargado123
-- docente@labcontrol.com    -> docente123
-- alumno@labcontrol.com     -> alumno123
-- El detalle de credenciales se documenta en crenidcles.md (raíz del proyecto)
INSERT INTO usuarios (nombre, email, password, rol) VALUES
('Administrador General', 'admin@labcontrol.com', '$2a$10$Ea/C0z6rvO/cBt3LlETbae8J7cwoNz/xyRkOKlVnwskYmhqViZ0tq', 'ROLE_ADMIN'),
('Encargado Lab 1', 'encargado@labcontrol.com', '$2a$10$AtoaZCJuVGbWmK0Mwcdqy.RpexK38E4Sry2xnmYMRpy0SR8mw6Pri', 'ROLE_LAB_ASSISTANT'),
('Dr. Juan Pérez', 'docente@labcontrol.com', '$2a$10$/2lKqmsu/samhZMWL36Rl.xR94cW915x0SAVR9G4qykbW9s68Za1K', 'ROLE_TEACHER'),
('Carlos Alumno', 'alumno@labcontrol.com', '$2a$10$AmesErYaH1XKdpOvxG7JiO6Wg3pBQmvVQ4l7v5wsKI7j..nu4TtsC', 'ROLE_STUDENT');

-- Categorías
INSERT INTO categorias (nombre, descripcion) VALUES
('Laptops', 'Computadoras portátiles para uso académico'),
('Proyectores', 'Equipos de proyección multimedia'),
('Herramientas', 'Kits de herramientas y multímetros');

-- Equipos de prueba
INSERT INTO equipos (codigo_inventario, nombre, categoria_id, estado, ubicacion) VALUES
('LAP-001', 'Laptop Dell Latitude 3420', 1, 'Disponible', 'Laboratorio A'),
('LAP-002', 'Laptop Lenovo ThinkPad E14', 1, 'Disponible', 'Laboratorio A'),
('PROJ-001', 'Proyector Epson PowerLite', 2, 'Disponible', 'Bodega Central'),
('HER-001', 'Kit de Herramientas de Redes', 3, 'Disponible', 'Laboratorio B');
