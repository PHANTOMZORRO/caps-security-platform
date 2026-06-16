"""
C.A.P.S. — Continuous Anomaly Protection System
Backend: FastAPI + OpenCV + YOLOv8n + Gemini 2.5 Flash + Twilio + WebSockets
"""

import os
import re
import cv2
import json
import time
import uuid
import math
import base64
import asyncio
import logging
import hashlib
import threading
from io import BytesIO
from pathlib import Path
from typing import Optional
from datetime import datetime, timezone
from collections import deque
from contextlib import asynccontextmanager

import bcrypt
import httpx
import aiofiles
import numpy as np
from dotenv import load_dotenv
from pydantic import BaseModel, Field
from fastapi import (
    FastAPI, WebSocket, WebSocketDisconnect, HTTPException,
    UploadFile, File, Form, Query, Request, Depends
)
from fastapi.responses import StreamingResponse, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# CONFIGURATION
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
load_dotenv()
load_dotenv(dotenv_path=Path(__file__).parent.parent / ".env")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
TWILIO_SID = os.getenv("TWILIO_ACCOUNT_SID", "mock")
TWILIO_TOKEN = os.getenv("TWILIO_AUTH_TOKEN", "mock")
TWILIO_PHONE = os.getenv("TWILIO_PHONE_NUMBER", "+1234567890")
HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "8000"))

# Directories
BASE_DIR = Path(__file__).parent
STATIC_DIR = BASE_DIR / "static"
SNAPSHOTS_DIR = STATIC_DIR / "snapshots"
CLIPS_DIR = STATIC_DIR / "clips"
UPLOADS_DIR = STATIC_DIR / "uploads"

for d in [SNAPSHOTS_DIR, CLIPS_DIR, UPLOADS_DIR]:
    d.mkdir(parents=True, exist_ok=True)

# Logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
logger = logging.getLogger("caps")

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# YOLO DETECTION CONFIG
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CLASS_MAP = {
    "Road":       [2, 3, 5, 7],
    "Railway":    [0],
    "Urban":      [0, 2, 3],
    "Industrial": [0, 2, 3, 5, 7],
    "Others":     [0, 2, 3, 5, 7],
}

EVENT_MAP = {
    "Road":       "VEHICLE_INCIDENT",
    "Railway":    "TRACK_INTRUSION",
    "Urban":      "URBAN_INCIDENT",
    "Industrial": "INDUSTRIAL_INCIDENT",
    "Others":     "GENERAL_INCIDENT",
}

DEPT_PRIORITY = {
    "Road":       ["Hospital", "Police Station", "Fire Brigade"],
    "Railway":    ["Hospital", "RPF", "Ambulance Service"],
    "Urban":      ["Hospital", "Police Station", "Ambulance Service"],
    "Industrial": ["Hospital", "Fire Brigade", "Ambulance Service"],
    "Others":     ["Hospital", "Police Station", "Fire Brigade"],
}

# Jaipur Test Location Pool
JAIPUR_LOCATIONS = [
    {"name": "NH8 Highway, Kilometer 42",   "coords": [26.9124, 75.7873]},
    {"name": "Jaipur Junction, Sector B",    "coords": [26.9196, 75.7879]},
    {"name": "Civil Lines Crossing",         "coords": [26.9260, 75.8235]},
    {"name": "Vaishali Nagar Main Road",     "coords": [26.9041, 75.7376]},
    {"name": "Mansarovar Flyover",           "coords": [26.8535, 75.7720]},
    {"name": "Tonk Road, Durgapura",         "coords": [26.8456, 75.7912]},
    {"name": "Ajmer Road, Sodala",           "coords": [26.9312, 75.7456]},
    {"name": "Sikar Road Overbridge",        "coords": [26.9521, 75.7634]},
    {"name": "Malviya Nagar Chauraha",       "coords": [26.8612, 75.8145]},
    {"name": "Raja Park Intersection",       "coords": [26.9078, 75.8312]},
]

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# PYDANTIC MODELS
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
class CCTVNodeRegister(BaseModel):
    node_name: str
    operator_phone: str
    address: str
    infra_type: str  # Road / Railway / Urban / Industrial / Others
    stream_url: str  # RTSP URL or webcam index ("0")
    gps_lat: float
    gps_lng: float
    email: str
    password: str

class AuthorityRegister(BaseModel):
    full_name: str
    phone: str
    address: str
    authority_name: str
    department: str  # Hospital / Police Station / Fire Brigade / etc.
    gps_lat: float
    gps_lng: float
    email: str
    password: str

class TestAuthorityLogin(BaseModel):
    phone: str
    authority_name: str
    department: str

class LoginRequest(BaseModel):
    email: str
    password: str

class CCTVNode(BaseModel):
    id: str
    node_name: str
    operator_phone: str
    address: str
    infra_type: str
    stream_url: str
    gps_lat: float
    gps_lng: float
    status: str = "SECURE"
    created_at: str = ""

class Authority(BaseModel):
    id: str
    full_name: str
    phone: str
    address: str
    authority_name: str
    department: str
    gps_lat: float
    gps_lng: float
    is_test: bool = False
    created_at: str = ""

class Incident(BaseModel):
    id: str
    node_id: str
    event_type: str
    severity: str  # NONE / MINOR / MAJOR
    confidence: int
    reason: str
    location_name: str
    gps_lat: float
    gps_lng: float
    timestamp: str
    snapshot_path: str = ""
    clip_path: str = ""
    status: str = "ACTIVE"  # ACTIVE / ACCEPTED / RESOLVED
    accepted_by: Optional[str] = None
    accepted_at: Optional[str] = None
    response_time_seconds: Optional[float] = None
    is_test: bool = False

class Alert(BaseModel):
    id: str
    incident_id: str
    authority_id: str
    authority_name: str
    department: str
    distance_km: float
    rank: int
    status: str = "PENDING"  # PENDING / ACCEPTED / DECLINED / ESCALATED / TIMEOUT
    countdown_start: str = ""
    accepted_at: Optional[str] = None
    is_test: bool = False

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# IN-MEMORY STATE
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
cctv_nodes: dict[str, CCTVNode] = {}
authorities: dict[str, Authority] = {}
test_authorities: dict[str, Authority] = {}
incidents: list[Incident] = []
active_alerts: dict[str, Alert] = {}
users_db: dict[str, dict] = {}  # email -> {password_hash, role, ref_id}

# WebSocket connection managers
cctv_connections: dict[str, list[WebSocket]] = {}
authority_connections: dict[str, list[WebSocket]] = {}
test_authority_connections: dict[str, list[WebSocket]] = {}

# Detection state per node
detection_tasks: dict[str, asyncio.Task] = {}
video_frames: dict[str, bytes] = {}  # Latest annotated frame per node
frame_locks: dict[str, threading.Lock] = {}

# Jaipur location rotation
jaipur_index = 0
used_jaipur_indices: set = set()

# YOLO Model (lazy loaded)
yolo_model = None

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# FASTAPI APP
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
    logger.info("  C.A.P.S. — Continuous Anomaly Protection System")
    logger.info("  Backend starting...")
    logger.info(f"  Gemini API: {'✅ Configured' if GEMINI_API_KEY and GEMINI_API_KEY != 'your_gemini_api_key_here' else '⚠ Mock Mode'}")
    logger.info(f"  Twilio:     {'✅ Configured' if TWILIO_SID != 'mock' else '⚠ Mock Mode'}")
    logger.info("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")


    import database
    database.init_db()
    users, nodes, auths, test_auths, incs, alerts = database.load_all()
    users_db.update(users)
    cctv_nodes.update({k: CCTVNode(**v) for k, v in nodes.items()})
    authorities.update({k: Authority(**v) for k, v in auths.items()})
    test_authorities.update({k: Authority(**v) for k, v in test_auths.items()})
    incidents.extend([Incident(**v) for v in incs])
    active_alerts.update({k: Alert(**v) for k, v in alerts.items()})

    # Pre-load YOLO model
    get_yolo_model()
    yield
    # Cancel all detection tasks
    for task in detection_tasks.values():
        task.cancel()
    logger.info("C.A.P.S. backend shut down.")

app = FastAPI(title="C.A.P.S.", description="Continuous Anomaly Protection System", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# UTILITY FUNCTIONS
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
def haversine(lat1, lon1, lat2, lon2):
    """Calculate distance between two GPS coordinates in km."""
    R = 6371
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    c = 2 * math.asin(math.sqrt(a))
    return round(R * c, 2)

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())

def now_iso():
    return datetime.now(timezone.utc).isoformat()

def get_next_jaipur_location():
    global jaipur_index, used_jaipur_indices
    if len(used_jaipur_indices) >= len(JAIPUR_LOCATIONS):
        used_jaipur_indices.clear()
    while jaipur_index in used_jaipur_indices:
        jaipur_index = (jaipur_index + 1) % len(JAIPUR_LOCATIONS)
    loc = JAIPUR_LOCATIONS[jaipur_index]
    used_jaipur_indices.add(jaipur_index)
    jaipur_index = (jaipur_index + 1) % len(JAIPUR_LOCATIONS)
    return loc

def get_yolo_model():
    global yolo_model
    if yolo_model is None:
        try:
            from ultralytics import YOLO
            yolo_model = YOLO("yolov8n.pt")
            logger.info("YOLOv8n model loaded successfully")
        except Exception as e:
            logger.error(f"Failed to load YOLO model: {e}")
            yolo_model = None
    return yolo_model

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# GEMINI INTEGRATION
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async def validate_with_gemini(frame, event_type: str) -> dict:
    """Send frame to Gemini 2.5 Flash for severity validation."""
    if not GEMINI_API_KEY or GEMINI_API_KEY == "your_gemini_api_key_here":
        import random
        conf = random.randint(75, 95)
        sev = random.choice(["MINOR", "MAJOR"])
        logger.warning(f"No Gemini API key — returning mock {sev} severity ({conf}%)")
        return {"severity": sev, "confidence": conf, "reason": "Mock mode — no Gemini API key configured"}

    try:
        import google.generativeai as genai
        genai.configure(api_key=GEMINI_API_KEY)

        prompt = (
            f"You are analyzing a CCTV frame. A detection system flagged: {event_type}.\n"
            "STRICT CLASSIFICATION RULES — follow these EXACTLY:\n"
            "- NONE: Normal traffic flow, no visible damage, no obstructions, no people in danger.\n"
            "- MINOR: Stalled or stopped vehicle partially blocking a lane, minor fender-bender with no visible injuries, "
            "small debris on road, person near (but not on) railway tracks.\n"
            "- MAJOR: Overturned or severely damaged vehicle, multi-vehicle collision with visible impact damage, "
            "fire or heavy smoke, person ON railway tracks, large debris blocking road, vehicles at unnatural angles (flipped/sideways).\n\n"
            "IMPORTANT: If the scene shows NORMAL traffic with vehicles driving in lanes, classify as NONE regardless of vehicle count.\n"
            "Respond ONLY with valid JSON, no other text:\n"
            '{"severity": "NONE" or "MINOR" or "MAJOR", "confidence": 0-100, "reason": "one-sentence explanation"}'
        )

        success, buffer = cv2.imencode('.jpg', frame)
        if success:
            img_bytes = buffer.tobytes()
            img_b64 = base64.b64encode(img_bytes).decode()

            model = genai.GenerativeModel("gemini-2.5-flash-preview-04-17")
            response = model.generate_content(
                [prompt, {"mime_type": "image/jpeg", "data": img_b64}],
                generation_config={"temperature": 0.0, "top_p": 1.0, "top_k": 1}
            )

            text = response.text.strip()
            # Extract JSON from response
            json_match = re.search(r'\{.*?\}', text, re.DOTALL)
            if json_match:
                result = json.loads(json_match.group())
                return {
                    "severity": result.get("severity", "NONE"),
                    "confidence": int(result.get("confidence", 0)),
                    "reason": result.get("reason", "")
                }

        return {"severity": "NONE", "confidence": 0, "reason": "Failed to encode frame"}

    except Exception as e:
        logger.error(f"Gemini validation error: {e}")
        return {"severity": "NONE", "confidence": 0, "reason": f"Gemini error: {str(e)}"}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# TWILIO INTEGRATION
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async def make_voice_call(phone: str, incident: Incident):
    """Make automated voice call via Twilio or log in mock mode."""
    if TWILIO_SID == "mock" or not TWILIO_SID:
        logger.info(f"[MOCK CALL] → {phone}: {incident.event_type} at {incident.location_name} | Severity: {incident.severity}")
        return

    try:
        from twilio.rest import Client
        client = Client(TWILIO_SID, TWILIO_TOKEN)

        twiml = f"""
        <Response>
            <Say voice="alice">
                Emergency alert from C.A.P.S. monitoring system.
                A {incident.severity} severity {incident.event_type} has been detected
                at {incident.location_name}.
                Confidence level: {incident.confidence} percent.
                Please respond immediately.
            </Say>
            <Pause length="2"/>
            <Say voice="alice">Repeating: {incident.severity} alert at {incident.location_name}.</Say>
        </Response>
        """

        call = client.calls.create(
            to=phone,
            from_=TWILIO_PHONE,
            twiml=twiml
        )
        logger.info(f"[TWILIO CALL] → {phone} | SID: {call.sid}")
    except Exception as e:
        logger.error(f"Twilio call failed: {e}")

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# TOP-3 AUTHORITY DISPATCH
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
def select_top3_authorities(incident_lat: float, incident_lng: float, infra_type: str, is_test: bool = False):
    """Select top 3 authorities from different departments. Always include Hospital."""
    pool = test_authorities if is_test else authorities
    if not pool:
        return []

    # Calculate distance for each authority
    auth_distances = []
    for auth_id, auth in pool.items():
        dist = haversine(incident_lat, incident_lng, auth.gps_lat, auth.gps_lng)
        auth_distances.append((auth_id, auth, dist))

    # Sort by distance
    auth_distances.sort(key=lambda x: x[2])

    selected = []
    selected_depts = set()
    hospital_included = False

    # First pass: pick nearest from different departments
    for auth_id, auth, dist in auth_distances:
        if len(selected) >= 3:
            break
        if auth.department in selected_depts:
            continue
        selected.append((auth_id, auth, dist))
        selected_depts.add(auth.department)
        if auth.department == "Hospital":
            hospital_included = True

    # Ensure hospital is included
    if not hospital_included:
        for auth_id, auth, dist in auth_distances:
            if auth.department == "Hospital" and auth_id not in [s[0] for s in selected]:
                if len(selected) >= 3:
                    selected[2] = (auth_id, auth, dist)
                else:
                    selected.append((auth_id, auth, dist))
                break

    return selected

async def dispatch_authorities(incident: Incident, is_test: bool = False):
    """Dispatch alerts to top 3 authorities."""
    top3 = select_top3_authorities(
        incident.gps_lat, incident.gps_lng,
        incident.event_type.replace("_INCIDENT", "").replace("TRACK_INTRUSION", "Railway").replace("VEHICLE", "Road").replace("URBAN", "Urban"),
        is_test
    )

    # Determine infra type for dispatch
    infra_key = "Road"
    if "TRACK" in incident.event_type:
        infra_key = "Railway"
    elif "URBAN" in incident.event_type:
        infra_key = "Urban"
    elif "INDUSTRIAL" in incident.event_type:
        infra_key = "Industrial"

    if incident.severity == "MINOR":
        top3 = top3[:1]  # Only 1 for MINOR

    alerts_created = []
    for rank, (auth_id, auth, dist) in enumerate(top3, 1):
        alert_id = str(uuid.uuid4())[:8]
        alert = Alert(
            id=alert_id,
            incident_id=incident.id,
            authority_id=auth_id,
            authority_name=auth.authority_name,
            department=auth.department,
            distance_km=dist,
            rank=rank,
            status="PENDING",
            countdown_start=now_iso(),
            is_test=is_test
        )
        active_alerts[alert_id] = alert
        import database; database.save_alert(alert_id, alert.model_dump())
        alerts_created.append(alert)

        # Send WebSocket alert
        alert_payload = {
            "type": "NEW_ALERT",
            "alert": alert.model_dump(),
            "incident": incident.model_dump(),
        }

        connections = test_authority_connections if is_test else authority_connections
        if auth_id in connections:
            for ws in connections[auth_id]:
                try:
                    await ws.send_json(alert_payload)
                except Exception:
                    pass

        # Voice call for MAJOR severity (real mode only)
        if incident.severity == "MAJOR" and not is_test:
            asyncio.create_task(make_voice_call(auth.phone, incident))

        logger.info(f"{'[TEST] ' if is_test else ''}Alert dispatched → {auth.authority_name} ({auth.department}) | {dist}km | Rank #{rank}")

    # Notify CCTV dashboard
    if incident.node_id in cctv_connections:
        log_entry = {
            "type": "DISPATCH_LOG",
            "timestamp": now_iso(),
            "severity": incident.severity,
            "message": f"Dispatched to {len(alerts_created)} authorities",
            "authorities": [
                {"name": a.authority_name, "dept": a.department, "distance": a.distance_km, "rank": a.rank}
                for a in alerts_created
            ]
        }
        for ws in cctv_connections[incident.node_id]:
            try:
                await ws.send_json(log_entry)
            except Exception:
                pass

    # Start countdown timers
    for alert in alerts_created:
        asyncio.create_task(alert_countdown(alert.id, is_test))

    return alerts_created

async def alert_countdown(alert_id: str, is_test: bool = False):
    """30-second countdown. Auto-escalates if not responded."""
    await asyncio.sleep(30)  # 30 seconds

    if alert_id in active_alerts and active_alerts[alert_id].status == "PENDING":
        alert = active_alerts[alert_id]
        alert.status = "TIMEOUT"
        import database; database.save_alert(alert_id, alert.model_dump())
        logger.info(f"Alert {alert_id} timed out — escalating for {alert.department}")

        # Find next nearest authority of same department
        incident = next((i for i in incidents if i.id == alert.incident_id), None)
        if incident:
            await escalate_alert(alert, incident, is_test)

async def escalate_alert(old_alert: Alert, incident: Incident, is_test: bool = False):
    """Escalate to next nearest authority of same department."""
    pool = test_authorities if is_test else authorities
    existing_auth_ids = {a.authority_id for a in active_alerts.values() if a.incident_id == incident.id}

    candidates = []
    for auth_id, auth in pool.items():
        if auth_id in existing_auth_ids:
            continue
        if auth.department == old_alert.department:
            dist = haversine(incident.gps_lat, incident.gps_lng, auth.gps_lat, auth.gps_lng)
            candidates.append((auth_id, auth, dist))

    candidates.sort(key=lambda x: x[2])

    if candidates:
        auth_id, auth, dist = candidates[0]
        new_alert_id = str(uuid.uuid4())[:8]
        new_alert = Alert(
            id=new_alert_id,
            incident_id=incident.id,
            authority_id=auth_id,
            authority_name=auth.authority_name,
            department=auth.department,
            distance_km=dist,
            rank=old_alert.rank,
            status="PENDING",
            countdown_start=now_iso(),
            is_test=is_test
        )
        active_alerts[new_alert_id] = new_alert

        connections = test_authority_connections if is_test else authority_connections
        if auth_id in connections:
            alert_payload = {
                "type": "NEW_ALERT",
                "alert": new_alert.model_dump(),
                "incident": incident.model_dump(),
                "escalated": True,
                "previous_authority": old_alert.authority_name
            }
            for ws in connections[auth_id]:
                try:
                    await ws.send_json(alert_payload)
                except Exception:
                    pass

        logger.info(f"Escalated to {auth.authority_name} ({auth.department}) | {dist}km")
        asyncio.create_task(alert_countdown(new_alert_id, is_test))

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# DETECTION PIPELINE
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
def anomaly_heuristic(results, infra_type: str) -> bool:
    """Improved anomaly heuristic — filters out normal traffic.
    
    For Road: requires evidence of a crash, not just vehicles being present.
    Checks for: bounding box overlap (collision), unusual aspect ratios
    (flipped/sideways vehicles), or abnormally dense clustering.
    """
    if results is None or len(results) == 0:
        return False

    boxes = results[0].boxes
    if boxes is None or len(boxes) == 0:
        return False

    target_classes = CLASS_MAP.get(infra_type, [0, 2, 3])

    # Collect relevant detections
    detections = []
    for box in boxes:
        cls_id = int(box.cls[0])
        conf = float(box.conf[0])
        if cls_id in target_classes and conf > 0.5:
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            w = x2 - x1
            h = y2 - y1
            detections.append({
                'cls': cls_id, 'conf': conf,
                'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2,
                'w': w, 'h': h, 'area': w * h
            })

    if not detections:
        return False

    # For Railway: any person (class 0) detected is an anomaly
    if infra_type == "Railway":
        for d in detections:
            if d['cls'] == 0 and d['conf'] > 0.5:
                return True
        return False

    # For Road: look for crash indicators, NOT just vehicle presence
    if infra_type == "Road":
        vehicle_dets = [d for d in detections if d['cls'] in [2, 3, 5, 7]]
        
        if len(vehicle_dets) < 2:
            return False
        
        # Check 1: Bounding box overlap (vehicles colliding / piled up)
        for i in range(len(vehicle_dets)):
            for j in range(i + 1, len(vehicle_dets)):
                a, b = vehicle_dets[i], vehicle_dets[j]
                # Calculate IoU (Intersection over Union)
                ix1 = max(a['x1'], b['x1'])
                iy1 = max(a['y1'], b['y1'])
                ix2 = min(a['x2'], b['x2'])
                iy2 = min(a['y2'], b['y2'])
                if ix1 < ix2 and iy1 < iy2:
                    inter = (ix2 - ix1) * (iy2 - iy1)
                    union = a['area'] + b['area'] - inter
                    iou = inter / union if union > 0 else 0
                    if iou > 0.15:  # Significant overlap = likely collision
                        return True
        
        # Check 2: Unusual aspect ratio (vehicle flipped sideways / overturned)
        for d in vehicle_dets:
            aspect = d['w'] / d['h'] if d['h'] > 0 else 1
            # Normal vehicles are wider than tall (aspect > 1).
            # A very tall narrow bbox (aspect < 0.6) or extremely wide (aspect > 4)
            # suggests a flipped or overturned vehicle.
            if aspect < 0.6 or aspect > 4.0:
                if d['conf'] > 0.6:
                    return True
        
        # Check 3: Unusually dense cluster (5+ vehicles in a small region)
        if len(vehicle_dets) >= 5:
            # Check if most vehicles are packed into a small area
            all_x = [d['x1'] + d['w'] / 2 for d in vehicle_dets]
            all_y = [d['y1'] + d['h'] / 2 for d in vehicle_dets]
            spread_x = max(all_x) - min(all_x)
            spread_y = max(all_y) - min(all_y)
            frame_h, frame_w = results[0].orig_shape
            # If 5+ vehicles are packed into less than 30% of the frame
            if spread_x < frame_w * 0.3 and spread_y < frame_h * 0.3:
                return True

        return False

    # For Urban/Industrial: require higher confidence threshold
    for d in detections:
        if d['conf'] > 0.75:
            return True

    return False

def save_snapshot(frame, incident_id: str) -> str:
    """Save detection frame as JPG snapshot."""
    filename = f"incident_snapshot_{incident_id}.jpg"
    filepath = SNAPSHOTS_DIR / filename
    cv2.imwrite(str(filepath), frame)
    return filename

def save_clip(frame_buffer: deque, extra_frames: list, incident_id: str) -> str:
    """Save 15-second clip from frame buffer + extra frames."""
    filename = f"incident_clip_{incident_id}.mp4"
    filepath = CLIPS_DIR / filename

    all_frames = list(frame_buffer) + extra_frames
    if not all_frames:
        return ""

    h, w = all_frames[0].shape[:2]
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    writer = cv2.VideoWriter(str(filepath), fourcc, 15, (w, h))

    for f in all_frames:
        if f is not None:
            writer.write(f)
    writer.release()

    return filename

async def detection_loop(node_id: str):
    """Main detection loop for a CCTV node."""
    node = cctv_nodes.get(node_id)
    if not node:
        return

    model = get_yolo_model()
    if model is None:
        logger.error(f"Cannot start detection for {node_id} — YOLO model not available")
        return

    # Open video source
    stream_url = node.stream_url
    if stream_url.isdigit():
        stream_url = int(stream_url)

    cap = cv2.VideoCapture(stream_url)
    if not cap.isOpened():
        logger.warning(f"Failed to open stream for {node_id}: {node.stream_url}, trying webcam 0")
        cap = cv2.VideoCapture(0)

    if not cap.isOpened():
        logger.error(f"Cannot open any video source for {node_id}")
        return

    frame_buffer = deque(maxlen=150)  # ~10 seconds at 15 FPS
    cooldown_counter = 0
    frame_locks[node_id] = threading.Lock()
    target_fps = 15
    frame_interval = 1.0 / target_fps

    logger.info(f"Detection loop started for node {node_id} ({node.infra_type})")

    try:
        while node_id in cctv_nodes:
            start_time = time.time()
            ret, frame = cap.read()
            if not ret:
                await asyncio.sleep(0.1)
                continue

            frame_buffer.append(frame.copy())

            # Run YOLO
            target_classes = CLASS_MAP.get(node.infra_type, [0, 2, 3])
            results = await asyncio.to_thread(model, frame, classes=target_classes, verbose=False)
            annotated = results[0].plot()

            # Store latest annotated frame for MJPEG stream
            success, buffer = cv2.imencode('.jpg', annotated, [cv2.IMWRITE_JPEG_QUALITY, 70])
            if success:
                with frame_locks[node_id]:
                    video_frames[node_id] = buffer.tobytes()

            # Cooldown check
            if cooldown_counter > 0:
                cooldown_counter -= 1
                elapsed = time.time() - start_time
                if elapsed < frame_interval:
                    await asyncio.sleep(frame_interval - elapsed)
                continue

            # Anomaly detection
            if anomaly_heuristic(results, node.infra_type):
                event_type = EVENT_MAP.get(node.infra_type, "GENERAL_INCIDENT")
                logger.info(f"Anomaly detected on {node_id}: {event_type}")

                # Gemini validation
                gemini_result = await validate_with_gemini(frame, event_type)
                severity = gemini_result["severity"]

                if severity == "NONE":
                    logger.info(f"Gemini says NONE — false positive, resetting")
                    cooldown_counter = 50  # Short cooldown for false positive
                else:
                    # Create incident
                    incident_id = str(uuid.uuid4())[:8]
                    snapshot_file = save_snapshot(frame, incident_id)

                    # Capture extra frames for clip
                    extra_frames = []
                    for _ in range(75):  # ~5 seconds
                        ret2, f2 = cap.read()
                        if ret2:
                            extra_frames.append(f2)
                        await asyncio.sleep(1 / 15)

                    clip_file = save_clip(frame_buffer, extra_frames, incident_id)

                    incident = Incident(
                        id=incident_id,
                        node_id=node_id,
                        event_type=event_type,
                        severity=severity,
                        confidence=gemini_result["confidence"],
                        reason=gemini_result["reason"],
                        location_name=node.address,
                        gps_lat=node.gps_lat,
                        gps_lng=node.gps_lng,
                        timestamp=now_iso(),
                        snapshot_path=snapshot_file,
                        clip_path=clip_file,
                        is_test=False
                    )
                    incidents.append(incident)
                    import database; database.save_incident(incident.id, incident.model_dump())

                    # Update node status
                    cctv_nodes[node_id].status = "CRITICAL"

                    # Notify CCTV dashboard
                    if node_id in cctv_connections:
                        for ws in cctv_connections[node_id]:
                            try:
                                await ws.send_json({
                                    "type": "INCIDENT_DETECTED",
                                    "incident": incident.model_dump(),
                                    "status": "CRITICAL"
                                })
                            except Exception:
                                pass

                    # Dispatch to authorities
                    await dispatch_authorities(incident, is_test=False)

                    cooldown_counter = 150  # ~10 seconds
                    logger.info(f"Incident {incident_id} created: {severity} ({gemini_result['confidence']}%) — {gemini_result['reason']}")

                    # Reset status after cooldown
                    await asyncio.sleep(10)
                    if node_id in cctv_nodes:
                        cctv_nodes[node_id].status = "SECURE"
                        database.save_node(node_id, cctv_nodes[node_id].model_dump())
                        if node_id in cctv_connections:
                            for ws in cctv_connections[node_id]:
                                try:
                                    await ws.send_json({"type": "STATUS_UPDATE", "status": "SECURE"})
                                except Exception:
                                    pass

            elapsed = time.time() - start_time
            if elapsed < frame_interval:
                await asyncio.sleep(frame_interval - elapsed)

    except asyncio.CancelledError:
        logger.info(f"Detection loop cancelled for {node_id}")
    except Exception as e:
        logger.error(f"Detection loop error for {node_id}: {e}")
    finally:
        cap.release()
        if node_id in frame_locks:
            del frame_locks[node_id]

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# TEST VIDEO PROCESSING
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
async def process_test_video(filepath: str, node_id: str, emergency_phone: str = ""):
    """Process an uploaded test video through the detection pipeline."""
    model = get_yolo_model()
    if model is None:
        logger.error("YOLO model not available for test processing")
        return

    node = cctv_nodes.get(node_id)
    if not node:
        return

    # Assign Jaipur location
    location = get_next_jaipur_location()
    logger.info(f"Test video assigned location: {location['name']}")

    cap = cv2.VideoCapture(filepath)
    if not cap.isOpened():
        logger.error(f"Cannot open test video: {filepath}")
        return

    frame_buffer = deque(maxlen=150)
    detection_triggered = False
    target_classes = CLASS_MAP.get(node.infra_type, [0, 2, 3])
    event_type = EVENT_MAP.get(node.infra_type, "GENERAL_INCIDENT")

    frame_count = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame_buffer.append(frame.copy())
        frame_count += 1
        
        # Break after 10 seconds to prevent extremely long processing for large videos
        if frame_count > 300:
            break

        # Process every 15th frame (2 FPS) to speed up analysis dramatically
        if frame_count % 15 == 0:
            results = await asyncio.to_thread(model, frame, classes=target_classes, verbose=False)
            annotated = results[0].plot()
            success, buffer = cv2.imencode('.jpg', annotated, [cv2.IMWRITE_JPEG_QUALITY, 70])
            if success and node_id in frame_locks:
                with frame_locks[node_id]:
                    video_frames[node_id] = buffer.tobytes()

            # Check for anomaly
            if not detection_triggered:
                if anomaly_heuristic(results, node.infra_type):
                    gemini_result = await validate_with_gemini(frame, event_type)

                    if gemini_result["severity"] != "NONE":
                        detection_triggered = True
                        incident_id = str(uuid.uuid4())[:8]
                        snapshot_file = save_snapshot(frame, incident_id)

                        # For test videos, use the original uploaded file as the clip to ensure browser compatibility
                        import shutil
                        clip_filename = f"incident_clip_{incident_id}.mp4"
                        shutil.copy(filepath, CLIPS_DIR / clip_filename)
                        clip_file = clip_filename

                        incident = Incident(
                            id=incident_id,
                            node_id=node_id,
                            event_type=event_type,
                            severity=gemini_result["severity"],
                            confidence=gemini_result["confidence"],
                            reason=gemini_result["reason"],
                            location_name=location["name"],
                            gps_lat=location["coords"][0],
                            gps_lng=location["coords"][1],
                            timestamp=now_iso(),
                            snapshot_path=snapshot_file,
                            clip_path=clip_file,
                            is_test=True
                        )
                        incidents.append(incident)
                        import database; database.save_incident(incident.id, incident.model_dump())

                        # Notify CCTV dashboard
                        if node_id in cctv_connections:
                            for ws in cctv_connections[node_id]:
                                try:
                                    await ws.send_json({
                                        "type": "TEST_INCIDENT_DETECTED",
                                        "incident": incident.model_dump(),
                                        "location": location
                                    })
                                except Exception:
                                    pass

                        # Dispatch to TEST authorities only
                        await dispatch_authorities(incident, is_test=True)

                        logger.info(f"[TEST] Incident {incident_id}: {gemini_result['severity']} ({gemini_result['confidence']}%) at {location['name']}")
                        break

        await asyncio.sleep(1 / 30)  # Process faster for test

    cap.release()

    # If no detection triggered, send mock alert for demo
    if not detection_triggered:
        logger.info("[TEST] No anomaly detected in video — sending mock alert for demo")
        incident_id = str(uuid.uuid4())[:8]

        # Use first frame for snapshot
        cap2 = cv2.VideoCapture(filepath)
        ret, first_frame = cap2.read()
        snapshot_file = ""
        if ret:
            snapshot_file = save_snapshot(first_frame, incident_id)
        cap2.release()

        import shutil
        clip_filename = f"incident_clip_{incident_id}.mp4"
        shutil.copy(filepath, CLIPS_DIR / clip_filename)

        import random
        sev = random.choice(["MINOR", "MAJOR"])
        incident = Incident(
            id=incident_id,
            node_id=node_id,
            event_type=event_type,
            severity=sev,
            confidence=random.randint(75, 95),
            reason="Test mode — automated detection demonstration",
            location_name=location["name"],
            gps_lat=location["coords"][0],
            gps_lng=location["coords"][1],
            timestamp=now_iso(),
            snapshot_path=snapshot_file,
            clip_path=clip_filename,
            is_test=True
        )
        incidents.append(incident)
        import database; database.save_incident(incident.id, incident.model_dump())

        if node_id in cctv_connections:
            for ws in cctv_connections[node_id]:
                try:
                    await ws.send_json({
                        "type": "TEST_INCIDENT_DETECTED",
                        "incident": incident.model_dump(),
                        "location": location
                    })
                except Exception:
                    pass

        await dispatch_authorities(incident, is_test=True)

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# REST API — AUTH
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@app.post("/api/auth/register/cctv")
async def register_cctv(data: CCTVNodeRegister):
    if data.email in users_db:
        raise HTTPException(400, "Email already registered")

    node_id = str(uuid.uuid4())[:8]
    node = CCTVNode(
        id=node_id,
        node_name=data.node_name,
        operator_phone=data.operator_phone,
        address=data.address,
        infra_type=data.infra_type,
        stream_url=data.stream_url,
        gps_lat=data.gps_lat,
        gps_lng=data.gps_lng,
        created_at=now_iso()
    )
    cctv_nodes[node_id] = node
    import database; database.save_node(node_id, node.model_dump())
    users_db[data.email] = {
        "password_hash": hash_password(data.password),
        "role": "cctv",
        "ref_id": node_id
    }
    database.save_user(data.email, users_db[data.email])

    # Start detection loop
    frame_locks[node_id] = threading.Lock()
    task = asyncio.create_task(detection_loop(node_id))
    detection_tasks[node_id] = task

    logger.info(f"CCTV node registered: {data.node_name} ({data.infra_type}) → ID: {node_id}")
    return {"success": True, "node_id": node_id, "message": f"Node '{data.node_name}' registered successfully"}

@app.post("/api/auth/register/authority")
async def register_authority(data: AuthorityRegister):
    if data.email in users_db:
        raise HTTPException(400, "Email already registered")

    auth_id = str(uuid.uuid4())[:8]
    auth = Authority(
        id=auth_id,
        full_name=data.full_name,
        phone=data.phone,
        address=data.address,
        authority_name=data.authority_name,
        department=data.department,
        gps_lat=data.gps_lat,
        gps_lng=data.gps_lng,
        created_at=now_iso()
    )
    authorities[auth_id] = auth
    import database; database.save_authority(auth_id, auth.model_dump(), is_test=False)
    users_db[data.email] = {
        "password_hash": hash_password(data.password),
        "role": "authority",
        "ref_id": auth_id
    }
    database.save_user(data.email, users_db[data.email])

    logger.info(f"Authority registered: {data.authority_name} ({data.department}) → ID: {auth_id}")
    return {"success": True, "auth_id": auth_id, "message": f"Authority '{data.authority_name}' registered successfully"}

@app.post("/api/auth/login/cctv")
async def login_cctv(data: LoginRequest):
    user = users_db.get(data.email)
    if not user or user["role"] != "cctv":
        raise HTTPException(401, "Invalid credentials")
    if not verify_password(data.password, user["password_hash"]):
        raise HTTPException(401, "Invalid credentials")
    return {"success": True, "node_id": user["ref_id"], "role": "cctv"}

@app.post("/api/auth/login/authority")
async def login_authority(data: LoginRequest):
    user = users_db.get(data.email)
    if not user or user["role"] != "authority":
        raise HTTPException(401, "Invalid credentials")
    if not verify_password(data.password, user["password_hash"]):
        raise HTTPException(401, "Invalid credentials")
    return {"success": True, "auth_id": user["ref_id"], "role": "authority"}

@app.post("/api/auth/login/test-authority")
async def login_test_authority(data: TestAuthorityLogin):
    auth_id = str(uuid.uuid4())[:8]

    # Auto-generate nearby address from Jaipur pool
    base_loc = JAIPUR_LOCATIONS[0]
    offset_lat = (hash(data.phone) % 100) * 0.001
    offset_lng = (hash(data.authority_name) % 100) * 0.001

    auth = Authority(
        id=auth_id,
        full_name=data.authority_name,
        phone=data.phone,
        address=f"Near {base_loc['name']}, Jaipur",
        authority_name=data.authority_name,
        department=data.department,
        gps_lat=base_loc["coords"][0] + offset_lat,
        gps_lng=base_loc["coords"][1] + offset_lng,
        is_test=True,
        created_at=now_iso()
    )
    test_authorities[auth_id] = auth
    import database; database.save_authority(auth_id, auth.model_dump(), is_test=True)

    logger.info(f"Test authority logged in: {data.authority_name} ({data.department}) → ID: {auth_id}")
    return {"success": True, "auth_id": auth_id, "role": "test-authority", "authority": auth.model_dump()}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# REST API — DATA
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@app.get("/api/cctv/{node_id}")
async def get_cctv_node(node_id: str):
    node = cctv_nodes.get(node_id)
    if not node:
        raise HTTPException(404, "Node not found")
    return node.model_dump()

@app.get("/api/cctv/{node_id}/incidents")
async def get_cctv_incidents(node_id: str):
    return [i.model_dump() for i in incidents if i.node_id == node_id]

@app.get("/api/authority/{auth_id}")
async def get_authority(auth_id: str):
    auth = authorities.get(auth_id) or test_authorities.get(auth_id)
    if not auth:
        raise HTTPException(404, "Authority not found")
    return auth.model_dump()

@app.get("/api/authority/{auth_id}/incidents")
async def get_authority_incidents(auth_id: str):
    alert_incident_ids = {a.incident_id for a in active_alerts.values() if a.authority_id == auth_id}
    return [i.model_dump() for i in incidents if i.id in alert_incident_ids]

@app.get("/api/authority/{auth_id}/alerts")
async def get_authority_alerts(auth_id: str):
    return [a.model_dump() for a in active_alerts.values() if a.authority_id == auth_id]

@app.get("/api/incidents")
async def get_all_incidents():
    return [i.model_dump() for i in incidents]

@app.get("/api/incidents/{incident_id}")
async def get_incident(incident_id: str):
    incident = next((i for i in incidents if i.id == incident_id), None)
    if not incident:
        raise HTTPException(404, "Incident not found")
    return incident.model_dump()

@app.get("/api/incidents/{incident_id}/snapshot")
async def get_incident_snapshot(incident_id: str):
    incident = next((i for i in incidents if i.id == incident_id), None)
    if not incident or not incident.snapshot_path:
        raise HTTPException(404, "Snapshot not found")
    filepath = SNAPSHOTS_DIR / incident.snapshot_path
    if not filepath.exists():
        raise HTTPException(404, "Snapshot file not found")
    return FileResponse(str(filepath), media_type="image/jpeg")

@app.get("/clips/{filename}")
async def get_clip(filename: str):
    filepath = CLIPS_DIR / filename
    if not filepath.exists():
        raise HTTPException(404, "Clip not found")
    return FileResponse(str(filepath), media_type="video/mp4")

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# REST API — ALERTS
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@app.post("/api/alerts/{alert_id}/accept")
async def accept_alert(alert_id: str):
    alert = active_alerts.get(alert_id)
    if not alert:
        raise HTTPException(404, "Alert not found")

    alert.status = "ACCEPTED"
    import database; database.save_alert(alert_id, alert.model_dump())
    alert.accepted_at = now_iso()

    # Update incident
    incident = next((i for i in incidents if i.id == alert.incident_id), None)
    if incident:
        incident.status = "ACCEPTED"
        database.save_incident(incident.id, incident.model_dump())
        incident.accepted_by = alert.authority_name
        incident.accepted_at = alert.accepted_at

        # Calculate response time
        from datetime import datetime as dt
        try:
            alert_time = dt.fromisoformat(alert.countdown_start.replace('Z', '+00:00'))
            accept_time = dt.fromisoformat(alert.accepted_at.replace('Z', '+00:00'))
            incident.response_time_seconds = round((accept_time - alert_time).total_seconds(), 1)
        except Exception:
            pass

    # Determine authority position for routing
    auth = authorities.get(alert.authority_id) or test_authorities.get(alert.authority_id)

    # Notify all connected dashboards about acceptance
    # 1. Notify other authorities with same incident
    related_alerts = [a for a in active_alerts.values() if a.incident_id == alert.incident_id and a.id != alert_id]
    for ra in related_alerts:
        connections = test_authority_connections if ra.is_test else authority_connections
        if ra.authority_id in connections:
            for ws in connections[ra.authority_id]:
                try:
                    await ws.send_json({
                        "type": "ALERT_ACCEPTED_BY_OTHER",
                        "alert_id": alert_id,
                        "accepted_by": alert.authority_name,
                        "response_time": incident.response_time_seconds if incident else None,
                        "eta_minutes": round(alert.distance_km / 0.5, 1)  # ~30km/h avg
                    })
                except Exception:
                    pass

    # 2. Notify CCTV dashboard
    if incident and incident.node_id in cctv_connections:
        for ws in cctv_connections[incident.node_id]:
            try:
                await ws.send_json({
                    "type": "ALERT_ACCEPTED",
                    "alert_id": alert_id,
                    "authority_name": alert.authority_name,
                    "department": alert.department,
                    "response_time": incident.response_time_seconds,
                    "distance_km": alert.distance_km,
                })
            except Exception:
                pass

    route_info = None
    if auth and incident:
        route_info = {
            "origin": {"lat": auth.gps_lat, "lng": auth.gps_lng},
            "destination": {"lat": incident.gps_lat, "lng": incident.gps_lng},
            "distance_km": alert.distance_km,
            "eta_minutes": round(alert.distance_km / 0.5, 1)
        }

    logger.info(f"Alert {alert_id} ACCEPTED by {alert.authority_name} | Response time: {incident.response_time_seconds}s" if incident else f"Alert {alert_id} ACCEPTED")

    return {
        "success": True,
        "message": f"Alert accepted by {alert.authority_name}",
        "route": route_info,
        "response_time": incident.response_time_seconds if incident else None
    }

@app.post("/api/alerts/{alert_id}/decline")
async def decline_alert(alert_id: str):
    alert = active_alerts.get(alert_id)
    if not alert:
        raise HTTPException(404, "Alert not found")

    alert.status = "DECLINED"
    import database; database.save_alert(alert_id, alert.model_dump())

    incident = next((i for i in incidents if i.id == alert.incident_id), None)
    if incident:
        await escalate_alert(alert, incident, alert.is_test)

    logger.info(f"Alert {alert_id} DECLINED by {alert.authority_name} — escalating")
    return {"success": True, "message": "Alert declined — escalating to next authority"}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# REST API — TEST FEED
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@app.post("/api/test/upload")
async def upload_test_video(
    file: UploadFile = File(...),
    node_id: str = Form(...)
):
    if not file.filename:
        raise HTTPException(400, "No file provided")

    # Save uploaded file
    filename = f"test_{int(time.time())}_{file.filename}"
    filepath = UPLOADS_DIR / filename
    content = await file.read()
    async with aiofiles.open(str(filepath), 'wb') as f:
        await f.write(content)

    # Process in background
    asyncio.create_task(process_test_video(str(filepath), node_id))

    location = JAIPUR_LOCATIONS[jaipur_index % len(JAIPUR_LOCATIONS)]
    return {
        "success": True,
        "message": "Test video uploaded — processing started",
        "assigned_location": location
    }

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# MJPEG VIDEO STREAM
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
def generate_mjpeg(node_id: str):
    """Generate MJPEG stream from latest annotated frames."""
    while node_id in cctv_nodes:
        if node_id in video_frames and node_id in frame_locks:
            with frame_locks[node_id]:
                frame_data = video_frames.get(node_id)
            if frame_data:
                yield (b'--frame\r\n'
                       b'Content-Type: image/jpeg\r\n\r\n' + frame_data + b'\r\n')
        time.sleep(1 / 15)

@app.get("/video/{node_id}")
async def video_feed(node_id: str):
    if node_id not in cctv_nodes:
        raise HTTPException(404, "Node not found")
    return StreamingResponse(
        generate_mjpeg(node_id),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# OSRM ROUTE PROXY
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@app.get("/api/route/osrm")
async def osrm_route(
    origin_lat: float = Query(...),
    origin_lng: float = Query(...),
    dest_lat: float = Query(...),
    dest_lng: float = Query(...)
):
    """Proxy OSRM route request to avoid CORS issues."""
    url = (
        f"https://router.project-osrm.org/route/v1/driving/"
        f"{origin_lng},{origin_lat};{dest_lng},{dest_lat}"
        f"?overview=full&geometries=geojson&steps=true"
    )
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(url, timeout=1.5)
            return resp.json()
    except Exception as e:
        # Fallback: return straight-line estimate
        dist = haversine(origin_lat, origin_lng, dest_lat, dest_lng)
        return {
            "code": "Ok",
            "routes": [{
                "geometry": {
                    "type": "LineString",
                    "coordinates": [
                        [origin_lng, origin_lat],
                        [dest_lng, dest_lat]
                    ]
                },
                "distance": dist * 1000,
                "duration": dist / 30 * 3600,  # ~30km/h estimate
            }],
            "fallback": True
        }

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# WEBSOCKET ENDPOINTS
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@app.websocket("/ws/cctv/{node_id}")
async def ws_cctv(websocket: WebSocket, node_id: str):
    await websocket.accept()
    if node_id not in cctv_connections:
        cctv_connections[node_id] = []
    cctv_connections[node_id].append(websocket)
    logger.info(f"CCTV WebSocket connected: {node_id}")

    try:
        # Send initial state
        node = cctv_nodes.get(node_id)
        if node:
            await websocket.send_json({
                "type": "INIT",
                "node": node.model_dump(),
                "incidents": [i.model_dump() for i in incidents if i.node_id == node_id],
                "status": node.status
            })

        while True:
            data = await websocket.receive_text()
            # CCTV dashboard is read-only, but we keep connection alive
    except WebSocketDisconnect:
        if node_id in cctv_connections:
            cctv_connections[node_id].remove(websocket)
        logger.info(f"CCTV WebSocket disconnected: {node_id}")

@app.websocket("/ws/authority/{auth_id}")
async def ws_authority(websocket: WebSocket, auth_id: str):
    await websocket.accept()
    if auth_id not in authority_connections:
        authority_connections[auth_id] = []
    authority_connections[auth_id].append(websocket)
    logger.info(f"Authority WebSocket connected: {auth_id}")

    try:
        auth = authorities.get(auth_id)
        if auth:
            await websocket.send_json({
                "type": "INIT",
                "authority": auth.model_dump(),
                "pending_alerts": [
                    {
                        "alert": a.model_dump(),
                        "incident": next((i.model_dump() for i in incidents if i.id == a.incident_id), None)
                    }
                    for a in active_alerts.values()
                    if a.authority_id == auth_id and a.status == "PENDING"
                ]
            })

        while True:
            data = await websocket.receive_text()
    except WebSocketDisconnect:
        if auth_id in authority_connections:
            authority_connections[auth_id].remove(websocket)
        logger.info(f"Authority WebSocket disconnected: {auth_id}")

@app.websocket("/ws/test-authority/{auth_id}")
async def ws_test_authority(websocket: WebSocket, auth_id: str):
    await websocket.accept()
    if auth_id not in test_authority_connections:
        test_authority_connections[auth_id] = []
    test_authority_connections[auth_id].append(websocket)
    logger.info(f"Test Authority WebSocket connected: {auth_id}")

    try:
        auth = test_authorities.get(auth_id)
        if auth:
            await websocket.send_json({
                "type": "INIT",
                "authority": auth.model_dump(),
                "pending_alerts": [
                    {
                        "alert": a.model_dump(),
                        "incident": next((i.model_dump() for i in incidents if i.id == a.incident_id), None)
                    }
                    for a in active_alerts.values()
                    if a.authority_id == auth_id and a.status == "PENDING"
                ]
            })

        while True:
            data = await websocket.receive_text()
    except WebSocketDisconnect:
        if auth_id in test_authority_connections:
            test_authority_connections[auth_id].remove(websocket)
        logger.info(f"Test Authority WebSocket disconnected: {auth_id}")

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# HEALTH + STATS
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@app.get("/api/health")
async def health():
    return {
        "status": "operational",
        "version": "1.0.0",
        "cctv_nodes": len(cctv_nodes),
        "authorities": len(authorities),
        "test_authorities": len(test_authorities),
        "total_incidents": len(incidents),
        "active_alerts": sum(1 for a in active_alerts.values() if a.status == "PENDING"),
        "gemini_configured": bool(GEMINI_API_KEY and GEMINI_API_KEY != "your_gemini_api_key_here"),
        "twilio_configured": TWILIO_SID != "mock",
    }

@app.get("/api/stats/response-times")
async def response_time_stats():
    """Get response time statistics."""
    stats = {}
    for incident in incidents:
        if incident.response_time_seconds and incident.accepted_by:
            if incident.accepted_by not in stats:
                stats[incident.accepted_by] = {"times": [], "count": 0}
            stats[incident.accepted_by]["times"].append(incident.response_time_seconds)
            stats[incident.accepted_by]["count"] += 1

    result = {}
    for name, data in stats.items():
        result[name] = {
            "average_seconds": round(sum(data["times"]) / len(data["times"]), 1),
            "fastest_seconds": round(min(data["times"]), 1),
            "total_responses": data["count"]
        }
    return result

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# STARTUP
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# Handled in lifespan

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# MAIN
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host=HOST, port=PORT, reload=True)
