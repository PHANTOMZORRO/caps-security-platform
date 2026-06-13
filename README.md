# C.A.P.S. — Continuous Anomaly Protection System

> Fully autonomous 24/7 public safety platform powered by YOLOv8n + Google Gemini AI

![C.A.P.S. Shield](frontend/public/caps-logo.png)

## 🛡️ What Is C.A.P.S.?

C.A.P.S. monitors CCTV cameras using AI, detects road accidents and railway intrusions automatically, validates them with Google Gemini, and dispatches emergency alerts to the nearest authorities — with **zero human intervention**.

### Key Features
- 🎥 **Real-time CCTV Monitoring** — MJPEG streaming with YOLO bounding boxes
- 🤖 **AI-Powered Detection** — YOLOv8n + Gemini 2.5 Flash validation
- 📞 **Automated Dispatch** — Top 3 nearest authorities from different departments
- 🏥 **Hospital Priority** — Always includes a hospital in dispatch
- 🗺️ **GPS Routing** — Google Maps (real) + OSRM/Leaflet (test mode)
- 🔊 **Alarm Sounds** — Web Audio API siren (MAJOR) / chime (MINOR)
- 📱 **PWA Support** — Installable on Android & iPhone
- ⏱️ **Response Tracking** — Per-authority response time analytics

---

## 🚀 Quick Start

### Prerequisites
- **Python 3.10+** with pip
- **Node.js 18+** with npm
- **Gemini API Key** from [aistudio.google.com](https://aistudio.google.com)

### 1. Clone & Configure

```bash
# Copy environment template
cp .env.example .env

# Add your Gemini API key to .env
# GEMINI_API_KEY=your_key_here
```

### 2. Start Backend

```bash
cd backend
pip install -r requirements.txt
python main.py
```

Backend runs at `http://localhost:8000`

### 3. Start Frontend

```bash
cd frontend
npm install
npm run dev -- --host 0.0.0.0
```

Frontend runs at `http://localhost:5173`

### 4. Access on Phones (Same WiFi)

Find your local IP:
```bash
# Windows
ipconfig
# Look for IPv4 Address: 192.168.X.X
```

Open `http://192.168.X.X:5173` on any phone browser.

---

## 📋 Three Dashboards

### Dashboard 1 — CCTV Node Admin
1. Register at `/register` → select CCTV Node
2. Enter camera name, address, infrastructure type, RTSP URL (or `0` for webcam)
3. System starts monitoring automatically
4. **Tab 1**: Live feed with YOLO boxes, map, logs, incident history
5. **Tab 2**: Test Feed Injector — drag & drop videos for demo

### Dashboard 2 — Authority Terminal
1. Register at `/register` → select Authority
2. Enter department (Hospital, Police, Fire Brigade, etc.)
3. Real alerts arrive via WebSocket with alarm sounds
4. ACCEPT → opens Google Maps route | DECLINE → escalates

### Dashboard 3 — Testing Authority
1. Login at `/` → select Test Authority
2. Enter phone + name + department (no registration needed)
3. Receives ONLY test alerts — completely isolated from live system
4. ACCEPT → shows OSRM route on dark Leaflet map

---

## 🔧 Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Python, FastAPI, Uvicorn |
| **AI Detection** | YOLOv8n (Ultralytics), Google Gemini 2.5 Flash |
| **Video** | OpenCV (RTSP/USB/File), MJPEG Streaming |
| **Voice Calls** | Twilio Voice API (mock mode available) |
| **Real-time** | WebSockets (FastAPI native) |
| **Frontend** | React 18, Vite 5, Tailwind CSS 3 |
| **Maps** | Leaflet.js + react-leaflet (dark CartoDB tiles) |
| **Routing** | Google Maps JS API (real) + OSRM (test) |
| **Icons** | Lucide React |
| **PWA** | manifest.json + Service Worker |

---

## 🔑 API Keys

| API | Required? | Get From |
|-----|-----------|----------|
| **Gemini API** | ✅ Required | [aistudio.google.com](https://aistudio.google.com) |
| **Twilio** | ❌ Optional (mock mode) | [twilio.com](https://twilio.com) |
| **Google Maps** | ❌ Optional | [console.cloud.google.com](https://console.cloud.google.com) |

---

## 📁 File Structure

```
C.A.P.S/
├── .env.example
├── README.md
├── backend/
│   ├── main.py              # FastAPI backend (~700 lines)
│   ├── requirements.txt
│   └── static/
│       ├── snapshots/        # Incident snapshot JPGs
│       ├── clips/            # 15-second incident clips
│       └── uploads/          # Test video uploads
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── public/
    │   ├── manifest.json
    │   ├── sw.js
    │   ├── caps-logo.png
    │   ├── caps-logo-192.png
    │   └── caps-logo-512.png
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx
        └── pages/
            ├── Login.jsx
            ├── Register.jsx
            ├── CCTVDashboard.jsx
            ├── AuthorityDashboard.jsx
            └── TestAuthority.jsx
```

---

## ⚡ Detection Pipeline

```
1. OpenCV reads camera (RTSP / USB / uploaded file) at 15 FPS
2. YOLOv8n detects objects in every frame
3. Detection rules auto-set by infrastructure type:
     Road     → classes [2,3,5,7] → VEHICLE_INCIDENT
     Railway  → class  [0]        → TRACK_INTRUSION
     Urban    → classes [0,2,3]    → URBAN_INCIDENT
4. Gemini validates: {severity, confidence, reason}
5. NONE → ignore | MINOR → 1 authority | MAJOR → top 3 dispatch
6. Saves: snapshot JPG + 15-second clip (10s before + 5s after)
7. Twilio voice call + WebSocket alert fire simultaneously
8. Cooldown: 150 frames (~10 seconds) before next alert
```

---

## 🏗️ Built by Antigravity Studio
