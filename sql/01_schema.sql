

-- 1. RUTAS Y ESCALAS 
CREATE TABLE terminal (
  id_terminal  SERIAL PRIMARY KEY,
  nombre       VARCHAR(100) NOT NULL,
  ciudad       VARCHAR(80)  NOT NULL
);

CREATE TABLE ruta (
  id_ruta  SERIAL PRIMARY KEY,
  nombre   VARCHAR(120) NOT NULL UNIQUE
);

CREATE TABLE ruta_escala (
  id_ruta_escala  SERIAL PRIMARY KEY,
  id_ruta         INT NOT NULL REFERENCES ruta(id_ruta),
  id_terminal     INT NOT NULL REFERENCES terminal(id_terminal),
  orden           INT NOT NULL CHECK (orden >= 1),
  distancia_km    NUMERIC(8,2) NOT NULL CHECK (distancia_km >= 0),
  tiempo_est_min  INT NOT NULL CHECK (tiempo_est_min >= 0),
  UNIQUE (id_ruta, orden)
);

CREATE TABLE tarifa_tramo (
  id_tarifa      SERIAL PRIMARY KEY,
  id_ruta        INT NOT NULL REFERENCES ruta(id_ruta),
  tipo_servicio  VARCHAR(20) NOT NULL
    CHECK (tipo_servicio IN ('ECONOMICO','PRIMERA_CLASE','EJECUTIVO')),
  orden_origen   INT NOT NULL,
  orden_destino  INT NOT NULL,
  precio         NUMERIC(10,2) NOT NULL CHECK (precio >= 0),
  CHECK (orden_destino > orden_origen)
);

--  2. CORRIDAS 
CREATE TABLE corrida (
  id_corrida               SERIAL PRIMARY KEY,
  id_ruta                  INT NOT NULL REFERENCES ruta(id_ruta),
  tipo_servicio            VARCHAR(20) NOT NULL
    CHECK (tipo_servicio IN ('ECONOMICO','PRIMERA_CLASE','EJECUTIVO')),
  fecha_hora_salida_prog   TIMESTAMP NOT NULL,
  fecha_hora_llegada_prog  TIMESTAMP NOT NULL,
  estado                   VARCHAR(20) NOT NULL DEFAULT 'PROGRAMADA'
    CHECK (estado IN ('PROGRAMADA','EN_CURSO','FINALIZADA','CANCELADA')),
  CHECK (fecha_hora_llegada_prog > fecha_hora_salida_prog)
);

CREATE TABLE corrida_escala (
  id_corrida_escala  SERIAL PRIMARY KEY,
  id_corrida         INT NOT NULL REFERENCES corrida(id_corrida),
  id_ruta_escala     INT NOT NULL REFERENCES ruta_escala(id_ruta_escala),
  llegada_prog       TIMESTAMP,
  salida_prog        TIMESTAMP,
  llegada_real       TIMESTAMP,
  salida_real        TIMESTAMP
);
--  3. FLOTILLA Y CONDUCTORES
CREATE TABLE autobus (
  id_autobus          SERIAL PRIMARY KEY,
  placa               VARCHAR(15) NOT NULL UNIQUE,
  licencia_requerida  VARCHAR(5)  NOT NULL,
  estado              VARCHAR(20) NOT NULL DEFAULT 'OPERATIVO'
    CHECK (estado IN ('OPERATIVO','EN_MANTENIMIENTO'))
);

CREATE TABLE asiento (
  id_asiento  SERIAL PRIMARY KEY,
  id_autobus  INT NOT NULL REFERENCES autobus(id_autobus),
  numero      VARCHAR(5) NOT NULL,
  UNIQUE (id_autobus, numero)
);

CREATE TABLE conductor (
  id_conductor                SERIAL PRIMARY KEY,
  nombre                      VARCHAR(120) NOT NULL,
  clase_licencia              VARCHAR(5)   NOT NULL,
  fecha_vencimiento_licencia  DATE NOT NULL
);

CREATE TABLE asignacion_unidad (
  id_asignacion_unidad  SERIAL PRIMARY KEY,
  id_corrida            INT NOT NULL REFERENCES corrida(id_corrida),
  id_autobus            INT NOT NULL REFERENCES autobus(id_autobus),
  estado_asignacion     VARCHAR(15) NOT NULL DEFAULT 'ASIGNADA'
    CHECK (estado_asignacion IN ('ASIGNADA','LIBERADO','REASIGNADO')),
  fecha_asignacion      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  motivo_reasignacion   VARCHAR(250)
);

CREATE TABLE asignacion_conductor (
  id_asignacion_conductor  SERIAL PRIMARY KEY,
  id_corrida               INT NOT NULL REFERENCES corrida(id_corrida),
  id_conductor             INT NOT NULL REFERENCES conductor(id_conductor),
  rol                      VARCHAR(10) NOT NULL
    CHECK (rol IN ('TITULAR','RELEVO')),
  estado_asignacion        VARCHAR(15) NOT NULL DEFAULT 'ASIGNADA'
    CHECK (estado_asignacion IN ('ASIGNADA','LIBERADO','REASIGNADO')),
  fecha_asignacion         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_liberacion         TIMESTAMP,
  motivo_reasignacion      VARCHAR(250)
);

-- 4. ANDENES 
CREATE TABLE anden (
  id_anden        SERIAL PRIMARY KEY,
  id_terminal     INT NOT NULL REFERENCES terminal(id_terminal),
  numero          VARCHAR(10) NOT NULL,
  tipo_operacion  VARCHAR(10) NOT NULL
    CHECK (tipo_operacion IN ('ABORDAJE','DESCENSO','PASO')),
  cupo_maximo     INT NOT NULL CHECK (cupo_maximo > 0),
  UNIQUE (id_terminal, numero)
);

CREATE TABLE asignacion_anden (
  id_asignacion_anden  SERIAL PRIMARY KEY,
  id_corrida           INT NOT NULL REFERENCES corrida(id_corrida),
  id_anden             INT NOT NULL REFERENCES anden(id_anden),
  hora_inicio_prog     TIMESTAMP NOT NULL,
  hora_fin_prog        TIMESTAMP NOT NULL,
  hora_inicio_real     TIMESTAMP,
  hora_fin_real        TIMESTAMP,
  estado_ocupacion     VARCHAR(15) NOT NULL DEFAULT 'PROGRAMADA'
    CHECK (estado_ocupacion IN ('PROGRAMADA','OCUPADA','CANCELADA')),
  CHECK (hora_fin_prog > hora_inicio_prog)
);

-- 5. PASAJEROS, BOLETOS Y PAGOS 
CREATE TABLE pasajero (
  id_pasajero  SERIAL PRIMARY KEY,
  nombre       VARCHAR(120) NOT NULL
);

CREATE TABLE boleto (
  id_boleto             SERIAL PRIMARY KEY,
  id_corrida            INT NOT NULL REFERENCES corrida(id_corrida),
  id_pasajero           INT NOT NULL REFERENCES pasajero(id_pasajero),
  id_asiento            INT NOT NULL REFERENCES asiento(id_asiento),
  orden_escala_origen   INT NOT NULL,
  orden_escala_destino  INT NOT NULL,
  descuento             VARCHAR(20)
    CHECK (descuento IN ('ESTUDIANTE','INAPAM','MENOR','VIAJE_REDONDO')),
  precio_final          NUMERIC(10,2) NOT NULL CHECK (precio_final >= 0),
  estado                VARCHAR(15) NOT NULL DEFAULT 'EMITIDO'
    CHECK (estado IN ('EMITIDO','CONFIRMADO','CANCELADO')),
  fecha_cancelacion     TIMESTAMP,
  CHECK (orden_escala_destino > orden_escala_origen)
);
CREATE INDEX idx_boleto_corrida_asiento ON boleto(id_corrida, id_asiento);

CREATE TABLE historial_boleto (
  id_historial_boleto  SERIAL PRIMARY KEY,
  id_boleto            INT NOT NULL REFERENCES boleto(id_boleto),
  tipo_cambio          VARCHAR(30) NOT NULL
    CHECK (tipo_cambio IN ('CAMBIO_HORARIO','CAMBIO_ASIENTO','CANCELACION')),
  detalle_anterior     VARCHAR(200),
  detalle_nuevo        VARCHAR(200),
  fecha_cambio         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE pago (
  id_pago     SERIAL PRIMARY KEY,
  id_boleto   INT NOT NULL REFERENCES boleto(id_boleto),
  tipo        VARCHAR(15) NOT NULL CHECK (tipo IN ('COBRO','REEMBOLSO')),
  monto       NUMERIC(10,2) NOT NULL CHECK (monto >= 0),
  fecha_pago  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 6. EQUIPAJE
CREATE TABLE equipaje (
  id_equipaje         SERIAL PRIMARY KEY,
  id_boleto           INT NOT NULL REFERENCES boleto(id_boleto),
  id_corrida          INT NOT NULL REFERENCES corrida(id_corrida),
  talon               VARCHAR(30) NOT NULL UNIQUE,
  descripcion         VARCHAR(200),
  peso_kg             NUMERIC(6,2) CHECK (peso_kg > 0),
  estado              VARCHAR(25) NOT NULL DEFAULT 'DOCUMENTADO'
    CHECK (estado IN ('DOCUMENTADO','EN_TRANSITO','DESCARGADO','ENTREGADO','DEVOLUCION_PENDIENTE')),
  validado_por_talon  BOOLEAN NOT NULL DEFAULT FALSE,
  fecha_entrega       TIMESTAMP,
  observacion_estado  VARCHAR(250)
);

CREATE TABLE historial_equipaje (
  id_historial_equipaje  SERIAL PRIMARY KEY,
  id_equipaje            INT NOT NULL REFERENCES equipaje(id_equipaje),
  estado_anterior        VARCHAR(25),
  estado_nuevo           VARCHAR(25) NOT NULL,
  fecha_cambio           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observacion            VARCHAR(250)
);
