require('dotenv').config();
const { Pool, types } = require('pg');

// TIMESTAMP (sin zona) como texto, para evitar conversiones de zona horaria
types.setTypeParser(1114, (v) => v);

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

module.exports = pool;
