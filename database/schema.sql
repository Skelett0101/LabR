-- Creación de la base de datos
CREATE DATABASE IF NOT EXISTS labcontrol_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE labcontrol_db;

-- Tabla de Usuarios
CREATE TABLE IF NOT EXISTS usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL, -- Se recomienda almacenar hasheado (bcrypt)
    rol ENUM('ROLE_STUDENT', 'ROLE_TEACHER', 'ROLE_LAB_ASSISTANT', 'ROLE_ADMIN') NOT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1, -- Baja lógica de usuarios (módulo Administrador)
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Categorías de Equipos
CREATE TABLE IF NOT EXISTS categorias (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    descripcion TEXT
);

-- Tabla de Equipos y Recursos Tecnológicos
CREATE TABLE IF NOT EXISTS equipos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    codigo_inventario VARCHAR(50) NOT NULL UNIQUE,
    nombre VARCHAR(100) NOT NULL,
    categoria_id INT,
    estado ENUM('Disponible', 'Prestado', 'Dañado', 'Mantenimiento', 'Extraviado') DEFAULT 'Disponible',
    ubicacion VARCHAR(100),
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE SET NULL
);

-- Tabla de Solicitudes de Préstamo
CREATE TABLE IF NOT EXISTS solicitudes_prestamo (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL, -- Alumno solicitante (o prestatario de un préstamo directo)
    docente_id INT NOT NULL, -- Docente que autoriza (en préstamos directos lo registra el encargado)
    tipo_solicitud ENUM('Estudiante', 'Cátedra', 'Directa') NOT NULL DEFAULT 'Estudiante',
    estado_solicitud ENUM('Pendiente', 'Autorizada', 'Rechazada', 'Entregada', 'Devuelta', 'Cancelada', 'Finalizada') DEFAULT 'Pendiente',
    fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_estimada_devolucion DATETIME NOT NULL,
    justificacion TEXT,
    comentario_docente TEXT, -- Motivo de rechazo u observación del docente
    fecha_decision DATETIME DEFAULT NULL, -- Momento en que el docente autoriza/rechaza
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (docente_id) REFERENCES usuarios(id) ON DELETE CASCADE
);

-- Tabla de Detalle de Solicitud (Equipos solicitados)
CREATE TABLE IF NOT EXISTS detalle_solicitud (
    id INT AUTO_INCREMENT PRIMARY KEY,
    solicitud_id INT NOT NULL,
    equipo_id INT NOT NULL,
    FOREIGN KEY (solicitud_id) REFERENCES solicitudes_prestamo(id) ON DELETE CASCADE,
    FOREIGN KEY (equipo_id) REFERENCES equipos(id) ON DELETE CASCADE
);

-- Tabla de Movimientos de Ventanilla y Pruebas Previas
CREATE TABLE IF NOT EXISTS movimientos_ventanilla (
    id INT AUTO_INCREMENT PRIMARY KEY,
    solicitud_id INT NOT NULL,
    encargado_id INT NOT NULL,
    tipo_movimiento ENUM('Check-out (Entrega)', 'Check-in (Devuelta)') NOT NULL,
    pruebas_previas_ok BOOLEAN DEFAULT FALSE, -- Checklist de hardware/software previo
    estado_devolucion ENUM('Buen estado', 'Con daños', 'Requiere mantenimiento') DEFAULT NULL,
    danos_reportados TEXT, -- Descripción de daños o incidencias al devolver
    equipos_afectados VARCHAR(255), -- IDs (CSV) de los equipos con daño o mantenimiento
    observaciones_entrega TEXT,
    observaciones_devolucion TEXT,
    fecha_movimiento TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (solicitud_id) REFERENCES solicitudes_prestamo(id) ON DELETE CASCADE,
    FOREIGN KEY (encargado_id) REFERENCES usuarios(id) ON DELETE CASCADE
);
