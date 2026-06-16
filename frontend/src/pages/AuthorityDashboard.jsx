import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  Shield, Bell, CheckCircle2, XCircle, MapPin, Clock, AlertTriangle,
  Navigation, Play, Volume2, VolumeX, LogOut, ExternalLink, Timer,
  Building2, Phone, FileVideo, Activity, ChevronDown
} from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_BASE || 'https://caps-platform-1.onrender.com'
const WS_BASE = import.meta.env.VITE_WS_BASE || 'wss://caps-platform-1.onrender.com'

const DEPARTMENTS = {
  'Hospital': '🏥',
  'Police Station': '🚔',
  'Fire Brigade': '🚒',
  'Ambulance Service': '🚑',
  'RPF': '🛤️',
  'Disaster Response': '🆘',
  'Coast Guard': '⚓',
  'Others': '🏢'
}

// ━━━ Web Audio API Alarm ━━━
class AlarmSystem {
  constructor() {
    this.ctx = null
    this.oscillators = []
    this.playing = false
  }

  init() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)()
  }

  playSiren() {
    this.init()
    this.stop()
    this.playing = true

    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = 'sawtooth'
    osc.frequency.value = 800
    gain.gain.value = 0.3

    osc.connect(gain)
    gain.connect(this.ctx.destination)
    osc.start()

    // Oscillate frequency for siren effect
    const sweep = () => {
      if (!this.playing) return
      const now = this.ctx.currentTime
      osc.frequency.setValueAtTime(800, now)
      osc.frequency.linearRampToValueAtTime(1200, now + 0.5)
      osc.frequency.linearRampToValueAtTime(800, now + 1)
      setTimeout(sweep, 1000)
    }
    sweep()

    this.oscillators.push({ osc, gain })
  }

  playChime() {
    this.init()
    this.stop()
    this.playing = true

    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 880
    gain.gain.value = 0.2

    osc.connect(gain)
    gain.connect(this.ctx.destination)
    osc.start()

    // Gentle pulsing
    const pulse = () => {
      if (!this.playing) return
      const now = this.ctx.currentTime
      gain.gain.setValueAtTime(0.2, now)
      gain.gain.linearRampToValueAtTime(0.05, now + 0.3)
      gain.gain.linearRampToValueAtTime(0.2, now + 0.6)
      setTimeout(pulse, 2000)
    }
    pulse()

    this.oscillators.push({ osc, gain })
  }

  stop() {
    this.playing = false
    this.oscillators.forEach(({ osc, gain }) => {
      try {
        gain.gain.setValueAtTime(0, this.ctx.currentTime)
        osc.stop(this.ctx.currentTime + 0.1)
      } catch (e) {}
    })
    this.oscillators = []
  }
}

const alarm = new AlarmSystem()

export default function AuthorityDashboard() {
  const { authId } = useParams()
  const navigate = useNavigate()
  const wsRef = useRef(null)

  const [authority, setAuthority] = useState(null)
  const [alerts, setAlerts] = useState([])
  const [incidents, setIncidents] = useState([])
  const [muted, setMuted] = useState(false)
  const [acceptedInfo, setAcceptedInfo] = useState(null)
  const [countdowns, setCountdowns] = useState({}) // alert_id -> seconds remaining
  const [playingClip, setPlayingClip] = useState(null)
  const [showHistory, setShowHistory] = useState(false)

  // Fetch authority info
  useEffect(() => {
    fetch(`${API_BASE}/api/authority/${authId}`)
      .then(r => r.json())
      .then(setAuthority)
      .catch(() => {})

    fetch(`${API_BASE}/api/authority/${authId}/incidents`)
      .then(r => r.json())
      .then(setIncidents)
      .catch(() => {})
  }, [authId])

  // WebSocket connection
  useEffect(() => {
    const ws = new WebSocket(`${WS_BASE}/ws/authority/${authId}`)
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
            }
            break

          case 'NEW_ALERT': {
            const alertWithIncident = { ...data.alert, incident: data.incident }
            setAlerts(prev => [alertWithIncident, ...prev])
            setIncidents(prev => [data.incident, ...prev])

            // Play alarm
            if (!muted) {
              if (data.incident.severity === 'MAJOR') alarm.playSiren()
              else alarm.playChime()
            }

            // Start countdown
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
        console.error('WS parse error:', e)
      }
    }

    return () => ws.close()
  }, [authId, muted])

  // Countdown timer
  const startCountdown = useCallback((alertId) => {
    setCountdowns(prev => ({ ...prev, [alertId]: 30 }))
    const interval = setInterval(() => {
      setCountdowns(prev => {
        const remaining = (prev[alertId] || 30) - 1
        if (remaining <= 0) {
          clearInterval(interval)
          return { ...prev, [alertId]: 0 }
        }
        return { ...prev, [alertId]: remaining }
      })
    }, 1000)
  }, [])

  const handleAccept = async (alertId) => {
    try {
      const res = await fetch(`${API_BASE}/api/alerts/${alertId}/accept`, { method: 'POST' })
      const data = await res.json()
      alarm.stop()

      // Remove from active alerts
      setAlerts(prev => prev.filter(a => a.id !== alertId))

      // Open Google Maps for directions
      if (data.route) {
        const { origin, destination } = data.route
        window.open(
          `https://www.google.com/maps/dir/?api=1&origin=${origin.lat},${origin.lng}&destination=${destination.lat},${destination.lng}&travelmode=driving`,
          '_blank'
        )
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

  const toggleMute = () => {
    setMuted(!muted)
    if (!muted) alarm.stop()
  }

  return (
    <div className="min-h-screen bg-caps-dark">
      {/* Header */}
      <header className="border-b border-caps-border bg-caps-slate/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Shield className="w-6 h-6 text-caps-emerald" />
            <span className="text-lg font-extrabold tracking-tight text-caps-emerald">C.A.P.S.</span>
            <span className="text-xs text-slate-600 font-mono hidden sm:block">AUTHORITY TERMINAL</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={toggleMute}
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
            <div className="w-12 h-12 rounded-xl bg-caps-emerald/10 border border-caps-emerald/20 flex items-center justify-center text-2xl">
              {DEPARTMENTS[authority.department] || '🏢'}
            </div>
            <div className="flex-1">
              <h2 className="text-base font-bold text-slate-200">{authority.authority_name}</h2>
              <p className="text-xs text-slate-500">{authority.department} • {authority.address}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-mono text-slate-600">{authority.phone}</p>
              <p className="text-[10px] font-mono text-slate-600">{authority.id}</p>
            </div>
          </div>
        )}

        {/* Accepted Info Banner */}
        {acceptedInfo && (
          <div className="card p-4 border-caps-emerald/30 bg-caps-emerald/5 animate-slide-in">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-caps-emerald flex-shrink-0" />
              <div>
                <p className="text-sm font-bold text-caps-emerald">
                  Accepted by {acceptedInfo.accepted_by}
                </p>
                <p className="text-xs text-slate-400">
                  ETA: {acceptedInfo.eta_minutes} mins
                  {acceptedInfo.response_time && ` • Response time: ${acceptedInfo.response_time}s`}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Active Alerts */}
        {alerts.length === 0 ? (
          <div className="card p-12 text-center animate-fade-in">
            <Bell className="w-16 h-16 text-slate-700 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-slate-500">Monitoring Active</h3>
            <p className="text-xs text-slate-600 mt-1">You'll be alerted when an incident is detected near your area</p>
            <div className="mt-4 status-secure inline-flex">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              ALL CLEAR
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {alerts.map(alert => {
              const incident = alert.incident
              const countdown = countdowns[alert.id] || 30
              const countdownPct = (countdown / 30) * 100

              return (
                <div key={alert.id} className="card border-red-500/30 overflow-hidden alert-card-enter">
                  {/* Alert Header */}
                  <div className={`px-4 py-2 flex items-center justify-between ${
                    incident?.severity === 'MAJOR'
                      ? 'bg-red-500/10 border-b border-red-500/20'
                      : 'bg-amber-500/10 border-b border-amber-500/20'
                  }`}>
                    <div className="flex items-center gap-2">
                      <AlertTriangle className={`w-4 h-4 ${incident?.severity === 'MAJOR' ? 'text-red-400' : 'text-amber-400'}`} />
                      <span className={`text-xs font-bold uppercase ${incident?.severity === 'MAJOR' ? 'text-red-400' : 'text-amber-400'}`}>
                        {incident?.severity} Alert — {incident?.confidence}% Confidence
                      </span>
                    </div>
                    {/* Countdown Timer */}
                    <div className="flex items-center gap-2">
                      <Timer className={`w-3.5 h-3.5 ${countdown < 30 ? 'text-red-400' : 'text-slate-400'}`} />
                      <span className={`text-xs font-mono font-bold ${countdown < 30 ? 'text-red-400' : 'text-slate-400'}`}>
                        {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, '0')}
                      </span>
                    </div>
                  </div>

                  {/* Countdown Progress Bar */}
                  <div className="h-1 bg-slate-800">
                    <div
                      className="h-full transition-all duration-1000"
                      style={{
                        width: `${countdownPct}%`,
                        background: countdown < 10 ? '#ef4444' : countdown < 20 ? '#f59e0b' : '#1D9E75'
                      }}
                    />
                  </div>

                  <div className="p-4 space-y-4">
                    {/* Incident Info */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-caps-dark rounded-lg p-2.5 border border-caps-border/50">
                        <p className="text-[9px] font-semibold text-slate-500 uppercase">Type</p>
                        <p className="text-xs font-mono text-sky-400 mt-0.5">{incident?.event_type}</p>
                      </div>
                      <div className="bg-caps-dark rounded-lg p-2.5 border border-caps-border/50">
                        <p className="text-[9px] font-semibold text-slate-500 uppercase">Distance</p>
                        <p className="text-xs font-mono text-caps-emerald mt-0.5">{alert.distance_km} km</p>
                      </div>
                      <div className="bg-caps-dark rounded-lg p-2.5 border border-caps-border/50">
                        <p className="text-[9px] font-semibold text-slate-500 uppercase">Location</p>
                        <p className="text-xs text-slate-300 mt-0.5 truncate">{incident?.location_name}</p>
                      </div>
                      <div className="bg-caps-dark rounded-lg p-2.5 border border-caps-border/50">
                        <p className="text-[9px] font-semibold text-slate-500 uppercase">Time</p>
                        <p className="text-xs font-mono text-slate-400 mt-0.5">{incident?.timestamp ? new Date(incident.timestamp).toLocaleTimeString() : '—'}</p>
                      </div>
                    </div>

                    {/* Reason */}
                    <p className="text-xs text-slate-400 bg-caps-dark rounded-lg p-3 border border-caps-border/50 font-mono">
                      {incident?.reason}
                    </p>

                    {/* Snapshot */}
                    {incident?.snapshot_path && (
                      <div className="rounded-xl overflow-hidden border border-caps-border">
                        <img
                          src={`${API_BASE}/api/incidents/${incident.id}/snapshot`}
                          alt="Incident snapshot"
                          className="w-full max-h-64 object-contain bg-black"
                        />
                      </div>
                    )}

                    {/* View Footage Button */}
                    {incident?.clip_path && (
                      <div>
                        <button
                          onClick={() => setPlayingClip(playingClip === incident.id ? null : incident.id)}
                          className="flex items-center gap-2 text-xs font-bold text-sky-400 hover:text-sky-300 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" />
                          {playingClip === incident.id ? 'Hide Footage' : 'View Footage (15s clip)'}
                        </button>
                        {playingClip === incident.id && (
                          <div className="mt-2 rounded-xl overflow-hidden border border-caps-border">
                            <video
                              src={`${API_BASE}/clips/${incident.clip_path}`}
                              controls
                              autoPlay
                              className="w-full max-h-64 bg-black"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex gap-3">
                      <button
                        onClick={() => handleAccept(alert.id)}
                        className="btn-primary flex-1"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        ACCEPT
                        <ExternalLink className="w-3 h-3 ml-1 opacity-50" />
                      </button>
                      <button
                        onClick={() => handleDecline(alert.id)}
                        className="btn-danger flex-1"
                      >
                        <XCircle className="w-4 h-4" />
                        DECLINE
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Incident History */}
        <div className="card p-4">
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400"
          >
            <span className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-caps-emerald" />
              Incident History ({incidents.length})
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${showHistory ? 'rotate-180' : ''}`} />
          </button>
          {showHistory && (
            <div className="mt-3 space-y-2">
              {incidents.length === 0 ? (
                <p className="text-xs text-slate-600 text-center py-4">No past incidents</p>
              ) : incidents.map(inc => (
                <div key={inc.id} className="bg-caps-dark rounded-lg p-3 border border-caps-border/50">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className={inc.severity === 'MAJOR' ? 'badge-major' : 'badge-minor'}>{inc.severity}</span>
                      <span className="text-xs text-slate-400 ml-2">{inc.event_type}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-600">{new Date(inc.timestamp).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{inc.location_name}</p>
                  {inc.accepted_by && (
                    <p className="text-[10px] text-caps-emerald mt-1">Accepted by {inc.accepted_by} • {inc.response_time_seconds}s</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* PWA Install Hint */}
        <div className="card p-4 text-center border-caps-emerald/10">
          <p className="text-xs text-slate-500">
            📱 Install as app: Open in Chrome → Menu → <strong className="text-caps-emerald">Add to Home Screen</strong>
          </p>
        </div>
      </div>
    </div>
  )
}
