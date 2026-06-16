import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Shield, Camera, Building2, MapPin, Loader2, AlertTriangle, Navigation, Radio } from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_BASE || 'https://caps-platform-1.onrender.com'

const INFRA_TYPES = [
  { id: 'Road', icon: '🛣️', label: 'Road', desc: 'Highway, intersection, flyover' },
  { id: 'Railway', icon: '🚂', label: 'Railway', desc: 'Track, junction, crossing' },
  { id: 'Urban', icon: '🏙️', label: 'Urban', desc: 'City streets, public areas' },
  { id: 'Industrial', icon: '🏭', label: 'Industrial', desc: 'Factory, warehouse, plant' },
  { id: 'Others', icon: '📷', label: 'Others', desc: 'Custom monitoring zone' },
]

const DEPARTMENTS = [
  'Hospital', 'Police Station', 'Fire Brigade', 'Ambulance Service',
  'RPF', 'Disaster Response', 'Coast Guard', 'Others'
]

export default function Register() {
  const navigate = useNavigate()
  const [mode, setMode] = useState('cctv') // 'cctv' or 'authority'
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [gpsLoading, setGpsLoading] = useState(false)

  // CCTV fields
  const [nodeName, setNodeName] = useState('')
  const [operatorPhone, setOperatorPhone] = useState('')
  const [address, setAddress] = useState('')
  const [infraType, setInfraType] = useState('Road')
  const [streamUrl, setStreamUrl] = useState('0')
  const [gpsLat, setGpsLat] = useState('')
  const [gpsLng, setGpsLng] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // Authority fields
  const [fullName, setFullName] = useState('')
  const [authPhone, setAuthPhone] = useState('')
  const [authAddress, setAuthAddress] = useState('')
  const [authorityName, setAuthorityName] = useState('')
  const [department, setDepartment] = useState('Hospital')
  const [authLat, setAuthLat] = useState('')
  const [authLng, setAuthLng] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')

  const detectGPS = () => {
    setGpsLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (mode === 'cctv') {
          setGpsLat(pos.coords.latitude.toFixed(6))
          setGpsLng(pos.coords.longitude.toFixed(6))
        } else {
          setAuthLat(pos.coords.latitude.toFixed(6))
          setAuthLng(pos.coords.longitude.toFixed(6))
        }
        setGpsLoading(false)
      },
      (err) => {
        setError('GPS detection failed: ' + err.message)
        setGpsLoading(false)
      },
      { enableHighAccuracy: true }
    )
  }

  const handleRegister = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      let res
      if (mode === 'cctv') {
        res = await fetch(`${API_BASE}/api/auth/register/cctv`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            node_name: nodeName,
            operator_phone: operatorPhone,
            address,
            infra_type: infraType,
            stream_url: streamUrl,
            gps_lat: parseFloat(gpsLat) || 26.9124,
            gps_lng: parseFloat(gpsLng) || 75.7873,
            email,
            password
          })
        })
      } else {
        res = await fetch(`${API_BASE}/api/auth/register/authority`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: fullName,
            phone: authPhone,
            address: authAddress,
            authority_name: authorityName,
            department,
            gps_lat: parseFloat(authLat) || 26.9124,
            gps_lng: parseFloat(authLng) || 75.7873,
            email: authEmail,
            password: authPassword
          })
        })
      }

      const text = await res.text()
      let data
      try {
        data = JSON.parse(text)
      } catch {
        throw new Error('Backend not reachable. Make sure the backend server is running on port 8000.')
      }

      if (!res.ok) throw new Error(data.detail || 'Registration failed')

      if (mode === 'cctv') {
        navigate(`/cctv/${data.node_id}`)
      } else {
        navigate(`/authority/${data.auth_id}`)
      }
    } catch (err) {
      if (err.name === 'TypeError' && err.message.includes('fetch')) {
        setError('Cannot connect to backend. Make sure the server is running: cd backend && python main.py')
      } else {
        setError(err.message)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background Effects */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 rounded-full opacity-[0.03]"
          style={{ background: 'radial-gradient(circle, #1D9E75, transparent)' }} />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 rounded-full opacity-[0.03]"
          style={{ background: 'radial-gradient(circle, #3b82f6, transparent)' }} />
      </div>

      <div className="w-full max-w-lg relative z-10">
        {/* Logo */}
        <div className="text-center mb-6 animate-fade-in">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-3"
            style={{ background: 'linear-gradient(135deg, rgba(29,158,117,0.15), rgba(29,158,117,0.05))', border: '1px solid rgba(29,158,117,0.2)' }}>
            <Shield className="w-8 h-8 text-caps-emerald" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">
            <span className="text-caps-emerald">C.A.P.S.</span>
            <span className="text-slate-500 text-lg font-normal ml-2">Register</span>
          </h1>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 gap-2 mb-5">
          {[
            { id: 'cctv', label: 'CCTV Node', icon: Camera },
            { id: 'authority', label: 'Authority', icon: Building2 },
          ].map((m) => {
            const Icon = m.icon
            return (
              <button
                key={m.id}
                onClick={() => { setMode(m.id); setError('') }}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border transition-all duration-300 ${
                  mode === m.id
                    ? 'border-caps-emerald bg-caps-emerald/10'
                    : 'border-caps-border bg-caps-card hover:border-slate-600'
                }`}
              >
                <Icon className={`w-4 h-4 ${mode === m.id ? 'text-caps-emerald' : 'text-slate-500'}`} />
                <span className={`text-xs font-bold uppercase tracking-wider ${mode === m.id ? 'text-caps-emerald' : 'text-slate-500'}`}>
                  {m.label}
                </span>
              </button>
            )
          })}
        </div>

        {/* Registration Card */}
        <div className="card-glow p-5 animate-bounce-in">
          <form onSubmit={handleRegister} className="space-y-3.5">
            {mode === 'cctv' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Camera Node Name</label>
                    <input className="input-field" placeholder="Highway Cam A1" value={nodeName} onChange={e => setNodeName(e.target.value)} required />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Operator Phone</label>
                    <input className="input-field" type="tel" placeholder="+91 98765 43210" value={operatorPhone} onChange={e => setOperatorPhone(e.target.value)} required />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Physical Address</label>
                  <input className="input-field" placeholder="NH8 Highway, Km 42, Jaipur" value={address} onChange={e => setAddress(e.target.value)} required />
                </div>

                {/* Infrastructure Type */}
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-2">Infrastructure Type</label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {INFRA_TYPES.map(t => (
                      <button
                        type="button"
                        key={t.id}
                        onClick={() => setInfraType(t.id)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-lg border transition-all text-center ${
                          infraType === t.id
                            ? 'border-caps-emerald bg-caps-emerald/10'
                            : 'border-caps-border bg-caps-card hover:border-slate-600'
                        }`}
                      >
                        <span className="text-lg">{t.icon}</span>
                        <span className={`text-[9px] font-bold uppercase ${infraType === t.id ? 'text-caps-emerald' : 'text-slate-500'}`}>{t.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                    <Radio className="inline w-3 h-3 mr-1" />
                    RTSP Stream URL or Webcam Index
                  </label>
                  <input className="input-field font-mono text-xs" placeholder="rtsp://user:pass@192.168.1.100/stream or 0" value={streamUrl} onChange={e => setStreamUrl(e.target.value)} required />
                  <p className="text-[10px] text-slate-600 mt-1">Use "0" for USB webcam, or paste RTSP URL for IP cameras</p>
                </div>

                {/* GPS */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      <MapPin className="inline w-3 h-3 mr-1" />
                      GPS Coordinates
                    </label>
                    <button type="button" onClick={detectGPS} disabled={gpsLoading}
                      className="flex items-center gap-1 text-[10px] font-bold text-caps-emerald hover:text-caps-emerald-hover">
                      {gpsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Navigation className="w-3 h-3" />}
                      Auto-Detect
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input className="input-field font-mono text-xs" placeholder="Latitude (26.9124)" value={gpsLat} onChange={e => setGpsLat(e.target.value)} required />
                    <input className="input-field font-mono text-xs" placeholder="Longitude (75.7873)" value={gpsLng} onChange={e => setGpsLng(e.target.value)} required />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Email</label>
                    <input className="input-field" type="email" placeholder="operator@caps.io" value={email} onChange={e => setEmail(e.target.value)} required />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Password</label>
                    <input className="input-field" type="password" placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} required />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Full Name</label>
                    <input className="input-field" placeholder="Dr. Rajesh Kumar" value={fullName} onChange={e => setFullName(e.target.value)} required />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Phone Number</label>
                    <input className="input-field" type="tel" placeholder="+91 98765 43210" value={authPhone} onChange={e => setAuthPhone(e.target.value)} required />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Authority Building Address</label>
                  <input className="input-field" placeholder="SMS Hospital, JLN Marg, Jaipur" value={authAddress} onChange={e => setAuthAddress(e.target.value)} required />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Authority Name</label>
                    <input className="input-field" placeholder="SMS Hospital" value={authorityName} onChange={e => setAuthorityName(e.target.value)} required />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Department</label>
                    <select className="input-field" value={department} onChange={e => setDepartment(e.target.value)}>
                      {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                </div>

                {/* GPS */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      <MapPin className="inline w-3 h-3 mr-1" /> GPS Coordinates
                    </label>
                    <button type="button" onClick={detectGPS} disabled={gpsLoading}
                      className="flex items-center gap-1 text-[10px] font-bold text-caps-emerald hover:text-caps-emerald-hover">
                      {gpsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Navigation className="w-3 h-3" />}
                      Auto-Detect
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input className="input-field font-mono text-xs" placeholder="Latitude" value={authLat} onChange={e => setAuthLat(e.target.value)} required />
                    <input className="input-field font-mono text-xs" placeholder="Longitude" value={authLng} onChange={e => setAuthLng(e.target.value)} required />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Email</label>
                    <input className="input-field" type="email" placeholder="authority@caps.io" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">Password</label>
                    <input className="input-field" type="password" placeholder="••••••••" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required />
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {loading ? 'Registering...' : mode === 'cctv' ? 'Register CCTV Node' : 'Register Authority'}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500 mt-4">
            Already registered?{' '}
            <Link to="/login" className="text-caps-emerald hover:underline font-semibold">Sign In</Link>
          </p>
        </div>

        <p className="text-center text-[10px] text-slate-700 mt-5 font-mono tracking-wider">
          C.A.P.S. v1.0 • ANTIGRAVITY STUDIO
        </p>
      </div>
    </div>
  )
}
