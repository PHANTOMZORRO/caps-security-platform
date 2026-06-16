import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Shield, Camera, Building2, TestTube2, Eye, EyeOff, AlertTriangle, Loader2 } from 'lucide-react'

const API_BASE = import.meta.env.VITE_API_BASE || 'https://caps-platform-1.onrender.com'

const LOGIN_MODES = [
  { id: 'cctv', label: 'CCTV Operator', icon: Camera, color: 'from-emerald-500 to-teal-600', desc: 'Monitor your camera nodes' },
  { id: 'authority', label: 'Authority', icon: Building2, color: 'from-blue-500 to-indigo-600', desc: 'Emergency response terminal' },
  { id: 'test-authority', label: 'Test Authority', icon: TestTube2, color: 'from-amber-500 to-orange-600', desc: 'Demo & testing mode' },
]

const DEPARTMENTS = [
  'Hospital', 'Police Station', 'Fire Brigade', 'Ambulance Service',
  'RPF', 'Disaster Response', 'Coast Guard', 'Others'
]

export default function Login() {
  const navigate = useNavigate()
  const [mode, setMode] = useState('cctv')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // CCTV + Authority login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // Test Authority login
  const [phone, setPhone] = useState('')
  const [authorityName, setAuthorityName] = useState('')
  const [department, setDepartment] = useState('Hospital')

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      let res
      if (mode === 'test-authority') {
        res = await fetch(`${API_BASE}/api/auth/login/test-authority`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone, authority_name: authorityName, department })
        })
      } else {
        const endpoint = mode === 'cctv' ? '/api/auth/login/cctv' : '/api/auth/login/authority'
        res = await fetch(`${API_BASE}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        })
      }

      // Check if response is valid JSON
      const text = await res.text()
      let data
      try {
        data = JSON.parse(text)
      } catch {
        throw new Error('Backend not reachable. Make sure the backend server is running on port 8000.')
      }

      if (!res.ok) {
        throw new Error(data.detail || data.message || 'Login failed')
      }

      // Navigate to appropriate dashboard
      if (mode === 'test-authority') {
        navigate(`/test-authority/${data.auth_id}`)
      } else if (mode === 'cctv') {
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
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] rounded-full opacity-[0.02]"
          style={{ background: 'radial-gradient(circle, #1D9E75, transparent)' }} />
      </div>

      <div className="w-full max-w-md relative z-10">
        {/* Logo */}
        <div className="text-center mb-8 animate-fade-in">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl mb-4"
            style={{ background: 'linear-gradient(135deg, rgba(29,158,117,0.15), rgba(29,158,117,0.05))', border: '1px solid rgba(29,158,117,0.2)' }}>
            <Shield className="w-10 h-10 text-caps-emerald" />
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight">
            <span className="text-caps-emerald">C.A.P.S.</span>
          </h1>
          <p className="text-slate-500 text-sm mt-1.5">Continuous Anomaly Protection System</p>
        </div>

        {/* Mode Selector */}
        <div className="grid grid-cols-3 gap-2 mb-6">
          {LOGIN_MODES.map((m) => {
            const Icon = m.icon
            return (
              <button
                key={m.id}
                onClick={() => { setMode(m.id); setError('') }}
                className={`relative flex flex-col items-center gap-1.5 p-3 rounded-xl border transition-all duration-300 ${
                  mode === m.id
                    ? 'border-caps-emerald bg-caps-emerald/10 shadow-lg shadow-caps-emerald/10'
                    : 'border-caps-border bg-caps-card hover:border-slate-600'
                }`}
              >
                <Icon className={`w-5 h-5 ${mode === m.id ? 'text-caps-emerald' : 'text-slate-500'}`} />
                <span className={`text-[10px] font-bold uppercase tracking-wider ${mode === m.id ? 'text-caps-emerald' : 'text-slate-500'}`}>
                  {m.label}
                </span>
                {mode === m.id && (
                  <div className="absolute -bottom-px left-1/2 -translate-x-1/2 w-8 h-0.5 bg-caps-emerald rounded-full" />
                )}
              </button>
            )
          })}
        </div>

        {/* Login Card */}
        <div className="card-glow p-6 animate-bounce-in">
          {mode === 'test-authority' && (
            <div className="test-banner rounded-lg mb-4 flex items-center justify-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>TEST MODE — Demo Only</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            {mode === 'test-authority' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Mobile Number</label>
                  <input
                    type="tel"
                    className="input-field"
                    placeholder="+91 98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Authority Name</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="City General Hospital"
                    value={authorityName}
                    onChange={(e) => setAuthorityName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Department</label>
                  <select
                    className="input-field"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  >
                    {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Email Address</label>
                  <input
                    type="email"
                    className="input-field"
                    placeholder="operator@caps.system"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="input-field pr-10"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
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

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {loading ? 'Connecting...' : mode === 'test-authority' ? 'Enter Test Mode' : 'Sign In'}
            </button>
          </form>

          {mode !== 'test-authority' && (
            <p className="text-center text-xs text-slate-500 mt-4">
              Don't have an account?{' '}
              <Link to="/register" className="text-caps-emerald hover:underline font-semibold">Register</Link>
            </p>
          )}
        </div>

        {/* Footer */}
        <p className="text-center text-[10px] text-slate-700 mt-6 font-mono tracking-wider">
          C.A.P.S. v1.0 • ANTIGRAVITY STUDIO
        </p>
      </div>
    </div>
  )
}
