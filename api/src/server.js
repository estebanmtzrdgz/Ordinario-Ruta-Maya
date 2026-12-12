const express = require('express');
const cors = require('cors');
const routes = require('./routes');

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api', routes);

app.use((req, res) => res.status(404).json({ ok: false, error: 'Ruta no encontrada' }));

// Manejo central de errores: distingue bloqueos de triggers de otros errores
app.use((err, req, res, next) => {
  if (err.http) {
    return res.status(err.http).json({ ok: false, tipo: 'VALIDACION_API', error: err.message });
  }
  switch (err.code) {
    case 'P0001': // RAISE EXCEPTION de los triggers
      return res.status(409).json({ ok: false, tipo: 'BLOQUEO_TRIGGER', error: err.message });
    case '23505':
      return res.status(409).json({ ok: false, tipo: 'DUPLICADO', error: 'Registro duplicado: ' + (err.detail || err.message) });
    case '23503':
      return res.status(400).json({ ok: false, tipo: 'REFERENCIA_INVALIDA', error: 'Referencia inexistente: ' + (err.detail || err.message) });
    case '23514':
    case '23502':
    case '22P02':
    case '22007':
    case '22008':
      return res.status(400).json({ ok: false, tipo: 'DATO_INVALIDO', error: err.message });
    default:
      console.error(err);
      return res.status(500).json({ ok: false, tipo: 'ERROR_SERVIDOR', error: 'Error interno del servidor' });
  }
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`API RutaMaya escuchando en http://localhost:${port}`));
