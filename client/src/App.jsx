import { useState, useEffect, useRef, useCallback } from "react";

// ── API helper ─────────────────────────────────────────────────────────────────
const api = {
  async req(method, path, body) {
    const token = localStorage.getItem("pf_token");
    const opts = {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    const res = await fetch("/api" + path, opts);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  },
  get: (p) => api.req("GET", p),
  post: (p, b) => api.req("POST", p, b),
  put: (p, b) => api.req("PUT", p, b),
  patch: (p, b) => api.req("PATCH", p, b),
  delete: (p) => api.req("DELETE", p),
};

// ── Tiny helpers ───────────────────────────────────────────────────────────────
const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";
const relTime = (d) => {
  if (!d) return "";
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + "m ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  return Math.floor(s / 86400) + "d ago";
};
const initials = (n) =>
  (n || "")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
const letterColor = (l) =>
  ({
    "A+": "#10b981",
    A: "#6366f1",
    "A-": "#3b82f6",
    B: "#8b5cf6",
    C: "#f59e0b",
    D: "#f97316",
    F: "#ef4444",
  })[l] || "#94a3b8";
const getLetterGrade = (score) => {
  if (score >= 80) return "A+";
  if (score >= 70) return "A";
  if (score >= 60) return "A-";
  if (score >= 50) return "B";
  if (score >= 40) return "C";
  if (score >= 33) return "D";
  return "F";
};
const gradeBands = ["A+", "A", "A-", "B", "C", "D", "F"];

// ── Shared UI components ───────────────────────────────────────────────────────
function Avatar({ name, color, size = 36 }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: color || "linear-gradient(135deg,#6366f1,#8b5cf6)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "white",
        fontWeight: 700,
        fontSize: size * 0.38,
        flexShrink: 0,
      }}
    >
      {initials(name)}
    </div>
  );
}
function Badge({ status }) {
  return <span className={`badge badge-${status}`}>{status}</span>;
}
function Spinner() {
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
      <div className="spinner" />
    </div>
  );
}
function Modal({ title, onClose, children, wide }) {
  return (
    <div
      className="modal-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal fade-in" style={wide ? { maxWidth: 720 } : {}}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 20,
          }}
        >
          <h3 style={{ fontWeight: 700, fontSize: 17 }}>{title}</h3>
          <button
            className="btn btn-secondary"
            onClick={onClose}
            style={{ padding: "5px 10px" }}
          >
            <i className="fas fa-times" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Toast({ toast }) {
  if (!toast) return null;
  const ok = toast.type !== "error";
  return (
    <div
      style={{
        position: "fixed",
        bottom: 24,
        right: 24,
        background: ok ? "var(--success)" : "var(--danger)",
        color: "white",
        padding: "12px 20px",
        borderRadius: 10,
        fontWeight: 600,
        zIndex: 9999,
        boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
        animation: "fadeIn 0.3s",
        display: "flex",
        alignItems: "center",
        gap: 8,
      }}
    >
      <i className={`fas fa-${ok ? "check-circle" : "exclamation-circle"}`} />{" "}
      {toast.msg}
    </div>
  );
}
function StatCard({ label, value, icon, color }) {
  return (
    <div className="stat-card">
      <div className="stat-icon" style={{ background: color + "20" }}>
        <i className={`fas ${icon}`} style={{ color }} />
      </div>
      <div>
        <div style={{ fontSize: 26, fontWeight: 800 }}>{value}</div>
        <div style={{ color: "var(--sub)", fontSize: 13 }}>{label}</div>
      </div>
    </div>
  );
}
function SectionHeader({ title, sub, action }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-end",
        marginBottom: 22,
        flexWrap: "wrap",
        gap: 10,
      }}
    >
      <div>
        <h2 style={{ fontWeight: 800, fontSize: 22 }}>{title}</h2>
        {sub && (
          <p style={{ color: "var(--sub)", marginTop: 3, fontSize: 14 }}>
            {sub}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

// ── Main App ───────────────────────────────────────────────────────────────────
export default function App() {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem("pf_token"));
  const [view, setView] = useState("dashboard");
  const [theme, setTheme] = useState(
    localStorage.getItem("pf_theme") || "light",
  );
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [analytics, setAnalytics] = useState({
    stats: {},
    topStudents: [],
    projectsByStatus: [],
    weeklyActivity: [],
  });
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [modal, setModal] = useState(null);
  const [activeProject, setActiveProject] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("pf_theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get("/auth/me")
      .then((u) => {
        setUser(u);
        loadProjects();
        loadNotifications();
      })
      .catch(() => {
        localStorage.removeItem("pf_token");
        setToken(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  const loadProjects = useCallback(async () => {
    try {
      setProjects(await api.get("/projects"));
    } catch {}
  }, []);
  const loadNotifications = useCallback(async () => {
    try {
      setNotifications(await api.get("/notifications"));
    } catch {}
  }, []);
  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const data = await api.get("/analytics");
      setAnalytics(
        data || {
          stats: {},
          topStudents: [],
          projectsByStatus: [],
          weeklyActivity: [],
        },
      );
    } catch (e) {
      console.error("Analytics load failed", e);
      setAnalytics({
        stats: {},
        topStudents: [],
        projectsByStatus: [],
        weeklyActivity: [],
      });
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const logout = () => {
    localStorage.removeItem("pf_token");
    setToken(null);
    setUser(null);
    setProjects([]);
    setNotifications([]);
  };

  const handleLogin = async (email, password) => {
    const d = await api.post("/auth/login", { email, password });
    localStorage.setItem("pf_token", d.token);
    setToken(d.token);
    setUser(d.user);
    await loadProjects();
    await loadNotifications();
  };
  const handleRegister = async (name, email, password, role, department) => {
    const d = await api.post("/auth/register", {
      name,
      email,
      password,
      role,
      department,
    });
    localStorage.setItem("pf_token", d.token);
    setToken(d.token);
    setUser(d.user);
    await loadProjects();
    await loadNotifications();
  };
  const navigate = (v, project = null) => {
    setView(v);
    if (project) setActiveProject(project);
    if (v === "analytics") loadAnalytics();
  };

  if (loading) return <Spinner />;
  if (!token || !user)
    return <AuthPage onLogin={handleLogin} onRegister={handleRegister} />;

  const isTeacher = ["teacher", "admin"].includes(user.role);

  return (
    <>
      {isTeacher ? (
        <TeacherSidebar
          user={user}
          view={view}
          navigate={navigate}
          unreadCount={unreadCount}
          onTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          theme={theme}
          onLogout={logout}
        />
      ) : (
        <StudentSidebar
          user={user}
          view={view}
          navigate={navigate}
          unreadCount={unreadCount}
          onTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          theme={theme}
          onLogout={logout}
        />
      )}
      <main className="main-content fade-in">
        {/* ── Shared views ── */}
        {view === "projects" && (
          <ProjectsView
            user={user}
            projects={projects}
            onRefresh={loadProjects}
            setModal={setModal}
            navigate={navigate}
            showToast={showToast}
          />
        )}
        {view === "project-detail" && (
          <ProjectDetail
            user={user}
            project={activeProject}
            setModal={setModal}
            showToast={showToast}
            navigate={navigate}
          />
        )}
        {view === "notifications" && (
          <NotificationsView
            notifications={notifications}
            onRefresh={loadNotifications}
          />
        )}
        {view === "search" && <SearchView navigate={navigate} user={user} />}
        {view === "profile" && (
          <ProfileView user={user} setUser={setUser} showToast={showToast} />
        )}

        {/* ── Teacher-only views ── */}
        {isTeacher && view === "dashboard" && (
          <TeacherDashboard
            user={user}
            projects={projects}
            navigate={navigate}
            analytics={analytics}
            onLoad={loadAnalytics}
            setModal={setModal}
            onRefresh={loadProjects}
            showToast={showToast}
          />
        )}
        {isTeacher && view === "monitoring" && <MonitoringView />}
        {isTeacher && view === "analytics" && (
          <AnalyticsView
            analytics={analytics}
            onLoad={loadAnalytics}
            loading={analyticsLoading}
          />
        )}
        {isTeacher && view === "students" && <StudentsView />}
        {isTeacher && view === "grades-teacher" && (
          <GradesTeacherView
            projects={projects}
            user={user}
            setModal={setModal}
            showToast={showToast}
          />
        )}
        {isTeacher && view === "announcements" && (
          <TeacherAnnouncementsView
            user={user}
            setModal={setModal}
            showToast={showToast}
          />
        )}
        {isTeacher && view === "rubric-builder" && (
          <RubricBuilderView showToast={showToast} />
        )}
        {isTeacher && view === "class-report" && (
          <ClassReportView
            projects={projects}
            analytics={analytics}
            onLoad={loadAnalytics}
          />
        )}

        {/* ── Student-only views ── */}
        {!isTeacher && view === "dashboard" && (
          <StudentDashboard
            user={user}
            projects={projects}
            navigate={navigate}
          />
        )}
        {!isTeacher && view === "grades-student" && (
          <GradesStudentView user={user} />
        )}
        {!isTeacher && view === "calendar" && (
          <CalendarView user={user} projects={projects} />
        )}
        {!isTeacher && view === "announcements" && <StudentAnnouncementsView />}
        {!isTeacher && view === "study-notes" && (
          <StudyNotesView
            user={user}
            projects={projects}
            showToast={showToast}
          />
        )}
        {!isTeacher && view === "checklist" && (
          <PersonalChecklistView user={user} showToast={showToast} />
        )}
      </main>
      {modal && (
        <ModalHost
          modal={modal}
          setModal={setModal}
          user={user}
          onRefresh={loadProjects}
          showToast={showToast}
        />
      )}
      <Toast toast={toast} />
    </>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// AUTH PAGE
// ══════════════════════════════════════════════════════════════════════════════
function AuthPage({ onLogin, onRegister }) {
  const [tab, setTab] = useState("login");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await onLogin(e.target.email.value, e.target.password.value);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };
  const handleRegister = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const f = Object.fromEntries(new FormData(e.target));
      await onRegister(f.name, f.email, f.password, f.role, f.department);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card fade-in">
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 8,
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
                borderRadius: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <i
                className="fas fa-rocket"
                style={{ color: "white", fontSize: 20 }}
              />
            </div>
            <span style={{ fontSize: 24, fontWeight: 800, color: "#1e293b" }}>
              ProjectFlow
            </span>
          </div>
          <p style={{ color: "#64748b", fontSize: 14 }}>
            Student Project Monitoring System
          </p>
        </div>
        <div
          style={{
            display: "flex",
            borderRadius: 10,
            background: "#f1f5f9",
            padding: 4,
            marginBottom: 24,
          }}
        >
          {["login", "register"].map((t) => (
            <button
              key={t}
              className="btn"
              onClick={() => {
                setTab(t);
                setErr("");
              }}
              style={{
                flex: 1,
                borderRadius: 8,
                background: tab === t ? "white" : "transparent",
                boxShadow: tab === t ? "0 1px 4px rgba(0,0,0,0.1)" : "none",
                fontWeight: 600,
              }}
            >
              {t === "login" ? "Sign In" : "Register"}
            </button>
          ))}
        </div>
        {err && (
          <div
            style={{
              background: "#fee2e2",
              color: "#991b1b",
              padding: "10px 14px",
              borderRadius: 8,
              marginBottom: 16,
              fontSize: 14,
            }}
          >
            <i
              className="fas fa-exclamation-circle"
              style={{ marginRight: 6 }}
            />
            {err}
          </div>
        )}

        {tab === "login" ? (
          <form onSubmit={handleLogin}>
            <div style={{ marginBottom: 16 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Email
              </label>
              <input
                name="email"
                type="email"
                placeholder="you@example.com"
                required
              />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Password
              </label>
              <input
                name="password"
                type="password"
                placeholder="••••••••"
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", justifyContent: "center", padding: 13 }}
              disabled={busy}
            >
              {busy ? (
                <>
                  <i className="fas fa-spinner fa-spin" /> Signing in...
                </>
              ) : (
                <>
                  <i className="fas fa-sign-in-alt" /> Sign In
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister}>
            {[
              ["name", "text", "Full Name", "John Doe"],
              ["email", "email", "Email", "you@example.com"],
              ["department", "text", "Department", "Computer Science"],
            ].map(([n, t, l, p]) => (
              <div key={n} style={{ marginBottom: 14 }}>
                <label
                  style={{
                    display: "block",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  {l}
                </label>
                <input
                  name={n}
                  type={t}
                  placeholder={p}
                  required={n !== "department"}
                />
              </div>
            ))}
            <div style={{ marginBottom: 14 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Role
              </label>
              <select name="role" defaultValue="student">
                <option value="student">Student</option>
                <option value="teacher">Teacher</option>
              </select>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Password
              </label>
              <input
                name="password"
                type="password"
                placeholder="Min 6 characters"
                required
                minLength={6}
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", justifyContent: "center", padding: 13 }}
              disabled={busy}
            >
              {busy ? (
                <>
                  <i className="fas fa-spinner fa-spin" /> Creating...
                </>
              ) : (
                <>
                  <i className="fas fa-user-plus" /> Create Account
                </>
              )}
            </button>
          </form>
        )}
        <div
          style={{
            marginTop: 20,
            padding: 16,
            background: "#f8fafc",
            borderRadius: 10,
            fontSize: 13,
            color: "#64748b",
            borderLeft: "3px solid #6366f1",
          }}
        >
          <strong
            style={{ color: "#1e293b", display: "block", marginBottom: 10 }}
          >
            ⚡ Quick Login:
          </strong>
          {[
            {
              label: "👩‍🏫 Teacher — Prof. Nasim Ahmed",
              email: "teacher@demo.com",
              pw: "password123",
              color: "#6366f1",
            },
            {
              label: "👨‍🎓 Student — Toha Rahman",
              email: "alice@demo.com",
              pw: "password123",
              color: "#10b981",
            },
            {
              label: "👨‍🎓 Student — Shimmanto Islam",
              email: "charlie@demo.com",
              pw: "password123",
              color: "#8b5cf6",
            },
          ].map((acc) => (
            <button
              key={acc.email}
              onClick={async () => {
                setErr("");
                setBusy(true);
                try {
                  await onLogin(acc.email, acc.pw);
                } catch (ex) {
                  setErr(ex.message);
                } finally {
                  setBusy(false);
                }
              }}
              className="btn"
              disabled={busy}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                marginBottom: 6,
                padding: "8px 12px",
                background: "white",
                border: `1px solid ${acc.color}20`,
                borderRadius: 8,
                color: "#1e293b",
                fontSize: 13,
                cursor: "pointer",
                boxShadow: `0 1px 3px ${acc.color}15`,
              }}
            >
              {acc.label}{" "}
              <span style={{ color: "#94a3b8", fontSize: 11, float: "right" }}>
                click to login →
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEACHER SIDEBAR — professional instructor portal
// ══════════════════════════════════════════════════════════════════════════════
function TeacherSidebar({
  user,
  view,
  navigate,
  unreadCount,
  onTheme,
  theme,
  onLogout,
}) {
  const links = [
    { id: "dashboard", icon: "fa-tachometer-alt", label: "Command Center" },
    { id: "projects", icon: "fa-folder-open", label: "All Projects" },
    { id: "monitoring", icon: "fa-chart-line", label: "Live Monitoring" },
    { id: "students", icon: "fa-users", label: "Students" },
    { id: "grades-teacher", icon: "fa-star", label: "Grades Management" },
    { id: "announcements", icon: "fa-bullhorn", label: "Announcements" },
    {
      id: "rubric-builder",
      icon: "fa-drafting-compass",
      label: "Rubric Builder",
    },
    { id: "class-report", icon: "fa-file-chart-line", label: "Class Report" },
    { id: "analytics", icon: "fa-chart-pie", label: "Analytics" },
    {
      id: "notifications",
      icon: "fa-bell",
      label: "Notifications",
      badge: unreadCount,
    },
    { id: "search", icon: "fa-search", label: "Search" },
    { id: "profile", icon: "fa-user-cog", label: "Settings" },
  ];
  return (
    <nav
      className="sidebar"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        background: "linear-gradient(180deg,#1e1b4b 0%,#312e81 100%)",
      }}
    >
      <div
        style={{
          padding: "20px 16px 14px",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 4,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              background: "linear-gradient(135deg,#818cf8,#6366f1)",
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <i
              className="fas fa-graduation-cap"
              style={{ color: "white", fontSize: 16 }}
            />
          </div>
          <div>
            <div
              style={{
                color: "white",
                fontWeight: 700,
                fontSize: 15,
                lineHeight: 1.2,
              }}
            >
              ProjectFlow
            </div>
            <div
              style={{
                color: "#a5b4fc",
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: 1,
                textTransform: "uppercase",
              }}
            >
              Teacher Portal
            </div>
          </div>
        </div>
      </div>
      <div
        style={{ padding: "10px 0", flex: 1, overflowY: "auto", minHeight: 0 }}
      >
        <div
          style={{
            padding: "6px 14px 4px",
            fontSize: 10,
            fontWeight: 700,
            color: "rgba(165,180,252,0.6)",
            letterSpacing: 1.2,
            textTransform: "uppercase",
            marginTop: 4,
          }}
        >
          Classroom
        </div>
        {links.slice(0, 4).map((l) => (
          <div
            key={l.id}
            className={`sidebar-link ${view === l.id ? "active" : ""}`}
            onClick={() => navigate(l.id)}
          >
            <i
              className={`fas ${l.icon}`}
              style={{ width: 18, textAlign: "center", fontSize: 14 }}
            />
            <span style={{ flex: 1 }}>{l.label}</span>
            {l.badge > 0 && (
              <span
                style={{
                  background: "#ef4444",
                  color: "white",
                  borderRadius: 10,
                  padding: "2px 7px",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {l.badge}
              </span>
            )}
          </div>
        ))}
        <div
          style={{
            padding: "10px 14px 4px",
            fontSize: 10,
            fontWeight: 700,
            color: "rgba(165,180,252,0.6)",
            letterSpacing: 1.2,
            textTransform: "uppercase",
            marginTop: 6,
          }}
        >
          Assessment Tools
        </div>
        {links.slice(4, 8).map((l) => (
          <div
            key={l.id}
            className={`sidebar-link ${view === l.id ? "active" : ""}`}
            onClick={() => navigate(l.id)}
          >
            <i
              className={`fas ${l.icon}`}
              style={{ width: 18, textAlign: "center", fontSize: 14 }}
            />
            <span style={{ flex: 1 }}>{l.label}</span>
          </div>
        ))}
        <div
          style={{
            padding: "10px 14px 4px",
            fontSize: 10,
            fontWeight: 700,
            color: "rgba(165,180,252,0.6)",
            letterSpacing: 1.2,
            textTransform: "uppercase",
            marginTop: 6,
          }}
        >
          Insights
        </div>
        {links.slice(8).map((l) => (
          <div
            key={l.id}
            className={`sidebar-link ${view === l.id ? "active" : ""}`}
            onClick={() => navigate(l.id)}
          >
            <i
              className={`fas ${l.icon}`}
              style={{ width: 18, textAlign: "center", fontSize: 14 }}
            />
            <span style={{ flex: 1 }}>{l.label}</span>
            {l.badge > 0 && (
              <span
                style={{
                  background: "#ef4444",
                  color: "white",
                  borderRadius: 10,
                  padding: "2px 7px",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {l.badge}
              </span>
            )}
          </div>
        ))}
      </div>
      <div
        style={{ padding: 14, borderTop: "1px solid rgba(255,255,255,0.08)" }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 10,
          }}
        >
          <Avatar name={user?.name} color="#6366f1" size={34} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                color: "white",
                fontSize: 13,
                fontWeight: 600,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user?.name}
            </div>
            <div
              style={{
                color: "#a5b4fc",
                fontSize: 11,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user?.department || "Instructor"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="btn btn-secondary"
            onClick={onTheme}
            style={{
              flex: 1,
              justifyContent: "center",
              fontSize: 12,
              padding: "7px",
            }}
          >
            <i className={`fas fa-${theme === "dark" ? "sun" : "moon"}`} />
          </button>
          <button
            className="btn btn-danger"
            onClick={onLogout}
            style={{
              flex: 1,
              justifyContent: "center",
              fontSize: 12,
              padding: "7px",
            }}
          >
            <i className="fas fa-sign-out-alt" />
          </button>
        </div>
      </div>
    </nav>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENT SIDEBAR — focused personal learning portal
// ══════════════════════════════════════════════════════════════════════════════
function StudentSidebar({
  user,
  view,
  navigate,
  unreadCount,
  onTheme,
  theme,
  onLogout,
}) {
  const links = [
    { id: "dashboard", icon: "fa-home", label: "My Dashboard" },
    { id: "projects", icon: "fa-folder", label: "My Projects" },
    { id: "grades-student", icon: "fa-graduation-cap", label: "My Grades" },
    { id: "calendar", icon: "fa-calendar-alt", label: "Deadline Calendar" },
    { id: "study-notes", icon: "fa-sticky-note", label: "Study Notes" },
    { id: "checklist", icon: "fa-tasks", label: "Personal Checklist" },
    { id: "announcements", icon: "fa-bullhorn", label: "Announcements" },
    {
      id: "notifications",
      icon: "fa-bell",
      label: "Notifications",
      badge: unreadCount,
    },
    { id: "search", icon: "fa-search", label: "Search" },
    { id: "profile", icon: "fa-user", label: "Profile" },
  ];
  return (
    <nav
      className="sidebar"
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        background: "linear-gradient(180deg,#0f172a 0%,#1e293b 100%)",
      }}
    >
      <div
        style={{
          padding: "20px 16px 14px",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 4,
          }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              background: "linear-gradient(135deg,#34d399,#059669)",
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <i
              className="fas fa-rocket"
              style={{ color: "white", fontSize: 16 }}
            />
          </div>
          <div>
            <div
              style={{
                color: "white",
                fontWeight: 700,
                fontSize: 15,
                lineHeight: 1.2,
              }}
            >
              ProjectFlow
            </div>
            <div
              style={{
                color: "#6ee7b7",
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: 1,
                textTransform: "uppercase",
              }}
            >
              Student Portal
            </div>
          </div>
        </div>
      </div>
      <div
        style={{ padding: "10px 0", flex: 1, overflowY: "auto", minHeight: 0 }}
      >
        <div
          style={{
            padding: "6px 14px 4px",
            fontSize: 10,
            fontWeight: 700,
            color: "rgba(110,231,183,0.5)",
            letterSpacing: 1.2,
            textTransform: "uppercase",
            marginTop: 4,
          }}
        >
          My Work
        </div>
        {links.slice(0, 2).map((l) => (
          <div
            key={l.id}
            className={`sidebar-link ${view === l.id ? "active" : ""}`}
            onClick={() => navigate(l.id)}
          >
            <i
              className={`fas ${l.icon}`}
              style={{ width: 18, textAlign: "center", fontSize: 14 }}
            />
            <span style={{ flex: 1 }}>{l.label}</span>
          </div>
        ))}
        <div
          style={{
            padding: "10px 14px 4px",
            fontSize: 10,
            fontWeight: 700,
            color: "rgba(110,231,183,0.5)",
            letterSpacing: 1.2,
            textTransform: "uppercase",
            marginTop: 6,
          }}
        >
          Progress & Planning
        </div>
        {links.slice(2, 6).map((l) => (
          <div
            key={l.id}
            className={`sidebar-link ${view === l.id ? "active" : ""}`}
            onClick={() => navigate(l.id)}
          >
            <i
              className={`fas ${l.icon}`}
              style={{ width: 18, textAlign: "center", fontSize: 14 }}
            />
            <span style={{ flex: 1 }}>{l.label}</span>
          </div>
        ))}
        <div
          style={{
            padding: "10px 14px 4px",
            fontSize: 10,
            fontWeight: 700,
            color: "rgba(110,231,183,0.5)",
            letterSpacing: 1.2,
            textTransform: "uppercase",
            marginTop: 6,
          }}
        >
          Connect
        </div>
        {links.slice(6).map((l) => (
          <div
            key={l.id}
            className={`sidebar-link ${view === l.id ? "active" : ""}`}
            onClick={() => navigate(l.id)}
          >
            <i
              className={`fas ${l.icon}`}
              style={{ width: 18, textAlign: "center", fontSize: 14 }}
            />
            <span style={{ flex: 1 }}>{l.label}</span>
            {l.badge > 0 && (
              <span
                style={{
                  background: "#ef4444",
                  color: "white",
                  borderRadius: 10,
                  padding: "2px 7px",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {l.badge}
              </span>
            )}
          </div>
        ))}
      </div>
      <div
        style={{ padding: 14, borderTop: "1px solid rgba(255,255,255,0.08)" }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 10,
          }}
        >
          <Avatar name={user?.name} color="#059669" size={34} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                color: "white",
                fontSize: 13,
                fontWeight: 600,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user?.name}
            </div>
            <div
              style={{
                color: "#6ee7b7",
                fontSize: 11,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {user?.department || "Student"}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            className="btn btn-secondary"
            onClick={onTheme}
            style={{
              flex: 1,
              justifyContent: "center",
              fontSize: 12,
              padding: "7px",
            }}
          >
            <i className={`fas fa-${theme === "dark" ? "sun" : "moon"}`} />
          </button>
          <button
            className="btn btn-danger"
            onClick={onLogout}
            style={{
              flex: 1,
              justifyContent: "center",
              fontSize: 12,
              padding: "7px",
            }}
          >
            <i className="fas fa-sign-out-alt" />
          </button>
        </div>
      </div>
    </nav>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEACHER DASHBOARD — command center
// ══════════════════════════════════════════════════════════════════════════════
function TeacherDashboard({
  user,
  projects,
  navigate,
  analytics,
  onLoad,
  setModal,
  onRefresh,
  showToast,
}) {
  const [recentUpdates, setRecentUpdates] = useState([]);
  const [grades, setGrades] = useState([]);
  useEffect(() => {
    onLoad();
    api
      .get("/updates")
      .then(setRecentUpdates)
      .catch(() => {});
    api
      .get("/grades/all")
      .then(setGrades)
      .catch(() => {});
  }, []);

  const pending = projects.filter((p) => p.status === "pending");
  const approved = projects.filter((p) => p.status === "approved");
  const rejected = projects.filter((p) => p.status === "rejected");
  const classAvg = grades.length
    ? Math.round(grades.reduce((s, g) => s + g.score, 0) / grades.length)
    : null;

  const bulkApprove = async () => {
    const ids = pending.map((p) => p._id || p.id);
    if (!ids.length) return showToast("No pending projects", "error");
    try {
      await api.post("/projects/bulk-approve", { ids });
      showToast(`${ids.length} projects approved`);
      onRefresh();
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  return (
    <div>
      {/* Header */}
      <div
        style={{
          background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
          borderRadius: 16,
          padding: "24px 28px",
          marginBottom: 28,
          color: "white",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            right: -20,
            top: -20,
            width: 140,
            height: 140,
            background: "rgba(255,255,255,0.06)",
            borderRadius: "50%",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 60,
            bottom: -30,
            width: 100,
            height: 100,
            background: "rgba(255,255,255,0.04)",
            borderRadius: "50%",
          }}
        />
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 12,
            position: "relative",
          }}
        >
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 800, marginBottom: 4 }}>
              Welcome back, {user?.name?.split(" ")[0]} 👩‍🏫
            </h1>
            <p style={{ opacity: 0.8, fontSize: 14 }}>
              {new Date().toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </p>
            {pending.length > 0 && (
              <div
                style={{
                  marginTop: 12,
                  background: "rgba(255,255,255,0.15)",
                  borderRadius: 8,
                  padding: "6px 14px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <i className="fas fa-clock" /> {pending.length} project
                {pending.length > 1 ? "s" : ""} awaiting your review
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {pending.length > 0 && (
              <button className="btn btn-success" onClick={bulkApprove}>
                <i className="fas fa-check-double" /> Bulk Approve (
                {pending.length})
              </button>
            )}
            <button
              className="btn"
              onClick={() => setModal({ type: "announcement" })}
              style={{
                background: "rgba(255,255,255,0.2)",
                color: "white",
                border: "1px solid rgba(255,255,255,0.3)",
              }}
            >
              <i className="fas fa-bullhorn" /> Announce
            </button>
            <button
              className="btn"
              onClick={() =>
                setModal({ type: "grade-project", projects, showToast })
              }
              style={{
                background: "rgba(255,255,255,0.15)",
                color: "white",
                border: "1px solid rgba(255,255,255,0.3)",
              }}
            >
              <i className="fas fa-star" /> Grade
            </button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
          gap: 14,
          marginBottom: 28,
        }}
      >
        <StatCard
          label="Total Projects"
          value={projects.length}
          icon="fa-folder-open"
          color="#6366f1"
        />
        <StatCard
          label="Pending Review"
          value={pending.length}
          icon="fa-hourglass-half"
          color="#f59e0b"
        />
        <StatCard
          label="Approved"
          value={approved.length}
          icon="fa-check-circle"
          color="#10b981"
        />
        <StatCard
          label="Total Students"
          value={analytics?.stats?.totalStudents || 0}
          icon="fa-users"
          color="#8b5cf6"
        />
        <StatCard
          label="Class Average"
          value={classAvg != null ? `${classAvg}%` : "—"}
          icon="fa-chart-bar"
          color="#06b6d4"
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.5fr 1fr",
          gap: 20,
          marginBottom: 20,
        }}
      >
        {/* Pending approvals */}
        <div className="card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <h3 style={{ fontWeight: 700 }}>⏳ Pending Approvals</h3>
            <button
              className="btn btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() => navigate("projects")}
            >
              <i className="fas fa-arrow-right" /> All Projects
            </button>
          </div>
          {pending.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "24px 0",
                color: "var(--sub)",
              }}
            >
              <i
                className="fas fa-check-double"
                style={{
                  fontSize: 32,
                  marginBottom: 10,
                  display: "block",
                  opacity: 0.25,
                  color: "#10b981",
                }}
              />{" "}
              All caught up! No pending reviews.
            </div>
          ) : (
            pending.slice(0, 6).map((p) => (
              <div
                key={p._id || p.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <div
                  style={{
                    width: 10,
                    height: 10,
                    background: "var(--warning)",
                    borderRadius: "50%",
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 13,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.title}
                  </div>
                  <div style={{ color: "var(--sub)", fontSize: 11 }}>
                    {p.owner_name} · {relTime(p.createdAt)}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn btn-success"
                    style={{ padding: "4px 10px", fontSize: 11 }}
                    title="Approve"
                    onClick={async () => {
                      try {
                        await api.patch(`/projects/${p._id || p.id}/status`, {
                          status: "approved",
                        });
                        showToast("Approved!");
                        onRefresh();
                      } catch (e) {
                        showToast(e.message, "error");
                      }
                    }}
                  >
                    <i className="fas fa-check" />
                  </button>
                  <button
                    className="btn btn-danger"
                    style={{ padding: "4px 10px", fontSize: 11 }}
                    title="Reject"
                    onClick={async () => {
                      const r = prompt("Rejection reason:");
                      if (r)
                        try {
                          await api.patch(`/projects/${p._id || p.id}/status`, {
                            status: "rejected",
                            rejection_reason: r,
                          });
                          showToast("Rejected");
                          onRefresh();
                        } catch (e) {
                          showToast(e.message, "error");
                        }
                    }}
                  >
                    <i className="fas fa-times" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Teacher Quick Actions */}
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>
            ⚡ Instructor Toolkit
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[
              {
                icon: "fa-users",
                label: "Student Roster",
                sub: "View all enrolled students",
                action: () => navigate("students"),
                color: "#6366f1",
              },
              {
                icon: "fa-chart-pie",
                label: "Analytics Report",
                sub: "Review class performance",
                action: () => navigate("analytics"),
                color: "#10b981",
              },
              {
                icon: "fa-star",
                label: "Grade Projects",
                sub: "Manage evaluations",
                action: () => navigate("grades-teacher"),
                color: "#f59e0b",
              },
              {
                icon: "fa-drafting-compass",
                label: "Rubric Builder",
                sub: "Build grading rubrics",
                action: () => navigate("rubric-builder"),
                color: "#8b5cf6",
              },
              {
                icon: "fa-file-chart-line",
                label: "Class Report",
                sub: "Export progress summary",
                action: () => navigate("class-report"),
                color: "#06b6d4",
              },
              {
                icon: "fa-bullhorn",
                label: "Post Announcement",
                sub: "Broadcast to all students",
                action: () => setModal({ type: "announcement" }),
                color: "#ef4444",
              },
            ].map((a) => (
              <button
                key={a.label}
                className="btn"
                onClick={a.action}
                style={{
                  justifyContent: "flex-start",
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                  padding: "10px 12px",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: a.color + "18",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <i
                    className={`fas ${a.icon}`}
                    style={{ color: a.color, fontSize: 13 }}
                  />
                </div>
                <div style={{ textAlign: "left" }}>
                  <div
                    style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.3 }}
                  >
                    {a.label}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--sub)" }}>
                    {a.sub}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Grade distribution + Recent updates */}
      <div
        style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr", gap: 20 }}
      >
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>
            🎓 Grade Distribution
          </h3>
          {grades.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "20px 0",
                color: "var(--sub)",
                fontSize: 13,
              }}
            >
              No grades submitted yet
            </div>
          ) : (
            gradeBands.map((letter) => {
              const count = grades.filter((g) => g.letter === letter).length;
              const pct = grades.length
                ? Math.round((count / grades.length) * 100)
                : 0;
              return (
                <div
                  key={letter}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginBottom: 10,
                  }}
                >
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      background: letterColor(letter) + "20",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 800,
                      fontSize: 14,
                      color: letterColor(letter),
                      flexShrink: 0,
                    }}
                  >
                    {letter}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        height: 8,
                        background: "var(--border)",
                        borderRadius: 4,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          background: letterColor(letter),
                          borderRadius: 4,
                          transition: "width .5s",
                        }}
                      />
                    </div>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "var(--sub)",
                      minWidth: 30,
                      textAlign: "right",
                    }}
                  >
                    {count}
                  </span>
                </div>
              );
            })
          )}
          {grades.length > 0 && (
            <button
              className="btn btn-outline"
              style={{
                width: "100%",
                justifyContent: "center",
                marginTop: 8,
                fontSize: 12,
              }}
              onClick={() => navigate("grades-teacher")}
            >
              <i className="fas fa-table" /> Full Gradebook
            </button>
          )}
        </div>

        <div className="card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <h3 style={{ fontWeight: 700 }}>📋 Recent Student Updates</h3>
            <button
              className="btn btn-secondary"
              style={{ fontSize: 12 }}
              onClick={() => navigate("monitoring")}
            >
              <i className="fas fa-expand-alt" /> Live Feed
            </button>
          </div>
          {recentUpdates.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "20px 0",
                color: "var(--sub)",
              }}
            >
              No updates yet
            </div>
          ) : (
            recentUpdates.slice(0, 5).map((u) => (
              <div
                key={u._id || u.id}
                style={{
                  display: "flex",
                  gap: 12,
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                  alignItems: "flex-start",
                }}
              >
                <Avatar name={u.author_name} size={34} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      {u.author_name}
                    </span>
                    <span style={{ color: "var(--sub)", fontSize: 11 }}>
                      {relTime(u.createdAt)}
                    </span>
                  </div>
                  <div
                    style={{
                      color: "var(--accent)",
                      fontSize: 11,
                      marginBottom: 3,
                    }}
                  >
                    {u.project_title}
                  </div>
                  <div
                    style={{
                      color: "var(--sub)",
                      fontSize: 13,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {u.message}
                  </div>
                  {u.progress_percentage != null && (
                    <div
                      style={{
                        marginTop: 4,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          width: 60,
                          height: 4,
                          background: "var(--border)",
                          borderRadius: 2,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${u.progress_percentage}%`,
                            height: "100%",
                            background: "var(--accent)",
                            borderRadius: 2,
                          }}
                        />
                      </div>
                      <span style={{ fontSize: 11, color: "var(--sub)" }}>
                        {u.progress_percentage}%
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENT DASHBOARD — personal learning hub
// ══════════════════════════════════════════════════════════════════════════════
function StudentDashboard({ user, projects, navigate }) {
  const [productivity, setProductivity] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [grades, setGrades] = useState([]);
  const [checklist, setChecklist] = useState([]);

  useEffect(() => {
    const uid = user?._id || user?.id;
    if (uid)
      api
        .get(`/productivity/${uid}`)
        .then(setProductivity)
        .catch(() => {});
    api
      .get("/announcements")
      .then(setAnnouncements)
      .catch(() => {});
    api
      .get("/grades/my")
      .then(setGrades)
      .catch(() => {});
    const saved = JSON.parse(
      localStorage.getItem(`pf_checklist_${uid}`) || "[]",
    );
    setChecklist(saved);
  }, [user]);

  const approved = projects.filter((p) => p.status === "approved");
  const pending = projects.filter((p) => p.status === "pending");
  const now = new Date();
  const upcoming = projects
    .filter((p) => {
      const d = new Date(p.expected_completion);
      return d > now && (d - now) / 86400000 <= 14;
    })
    .sort(
      (a, b) =>
        new Date(a.expected_completion) - new Date(b.expected_completion),
    );
  const avgGrade = grades.length
    ? Math.round(grades.reduce((s, g) => s + g.score, 0) / grades.length)
    : null;
  const bestGrade = grades.length
    ? grades.reduce((a, b) => (a.score > b.score ? a : b))
    : null;
  const openTasks = checklist.filter((t) => !t.done).length;
  const pinnedAnn = announcements.find((a) => a.pinned);
  const urgentAnn = announcements.find((a) => a.priority === "urgent");

  return (
    <div>
      {/* Pinned / Urgent announcement banner */}
      {(pinnedAnn || urgentAnn) &&
        (() => {
          const a = urgentAnn || pinnedAnn;
          return (
            <div
              style={{
                background:
                  a.priority === "urgent"
                    ? "linear-gradient(135deg,#ef4444,#dc2626)"
                    : "linear-gradient(135deg,#6366f1,#4f46e5)",
                borderRadius: 12,
                padding: "12px 20px",
                marginBottom: 20,
                color: "white",
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <i
                className={`fas ${a.priority === "urgent" ? "fa-exclamation-triangle" : "fa-thumbtack"}`}
                style={{ fontSize: 18, flexShrink: 0 }}
              />
              <div style={{ flex: 1 }}>
                <span style={{ fontWeight: 700 }}>
                  {a.priority === "urgent" ? "URGENT: " : ""}
                  {a.title}
                </span>
                <span style={{ opacity: 0.85, fontSize: 13, marginLeft: 8 }}>
                  {a.content?.substring(0, 80)}
                  {a.content?.length > 80 ? "..." : ""}
                </span>
              </div>
              <button
                className="btn"
                onClick={() => navigate("announcements")}
                style={{
                  background: "rgba(255,255,255,0.2)",
                  color: "white",
                  border: "none",
                  fontSize: 12,
                  padding: "5px 12px",
                }}
              >
                View
              </button>
            </div>
          );
        })()}

      {/* Welcome header */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 26, fontWeight: 800 }}>
          Hey, {user?.name?.split(" ")[0]} 👋
        </h1>
        <p style={{ color: "var(--sub)", marginTop: 4 }}>
          {new Date().toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </p>
      </div>

      {/* Stats */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
          gap: 14,
          marginBottom: 24,
        }}
      >
        <StatCard
          label="My Projects"
          value={projects.length}
          icon="fa-folder"
          color="#6366f1"
        />
        <StatCard
          label="Approved"
          value={approved.length}
          icon="fa-check-circle"
          color="#10b981"
        />
        <StatCard
          label="Pending"
          value={pending.length}
          icon="fa-clock"
          color="#f59e0b"
        />
        <StatCard
          label="Avg Grade"
          value={avgGrade != null ? `${avgGrade}%` : "—"}
          icon="fa-chart-bar"
          color="#8b5cf6"
        />
        <StatCard
          label="Open Tasks"
          value={openTasks}
          icon="fa-tasks"
          color="#06b6d4"
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.4fr 1fr",
          gap: 20,
          marginBottom: 20,
        }}
      >
        {/* My Projects list */}
        <div className="card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <h3 style={{ fontWeight: 700 }}>📁 My Projects</h3>
            <button
              className="btn btn-primary"
              style={{ fontSize: 12 }}
              onClick={() => navigate("projects")}
            >
              <i className="fas fa-plus" /> New
            </button>
          </div>
          {projects.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "24px 0",
                color: "var(--sub)",
              }}
            >
              <i
                className="fas fa-folder-open"
                style={{
                  fontSize: 32,
                  marginBottom: 10,
                  display: "block",
                  opacity: 0.25,
                }}
              />
              <p>
                No projects yet.
                <br />
                <strong
                  style={{ color: "var(--accent)", cursor: "pointer" }}
                  onClick={() => navigate("projects")}
                >
                  Submit your first project →
                </strong>
              </p>
            </div>
          ) : (
            projects.slice(0, 6).map((p) => (
              <div
                key={p._id || p.id}
                onClick={() => navigate("project-detail", p)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                  cursor: "pointer",
                }}
              >
                <div
                  style={{
                    width: 8,
                    height: 8,
                    background:
                      p.status === "approved"
                        ? "var(--success)"
                        : p.status === "pending"
                          ? "var(--warning)"
                          : "var(--danger)",
                    borderRadius: "50%",
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 13,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {p.title}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      marginTop: 2,
                    }}
                  >
                    <div
                      style={{
                        width: 70,
                        height: 4,
                        background: "var(--border)",
                        borderRadius: 2,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${p.completion_percentage || 0}%`,
                          height: "100%",
                          background: "var(--accent)",
                          borderRadius: 2,
                        }}
                      />
                    </div>
                    <span style={{ fontSize: 11, color: "var(--sub)" }}>
                      {p.completion_percentage || 0}%
                    </span>
                  </div>
                </div>
                <Badge status={p.status} />
              </div>
            ))
          )}
        </div>

        {/* Right column: productivity + quick actions */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Productivity ring */}
          {productivity && (
            <div className="card" style={{ textAlign: "center" }}>
              <h3 style={{ fontWeight: 700, marginBottom: 12 }}>
                ⚡ Productivity
              </h3>
              <div
                style={{
                  position: "relative",
                  display: "inline-block",
                  marginBottom: 8,
                }}
              >
                <svg width={100} height={100}>
                  <circle
                    cx={50}
                    cy={50}
                    r={42}
                    fill="none"
                    stroke="var(--border)"
                    strokeWidth={10}
                  />
                  <circle
                    cx={50}
                    cy={50}
                    r={42}
                    fill="none"
                    stroke={
                      productivity.score >= 70
                        ? "#10b981"
                        : productivity.score >= 40
                          ? "#f59e0b"
                          : "#ef4444"
                    }
                    strokeWidth={10}
                    strokeDasharray={`${(2 * Math.PI * 42 * productivity.score) / 100} ${2 * Math.PI * 42 * (1 - productivity.score / 100)}`}
                    strokeLinecap="round"
                    transform="rotate(-90 50 50)"
                  />
                </svg>
                <div
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%,-50%)",
                    fontWeight: 800,
                    fontSize: 22,
                    color: "var(--accent)",
                  }}
                >
                  {productivity.score}
                </div>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 6,
                  textAlign: "left",
                }}
              >
                {[
                  ["Updates", productivity.updates7, "#6366f1"],
                  ["Tasks", productivity.tasksCompleted, "#10b981"],
                  ["Streak", `${productivity.streakDays}d`, "#f59e0b"],
                  ["Avg%", `${productivity.avgProgress}%`, "#8b5cf6"],
                ].map(([l, v, c]) => (
                  <div
                    key={l}
                    style={{
                      background: "var(--bg)",
                      borderRadius: 8,
                      padding: "6px 10px",
                    }}
                  >
                    <div style={{ fontSize: 15, fontWeight: 700, color: c }}>
                      {v}
                    </div>
                    <div style={{ fontSize: 10, color: "var(--sub)" }}>{l}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Latest grade */}
          {grades.length > 0 && bestGrade && (
            <div className="card">
              <h3 style={{ fontWeight: 700, marginBottom: 10 }}>
                🏆 Best Grade
              </h3>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "var(--sub)",
                      marginBottom: 4,
                    }}
                  >
                    {bestGrade.project_title}
                  </div>
                  {bestGrade.feedback && (
                    <p
                      style={{
                        fontSize: 11,
                        color: "var(--sub)",
                        fontStyle: "italic",
                      }}
                    >
                      "{bestGrade.feedback?.substring(0, 55)}
                      {bestGrade.feedback?.length > 55 ? "…" : ""}"
                    </p>
                  )}
                </div>
                <div style={{ textAlign: "center", marginLeft: 12 }}>
                  <div
                    style={{
                      fontSize: 44,
                      fontWeight: 900,
                      color: letterColor(bestGrade.letter),
                      lineHeight: 1,
                    }}
                  >
                    {bestGrade.letter}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--sub)" }}>
                    {bestGrade.score}/100
                  </div>
                </div>
              </div>
              <button
                className="btn btn-outline"
                style={{
                  width: "100%",
                  justifyContent: "center",
                  marginTop: 10,
                  fontSize: 12,
                }}
                onClick={() => navigate("grades-student")}
              >
                View All Grades
              </button>
            </div>
          )}

          {/* Student Quick Actions */}
          <div className="card">
            <h3 style={{ fontWeight: 700, marginBottom: 12 }}>
              🚀 Quick Actions
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {[
                {
                  icon: "fa-sticky-note",
                  label: "Study Notes",
                  action: () => navigate("study-notes"),
                  color: "#6366f1",
                },
                {
                  icon: "fa-tasks",
                  label: "My Checklist",
                  action: () => navigate("checklist"),
                  color: "#10b981",
                },
                {
                  icon: "fa-calendar-alt",
                  label: "Deadline Calendar",
                  action: () => navigate("calendar"),
                  color: "#f59e0b",
                },
              ].map((a) => (
                <button
                  key={a.label}
                  className="btn"
                  onClick={a.action}
                  style={{
                    justifyContent: "flex-start",
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                    padding: "8px 12px",
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 6,
                      background: a.color + "18",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <i
                      className={`fas ${a.icon}`}
                      style={{ color: a.color, fontSize: 11 }}
                    />
                  </div>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>
                    {a.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Upcoming deadlines + Announcements */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>
            📅 Upcoming Deadlines
          </h3>
          {upcoming.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "16px 0",
                color: "var(--sub)",
                fontSize: 13,
              }}
            >
              No deadlines in the next 14 days 🎉
            </div>
          ) : (
            upcoming.map((p) => {
              const d = new Date(p.expected_completion);
              const days = Math.ceil((d - now) / 86400000);
              return (
                <div
                  key={p._id || p.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 0",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {p.title}
                    </div>
                    <div style={{ color: "var(--sub)", fontSize: 11 }}>
                      {fmtDate(p.expected_completion)}
                    </div>
                  </div>
                  <span
                    style={{
                      background:
                        days <= 3
                          ? "#fee2e2"
                          : days <= 7
                            ? "#fef3c7"
                            : "#dbeafe",
                      color:
                        days <= 3
                          ? "#991b1b"
                          : days <= 7
                            ? "#92400e"
                            : "#1e40af",
                      borderRadius: 8,
                      padding: "3px 10px",
                      fontSize: 12,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {days}d
                  </span>
                </div>
              );
            })
          )}
          <button
            className="btn btn-outline"
            style={{
              width: "100%",
              justifyContent: "center",
              marginTop: 12,
              fontSize: 13,
            }}
            onClick={() => navigate("calendar")}
          >
            <i className="fas fa-calendar-alt" /> Open Calendar
          </button>
        </div>

        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>
            📢 Announcements
          </h3>
          {announcements.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "16px 0",
                color: "var(--sub)",
                fontSize: 13,
              }}
            >
              No announcements
            </div>
          ) : (
            announcements.slice(0, 3).map((a) => (
              <div
                key={a._id || a.id}
                style={{
                  padding: "10px 0",
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  {a.priority === "urgent" && (
                    <span
                      style={{
                        background: "#fee2e2",
                        color: "#991b1b",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 10,
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      URGENT
                    </span>
                  )}
                  {a.pinned && (
                    <span
                      style={{
                        background: "#ede9fe",
                        color: "#6d28d9",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 10,
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      📌
                    </span>
                  )}
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{a.title}</div>
                </div>
                <div
                  style={{
                    color: "var(--sub)",
                    fontSize: 12,
                    marginTop: 4,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                  }}
                >
                  {a.content}
                </div>
                <div
                  style={{ color: "var(--sub)", fontSize: 11, marginTop: 4 }}
                >
                  {relTime(a.createdAt)}
                </div>
              </div>
            ))
          )}
          <button
            className="btn btn-outline"
            style={{
              width: "100%",
              justifyContent: "center",
              marginTop: 12,
              fontSize: 13,
            }}
            onClick={() => navigate("announcements")}
          >
            <i className="fas fa-bullhorn" /> All Announcements
          </button>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROJECTS VIEW
// ══════════════════════════════════════════════════════════════════════════════
function ProjectsView({
  user,
  projects,
  onRefresh,
  setModal,
  navigate,
  showToast,
}) {
  const [filter, setFilter] = useState("all");
  const isTeacher = ["teacher", "admin"].includes(user?.role);
  const filtered =
    filter === "all" ? projects : projects.filter((p) => p.status === filter);

  const handleDelete = async (p) => {
    if (!confirm(`Delete "${p.title}"?`)) return;
    try {
      await api.delete(`/projects/${p._id || p.id}`);
      showToast("Deleted");
      onRefresh();
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  return (
    <div>
      <SectionHeader
        title={isTeacher ? "All Projects" : "My Projects"}
        sub={
          isTeacher
            ? `${projects.length} total projects`
            : `${projects.length} submitted projects`
        }
        action={
          !isTeacher && (
            <button
              className="btn btn-primary"
              onClick={() =>
                setModal({ type: "submit-project", onDone: onRefresh })
              }
            >
              <i className="fas fa-plus" /> Submit Project
            </button>
          )
        }
      />
      <div
        style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}
      >
        {["all", "pending", "approved", "rejected"].map((f) => (
          <button
            key={f}
            className={`btn ${filter === f ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setFilter(f)}
            style={{ textTransform: "capitalize" }}
          >
            {f}
          </button>
        ))}
      </div>
      {filtered.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-folder-open" />
          <p>
            {filter === "all"
              ? "No projects yet"
              : "No projects with this status"}
          </p>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))",
            gap: 16,
          }}
        >
          {filtered.map((p) => (
            <ProjectCard
              key={p._id || p.id}
              project={p}
              user={user}
              navigate={navigate}
              setModal={setModal}
              onRefresh={onRefresh}
              onDelete={handleDelete}
              showToast={showToast}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectCard({
  project: p,
  user,
  navigate,
  setModal,
  onRefresh,
  onDelete,
  showToast,
}) {
  const isTeacher = ["teacher", "admin"].includes(user?.role);
  const ownerId = p.owner?._id
    ? p.owner._id.toString()
    : p.owner?._id?.toString?.() ||
      p.owner?.toString?.() ||
      p.owner_id?.toString?.() ||
      "";
  const userId = user?._id
    ? user._id.toString()
    : user?._id?.toString?.() || user?.id?.toString?.() || "";
  const isOwner = ownerId === userId;
  return (
    <div
      className="card"
      style={{ cursor: "pointer" }}
      onClick={() => navigate("project-detail", p)}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 12,
        }}
      >
        <h4
          style={{
            fontWeight: 700,
            fontSize: 15,
            flex: 1,
            marginRight: 10,
            lineHeight: 1.3,
          }}
        >
          {p.title}
        </h4>
        <Badge status={p.status} />
      </div>
      <p
        style={{
          color: "var(--sub)",
          fontSize: 13,
          marginBottom: 14,
          overflow: "hidden",
          textOverflow: "ellipsis",
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
        }}
      >
        {p.description}
      </p>
      <div style={{ marginBottom: 14 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginBottom: 4,
          }}
        >
          <span style={{ fontSize: 12, color: "var(--sub)" }}>Progress</span>
          <span style={{ fontSize: 12, fontWeight: 700 }}>
            {p.completion_percentage || 0}%
          </span>
        </div>
        <div className="progress-bar">
          <div
            className="progress-fill"
            style={{ width: `${p.completion_percentage || 0}%` }}
          />
        </div>
      </div>
      <div
        style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 14 }}
      >
        {(p.tech_stack || []).slice(0, 3).map((t, i) => (
          <span key={i} className="tag">
            {t}
          </span>
        ))}
        {(p.tech_stack || []).length > 3 && (
          <span className="tag">+{(p.tech_stack || []).length - 3}</span>
        )}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingTop: 10,
          borderTop: "1px solid var(--border)",
        }}
      >
        <span style={{ fontSize: 12, color: "var(--sub)" }}>
          <i className="fas fa-user" style={{ marginRight: 4 }} />
          {p.owner_name}
        </span>
        <div
          style={{ display: "flex", gap: 6 }}
          onClick={(e) => e.stopPropagation()}
        >
          {isTeacher && p.status === "pending" && (
            <>
              <button
                className="btn btn-success"
                style={{ padding: "4px 8px", fontSize: 11 }}
                onClick={() =>
                  api
                    .patch(`/projects/${p._id || p.id}/status`, {
                      status: "approved",
                    })
                    .then(() => {
                      showToast("Approved");
                      onRefresh();
                    })
                    .catch((e) => showToast(e.message, "error"))
                }
              >
                <i className="fas fa-check" />
              </button>
              <button
                className="btn btn-danger"
                style={{ padding: "4px 8px", fontSize: 11 }}
                onClick={() => {
                  const r = prompt("Reason:");
                  if (r)
                    api
                      .patch(`/projects/${p._id || p.id}/status`, {
                        status: "rejected",
                        rejection_reason: r,
                      })
                      .then(() => {
                        showToast("Rejected");
                        onRefresh();
                      })
                      .catch((e) => showToast(e.message, "error"));
                }}
              >
                <i className="fas fa-times" />
              </button>
            </>
          )}
          {isOwner && !isTeacher && (
            <button
              className="btn btn-primary"
              style={{ padding: "4px 8px", fontSize: 11 }}
              onClick={() =>
                setModal({
                  type: "post-update",
                  projectId: p._id || p.id,
                  onDone: onRefresh,
                })
              }
            >
              <i className="fas fa-upload" />
            </button>
          )}
          {(isOwner || isTeacher) && (
            <button
              className="btn btn-secondary"
              style={{ padding: "4px 8px", fontSize: 11 }}
              onClick={() =>
                setModal({
                  type: "edit-project",
                  project: p,
                  onDone: onRefresh,
                })
              }
            >
              <i className="fas fa-edit" />
            </button>
          )}
          {(isOwner || isTeacher) && (
            <button
              className="btn btn-danger"
              style={{ padding: "4px 8px", fontSize: 11 }}
              onClick={() => onDelete(p)}
            >
              <i className="fas fa-trash" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROJECT DETAIL
// ══════════════════════════════════════════════════════════════════════════════
function ProjectDetail({ user, project, setModal, showToast, navigate }) {
  const [tab, setTab] = useState("updates");
  const [updates, setUpdates] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const isTeacher = ["teacher", "admin"].includes(user?.role);
  const pid = project?._id || project?.id;

  useEffect(() => {
    if (pid) loadData();
  }, [pid]);
  const loadData = async () => {
    setLoading(true);
    try {
      const [u, t] = await Promise.all([
        api.get(`/updates/project/${pid}`),
        api.get(`/tasks/project/${pid}`),
      ]);
      setUpdates(u);
      setTasks(t);
    } catch {
    } finally {
      setLoading(false);
    }
  };
  const reviewProject = async (status, reason) => {
    try {
      await api.patch(`/projects/${pid}/status`, {
        status,
        rejection_reason: reason,
      });
      showToast(`Project ${status}`);
      navigate("projects");
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  if (!project) return null;
  return (
    <div>
      <button
        className="btn btn-secondary"
        style={{ marginBottom: 20 }}
        onClick={() => navigate("projects")}
      >
        <i className="fas fa-arrow-left" /> Back
      </button>
      <div className="card" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div style={{ flex: 1 }}>
            <h2 style={{ fontWeight: 800, fontSize: 22, marginBottom: 8 }}>
              {project.title}
            </h2>
            <p style={{ color: "var(--sub)", marginBottom: 12 }}>
              {project.description}
            </p>
            <div
              style={{
                display: "flex",
                gap: 16,
                flexWrap: "wrap",
                fontSize: 13,
                color: "var(--sub)",
              }}
            >
              <span>
                <i className="fas fa-user" style={{ marginRight: 4 }} />
                {project.owner_name}
              </span>
              <span>
                <i className="fas fa-building" style={{ marginRight: 4 }} />
                {project.department}
              </span>
              <span>
                <i className="fas fa-calendar" style={{ marginRight: 4 }} />
                Due: {fmtDate(project.expected_completion)}
              </span>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <Badge status={project.status} />
            {isTeacher && project.status === "pending" && (
              <>
                <button
                  className="btn btn-success"
                  onClick={() => reviewProject("approved", "")}
                >
                  <i className="fas fa-check" /> Approve
                </button>
                <button
                  className="btn btn-danger"
                  onClick={() => {
                    const r = prompt("Reason:");
                    if (r) reviewProject("rejected", r);
                  }}
                >
                  <i className="fas fa-times" /> Reject
                </button>
              </>
            )}
            {!isTeacher && (
              <button
                className="btn btn-primary"
                onClick={() =>
                  setModal({
                    type: "post-update",
                    projectId: pid,
                    onDone: loadData,
                  })
                }
              >
                <i className="fas fa-plus" /> Post Update
              </button>
            )}
          </div>
        </div>
        {project.tech_stack?.length > 0 && (
          <div
            style={{
              marginTop: 14,
              paddingTop: 14,
              borderTop: "1px solid var(--border)",
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
            }}
          >
            {project.tech_stack.map((t, i) => (
              <span key={i} className="tag">
                {t}
              </span>
            ))}
          </div>
        )}
        <div
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              Overall Progress
            </span>
            <span style={{ fontWeight: 700 }}>
              {project.completion_percentage || 0}%
            </span>
          </div>
          <div className="progress-bar" style={{ height: 10 }}>
            <div
              className="progress-fill"
              style={{ width: `${project.completion_percentage || 0}%` }}
            />
          </div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
        {["updates", "tasks"].map((t) => (
          <button
            key={t}
            className={`btn ${tab === t ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setTab(t)}
            style={{ textTransform: "capitalize" }}
          >
            {t}
          </button>
        ))}
      </div>
      {loading ? (
        <Spinner />
      ) : (
        <>
          {tab === "updates" && (
            <div>
              {!isTeacher && (
                <div style={{ marginBottom: 16, textAlign: "right" }}>
                  <button
                    className="btn btn-primary"
                    onClick={() =>
                      setModal({
                        type: "post-update",
                        projectId: pid,
                        onDone: loadData,
                      })
                    }
                  >
                    <i className="fas fa-plus" /> Post Update
                  </button>
                </div>
              )}
              {updates.length === 0 ? (
                <div className="empty-state">
                  <i className="fas fa-stream" />
                  <p>No updates yet</p>
                </div>
              ) : (
                updates.map((u) => (
                  <UpdateCard
                    key={u._id || u.id}
                    update={u}
                    user={user}
                    onRefresh={loadData}
                    showToast={showToast}
                  />
                ))
              )}
            </div>
          )}
          {tab === "tasks" && (
            <div>
              {!isTeacher && (
                <div style={{ marginBottom: 16, textAlign: "right" }}>
                  <button
                    className="btn btn-primary"
                    onClick={() =>
                      setModal({
                        type: "add-task",
                        projectId: pid,
                        onDone: loadData,
                      })
                    }
                  >
                    <i className="fas fa-plus" /> Add Task
                  </button>
                </div>
              )}
              {tasks.length === 0 ? (
                <div className="empty-state">
                  <i className="fas fa-tasks" />
                  <p>No tasks yet</p>
                </div>
              ) : (
                tasks.map((t) => (
                  <TaskCard
                    key={t._id || t.id}
                    task={t}
                    onRefresh={loadData}
                    showToast={showToast}
                  />
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function UpdateCard({ update: u, user, onRefresh, showToast }) {
  const moodEmoji = {
    excited: "🤩",
    happy: "😊",
    neutral: "😐",
    tired: "😴",
    stressed: "😰",
  };
  const canDelete =
    (u.author?._id || u.author || u.author_id) === (user?._id || user?.id) ||
    ["teacher", "admin"].includes(user?.role);
  const del = async () => {
    if (!confirm("Delete this update?")) return;
    try {
      await api.delete(`/updates/${u._id || u.id}`);
      showToast("Deleted");
      onRefresh();
    } catch (e) {
      showToast(e.message, "error");
    }
  };
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <Avatar name={u.author_name} size={38} />
          <div>
            <div style={{ fontWeight: 700 }}>
              {u.author_name} {moodEmoji[u.mood] || ""}
            </div>
            <div style={{ color: "var(--sub)", fontSize: 12 }}>
              {relTime(u.createdAt)}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div
            style={{
              background: "var(--accent)20",
              color: "var(--accent)",
              borderRadius: 8,
              padding: "4px 12px",
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            {u.progress_percentage}%
          </div>
          {canDelete && (
            <button
              className="btn btn-danger"
              style={{ padding: "4px 8px", fontSize: 11 }}
              onClick={del}
            >
              <i className="fas fa-trash" />
            </button>
          )}
        </div>
      </div>
      <p style={{ fontSize: 14, color: "var(--sub)", marginBottom: 8 }}>
        {u.message}
      </p>
      {(u.tasks_completed || []).length > 0 && (
        <div>
          {u.tasks_completed.map((t, i) => (
            <span key={i} className="tag">
              <i
                className="fas fa-check"
                style={{ marginRight: 4, color: "var(--success)" }}
              />
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function TaskCard({ task: t, onRefresh, showToast }) {
  const prioColor = { high: "#ef4444", medium: "#f59e0b", low: "#10b981" };
  const toggle = async () => {
    try {
      await api.patch(`/tasks/${t._id || t.id}/toggle`);
      onRefresh();
    } catch (e) {
      showToast(e.message, "error");
    }
  };
  return (
    <div
      className="card"
      style={{ marginBottom: 10, opacity: t.status === "completed" ? 0.65 : 1 }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <input
          type="checkbox"
          checked={t.status === "completed"}
          onChange={toggle}
          style={{ width: 18, height: 18, cursor: "pointer" }}
        />
        <div style={{ flex: 1 }}>
          <div
            style={{
              fontWeight: 600,
              textDecoration:
                t.status === "completed" ? "line-through" : "none",
            }}
          >
            {t.title}
          </div>
          {t.description && (
            <div style={{ color: "var(--sub)", fontSize: 13 }}>
              {t.description}
            </div>
          )}
        </div>
        <span
          style={{
            background: prioColor[t.priority] + "20",
            color: prioColor[t.priority],
            borderRadius: 6,
            padding: "2px 8px",
            fontSize: 11,
            fontWeight: 700,
            textTransform: "capitalize",
          }}
        >
          {t.priority}
        </span>
        {t.due_date && (
          <span style={{ color: "var(--sub)", fontSize: 11 }}>
            {fmtDate(t.due_date)}
          </span>
        )}
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEACHER — GRADES MANAGEMENT
// ══════════════════════════════════════════════════════════════════════════════
function GradesTeacherView({ projects, user, setModal, showToast }) {
  const [grades, setGrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState("date");
  const [filterLetter, setFilterLetter] = useState("all");

  const load = () => {
    setLoading(true);
    api
      .get("/grades/all")
      .then(setGrades)
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const deleteGrade = async (id) => {
    if (!confirm("Delete this grade?")) return;
    try {
      await api.delete(`/grades/${id}`);
      setGrades((g) => g.filter((x) => (x._id || x.id) !== id));
      showToast("Grade deleted");
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  if (loading) return <Spinner />;

  const avg = grades.length
    ? (grades.reduce((s, g) => s + g.score, 0) / grades.length).toFixed(1)
    : "—";
  const dist = gradeBands.map((l) => ({
    letter: l,
    count: grades.filter((g) => g.letter === l).length,
  }));
  const filtered =
    filterLetter === "all"
      ? grades
      : grades.filter((g) => g.letter === filterLetter);
  const sorted = [...filtered].sort((a, b) => {
    if (sortBy === "score") return b.score - a.score;
    if (sortBy === "name")
      return (a.student_name || "").localeCompare(b.student_name || "");
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return (
    <div>
      <SectionHeader
        title="Grades Management"
        sub="Review, add, and manage student project evaluations"
        action={
          <button
            className="btn btn-primary"
            onClick={() =>
              setModal({
                type: "grade-project",
                projects,
                showToast,
                onDone: load,
              })
            }
          >
            <i className="fas fa-plus" /> Grade Project
          </button>
        }
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))",
          gap: 14,
          marginBottom: 24,
        }}
      >
        <StatCard
          label="Total Graded"
          value={grades.length}
          icon="fa-star"
          color="#6366f1"
        />
        <StatCard
          label="Class Average"
          value={avg}
          icon="fa-chart-bar"
          color="#10b981"
        />
        {dist.map((d) => (
          <StatCard
            key={d.letter}
            label={`Grade ${d.letter}`}
            value={d.count}
            icon="fa-graduation-cap"
            color={letterColor(d.letter)}
          />
        ))}
      </div>

      <div
        style={{
          display: "flex",
          gap: 10,
          marginBottom: 16,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {["all", ...gradeBands].map((f) => (
            <button
              key={f}
              className={`btn ${filterLetter === f ? "btn-primary" : "btn-secondary"}`}
              style={{ minWidth: 42, justifyContent: "center" }}
              onClick={() => setFilterLetter(f)}
            >
              {f === "all" ? "All" : f}
            </button>
          ))}
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          style={{
            padding: "7px 12px",
            borderRadius: 8,
            fontSize: 13,
            marginLeft: "auto",
            width: "auto",
          }}
        >
          <option value="date">Sort: Date</option>
          <option value="score">Sort: Score</option>
          <option value="name">Sort: Student</option>
        </select>
      </div>

      {sorted.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-star" />
          <p>No grades yet. Click "Grade Project" to start.</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}
          >
            <thead>
              <tr style={{ background: "var(--bg)" }}>
                {[
                  "Student",
                  "Project",
                  "Score",
                  "Grade",
                  "Criteria Breakdown",
                  "Feedback",
                  "By",
                  "Date",
                  "",
                ].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "10px 14px",
                      textAlign: "left",
                      fontWeight: 700,
                      color: "var(--sub)",
                      fontSize: 12,
                      borderBottom: "2px solid var(--border)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((g) => (
                <tr
                  key={g._id || g.id}
                  style={{ borderBottom: "1px solid var(--border)" }}
                >
                  <td style={{ padding: "12px 14px", fontWeight: 600 }}>
                    {g.student_name}
                  </td>
                  <td
                    style={{
                      padding: "12px 14px",
                      color: "var(--sub)",
                      maxWidth: 160,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {g.project_title}
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 8 }}
                    >
                      <div
                        style={{
                          width: 50,
                          height: 6,
                          background: "var(--border)",
                          borderRadius: 3,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${g.score}%`,
                            height: "100%",
                            background: letterColor(g.letter),
                            borderRadius: 3,
                          }}
                        />
                      </div>
                      <span style={{ fontWeight: 700 }}>{g.score}</span>
                    </div>
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    <span
                      style={{
                        background: letterColor(g.letter) + "20",
                        color: letterColor(g.letter),
                        borderRadius: 6,
                        padding: "3px 10px",
                        fontWeight: 800,
                        fontSize: 14,
                      }}
                    >
                      {g.letter}
                    </span>
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    {g.criteria && (
                      <div
                        style={{ display: "flex", gap: 4, flexWrap: "wrap" }}
                      >
                        {Object.entries(g.criteria).map(([k, v]) => (
                          <span
                            key={k}
                            style={{
                              background: "var(--bg)",
                              border: "1px solid var(--border)",
                              borderRadius: 4,
                              padding: "2px 6px",
                              fontSize: 10,
                              fontWeight: 600,
                            }}
                            title={k}
                          >
                            {k.slice(0, 3).toUpperCase()}:{v}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td
                    style={{
                      padding: "12px 14px",
                      color: "var(--sub)",
                      maxWidth: 180,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {g.feedback || "—"}
                  </td>
                  <td
                    style={{
                      padding: "12px 14px",
                      color: "var(--sub)",
                      fontSize: 12,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {g.graded_by_name}
                  </td>
                  <td
                    style={{
                      padding: "12px 14px",
                      color: "var(--sub)",
                      fontSize: 12,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {fmtDate(g.createdAt)}
                  </td>
                  <td style={{ padding: "12px 14px" }}>
                    <button
                      className="btn btn-danger"
                      style={{ padding: "4px 8px", fontSize: 11 }}
                      onClick={() => deleteGrade(g._id || g.id)}
                    >
                      <i className="fas fa-trash" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEACHER — ANNOUNCEMENTS (Post/Edit/Delete)
// ══════════════════════════════════════════════════════════════════════════════
function TeacherAnnouncementsView({ user, setModal, showToast }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  const load = () => {
    api
      .get("/announcements")
      .then(setItems)
      .catch(() => {})
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const del = async (id) => {
    if (!confirm("Delete announcement?")) return;
    try {
      await api.delete(`/announcements/${id}`);
      setItems((a) => a.filter((x) => (x._id || x.id) !== id));
      showToast("Deleted");
    } catch (e) {
      showToast(e.message, "error");
    }
  };
  const priorityStyle = {
    urgent: { bg: "#fee2e2", color: "#991b1b" },
    normal: { bg: "#dbeafe", color: "#1e40af" },
    low: { bg: "#d1fae5", color: "#065f46" },
  };
  const filtered =
    filter === "all" ? items : items.filter((a) => a.priority === filter);

  if (loading) return <Spinner />;
  return (
    <div>
      <SectionHeader
        title="Announcements"
        sub="Broadcast messages to all enrolled students"
        action={
          <button
            className="btn btn-primary"
            onClick={() => setModal({ type: "announcement", onDone: load })}
          >
            <i className="fas fa-plus" /> New Announcement
          </button>
        }
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))",
          gap: 12,
          marginBottom: 24,
        }}
      >
        <StatCard
          label="Total"
          value={items.length}
          icon="fa-bullhorn"
          color="#6366f1"
        />
        <StatCard
          label="Urgent"
          value={items.filter((a) => a.priority === "urgent").length}
          icon="fa-exclamation-triangle"
          color="#ef4444"
        />
        <StatCard
          label="Pinned"
          value={items.filter((a) => a.pinned).length}
          icon="fa-thumbtack"
          color="#f59e0b"
        />
        <StatCard
          label="Normal"
          value={items.filter((a) => a.priority === "normal").length}
          icon="fa-bell"
          color="#10b981"
        />
      </div>

      <div
        style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}
      >
        {["all", "urgent", "normal", "low"].map((f) => (
          <button
            key={f}
            className={`btn ${filter === f ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setFilter(f)}
            style={{ textTransform: "capitalize" }}
          >
            {f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-bullhorn" />
          <p>
            No announcements
            {filter !== "all" ? ` with priority "${filter}"` : " yet"}
          </p>
        </div>
      ) : (
        filtered.map((a) => (
          <div
            key={a._id || a.id}
            className="card"
            style={{
              marginBottom: 14,
              borderLeft: `4px solid ${priorityStyle[a.priority]?.color || "#6366f1"}`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  {a.pinned && (
                    <span
                      style={{
                        background: "#ede9fe",
                        color: "#6d28d9",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      <i
                        className="fas fa-thumbtack"
                        style={{ marginRight: 4 }}
                      />
                      Pinned
                    </span>
                  )}
                  <span
                    style={{
                      background: priorityStyle[a.priority]?.bg,
                      color: priorityStyle[a.priority]?.color,
                      borderRadius: 6,
                      padding: "2px 8px",
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: "uppercase",
                    }}
                  >
                    {a.priority}
                  </span>
                  <h4 style={{ fontWeight: 700, fontSize: 16 }}>{a.title}</h4>
                </div>
                <p
                  style={{ color: "var(--sub)", fontSize: 14, lineHeight: 1.6 }}
                >
                  {a.content}
                </p>
                <div
                  style={{ color: "var(--sub)", fontSize: 12, marginTop: 8 }}
                >
                  Posted by {a.author_name} · {relTime(a.createdAt)}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button
                  className="btn btn-secondary"
                  style={{ padding: "5px 10px", fontSize: 12 }}
                  onClick={() =>
                    setModal({
                      type: "edit-announcement",
                      item: a,
                      onDone: load,
                    })
                  }
                >
                  <i className="fas fa-edit" /> Edit
                </button>
                <button
                  className="btn btn-danger"
                  style={{ padding: "5px 10px", fontSize: 12 }}
                  onClick={() => del(a._id || a.id)}
                >
                  <i className="fas fa-trash" />
                </button>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEACHER EXCLUSIVE — RUBRIC BUILDER
// Create and save custom grading rubrics with criteria and weight
// ══════════════════════════════════════════════════════════════════════════════
function RubricBuilderView({ showToast }) {
  const STORAGE_KEY = "pf_rubrics";
  const [rubrics, setRubrics] = useState(() =>
    JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"),
  );
  const [editing, setEditing] = useState(null); // null = list view, object = edit view
  const [form, setForm] = useState({ name: "", description: "", criteria: [] });
  const [newCrit, setNewCrit] = useState({
    name: "",
    maxPoints: 10,
    description: "",
  });

  const save = (list) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    setRubrics(list);
  };

  const startNew = () => {
    setForm({
      name: "",
      description: "",
      criteria: [
        {
          name: "Innovation",
          maxPoints: 10,
          description: "Creativity and originality of the solution",
        },
        {
          name: "Technical",
          maxPoints: 10,
          description: "Quality of code, architecture, and implementation",
        },
        {
          name: "Presentation",
          maxPoints: 10,
          description: "Clarity and professionalism of demo",
        },
        {
          name: "Teamwork",
          maxPoints: 10,
          description: "Collaboration and contribution balance",
        },
        {
          name: "Documentation",
          maxPoints: 10,
          description: "README, comments, and written material",
        },
      ],
    });
    setEditing("new");
  };
  const startEdit = (r) => {
    setForm(JSON.parse(JSON.stringify(r)));
    setEditing(r.id);
  };

  const addCriteria = () => {
    if (!newCrit.name.trim()) return;
    setForm((f) => ({
      ...f,
      criteria: [...f.criteria, { ...newCrit, id: Date.now() }],
    }));
    setNewCrit({ name: "", maxPoints: 10, description: "" });
  };
  const removeCriteria = (idx) =>
    setForm((f) => ({
      ...f,
      criteria: f.criteria.filter((_, i) => i !== idx),
    }));
  const updateCriteria = (idx, field, val) =>
    setForm((f) => {
      const c = [...f.criteria];
      c[idx] = { ...c[idx], [field]: val };
      return { ...f, criteria: c };
    });

  const saveRubric = () => {
    if (!form.name.trim())
      return showToast("Please enter a rubric name", "error");
    if (!form.criteria.length)
      return showToast("Add at least one criterion", "error");
    const total = form.criteria.reduce(
      (s, c) => s + (Number(c.maxPoints) || 0),
      0,
    );
    let updated;
    if (editing === "new") {
      const newRubric = {
        ...form,
        id: Date.now(),
        createdAt: new Date().toISOString(),
        totalPoints: total,
      };
      updated = [...rubrics, newRubric];
    } else {
      updated = rubrics.map((r) =>
        r.id === editing ? { ...form, id: editing, totalPoints: total } : r,
      );
    }
    save(updated);
    setEditing(null);
    showToast(editing === "new" ? "Rubric created!" : "Rubric updated!");
  };

  const deleteRubric = (id) => {
    if (!confirm("Delete this rubric?")) return;
    save(rubrics.filter((r) => r.id !== id));
    showToast("Rubric deleted");
  };

  const duplicateRubric = (r) => {
    const dup = {
      ...r,
      id: Date.now(),
      name: `${r.name} (Copy)`,
      createdAt: new Date().toISOString(),
    };
    save([...rubrics, dup]);
    showToast("Rubric duplicated!");
  };

  if (editing !== null) {
    const total = form.criteria.reduce(
      (s, c) => s + (Number(c.maxPoints) || 0),
      0,
    );
    return (
      <div>
        <button
          className="btn btn-secondary"
          style={{ marginBottom: 20 }}
          onClick={() => setEditing(null)}
        >
          <i className="fas fa-arrow-left" /> Back to Rubrics
        </button>
        <SectionHeader
          title={editing === "new" ? "Create New Rubric" : "Edit Rubric"}
          sub="Define criteria and point values for project evaluation"
        />
        <div className="card" style={{ marginBottom: 20 }}>
          <div style={{ marginBottom: 16 }}>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Rubric Name *
            </label>
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Standard Project Evaluation"
            />
          </div>
          <div>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Description
            </label>
            <textarea
              value={form.description}
              onChange={(e) =>
                setForm((f) => ({ ...f, description: e.target.value }))
              }
              placeholder="What is this rubric used for?"
              rows={2}
            />
          </div>
        </div>

        <div className="card" style={{ marginBottom: 20 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 16,
            }}
          >
            <h4 style={{ fontWeight: 700 }}>
              Criteria{" "}
              <span
                style={{ color: "var(--sub)", fontSize: 13, fontWeight: 400 }}
              >
                ({form.criteria.length} items · {total} total pts)
              </span>
            </h4>
          </div>
          {form.criteria.map((c, i) => (
            <div
              key={i}
              style={{
                display: "flex",
                gap: 10,
                alignItems: "flex-start",
                padding: "12px 0",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", gap: 10, marginBottom: 6 }}>
                  <input
                    value={c.name}
                    onChange={(e) => updateCriteria(i, "name", e.target.value)}
                    placeholder="Criterion name"
                    style={{ flex: 1 }}
                  />
                  <input
                    type="number"
                    value={c.maxPoints}
                    onChange={(e) =>
                      updateCriteria(i, "maxPoints", e.target.value)
                    }
                    min="1"
                    max="100"
                    style={{ width: 80 }}
                    placeholder="Points"
                  />
                </div>
                <input
                  value={c.description}
                  onChange={(e) =>
                    updateCriteria(i, "description", e.target.value)
                  }
                  placeholder="Description (optional)"
                  style={{ fontSize: 13 }}
                />
              </div>
              <button
                className="btn btn-danger"
                style={{ padding: "6px 10px", flexShrink: 0 }}
                onClick={() => removeCriteria(i)}
              >
                <i className="fas fa-times" />
              </button>
            </div>
          ))}
          <div
            style={{
              marginTop: 16,
              padding: 16,
              background: "var(--bg)",
              borderRadius: 10,
              border: "2px dashed var(--border)",
            }}
          >
            <div
              style={{
                fontWeight: 600,
                fontSize: 13,
                marginBottom: 10,
                color: "var(--sub)",
              }}
            >
              Add New Criterion
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <input
                value={newCrit.name}
                onChange={(e) =>
                  setNewCrit((n) => ({ ...n, name: e.target.value }))
                }
                placeholder="Criterion name *"
                style={{ flex: 2, minWidth: 140 }}
                onKeyDown={(e) => e.key === "Enter" && addCriteria()}
              />
              <input
                type="number"
                value={newCrit.maxPoints}
                onChange={(e) =>
                  setNewCrit((n) => ({ ...n, maxPoints: e.target.value }))
                }
                min="1"
                max="100"
                style={{ width: 80 }}
                placeholder="Max pts"
              />
              <input
                value={newCrit.description}
                onChange={(e) =>
                  setNewCrit((n) => ({ ...n, description: e.target.value }))
                }
                placeholder="Description"
                style={{ flex: 3, minWidth: 150 }}
              />
              <button className="btn btn-success" onClick={addCriteria}>
                <i className="fas fa-plus" /> Add
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
          <button
            className="btn btn-secondary"
            onClick={() => setEditing(null)}
          >
            Cancel
          </button>
          <button className="btn btn-primary" onClick={saveRubric}>
            <i className="fas fa-save" /> Save Rubric
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <SectionHeader
        title="Rubric Builder"
        sub="Create and manage grading rubrics for consistent project evaluation"
        action={
          <button className="btn btn-primary" onClick={startNew}>
            <i className="fas fa-plus" /> New Rubric
          </button>
        }
      />

      {rubrics.length === 0 ? (
        <div
          className="empty-state"
          style={{ cursor: "pointer" }}
          onClick={startNew}
        >
          <i
            className="fas fa-drafting-compass"
            style={{ fontSize: 48, marginBottom: 12 }}
          />
          <p style={{ fontSize: 16, fontWeight: 700 }}>No rubrics yet</p>
          <p style={{ color: "var(--sub)", marginTop: 4 }}>
            Click "New Rubric" or here to create your first grading rubric
          </p>
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill,minmax(320px,1fr))",
            gap: 16,
          }}
        >
          {rubrics.map((r) => (
            <div key={r.id} className="card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  marginBottom: 10,
                }}
              >
                <div>
                  <h4 style={{ fontWeight: 700, fontSize: 16 }}>{r.name}</h4>
                  {r.description && (
                    <p
                      style={{
                        color: "var(--sub)",
                        fontSize: 13,
                        marginTop: 3,
                      }}
                    >
                      {r.description}
                    </p>
                  )}
                </div>
                <span
                  style={{
                    background: "var(--accent)18",
                    color: "var(--accent)",
                    borderRadius: 8,
                    padding: "3px 10px",
                    fontWeight: 700,
                    fontSize: 13,
                    flexShrink: 0,
                  }}
                >
                  {r.totalPoints} pts
                </span>
              </div>
              <div style={{ marginBottom: 14 }}>
                {(r.criteria || []).map((c, i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "6px 0",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 500 }}>
                      {c.name}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: "var(--sub)",
                      }}
                    >
                      {c.maxPoints} pts
                    </span>
                  </div>
                ))}
              </div>
              <div
                style={{ color: "var(--sub)", fontSize: 11, marginBottom: 12 }}
              >
                {fmtDate(r.createdAt)}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, justifyContent: "center", fontSize: 12 }}
                  onClick={() => startEdit(r)}
                >
                  <i className="fas fa-edit" /> Edit
                </button>
                <button
                  className="btn btn-secondary"
                  style={{ fontSize: 12 }}
                  onClick={() => duplicateRubric(r)}
                  title="Duplicate"
                >
                  <i className="fas fa-copy" />
                </button>
                <button
                  className="btn btn-danger"
                  style={{ fontSize: 12 }}
                  onClick={() => deleteRubric(r.id)}
                >
                  <i className="fas fa-trash" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TEACHER EXCLUSIVE — CLASS REPORT
// Full exportable progress summary for the entire class
// ══════════════════════════════════════════════════════════════════════════════
function ClassReportView({ projects, analytics, onLoad }) {
  const [grades, setGrades] = useState([]);
  const [students, setStudents] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    onLoad();
    Promise.all([
      api.get("/grades/all").catch(() => []),
      api.get("/students").catch(() => []),
      api.get("/updates").catch(() => []),
    ])
      .then(([g, s, u]) => {
        setGrades(g);
        setStudents(s);
        setUpdates(u);
      })
      .finally(() => setLoading(false));
  }, []);

  const printReport = () => {
    window.print();
  };

  const exportCSV = () => {
    const rows = [
      [
        "Student",
        "Department",
        "Projects",
        "Approved",
        "Avg Grade",
        "Updates",
        "Status",
      ],
      ...students.map((s) => {
        const sp = projects.filter(
          (p) => (p.owner?._id || p.owner || p.owner_id) === s._id,
        );
        const sg = grades.filter(
          (g) => g.student_id === s._id || g.student_id === s._id,
        );
        const avgG = sg.length
          ? Math.round(sg.reduce((a, b) => a + b.score, 0) / sg.length)
          : "N/A";
        const upd = updates.filter(
          (u) => (u.author?._id || u.author || u.author_id) === s._id,
        ).length;
        return [
          s.name,
          s.department || "",
          sp.length,
          sp.filter((p) => p.status === "approved").length,
          avgG,
          upd,
          "Active",
        ];
      }),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `class-report-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <Spinner />;

  const stats = analytics?.stats || {};
  const avgScore = grades.length
    ? Math.round(grades.reduce((s, g) => s + g.score, 0) / grades.length)
    : 0;
  const completionRate = projects.length
    ? Math.round(
        (projects.filter((p) => p.status === "approved").length /
          projects.length) *
          100,
      )
    : 0;
  const activeStudents = students.filter((s) =>
    updates.some((u) => (u.author?._id || u.author || u.author_id) === s._id),
  ).length;
  const now = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div>
      <SectionHeader
        title="Class Progress Report"
        sub={`Generated ${now}`}
        action={
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn btn-outline" onClick={exportCSV}>
              <i className="fas fa-download" /> Export CSV
            </button>
            <button className="btn btn-primary" onClick={printReport}>
              <i className="fas fa-print" /> Print Report
            </button>
          </div>
        }
      />

      {/* Summary KPIs */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
          gap: 14,
          marginBottom: 28,
        }}
      >
        <StatCard
          label="Total Students"
          value={students.length}
          icon="fa-users"
          color="#6366f1"
        />
        <StatCard
          label="Active Students"
          value={activeStudents}
          icon="fa-user-check"
          color="#10b981"
        />
        <StatCard
          label="Total Projects"
          value={projects.length}
          icon="fa-folder-open"
          color="#8b5cf6"
        />
        <StatCard
          label="Completion Rate"
          value={`${completionRate}%`}
          icon="fa-chart-pie"
          color="#06b6d4"
        />
        <StatCard
          label="Class Avg Grade"
          value={`${avgScore}%`}
          icon="fa-graduation-cap"
          color="#f59e0b"
        />
        <StatCard
          label="Total Updates"
          value={updates.length}
          icon="fa-file-alt"
          color="#ef4444"
        />
      </div>

      {/* Grade distribution */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 20,
          marginBottom: 20,
        }}
      >
        <div className="card">
          <h4 style={{ fontWeight: 700, marginBottom: 16 }}>
            Grade Distribution
          </h4>
          {gradeBands.map((letter) => {
            const count = grades.filter((g) => g.letter === letter).length;
            const pct = grades.length
              ? Math.round((count / grades.length) * 100)
              : 0;
            return (
              <div
                key={letter}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  marginBottom: 10,
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: letterColor(letter) + "18",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 800,
                    color: letterColor(letter),
                    flexShrink: 0,
                  }}
                >
                  {letter}
                </div>
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginBottom: 3,
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 600 }}>
                      {pct}%
                    </span>
                    <span style={{ fontSize: 12, color: "var(--sub)" }}>
                      {count} student{count !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 8,
                      background: "var(--border)",
                      borderRadius: 4,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        background: letterColor(letter),
                        borderRadius: 4,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="card">
          <h4 style={{ fontWeight: 700, marginBottom: 16 }}>
            Project Status Breakdown
          </h4>
          {[
            ["approved", "#10b981"],
            ["pending", "#f59e0b"],
            ["rejected", "#ef4444"],
          ].map(([status, color]) => {
            const count = projects.filter((p) => p.status === status).length;
            const pct = projects.length
              ? Math.round((count / projects.length) * 100)
              : 0;
            return (
              <div
                key={status}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    background: color,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    flex: 1,
                    textTransform: "capitalize",
                    fontWeight: 600,
                    fontSize: 14,
                  }}
                >
                  {status}
                </span>
                <div style={{ flex: 2 }}>
                  <div
                    style={{
                      height: 8,
                      background: "var(--border)",
                      borderRadius: 4,
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        background: color,
                        borderRadius: 4,
                      }}
                    />
                  </div>
                </div>
                <span
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    minWidth: 50,
                    textAlign: "right",
                  }}
                >
                  {count} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-student table */}
      <div className="card">
        <h4 style={{ fontWeight: 700, marginBottom: 16 }}>
          Per-Student Summary
        </h4>
        <div style={{ overflowX: "auto" }}>
          <table
            style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}
          >
            <thead>
              <tr style={{ background: "var(--bg)" }}>
                {[
                  "#",
                  "Student",
                  "Dept",
                  "Projects",
                  "Approved",
                  "Avg Grade",
                  "Grades",
                  "Updates",
                ].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: "10px 12px",
                      textAlign: "left",
                      fontWeight: 700,
                      color: "var(--sub)",
                      fontSize: 12,
                      borderBottom: "2px solid var(--border)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {students.map((s, i) => {
                const sp = projects.filter(
                  (p) => (p.owner?._id || p.owner || p.owner_id) === s._id,
                );
                const sg = grades.filter((g) => g.student_id === s._id);
                const avgG = sg.length
                  ? Math.round(sg.reduce((a, b) => a + b.score, 0) / sg.length)
                  : null;
                const upd = updates.filter(
                  (u) => (u.author?._id || u.author || u.author_id) === s._id,
                ).length;
                return (
                  <tr
                    key={s._id}
                    style={{ borderBottom: "1px solid var(--border)" }}
                  >
                    <td
                      style={{
                        padding: "10px 12px",
                        color: "var(--sub)",
                        fontWeight: 600,
                      }}
                    >
                      #{i + 1}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <Avatar
                          name={s.name}
                          color={s.avatar_color}
                          size={28}
                        />
                        <span style={{ fontWeight: 600 }}>{s.name}</span>
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px", color: "var(--sub)" }}>
                      {s.department || "—"}
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        textAlign: "center",
                        fontWeight: 700,
                      }}
                    >
                      {sp.length}
                    </td>
                    <td style={{ padding: "10px 12px", textAlign: "center" }}>
                      <span
                        style={{
                          background: "#d1fae5",
                          color: "#065f46",
                          borderRadius: 6,
                          padding: "2px 8px",
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {sp.filter((p) => p.status === "approved").length}
                      </span>
                    </td>
                    <td style={{ padding: "10px 12px", textAlign: "center" }}>
                      {avgG != null ? (
                        <span
                          style={{
                            background:
                              letterColor(
                                getLetterGrade(avgG),
                              ) + "20",
                            color: letterColor(
                              getLetterGrade(avgG),
                            ),
                            borderRadius: 6,
                            padding: "2px 8px",
                            fontWeight: 700,
                          }}
                        >
                          {avgG}%
                        </span>
                      ) : (
                        <span style={{ color: "var(--sub)" }}>—</span>
                      )}
                    </td>
                    <td
                      style={{
                        padding: "10px 12px",
                        textAlign: "center",
                        fontWeight: 700,
                      }}
                    >
                      {sg.length}
                    </td>
                    <td style={{ padding: "10px 12px", textAlign: "center" }}>
                      <span
                        style={{
                          background: upd > 5 ? "#dbeafe" : "var(--bg)",
                          color: upd > 5 ? "#1e40af" : "var(--sub)",
                          borderRadius: 6,
                          padding: "2px 8px",
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {upd}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENT — GRADES VIEW
// ══════════════════════════════════════════════════════════════════════════════
function GradesStudentView({ user }) {
  const [grades, setGrades] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState("date");
  useEffect(() => {
    api
      .get("/grades/my")
      .then(setGrades)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner />;
  const avg = grades.length
    ? (grades.reduce((s, g) => s + g.score, 0) / grades.length).toFixed(1)
    : null;
  const best = grades.length
    ? grades.reduce((a, b) => (a.score > b.score ? a : b))
    : null;
  const sorted = [...grades].sort((a, b) =>
    sortBy === "score"
      ? b.score - a.score
      : new Date(b.createdAt) - new Date(a.createdAt),
  );

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: 22,
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div>
          <h2 style={{ fontWeight: 800, fontSize: 22 }}>My Grades</h2>
          <p style={{ color: "var(--sub)", marginTop: 3, fontSize: 14 }}>
            View all your project evaluations and teacher feedback
          </p>
        </div>
        {grades.length > 0 && (
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 13,
              width: "auto",
            }}
          >
            <option value="date">Sort: Latest First</option>
            <option value="score">Sort: Highest Score</option>
          </select>
        )}
      </div>

      {grades.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
            gap: 14,
            marginBottom: 24,
          }}
        >
          <StatCard
            label="Total Graded"
            value={grades.length}
            icon="fa-star"
            color="#6366f1"
          />
          <StatCard
            label="Average Score"
            value={`${avg}%`}
            icon="fa-chart-bar"
            color="#10b981"
          />
          {best && (
            <StatCard
              label="Best Score"
              value={`${best.score}%`}
              icon="fa-trophy"
              color="#f59e0b"
            />
          )}
          {best && (
            <StatCard
              label="Best Letter"
              value={best.letter}
              icon="fa-medal"
              color={letterColor(best.letter)}
            />
          )}
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-graduation-cap" />
          <p>
            No grades yet. Grades will appear here after your teacher reviews
            your projects.
          </p>
        </div>
      ) : (
        sorted.map((g) => (
          <div
            key={g._id || g.id}
            className="card"
            style={{
              marginBottom: 16,
              borderLeft: `4px solid ${letterColor(g.letter)}`,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                flexWrap: "wrap",
                gap: 12,
              }}
            >
              <div style={{ flex: 1 }}>
                <h4 style={{ fontWeight: 700, fontSize: 16, marginBottom: 4 }}>
                  {g.project_title}
                </h4>
                <div
                  style={{
                    color: "var(--sub)",
                    fontSize: 12,
                    marginBottom: 12,
                  }}
                >
                  Graded by {g.graded_by_name} · {fmtDate(g.createdAt)}
                </div>
                {g.feedback && (
                  <div
                    style={{
                      background: "var(--bg)",
                      borderRadius: 8,
                      padding: "10px 14px",
                      marginBottom: 14,
                      fontSize: 13,
                      borderLeft: "3px solid var(--border)",
                    }}
                  >
                    <strong style={{ color: "var(--text)" }}>
                      Teacher Feedback:{" "}
                    </strong>
                    <span style={{ color: "var(--sub)" }}>{g.feedback}</span>
                  </div>
                )}
                {g.criteria && Object.values(g.criteria).some((v) => v > 0) && (
                  <div>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: "var(--sub)",
                        marginBottom: 8,
                        textTransform: "uppercase",
                        letterSpacing: 0.5,
                      }}
                    >
                      Criteria Breakdown
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit,minmax(130px,1fr))",
                        gap: 8,
                      }}
                    >
                      {Object.entries(g.criteria).map(([k, v]) => (
                        <div
                          key={k}
                          style={{
                            background: "var(--bg)",
                            borderRadius: 8,
                            padding: "8px 10px",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              marginBottom: 5,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 11,
                                color: "var(--sub)",
                                textTransform: "capitalize",
                              }}
                            >
                              {k}
                            </span>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color:
                                  v >= 8
                                    ? "#10b981"
                                    : v >= 5
                                      ? "#f59e0b"
                                      : "#ef4444",
                              }}
                            >
                              {v}/10
                            </span>
                          </div>
                          <div
                            style={{
                              height: 5,
                              background: "var(--border)",
                              borderRadius: 3,
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                width: `${v * 10}%`,
                                height: "100%",
                                background:
                                  v >= 8
                                    ? "#10b981"
                                    : v >= 5
                                      ? "#f59e0b"
                                      : "#ef4444",
                                borderRadius: 3,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div style={{ textAlign: "center", minWidth: 90 }}>
                <div
                  style={{
                    fontSize: 56,
                    fontWeight: 900,
                    color: letterColor(g.letter),
                    lineHeight: 1,
                  }}
                >
                  {g.letter}
                </div>
                <div
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    color: "var(--sub)",
                    marginTop: 4,
                  }}
                >
                  {g.score}/100
                </div>
                <div style={{ marginTop: 8, width: 80, margin: "8px auto 0" }}>
                  <div className="progress-bar">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${g.score}%`,
                        background: letterColor(g.letter),
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENT — DEADLINE CALENDAR
// ══════════════════════════════════════════════════════════════════════════════
function CalendarView({ user, projects }) {
  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState(null);
  const now = new Date();

  const y = month.getFullYear(),
    m = month.getMonth();
  const firstDay = new Date(y, m, 1).getDay();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const monthName = month.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const deadlineMap = {};
  projects.forEach((p) => {
    if (!p.expected_completion) return;
    const d = new Date(p.expected_completion);
    if (d.getFullYear() === y && d.getMonth() === m) {
      const day = d.getDate();
      if (!deadlineMap[day]) deadlineMap[day] = [];
      deadlineMap[day].push(p);
    }
  });

  const prevMonth = () => {
    setSelected(null);
    setMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1));
  };
  const nextMonth = () => {
    setSelected(null);
    setMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1));
  };
  const toToday = () => {
    setMonth(new Date());
    setSelected(null);
  };

  const statusColor = {
    approved: "#10b981",
    pending: "#f59e0b",
    rejected: "#ef4444",
  };

  return (
    <div>
      <SectionHeader
        title="Deadline Calendar"
        sub="All your project due dates in one place"
      />
      <div
        style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 20 }}
      >
        <div className="card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 20,
            }}
          >
            <button className="btn btn-secondary" onClick={prevMonth}>
              <i className="fas fa-chevron-left" />
            </button>
            <div style={{ textAlign: "center" }}>
              <h3 style={{ fontWeight: 700, fontSize: 18 }}>{monthName}</h3>
              <button
                className="btn btn-outline"
                style={{ fontSize: 11, padding: "3px 10px", marginTop: 4 }}
                onClick={toToday}
              >
                Today
              </button>
            </div>
            <button className="btn btn-secondary" onClick={nextMonth}>
              <i className="fas fa-chevron-right" />
            </button>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(7,1fr)",
              gap: 4,
              marginBottom: 8,
            }}
          >
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div
                key={d}
                style={{
                  textAlign: "center",
                  fontSize: 11,
                  fontWeight: 700,
                  color: "var(--sub)",
                  padding: "6px 0",
                }}
              >
                {d}
              </div>
            ))}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(7,1fr)",
              gap: 4,
            }}
          >
            {Array(firstDay)
              .fill(null)
              .map((_, i) => (
                <div key={`e${i}`} />
              ))}
            {Array(daysInMonth)
              .fill(null)
              .map((_, i) => {
                const day = i + 1;
                const date = new Date(y, m, day);
                const isToday = date.toDateString() === now.toDateString();
                const isSel = selected === day;
                const deadlines = deadlineMap[day] || [];
                const isPast = date < now && !isToday;
                return (
                  <div
                    key={day}
                    onClick={() => setSelected(isSel ? null : day)}
                    style={{
                      minHeight: 72,
                      background: isSel
                        ? "var(--accent)"
                        : "isToday"
                          ? "var(--accent)10"
                          : deadlines.length
                            ? "var(--accent)06"
                            : "var(--bg)",
                      borderRadius: 8,
                      padding: "6px 8px",
                      border: isToday
                        ? `2px solid var(--accent)`
                        : isSel
                          ? `2px solid var(--accent)`
                          : "1px solid var(--border)",
                      opacity: isPast ? 0.5 : 1,
                      cursor: deadlines.length ? "pointer" : "default",
                      transition: "all .15s",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: isToday || isSel ? 800 : 500,
                        fontSize: 13,
                        color: isToday
                          ? "var(--accent)"
                          : isSel
                            ? "var(--accent)"
                            : "var(--text)",
                        marginBottom: 4,
                      }}
                    >
                      {day}
                    </div>
                    {deadlines.map((p, pi) => (
                      <div
                        key={pi}
                        style={{
                          fontSize: 9,
                          fontWeight: 700,
                          color: "white",
                          background: statusColor[p.status] || "#6366f1",
                          borderRadius: 3,
                          padding: "2px 4px",
                          marginBottom: 2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={p.title}
                      >
                        {p.title}
                      </div>
                    ))}
                  </div>
                );
              })}
          </div>
        </div>

        {/* Side panel */}
        <div style={{ width: 260 }}>
          {selected && deadlineMap[selected] ? (
            <div className="card">
              <h4 style={{ fontWeight: 700, marginBottom: 12 }}>
                {new Date(y, m, selected).toLocaleDateString("en-US", {
                  month: "long",
                  day: "numeric",
                })}
              </h4>
              {deadlineMap[selected].map((p, i) => (
                <div
                  key={i}
                  style={{
                    padding: "10px 0",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      alignItems: "center",
                      marginBottom: 4,
                    }}
                  >
                    <div
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        background: statusColor[p.status],
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      {p.title}
                    </span>
                  </div>
                  <div className="progress-bar" style={{ marginTop: 4 }}>
                    <div
                      className="progress-fill"
                      style={{ width: `${p.completion_percentage || 0}%` }}
                    />
                  </div>
                  <span style={{ fontSize: 11, color: "var(--sub)" }}>
                    {p.completion_percentage || 0}% complete
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="card">
              <h4 style={{ fontWeight: 700, marginBottom: 12 }}>📅 Upcoming</h4>
              {projects
                .filter((p) => new Date(p.expected_completion) > now)
                .sort(
                  (a, b) =>
                    new Date(a.expected_completion) -
                    new Date(b.expected_completion),
                )
                .slice(0, 8)
                .map((p) => {
                  const days = Math.ceil(
                    (new Date(p.expected_completion) - now) / 86400000,
                  );
                  return (
                    <div
                      key={p._id || p.id}
                      style={{
                        padding: "8px 0",
                        borderBottom: "1px solid var(--border)",
                      }}
                    >
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 12,
                          marginBottom: 2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {p.title}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <span style={{ fontSize: 11, color: "var(--sub)" }}>
                          {fmtDate(p.expected_completion)}
                        </span>
                        <span
                          style={{
                            background:
                              days <= 3
                                ? "#fee2e2"
                                : days <= 7
                                  ? "#fef3c7"
                                  : "#dbeafe",
                            color:
                              days <= 3
                                ? "#991b1b"
                                : days <= 7
                                  ? "#92400e"
                                  : "#1e40af",
                            borderRadius: 6,
                            padding: "1px 7px",
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          {days}d
                        </span>
                      </div>
                    </div>
                  );
                })}
              {projects.filter((p) => new Date(p.expected_completion) > now)
                .length === 0 && (
                <div
                  style={{
                    color: "var(--sub)",
                    fontSize: 13,
                    textAlign: "center",
                    padding: "12px 0",
                  }}
                >
                  No upcoming deadlines 🎉
                </div>
              )}
            </div>
          )}
          <div className="card" style={{ marginTop: 12 }}>
            <h4 style={{ fontWeight: 600, marginBottom: 10, fontSize: 13 }}>
              Legend
            </h4>
            {[
              ["Approved", "#10b981"],
              ["Pending", "#f59e0b"],
              ["Rejected", "#ef4444"],
            ].map(([l, c]) => (
              <div
                key={l}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <div
                  style={{
                    width: 10,
                    height: 10,
                    background: c,
                    borderRadius: 2,
                  }}
                />
                <span style={{ fontSize: 12 }}>{l}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENT — ANNOUNCEMENTS (read-only, styled differently)
// ══════════════════════════════════════════════════════════════════════════════
function StudentAnnouncementsView() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    api
      .get("/announcements")
      .then(setItems)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const priorityStyle = {
    urgent: {
      bg: "#fee2e2",
      color: "#991b1b",
      icon: "fa-exclamation-triangle",
    },
    normal: { bg: "#dbeafe", color: "#1e40af", icon: "fa-bell" },
    low: { bg: "#d1fae5", color: "#065f46", icon: "fa-info-circle" },
  };
  const filtered =
    filter === "all"
      ? items
      : filter === "pinned"
        ? items.filter((a) => a.pinned)
        : items.filter((a) => a.priority === filter);

  if (loading) return <Spinner />;
  return (
    <div>
      <SectionHeader
        title="Announcements"
        sub="Messages from your instructor"
      />
      <div
        style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}
      >
        {[
          ["all", "All"],
          ["pinned", "📌 Pinned"],
          ["urgent", "🔴 Urgent"],
          ["normal", "🔵 Normal"],
          ["low", "🟢 Low"],
        ].map(([f, label]) => (
          <button
            key={f}
            className={`btn ${filter === f ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setFilter(f)}
            style={{ fontSize: 13 }}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-bell-slash" />
          <p>
            No announcements{filter !== "all" ? " in this category" : " yet"}
          </p>
        </div>
      ) : (
        filtered.map((a) => (
          <div
            key={a._id || a.id}
            className="card"
            style={{
              marginBottom: 16,
              borderTop: `3px solid ${priorityStyle[a.priority]?.color || "#6366f1"}`,
            }}
          >
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 10,
                  background: priorityStyle[a.priority]?.bg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <i
                  className={`fas ${priorityStyle[a.priority]?.icon || "fa-bell"}`}
                  style={{
                    color: priorityStyle[a.priority]?.color,
                    fontSize: 16,
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 6,
                    flexWrap: "wrap",
                  }}
                >
                  {a.pinned && (
                    <span
                      style={{
                        background: "#ede9fe",
                        color: "#6d28d9",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 11,
                        fontWeight: 700,
                      }}
                    >
                      📌 Pinned
                    </span>
                  )}
                  <span
                    style={{
                      background: priorityStyle[a.priority]?.bg,
                      color: priorityStyle[a.priority]?.color,
                      borderRadius: 6,
                      padding: "2px 8px",
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: "uppercase",
                    }}
                  >
                    {a.priority}
                  </span>
                </div>
                <h4 style={{ fontWeight: 700, fontSize: 17, marginBottom: 8 }}>
                  {a.title}
                </h4>
                <p
                  style={{ color: "var(--sub)", fontSize: 14, lineHeight: 1.7 }}
                >
                  {a.content}
                </p>
                <div
                  style={{
                    color: "var(--sub)",
                    fontSize: 12,
                    marginTop: 10,
                    display: "flex",
                    gap: 12,
                  }}
                >
                  <span>
                    <i className="fas fa-user" style={{ marginRight: 4 }} />
                    {a.author_name}
                  </span>
                  <span>
                    <i className="fas fa-clock" style={{ marginRight: 4 }} />
                    {relTime(a.createdAt)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENT EXCLUSIVE — STUDY NOTES
// Per-project private notes with rich text
// ══════════════════════════════════════════════════════════════════════════════
function StudyNotesView({ user, projects, showToast }) {
  const uid = user?._id || user?.id;
  const STORAGE_KEY = `pf_notes_${uid}`;
  const [notes, setNotes] = useState(() =>
    JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"),
  );
  const [activeProject, setActiveProject] = useState(
    projects[0]?._id || projects[0]?.id || null,
  );
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const textRef = useRef(null);

  const currentNote = notes[activeProject] || "";
  const wordCount = draft.trim().split(/\s+/).filter(Boolean).length;

  const selectProject = (pid) => {
    if (editing) {
      if (!confirm("Discard unsaved changes?")) return;
    }
    setActiveProject(pid);
    setEditing(false);
  };

  const startEdit = () => {
    setDraft(currentNote);
    setEditing(true);
    setTimeout(() => textRef.current?.focus(), 50);
  };
  const saveNote = () => {
    const updated = { ...notes, [activeProject]: draft };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    setNotes(updated);
    setEditing(false);
    showToast("Note saved!");
  };
  const deleteNote = () => {
    if (!confirm("Delete note for this project?")) return;
    const updated = { ...notes };
    delete updated[activeProject];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    setNotes(updated);
    showToast("Note deleted");
  };

  const projectObj = projects.find((p) => (p._id || p.id) === activeProject);
  const notesCount = Object.keys(notes).filter((k) => notes[k]).length;

  return (
    <div>
      <SectionHeader
        title="Study Notes"
        sub="Private notes for each of your projects — only you can see these"
      />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "220px 1fr",
          gap: 20,
          minHeight: 500,
        }}
      >
        {/* Project list */}
        <div>
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div
              style={{
                padding: "12px 14px",
                borderBottom: "1px solid var(--border)",
                background: "var(--bg)",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13 }}>📁 Projects</div>
              <div style={{ color: "var(--sub)", fontSize: 11, marginTop: 2 }}>
                {notesCount} note{notesCount !== 1 ? "s" : ""}
              </div>
            </div>
            {projects.length === 0 ? (
              <div
                style={{
                  padding: "20px 14px",
                  color: "var(--sub)",
                  fontSize: 13,
                  textAlign: "center",
                }}
              >
                No projects yet
              </div>
            ) : (
              projects.map((p) => {
                const pid = p._id || p.id;
                const hasNote = !!notes[pid]?.trim();
                const isActive = pid === activeProject;
                return (
                  <div
                    key={pid}
                    onClick={() => selectProject(pid)}
                    style={{
                      padding: "10px 14px",
                      cursor: "pointer",
                      borderBottom: "1px solid var(--border)",
                      background: isActive ? "var(--accent)10" : "transparent",
                      borderLeft: isActive
                        ? "3px solid var(--accent)"
                        : "3px solid transparent",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div
                        style={{
                          fontWeight: isActive ? 700 : 500,
                          fontSize: 13,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          flex: 1,
                          marginRight: 4,
                        }}
                      >
                        {p.title}
                      </div>
                      {hasNote && (
                        <span
                          title="Has notes"
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            background: "var(--accent)",
                            flexShrink: 0,
                            display: "block",
                          }}
                        />
                      )}
                    </div>
                    <div
                      style={{
                        color: "var(--sub)",
                        fontSize: 11,
                        marginTop: 2,
                        textTransform: "capitalize",
                      }}
                    >
                      {p.status}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Note editor */}
        <div
          className="card"
          style={{ display: "flex", flexDirection: "column" }}
        >
          {!activeProject ? (
            <div
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--sub)",
                flexDirection: "column",
                gap: 12,
              }}
            >
              <i
                className="fas fa-sticky-note"
                style={{ fontSize: 48, opacity: 0.2 }}
              />
              <p>Select a project to view or edit notes</p>
            </div>
          ) : (
            <>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                  paddingBottom: 14,
                  borderBottom: "1px solid var(--border)",
                }}
              >
                <div>
                  <h4 style={{ fontWeight: 700, fontSize: 16 }}>
                    {projectObj?.title || "Project"}
                  </h4>
                  <div
                    style={{ color: "var(--sub)", fontSize: 12, marginTop: 2 }}
                  >
                    {editing
                      ? `${wordCount} word${wordCount !== 1 ? "s" : ""} · editing`
                      : currentNote
                        ? `${currentNote.trim().split(/\s+/).filter(Boolean).length} words`
                        : "No notes yet"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {!editing ? (
                    <>
                      <button className="btn btn-primary" onClick={startEdit}>
                        <i className="fas fa-edit" />{" "}
                        {currentNote ? "Edit" : "Add Note"}
                      </button>
                      {currentNote && (
                        <button
                          className="btn btn-danger"
                          style={{ padding: "7px 12px" }}
                          onClick={deleteNote}
                        >
                          <i className="fas fa-trash" />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        className="btn btn-secondary"
                        onClick={() => setEditing(false)}
                      >
                        Cancel
                      </button>
                      <button className="btn btn-success" onClick={saveNote}>
                        <i className="fas fa-save" /> Save
                      </button>
                    </>
                  )}
                </div>
              </div>
              {editing ? (
                <textarea
                  ref={textRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write your study notes here...&#10;&#10;• Key concepts to remember&#10;• What you've learned&#10;• Next steps&#10;• Questions to ask your teacher"
                  style={{
                    flex: 1,
                    minHeight: 380,
                    resize: "none",
                    fontSize: 14,
                    lineHeight: 1.8,
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    padding: 16,
                    background: "var(--bg)",
                    fontFamily: "inherit",
                  }}
                />
              ) : (
                <div
                  style={{
                    flex: 1,
                    fontSize: 14,
                    lineHeight: 1.8,
                    color: currentNote ? "var(--text)" : "var(--sub)",
                    whiteSpace: "pre-wrap",
                    overflowY: "auto",
                    padding: "4px 0",
                  }}
                >
                  {currentNote || (
                    <span style={{ fontStyle: "italic" }}>
                      No notes for this project yet. Click "Add Note" to start.
                    </span>
                  )}
                </div>
              )}
              <div
                style={{
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: "1px solid var(--border)",
                  fontSize: 11,
                  color: "var(--sub)",
                  display: "flex",
                  gap: 16,
                }}
              >
                <span>
                  <i className="fas fa-lock" style={{ marginRight: 4 }} />
                  Private — only visible to you
                </span>
                <span>
                  <i className="fas fa-database" style={{ marginRight: 4 }} />
                  Stored locally in your browser
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENT EXCLUSIVE — PERSONAL CHECKLIST
// Personal to-do list with categories, priorities and completion tracking
// ══════════════════════════════════════════════════════════════════════════════
function PersonalChecklistView({ user, showToast }) {
  const uid = user?._id || user?.id;
  const STORAGE_KEY = `pf_checklist_${uid}`;
  const [tasks, setTasks] = useState(() =>
    JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"),
  );
  const [filter, setFilter] = useState("all");
  const [newTask, setNewTask] = useState({
    text: "",
    category: "study",
    priority: "medium",
    dueDate: "",
  });
  const [adding, setAdding] = useState(false);

  const persist = (list) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    setTasks(list);
  };

  const addTask = () => {
    if (!newTask.text.trim())
      return showToast("Enter a task description", "error");
    persist([
      ...tasks,
      {
        ...newTask,
        id: Date.now(),
        done: false,
        createdAt: new Date().toISOString(),
      },
    ]);
    setNewTask({
      text: "",
      category: "study",
      priority: "medium",
      dueDate: "",
    });
    setAdding(false);
    showToast("Task added!");
  };
  const toggleTask = (id) =>
    persist(tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  const deleteTask = (id) => persist(tasks.filter((t) => t.id !== id));
  const clearDone = () => {
    if (!confirm("Remove all completed tasks?")) return;
    persist(tasks.filter((t) => !t.done));
    showToast("Cleared!");
  };

  const categories = {
    study: "📚 Study",
    project: "🚀 Project",
    exam: "📝 Exam",
    meeting: "👥 Meeting",
    other: "⭐ Other",
  };
  const prioColor = { high: "#ef4444", medium: "#f59e0b", low: "#10b981" };

  const filtered = tasks.filter((t) => {
    if (filter === "done") return t.done;
    if (filter === "pending") return !t.done;
    if (filter === "high") return t.priority === "high" && !t.done;
    return true;
  });
  const doneCount = tasks.filter((t) => t.done).length;
  const pendingCount = tasks.filter((t) => !t.done).length;
  const highCount = tasks.filter(
    (t) => t.priority === "high" && !t.done,
  ).length;
  const now = new Date();

  return (
    <div>
      <SectionHeader
        title="Personal Checklist"
        sub="Your private task list — organize study, projects, and goals"
      />

      {/* Stats */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))",
          gap: 14,
          marginBottom: 24,
        }}
      >
        <StatCard
          label="Total Tasks"
          value={tasks.length}
          icon="fa-list"
          color="#6366f1"
        />
        <StatCard
          label="Pending"
          value={pendingCount}
          icon="fa-hourglass-half"
          color="#f59e0b"
        />
        <StatCard
          label="Completed"
          value={doneCount}
          icon="fa-check-double"
          color="#10b981"
        />
        <StatCard
          label="High Priority"
          value={highCount}
          icon="fa-exclamation"
          color="#ef4444"
        />
      </div>

      {/* Add task form */}
      <div className="card" style={{ marginBottom: 20 }}>
        {!adding ? (
          <button
            className="btn btn-primary"
            onClick={() => setAdding(true)}
            style={{ width: "100%", justifyContent: "center" }}
          >
            <i className="fas fa-plus" /> Add New Task
          </button>
        ) : (
          <div>
            <div style={{ fontWeight: 700, marginBottom: 14 }}>New Task</div>
            <div style={{ marginBottom: 12 }}>
              <input
                value={newTask.text}
                onChange={(e) =>
                  setNewTask((n) => ({ ...n, text: e.target.value }))
                }
                placeholder="What do you need to do?"
                autoFocus
                onKeyDown={(e) => e.key === "Enter" && addTask()}
              />
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr 1fr",
                gap: 10,
                marginBottom: 14,
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Category
                </label>
                <select
                  value={newTask.category}
                  onChange={(e) =>
                    setNewTask((n) => ({ ...n, category: e.target.value }))
                  }
                >
                  {Object.entries(categories).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Priority
                </label>
                <select
                  value={newTask.priority}
                  onChange={(e) =>
                    setNewTask((n) => ({ ...n, priority: e.target.value }))
                  }
                >
                  <option value="high">🔴 High</option>
                  <option value="medium">🟡 Medium</option>
                  <option value="low">🟢 Low</option>
                </select>
              </div>
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  Due Date
                </label>
                <input
                  type="date"
                  value={newTask.dueDate}
                  onChange={(e) =>
                    setNewTask((n) => ({ ...n, dueDate: e.target.value }))
                  }
                />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                className="btn btn-secondary"
                onClick={() => setAdding(false)}
              >
                Cancel
              </button>
              <button className="btn btn-success" onClick={addTask}>
                <i className="fas fa-plus" /> Add Task
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 16,
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {[
            ["all", "All"],
            ["pending", "Pending"],
            ["done", "Done"],
            ["high", "🔴 High Priority"],
          ].map(([f, label]) => (
            <button
              key={f}
              className={`btn ${filter === f ? "btn-primary" : "btn-secondary"}`}
              style={{ fontSize: 12 }}
              onClick={() => setFilter(f)}
            >
              {label}
            </button>
          ))}
        </div>
        {doneCount > 0 && (
          <button
            className="btn btn-outline"
            style={{ fontSize: 12 }}
            onClick={clearDone}
          >
            <i className="fas fa-broom" /> Clear Done ({doneCount})
          </button>
        )}
      </div>

      {/* Task list */}
      {filtered.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-clipboard-check" />
          <p>
            {tasks.length === 0
              ? 'No tasks yet. Click "Add New Task" to get started!'
              : "No tasks in this filter."}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Group pending high priority first */}
          {filtered
            .sort((a, b) => {
              if (a.done !== b.done) return a.done ? 1 : -1;
              const prioOrder = { high: 0, medium: 1, low: 2 };
              if (prioOrder[a.priority] !== prioOrder[b.priority])
                return prioOrder[a.priority] - prioOrder[b.priority];
              if (a.dueDate && b.dueDate)
                return new Date(a.dueDate) - new Date(b.dueDate);
              return 0;
            })
            .map((t) => {
              const overdue = !t.done && t.dueDate && new Date(t.dueDate) < now;
              const dueSoon =
                !t.done &&
                t.dueDate &&
                !overdue &&
                (new Date(t.dueDate) - now) / 86400000 <= 3;
              return (
                <div
                  key={t.id}
                  className="card"
                  style={{
                    padding: "12px 16px",
                    opacity: t.done ? 0.6 : 1,
                    borderLeft: `3px solid ${t.done ? "#94a3b8" : prioColor[t.priority]}`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 12,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={t.done}
                      onChange={() => toggleTask(t.id)}
                      style={{
                        width: 18,
                        height: 18,
                        cursor: "pointer",
                        marginTop: 2,
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "flex-start",
                          flexWrap: "wrap",
                          gap: 6,
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 600,
                            fontSize: 14,
                            textDecoration: t.done ? "line-through" : "none",
                            color: t.done ? "var(--sub)" : "var(--text)",
                          }}
                        >
                          {t.text}
                        </span>
                        <div
                          style={{
                            display: "flex",
                            gap: 6,
                            flexWrap: "wrap",
                            alignItems: "center",
                          }}
                        >
                          <span
                            style={{
                              background: "var(--bg)",
                              border: "1px solid var(--border)",
                              borderRadius: 6,
                              padding: "2px 8px",
                              fontSize: 11,
                            }}
                          >
                            {categories[t.category]}
                          </span>
                          <span
                            style={{
                              background: prioColor[t.priority] + "18",
                              color: prioColor[t.priority],
                              borderRadius: 6,
                              padding: "2px 8px",
                              fontSize: 11,
                              fontWeight: 700,
                              textTransform: "capitalize",
                            }}
                          >
                            {t.priority}
                          </span>
                        </div>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: 12,
                          marginTop: 4,
                          flexWrap: "wrap",
                        }}
                      >
                        {t.dueDate && (
                          <span
                            style={{
                              fontSize: 11,
                              color: overdue
                                ? "#ef4444"
                                : dueSoon
                                  ? "#f59e0b"
                                  : "var(--sub)",
                              fontWeight: overdue || dueSoon ? 700 : 400,
                            }}
                          >
                            <i
                              className="fas fa-calendar"
                              style={{ marginRight: 4 }}
                            />
                            {fmtDate(t.dueDate)}
                            {overdue
                              ? " (OVERDUE)"
                              : dueSoon
                                ? " (due soon)"
                                : ""}
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: "var(--sub)" }}>
                          {relTime(t.createdAt)}
                        </span>
                      </div>
                    </div>
                    <button
                      className="btn btn-danger"
                      style={{
                        padding: "4px 8px",
                        fontSize: 11,
                        flexShrink: 0,
                      }}
                      onClick={() => deleteTask(t.id)}
                    >
                      <i className="fas fa-trash" />
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MONITORING (teacher)
// ══════════════════════════════════════════════════════════════════════════════
function MonitoringView() {
  const [updates, setUpdates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  useEffect(() => {
    api
      .get("/updates")
      .then(setUpdates)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Spinner />;
  const filtered = filter
    ? updates.filter(
        (u) =>
          u.author_name?.toLowerCase().includes(filter.toLowerCase()) ||
          u.project_title?.toLowerCase().includes(filter.toLowerCase()),
      )
    : updates;
  return (
    <div>
      <SectionHeader
        title="Live Monitoring"
        sub="Real-time view of all student progress updates"
      />
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="🔍 Filter by student or project..."
        style={{ marginBottom: 20 }}
      />
      {filtered.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-stream" />
          <p>No student updates{filter ? " matching your filter" : " yet"}</p>
        </div>
      ) : (
        filtered.map((u) => (
          <div
            key={u._id || u.id}
            className="card"
            style={{ marginBottom: 12 }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
              }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <Avatar name={u.author_name} size={38} />
                <div>
                  <div style={{ fontWeight: 700 }}>{u.author_name}</div>
                  <div style={{ color: "var(--sub)", fontSize: 12 }}>
                    {u.project_title} · {relTime(u.createdAt)}
                  </div>
                </div>
              </div>
              <div
                style={{
                  background: "var(--accent)20",
                  color: "var(--accent)",
                  borderRadius: 8,
                  padding: "4px 12px",
                  fontWeight: 700,
                }}
              >
                {u.progress_percentage}%
              </div>
            </div>
            <p style={{ marginTop: 10, fontSize: 14, color: "var(--sub)" }}>
              {u.message}
            </p>
            {(u.tasks_completed || []).length > 0 && (
              <div style={{ marginTop: 8 }}>
                {u.tasks_completed.map((t, i) => (
                  <span key={i} className="tag">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// ANALYTICS (teacher)
// ══════════════════════════════════════════════════════════════════════════════
function AnalyticsView({ analytics, onLoad, loading }) {
  const chartRef = useRef(null),
    chartInst = useRef(null);
  useEffect(() => {
    onLoad();
    const id = setInterval(() => onLoad(), 10000);
    return () => clearInterval(id);
  }, [onLoad]);
  useEffect(() => {
    if (!analytics || !chartRef.current || typeof window.Chart !== "function")
      return;
    if (chartInst.current) chartInst.current.destroy();
    chartInst.current = new window.Chart(chartRef.current.getContext("2d"), {
      type: "doughnut",
      data: {
        labels: (analytics.projectsByStatus || []).map((p) => p.status),
        datasets: [
          {
            data: (analytics.projectsByStatus || []).map((p) => p.count),
            backgroundColor: ["#10b981", "#f59e0b", "#ef4444", "#6366f1"],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        plugins: { legend: { position: "bottom" } },
      },
    });
    return () => chartInst.current?.destroy();
  }, [analytics]);
  const {
    stats = {},
    topStudents = [],
    studentProgress = [],
    projectHealth = [],
    weeklyActivity = [],
  } = analytics || {};
  const hasChart = typeof window.Chart === "function";
  return (
    <div>
      <SectionHeader
        title="Progress Analytics Dashboard"
        sub={
          loading
            ? "Refreshing live student and project insights..."
            : "Track student momentum, project health, and delivery trends"
        }
      />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
          gap: 14,
          marginBottom: 24,
        }}
      >
        {[
          {
            l: "Total Projects",
            v: stats?.totalProjects,
            c: "#6366f1",
            i: "fa-folder",
          },
          {
            l: "Approved",
            v: stats?.approvedProjects,
            c: "#10b981",
            i: "fa-check-circle",
          },
          {
            l: "Pending",
            v: stats?.pendingProjects,
            c: "#f59e0b",
            i: "fa-clock",
          },
          {
            l: "Avg Progress",
            v: `${stats?.averageProjectProgress ?? 0}%`,
            c: "#06b6d4",
            i: "fa-chart-line",
          },
          {
            l: "Active Students",
            v: stats?.activeStudents ?? 0,
            c: "#8b5cf6",
            i: "fa-users",
          },
          {
            l: "At Risk",
            v: stats?.atRiskStudents ?? 0,
            c: "#ef4444",
            i: "fa-exclamation-triangle",
          },
        ].map((s) => (
          <StatCard
            key={s.l}
            label={s.l}
            value={s.v || 0}
            icon={s.i}
            color={s.c}
          />
        ))}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 20,
          marginBottom: 20,
        }}
      >
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>
            Projects by Status
          </h3>
          {hasChart ? <canvas ref={chartRef} height={200} /> : <div style={{ color: "var(--sub)", fontSize: 13 }}>Chart unavailable.</div>}
        </div>
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 16 }}>🏆 Top Students</h3>
          {topStudents.map((s, i) => (
            <div
              key={s.id || s._id || i}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "8px 0",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <span style={{ fontSize: 18 }}>
                {['🥇','🥈','🥉','4️⃣','5️⃣'][i] || '•'}
              </span>
              <Avatar name={s.name} size={32} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{s.name}</div>
                <div style={{ color: "var(--sub)", fontSize: 11 }}>
                  {s.update_count} updates · {Math.round(s.avg_progress || 0)}%
                  avg
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.05fr 0.95fr",
          gap: 20,
          marginBottom: 20,
        }}
      >
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 14 }}>📈 Student Progress</h3>
          <div style={{ display: "grid", gap: 10 }}>
            {studentProgress.length === 0 && (
              <div style={{ color: "var(--sub)", fontSize: 13 }}>
                No student progress data yet.
              </div>
            )}
            {studentProgress.map((student) => (
              <div
                key={student.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ fontWeight: 700 }}>{student.name}</div>
                  <span className={`badge badge-${student.status === "Needs attention" ? "danger" : student.status === "Excellent" ? "success" : "secondary"}`}>
                    {student.status}
                  </span>
                </div>
                <div style={{ marginTop: 6, color: "var(--sub)", fontSize: 12 }}>
                  {student.department || "No department"} • {student.updates} updates • {student.project_count} projects
                </div>
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                    <span>Progress</span>
                    <strong>{student.progress}%</strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 999, background: "#e5e7eb", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${Math.max(6, student.progress)}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: student.progress >= 75 ? "#10b981" : student.progress >= 40 ? "#6366f1" : "#f59e0b",
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 14 }}>🧭 Project Health</h3>
          <div style={{ display: "grid", gap: 10 }}>
            {projectHealth.length === 0 && (
              <div style={{ color: "var(--sub)", fontSize: 13 }}>
                No project health data yet.
              </div>
            )}
            {projectHealth.map((project) => (
              <div key={project.id} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{project.title}</div>
                  <span className={`badge badge-${project.status === "approved" ? "success" : project.status === "rejected" ? "danger" : "secondary"}`}>
                    {project.status}
                  </span>
                </div>
                <div style={{ marginTop: 6, color: "var(--sub)", fontSize: 12 }}>
                  {project.owner} • Due {fmtDate(project.dueDate)}
                </div>
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                    <span>Completion</span>
                    <strong>{project.progress}%</strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 999, background: "#e5e7eb", overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${Math.max(6, project.progress)}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: project.progress >= 75 ? "#10b981" : project.progress >= 40 ? "#6366f1" : "#f59e0b",
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="card">
        <h3 style={{ fontWeight: 700, marginBottom: 16 }}>
          Activity Heatmap (Last 30 Days)
        </h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {Array.from({ length: 30 }, (_, i) => {
            const day = new Date(Date.now() - (29 - i) * 86400000)
              .toISOString()
              .split("T")[0];
            const found = weeklyActivity.find((w) => w.day === day);
            const count = found?.count || 0;
            const opacity =
              count === 0 ? 0.08 : Math.min(0.2 + count * 0.25, 1);
            return (
              <div
                key={i}
                className="heatmap-cell"
                style={{ background: `rgba(99,102,241,${opacity})` }}
                title={`${day}: ${count} updates`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// STUDENTS (teacher)
// ══════════════════════════════════════════════════════════════════════════════
function StudentsView() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  useEffect(() => {
    api
      .get("/students")
      .then(setStudents)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Spinner />;
  const filtered = search
    ? students.filter(
        (s) =>
          s.name?.toLowerCase().includes(search.toLowerCase()) ||
          s.email?.toLowerCase().includes(search.toLowerCase()) ||
          s.department?.toLowerCase().includes(search.toLowerCase()),
      )
    : students;
  return (
    <div>
      <SectionHeader
        title="Student Roster"
        sub={`${students.length} enrolled students`}
      />
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="🔍 Search students..."
        style={{ marginBottom: 20 }}
      />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))",
          gap: 16,
        }}
      >
        {filtered.map((s, i) => (
          <div key={s._id} className="card">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 14,
              }}
            >
              <span style={{ fontSize: 24, minWidth: 32 }}>
                {["🥇", "🥈", "🥉"][i] || `#${i + 1}`}
              </span>
              <Avatar name={s.name} color={s.avatar_color} size={46} />
              <div>
                <div style={{ fontWeight: 700 }}>{s.name}</div>
                <div style={{ color: "var(--sub)", fontSize: 12 }}>
                  {s.department || "No dept"}
                </div>
                <div style={{ color: "var(--sub)", fontSize: 11 }}>
                  {s.email}
                </div>
              </div>
            </div>
            <div
              style={{
                display: "flex",
                gap: 10,
                justifyContent: "space-around",
                background: "var(--bg)",
                borderRadius: 10,
                padding: "10px",
              }}
            >
              {[
                ["Projects", s.project_count || 0, "var(--accent)"],
                ["Updates", s.update_count || 0, "var(--success)"],
              ].map(([l, v, c]) => (
                <div key={l} style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: c }}>
                    {v}
                  </div>
                  <div style={{ color: "var(--sub)", fontSize: 11 }}>{l}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="empty-state">
          <i className="fas fa-users" />
          <p>No students{search ? " match your search" : " found"}</p>
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// NOTIFICATIONS
// ══════════════════════════════════════════════════════════════════════════════
function NotificationsView({ notifications, onRefresh }) {
  const markAll = async () => {
    try {
      await api.patch("/notifications/read-all");
      onRefresh();
    } catch {}
  };
  const markOne = async (id) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      onRefresh();
    } catch {}
  };
  const typeIcon = {
    success: "fa-check-circle",
    info: "fa-info-circle",
    warning: "fa-exclamation-circle",
    error: "fa-times-circle",
  };
  const typeColor = {
    success: "#10b981",
    info: "#6366f1",
    warning: "#f59e0b",
    error: "#ef4444",
  };
  return (
    <div>
      <SectionHeader
        title="Notifications"
        sub={`${notifications.filter((n) => !n.is_read).length} unread`}
        action={
          notifications.some((n) => !n.is_read) && (
            <button className="btn btn-outline" onClick={markAll}>
              <i className="fas fa-check-double" /> Mark All Read
            </button>
          )
        }
      />
      {notifications.length === 0 ? (
        <div className="empty-state">
          <i className="fas fa-bell-slash" />
          <p>All caught up!</p>
        </div>
      ) : (
        notifications.map((n) => (
          <div
            key={n._id || n.id}
            className="card"
            style={{
              marginBottom: 8,
              opacity: n.is_read ? 0.6 : 1,
              borderLeft: n.is_read ? "" : ` 3px solid ${typeColor[n.type]}`,
            }}
            onClick={() => !n.is_read && markOne(n._id || n.id)}
          >
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <i
                className={`fas ${typeIcon[n.type]}`}
                style={{
                  color: typeColor[n.type],
                  fontSize: 20,
                  flexShrink: 0,
                }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{n.title}</div>
                <div style={{ color: "var(--sub)", fontSize: 13 }}>
                  {n.message}
                </div>
                <div
                  style={{ color: "var(--sub)", fontSize: 11, marginTop: 4 }}
                >
                  {relTime(n.createdAt)}
                </div>
              </div>
              {!n.is_read && (
                <div
                  style={{
                    width: 8,
                    height: 8,
                    background: "var(--accent)",
                    borderRadius: "50%",
                    flexShrink: 0,
                  }}
                />
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROFILE
// ══════════════════════════════════════════════════════════════════════════════
function ProfileView({ user, setUser, showToast }) {
  const [tab, setTab] = useState("profile");
  const [busy, setBusy] = useState(false);
  const [productivity, setProductivity] = useState(null);
  const [form, setForm] = useState({
    name: user?.name || "",
    department: user?.department || "",
    avatar_color: user?.avatar_color || "#6366f1",
    bio: user?.bio || "",
  });
  const [pwForm, setPwForm] = useState({
    current_password: "",
    new_password: "",
    confirm: "",
  });
  const isTeacher = ["teacher", "admin"].includes(user?.role);

  useEffect(() => {
    const uid = user?._id || user?.id;
    if (uid)
      api
        .get(`/productivity/${uid}`)
        .then(setProductivity)
        .catch(() => {});
  }, [user]);

  const saveProfile = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put("/profile", form);
      setUser((u) => ({ ...u, ...form }));
      showToast("Profile updated!");
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const changePassword = async (e) => {
    e.preventDefault();
    if (pwForm.new_password !== pwForm.confirm)
      return showToast("Passwords do not match", "error");
    setBusy(true);
    try {
      await api.put("/profile/password", {
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      showToast("Password changed!");
      setPwForm({ current_password: "", new_password: "", confirm: "" });
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 700 }}>
      <SectionHeader title="Profile & Settings" />
      <div
        style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}
      >
        {["profile", "password", !isTeacher && "productivity"]
          .filter(Boolean)
          .map((t) => (
            <button
              key={t}
              className={`btn ${tab === t ? "btn-primary" : "btn-secondary"}`}
              onClick={() => setTab(t)}
              style={{ textTransform: "capitalize" }}
            >
              {t}
            </button>
          ))}
      </div>
      {tab === "profile" && (
        <div className="card">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              marginBottom: 24,
              paddingBottom: 20,
              borderBottom: "1px solid var(--border)",
            }}
          >
            <Avatar name={user?.name} color={form.avatar_color} size={72} />
            <div>
              <h3 style={{ fontWeight: 700, fontSize: 18 }}>{user?.name}</h3>
              <div style={{ color: "var(--sub)" }}>
                {user?.email} ·{" "}
                <span
                  style={{
                    textTransform: "capitalize",
                    color: "var(--accent)",
                    fontWeight: 600,
                  }}
                >
                  {user?.role}
                </span>
              </div>
            </div>
          </div>
          <form onSubmit={saveProfile}>
            {[
              ["name", "text", "Full Name"],
              ["department", "text", "Department"],
            ].map(([n, t, l]) => (
              <div key={n} style={{ marginBottom: 16 }}>
                <label
                  style={{
                    display: "block",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  {l}
                </label>
                <input
                  type={t}
                  value={form[n]}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, [n]: e.target.value }))
                  }
                />
              </div>
            ))}
            <div style={{ marginBottom: 16 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Avatar Color
              </label>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <input
                  type="color"
                  value={form.avatar_color}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, avatar_color: e.target.value }))
                  }
                  style={{
                    width: 50,
                    height: 40,
                    padding: 4,
                    border: "none",
                    borderRadius: 8,
                    cursor: "pointer",
                  }}
                />
                <span style={{ color: "var(--sub)", fontSize: 13 }}>
                  Choose your avatar color
                </span>
              </div>
            </div>
            <div style={{ marginBottom: 20 }}>
              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                Bio
              </label>
              <textarea
                value={form.bio}
                onChange={(e) =>
                  setForm((f) => ({ ...f, bio: e.target.value }))
                }
                rows={3}
                placeholder="Tell us about yourself..."
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving..." : "Save Changes"}
            </button>
          </form>
        </div>
      )}
      {tab === "password" && (
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 20 }}>Change Password</h3>
          <form onSubmit={changePassword}>
            {[
              ["current_password", "Current Password"],
              ["new_password", "New Password"],
              ["confirm", "Confirm New Password"],
            ].map(([n, l]) => (
              <div key={n} style={{ marginBottom: 16 }}>
                <label
                  style={{
                    display: "block",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  {l}
                </label>
                <input
                  type="password"
                  value={pwForm[n]}
                  onChange={(e) =>
                    setPwForm((f) => ({ ...f, [n]: e.target.value }))
                  }
                  required
                />
              </div>
            ))}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Updating..." : "Update Password"}
            </button>
          </form>
        </div>
      )}
      {tab === "productivity" && !isTeacher && (
        <div className="card">
          <h3 style={{ fontWeight: 700, marginBottom: 20 }}>
            Productivity Score
          </h3>
          {!productivity ? (
            <Spinner />
          ) : (
            <>
              <div style={{ textAlign: "center", marginBottom: 24 }}>
                <div
                  style={{
                    fontSize: 72,
                    fontWeight: 900,
                    color: "var(--accent)",
                    lineHeight: 1,
                  }}
                >
                  {productivity.score}
                </div>
                <div style={{ color: "var(--sub)", marginTop: 4 }}>
                  out of 100
                </div>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 14,
                }}
              >
                {[
                  [
                    "Updates (7d)",
                    productivity.updates7,
                    "#6366f1",
                    "fa-file-alt",
                  ],
                  [
                    "Updates (30d)",
                    productivity.updates30,
                    "#10b981",
                    "fa-calendar",
                  ],
                  [
                    "Tasks Done",
                    productivity.tasksCompleted,
                    "#f59e0b",
                    "fa-check-circle",
                  ],
                  [
                    "Streak Days",
                    productivity.streakDays,
                    "#ef4444",
                    "fa-fire",
                  ],
                ].map(([l, v, c, i]) => (
                  <StatCard key={l} label={l} value={v} icon={i} color={c} />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// SEARCH
// ══════════════════════════════════════════════════════════════════════════════
function SearchView({ navigate, user }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const doSearch = async (val) => {
    setQ(val);
    if (val.length < 2) {
      setResults(null);
      return;
    }
    setLoading(true);
    try {
      setResults(await api.get(`/search?q=${encodeURIComponent(val)}`));
    } catch {
    } finally {
      setLoading(false);
    }
  };
  return (
    <div>
      <SectionHeader
        title="Search"
        sub="Find projects and updates across the platform"
      />
      <input
        value={q}
        onChange={(e) => doSearch(e.target.value)}
        placeholder="Search projects, updates..."
        style={{ marginBottom: 20, fontSize: 16 }}
        autoFocus
      />
      {loading && <Spinner />}
      {results && (
        <>
          <h4 style={{ fontWeight: 700, marginBottom: 12 }}>
            Projects ({results.projects?.length || 0})
          </h4>
          {(results.projects || []).map((p) => (
            <div
              key={p._id || p.id}
              className="card"
              style={{ marginBottom: 8, cursor: "pointer" }}
              onClick={() => navigate("project-detail", p)}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{p.title}</div>
                  <div style={{ color: "var(--sub)", fontSize: 13 }}>
                    {p.owner_name}
                  </div>
                </div>
                <Badge status={p.status} />
              </div>
            </div>
          ))}
          <h4 style={{ fontWeight: 700, margin: "20px 0 12px" }}>
            Updates ({results.updates?.length || 0})
          </h4>
          {(results.updates || []).map((u) => (
            <div
              key={u._id || u.id}
              className="card"
              style={{ marginBottom: 8 }}
            >
              <div style={{ fontWeight: 600 }}>
                {u.author_name} on{" "}
                <span style={{ color: "var(--accent)" }}>
                  {u.project_title}
                </span>
              </div>
              <div style={{ color: "var(--sub)", fontSize: 13 }}>
                {u.message}
              </div>
            </div>
          ))}
          {!results.projects?.length && !results.updates?.length && (
            <div className="empty-state">
              <i className="fas fa-search" />
              <p>No results for "{q}"</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MODAL HOST
// ══════════════════════════════════════════════════════════════════════════════
function ModalHost({ modal, setModal, user, onRefresh, showToast }) {
  const close = () => setModal(null);
  if (modal.type === "submit-project")
    return (
      <SubmitProjectModal
        onClose={close}
        onDone={() => {
          close();
          modal.onDone?.();
        }}
        showToast={showToast}
      />
    );
  if (modal.type === "edit-project")
    return (
      <EditProjectModal
        project={modal.project}
        onClose={close}
        onDone={() => {
          close();
          modal.onDone?.();
        }}
        showToast={showToast}
      />
    );
  if (modal.type === "post-update")
    return (
      <PostUpdateModal
        projectId={modal.projectId}
        onClose={close}
        onDone={() => {
          close();
          modal.onDone?.();
        }}
        showToast={showToast}
      />
    );
  if (modal.type === "add-task")
    return (
      <AddTaskModal
        projectId={modal.projectId}
        onClose={close}
        onDone={() => {
          close();
          modal.onDone?.();
        }}
        showToast={showToast}
      />
    );
  if (modal.type === "announcement")
    return (
      <AnnouncementModal
        item={null}
        onClose={close}
        onDone={() => {
          close();
          modal.onDone?.();
        }}
        showToast={showToast}
      />
    );
  if (modal.type === "edit-announcement")
    return (
      <AnnouncementModal
        item={modal.item}
        onClose={close}
        onDone={() => {
          close();
          modal.onDone?.();
        }}
        showToast={showToast}
      />
    );
  if (modal.type === "grade-project")
    return (
      <GradeModal
        projects={modal.projects}
        preSelected={modal.preSelected}
        onClose={close}
        onDone={() => {
          close();
          modal.onDone?.();
        }}
        showToast={showToast}
      />
    );
  return null;
}

function SubmitProjectModal({ onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false);
  const [tech, setTech] = useState([]),
    [techInput, setTechInput] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const d = Object.fromEntries(new FormData(e.target));
    try {
      await api.post("/projects", {
        ...d,
        tech_stack: tech,
        team_members: [{ name: d.team_members }],
        expected_completion: d.expected_completion,
      });
      showToast("Project submitted!");
      onDone();
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const addTech = () => {
    if (techInput.trim()) {
      setTech((t) => [...t, techInput.trim()]);
      setTechInput("");
    }
  };
  return (
    <Modal title="Submit New Project" onClose={onClose}>
      <form onSubmit={submit}>
        {[
          ["title", "text", "Project Title", "My Awesome Project"],
          ["description", "desc", "Description", "What does your project do?"],
          ["team_members", "text", "Team Members", "Alice, Bob"],
        ].map(([n, t, l, p]) => (
          <div key={n} style={{ marginBottom: 14 }}>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              {l}
            </label>
            {t === "desc" ? (
              <textarea name={n} placeholder={p} rows={3} required />
            ) : (
              <input name={n} type={t} placeholder={p} required />
            )}
          </div>
        ))}
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Tech Stack
          </label>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input
              value={techInput}
              onChange={(e) => setTechInput(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && (e.preventDefault(), addTech())
              }
              placeholder="React, Node.js..."
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={addTech}
            >
              Add
            </button>
          </div>
          <div>
            {tech.map((t, i) => (
              <span key={i} className="tag">
                {t}{" "}
                <span
                  style={{ cursor: "pointer", marginLeft: 4 }}
                  onClick={() => setTech((a) => a.filter((_, j) => j !== i))}
                >
                  ×
                </span>
              </span>
            ))}
          </div>
        </div>
        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Expected Completion
          </label>
          <input name="expected_completion" type="date" required />
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Submitting..." : "Submit Project"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function EditProjectModal({ project: p, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false);
  const [tech, setTech] = useState(p.tech_stack || []),
    [techInput, setTechInput] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const d = Object.fromEntries(new FormData(e.target));
    try {
      await api.put(`/projects/${p._id || p.id}`, {
        ...d,
        tech_stack: tech,
        team_members: p.team_members,
        completion_percentage: Number(d.completion_percentage),
      });
      showToast("Updated!");
      onDone();
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const addTech = () => {
    if (techInput.trim()) {
      setTech((t) => [...t, techInput.trim()]);
      setTechInput("");
    }
  };
  return (
    <Modal title="Edit Project" onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Title
          </label>
          <input name="title" defaultValue={p.title} required />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Description
          </label>
          <textarea
            name="description"
            defaultValue={p.description}
            rows={3}
            required
          />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Tech Stack
          </label>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input
              value={techInput}
              onChange={(e) => setTechInput(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && (e.preventDefault(), addTech())
              }
              placeholder="Add tech..."
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={addTech}
            >
              Add
            </button>
          </div>
          <div>
            {tech.map((t, i) => (
              <span key={i} className="tag">
                {t}{" "}
                <span
                  style={{ cursor: "pointer", marginLeft: 4 }}
                  onClick={() => setTech((a) => a.filter((_, j) => j !== i))}
                >
                  ×
                </span>
              </span>
            ))}
          </div>
        </div>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Expected Completion
          </label>
          <input
            name="expected_completion"
            type="date"
            defaultValue={
              p.expected_completion?.split?.("T")?.[0] || p.expected_completion
            }
            required
          />
        </div>
        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Completion %
          </label>
          <input
            name="completion_percentage"
            type="number"
            min="0"
            max="100"
            defaultValue={p.completion_percentage || 0}
          />
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PostUpdateModal({ projectId, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false),
    [tasks, setTasks] = useState([]),
    [taskInput, setTaskInput] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const d = Object.fromEntries(new FormData(e.target));
    try {
      await api.post(`/updates/project/${projectId}`, {
        message: d.message,
        tasks_completed: tasks,
        progress_percentage: Number(d.progress_percentage),
        mood: d.mood,
      });
      showToast("Update posted!");
      onDone();
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const addTask = () => {
    if (taskInput.trim()) {
      setTasks((t) => [...t, taskInput.trim()]);
      setTaskInput("");
    }
  };
  return (
    <Modal title="Post Progress Update" onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            What did you work on?
          </label>
          <textarea
            name="message"
            rows={4}
            placeholder="Describe your progress..."
            required
          />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Tasks Completed
          </label>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && (e.preventDefault(), addTask())
              }
              placeholder="Task name..."
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={addTask}
            >
              Add
            </button>
          </div>
          <div>
            {tasks.map((t, i) => (
              <span key={i} className="tag">
                <i
                  className="fas fa-check"
                  style={{ marginRight: 4, color: "var(--success)" }}
                />
                {t}{" "}
                <span
                  style={{ cursor: "pointer", marginLeft: 4 }}
                  onClick={() => setTasks((a) => a.filter((_, j) => j !== i))}
                >
                  ×
                </span>
              </span>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Progress %
            </label>
            <input
              name="progress_percentage"
              type="number"
              min="0"
              max="100"
              defaultValue="0"
            />
          </div>
          <div style={{ flex: 1 }}>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Mood
            </label>
            <select name="mood" defaultValue="neutral">
              {["excited", "happy", "neutral", "tired", "stressed"].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Posting..." : "Post Update"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AddTaskModal({ projectId, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const d = Object.fromEntries(new FormData(e.target));
    try {
      await api.post(`/tasks/project/${projectId}`, d);
      showToast("Task added!");
      onDone();
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Add Task" onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Task Title
          </label>
          <input name="title" placeholder="e.g. Build login page" required />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Description
          </label>
          <textarea name="description" rows={2} placeholder="Details..." />
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ flex: 1, marginBottom: 14 }}>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Priority
            </label>
            <select name="priority" defaultValue="medium">
              {["low", "medium", "high"].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: 1, marginBottom: 14 }}>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Due Date
            </label>
            <input name="due_date" type="date" />
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Adding..." : "Add Task"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function AnnouncementModal({ item, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const d = Object.fromEntries(new FormData(e.target));
    const payload = {
      title: d.title,
      content: d.content,
      priority: d.priority,
      pinned: d.pinned === "on",
    };
    try {
      if (item) await api.put(`/announcements/${item._id || item.id}`, payload);
      else await api.post("/announcements", payload);
      showToast(item ? "Updated!" : "Announcement posted!");
      onDone();
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={item ? "Edit Announcement" : "New Announcement"}
      onClose={onClose}
      wide
    >
      <form onSubmit={submit}>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Title
          </label>
          <input
            name="title"
            placeholder="Announcement title..."
            defaultValue={item?.title}
            required
          />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Content
          </label>
          <textarea
            name="content"
            placeholder="Write your announcement..."
            rows={5}
            defaultValue={item?.content}
            required
          />
        </div>
        <div style={{ display: "flex", gap: 12, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Priority
            </label>
            <select name="priority" defaultValue={item?.priority || "normal"}>
              {["low", "normal", "urgent"].map((p) => (
                <option
                  key={p}
                  value={p}
                  style={{ textTransform: "capitalize" }}
                >
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              gap: 10,
              paddingTop: 22,
            }}
          >
            <input
              type="checkbox"
              name="pinned"
              id="pinned"
              defaultChecked={item?.pinned}
              style={{ width: "auto" }}
            />
            <label
              htmlFor="pinned"
              style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}
            >
              📌 Pin this announcement
            </label>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Posting..." : item ? "Save Changes" : "Post Announcement"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function GradeModal({ projects, preSelected, onClose, onDone, showToast }) {
  const [busy, setBusy] = useState(false);
  const [selectedProject, setSelectedProject] = useState(preSelected || null);
  const [students, setStudents] = useState([]);
  const [criteria, setCriteria] = useState({
    innovation: 0,
    technical: 0,
    presentation: 0,
    teamwork: 0,
    documentation: 0,
  });
  const totalScore = Math.round(
    Object.values(criteria).reduce((s, v) => s + v, 0) * 2,
  );
  const letterGrade = getLetterGrade(totalScore);

  useEffect(() => {
    api
      .get("/students")
      .then(setStudents)
      .catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const d = Object.fromEntries(new FormData(e.target));
    try {
      await api.post("/grades", {
        project_id: selectedProject?._id || selectedProject?.id,
        student_id: d.student_id,
        score: totalScore || Number(d.manual_score),
        feedback: d.feedback,
        criteria,
      });
      showToast("Grade saved!");
      onDone();
    } catch (ex) {
      showToast(ex.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Grade a Project" onClose={onClose} wide>
      <form onSubmit={submit}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Select Project
            </label>
            <select
              onChange={(e) =>
                setSelectedProject(
                  projects.find((p) => (p._id || p.id) === e.target.value),
                )
              }
              defaultValue={preSelected?._id || preSelected?.id || ""}
              required
            >
              <option value="">-- Choose Project --</option>
              {projects.map((p) => (
                <option key={p._id || p.id} value={p._id || p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              style={{
                display: "block",
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 6,
              }}
            >
              Select Student
            </label>
            <select name="student_id" required>
              <option value="">-- Choose Student --</option>
              {students.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name} ({s.email})
                </option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ marginBottom: 14 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 10,
            }}
          >
            Grading Criteria (each /10)
          </label>
          <div
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}
          >
            {Object.entries(criteria).map(([k, v]) => (
              <div
                key={k}
                style={{
                  background: "var(--bg)",
                  borderRadius: 8,
                  padding: "10px 12px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginBottom: 6,
                  }}
                >
                  <label
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      textTransform: "capitalize",
                    }}
                  >
                    {k}
                  </label>
                  <span style={{ fontWeight: 700, color: "var(--accent)" }}>
                    {v}/10
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="10"
                  value={v}
                  onChange={(e) =>
                    setCriteria((c) => ({ ...c, [k]: Number(e.target.value) }))
                  }
                  style={{ width: "100%", accentColor: "var(--accent)" }}
                />
              </div>
            ))}
          </div>
          <div
            style={{
              marginTop: 14,
              textAlign: "center",
              background: "var(--bg)",
              borderRadius: 10,
              padding: "12px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 16,
            }}
          >
            <span style={{ fontSize: 16, fontWeight: 700 }}>Total Score:</span>
            <span
              style={{
                fontSize: 26,
                fontWeight: 900,
                color: letterColor(letterGrade),
              }}
            >
              {totalScore}/100
            </span>
            <span
              style={{
                fontSize: 36,
                fontWeight: 900,
                color: letterColor(letterGrade),
              }}
            >
              {letterGrade}
            </span>
          </div>
        </div>
        <div style={{ marginBottom: 20 }}>
          <label
            style={{
              display: "block",
              fontSize: 13,
              fontWeight: 600,
              marginBottom: 6,
            }}
          >
            Feedback
          </label>
          <textarea
            name="feedback"
            rows={3}
            placeholder="Provide constructive feedback for this student..."
          />
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving..." : "Save Grade"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
