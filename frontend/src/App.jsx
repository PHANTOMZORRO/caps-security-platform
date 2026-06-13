import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login'
import Register from './pages/Register'
import CCTVDashboard from './pages/CCTVDashboard'
import AuthorityDashboard from './pages/AuthorityDashboard'
import TestAuthority from './pages/TestAuthority'

export default function App() {
  return (
    <div className="min-h-screen bg-caps-dark">
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/cctv/:nodeId" element={<CCTVDashboard />} />
        <Route path="/authority/:authId" element={<AuthorityDashboard />} />
        <Route path="/test-authority/:authId" element={<TestAuthority />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}
