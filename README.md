# EARIS - AI-Assisted Otoscopy

<p align="center">
  <b>Ear Abnormality Recognition and Artificial Intelligent System</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-v1.0.0-blue" alt="version" />
  <img src="https://img.shields.io/badge/Status-Local%20Prototype-green" alt="status" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Starlette-SQLite-009688?logo=python&logoColor=white" alt="backend" />
  <img src="https://img.shields.io/badge/ONNX%20Runtime-AI-005CED?logo=onnx&logoColor=white" alt="AI" />
</p>

---

## About EARIS

**EARIS** is a local AI-assisted otoscopy system for preliminary ear examination. A Raspberry Pi-based otoscope
captures ear images, the web application guides the healthcare worker through the examination workflow, and local
ONNX models provide classification and anatomical segmentation results.

The project is designed for local deployment so medical data and AI inference remain inside the trusted environment.
The system is intended to assist clinical assessment; it does not replace professional medical judgment.

## Key Features

- **Clinical examination dashboard** - Manage examinations and view device connection status and camera resolution.
- **Patient information management** - Record patient and examination details before image capture.
- **Live image capture** - Receive images from the Raspberry Pi through the backend and server-sent events.
- **Capture review** - Score image sharpness and exposure, then select the preferred capture.
- **AI-assisted analysis** - Run local ONNX classification, confidence scoring, heatmaps, and segmentation overlays.
- **Analysis reports** - Print or save a PDF with examination metadata, the original and heatmap images, classification results, and the saved GenAI explanation. Patient name and date of birth are excluded.
- **Authentication** - Local account registration, login, sessions, and profile management.
- **Bilingual interface** - English and Indonesian.
- **Responsive interface** - Light and dark themes for desktop and smaller screens.

## System Architecture

```text
Raspberry Pi / Otoscope
          |
          | HTTP JPEG uploads + heartbeat
          v
     Starlette Backend
       |       |       |
       |       |       +-- SQLite and local file storage
       |       +---------- Local ONNX classification and segmentation
       +------------------ SSE events to the browser
                  |
                  v
             React Frontend
```

Examination workflow:

```text
Landing -> Login -> Dashboard -> Patient Information
        -> Capture -> Select Capture -> AI Analysis -> Result
```

## Project Structure

```text
.
├── dev.py                     one-command local launcher
├── backend/
│   ├── app/
│   │   ├── main.py            application setup and route registration
│   │   ├── ai.py              local ONNX inference
│   │   ├── auth.py            users, sessions, and device authentication
│   │   ├── config.py          EARIS settings with OCEDA fallback compatibility
│   │   ├── db.py              SQLite schema and connection helpers
│   │   ├── analysis_routes.py AI analysis endpoints
│   │   ├── examination_routes.py examination endpoints
│   │   ├── device_routes.py   Raspberry Pi endpoints
│   │   └── media_routes.py    protected image endpoints
│   ├── device/                Raspberry Pi client and native capture program
│   ├── models/                local ONNX model files
│   ├── tests/                 backend smoke tests
│   ├── .env.example           environment variable template
│   └── requirements.txt
├── frontend/
│   ├── public/                 static images
│   └── src/
│       ├── screens/            Landing, Login, Dashboard, Capture, Result, Settings
│       ├── api.ts              frontend API client
│       └── i18n.tsx            English and Indonesian translations
└── testimgs/                   sample images for device simulation
```

## Getting Started

### Prerequisites

- Python 3.10 or newer
- Node.js 20.19+ or 22.12+
- npm

### Run the complete local stack

From the repository root:

```powershell
python dev.py
```

The launcher creates `backend/.venv`, installs dependencies, and starts:

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend health | http://localhost:8000/api/health |

Open the frontend at `http://localhost:5173/`.

Demo account:

```text
Email:    dr.sari@earis.local
Password: value of EARIS_DEMO_PASSWORD in backend/.env
```

Change the demo password and device token before real use.

### Run the services separately

Backend:

```powershell
cd backend
.venv\Scripts\python.exe run_server.py
```

Frontend:

```powershell
cd frontend
npm install
npm run dev
```

### Simulate the Raspberry Pi

Start an examination in the web application, then run this from another terminal:

```powershell
python backend/device/pi_client.py --keyboard --simulate testimgs
```

Press Enter to send sample images to the open examination.

## Configuration

Copy the template:

```powershell
Copy-Item backend\.env.example backend\.env
```

`EARIS_*` variables are preferred. Existing `OCEDA_*` variables remain accepted as migration aliases.

| Variable | Purpose |
|---|---|
| `EARIS_DEMO_EMAIL` / `EARIS_DEMO_PASSWORD` | Initial demo account |
| `EARIS_DEVICE_TOKEN` | Shared token used by the Raspberry Pi |
| `EARIS_CORS_ORIGINS` | Allowed frontend origins |
| `EARIS_DATA_DIR` | SQLite database and local media directory |
| `EARIS_MODEL` / `EARIS_MODEL_KIND` | Classification model and `resnet` or `yolo` mode |
| `EARIS_LABELS` | Classification label order |
| `EARIS_SEG_MODEL` | Anatomical segmentation model |

The default model files are read from `backend/models/`. If a model is missing, the backend explicitly reports mock
mode in health and analysis responses.

## Raspberry Pi Device

The Pi client sends JPEG captures to the backend:

```text
POST /api/device/captures
X-Device-Token: <shared-token>
Content-Type: image/jpeg
```

Example:

```bash
EARIS_SERVER=http://<server-lan-ip>:8000 \
EARIS_DEVICE_TOKEN=<shared-token> \
python3 backend/device/pi_client.py
```

The Pi does not run AI inference. It captures and uploads images; classification and segmentation run locally on the
backend machine.

For native camera, LCD, LED, and button support, see `backend/device/capture/` and its Makefile.

## API Overview

| Feature | Endpoint |
|---|---|
| Health | `GET /api/health` |
| Authentication | `POST /api/auth/login`, `/register`, `/logout`, `/me` |
| Examinations | `GET/POST /api/exams` |
| Captures | `POST /api/device/captures` |
| Device heartbeat | `POST /api/device/heartbeat` |
| Device status | `GET /api/device/status` |
| AI analysis | `POST /api/exams/{id}/analyze` |
| Examination events | `GET /api/exams/{id}/events` |

Protected image endpoints require an authenticated user. Server-sent events support live capture and analysis updates
in the browser.

## Development Status

- [x] React frontend and responsive examination workflow
- [x] Local Starlette backend and SQLite storage
- [x] Local ONNX classification and segmentation integration
- [x] Raspberry Pi upload client and heartbeat
- [x] Authentication and profile management
- [x] English and Indonesian interface
- [x] Mock mode for testing without model files
- [ ] Local Keycloak SSO
- [ ] Role-based authorization
- [ ] Audit logging
- [ ] Docker Compose deployment
- [ ] Full production security review

## Project Team

| Member | Role |
|---|---|
| Laura Fawzia Sambowo | UI/UX, Frontend, Backend Integration |
| Aqila Ananti | Raspberry Pi Zero W hardware, LCD, LED, wiring, and device building |
| Arsinta Kirana Nisa | AI model training and implementation, Backend |
| Belva Nayla Soendaroeputri | 3D design, wiring, design, and component measurements |
| Sang Kala Sansvatama | Raspberry Pi hardware, Backend, and AI model |

<p align="center">
  <b>Made with care by the EARIS Team</b>
</p>
