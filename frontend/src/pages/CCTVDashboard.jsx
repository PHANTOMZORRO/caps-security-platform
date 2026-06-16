import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import {
  Shield, Camera, Monitor, TestTube2, Upload, MapPin, Clock, Activity,
  AlertTriangle, CheckCircle2, XCircle, FileVideo, Zap, Radio,
  ChevronRight, LogOut, Phone, Eye
} from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_BASE || 'https://caps-platform-1.onrender.com'
const WS_BASE = import.meta.env.VITE_WS_BASE || 'wss://caps-platform-1.onrender.com'

// Fix Leaflet marker icons
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

const emeraldIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
})

const redIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41]
})

function MapUpdater({ center }) {
  const map = useMap()
  useEffect(() => {
    if (center) map.flyTo(center, 15, { duration: 1.5 })
  }, [center, map])
  return null
}

export default function CCTVDashboard() {
  const { nodeId } = useParams()
  const navigate = useNavigate()
  const wsRef = useRef(null)
  const fileInputRef = useRef(null)

  const [activeTab, setActiveTab] = useState('monitor')
  const [node, setNode] = useState(null)
  const [status, setStatus] = useState('SECURE')
  const [incidents, setIncidents] = useState([])
  const [logs, setLogs] = useState([])
  const [mapCenter, setMapCenter] = useState([26.9124, 75.7873])
  const [responseStats, setResponseStats] = useState({})

  // Test tab state
  const [dragActive, setDragActive] = useState(false)
  const [testUploading, setTestUploading] = useState(false)
  const [testResult, setTestResult] = useState(null)
  const [testLocation, setTestLocation] = useState(null)
  const [testVideoUrl, setTestVideoUrl] = useState(null)

  // Fetch node info
  useEffect(() => {
    fetch(`${API_BASE}/api/cctv/${nodeId}`)
      .then(r => r.json())
      .then(data => {
        setNode(data)
        if (data.gps_lat && data.gps_lng) setMapCenter([data.gps_lat, data.gps_lng])
        setStatus(data.status || 'SECURE')
      })
      .catch(() => {})

    fetch(`${API_BASE}/api/cctv/${nodeId}/incidents`)
      .then(r => r.json())
      .then(setIncidents)
      .catch(() => {})

    fetch(`${API_BASE}/api/stats/response-times`)
      .then(r => r.json())
      .then(setResponseStats)
      .catch(() => {})
  }, [nodeId])

  // WebSocket connection
  useEffect(() => {
    const ws = new WebSocket(`${WS_BASE}/ws/cctv/${nodeId}`)
    wsRef.current = ws

    ws.onopen = () => {
      addLog('SYSTEM', 'WebSocket connected — monitoring active', 'info')
    }

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)

        switch (data.type) {
          case 'INIT':
            if (data.node) setNode(data.node)
            if (data.incidents) setIncidents(data.incidents)
            if (data.status) setStatus(data.status)
            addLog('SYSTEM', 'Initial state loaded', 'info')
            break

          case 'INCIDENT_DETECTED':
            setStatus(data.incident.severity === 'MAJOR' ? 'CRITICAL' : 'WARNING')
            setIncidents(prev => [data.incident, ...prev])
            const level = data.incident.severity === 'MAJOR' ? 'error' : 'warning'
            addLog(data.incident.severity, `${data.incident.severity} incident: ${data.incident.event_type} — ${data.incident.reason}`, level)
            if (data.incident.gps_lat) setMapCenter([data.incident.gps_lat, data.incident.gps_lng])
            break

          case 'TEST_INCIDENT_DETECTED':
            setTestResult(data.incident)
            if (data.location) setTestLocation(data.location)
            setIncidents(prev => [data.incident, ...prev])
            addLog('TEST', `Test incident: ${data.incident.severity} (${data.incident.confidence}%) at ${data.incident.location_name}`, 'warning')
            // Temporarily set to CRITICAL to show alert on CCTV admin, then revert to SECURE
            setStatus('CRITICAL')
            setTimeout(() => {
              setStatus('SECURE')
              addLog('TEST', 'Test alert resolved — reverting camera to normal (SECURE) state', 'success')
            }, 8000)
            break

          case 'DISPATCH_LOG':
            data.authorities?.forEach(a => {
              addLog('DISPATCH', `→ ${a.name} (${a.dept}) — ${a.distance}km — Rank #${a.rank}`, 'success')
            })
            break

          case 'ALERT_ACCEPTED':
            setStatus('SECURE')
            addLog('ACCEPTED', `✅ ${data.authority_name} (${data.department}) accepted — ${data.response_time}s response`, 'success')
            // Refresh stats
            fetch(`${API_BASE}/api/stats/response-times`).then(r => r.json()).then(setResponseStats).catch(() => {})
            break

          case 'STATUS_UPDATE':
            setStatus(data.status)
            break
        }
      } catch (e) {
        console.error('WS parse error:', e)
      }
    }

    ws.onclose = () => addLog('SYSTEM', 'WebSocket disconnected', 'warning')
    ws.onerror = () => addLog('SYSTEM', 'WebSocket error', 'error')

    return () => ws.close()
  }, [nodeId])

  const addLog = useCallback((tag, message, level) => {
    setLogs(prev => [{
      id: Date.now() + Math.random(),
      timestamp: new Date().toLocaleTimeString(),
      tag, message, level
    }, ...prev].slice(0, 100))
  }, [])

  // Drag & Drop handlers
  const handleDrag = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true)
    else if (e.type === 'dragleave') setDragActive(false)
  }

  const handleDrop = async (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    const files = e.dataTransfer?.files
    if (files?.[0]) await uploadTestVideo(files[0])
  }

  const handleFileSelect = async (e) => {
    if (e.target.files?.[0]) await uploadTestVideo(e.target.files[0])
  }

  const uploadTestVideo = async (file) => {
    setTestUploading(true)
    setTestResult(null)
    setTestVideoUrl(URL.createObjectURL(file))
    addLog('TEST', `Uploading test video: ${file.name}`, 'info')

    const formData = new FormData()
    formData.append('file', file)
    formData.append('node_id', nodeId)

    try {
      const res = await fetch(`${API_BASE}/api/test/upload`, { method: 'POST', body: formData })
      const data = await res.json()
      if (data.assigned_location) {
        setTestLocation(data.assigned_location)
        addLog('TEST', `Assigned location: ${data.assigned_location.name}`, 'info')
      }
      addLog('TEST', 'Video processing started — analyzing with YOLO + Gemini...', 'info')
    } catch (err) {
      addLog('TEST', `Upload failed: ${err.message}`, 'error')
    } finally {
      setTestUploading(false)
    }
  }

  const logColors = { info: 'text-sky-400', success: 'text-emerald-400', warning: 'text-amber-400', error: 'text-red-400' }
  const tagColors = { SYSTEM: 'bg-slate-700', CRITICAL: 'bg-red-900 text-red-300', MAJOR: 'bg-red-900 text-red-300', MINOR: 'bg-amber-900 text-amber-300', DISPATCH: 'bg-emerald-900 text-emerald-300', ACCEPTED: 'bg-green-900 text-green-300', TEST: 'bg-amber-900 text-amber-300' }

  return (
    <div className="min-h-screen bg-caps-dark">
      {/* Header */}
      <header className="border-b border-caps-border bg-caps-slate/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-[1600px] mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Shield className="w-6 h-6 text-caps-emerald" />
            <span className="text-lg font-extrabold tracking-tight text-caps-emerald">C.A.P.S.</span>
            <span className="text-xs text-slate-600 font-mono hidden sm:block">CCTV NODE ADMIN</span>
          </div>
          <div className="flex items-center gap-3">
            <div className={status === 'SECURE' ? 'status-secure' : 'status-critical'}>
              <span className="w-2 h-2 rounded-full" style={{ background: status === 'SECURE' ? '#34d399' : '#ef4444' }} />
              {status === 'SECURE' ? '🟢 SECURE' : '🔴 CRITICAL DISPATCH ACTIVE'}
            </div>
            <button onClick={() => navigate('/')} className="p-2 rounded-lg hover:bg-slate-800 text-slate-500">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Tab Bar */}
      <div className="border-b border-caps-border bg-caps-slate/50">
        <div className="max-w-[1600px] mx-auto px-4 flex gap-1">
          {[
            { id: 'monitor', label: 'Active CCTV Monitor', icon: Monitor },
            { id: 'test', label: 'Test Feed Injector', icon: TestTube2 },
          ].map(tab => {
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all ${
                  activeTab === tab.id
                    ? 'border-caps-emerald text-caps-emerald'
                    : 'border-transparent text-slate-500 hover:text-slate-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="max-w-[1600px] mx-auto p-4">
        {/* ━━━ TAB 1: ACTIVE CCTV MONITOR ━━━ */}
        {activeTab === 'monitor' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 animate-fade-in">
            {/* Left Column - Video + Info */}
            <div className="lg:col-span-2 space-y-4">
              {/* Live Video Feed */}
              <div className="card p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                    <Camera className="w-4 h-4 text-caps-emerald" />
                    Live CCTV Feed
                  </h2>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-[10px] font-mono text-red-400 uppercase">Live</span>
                  </div>
                </div>
                <div className="video-feed">
                  <img
                    src={`${API_BASE}/video/${nodeId}`}
                    alt="Live CCTV Feed with YOLO Detection"
                    className="w-full h-full object-contain bg-black"
                    onError={(e) => {
                      e.target.style.display = 'none'
                      e.target.parentElement.innerHTML = `<div class="flex items-center justify-center h-full text-slate-600"><div class="text-center"><svg class="w-16 h-16 mx-auto mb-3 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg><p class="text-xs font-mono">Awaiting video feed...</p><p class="text-[10px] mt-1 text-slate-700">Camera will connect when detection loop starts</p></div></div>`
                    }}
                  />
                </div>
              </div>

              {/* Camera Info Panel */}
              {node && (
                <div className="card p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                    <Activity className="w-3.5 h-3.5 text-caps-emerald" />
                    Camera Node Info
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[
                      { label: 'Node Name', value: node.node_name },
                      { label: 'Address', value: node.address },
                      { label: 'Infra Type', value: node.infra_type },
                      { label: 'Coordinates', value: `${node.gps_lat?.toFixed(4)}, ${node.gps_lng?.toFixed(4)}` },
                      { label: 'Stream', value: node.stream_url },
                      { label: 'Node ID', value: node.id },
                    ].map(info => (
                      <div key={info.label} className="bg-caps-dark rounded-lg p-2.5 border border-caps-border/50">
                        <p className="text-[9px] font-semibold text-slate-500 uppercase tracking-wider">{info.label}</p>
                        <p className="text-xs font-mono text-slate-300 mt-0.5 truncate">{info.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Incident History Table */}
              <div className="card p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                  <FileVideo className="w-3.5 h-3.5 text-caps-emerald" />
                  Incident History
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-caps-border">
                        {['Time', 'Type', 'Severity', 'Location', 'Responder', 'Response'].map(h => (
                          <th key={h} className="text-left p-2 text-[10px] font-semibold text-slate-500 uppercase tracking-wider">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {incidents.length === 0 ? (
                        <tr><td colSpan="6" className="p-6 text-center text-slate-600 text-xs">No incidents recorded</td></tr>
                      ) : incidents.map(inc => (
                        <tr key={inc.id} className="border-b border-caps-border/30 hover:bg-caps-slate/30 transition-colors">
                          <td className="p-2 font-mono text-slate-400">{new Date(inc.timestamp).toLocaleString()}</td>
                          <td className="p-2 font-mono text-sky-400">{inc.event_type}</td>
                          <td className="p-2">
                            <span className={inc.severity === 'MAJOR' ? 'badge-major' : 'badge-minor'}>
                              {inc.severity} — {inc.confidence}%
                            </span>
                          </td>
                          <td className="p-2 text-slate-400">{inc.location_name}</td>
                          <td className="p-2 text-slate-300">{inc.accepted_by || '—'}</td>
                          <td className="p-2 font-mono text-caps-emerald">{inc.response_time_seconds ? `${inc.response_time_seconds}s` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Right Column - Map + Logs + Stats */}
            <div className="space-y-4">
              {/* Leaflet Map */}
              <div className="card p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                  <MapPin className="w-3.5 h-3.5 text-caps-emerald" />
                  Location Map
                </h3>
                <div className="rounded-xl overflow-hidden border border-caps-border" style={{ height: '280px' }}>
                  <MapContainer center={mapCenter} zoom={14} style={{ height: '100%', width: '100%' }} zoomControl={false}>
                    <TileLayer
                      url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                      attribution='&copy; <a href="https://carto.com/">CARTO</a>'
                    />
                    <MapUpdater center={mapCenter} />
                    {node && (
                      <Marker position={[node.gps_lat, node.gps_lng]} icon={status === 'SECURE' ? emeraldIcon : redIcon}>
                        <Popup>
                          <div className="text-xs font-mono">
                            <strong>{node.node_name}</strong><br />
                            {node.address}<br />
                            Status: {status}
                          </div>
                        </Popup>
                      </Marker>
                    )}
                  </MapContainer>
                </div>
              </div>

              {/* Routing Logs */}
              <div className="card p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-caps-emerald" />
                  Autonomous Routing Logs
                </h3>
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                  {logs.length === 0 ? (
                    <p className="text-xs text-slate-600 text-center py-4">Waiting for events...</p>
                  ) : logs.map(log => (
                    <div key={log.id} className="log-entry">
                      <span className="text-[10px] text-slate-600 font-mono whitespace-nowrap">{log.timestamp}</span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${tagColors[log.tag] || 'bg-slate-700'}`}>{log.tag}</span>
                      <span className={`text-[11px] ${logColors[log.level]} flex-1`}>{log.message}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Response Time Tracker */}
              <div className="card p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-caps-emerald" />
                  Response Time Tracker
                </h3>
                {Object.keys(responseStats).length === 0 ? (
                  <p className="text-xs text-slate-600 text-center py-4">No response data yet</p>
                ) : (
                  <div className="space-y-2">
                    {Object.entries(responseStats).map(([name, stats]) => (
                      <div key={name} className="bg-caps-dark rounded-lg p-3 border border-caps-border/50">
                        <p className="text-xs font-semibold text-slate-300">{name}</p>
                        <div className="flex items-center gap-4 mt-1">
                          <span className="text-[10px] font-mono text-caps-emerald">Avg: {stats.average_seconds}s</span>
                          <span className="text-[10px] font-mono text-sky-400">Best: {stats.fastest_seconds}s</span>
                          <span className="text-[10px] font-mono text-slate-500">{stats.total_responses} responses</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ━━━ TAB 2: TEST FEED INJECTOR ━━━ */}
        {activeTab === 'test' && (
          <div className="animate-fade-in">
            {/* Test Mode Banner */}
            <div className="test-banner rounded-xl mb-4 py-3 flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              <span>⚠ TEST MODE — Alerts go to Testing Authority Dashboard only</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Left - Upload Zone */}
              <div className="space-y-4">
                {/* Drag & Drop Zone */}
                <div className="card p-6">
                  <div
                    className={`drop-zone ${dragActive ? 'active' : ''}`}
                    onDragEnter={handleDrag}
                    onDragLeave={handleDrag}
                    onDragOver={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/*"
                      onChange={handleFileSelect}
                      className="hidden"
                    />
                    {testUploading ? (
                      <div className="text-center">
                        <div className="w-16 h-16 rounded-full border-4 border-caps-emerald/20 border-t-caps-emerald animate-spin mx-auto mb-4" />
                        <p className="text-sm font-semibold text-caps-emerald">Processing with YOLO + Gemini...</p>
                        <p className="text-xs text-slate-500 mt-1">Analyzing frames for anomalies</p>
                      </div>
                    ) : (
                      <div className="text-center">
                        <Upload className="w-14 h-14 text-slate-600 mx-auto mb-4" />
                        <p className="text-base font-bold text-slate-300">Drop Video File Here</p>
                        <p className="text-xs text-slate-500 mt-2">or click to browse • MP4, AVI, MOV supported</p>
                        <p className="text-[10px] text-slate-600 mt-3 font-mono">System will auto-assign a Jaipur test location</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Test Video Preview */}
                {testVideoUrl && (
                  <div className="card p-4 animate-fade-in">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                      <FileVideo className="w-3.5 h-3.5 text-sky-400" />
                      Uploaded Video Feed
                    </h3>
                    <div className="rounded-xl overflow-hidden border border-caps-border bg-black">
                      <video src={testVideoUrl} autoPlay muted loop controls className="w-full h-auto max-h-[220px] object-contain" />
                    </div>
                  </div>
                )}
              </div>

              {/* Right - Results */}
              <div className="space-y-4">
                {/* Test Result */}
                {testResult && (
                  <div className="card p-4 animate-slide-in">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                      <Eye className="w-3.5 h-3.5 text-amber-400" />
                      Detection Result
                    </h3>
                    <div className="bg-caps-dark rounded-xl p-4 border border-caps-border/50">
                      <div className={`text-2xl font-extrabold mb-1 ${testResult.severity === 'MAJOR' ? 'text-red-400' : 'text-amber-400'}`}>
                        {testResult.severity} — {testResult.confidence}%
                      </div>
                      <p className="text-xs text-slate-400 font-mono">{testResult.reason}</p>
                      <div className="mt-3 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs">
                          <MapPin className="w-3 h-3 text-caps-emerald" />
                          <span className="text-slate-300">{testResult.location_name}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <Zap className="w-3 h-3 text-sky-400" />
                          <span className="text-slate-400">{testResult.event_type}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <Clock className="w-3 h-3 text-slate-500" />
                          <span className="text-slate-500">{new Date(testResult.timestamp).toLocaleString()}</span>
                        </div>
                      </div>
                      {/* Snapshot & Clip */}
                      {testResult.clip_path ? (
                        <div className="mt-3">
                          <video
                            src={`${API_BASE}/clips/${testResult.clip_path}`}
                            controls
                            autoPlay
                            loop
                            className="w-full rounded-lg border border-caps-border bg-black"
                          />
                        </div>
                      ) : testResult.snapshot_path && (
                        <div className="mt-3">
                          <img
                            src={`${API_BASE}/api/incidents/${testResult.id}/snapshot`}
                            alt="Incident snapshot"
                            className="w-full rounded-lg border border-caps-border"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Assigned Location */}
                {testLocation && (
                  <div className="card p-4 animate-fade-in">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-amber-400" />
                      Assigned Test Location
                    </h3>
                    <div className="bg-caps-dark rounded-lg p-3 border border-amber-500/20">
                      <p className="text-sm font-semibold text-amber-300">{testLocation.name}</p>
                      <p className="text-[10px] font-mono text-slate-500 mt-1">
                        [{testLocation.coords?.[0]?.toFixed(4)}, {testLocation.coords?.[1]?.toFixed(4)}]
                      </p>
                    </div>
                  </div>
                )}

                {/* Test Logs */}
                <div className="card p-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                    <Radio className="w-3.5 h-3.5 text-amber-400" />
                    Test Activity Log
                  </h3>
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {logs.filter(l => l.tag === 'TEST' || l.tag === 'DISPATCH').length === 0 ? (
                      <p className="text-xs text-slate-600 text-center py-4">Drop a video to start testing...</p>
                    ) : logs.filter(l => l.tag === 'TEST' || l.tag === 'DISPATCH').map(log => (
                      <div key={log.id} className="log-entry">
                        <span className="text-[10px] text-slate-600 font-mono whitespace-nowrap">{log.timestamp}</span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${tagColors[log.tag]}`}>{log.tag}</span>
                        <span className={`text-[11px] ${logColors[log.level]} flex-1`}>{log.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
