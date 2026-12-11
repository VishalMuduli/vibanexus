<<<<<<< HEAD
# ViBa Nexus

Centralized public GIS, mapping, and government geospatial resource discovery platform.

## Project Structure

- `frontend/` — Next.js (App Router), React, TypeScript, Tailwind CSS, Leaflet, Firebase Web SDK
- `backend/` — Python FastAPI, Pydantic v2, Firebase Admin SDK, GIS Engine, Provider-Independent AI Engine, Government Connectors
- `shared/` — Shared TypeScript domain & API contract definitions
- `firebase/` — Firestore security rules, composite indexes, Storage rules, and Emulator config
- `infrastructure/` — Dockerfiles for cloud-based deployment (Cloud Run, Render, Fly.io, etc.)
- `docs/` — Architecture reference

## Local Development

### 1. Environment Setup
Copy `.env.example` to `.env` in the project root (for backend) and `frontend/.env.local` (for frontend).

### 2. Backend (FastAPI)
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API docs available at `http://localhost:8000/docs`.

### 3. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Web application available at `http://localhost:3000`.

### 4. Tests
```bash
cd backend
pytest
```
=======
# vibanexus
>>>>>>> origin/main
