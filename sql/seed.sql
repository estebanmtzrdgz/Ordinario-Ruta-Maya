
--  TERMINALES 
INSERT INTO terminal (nombre, ciudad) VALUES
  ('Terminal CAME Mérida',        'Mérida'),          -- 1
  ('Terminal Valladolid',         'Valladolid'),      -- 2
  ('Terminal ADO Cancún',         'Cancún'),          -- 3
  ('Terminal ADO Playa del Carmen','Playa del Carmen'), -- 4
  ('Terminal Campeche',           'Campeche'),        -- 5
  ('Terminal ADO Villahermosa',   'Villahermosa');    -- 6

-- RUTAS
INSERT INTO ruta (nombre) VALUES
  ('Mérida - Valladolid - Cancún - Playa del Carmen'),  -- 1
  ('Mérida - Campeche - Villahermosa');                 -- 2

--ESCALAS. Distancia y tiempo acumulados desde el origen
INSERT INTO ruta_escala (id_ruta, id_terminal, orden, distancia_km, tiempo_est_min) VALUES
  (1, 1, 1,   0,   0),
  (1, 2, 2, 160, 130),
  (1, 3, 3, 300, 240),
  (1, 4, 4, 355, 290),
  (2, 1, 1,   0,   0),
  (2, 5, 2, 195, 150),
  (2, 6, 3, 650, 540);

--  TARIFAS POR TRAMO .Pares de escalas x tipo de servicio
INSERT INTO tarifa_tramo (id_ruta, tipo_servicio, orden_origen, orden_destino, precio)
SELECT a.id_ruta, s.tipo, a.orden, b.orden,
       ROUND((b.distancia_km - a.distancia_km) * s.factor, 2)
FROM ruta_escala a
JOIN ruta_escala b ON b.id_ruta = a.id_ruta AND b.orden > a.orden
CROSS JOIN (VALUES ('ECONOMICO', 1.20), ('PRIMERA_CLASE', 1.60), ('EJECUTIVO', 2.10)) AS s(tipo, factor);

-- ANDENES. Cupo pequeño para poder probar el bloqueo
INSERT INTO anden (id_terminal, numero, tipo_operacion, cupo_maximo) VALUES
  (1, 'A1', 'ABORDAJE', 1),
  (1, 'A2', 'ABORDAJE', 2),
  (1, 'D1', 'DESCENSO', 2),
  (1, 'P1', 'PASO',     1),
  (2, 'A1', 'ABORDAJE', 1),
  (2, 'P1', 'PASO',     2),
  (3, 'A1', 'ABORDAJE', 2),
  (3, 'D1', 'DESCENSO', 2),
  (4, 'D1', 'DESCENSO', 1),
  (5, 'P1', 'PASO',     1),
  (6, 'D1', 'DESCENSO', 2);

-- AUTOBUSES 
INSERT INTO autobus (placa, licencia_requerida, estado) VALUES
  ('YUC-101-A', 'B', 'OPERATIVO'),
  ('YUC-102-B', 'B', 'OPERATIVO'),
  ('YUC-103-C', 'C', 'OPERATIVO'),
  ('YUC-104-D', 'B', 'EN_MANTENIMIENTO');

-- ASIENTOS. 40 por autobus numerados 
INSERT INTO asiento (id_autobus, numero)
SELECT a.id_autobus, n::VARCHAR
FROM autobus a
CROSS JOIN generate_series(1, 40) AS n;

--  CONDUCTORES 
INSERT INTO conductor (nombre, clase_licencia, fecha_vencimiento_licencia) VALUES
  ('Esteban Martinez',      'B', '2028-05-30'),
  ('Cesar Sosa',           'B', '2027-11-15'),
  ('Miguel Martin',      'C', '2029-02-20'),
  ('Julio Santamaria',       'B', '2028-09-01'),
  ('Mauricio Moreira',         'B', '2027-03-10'),
  ('Salma Soto',     'C', '2026-06-30');  -- licencia vencida 
