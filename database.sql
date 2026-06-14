-- ============================================================
-- Fondo de Ahorro y Crédito Fonahorro
-- Script de creación de base de datos
-- ============================================================

CREATE DATABASE IF NOT EXISTS fondo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE fondo;

-- ------------------------------------------------------------
-- 1. USUARIOS
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    nombres       VARCHAR(100)  NOT NULL,
    documento     VARCHAR(20)   NOT NULL UNIQUE,
    correo        VARCHAR(100)  NULL,
    telefono      VARCHAR(20)   NULL,
    password      VARCHAR(255)  NOT NULL,
    rol           ENUM('usuario','admin') NOT NULL DEFAULT 'usuario',
    activo        TINYINT(1)    NOT NULL DEFAULT 1,
    created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- 2. PARÁMETROS DEL FONDO (solo uno activo a la vez)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS parametros (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    anio_fiscal           YEAR         NOT NULL,
    monto_cupo            DECIMAL(12,2) NOT NULL DEFAULT 0,
    valor_multa_aporte    DECIMAL(10,2) NOT NULL DEFAULT 0,
    valor_multa_credito   DECIMAL(10,2) NOT NULL DEFAULT 0,
    dia_pago              TINYINT       NOT NULL COMMENT 'Día máximo de pago del mes',
    mes_inicio            TINYINT       NOT NULL COMMENT 'Mes de inicio del ciclo (1-12)',
    estado                ENUM('activo','inactivo') NOT NULL DEFAULT 'activo',
    created_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- 3. PARÁMETROS DE AHORRO POR USUARIO
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS parametros_ahorro (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario            INT           NOT NULL,
    id_parametros         INT           NOT NULL,
    valor_ahorro_mensual  DECIMAL(12,2) NOT NULL DEFAULT 0,
    tiene_credito         TINYINT(1)    NOT NULL DEFAULT 0,
    total_ahorrado        DECIMAL(12,2) NOT NULL DEFAULT 0,
    fecha_afiliacion      DATE          NOT NULL,
    created_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_pa_usuario    FOREIGN KEY (id_usuario)   REFERENCES usuarios(id),
    CONSTRAINT fk_pa_parametros FOREIGN KEY (id_parametros) REFERENCES parametros(id)
);

-- ------------------------------------------------------------
-- 4. LÍNEAS DE CRÉDITO
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lineas_credito (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    nombre_linea    VARCHAR(30)    NOT NULL,
    plazo_minimo    INT            NOT NULL DEFAULT 0 COMMENT 'En meses. 0 = sin mínimo',
    plazo_maximo    INT            NOT NULL DEFAULT 0 COMMENT 'En meses. 0 = sin máximo',
    monto_minimo    DECIMAL(12,2)  NOT NULL DEFAULT 0 COMMENT '0 = sin mínimo',
    monto_maximo    DECIMAL(12,2)  NOT NULL DEFAULT 0 COMMENT '0 = sin máximo',
    interes         DECIMAL(5,2)   NOT NULL DEFAULT 0 COMMENT 'Porcentaje de 0 a 10 con 2 decimales',
    codeudor        TINYINT(1)     NOT NULL DEFAULT 0,
    estado          ENUM('activo','inactivo') NOT NULL DEFAULT 'activo',
    created_at      DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ------------------------------------------------------------
-- 5. CRÉDITOS
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS creditos (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    id_asociado       INT            NOT NULL,
    id_linea          INT            NOT NULL,
    monto             DECIMAL(12,2)  NOT NULL,
    fecha_desembolso  DATE           NOT NULL,
    plazo             INT            NOT NULL DEFAULT 0 COMMENT 'En meses. 0 = pago libre',
    estado            ENUM('activo','pagado','castigado') NOT NULL DEFAULT 'activo',
    created_at        DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_cred_usuario FOREIGN KEY (id_asociado) REFERENCES usuarios(id),
    CONSTRAINT fk_cred_linea   FOREIGN KEY (id_linea)    REFERENCES lineas_credito(id)
);

-- ------------------------------------------------------------
-- 6. APORTES
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aportes (
    id                   INT AUTO_INCREMENT PRIMARY KEY,
    id_asociado          INT            NOT NULL,
    id_parametros        INT            NOT NULL,
    id_credito           INT            NULL COMMENT 'NULL si no tiene crédito activo',
    aporte               DECIMAL(12,2)  NOT NULL COMMENT 'Igual a valor_ahorro_mensual del asociado',
    abono_credito        DECIMAL(12,2)  NOT NULL DEFAULT 0,
    valor_multa_aporte   DECIMAL(10,2)  NOT NULL DEFAULT 0,
    valor_multa_credito  DECIMAL(10,2)  NOT NULL DEFAULT 0,
    fecha_recibido       DATE           NOT NULL COMMENT 'Fecha real en que se recibió el pago',
    fecha_registrado     DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    quien_registra       INT            NOT NULL COMMENT 'id del usuario con sesión abierta',
    mes_aporte           TINYINT        NOT NULL COMMENT 'Número de mes dentro del ciclo anual',
    anio_aporte          YEAR           NOT NULL,
    created_at           DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_ap_asociado     FOREIGN KEY (id_asociado)   REFERENCES usuarios(id),
    CONSTRAINT fk_ap_parametros   FOREIGN KEY (id_parametros) REFERENCES parametros(id),
    CONSTRAINT fk_ap_credito      FOREIGN KEY (id_credito)    REFERENCES creditos(id),
    CONSTRAINT fk_ap_registrador  FOREIGN KEY (quien_registra) REFERENCES usuarios(id)
);

-- ------------------------------------------------------------
-- DATOS INICIALES
-- ------------------------------------------------------------

-- Admin por defecto (password: Admin123*)
INSERT INTO usuarios (nombres, documento, correo, rol, password) VALUES
('Administrador', '0000000000', 'admin@fonahorro.com', 'admin',
 '$2a$10$Uj/XkP6qsRN2vsTrh0wj9uSTfyIuF15HIZahTVY3xYgW2opHhjCju'); -- Admin123*

-- Parámetro inicial activo
INSERT INTO parametros (anio_fiscal, monto_cupo, valor_multa_aporte, valor_multa_credito, dia_pago, mes_inicio, estado)
VALUES (2026, 5000000.00, 5000.00, 10000.00, 15, 1, 'activo');

-- Líneas de crédito base
INSERT INTO lineas_credito (nombre_linea, plazo_minimo, plazo_maximo, monto_minimo, monto_maximo, interes, codeudor) VALUES
('Calamidad',       0,  6,  0,       500000.00, 0.00, 0),
('Libre inversión', 6, 24,  100000, 2000000.00, 1.50, 0),
('Especial',       12, 36,  500000, 5000000.00, 2.00, 1);
