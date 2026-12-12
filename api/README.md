# RutaMaya API

1. `npm install`
2. Copia `.env.example` a `.env` y usa los mismos valores del `.env` de la raíz (DB_USER, DB_PASSWORD, DB_NAME, DB_PORT).
3. Con Docker arriba (`docker compose up -d`): `npm start` -> http://localhost:3000

Los bloqueos de los triggers responden HTTP 409 con `tipo: "BLOQUEO_TRIGGER"` y el mensaje original de PostgreSQL.
