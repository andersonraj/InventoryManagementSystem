# Inventory Management System (Local Wi-Fi)

Offline-first inventory management for shared tablets on the same local Wi-Fi. Data lives on a local hub (mini PC/Raspberry Pi) with PostgreSQL + Fastify. Frontend is a tablet-first PWA that installs like an app.

## Architecture
- **backend/**: Node.js + TypeScript + Fastify + Prisma (PostgreSQL)
- **frontend/**: React + TypeScript + Vite + PWA
- **Realtime**: WebSocket events broadcast for categories, incidents, transactions
- **Storage**: Incident photos stored on local disk (`backend/uploads/`)

## Features
- Admin/staff login with JWT (no public signup)
- Categories, products, barcodes, and stock transactions
- Audit trail for all writes (user + timestamp)
- Incident reporting with notes + photos
- Admin dashboards + exports
- Tablet-first scanning workflow (hardware scanner or manual input)

## Quick Start

### 1) Start Postgres
```bash
docker compose up -d
```

### 2) Backend setup
```bash
cd backend
cp .env.example .env
# Windows PowerShell: copy .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate
npm run seed
npm run dev
```

- Default admin: `admin / admin123` (change after first login).
- Ensure `DATABASE_URL` matches your local Postgres in `backend/.env`.

### 3) Frontend setup
```bash
cd frontend
cp .env.example .env
# Windows PowerShell: copy .env.example .env
npm install
npm run dev
```

- `VITE_API_BASE_URL=auto` will detect the hub hostname/IP automatically.

## Production build
```bash
# backend
cd backend
npm run build
node dist/index.js

# frontend
cd frontend
npm run build
```

Serve `frontend/dist/` with any static file server on the hub (or configure Fastify/static if desired).

## Docker production (all services)
This option runs **Postgres + backend + frontend** with a single command.

```bash
docker compose up -d --build
```

- Frontend: `http://<hub-ip>:5173/`
- Backend API: `http://<hub-ip>:4000/`
- Change `JWT_SECRET` in `docker-compose.yml` before deployment.
- Data persists in Docker volumes (`inventory_pg`, `inventory_uploads`).

## Realtime Events
WebSocket endpoint: `ws://<hub-ip>:4000/ws`
- `category.created`
- `category.updated`
- `category.deactivated`
- `transaction.created`
- `incident.created`

## Inventory Rules
- **Stock is derived** from the sum of transaction quantities.
- `IN` stores positive quantity, `OUT` stores negative quantity, `ADJUST` stores the signed quantity.

## Backups
Admin exports are available at `/admin/backups` inside the app. Full DB dump example:
```bash
pg_dump -U inventory -h localhost -d inventorydb -f inventory_backup.sql
```

## Notes
- Incident photos are stored in `backend/uploads/` and served from `/uploads/*`.
- PWA offline shell caching is enabled; data still requires LAN access.
