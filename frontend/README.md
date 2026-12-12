# RutaMaya - Frontend

Interfaz React + Vite para consumir la API RutaMaya desarrollada con Express y PostgreSQL.

## Requisitos
- Node.js 18 o superior.
- API backend ejecutándose en `http://localhost:3000`.
- PostgreSQL levantado mediante Docker y con los scripts SQL inicializados.

## Instalación

Desde esta carpeta (`frontend/`):

```bash
npm install
```

Crea un archivo `.env` copiando `.env.example`. Si la API usa otra dirección, ajusta `VITE_API_URL`.

```bash
npm run dev
```

Abre `http://localhost:5173`.

## Build de producción

```bash
npm run build
npm run preview
```

## Funciones incluidas
1. Programar corrida.
2. Cancelar corrida y mostrar efectos del trigger.
3. Asignar conductor (licencia, traslape y descanso).
4. Reservar andén (cupo por ventana horaria).
5. Vender boleto por tramo y mostrar tarifa/cobro.
6. Cambiar asiento o tramo y conservar historial.
7. Documentar equipaje.
8. Actualizar estado del equipaje y mostrar auditoría.

La interfaz consulta los catálogos de apoyo de la API (`GET /api/rutas`, `/corridas`, `/conductores`, `/andenes`, `/autobuses`, `/asientos`, `/boletos` y `/equipaje`). Los errores `BLOQUEO_TRIGGER` se presentan en pantalla junto con el mensaje recibido del backend.
