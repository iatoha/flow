import { useState, useEffect, useRef, useCallback } from 'react'

// ── API helper ─────────────────────────────────────────────────────────────────
const API_BASE = '/api'
const api = {
  async req(method, path, body) {
    const token = localStorage.getItem('pf_token')
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    }
    const res = await fetch(API_BASE + path, opts)
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || 'Request failed')
    return data
  },
  get: (p) => api.req('GET', p),
  post: (p, b) => api.req('POST', p, b),
  put: (p, b) => api.req('PUT', p, b),
  patch: (p, b) => api.req('PATCH', p, b),
  delete: (p) => api.req('DELETE', p),
}

// ── Helpers ────────────────────────────────────────────────────────────────────
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'
const relTime = (d) => {
  if (!d) return ''
  const diff = (Date.now() - new Date(d)) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago'
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago'
  return Math.floor(diff / 86400) + 'd ago'
}
const initials = (name = '') => name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
const statusColor = { approved: 'var(--success)', pending: 'var(--warning)', rejected: 'var(--danger)' }

function Avatar({ name, color, size = 36 }) {
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: color || 'linear-gradient(135deg,#6366f1,#8b5cf6)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: size * 0.38, flexShrink: 0 }}>
      {initials(name)}
    </div>
  )
}

function Badge({ status }) {
  return <span className={`badge badge-${status}`}>{status}</span>
}

function Spinner() {
  return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><div className="spinner" /></div>
}

function Modal({ title, onClose, children }) {
  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal fade-in">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h3 style={{ fontWeight: 700 }}>{title}</h3>
          <button className="btn btn-secondary" onClick={onClose} style={{ padding: '6px 10px' }}><i className="fas fa-times" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ── Main App ───────────────────────────────────────────────────────────────────
export default function App() {
  const [user, setUser]         = useState(null)
  const [token, setToken]       = useState(localStorage.getItem('pf_token'))
  const [view, setView]         = useState('dashboard')
  const [theme, setTheme]       = useState(localStorage.getItem('pf_theme') || 'light')
  const [loading, setLoading]   = useState(true)
  const [projects, setProjects] = useState([])
  const [notifications, setNotifications] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [modal, setModal]       = useState(null)
  const [activeProject, setActiveProject] = useState(null)
  const [toast, setToast]       = useState(null)

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }, [])

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('pf_theme', theme)
  }, [theme])

  // Boot
  useEffect(() => {
    if (!token) { setLoading(false); return }
    api.get('/auth/me')
      .then(u => { setUser(u); loadProjects(); loadNotifications() })
      .catch(() => { localStorage.removeItem('pf_token'); setToken(null) })
      .finally(() => setLoading(false))
  }, [token])

  const loadProjects = async () => {
    try { const data = await api.get('/projects'); setProjects(data) } catch {}
  }
  const loadNotifications = async () => {
    try { const data = await api.get('/notifications'); setNotifications(data) } catch {}
  }
  const loadAnalytics = async () => {
    try { const data = await api.get('/analytics'); setAnalytics(data) } catch {}
  }

  const unreadCount = notifications.filter(n => !n.is_read).length

  const logout = () => {
    localStorage.removeItem('pf_token')
    setToken(null); setUser(null); setProjects([]); setNotifications([])
  }

  const handleLogin = async (email, password) => {
    const data = await api.post('/auth/login', { email, password })
    localStorage.setItem('pf_token', data.token)
    setToken(data.token); setUser(data.user)
    await loadProjects(); await loadNotifications()
  }

  const handleRegister = async (name, email, password, role, department) => {
    const data = await api.post('/auth/register', { name, email, password, role, department })
    localStorage.setItem('pf_token', data.token)
    setToken(data.token); setUser(data.user)
    await loadProjects(); await loadNotifications()
  }

  const navigate = (v, project = null) => {
    setView(v)
    if (project) setActiveProject(project)
    if (v === 'analytics') loadAnalytics()
  }

  if (loading) return <Spinner />

  if (!token || !user) {
    return <AuthPage onLogin={handleLogin} onRegister={handleRegister} />
  }

  return (
    <>
      <Sidebar user={user} view={view} navigate={navigate} unreadCount={unreadCount}
        onTheme={() => setTheme(t => t === 'dark' ? 'light' : 'dark')} theme={theme} onLogout={logout} />
      <main className="main-content fade-in">
        {view === 'dashboard'     && <Dashboard user={user} projects={projects} navigate={navigate} analytics={analytics} onLoad={loadAnalytics} />}
        {view === 'projects'      && <ProjectsView user={user} projects={projects} onRefresh={loadProjects} setModal={setModal} navigate={navigate} showToast={showToast} />}
        {view === 'project-detail'&& <ProjectDetail user={user} project={activeProject} setModal={setModal} showToast={showToast} navigate={navigate} />}
        {view === 'monitoring'    && <MonitoringView user={user} />}
        {view === 'analytics'     && <AnalyticsView analytics={analytics} onLoad={loadAnalytics} />}
        {view === 'notifications' && <NotificationsView notifications={notifications} onRefresh={loadNotifications} />}
        {view === 'students'      && <StudentsView user={user} navigate={navigate} />}
        {view === 'profile'       && <ProfileView user={user} setUser={setUser} showToast={showToast} />}
        {view === 'search'        && <SearchView navigate={navigate} user={user} />}
      </main>
      {modal && <ModalHost modal={modal} setModal={setModal} user={user} projects={projects}
        onRefresh={loadProjects} showToast={showToast} />}
      {toast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, background: toast.type === 'error' ? 'var(--danger)' : 'var(--success)', color: 'white', padding: '12px 20px', borderRadius: 10, fontWeight: 600, zIndex: 9999, boxShadow: '0 4px 20px rgba(0,0,0,0.2)', animation: 'fadeIn 0.3s' }}>
          <i className={`fas fa-${toast.type === 'error' ? 'exclamation-circle' : 'check-circle'} mr-2`} /> {toast.msg}
        </div>
      )}
    </>
  )
}

// ── Auth Page ──────────────────────────────────────────────────────────────────
function AuthPage({ onLogin, onRegister }) {
  const [tab, setTab]   = useState('login')
  const [err, setErr]   = useState('')
  const [busy, setBusy] = useState(false)

  const handleLogin = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const email = e.target.email.value, password = e.target.password.value
      await onLogin(email, password)
    } catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }
  const handleRegister = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const { name, email, password, role, department } = Object.fromEntries(new FormData(e.target))
      await onRegister(name, email, password, role, department)
    } catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }

  return (
    <div className="auth-page">
      <div className="auth-card fade-in">
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div style={{ width: 40, height: 40, background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <i className="fas fa-rocket" style={{ color: 'white', fontSize: 18 }} />
            </div>
            <span style={{ fontSize: 22, fontWeight: 800, color: '#1e293b' }}>ProjectFlow</span>
          </div>
          <p style={{ color: '#64748b', fontSize: 14 }}>Student Project Monitoring System</p>
        </div>
        <div style={{ display: 'flex', borderRadius: 10, background: '#f1f5f9', padding: 4, marginBottom: 24 }}>
          {['login', 'register'].map(t => (
            <button key={t} className="btn" onClick={() => { setTab(t); setErr('') }}
              style={{ flex: 1, borderRadius: 8, background: tab === t ? 'white' : 'transparent', boxShadow: tab === t ? '0 1px 4px rgba(0,0,0,0.1)' : 'none' }}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        {err && <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: 8, marginBottom: 16, fontSize: 14 }}>{err}</div>}

        {tab === 'login' ? (
          <form onSubmit={handleLogin}>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Email</label>
              <input name="email" type="email" placeholder="you@example.com" required />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Password</label>
              <input name="password" type="password" placeholder="••••••••" required />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 12 }} disabled={busy}>
              {busy ? <><i className="fas fa-spinner fa-spin" /> Signing in...</> : <><i className="fas fa-sign-in-alt" /> Sign In</>}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister}>
            {[['name','text','Full Name','John Doe'],['email','email','Email','you@example.com'],['department','text','Department','Computer Science']].map(([n,t,l,p]) => (
              <div key={n} style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{l}</label>
                <input name={n} type={t} placeholder={p} required={n !== 'department'} />
              </div>
            ))}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Role</label>
              <select name="role" defaultValue="student">
                <option value="student">Student</option>
                <option value="teacher">Teacher</option>
              </select>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Password</label>
              <input name="password" type="password" placeholder="Min 6 characters" required minLength={6} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 12 }} disabled={busy}>
              {busy ? <><i className="fas fa-spinner fa-spin" /> Creating...</> : <><i className="fas fa-user-plus" /> Create Account</>}
            </button>
          </form>
        )}

        <div style={{ marginTop: 20, padding: 16, background: '#f8fafc', borderRadius: 10, fontSize: 13, color: '#64748b' }}>
          <strong>Demo Accounts:</strong><br />
          🎓 Teacher: teacher@demo.com / password123<br />
          👨‍🎓 Student: alice@demo.com / password123<br />
          👨‍🎓 Student: charlie@demo.com / password123
        </div>
      </div>
    </div>
  )
}

// ── Sidebar ────────────────────────────────────────────────────────────────────
function Sidebar({ user, view, navigate, unreadCount, onTheme, theme, onLogout }) {
  const isTeacher = ['teacher', 'admin'].includes(user?.role)
  const links = [
    { id: 'dashboard', icon: 'fa-home', label: 'Dashboard' },
    { id: 'projects',  icon: 'fa-folder', label: isTeacher ? 'All Projects' : 'My Projects' },
    ...(isTeacher ? [
      { id: 'monitoring', icon: 'fa-chart-line', label: 'Monitoring' },
      { id: 'students',   icon: 'fa-users', label: 'Students' },
      { id: 'analytics',  icon: 'fa-chart-pie', label: 'Analytics' },
    ] : []),
    { id: 'notifications', icon: 'fa-bell', label: 'Notifications', badge: unreadCount },
    { id: 'search',  icon: 'fa-search', label: 'Search' },
    { id: 'profile', icon: 'fa-user',   label: 'Profile' },
  ]

  return (
    <nav className="sidebar">
      <div style={{ padding: '24px 20px 16px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 36, height: 36, background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <i className="fas fa-rocket" style={{ color: 'white' }} />
          </div>
          <div>
            <div style={{ color: 'white', fontWeight: 700, fontSize: 15 }}>ProjectFlow</div>
            <div style={{ color: '#64748b', fontSize: 11 }}>{user?.role}</div>
          </div>
        </div>
      </div>
      <div style={{ padding: '12px 0' }}>
        {links.map(l => (
          <div key={l.id} className={`sidebar-link ${view === l.id ? 'active' : ''}`} onClick={() => navigate(l.id)}>
            <i className={`fas ${l.icon}`} style={{ width: 18, textAlign: 'center' }} />
            <span>{l.label}</span>
            {l.badge > 0 && <span style={{ marginLeft: 'auto', background: 'var(--danger)', color: 'white', borderRadius: 10, padding: '2px 7px', fontSize: 11, fontWeight: 700 }}>{l.badge}</span>}
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, borderTop: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Avatar name={user?.name} color={user?.avatar_color} size={32} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ color: 'white', fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.name}</div>
            <div style={{ color: '#64748b', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user?.email}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" onClick={onTheme} style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}>
            <i className={`fas fa-${theme === 'dark' ? 'sun' : 'moon'}`} />
          </button>
          <button className="btn btn-danger" onClick={onLogout} style={{ flex: 1, justifyContent: 'center', fontSize: 12 }}>
            <i className="fas fa-sign-out-alt" />
          </button>
        </div>
      </div>
    </nav>
  )
}

// ── Dashboard ──────────────────────────────────────────────────────────────────
function Dashboard({ user, projects, navigate, analytics, onLoad }) {
  const isTeacher = ['teacher', 'admin'].includes(user?.role)
  useEffect(() => { if (isTeacher) onLoad() }, [])

  const stats = isTeacher ? [
    { label: 'Total Projects', value: analytics?.stats?.totalProjects || projects.length, icon: 'fa-folder', color: '#6366f1' },
    { label: 'Approved',       value: analytics?.stats?.approvedProjects || projects.filter(p => p.status === 'approved').length, icon: 'fa-check-circle', color: '#10b981' },
    { label: 'Pending Review', value: analytics?.stats?.pendingProjects || projects.filter(p => p.status === 'pending').length, icon: 'fa-clock', color: '#f59e0b' },
    { label: 'Students',       value: analytics?.stats?.totalStudents || 0, icon: 'fa-users', color: '#8b5cf6' },
  ] : [
    { label: 'My Projects',    value: projects.length, icon: 'fa-folder', color: '#6366f1' },
    { label: 'Approved',       value: projects.filter(p => p.status === 'approved').length, icon: 'fa-check-circle', color: '#10b981' },
    { label: 'Pending',        value: projects.filter(p => p.status === 'pending').length, icon: 'fa-clock', color: '#f59e0b' },
    { label: 'Avg Progress',   value: projects.length ? Math.round(projects.reduce((s, p) => s + (p.completion_percentage || 0), 0) / projects.length) + '%' : '0%', icon: 'fa-chart-line', color: '#8b5cf6' },
  ]

  return (
    <div>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800 }}>Welcome back, {user?.name?.split(' ')[0]} 👋</h1>
        <p style={{ color: 'var(--sub)', marginTop: 4 }}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 16, marginBottom: 28 }}>
        {stats.map(s => (
          <div key={s.label} className="stat-card">
            <div className="stat-icon" style={{ background: s.color + '20' }}><i className={`fas ${s.icon}`} style={{ color: s.color }} /></div>
            <div><div style={{ fontSize: 28, fontWeight: 800 }}>{s.value}</div><div style={{ color: 'var(--sub)', fontSize: 13 }}>{s.label}</div></div>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>{isTeacher ? 'Recent Projects' : 'My Projects'}</h3>
          {projects.slice(0, 4).map(p => (
            <div key={p._id || p.id} onClick={() => navigate('project-detail', p)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{p.title}</div>
                <div style={{ color: 'var(--sub)', fontSize: 12 }}>{p.owner_name || user?.name}</div>
              </div>
              <Badge status={p.status} />
            </div>
          ))}
          {projects.length === 0 && <div className="empty-state" style={{ padding: '20px 0' }}><i className="fas fa-folder-open" /><p>No projects yet</p></div>}
        </div>
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>Quick Actions</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button className="btn btn-primary" style={{ justifyContent: 'flex-start' }} onClick={() => navigate('projects')}><i className="fas fa-folder" /> {isTeacher ? 'View All Projects' : 'My Projects'}</button>
            {!isTeacher && <button className="btn btn-outline" style={{ justifyContent: 'flex-start' }} onClick={() => navigate('projects')}><i className="fas fa-plus" /> Submit New Project</button>}
            {isTeacher && <button className="btn btn-outline" style={{ justifyContent: 'flex-start' }} onClick={() => navigate('analytics')}><i className="fas fa-chart-pie" /> View Analytics</button>}
            <button className="btn btn-secondary" style={{ justifyContent: 'flex-start' }} onClick={() => navigate('notifications')}><i className="fas fa-bell" /> Notifications</button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Projects View ──────────────────────────────────────────────────────────────
function ProjectsView({ user, projects, onRefresh, setModal, navigate, showToast }) {
  const [filter, setFilter] = useState('all')
  const isTeacher = ['teacher', 'admin'].includes(user?.role)
  const filtered = filter === 'all' ? projects : projects.filter(p => p.status === filter)

  const handleDelete = async (p) => {
    if (!confirm(`Delete "${p.title}"?`)) return
    try {
      await api.delete(`/projects/${p._id || p.id}`)
      showToast('Project deleted'); onRefresh()
    } catch (e) { showToast(e.message, 'error') }
  }

  const handleBulkApprove = async () => {
    const pending = projects.filter(p => p.status === 'pending').map(p => p._id || p.id)
    if (!pending.length) return showToast('No pending projects', 'error')
    try {
      await api.post('/projects/bulk-approve', { ids: pending })
      showToast(`${pending.length} projects approved`); onRefresh()
    } catch (e) { showToast(e.message, 'error') }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ fontWeight: 800, fontSize: 22 }}>{isTeacher ? 'All Projects' : 'My Projects'}</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {isTeacher && <button className="btn btn-success" onClick={handleBulkApprove}><i className="fas fa-check-double" /> Bulk Approve</button>}
          {!isTeacher && <button className="btn btn-primary" onClick={() => setModal({ type: 'submit-project', onDone: onRefresh })}><i className="fas fa-plus" /> New Project</button>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {['all', 'pending', 'approved', 'rejected'].map(f => (
          <button key={f} className={`btn ${filter === f ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter(f)} style={{ textTransform: 'capitalize' }}>
            {f} {f === 'all' ? `(${projects.length})` : `(${projects.filter(p => p.status === f).length})`}
          </button>
        ))}
      </div>
      {filtered.length === 0
        ? <div className="empty-state"><i className="fas fa-folder-open" /><p>No projects found</p></div>
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))', gap: 16 }}>
            {filtered.map(p => <ProjectCard key={p._id || p.id} project={p} user={user} navigate={navigate} setModal={setModal} onRefresh={onRefresh} onDelete={handleDelete} showToast={showToast} />)}
          </div>
      }
    </div>
  )
}

function ProjectCard({ project: p, user, navigate, setModal, onRefresh, onDelete, showToast }) {
  const isTeacher = ['teacher', 'admin'].includes(user?.role)
  const isOwner = (p.owner_id || p.owner) === (user._id || user.id)
  const now = new Date(), due = new Date(p.expected_completion)
  const daysLeft = Math.ceil((due - now) / 86400000)
  const isOverdue = daysLeft < 0, isUrgent = daysLeft >= 0 && daysLeft <= 7

  return (
    <div className="card" style={{ cursor: 'pointer' }} onClick={() => navigate('project-detail', p)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h4 style={{ fontWeight: 700, marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</h4>
          <div style={{ color: 'var(--sub)', fontSize: 12 }}>{p.owner_name || user?.name}</div>
        </div>
        <Badge status={p.status} />
      </div>
      <p style={{ color: 'var(--sub)', fontSize: 13, marginBottom: 12, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.description}</p>
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
          <span style={{ color: 'var(--sub)' }}>Progress</span>
          <span style={{ fontWeight: 600 }}>{p.completion_percentage || 0}%</span>
        </div>
        <div className="progress-bar"><div className="progress-fill" style={{ width: `${p.completion_percentage || 0}%` }} /></div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
        {(p.tech_stack || []).slice(0, 3).map(t => <span key={t} className="tag">{t}</span>)}
        {(p.tech_stack || []).length > 3 && <span className="tag">+{p.tech_stack.length - 3}</span>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {(isOverdue || isUrgent) && (
            <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 10, fontWeight: 700, background: isOverdue ? '#fee2e2' : '#fef3c7', color: isOverdue ? '#991b1b' : '#92400e' }}>
              <i className={`fas fa-${isOverdue ? 'exclamation-circle' : 'clock'}`} style={{ marginRight: 4 }} />
              {isOverdue ? 'Overdue' : `${daysLeft}d left`}
            </span>
          )}
          <span style={{ color: 'var(--sub)', fontSize: 11 }}>{fmtDate(p.expected_completion)}</span>
        </div>
        <div style={{ display: 'flex', gap: 6 }} onClick={e => e.stopPropagation()}>
          {(isOwner || isTeacher) && (
            <button className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => setModal({ type: 'edit-project', project: p, onDone: onRefresh })}>
              <i className="fas fa-edit" />
            </button>
          )}
          {(isOwner || isTeacher) && (
            <button className="btn btn-danger" style={{ padding: '4px 10px', fontSize: 12 }} onClick={() => onDelete(p)}>
              <i className="fas fa-trash" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Project Detail ─────────────────────────────────────────────────────────────
function ProjectDetail({ user, project, setModal, showToast, navigate }) {
  const [tab, setTab] = useState('updates')
  const [updates, setUpdates] = useState([])
  const [tasks, setTasks]     = useState([])
  const [loading, setLoading] = useState(true)
  const isTeacher = ['teacher', 'admin'].includes(user?.role)
  const pid = project?._id || project?.id

  useEffect(() => { loadData() }, [pid])

  const loadData = async () => {
    setLoading(true)
    try {
      const [u, t] = await Promise.all([api.get(`/updates/project/${pid}`), api.get(`/tasks/project/${pid}`)])
      setUpdates(u); setTasks(t)
    } catch {} finally { setLoading(false) }
  }

  const reviewProject = async (status, reason) => {
    try {
      await api.patch(`/projects/${pid}/status`, { status, rejection_reason: reason })
      showToast(`Project ${status}`)
      navigate('projects')
    } catch (e) { showToast(e.message, 'error') }
  }

  if (!project) return null

  return (
    <div>
      <button className="btn btn-secondary" style={{ marginBottom: 20 }} onClick={() => navigate('projects')}>
        <i className="fas fa-arrow-left" /> Back
      </button>
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 8 }}>{project.title}</h2>
            <p style={{ color: 'var(--sub)', marginBottom: 12 }}>{project.description}</p>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'var(--sub)' }}>
              <span><i className="fas fa-user" style={{ marginRight: 4 }} />{project.owner_name}</span>
              <span><i className="fas fa-building" style={{ marginRight: 4 }} />{project.department}</span>
              <span><i className="fas fa-calendar" style={{ marginRight: 4 }} />Due: {fmtDate(project.expected_completion)}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Badge status={project.status} />
            {isTeacher && project.status === 'pending' && (
              <>
                <button className="btn btn-success" onClick={() => reviewProject('approved', '')}><i className="fas fa-check" /> Approve</button>
                <button className="btn btn-danger" onClick={() => { const r = prompt('Rejection reason:'); if (r) reviewProject('rejected', r) }}><i className="fas fa-times" /> Reject</button>
              </>
            )}
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span style={{ color: 'var(--sub)' }}>Overall Progress</span>
            <span style={{ fontWeight: 700 }}>{project.completion_percentage || 0}%</span>
          </div>
          <div className="progress-bar"><div className="progress-fill" style={{ width: `${project.completion_percentage || 0}%` }} /></div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {['updates', 'tasks', 'timeline'].map(t => (
          <button key={t} className={`btn ${tab === t ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(t)} style={{ textTransform: 'capitalize' }}>{t}</button>
        ))}
      </div>
      {loading ? <Spinner /> : (
        <>
          {tab === 'updates' && (
            <div>
              {!isTeacher && (
                <button className="btn btn-primary" style={{ marginBottom: 16 }} onClick={() => setModal({ type: 'post-update', projectId: pid, onDone: loadData })}>
                  <i className="fas fa-plus" /> Post Update
                </button>
              )}
              {updates.length === 0
                ? <div className="empty-state"><i className="fas fa-file-alt" /><p>No updates yet</p></div>
                : updates.map(u => <UpdateCard key={u._id || u.id} update={u} user={user} onRefresh={loadData} showToast={showToast} />)
              }
            </div>
          )}
          {tab === 'tasks' && (
            <div>
              <button className="btn btn-primary" style={{ marginBottom: 16 }} onClick={() => setModal({ type: 'add-task', projectId: pid, onDone: loadData })}>
                <i className="fas fa-plus" /> Add Task
              </button>
              {tasks.length === 0
                ? <div className="empty-state"><i className="fas fa-tasks" /><p>No tasks yet</p></div>
                : <div style={{ display: 'grid', gap: 10 }}>
                    {tasks.map(t => <TaskCard key={t._id || t.id} task={t} onRefresh={loadData} showToast={showToast} />)}
                  </div>
              }
            </div>
          )}
          {tab === 'timeline' && (
            <div className="card">
              <h3 style={{ fontWeight: 700, marginBottom: 20 }}>Progress Timeline</h3>
              {updates.length === 0
                ? <div className="empty-state"><i className="fas fa-stream" /><p>No timeline data</p></div>
                : [...updates].reverse().map((u, i) => (
                    <div key={u._id || u.id} className="timeline-item">
                      <div className="timeline-dot" />
                      <div style={{ fontSize: 12, color: 'var(--sub)', marginBottom: 4 }}>{fmtDate(u.createdAt)}</div>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>{u.author_name}</div>
                      <p style={{ fontSize: 13, color: 'var(--sub)' }}>{u.message}</p>
                      <div style={{ marginTop: 8 }}>
                        <div className="progress-bar" style={{ width: 120 }}><div className="progress-fill" style={{ width: `${u.progress_percentage}%` }} /></div>
                        <span style={{ fontSize: 12, color: 'var(--sub)' }}>{u.progress_percentage}%</span>
                      </div>
                    </div>
                  ))
              }
            </div>
          )}
        </>
      )}
    </div>
  )
}

function UpdateCard({ update: u, user, onRefresh, showToast }) {
  const [comments, setComments] = useState([])
  const [showComments, setShowComments] = useState(false)
  const [commentText, setCommentText] = useState('')
  const moodEmoji = { excited: '🚀', happy: '😊', neutral: '😐', tired: '😴', stressed: '😰' }

  const loadComments = async () => {
    try { const data = await api.get(`/updates/${u._id || u.id}/comments`); setComments(data) } catch {}
  }
  const toggleComments = async () => {
    if (!showComments) await loadComments()
    setShowComments(s => !s)
  }
  const addComment = async (e) => {
    e.preventDefault(); if (!commentText.trim()) return
    try {
      await api.post(`/updates/${u._id || u.id}/comments`, { message: commentText })
      setCommentText(''); await loadComments()
    } catch (ex) { showToast(ex.message, 'error') }
  }

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar name={u.author_name} size={32} />
          <div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>{u.author_name}</div>
            <div style={{ color: 'var(--sub)', fontSize: 11 }}>{relTime(u.createdAt)}</div>
          </div>
        </div>
        <span style={{ fontSize: 18 }}>{moodEmoji[u.mood] || '😐'}</span>
      </div>
      <p style={{ fontSize: 14, marginBottom: 10 }}>{u.message}</p>
      {(u.tasks_completed || []).length > 0 && (
        <div style={{ marginBottom: 10 }}>
          {u.tasks_completed.map((t, i) => <span key={i} className="tag"><i className="fas fa-check" style={{ marginRight: 4, color: 'var(--success)' }} />{t}</span>)}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="progress-bar" style={{ width: 120 }}><div className="progress-fill" style={{ width: `${u.progress_percentage}%` }} /></div>
        <button className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 10px' }} onClick={toggleComments}>
          <i className="fas fa-comment" /> {showComments ? 'Hide' : 'Comments'}
        </button>
      </div>
      {showComments && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          {comments.map(c => (
            <div key={c._id || c.id} style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <Avatar name={c.author_name} size={28} />
              <div style={{ background: 'var(--bg)', borderRadius: 8, padding: '8px 12px', flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 12 }}>{c.author_name}</div>
                <div style={{ fontSize: 13 }}>{c.message}</div>
              </div>
            </div>
          ))}
          <form onSubmit={addComment} style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <input value={commentText} onChange={e => setCommentText(e.target.value)} placeholder="Add a comment..." style={{ flex: 1 }} />
            <button type="submit" className="btn btn-primary" style={{ padding: '8px 14px' }}><i className="fas fa-paper-plane" /></button>
          </form>
        </div>
      )}
    </div>
  )
}

function TaskCard({ task: t, onRefresh, showToast }) {
  const cycleStatus = async () => {
    const next = { todo: 'in_progress', in_progress: 'completed', completed: 'todo' }
    try { await api.patch(`/tasks/${t._id || t.id}`, { status: next[t.status] }); onRefresh() }
    catch (ex) { showToast(ex.message, 'error') }
  }
  const deleteTask = async () => {
    try { await api.delete(`/tasks/${t._id || t.id}`); onRefresh() }
    catch (ex) { showToast(ex.message, 'error') }
  }
  const statusColor = { todo: '#94a3b8', in_progress: '#f59e0b', completed: '#10b981' }

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
      <button onClick={cycleStatus} style={{ width: 20, height: 20, borderRadius: '50%', border: `2px solid ${statusColor[t.status]}`, background: t.status === 'completed' ? statusColor.completed : 'transparent', cursor: 'pointer', flexShrink: 0 }}>
        {t.status === 'completed' && <i className="fas fa-check" style={{ fontSize: 10, color: 'white' }} />}
      </button>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: 14, textDecoration: t.status === 'completed' ? 'line-through' : 'none', color: t.status === 'completed' ? 'var(--sub)' : 'var(--text)' }}>{t.title}</div>
        <div style={{ fontSize: 11, color: 'var(--sub)' }}>{t.assignee_name} · <span className={`priority-${t.priority}`}>{t.priority}</span> {t.due_date && '· Due ' + fmtDate(t.due_date)}</div>
      </div>
      <button className="btn btn-danger" style={{ padding: '4px 8px', fontSize: 12 }} onClick={deleteTask}><i className="fas fa-trash" /></button>
    </div>
  )
}

// ── Monitoring ─────────────────────────────────────────────────────────────────
function MonitoringView({ user }) {
  const [updates, setUpdates] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/updates').then(setUpdates).catch(() => {}).finally(() => setLoading(false))
  }, [])

  if (loading) return <Spinner />
  return (
    <div>
      <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 24 }}>Student Updates Monitoring</h2>
      {updates.length === 0
        ? <div className="empty-state"><i className="fas fa-stream" /><p>No updates yet</p></div>
        : updates.map(u => (
            <div key={u._id || u.id} className="card" style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <Avatar name={u.author_name} size={36} />
                  <div>
                    <div style={{ fontWeight: 700 }}>{u.author_name}</div>
                    <div style={{ color: 'var(--sub)', fontSize: 12 }}>{u.project_title} · {relTime(u.createdAt)}</div>
                  </div>
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent)' }}>{u.progress_percentage}%</span>
              </div>
              <p style={{ marginTop: 10, fontSize: 14, color: 'var(--sub)' }}>{u.message}</p>
            </div>
          ))
      }
    </div>
  )
}

// ── Analytics ──────────────────────────────────────────────────────────────────
function AnalyticsView({ analytics, onLoad }) {
  const chartRef  = useRef(null)
  const chartInst = useRef(null)
  useEffect(() => { onLoad() }, [])

  useEffect(() => {
    if (!analytics || !chartRef.current) return
    if (chartInst.current) chartInst.current.destroy()
    const ctx = chartRef.current.getContext('2d')
    chartInst.current = new window.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: (analytics.projectsByStatus || []).map(p => p.status),
        datasets: [{ data: (analytics.projectsByStatus || []).map(p => p.count), backgroundColor: ['#10b981', '#f59e0b', '#ef4444', '#6366f1'] }]
      },
      options: { responsive: true, plugins: { legend: { position: 'bottom' } } }
    })
    return () => chartInst.current?.destroy()
  }, [analytics])

  if (!analytics) return <Spinner />
  const { stats, topStudents = [], recentUpdates = [], weeklyActivity = [] } = analytics

  return (
    <div>
      <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 24 }}>Analytics Dashboard</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 16, marginBottom: 24 }}>
        {[
          { l: 'Total Projects', v: stats?.totalProjects, c: '#6366f1', i: 'fa-folder' },
          { l: 'Approved', v: stats?.approvedProjects, c: '#10b981', i: 'fa-check-circle' },
          { l: 'Pending', v: stats?.pendingProjects, c: '#f59e0b', i: 'fa-clock' },
          { l: 'Students', v: stats?.totalStudents, c: '#8b5cf6', i: 'fa-users' },
          { l: 'Total Updates', v: stats?.totalUpdates, c: '#06b6d4', i: 'fa-file-alt' },
        ].map(s => (
          <div key={s.l} className="stat-card">
            <div className="stat-icon" style={{ background: s.c + '20' }}><i className={`fas ${s.i}`} style={{ color: s.c }} /></div>
            <div><div style={{ fontSize: 24, fontWeight: 800 }}>{s.v || 0}</div><div style={{ color: 'var(--sub)', fontSize: 12 }}>{s.l}</div></div>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>Projects by Status</h3>
          <canvas ref={chartRef} height={200} />
        </div>
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>Top Students</h3>
          {topStudents.map((s, i) => (
            <div key={s._id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 18 }}>{['🥇', '🥈', '🥉', '4️⃣', '5️⃣'][i]}</span>
              <Avatar name={s.name} size={32} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{s.name}</div>
                <div style={{ color: 'var(--sub)', fontSize: 11 }}>{s.update_count} updates · {Math.round(s.avg_progress || 0)}% avg</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3 style={{ fontWeight: 700, marginBottom: 16 }}>Activity Heatmap (Last 30 Days)</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
          {Array.from({ length: 30 }, (_, i) => {
            const day = new Date(Date.now() - (29 - i) * 86400000).toISOString().split('T')[0]
            const found = weeklyActivity.find(w => w.day === day)
            const count = found?.count || 0
            const opacity = count === 0 ? 0.08 : Math.min(0.2 + count * 0.25, 1)
            return <div key={i} className="heatmap-cell" style={{ background: `rgba(99,102,241,${opacity})` }} title={`${day}: ${count} updates`} />
          })}
        </div>
      </div>
    </div>
  )
}

// ── Notifications ──────────────────────────────────────────────────────────────
function NotificationsView({ notifications, onRefresh }) {
  const markAll = async () => {
    try { await api.patch('/notifications/read-all'); onRefresh() } catch {}
  }
  const markOne = async (id) => {
    try { await api.patch(`/notifications/${id}/read`); onRefresh() } catch {}
  }
  const typeIcon = { success: 'fa-check-circle', info: 'fa-info-circle', warning: 'fa-exclamation-circle', error: 'fa-times-circle' }
  const typeColor = { success: '#10b981', info: '#6366f1', warning: '#f59e0b', error: '#ef4444' }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 24 }}>
        <h2 style={{ fontWeight: 800, fontSize: 22 }}>Notifications</h2>
        {notifications.some(n => !n.is_read) && <button className="btn btn-outline" onClick={markAll}><i className="fas fa-check-double" /> Mark All Read</button>}
      </div>
      {notifications.length === 0
        ? <div className="empty-state"><i className="fas fa-bell-slash" /><p>No notifications</p></div>
        : notifications.map(n => (
            <div key={n._id || n.id} className="card" style={{ marginBottom: 8, opacity: n.is_read ? 0.6 : 1, borderLeft: n.is_read ? '' : `3px solid ${typeColor[n.type]}` }} onClick={() => !n.is_read && markOne(n._id || n.id)}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <i className={`fas ${typeIcon[n.type]}`} style={{ color: typeColor[n.type], fontSize: 20 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{n.title}</div>
                  <div style={{ color: 'var(--sub)', fontSize: 13 }}>{n.message}</div>
                  <div style={{ color: 'var(--sub)', fontSize: 11, marginTop: 4 }}>{relTime(n.createdAt)}</div>
                </div>
                {!n.is_read && <div style={{ width: 8, height: 8, background: 'var(--accent)', borderRadius: '50%' }} />}
              </div>
            </div>
          ))
      }
    </div>
  )
}

// ── Students ───────────────────────────────────────────────────────────────────
function StudentsView({ user, navigate }) {
  const [students, setStudents] = useState([])
  const [loading, setLoading]   = useState(true)

  useEffect(() => {
    api.get('/students').then(setStudents).catch(() => {}).finally(() => setLoading(false))
  }, [])

  if (loading) return <Spinner />
  return (
    <div>
      <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 24 }}>Student Leaderboard</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 16 }}>
        {students.map((s, i) => (
          <div key={s._id} className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <span style={{ fontSize: 24 }}>{['🥇', '🥈', '🥉'][i] || `#${i + 1}`}</span>
              <Avatar name={s.name} color={s.avatar_color} size={44} />
              <div>
                <div style={{ fontWeight: 700 }}>{s.name}</div>
                <div style={{ color: 'var(--sub)', fontSize: 12 }}>{s.department}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 16 }}>
              <div style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent)' }}>{s.project_count || 0}</div>
                <div style={{ color: 'var(--sub)', fontSize: 11 }}>Projects</div>
              </div>
              <div style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--success)' }}>{s.update_count || 0}</div>
                <div style={{ color: 'var(--sub)', fontSize: 11 }}>Updates</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Profile ────────────────────────────────────────────────────────────────────
function ProfileView({ user, setUser, showToast }) {
  const [tab, setTab]       = useState('profile')
  const [busy, setBusy]     = useState(false)
  const [productivity, setProductivity] = useState(null)
  const [form, setForm]     = useState({ name: user?.name || '', department: user?.department || '', avatar_color: user?.avatar_color || '#6366f1', bio: user?.bio || '' })
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '', confirm: '' })

  useEffect(() => {
    const uid = user?._id || user?.id
    if (uid) api.get(`/productivity/${uid}`).then(setProductivity).catch(() => {})
  }, [user])

  const saveProfile = async (e) => {
    e.preventDefault(); setBusy(true)
    try {
      await api.put('/profile', form)
      setUser(u => ({ ...u, ...form }))
      showToast('Profile updated!')
    } catch (ex) { showToast(ex.message, 'error') } finally { setBusy(false) }
  }

  const changePassword = async (e) => {
    e.preventDefault()
    if (pwForm.new_password !== pwForm.confirm) return showToast('Passwords do not match', 'error')
    setBusy(true)
    try {
      await api.put('/profile/password', { current_password: pwForm.current_password, new_password: pwForm.new_password })
      showToast('Password changed!'); setPwForm({ current_password: '', new_password: '', confirm: '' })
    } catch (ex) { showToast(ex.message, 'error') } finally { setBusy(false) }
  }

  return (
    <div style={{ maxWidth: 700 }}>
      <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 24 }}>Profile</h2>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {['profile', 'password', 'productivity'].map(t => (
          <button key={t} className={`btn ${tab === t ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(t)} style={{ textTransform: 'capitalize' }}>{t}</button>
        ))}
      </div>
      {tab === 'profile' && (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
            <Avatar name={user?.name} color={form.avatar_color} size={72} />
            <div>
              <h3 style={{ fontWeight: 700, fontSize: 18 }}>{user?.name}</h3>
              <div style={{ color: 'var(--sub)' }}>{user?.email} · {user?.role}</div>
            </div>
          </div>
          <form onSubmit={saveProfile}>
            {[['name','text','Full Name'],['department','text','Department']].map(([n,t,l]) => (
              <div key={n} style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{l}</label>
                <input type={t} value={form[n]} onChange={e => setForm(f => ({ ...f, [n]: e.target.value }))} />
              </div>
            ))}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Avatar Color</label>
              <input type="color" value={form.avatar_color} onChange={e => setForm(f => ({ ...f, avatar_color: e.target.value }))} style={{ width: 60, height: 40, padding: 4 }} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Bio</label>
              <textarea value={form.bio} onChange={e => setForm(f => ({ ...f, bio: e.target.value }))} rows={3} placeholder="Tell us about yourself..." />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save Changes'}</button>
          </form>
        </div>
      )}
      {tab === 'password' && (
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 20 }}>Change Password</h3>
          <form onSubmit={changePassword}>
            {[['current_password','Current Password'],['new_password','New Password'],['confirm','Confirm New Password']].map(([n,l]) => (
              <div key={n} style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{l}</label>
                <input type="password" value={pwForm[n]} onChange={e => setPwForm(f => ({ ...f, [n]: e.target.value }))} required />
              </div>
            ))}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Updating...' : 'Update Password'}</button>
          </form>
        </div>
      )}
      {tab === 'productivity' && productivity && (
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 20 }}>Productivity Score</h3>
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <div style={{ fontSize: 64, fontWeight: 900, color: 'var(--accent)' }}>{productivity.score}</div>
            <div style={{ color: 'var(--sub)' }}>/ 100</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {[
              ['Updates (7d)', productivity.updates7, 'fa-file-alt', '#6366f1'],
              ['Updates (30d)', productivity.updates30, 'fa-calendar', '#10b981'],
              ['Tasks Done', productivity.tasksCompleted, 'fa-check-circle', '#f59e0b'],
              ['Streak Days', productivity.streakDays, 'fa-fire', '#ef4444'],
            ].map(([l, v, i, c]) => (
              <div key={l} className="stat-card">
                <div className="stat-icon" style={{ background: c + '20' }}><i className={`fas ${i}`} style={{ color: c }} /></div>
                <div><div style={{ fontSize: 24, fontWeight: 800 }}>{v}</div><div style={{ color: 'var(--sub)', fontSize: 12 }}>{l}</div></div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Search ─────────────────────────────────────────────────────────────────────
function SearchView({ navigate, user }) {
  const [q, setQ]         = useState('')
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(false)

  const doSearch = async (val) => {
    setQ(val)
    if (val.length < 2) { setResults(null); return }
    setLoading(true)
    try { setResults(await api.get(`/search?q=${encodeURIComponent(val)}`)) } catch {}
    finally { setLoading(false) }
  }

  return (
    <div>
      <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 24 }}>Search</h2>
      <input value={q} onChange={e => doSearch(e.target.value)} placeholder="Search projects, updates..." style={{ marginBottom: 20, fontSize: 16 }} autoFocus />
      {loading && <Spinner />}
      {results && (
        <>
          <h4 style={{ fontWeight: 700, marginBottom: 12 }}>Projects ({results.projects?.length || 0})</h4>
          {(results.projects || []).map(p => (
            <div key={p._id || p.id} className="card" style={{ marginBottom: 8, cursor: 'pointer' }} onClick={() => navigate('project-detail', p)}>
              <div style={{ fontWeight: 700 }}>{p.title}</div>
              <div style={{ color: 'var(--sub)', fontSize: 13 }}>{p.owner_name} · <Badge status={p.status} /></div>
            </div>
          ))}
          <h4 style={{ fontWeight: 700, margin: '20px 0 12px' }}>Updates ({results.updates?.length || 0})</h4>
          {(results.updates || []).map(u => (
            <div key={u._id || u.id} className="card" style={{ marginBottom: 8 }}>
              <div style={{ fontWeight: 600 }}>{u.author_name} on <span style={{ color: 'var(--accent)' }}>{u.project_title}</span></div>
              <div style={{ color: 'var(--sub)', fontSize: 13 }}>{u.message}</div>
            </div>
          ))}
          {!results.projects?.length && !results.updates?.length && (
            <div className="empty-state"><i className="fas fa-search" /><p>No results for "{q}"</p></div>
          )}
        </>
      )}
    </div>
  )
}

// ── Modal Host ─────────────────────────────────────────────────────────────────
function ModalHost({ modal, setModal, user, projects, onRefresh, showToast }) {
  const close = () => setModal(null)

  if (modal.type === 'submit-project') {
    return <SubmitProjectModal onClose={close} onDone={() => { close(); modal.onDone?.() }} showToast={showToast} />
  }
  if (modal.type === 'edit-project') {
    return <EditProjectModal project={modal.project} onClose={close} onDone={() => { close(); modal.onDone?.() }} showToast={showToast} />
  }
  if (modal.type === 'post-update') {
    return <PostUpdateModal projectId={modal.projectId} onClose={close} onDone={() => { close(); modal.onDone?.() }} showToast={showToast} />
  }
  if (modal.type === 'add-task') {
    return <AddTaskModal projectId={modal.projectId} onClose={close} onDone={() => { close(); modal.onDone?.() }} showToast={showToast} />
  }
  return null
}

function SubmitProjectModal({ onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false)
  const [techInput, setTechInput] = useState('')
  const [tech, setTech] = useState([])

  const submit = async (e) => {
    e.preventDefault(); setBusy(true)
    const data = Object.fromEntries(new FormData(e.target))
    try {
      await api.post('/projects', { ...data, tech_stack: tech, team_members: [{ name: data.team_members }], expected_completion: data.expected_completion })
      showToast('Project submitted!'); onDone()
    } catch (ex) { showToast(ex.message, 'error') } finally { setBusy(false) }
  }
  const addTech = () => { if (techInput.trim()) { setTech(t => [...t, techInput.trim()]); setTechInput('') } }

  return (
    <Modal title="Submit New Project" onClose={onClose}>
      <form onSubmit={submit}>
        {[['title','text','Project Title','My Awesome Project'],['description','text','Description','What does your project do?'],['team_members','text','Team Member Names','Alice, Bob']].map(([n,t,l,p]) => (
          <div key={n} style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{l}</label>
            {n === 'description' ? <textarea name={n} placeholder={p} rows={3} required /> : <input name={n} type={t} placeholder={p} required />}
          </div>
        ))}
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Tech Stack</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input value={techInput} onChange={e => setTechInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addTech())} placeholder="React, Node.js..." />
            <button type="button" className="btn btn-secondary" onClick={addTech}>Add</button>
          </div>
          <div>{tech.map((t, i) => <span key={i} className="tag">{t} <span style={{ cursor: 'pointer', marginLeft: 4 }} onClick={() => setTech(arr => arr.filter((_, j) => j !== i))}>×</span></span>)}</div>
        </div>
        <div style={{ marginBottom: 20 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Expected Completion</label>
          <input name="expected_completion" type="date" required />
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Submitting...' : 'Submit Project'}</button>
        </div>
      </form>
    </Modal>
  )
}

function EditProjectModal({ project: p, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false)
  const [tech, setTech] = useState(p.tech_stack || [])
  const [techInput, setTechInput] = useState('')

  const submit = async (e) => {
    e.preventDefault(); setBusy(true)
    const data = Object.fromEntries(new FormData(e.target))
    try {
      await api.put(`/projects/${p._id || p.id}`, { ...data, tech_stack: tech, team_members: p.team_members, completion_percentage: Number(data.completion_percentage) })
      showToast('Project updated!'); onDone()
    } catch (ex) { showToast(ex.message, 'error') } finally { setBusy(false) }
  }
  const addTech = () => { if (techInput.trim()) { setTech(t => [...t, techInput.trim()]); setTechInput('') } }

  return (
    <Modal title="Edit Project" onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Title</label>
          <input name="title" defaultValue={p.title} required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Description</label>
          <textarea name="description" defaultValue={p.description} rows={3} required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Tech Stack</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input value={techInput} onChange={e => setTechInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addTech())} placeholder="Add tech..." />
            <button type="button" className="btn btn-secondary" onClick={addTech}>Add</button>
          </div>
          <div>{tech.map((t, i) => <span key={i} className="tag">{t} <span style={{ cursor: 'pointer', marginLeft: 4 }} onClick={() => setTech(arr => arr.filter((_, j) => j !== i))}>×</span></span>)}</div>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Expected Completion</label>
          <input name="expected_completion" type="date" defaultValue={p.expected_completion?.split?.('T')?.[0] || p.expected_completion} required />
        </div>
        <div style={{ marginBottom: 20 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Completion % ({p.completion_percentage || 0}%)</label>
          <input name="completion_percentage" type="number" min="0" max="100" defaultValue={p.completion_percentage || 0} />
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save Changes'}</button>
        </div>
      </form>
    </Modal>
  )
}

function PostUpdateModal({ projectId, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false)
  const [taskInput, setTaskInput] = useState('')
  const [tasks, setTasks] = useState([])

  const submit = async (e) => {
    e.preventDefault(); setBusy(true)
    const data = Object.fromEntries(new FormData(e.target))
    try {
      await api.post(`/updates/project/${projectId}`, {
        message: data.message, tasks_completed: tasks,
        progress_percentage: Number(data.progress_percentage), mood: data.mood
      })
      showToast('Update posted!'); onDone()
    } catch (ex) { showToast(ex.message, 'error') } finally { setBusy(false) }
  }
  const addTask = () => { if (taskInput.trim()) { setTasks(t => [...t, taskInput.trim()]); setTaskInput('') } }

  return (
    <Modal title="Post Progress Update" onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>What did you work on?</label>
          <textarea name="message" rows={4} placeholder="Describe your progress..." required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Tasks Completed</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input value={taskInput} onChange={e => setTaskInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addTask())} placeholder="Task name..." />
            <button type="button" className="btn btn-secondary" onClick={addTask}>Add</button>
          </div>
          <div>{tasks.map((t, i) => <span key={i} className="tag"><i className="fas fa-check" style={{ marginRight: 4, color: 'var(--success)' }} />{t} <span style={{ cursor: 'pointer', marginLeft: 4 }} onClick={() => setTasks(arr => arr.filter((_, j) => j !== i))}>×</span></span>)}</div>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Progress %</label>
          <input name="progress_percentage" type="number" min="0" max="100" defaultValue="0" />
        </div>
        <div style={{ marginBottom: 20 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Mood</label>
          <select name="mood" defaultValue="neutral">
            {['excited', 'happy', 'neutral', 'tired', 'stressed'].map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Posting...' : 'Post Update'}</button>
        </div>
      </form>
    </Modal>
  )
}

function AddTaskModal({ projectId, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault(); setBusy(true)
    const data = Object.fromEntries(new FormData(e.target))
    try {
      await api.post(`/tasks/project/${projectId}`, data)
      showToast('Task added!'); onDone()
    } catch (ex) { showToast(ex.message, 'error') } finally { setBusy(false) }
  }

  return (
    <Modal title="Add Task" onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Task Title</label>
          <input name="title" placeholder="e.g. Build login page" required />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Description (optional)</label>
          <textarea name="description" rows={2} placeholder="Details..." />
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <div style={{ flex: 1, marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Priority</label>
            <select name="priority" defaultValue="medium">
              {['low', 'medium', 'high'].map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div style={{ flex: 1, marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Due Date</label>
            <input name="due_date" type="date" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Adding...' : 'Add Task'}</button>
        </div>
      </form>
    </Modal>
  )
}
