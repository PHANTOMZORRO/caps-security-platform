import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import {
  Shield, Bell, CheckCircle2, XCircle, MapPin, Clock, AlertTriangle,
  Navigation, Play, Volume2, VolumeX, LogOut, Timer, TestTube2,
  Building2, Phone, FileVideo, Activity, ChevronDown, Route
} from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_BASE || 'https://caps-platform-1.onrender.com'
const WS_BASE = import.meta.env.VITE_WS_BASE || 'wss://caps-platform-1.onrender.com'

// Fix Leaflet icons
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

const greenIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
})

const redIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
})

const DEPARTMENTS = {
  'Hospital': '🏥', 'Police Station': '🚔', 'Fire Brigade': '🚒',
  'Ambulance Service': '🚑', 'RPF': '🛤️', 'Disaster Response': '🆘',
  'Coast Guard': '⚓', 'Others': '🏢'
}

function MapFitter({ bounds }) {
  const map = useMap()
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 })
  }, [bounds, map])
  return null
}

// ━━━ Alarm System ━━━
class TestAlarm {
  constructor() { this.ctx = null; this.oscs = []; this.playing = false }

  init() { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)() }

  playSiren() {
    this.init(); this.stop(); this.playing = true
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = 'sawtooth'; osc.frequency.value = 800; gain.gain.value = 0.25
    osc.connect(gain); gain.connect(this.ctx.destination); osc.start()
    const sweep = () => {
      if (!this.playing) return
      const now = this.ctx.currentTime
      osc.frequency.setValueAtTime(800, now)
      osc.frequency.linearRampToValueAtTime(1200, now + 0.5)
      osc.frequency.linearRampToValueAtTime(800, now + 1)
      setTimeout(sweep, 1000)
    }
    sweep()
    this.oscs.push({ osc, gain })
  }

  playChime() {
    this.init(); this.stop(); this.playing = true
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = 'sine'; osc.frequency.value = 880; gain.gain.value = 0.15
    osc.connect(gain); gain.connect(this.ctx.destination); osc.start()
    const pulse = () => {
      if (!this.playing) return
      const now = this.ctx.currentTime
      gain.gain.setValueAtTime(0.15, now)
      gain.gain.linearRampToValueAtTime(0.03, now + 0.3)
      gain.gain.linearRampToValueAtTime(0.15, now + 0.6)
      setTimeout(pulse, 2000)
    }
    pulse()
    this.oscs.push({ osc, gain })
  }

  stop() {
    this.playing = false
    this.oscs.forEach(({ osc, gain }) => {
      try { gain.gain.setValueAtTime(0, this.ctx.currentTime); osc.stop(this.ctx.currentTime + 0.1) } catch (e) {}
    })
    this.oscs = []
  }
}

const alarm = new TestAlarm()

export default function TestAuthority() {
  const { authId } = useParams()
  const navigate = useNavigate()
  const wsRef = useRef(null)

  const [authority, setAuthority] = useState(null)
  const [alerts, setAlerts] = useState([])
  const [incidents, setIncidents] = useState([])
  const [muted, setMuted] = useState(false)
  const [acceptedInfo, setAcceptedInfo] = useState(null)
  const [countdowns, setCountdowns] = useState({})
  const [playingClip, setPlayingClip] = useState(null)
  const [showHistory, setShowHistory] = useState(false)

  // OSRM Route state
  const [routeData, setRouteData] = useState(null)
  const [routeCoords, setRouteCoords] = useState([])
  const [routeInfo, setRouteInfo] = useState(null)
  const [mapBounds, setMapBounds] = useState(null)

  useEffect(() => {
    fetch(`${API_BASE}/api/authority/${authId}`)
      .then(r => r.json())
      .then(setAuthority)
      .catch(() => {})
  }, [authId])

  // WebSocket
  useEffect(() => {
    const ws = new WebSocket(`${WS_BASE}/ws/test-authority/${authId}`)
    wsRef.current = ws

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        switch (data.type) {
          case 'INIT':
            if (data.authority) setAuthority(data.authority)
            if (data.pending_alerts) {
              const newAlerts = data.pending_alerts
                .filter(a => a.alert && a.incident)
                .map(a => ({ ...a.alert, incident: a.incident }))
              setAlerts(newAlerts)
              newAlerts.forEach(a => startCountdown(a.id))
            }
            break

          case 'NEW_ALERT': {
            const alertWithIncident = { ...data.alert, incident: data.incident }
            setAlerts(prev => [alertWithIncident, ...prev])
            setIncidents(prev => [data.incident, ...prev])
            if (!muted) {
              if (data.incident.severity === 'MAJOR') alarm.playSiren()
              else alarm.playChime()
            }
            startCountdown(data.alert.id)
            break
          }

          case 'ALERT_ACCEPTED_BY_OTHER':
            setAcceptedInfo({
              accepted_by: data.accepted_by,
              eta_minutes: data.eta_minutes,
              response_time: data.response_time
            })
            alarm.stop()
            break
        }
      } catch (e) {
        console.error('WS error:', e)
      }
    }

    return () => ws.close()
  }, [authId, muted])

  const startCountdown = useCallback((alertId) => {
    setCountdowns(prev => ({ ...prev, [alertId]: 30 }))
    const interval = setInterval(() => {
      setCountdowns(prev => {
        const remaining = (prev[alertId] || 30) - 1
        if (remaining <= 0) { clearInterval(interval); return { ...prev, [alertId]: 0 } }
        return { ...prev, [alertId]: remaining }
      })
    }, 1000)
  }, [])

  const fetchOSRMRoute = async (originLat, originLng, destLat, destLng) => {
    try {
      const res = await fetch(`${API_BASE}/api/route/osrm?origin_lat=${originLat}&origin_lng=${originLng}&dest_lat=${destLat}&dest_lng=${destLng}`)
      const data = await res.json()

      if (data.routes && data.routes.length > 0) {
        const route = data.routes[0]
        let coords = []

        if (route.geometry?.coordinates) {
          coords = route.geometry.coordinates.map(c => [c[1], c[0]]) // GeoJSON is [lng, lat]
        }

        const distKm = route.distance ? (route.distance / 1000).toFixed(1) : '—'
        const etaMins = route.duration ? Math.ceil(route.duration / 60) : '—'

        setRouteCoords(coords)
        setRouteInfo({ distance: distKm, eta: etaMins, fallback: data.fallback })
        setMapBounds(L.latLngBounds(
          [originLat, originLng],
          [destLat, destLng]
        ))
      }
    } catch (e) {
      console.error('OSRM route failed:', e)
    }
  }

  const handleAccept = async (alertId) => {
    const alert = alerts.find(a => a.id === alertId)
    try {
      const res = await fetch(`${API_BASE}/api/alerts/${alertId}/accept`, { method: 'POST' })
      const data = await res.json()
      alarm.stop()
      setAlerts(prev => prev.filter(a => a.id !== alertId))

      // Fetch OSRM route
      if (data.route && authority) {
        await fetchOSRMRoute(
          data.route.origin.lat, data.route.origin.lng,
          data.route.destination.lat, data.route.destination.lng
        )
        setRouteData({
          origin: data.route.origin,
          destination: data.route.destination,
          incidentName: alert?.incident?.location_name
        })
      }
    } catch (err) {
      console.error('Accept failed:', err)
    }
  }

  const handleDecline = async (alertId) => {
    try {
      await fetch(`${API_BASE}/api/alerts/${alertId}/decline`, { method: 'POST' })
      alarm.stop()
      setAlerts(prev => prev.filter(a => a.id !== alertId))
    } catch (err) {
      console.error('Decline failed:', err)
    }
  }

  return (
    <div className="min-h-screen bg-caps-dark">
      {/* Test Mode Banner */}
      <div className="test-banner flex items-center justify-center gap-2 py-2.5 sticky top-0 z-[60]">
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>⚠ TEST MODE — Demo Only — Isolated from Live System</span>
      </div>

      {/* Header */}
      <header className="border-b border-caps-border bg-caps-slate/80 backdrop-blur-xl sticky top-[37px] z-50">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Shield className="w-6 h-6 text-caps-emerald" />
            <span className="text-lg font-extrabold tracking-tight text-caps-emerald">C.A.P.S.</span>
            <span className="badge-test">
              <TestTube2 className="w-3 h-3" />
              TEST
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setMuted(!muted)}
              className={`p-2 rounded-lg transition-colors ${muted ? 'bg-red-500/20 text-red-400' : 'bg-caps-emerald/20 text-caps-emerald'}`}>
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button onClick={() => navigate('/')} className="p-2 rounded-lg hover:bg-slate-800 text-slate-500">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto p-4 space-y-4">
        {/* Authority Info */}
        {authority && (
          <div className="card p-4 flex items-center gap-4 animate-fade-in">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-2xl">
              {DEPARTMENTS[authority.department] || '🏢'}
            </div>
            <div className="flex-1">
              <h2 className="text-base font-bold text-slate-200">{authority.authority_name}</h2>
              <p className="text-xs text-slate-500">{authority.department} • Test Mode</p>
            </div>
          </div>
        )}

        {/* Accepted Info */}
        {acceptedInfo && (
          <div className="card p-4 border-caps-emerald/30 bg-caps-emerald/5 animate-slide-in">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-caps-emerald flex-shrink-0" />
              <div>
                <p className="text-sm font-bold text-caps-emerald">Accepted by {acceptedInfo.accepted_by}</p>
                <p className="text-xs text-slate-400">
                  ETA: {acceptedInfo.eta_minutes} mins
                  {acceptedInfo.response_time && ` • Response: ${acceptedInfo.response_time}s`}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* OSRM Route Map */}
        {routeData && routeCoords.length > 0 && (
          <div className="card p-4 animate-slide-in">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
              <Route className="w-3.5 h-3.5 text-caps-emerald" />
              Route to Incident
            </h3>

            {/* Route Stats */}
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="bg-caps-dark rounded-lg p-2.5 text-center border border-caps-border/50">
                <p className="text-[9px] text-slate-500 uppercase font-semibold">Distance</p>
                <p className="text-lg font-bold text-caps-emerald font-mono">{routeInfo?.distance} km</p>
              </div>
              <div className="bg-caps-dark rounded-lg p-2.5 text-center border border-caps-border/50">
                <p className="text-[9px] text-slate-500 uppercase font-semibold">ETA</p>
                <p className="text-lg font-bold text-sky-400 font-mono">{routeInfo?.eta} min</p>
              </div>
              <div className="bg-caps-dark rounded-lg p-2.5 text-center border border-caps-border/50">
                <p className="text-[9px] text-slate-500 uppercase font-semibold">Destination</p>
                <p className="text-[10px] font-mono text-slate-400 mt-1 truncate">{routeData.incidentName}</p>
              </div>
            </div>

            {/* Leaflet Map with Route */}
            <div className="rounded-xl overflow-hidden border border-caps-border" style={{ height: '350px' }}>
              <MapContainer
                center={[routeData.origin.lat, routeData.origin.lng]}
                zoom={13}
                style={{ height: '100%', width: '100%' }}
                zoomControl={false}
              >
                <TileLayer
                  url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                  attribution='&copy; CARTO'
                />
                <MapFitter bounds={mapBounds} />

                {/* Origin marker */}
                <Marker position={[routeData.origin.lat, routeData.origin.lng]} icon={greenIcon}>
                  <Popup><strong>Your Location</strong></Popup>
                </Marker>

                {/* Destination marker */}
                <Marker position={[routeData.destination.lat, routeData.destination.lng]} icon={redIcon}>
                  <Popup><strong>Incident: {routeData.incidentName}</strong></Popup>
                </Marker>

                {/* Route polyline */}
                <Polyline
                  positions={routeCoords}
                  pathOptions={{ color: '#1D9E75', weight: 4, opacity: 0.8, dashArray: '10, 6' }}
                />
              </MapContainer>
            </div>

            {routeInfo?.fallback && (
              <p className="text-[10px] text-amber-500 mt-2 text-center font-mono">
                ⚠ OSRM unavailable — showing straight-line estimate
              </p>
            )}
          </div>
        )}

        {/* Active Alerts */}
        {alerts.length === 0 && !routeData ? (
          <div className="card p-12 text-center animate-fade-in">
            <TestTube2 className="w-16 h-16 text-amber-700 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-slate-500">Test Mode Active</h3>
            <p className="text-xs text-slate-600 mt-1">Waiting for test alerts from CCTV Test Feed Injector</p>
            <p className="text-[10px] text-slate-700 mt-3 font-mono">
              Connect via 192.168.X.X:5173 on your phone
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {alerts.map(alert => {
              const incident = alert.incident
              const countdown = countdowns[alert.id] || 30
              const countdownPct = (countdown / 30) * 100

              return (
                <div key={alert.id} className="card border-amber-500/30 overflow-hidden alert-card-enter">
                  {/* Test Alert Header */}
                  <div className="px-4 py-2 flex items-center justify-between bg-amber-500/10 border-b border-amber-500/20">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className={`w-4 h-4 ${incident?.severity === 'MAJOR' ? 'text-red-400' : 'text-amber-400'}`} />
                      <span className={`text-xs font-bold uppercase ${incident?.severity === 'MAJOR' ? 'text-red-400' : 'text-amber-400'}`}>
                        {incident?.severity} — {incident?.confidence}%
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {/* Rank Badge */}
                      <span className="badge-test text-[10px]">
                        You are #{alert.rank} — Nearest {authority?.department} — {alert.distance_km} km
                      </span>
                      <div className="flex items-center gap-1">
                        <Timer className={`w-3.5 h-3.5 ${countdown < 30 ? 'text-red-400' : 'text-slate-400'}`} />
                        <span className={`text-xs font-mono font-bold ${countdown < 30 ? 'text-red-400' : 'text-slate-400'}`}>
                          {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, '0')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Countdown Bar */}
                  <div className="h-1 bg-slate-800">
                    <div
                      className="h-full transition-all duration-1000"
                      style={{
                        width: `${countdownPct}%`,
                        background: countdown < 10 ? '#ef4444' : countdown < 20 ? '#f59e0b' : '#1D9E75'
                      }}
                    />
                  </div>

                  <div className="p-4 space-y-3">
                    {/* Info Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { label: 'Type', value: incident?.event_type, color: 'text-sky-400' },
                        { label: 'Distance', value: `${alert.distance_km} km`, color: 'text-caps-emerald' },
                        { label: 'Location', value: incident?.location_name, color: 'text-slate-300' },
                        { label: 'Time', value: incident?.timestamp ? new Date(incident.timestamp).toLocaleTimeString() : '—', color: 'text-slate-400' },
                      ].map(info => (
                        <div key={info.label} className="bg-caps-dark rounded-lg p-2 border border-caps-border/50">
                          <p className="text-[8px] font-semibold text-slate-500 uppercase">{info.label}</p>
                          <p className={`text-[11px] font-mono ${info.color} mt-0.5 truncate`}>{info.value}</p>
                        </div>
                      ))}
                    </div>

                    <p className="text-xs text-slate-400 bg-caps-dark rounded-lg p-2.5 border border-caps-border/50 font-mono">
                      {incident?.reason}
                    </p>

                    {/* Snapshot */}
                    {incident?.snapshot_path && (
                      <div className="rounded-xl overflow-hidden border border-caps-border">
                        <img src={`${API_BASE}/api/incidents/${incident.id}/snapshot`} alt="Incident" className="w-full max-h-56 object-contain bg-black" />
                      </div>
                    )}

                    {/* Footage */}
                    {incident?.clip_path && (
                      <div>
                        <button
                          onClick={() => setPlayingClip(playingClip === incident.id ? null : incident.id)}
                          className="flex items-center gap-2 text-xs font-bold text-sky-400 hover:text-sky-300"
                        >
                          <Play className="w-3.5 h-3.5" />
                          {playingClip === incident.id ? 'Hide Footage' : 'View Footage'}
                        </button>
                        {playingClip === incident.id && (
                          <div className="mt-2 rounded-xl overflow-hidden border border-caps-border">
                            <video src={`${API_BASE}/clips/${incident.clip_path}`} controls autoPlay className="w-full max-h-56 bg-black" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex gap-3">
                      <button onClick={() => handleAccept(alert.id)} className="btn-primary flex-1">
                        <CheckCircle2 className="w-4 h-4" /> ACCEPT
                      </button>
                      <button onClick={() => handleDecline(alert.id)} className="btn-danger flex-1">
                        <XCircle className="w-4 h-4" /> DECLINE
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* History */}
        <div className="card p-4">
          <button onClick={() => setShowHistory(!showHistory)}
            className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400">
            <span className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-amber-400" />
              Test Incident History ({incidents.length})
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-180' : ''}`} />
          </button>
          {showHistory && (
            <div className="mt-3 space-y-2">
              {incidents.length === 0 ? (
                <p className="text-xs text-slate-600 text-center py-4">No test incidents yet</p>
              ) : incidents.map(inc => (
                <div key={inc.id} className="bg-caps-dark rounded-lg p-3 border border-caps-border/50">
                  <div className="flex items-center justify-between">
                    <span className={inc.severity === 'MAJOR' ? 'badge-major' : 'badge-minor'}>{inc.severity} — {inc.confidence}%</span>
                    <span className="text-[10px] font-mono text-slate-600">{new Date(inc.timestamp).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{inc.location_name}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
