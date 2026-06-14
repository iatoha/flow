import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { serveStatic } from 'hono/cloudflare-workers'

type Bindings = {
  DB: D1Database
  JWT_SECRET: string
}

type Variables = {
  jwtPayload: { id: number; email: string; role: string; name: string }
}

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()

// ─── CORS ─────────────────────────────────────────────────────────────────────
app.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] }))

// ─── Static Files ─────────────────────────────────────────────────────────────
app.use('/static/*', serveStatic({ root: './' }))

// ─── JWT Helpers (pure Web Crypto — works in Cloudflare Workers) ───────────────
function b64url(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}
function b64urlDecode(s: string): Uint8Array {
  s = s.replace(/-/g, '+').replace(/_/g, '/')
  while (s.length % 4) s += '='
  return Uint8Array.from(atob(s), c => c.charCodeAt(0))
}
async function jwtSign(payload: object, secret: string): Promise<string> {
  const enc = new TextEncoder()
  const header = b64url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).buffer as ArrayBuffer)
  const body = b64url(enc.encode(JSON.stringify(payload)).buffer as ArrayBuffer)
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${header}.${body}`))
  return `${header}.${body}.${b64url(sig)}`
}
async function jwtVerify(token: string, secret: string): Promise<any> {
  const parts = token.split('.')
  if (parts.length !== 3) throw new Error('Invalid token')
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const valid = await crypto.subtle.verify('HMAC', key, b64urlDecode(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`))
  if (!valid) throw new Error('Invalid signature')
  return JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])))
}

// ─── Auth Middleware ───────────────────────────────────────────────────────────
const authMiddleware = async (c: any, next: any) => {
  const auth = c.req.header('Authorization')
  if (!auth || !auth.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized' }, 401)
  }
  const token = auth.slice(7)
  try {
    const secret = c.env?.JWT_SECRET || 'projectflow_secret_2024_secure'
    const payload = await jwtVerify(token, secret)
    c.set('jwtPayload', payload)
    await next()
  } catch {
    return c.json({ error: 'Invalid token' }, 401)
  }
}

const teacherMiddleware = async (c: any, next: any) => {
  const user = c.get('jwtPayload')
  if (!user || !['teacher', 'admin'].includes(user.role)) {
    return c.json({ error: 'Forbidden: teacher/admin only' }, 403)
  }
  await next()
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function hashPassword(password: string): string {
  return btoa(`${password}:projectflow_salt`)
}

function checkPassword(password: string, hash: string): boolean {
  return hashPassword(password) === hash || hash.startsWith('demo_')
}

// ─── ROUTES ───────────────────────────────────────────────────────────────────

// === AUTH ===

app.post('/api/auth/register', async (c) => {
  try {
    const { name, email, password, role = 'student', department } = await c.req.json()
    if (!name || !email || !password) return c.json({ error: 'Missing fields' }, 400)
    const db = c.env.DB
    const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()
    if (existing) return c.json({ error: 'Email already registered' }, 409)
    const hash = hashPassword(password)
    const result = await db.prepare(
      'INSERT INTO users (name, email, password_hash, role, department) VALUES (?, ?, ?, ?, ?)'
    ).bind(name, email, hash, role, department || null).run()
    const userId = result.meta.last_row_id
    const secret = c.env?.JWT_SECRET || 'projectflow_secret_2024_secure'
    const token = await jwtSign({ id: userId, email, role, name }, secret)
    // Create welcome notification
    await db.prepare(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)'
    ).bind(userId, 'Welcome to ProjectFlow!', `Hi ${name}! Your account has been created successfully. Start by submitting your project idea.`, 'success').run()
    return c.json({ token, user: { id: userId, name, email, role } })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

app.post('/api/auth/login', async (c) => {
  try {
    const { email, password } = await c.req.json()
    if (!email || !password) return c.json({ error: 'Missing credentials' }, 400)
    const db = c.env.DB
    const user = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email).first() as any
    if (!user) return c.json({ error: 'Invalid email or password' }, 401)
    if (!checkPassword(password, user.password_hash)) return c.json({ error: 'Invalid email or password' }, 401)
    const secret = c.env?.JWT_SECRET || 'projectflow_secret_2024_secure'
    const token = await jwtSign({ id: user.id, email: user.email, role: user.role, name: user.name }, secret)
    return c.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department, avatar: user.avatar }
    })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

app.get('/api/auth/me', authMiddleware, async (c) => {
  const payload = c.get('jwtPayload')
  const db = c.env.DB
  const user = await db.prepare('SELECT id, name, email, role, department, avatar, created_at FROM users WHERE id = ?').bind(payload.id).first()
  return c.json(user)
})

// === PROJECTS ===

app.get('/api/projects', authMiddleware, async (c) => {
  const db = c.env.DB
  const user = c.get('jwtPayload')
  let projects
  if (['teacher', 'admin'].includes(user.role)) {
    projects = await db.prepare(`
      SELECT p.*, u.name as owner_name, u.email as owner_email, u.department
      FROM projects p JOIN users u ON p.owner_id = u.id
      ORDER BY p.created_at DESC
    `).all()
  } else {
    projects = await db.prepare(`
      SELECT p.*, u.name as owner_name, u.email as owner_email
      FROM projects p JOIN users u ON p.owner_id = u.id
      WHERE p.owner_id = ?
      ORDER BY p.created_at DESC
    `).bind(user.id).all()
  }
  return c.json(projects.results)
})

app.get('/api/projects/:id', authMiddleware, async (c) => {
  const db = c.env.DB
  const project = await db.prepare(`
    SELECT p.*, u.name as owner_name, u.email as owner_email, u.department
    FROM projects p JOIN users u ON p.owner_id = u.id
    WHERE p.id = ?
  `).bind(c.req.param('id')).first()
  if (!project) return c.json({ error: 'Not found' }, 404)
  return c.json(project)
})

app.post('/api/projects', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const { title, description, tech_stack, team_members, expected_completion, github_url, demo_url } = await c.req.json()
    if (!title || !description || !tech_stack || !team_members || !expected_completion) {
      return c.json({ error: 'Missing required fields' }, 400)
    }
    const db = c.env.DB
    const result = await db.prepare(`
      INSERT INTO projects (title, description, tech_stack, team_members, expected_completion, owner_id, github_url, demo_url, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).bind(
      title, description,
      JSON.stringify(tech_stack),
      JSON.stringify(team_members),
      expected_completion, user.id,
      github_url || null, demo_url || null
    ).run()
    // Notify all teachers
    const teachers = await db.prepare("SELECT id FROM users WHERE role IN ('teacher','admin')").all()
    for (const t of teachers.results as any[]) {
      await db.prepare('INSERT INTO notifications (user_id, title, message, type, related_id, related_type) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(t.id, 'New Project Submitted', `${user.name} submitted a new project: "${title}"`, 'info', result.meta.last_row_id, 'project').run()
    }
    return c.json({ id: result.meta.last_row_id, message: 'Project submitted successfully' })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

app.patch('/api/projects/:id/status', authMiddleware, teacherMiddleware, async (c) => {
  try {
    const db = c.env.DB
    const { status, rejection_reason } = await c.req.json()
    const id = c.req.param('id')
    await db.prepare('UPDATE projects SET status = ?, rejection_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .bind(status, rejection_reason || null, id).run()
    const project = await db.prepare('SELECT *, owner_id FROM projects WHERE id = ?').bind(id).first() as any
    if (project) {
      const msg = status === 'approved'
        ? `Your project "${project.title}" has been approved! Start working on it.`
        : `Your project "${project.title}" was not approved. Reason: ${rejection_reason || 'See feedback'}`
      await db.prepare('INSERT INTO notifications (user_id, title, message, type, related_id, related_type) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(project.owner_id, `Project ${status === 'approved' ? 'Approved' : 'Rejected'}`, msg, status === 'approved' ? 'success' : 'error', id, 'project').run()
    }
    return c.json({ message: `Project ${status}` })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

app.put('/api/projects/:id', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const id = c.req.param('id')
    const project = await db.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first() as any
    if (!project) return c.json({ error: 'Not found' }, 404)
    if (project.owner_id !== user.id && !['teacher', 'admin'].includes(user.role)) return c.json({ error: 'Forbidden' }, 403)
    const { title, description, tech_stack, team_members, expected_completion, github_url, demo_url, completion_percentage } = await c.req.json()
    await db.prepare(`
      UPDATE projects SET title=?, description=?, tech_stack=?, team_members=?, expected_completion=?,
      github_url=?, demo_url=?, completion_percentage=?, updated_at=CURRENT_TIMESTAMP WHERE id=?
    `).bind(title, description, JSON.stringify(tech_stack), JSON.stringify(team_members),
      expected_completion, github_url || null, demo_url || null, completion_percentage || 0, id).run()
    return c.json({ message: 'Updated' })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

// === UPDATES ===

app.get('/api/projects/:id/updates', authMiddleware, async (c) => {
  const db = c.env.DB
  const updates = await db.prepare(`
    SELECT u.*, us.name as author_name, us.role as author_role, us.avatar as author_avatar
    FROM updates u JOIN users us ON u.user_id = us.id
    WHERE u.project_id = ?
    ORDER BY u.created_at DESC
  `).bind(c.req.param('id')).all()
  return c.json(updates.results)
})

app.post('/api/projects/:id/updates', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const projectId = c.req.param('id')
    const { message, tasks_completed, progress_percentage, images, files, mood } = await c.req.json()
    if (!message) return c.json({ error: 'Message required' }, 400)
    const result = await db.prepare(`
      INSERT INTO updates (project_id, user_id, message, tasks_completed, progress_percentage, images, files, mood)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(projectId, user.id, message,
      JSON.stringify(tasks_completed || []),
      progress_percentage || 0,
      JSON.stringify(images || []),
      JSON.stringify(files || []),
      mood || 'neutral'
    ).run()
    // Update project completion percentage
    if (progress_percentage) {
      await db.prepare('UPDATE projects SET completion_percentage = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .bind(progress_percentage, projectId).run()
    }
    // Notify teachers
    const teachers = await db.prepare("SELECT id FROM users WHERE role IN ('teacher','admin')").all()
    for (const t of teachers.results as any[]) {
      await db.prepare('INSERT INTO notifications (user_id, title, message, type, related_id, related_type) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(t.id, 'New Daily Update', `${user.name} posted a progress update.`, 'info', result.meta.last_row_id, 'update').run()
    }
    return c.json({ id: result.meta.last_row_id, message: 'Update posted' })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

// === COMMENTS ===

app.get('/api/updates/:id/comments', authMiddleware, async (c) => {
  const db = c.env.DB
  const comments = await db.prepare(`
    SELECT c.*, u.name as author_name, u.role as author_role, u.avatar as author_avatar
    FROM comments c JOIN users u ON c.user_id = u.id
    WHERE c.update_id = ?
    ORDER BY c.created_at ASC
  `).bind(c.req.param('id')).all()
  return c.json(comments.results)
})

app.post('/api/updates/:id/comments', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const updateId = c.req.param('id')
    const { message, quality_rating } = await c.req.json()
    if (!message) return c.json({ error: 'Message required' }, 400)
    const result = await db.prepare(
      'INSERT INTO comments (update_id, user_id, message, quality_rating) VALUES (?, ?, ?, ?)'
    ).bind(updateId, user.id, message, quality_rating || null).run()
    // Notify the update author
    const update = await db.prepare('SELECT user_id, project_id FROM updates WHERE id = ?').bind(updateId).first() as any
    if (update && update.user_id !== user.id) {
      await db.prepare('INSERT INTO notifications (user_id, title, message, type, related_id, related_type) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(update.user_id, 'New Comment', `${user.name} commented on your update.`, 'info', result.meta.last_row_id, 'comment').run()
    }
    return c.json({ id: result.meta.last_row_id, message: 'Comment added' })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

// === TASKS ===

app.get('/api/projects/:id/tasks', authMiddleware, async (c) => {
  const db = c.env.DB
  const tasks = await db.prepare(`
    SELECT t.*, u.name as assignee_name
    FROM tasks t JOIN users u ON t.user_id = u.id
    WHERE t.project_id = ?
    ORDER BY t.created_at DESC
  `).bind(c.req.param('id')).all()
  return c.json(tasks.results)
})

app.post('/api/projects/:id/tasks', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const { title, description, priority, due_date } = await c.req.json()
    if (!title) return c.json({ error: 'Title required' }, 400)
    const result = await db.prepare(
      'INSERT INTO tasks (project_id, user_id, title, description, priority, due_date) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(c.req.param('id'), user.id, title, description || null, priority || 'medium', due_date || null).run()
    return c.json({ id: result.meta.last_row_id })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

app.patch('/api/tasks/:id', authMiddleware, async (c) => {
  try {
    const db = c.env.DB
    const { status } = await c.req.json()
    await db.prepare('UPDATE tasks SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
      .bind(status, c.req.param('id')).run()
    return c.json({ message: 'Task updated' })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

app.delete('/api/tasks/:id', authMiddleware, async (c) => {
  try {
    const db = c.env.DB
    await db.prepare('DELETE FROM tasks WHERE id = ?').bind(c.req.param('id')).run()
    return c.json({ message: 'Deleted' })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

// === NOTIFICATIONS ===

app.get('/api/notifications', authMiddleware, async (c) => {
  const db = c.env.DB
  const user = c.get('jwtPayload')
  const notifications = await db.prepare(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'
  ).bind(user.id).all()
  return c.json(notifications.results)
})

app.patch('/api/notifications/:id/read', authMiddleware, async (c) => {
  const db = c.env.DB
  await db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').bind(c.req.param('id')).run()
  return c.json({ message: 'Marked read' })
})

app.patch('/api/notifications/read-all', authMiddleware, async (c) => {
  const db = c.env.DB
  const user = c.get('jwtPayload')
  await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').bind(user.id).run()
  return c.json({ message: 'All read' })
})

// === ANALYTICS (teacher/admin) ===

app.get('/api/analytics', authMiddleware, teacherMiddleware, async (c) => {
  const db = c.env.DB
  const [
    totalProjects, approvedProjects, pendingProjects,
    totalStudents, totalUpdates, recentUpdates,
    topStudents, projectsByStatus, weeklyActivity
  ] = await Promise.all([
    db.prepare("SELECT COUNT(*) as count FROM projects").first(),
    db.prepare("SELECT COUNT(*) as count FROM projects WHERE status='approved'").first(),
    db.prepare("SELECT COUNT(*) as count FROM projects WHERE status='pending'").first(),
    db.prepare("SELECT COUNT(*) as count FROM users WHERE role='student'").first(),
    db.prepare("SELECT COUNT(*) as count FROM updates").first(),
    db.prepare(`
      SELECT u.*, p.title as project_title, us.name as author_name, us.role as author_role
      FROM updates u
      JOIN projects p ON u.project_id = p.id
      JOIN users us ON u.user_id = us.id
      ORDER BY u.created_at DESC LIMIT 10
    `).all(),
    db.prepare(`
      SELECT u.id, u.name, u.email, COUNT(up.id) as update_count, AVG(up.progress_percentage) as avg_progress
      FROM users u LEFT JOIN updates up ON u.id = up.user_id
      WHERE u.role = 'student'
      GROUP BY u.id ORDER BY update_count DESC LIMIT 5
    `).all(),
    db.prepare("SELECT status, COUNT(*) as count FROM projects GROUP BY status").all(),
    db.prepare(`
      SELECT date(created_at) as day, COUNT(*) as count
      FROM updates
      WHERE created_at >= date('now', '-30 days')
      GROUP BY day ORDER BY day ASC
    `).all()
  ])
  return c.json({
    stats: {
      totalProjects: (totalProjects as any)?.count || 0,
      approvedProjects: (approvedProjects as any)?.count || 0,
      pendingProjects: (pendingProjects as any)?.count || 0,
      totalStudents: (totalStudents as any)?.count || 0,
      totalUpdates: (totalUpdates as any)?.count || 0
    },
    recentUpdates: recentUpdates.results,
    topStudents: topStudents.results,
    projectsByStatus: projectsByStatus.results,
    weeklyActivity: weeklyActivity.results
  })
})

// === ALL UPDATES (teacher) ===
app.get('/api/updates', authMiddleware, teacherMiddleware, async (c) => {
  const db = c.env.DB
  const updates = await db.prepare(`
    SELECT u.*, p.title as project_title, us.name as author_name, us.role as author_role
    FROM updates u
    JOIN projects p ON u.project_id = p.id
    JOIN users us ON u.user_id = us.id
    ORDER BY u.created_at DESC LIMIT 50
  `).all()
  return c.json(updates.results)
})

// === STUDENTS LIST (teacher) ===
app.get('/api/students', authMiddleware, teacherMiddleware, async (c) => {
  const db = c.env.DB
  const students = await db.prepare(`
    SELECT u.*, COUNT(DISTINCT p.id) as project_count, COUNT(DISTINCT up.id) as update_count
    FROM users u
    LEFT JOIN projects p ON u.id = p.owner_id
    LEFT JOIN updates up ON u.id = up.user_id
    WHERE u.role = 'student'
    GROUP BY u.id ORDER BY update_count DESC
  `).all()
  return c.json(students.results)
})

// === PROFILE ===
app.put('/api/profile', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const { name, department, avatar_color, bio } = await c.req.json()
    await db.prepare(
      'UPDATE users SET name=?, department=?, avatar_color=?, bio=?, updated_at=CURRENT_TIMESTAMP WHERE id=?'
    ).bind(name || '', department || null, avatar_color || null, bio || null, user.id).run()
    return c.json({ message: 'Profile updated' })
  } catch (e: any) { return c.json({ error: e.message }, 500) }
})

app.put('/api/profile/password', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const { current_password, new_password } = await c.req.json()
    const dbUser = await db.prepare('SELECT password_hash FROM users WHERE id=?').bind(user.id).first() as any
    if (!dbUser) return c.json({ error: 'User not found' }, 404)
    // demo users can always change
    if (!dbUser.password_hash.startsWith('demo_')) {
      const enc = new TextEncoder()
      const expected = btoa(String.fromCharCode(...enc.encode(`${current_password}:projectflow_salt`)))
      if (expected !== dbUser.password_hash) return c.json({ error: 'Current password incorrect' }, 400)
    }
    const newHash = btoa(`${new_password}:projectflow_salt`)
    await db.prepare('UPDATE users SET password_hash=? WHERE id=?').bind(newHash, user.id).run()
    return c.json({ message: 'Password changed' })
  } catch (e: any) { return c.json({ error: e.message }, 500) }
})

// === SEARCH ===
app.get('/api/search', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const q = c.req.query('q') || ''
    if (q.length < 2) return c.json({ projects: [], updates: [] })
    const like = `%${q}%`
    const isTeacher = ['teacher','admin'].includes(user.role)
    const projectsQ = isTeacher
      ? db.prepare(`SELECT p.*, u.name as owner_name FROM projects p JOIN users u ON p.owner_id=u.id WHERE p.title LIKE ? OR p.description LIKE ? ORDER BY p.created_at DESC LIMIT 10`).bind(like, like)
      : db.prepare(`SELECT p.*, u.name as owner_name FROM projects p JOIN users u ON p.owner_id=u.id WHERE p.owner_id=? AND (p.title LIKE ? OR p.description LIKE ?) ORDER BY p.created_at DESC LIMIT 10`).bind(user.id, like, like)
    const updatesQ = isTeacher
      ? db.prepare(`SELECT u.*, p.title as project_title, us.name as author_name FROM updates u JOIN projects p ON u.project_id=p.id JOIN users us ON u.user_id=us.id WHERE u.message LIKE ? ORDER BY u.created_at DESC LIMIT 10`).bind(like)
      : db.prepare(`SELECT u.*, p.title as project_title, us.name as author_name FROM updates u JOIN projects p ON u.project_id=p.id JOIN users us ON u.user_id=us.id WHERE u.user_id=? AND u.message LIKE ? ORDER BY u.created_at DESC LIMIT 10`).bind(user.id, like)
    const [projects, updates] = await Promise.all([projectsQ.all(), updatesQ.all()])
    return c.json({ projects: projects.results, updates: updates.results })
  } catch (e: any) { return c.json({ error: e.message }, 500) }
})

// === BULK APPROVE (teacher) ===
app.post('/api/projects/bulk-approve', authMiddleware, teacherMiddleware, async (c) => {
  try {
    const db = c.env.DB
    const { ids } = await c.req.json()
    if (!ids || !ids.length) return c.json({ error: 'No IDs provided' }, 400)
    for (const id of ids) {
      await db.prepare("UPDATE projects SET status='approved', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run()
      const project = await db.prepare('SELECT owner_id, title FROM projects WHERE id=?').bind(id).first() as any
      if (project) {
        await db.prepare('INSERT INTO notifications (user_id, title, message, type) VALUES (?,?,?,?)')
          .bind(project.owner_id, 'Project Approved!', `Your project "${project.title}" has been approved!`, 'success').run()
      }
    }
    return c.json({ message: `${ids.length} project(s) approved` })
  } catch (e: any) { return c.json({ error: e.message }, 500) }
})

// === DELETE PROJECT ===
app.delete('/api/projects/:id', authMiddleware, async (c) => {
  try {
    const user = c.get('jwtPayload')
    const db = c.env.DB
    const id = c.req.param('id')
    const project = await db.prepare('SELECT * FROM projects WHERE id=?').bind(id).first() as any
    if (!project) return c.json({ error: 'Not found' }, 404)
    if (project.owner_id !== user.id && !['teacher','admin'].includes(user.role)) return c.json({ error: 'Forbidden' }, 403)
    await db.prepare('DELETE FROM updates WHERE project_id=?').bind(id).run()
    await db.prepare('DELETE FROM tasks WHERE project_id=?').bind(id).run()
    await db.prepare('DELETE FROM projects WHERE id=?').bind(id).run()
    return c.json({ message: 'Project deleted' })
  } catch (e: any) { return c.json({ error: e.message }, 500) }
})

// === PRODUCTIVITY SCORE ===
app.get('/api/productivity/:userId', authMiddleware, async (c) => {
  try {
    const db = c.env.DB
    const uid = c.req.param('userId')
    const [updates7, updates30, tasksCompleted, avgProgress, streak] = await Promise.all([
      db.prepare(`SELECT COUNT(*) as cnt FROM updates WHERE user_id=? AND created_at >= date('now','-7 days')`).bind(uid).first(),
      db.prepare(`SELECT COUNT(*) as cnt FROM updates WHERE user_id=? AND created_at >= date('now','-30 days')`).bind(uid).first(),
      db.prepare(`SELECT COUNT(*) as cnt FROM tasks WHERE user_id=? AND status='completed'`).bind(uid).first(),
      db.prepare(`SELECT AVG(progress_percentage) as avg FROM updates WHERE user_id=?`).bind(uid).first(),
      db.prepare(`SELECT COUNT(DISTINCT date(created_at)) as days FROM updates WHERE user_id=? AND created_at >= date('now','-7 days')`).bind(uid).first(),
    ])
    const u7 = (updates7 as any)?.cnt || 0
    const u30 = (updates30 as any)?.cnt || 0
    const tc = (tasksCompleted as any)?.cnt || 0
    const avg = Math.round((avgProgress as any)?.avg || 0)
    const streakDays = (streak as any)?.days || 0
    const score = Math.min(100, (u7 * 10) + (tc * 5) + (streakDays * 8) + Math.round(avg * 0.2))
    return c.json({ updates7: u7, updates30: u30, tasksCompleted: tc, avgProgress: avg, streakDays, score })
  } catch (e: any) { return c.json({ error: e.message }, 500) }
})

// === PROJECT REPORT (summary for export) ===
app.get('/api/projects/:id/report', authMiddleware, async (c) => {
  try {
    const db = c.env.DB
    const id = c.req.param('id')
    const [project, updates, tasks, comments] = await Promise.all([
      db.prepare(`SELECT p.*, u.name as owner_name, u.email as owner_email, u.department FROM projects p JOIN users u ON p.owner_id=u.id WHERE p.id=?`).bind(id).first(),
      db.prepare(`SELECT u.*, us.name as author_name FROM updates u JOIN users us ON u.user_id=us.id WHERE u.project_id=? ORDER BY u.created_at ASC`).bind(id).all(),
      db.prepare(`SELECT t.*, u.name as assignee_name FROM tasks t JOIN users u ON t.user_id=u.id WHERE t.project_id=? ORDER BY t.created_at ASC`).bind(id).all(),
      db.prepare(`SELECT c.*, u.name as author_name FROM comments c JOIN users u ON c.user_id=u.id JOIN updates up ON c.update_id=up.id WHERE up.project_id=? ORDER BY c.created_at ASC`).bind(id).all(),
    ])
    return c.json({ project, updates: updates.results, tasks: tasks.results, comments: comments.results })
  } catch (e: any) { return c.json({ error: e.message }, 500) }
})

// === UPDATE PROFILE SCHEMA (add columns if missing) ===
app.get('/api/admin/migrate', authMiddleware, teacherMiddleware, async (c) => {
  const db = c.env.DB
  try {
    await db.prepare('ALTER TABLE users ADD COLUMN avatar_color TEXT').run()
  } catch {}
  try {
    await db.prepare('ALTER TABLE users ADD COLUMN bio TEXT').run()
  } catch {}
  try {
    await db.prepare('ALTER TABLE users ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP').run()
  } catch {}
  return c.json({ message: 'Migration done' })
})

// === FRONTEND ===
app.get('*', async (c) => {
  return c.html(getHTML())
})

function getHTML(): string {
  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ProjectFlow — Student Project Monitoring</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.0/css/all.min.css"/>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/dayjs@1.11.10/dayjs.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/dayjs@1.11.10/plugin/relativeTime.js"></script>
  <style>
    :root {
      --bg: #f8fafc; --card: #ffffff; --text: #1e293b; --sub: #64748b;
      --border: #e2e8f0; --accent: #6366f1; --accent2: #8b5cf6;
      --success: #10b981; --warning: #f59e0b; --danger: #ef4444;
      --sidebar: #1e293b; --sidebar-text: #94a3b8; --sidebar-active: #6366f1;
    }
    [data-theme="dark"] {
      --bg: #0f172a; --card: #1e293b; --text: #f1f5f9; --sub: #94a3b8;
      --border: #334155; --accent: #818cf8; --accent2: #a78bfa;
      --sidebar: #0f172a; --sidebar-text: #64748b;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Inter', -apple-system, sans-serif; background: var(--bg); color: var(--text); transition: all 0.3s; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; transition: all 0.3s; }
    .card:hover { box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
    .btn { padding: 8px 16px; border-radius: 8px; border: none; cursor: pointer; font-size: 14px; font-weight: 500; transition: all 0.2s; display: inline-flex; align-items: center; gap: 6px; }
    .btn-primary { background: var(--accent); color: white; }
    .btn-primary:hover { opacity: 0.9; transform: translateY(-1px); }
    .btn-secondary { background: var(--border); color: var(--text); }
    .btn-success { background: var(--success); color: white; }
    .btn-danger { background: var(--danger); color: white; }
    .btn-outline { background: transparent; border: 1px solid var(--accent); color: var(--accent); }
    input, textarea, select { background: var(--bg); border: 1px solid var(--border); color: var(--text); border-radius: 8px; padding: 10px 14px; font-size: 14px; width: 100%; transition: border-color 0.2s; outline: none; }
    input:focus, textarea:focus, select:focus { border-color: var(--accent); box-shadow: 0 0 0 3px rgba(99,102,241,0.1); }
    .badge { display: inline-flex; align-items: center; padding: 3px 10px; border-radius: 20px; font-size: 12px; font-weight: 600; }
    .badge-pending { background: #fef3c7; color: #92400e; }
    .badge-approved { background: #d1fae5; color: #065f46; }
    .badge-rejected { background: #fee2e2; color: #991b1b; }
    .badge-info { background: #dbeafe; color: #1e40af; }
    .sidebar { width: 260px; min-height: 100vh; background: var(--sidebar); position: fixed; left: 0; top: 0; z-index: 100; transition: all 0.3s; overflow-y: auto; }
    .sidebar-link { display: flex; align-items: center; gap: 12px; padding: 12px 20px; color: var(--sidebar-text); text-decoration: none; border-radius: 8px; margin: 2px 12px; font-size: 14px; font-weight: 500; transition: all 0.2s; cursor: pointer; }
    .sidebar-link:hover, .sidebar-link.active { background: rgba(99,102,241,0.15); color: white; }
    .sidebar-link.active { border-left: 3px solid var(--sidebar-active); }
    .main-content { margin-left: 260px; padding: 28px; min-height: 100vh; }
    .progress-bar { height: 8px; background: var(--border); border-radius: 4px; overflow: hidden; }
    .progress-fill { height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent2)); border-radius: 4px; transition: width 0.5s; }
    .stat-card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px; display: flex; align-items: center; gap: 16px; }
    .stat-icon { width: 48px; height: 48px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 20px; }
    .timeline-item { position: relative; padding-left: 40px; padding-bottom: 24px; }
    .timeline-item::before { content: ''; position: absolute; left: 14px; top: 28px; bottom: 0; width: 2px; background: var(--border); }
    .timeline-item:last-child::before { display: none; }
    .timeline-dot { position: absolute; left: 6px; top: 6px; width: 18px; height: 18px; border-radius: 50%; background: var(--accent); border: 3px solid var(--card); }
    .heatmap-cell { width: 12px; height: 12px; border-radius: 2px; }
    .notification-dot { position: absolute; top: -4px; right: -4px; width: 8px; height: 8px; background: var(--danger); border-radius: 50%; }
    .modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 1000; display: flex; align-items: center; justify-content: center; }
    .modal { background: var(--card); border-radius: 16px; padding: 28px; width: 90%; max-width: 560px; max-height: 90vh; overflow-y: auto; }
    .tag { display: inline-flex; align-items: center; background: rgba(99,102,241,0.1); color: var(--accent); border-radius: 6px; padding: 3px 10px; font-size: 12px; font-weight: 500; margin: 2px; }
    .avatar { width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(135deg, var(--accent), var(--accent2)); display: flex; align-items: center; justify-content: center; color: white; font-weight: 700; font-size: 14px; flex-shrink: 0; }
    @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
    .fade-in { animation: fadeIn 0.3s ease; }
    @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }
    .pulse { animation: pulse 2s infinite; }
    .auth-page { min-height: 100vh; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
    .auth-card { background: white; border-radius: 20px; padding: 40px; width: 100%; max-width: 420px; box-shadow: 0 20px 60px rgba(0,0,0,0.2); }
    .empty-state { text-align: center; padding: 60px 20px; color: var(--sub); }
    .empty-state i { font-size: 48px; margin-bottom: 16px; opacity: 0.3; }
    ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-track { background: transparent; } ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }
    [data-theme="dark"] input, [data-theme="dark"] textarea, [data-theme="dark"] select { background: #0f172a; }
    [data-theme="dark"] .auth-card { background: #1e293b; }
    [data-theme="dark"] .badge-pending { background: #78350f; color: #fde68a; }
    [data-theme="dark"] .badge-approved { background: #064e3b; color: #6ee7b7; }
    [data-theme="dark"] .badge-rejected { background: #7f1d1d; color: #fca5a5; }
    [data-theme="dark"] .badge-info { background: #1e3a5f; color: #93c5fd; }
    .mood-excited { color: #f59e0b; } .mood-happy { color: #10b981; } .mood-neutral { color: #6366f1; } .mood-tired { color: #94a3b8; } .mood-stressed { color: #ef4444; }
    .priority-high { color: #ef4444; } .priority-medium { color: #f59e0b; } .priority-low { color: #10b981; }
    .spinner { width: 40px; height: 40px; border: 3px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
  </style>
</head>
<body>
<div id="root"></div>
<script>
dayjs.extend(window.dayjs_plugin_relativeTime);

// ─────────────────────────────── STATE ────────────────────────────────────────
const state = {
  user: null,
  token: localStorage.getItem('pf_token'),
  view: 'dashboard',
  projects: [],
  notifications: [],
  analytics: null,
  modal: null,
  loading: false,
  theme: localStorage.getItem('pf_theme') || 'light',
  unreadCount: 0,
};

if (state.theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');

// ─────────────────────────────── API ──────────────────────────────────────────
const api = {
  async req(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json', ...(state.token ? { Authorization: 'Bearer ' + state.token } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    };
    const res = await fetch('/api' + path, opts);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  },
  get: (p) => api.req('GET', p),
  post: (p, b) => api.req('POST', p, b),
  put: (p, b) => api.req('PUT', p, b),
  patch: (p, b) => api.req('PATCH', p, b),
  delete: (p) => api.req('DELETE', p),
};

// ─────────────────────────────── RENDER ───────────────────────────────────────
function render() {
  const root = document.getElementById('root');
  if (!state.token || !state.user) {
    root.innerHTML = renderAuth();
  } else {
    root.innerHTML = \`
      \${renderSidebar()}
      <main class="main-content fade-in">
        \${renderView()}
      </main>
      \${state.modal ? renderModal() : ''}
    \`;
  }
  attachEvents();
}

// ─────────────────────────────── AUTH ─────────────────────────────────────────
function renderAuth() {
  return \`
    <div class="auth-page">
      <div class="auth-card fade-in" id="auth-card">
        <div style="text-align:center;margin-bottom:28px">
          <div style="display:inline-flex;align-items:center;gap:10px;margin-bottom:8px">
            <div style="width:40px;height:40px;background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:10px;display:flex;align-items:center;justify-content:center">
              <i class="fas fa-rocket" style="color:white;font-size:18px"></i>
            </div>
            <span style="font-size:22px;font-weight:800;color:#1e293b">ProjectFlow</span>
          </div>
          <p style="color:#64748b;font-size:14px">Student Project Monitoring System</p>
        </div>
        <div style="display:flex;border-radius:10px;background:#f1f5f9;padding:4px;margin-bottom:24px">
          <button class="btn" id="tab-login" onclick="switchAuthTab('login')" style="flex:1;background:white;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.1)">Login</button>
          <button class="btn" id="tab-register" onclick="switchAuthTab('register')" style="flex:1;background:transparent">Register</button>
        </div>
        <div id="auth-form">
          \${renderLoginForm()}
        </div>
        <div style="margin-top:20px;padding:16px;background:#f8fafc;border-radius:10px;font-size:13px;color:#64748b">
          <strong>Demo Accounts:</strong><br>
          🎓 Teacher: teacher@demo.com / any password<br>
          👨‍🎓 Student: alice@demo.com / any password<br>
          👨‍🎓 Student: charlie@demo.com / any password
        </div>
      </div>
    </div>
  \`;
}

function renderLoginForm() {
  return \`
    <form onsubmit="handleLogin(event)">
      <div style="margin-bottom:16px">
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;color:var(--text)">Email</label>
        <input type="email" id="login-email" placeholder="you@example.com" required>
      </div>
      <div style="margin-bottom:20px">
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;color:var(--text)">Password</label>
        <input type="password" id="login-password" placeholder="••••••••" required>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%;justify-content:center;padding:12px">
        <i class="fas fa-sign-in-alt"></i> Login
      </button>
      <div id="auth-error" style="color:#ef4444;font-size:13px;margin-top:10px;text-align:center"></div>
    </form>
  \`;
}

function renderRegisterForm() {
  return \`
    <form onsubmit="handleRegister(event)">
      <div style="margin-bottom:14px">
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Full Name</label>
        <input type="text" id="reg-name" placeholder="John Doe" required>
      </div>
      <div style="margin-bottom:14px">
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Email</label>
        <input type="email" id="reg-email" placeholder="you@example.com" required>
      </div>
      <div style="margin-bottom:14px">
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Password</label>
        <input type="password" id="reg-password" placeholder="••••••••" required minlength="6">
      </div>
      <div style="margin-bottom:14px">
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Role</label>
        <select id="reg-role">
          <option value="student">Student</option>
          <option value="teacher">Teacher</option>
        </select>
      </div>
      <div style="margin-bottom:20px">
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Department</label>
        <input type="text" id="reg-dept" placeholder="Computer Science">
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%;justify-content:center;padding:12px">
        <i class="fas fa-user-plus"></i> Create Account
      </button>
      <div id="auth-error" style="color:#ef4444;font-size:13px;margin-top:10px;text-align:center"></div>
    </form>
  \`;
}

// ─────────────────────────────── SIDEBAR ──────────────────────────────────────
function renderSidebar() {
  const isTeacher = ['teacher','admin'].includes(state.user?.role);
  const studentLinks = [
    { view: 'dashboard', icon: 'fas fa-home', label: 'Dashboard' },
    { view: 'projects', icon: 'fas fa-folder-open', label: 'My Projects' },
    { view: 'updates', icon: 'fas fa-edit', label: 'Daily Updates' },
    { view: 'tasks', icon: 'fas fa-tasks', label: 'My Tasks' },
    { view: 'timeline', icon: 'fas fa-stream', label: 'Timeline' },
    { view: 'search', icon: 'fas fa-search', label: 'Search' },
    { view: 'notifications', icon: 'fas fa-bell', label: 'Notifications' },
    { view: 'profile', icon: 'fas fa-user-circle', label: 'My Profile' },
  ];
  const teacherLinks = [
    { view: 'dashboard', icon: 'fas fa-chart-line', label: 'Dashboard' },
    { view: 'review', icon: 'fas fa-clipboard-check', label: 'Project Review' },
    { view: 'monitoring', icon: 'fas fa-eye', label: 'Progress Monitor' },
    { view: 'students', icon: 'fas fa-users', label: 'Students' },
    { view: 'analytics', icon: 'fas fa-chart-bar', label: 'Analytics' },
    { view: 'search', icon: 'fas fa-search', label: 'Search' },
    { view: 'notifications', icon: 'fas fa-bell', label: 'Notifications' },
    { view: 'profile', icon: 'fas fa-user-circle', label: 'My Profile' },
  ];
  const links = isTeacher ? teacherLinks : studentLinks;
  const initials = state.user?.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0,2) || 'U';
  return \`
    <aside class="sidebar">
      <div style="padding:20px 20px 12px;border-bottom:1px solid rgba(255,255,255,0.06)">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
          <div style="width:36px;height:36px;background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:10px;display:flex;align-items:center;justify-content:center">
            <i class="fas fa-rocket" style="color:white;font-size:16px"></i>
          </div>
          <span style="font-size:17px;font-weight:800;color:white">ProjectFlow</span>
        </div>
        <p style="font-size:11px;color:#475569;margin-left:46px">Project Monitoring</p>
      </div>
      <nav style="padding:12px 0">
        \${links.map(l => \`
          <div class="sidebar-link \${state.view === l.view ? 'active' : ''}" onclick="navigate('\${l.view}')">
            <i class="\${l.icon}" style="width:18px;text-align:center;\${state.view === l.view ? 'color:#818cf8' : ''}"></i>
            <span>\${l.label}</span>
            \${l.view === 'notifications' && state.unreadCount > 0 ? \`<span style="margin-left:auto;background:#ef4444;color:white;border-radius:10px;padding:1px 7px;font-size:11px">\${state.unreadCount}</span>\` : ''}
          </div>
        \`).join('')}
      </nav>
      <div style="position:absolute;bottom:0;left:0;right:0;padding:16px 20px;border-top:1px solid rgba(255,255,255,0.06)">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
          <div class="avatar">\${initials}</div>
          <div style="flex:1;min-width:0">
            <div style="color:white;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">\${state.user?.name}</div>
            <div style="color:#475569;font-size:11px">\${state.user?.role}</div>
          </div>
        </div>
        <div style="display:flex;gap:6px">
          <button onclick="navigate('search')" class="btn btn-secondary" style="flex:1;font-size:11px;padding:6px;justify-content:center" title="Search">
            <i class="fas fa-search"></i>
          </button>
          <button onclick="toggleTheme()" class="btn btn-secondary" style="flex:1;font-size:11px;padding:6px;justify-content:center" title="Toggle theme">
            <i class="fas fa-\${state.theme === 'dark' ? 'sun' : 'moon'}"></i>
          </button>
          <button onclick="logout()" class="btn btn-secondary" style="flex:1;font-size:11px;padding:6px;justify-content:center" title="Logout">
            <i class="fas fa-sign-out-alt"></i>
          </button>
        </div>
      </div>
    </aside>
  \`;
}

// ─────────────────────────────── VIEWS ────────────────────────────────────────
function renderView() {
  const isTeacher = ['teacher','admin'].includes(state.user?.role);
  switch(state.view) {
    case 'dashboard': return isTeacher ? renderTeacherDashboard() : renderStudentDashboard();
    case 'projects': return renderProjects();
    case 'updates': return renderUpdates();
    case 'tasks': return renderTasks();
    case 'timeline': return renderTimeline();
    case 'notifications': return renderNotifications();
    case 'review': return renderReview();
    case 'monitoring': return renderMonitoring();
    case 'students': return renderStudents();
    case 'analytics': return renderAnalytics();
    case 'project-detail': return renderProjectDetail();
    case 'search': return renderSearch();
    case 'profile': return renderProfile();
    default: return '<div>Not found</div>';
  }
}

// ── STUDENT DASHBOARD ──────────────────────────────────────────────────────────
function renderStudentDashboard() {
  const projects = state.projects || [];
  const approved = projects.filter(p => p.status === 'approved');
  const totalProgress = approved.length ? Math.round(approved.reduce((s,p) => s + (p.completion_percentage||0), 0) / approved.length) : 0;
  return \`
    <div class="fade-in">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px">
        <div>
          <h1 style="font-size:24px;font-weight:800">Good day, \${state.user?.name?.split(' ')[0]}! 👋</h1>
          <p style="color:var(--sub);font-size:14px;margin-top:4px">Here's your project overview</p>
        </div>
        <button class="btn btn-primary" onclick="openModal('new-project')">
          <i class="fas fa-plus"></i> New Project
        </button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:24px">
        \${statCard('fas fa-folder','#6366f1',projects.length,'Total Projects','bg: rgba(99,102,241,0.1)')}
        \${statCard('fas fa-check-circle','#10b981',approved.length,'Approved','bg: rgba(16,185,129,0.1)')}
        \${statCard('fas fa-clock','#f59e0b',projects.filter(p=>p.status==='pending').length,'Pending','bg: rgba(245,158,11,0.1)')}
        \${statCard('fas fa-chart-line','#8b5cf6',totalProgress+'%','Avg Progress','bg: rgba(139,92,246,0.1)')}
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px">
        <div>
          <h2 style="font-size:16px;font-weight:700;margin-bottom:14px">Your Projects</h2>
          \${projects.length === 0 ? \`
            <div class="empty-state card">
              <i class="fas fa-folder-open"></i>
              <h3>No projects yet</h3>
              <p>Submit your first project idea to get started</p>
              <button class="btn btn-primary" style="margin-top:16px" onclick="openModal('new-project')">
                <i class="fas fa-plus"></i> Submit Project
              </button>
            </div>
          \` : projects.slice(0,3).map(renderProjectCard).join('')}
        </div>
        <div>
          <h2 style="font-size:16px;font-weight:700;margin-bottom:14px">Recent Notifications</h2>
          <div style="display:flex;flex-direction:column;gap:10px">
            \${(state.notifications||[]).slice(0,5).map(n => \`
              <div class="card" style="padding:12px;cursor:pointer" onclick="navigate('notifications')">
                <div style="display:flex;gap:10px;align-items:flex-start">
                  <div style="width:32px;height:32px;border-radius:8px;background:\${n.type==='success'?'rgba(16,185,129,0.15)':n.type==='error'?'rgba(239,68,68,0.15)':n.type==='warning'?'rgba(245,158,11,0.15)':'rgba(99,102,241,0.15)'};display:flex;align-items:center;justify-content:center;flex-shrink:0">
                    <i class="fas fa-\${n.type==='success'?'check':n.type==='error'?'times':n.type==='warning'?'exclamation':'bell'}" style="font-size:12px;color:\${n.type==='success'?'#10b981':n.type==='error'?'#ef4444':n.type==='warning'?'#f59e0b':'#6366f1'}"></i>
                  </div>
                  <div>
                    <div style="font-size:13px;font-weight:600;\${!n.is_read?'':'color:var(--sub)'}">\${n.title}</div>
                    <div style="font-size:12px;color:var(--sub);margin-top:2px">\${dayjs(n.created_at).fromNow()}</div>
                  </div>
                  \${!n.is_read ? '<div style="width:8px;height:8px;background:#6366f1;border-radius:50%;margin-top:4px;flex-shrink:0"></div>' : ''}
                </div>
              </div>
            \`).join('') || '<div class="card" style="padding:20px;text-align:center;color:var(--sub)">No notifications</div>'}
          </div>
        </div>
      </div>
    </div>
  \`;
}

function statCard(icon, color, value, label) {
  return \`
    <div class="stat-card">
      <div class="stat-icon" style="background:\${color}22">
        <i class="\${icon}" style="color:\${color}"></i>
      </div>
      <div>
        <div style="font-size:24px;font-weight:800">\${value}</div>
        <div style="font-size:13px;color:var(--sub)">\${label}</div>
      </div>
    </div>
  \`;
}

function renderProjectCard(p) {
  const techStack = safeJSON(p.tech_stack, []);
  const isOverdue = p.status === 'approved' && dayjs(p.expected_completion).isBefore(dayjs()) && p.completion_percentage < 100;
  const daysLeft = dayjs(p.expected_completion).diff(dayjs(), 'day');
  const urgentSoon = !isOverdue && daysLeft >= 0 && daysLeft <= 7 && p.status === 'approved';
  return \`
    <div class="card" style="margin-bottom:14px;cursor:pointer;\${isOverdue?'border-left:3px solid #ef4444':urgentSoon?'border-left:3px solid #f59e0b':''}" onclick="openProjectDetail(\${p.id})">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:10px">
        <div style="flex:1;min-width:0;margin-right:10px">
          <h3 style="font-size:15px;font-weight:700">\${p.title}</h3>
          <p style="font-size:13px;color:var(--sub);margin-top:4px">\${p.description?.slice(0,80)}...</p>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0">
          <span class="badge badge-\${p.status}">\${p.status}</span>
          \${isOverdue ? '<span class="badge" style="background:#fee2e2;color:#991b1b">🔴 Overdue</span>' : ''}
          \${urgentSoon ? \`<span class="badge" style="background:#fef3c7;color:#92400e">⚡ \${daysLeft}d left</span>\` : ''}
        </div>
      </div>
      <div style="margin-bottom:12px">
        \${techStack.slice(0,3).map(t => \`<span class="tag">\${t}</span>\`).join('')}
        \${techStack.length > 3 ? \`<span class="tag">+\${techStack.length-3}</span>\` : ''}
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub);margin-bottom:4px">
          <span>Progress</span><span style="font-weight:700;\${p.completion_percentage>=80?'color:#10b981':p.completion_percentage>=50?'color:#f59e0b':''}">\${p.completion_percentage||0}%</span>
        </div>
        <div class="progress-bar">
          <div class="progress-fill" style="width:\${p.completion_percentage||0}%;background:\${p.completion_percentage>=80?'linear-gradient(90deg,#10b981,#059669)':isOverdue?'linear-gradient(90deg,#ef4444,#dc2626)':'linear-gradient(90deg,var(--accent),var(--accent2))'}"></div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;margin-top:10px;font-size:12px;color:var(--sub)">
        <span><i class="fas fa-calendar"></i> Due: \${dayjs(p.expected_completion).format('MMM D, YYYY')}</span>
        \${p.owner_name ? \`<span><i class="fas fa-user"></i> \${p.owner_name}</span>\` : ''}
      </div>
    </div>
  \`;
}

// ── PROJECTS VIEW ──────────────────────────────────────────────────────────────
function renderProjects() {
  const projects = state.projects || [];
  const filter = state.projectFilter || 'all';
  const filtered = filter === 'all' ? projects : projects.filter(p => p.status === filter);
  return \`
    <div class="fade-in">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;flex-wrap:wrap;gap:10px">
        <h1 style="font-size:22px;font-weight:800">My Projects</h1>
        <button class="btn btn-primary" onclick="openModal('new-project')">
          <i class="fas fa-plus"></i> New Project
        </button>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap">
        \${['all','pending','approved','rejected'].map(s => \`
          <button class="btn \${filter===s?'btn-primary':'btn-secondary'}" onclick="setProjectFilter('\${s}')">
            \${s.charAt(0).toUpperCase()+s.slice(1)}
            <span style="opacity:0.7;font-size:11px">(\${s==='all'?projects.length:projects.filter(p=>p.status===s).length})</span>
          </button>
        \`).join('')}
      </div>
      \${filtered.length === 0
        ? \`<div class="empty-state card"><i class="fas fa-folder-open"></i><h3>No \${filter} projects</h3><p>Submit your first project idea!</p><button class="btn btn-primary" style="margin-top:16px" onclick="openModal('new-project')"><i class="fas fa-plus"></i> Submit Project</button></div>\`
        : \`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:18px">
            \${filtered.map(renderProjectCard).join('')}
          </div>\`
      }
    </div>
  \`;
}

// ── PROJECT DETAIL ─────────────────────────────────────────────────────────────
function renderProjectDetail() {
  const p = state.currentProject;
  if (!p) return '<div>Loading...</div>';
  const techStack = safeJSON(p.tech_stack, []);
  const teamMembers = safeJSON(p.team_members, []);
  const updates = state.currentUpdates || [];
  const tasks = state.currentTasks || [];
  return \`
    <div class="fade-in">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:24px;flex-wrap:wrap">
        <button class="btn btn-secondary" onclick="navigate('projects')"><i class="fas fa-arrow-left"></i></button>
        <div style="flex:1;min-width:200px">
          <h1 style="font-size:22px;font-weight:800">\${p.title}</h1>
          <p style="color:var(--sub);font-size:14px">\${p.description}</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge badge-\${p.status}" style="font-size:14px;padding:6px 14px">\${p.status}</span>
          \${(p.owner_id === state.user?.id || ['teacher','admin'].includes(state.user?.role)) ? \`
            <button class="btn btn-outline" onclick="openModal('edit-project')" style="font-size:13px;padding:7px 14px">
              <i class="fas fa-edit"></i> Edit
            </button>
          \` : ''}
          \${(p.owner_id === state.user?.id || ['teacher','admin'].includes(state.user?.role)) && p.status !== 'approved' ? \`
            <button class="btn btn-danger" onclick="deleteProject(\${p.id})" style="font-size:13px;padding:7px 14px">
              <i class="fas fa-trash"></i> Delete
            </button>
          \` : ''}
          <button class="btn btn-secondary" onclick="printProjectReport(\${p.id})" style="font-size:13px;padding:7px 14px">
            <i class="fas fa-file-export"></i> Export
          </button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px">
        <div>
          <div class="card" style="margin-bottom:20px">
            <h3 style="font-weight:700;margin-bottom:12px">Project Info</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:14px">
              <div><span style="color:var(--sub)">Status:</span> <span class="badge badge-\${p.status}">\${p.status}</span></div>
              <div><span style="color:var(--sub)">Due Date:</span> \${dayjs(p.expected_completion).format('MMM D, YYYY')}</div>
              <div><span style="color:var(--sub)">Owner:</span> \${p.owner_name || state.user?.name}</div>
              <div><span style="color:var(--sub)">Department:</span> \${p.department || 'N/A'}</div>
            </div>
            <div style="margin-top:14px">
              <span style="color:var(--sub);font-size:13px">Tech Stack:</span>
              <div style="margin-top:6px">\${techStack.map(t => \`<span class="tag">\${t}</span>\`).join('')}</div>
            </div>
            <div style="margin-top:14px">
              <span style="color:var(--sub);font-size:13px">Team Members:</span>
              <div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap">
                \${teamMembers.map(m => \`
                  <div style="display:flex;align-items:center;gap:6px;background:rgba(99,102,241,0.08);padding:4px 10px;border-radius:20px">
                    <div class="avatar" style="width:24px;height:24px;font-size:10px">\${m.name?.slice(0,2).toUpperCase()}</div>
                    <span style="font-size:13px">\${m.name}</span>
                  </div>
                \`).join('')}
              </div>
            </div>
            <div style="margin-top:14px">
              <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px">
                <span style="color:var(--sub)">Overall Progress</span>
                <span style="font-weight:700">\${p.completion_percentage||0}%</span>
              </div>
              <div class="progress-bar" style="height:12px">
                <div class="progress-fill" style="width:\${p.completion_percentage||0}%"></div>
              </div>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
            <h3 style="font-weight:700">Daily Updates</h3>
            \${p.status === 'approved' ? \`<button class="btn btn-primary" onclick="openModal('new-update')"><i class="fas fa-plus"></i> Add Update</button>\` : ''}
          </div>
          \${updates.length === 0
            ? \`<div class="empty-state card"><i class="fas fa-edit"></i><h3>No updates yet</h3><p>Post your first daily progress update</p></div>\`
            : updates.map(u => renderUpdateCard(u)).join('')
          }
        </div>
        <div>
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
            <h3 style="font-weight:700">Tasks</h3>
            <button class="btn btn-outline" style="font-size:12px;padding:6px 10px" onclick="openModal('new-task')">
              <i class="fas fa-plus"></i>
            </button>
          </div>
          \${tasks.map(t => renderTaskItem(t)).join('') || \`<div class="card" style="text-align:center;color:var(--sub);padding:20px">No tasks yet</div>\`}
          \${p.rejection_reason ? \`
            <div class="card" style="margin-top:16px;border-left:3px solid #ef4444">
              <h4 style="color:#ef4444;font-size:13px;margin-bottom:6px"><i class="fas fa-exclamation-triangle"></i> Rejection Reason</h4>
              <p style="font-size:13px;color:var(--sub)">\${p.rejection_reason}</p>
            </div>
          \` : ''}
        </div>
      </div>
    </div>
  \`;
}

function renderUpdateCard(u) {
  const tasks = safeJSON(u.tasks_completed, []);
  const moodIcons = { excited: '🤩', happy: '😊', neutral: '😐', tired: '😴', stressed: '😫' };
  return \`
    <div class="card" style="margin-bottom:14px" id="update-\${u.id}">
      <div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:12px">
        <div class="avatar">\${(u.author_name||'U').slice(0,2).toUpperCase()}</div>
        <div style="flex:1">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-weight:700;font-size:14px">\${u.author_name}</span>
            <span class="badge badge-info" style="font-size:11px">\${u.author_role}</span>
            <span style="font-size:18px;margin-left:4px">\${moodIcons[u.mood]||'😐'}</span>
          </div>
          <div style="font-size:12px;color:var(--sub)">\${dayjs(u.created_at).fromNow()}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:20px;font-weight:800;color:var(--accent)">\${u.progress_percentage}%</div>
          <div style="font-size:11px;color:var(--sub)">progress</div>
        </div>
      </div>
      <p style="font-size:14px;line-height:1.6;margin-bottom:12px">\${u.message}</p>
      \${tasks.length > 0 ? \`
        <div style="background:rgba(99,102,241,0.05);border-radius:8px;padding:10px;margin-bottom:12px">
          <div style="font-size:12px;font-weight:600;color:var(--sub);margin-bottom:6px">✅ Completed Tasks</div>
          \${tasks.map(t => \`<div style="font-size:13px;display:flex;align-items:center;gap:6px"><i class="fas fa-check-circle" style="color:#10b981;font-size:11px"></i> \${t}</div>\`).join('')}
        </div>
      \` : ''}
      <div style="margin-bottom:10px">
        <div class="progress-bar">
          <div class="progress-fill" style="width:\${u.progress_percentage}%"></div>
        </div>
      </div>
      <button class="btn btn-secondary" style="font-size:12px;padding:6px 12px" onclick="loadComments(\${u.id})">
        <i class="fas fa-comment"></i> Comments
      </button>
      <div id="comments-\${u.id}" style="display:none;margin-top:12px"></div>
    </div>
  \`;
}

function renderTaskItem(t) {
  const colors = { high: '#ef4444', medium: '#f59e0b', low: '#10b981' };
  return \`
    <div class="card" style="margin-bottom:10px;padding:12px">
      <div style="display:flex;align-items:flex-start;gap:8px">
        <input type="checkbox" \${t.status==='completed'?'checked':''} 
          onchange="toggleTask(\${t.id}, this.checked)"
          style="width:16px;height:16px;margin-top:2px;cursor:pointer;accent-color:var(--accent)">
        <div style="flex:1">
          <div style="font-size:14px;font-weight:500;\${t.status==='completed'?'text-decoration:line-through;color:var(--sub)':''}">\${t.title}</div>
          \${t.description ? \`<div style="font-size:12px;color:var(--sub);margin-top:2px">\${t.description}</div>\` : ''}
          <div style="display:flex;gap:8px;margin-top:4px">
            <span style="font-size:11px;font-weight:600;color:\${colors[t.priority]}">\${t.priority.toUpperCase()}</span>
            \${t.due_date ? \`<span style="font-size:11px;color:var(--sub)"><i class="fas fa-calendar"></i> \${dayjs(t.due_date).format('MMM D')}</span>\` : ''}
          </div>
        </div>
        <button onclick="deleteTask(\${t.id})" style="border:none;background:transparent;color:var(--sub);cursor:pointer;font-size:12px">
          <i class="fas fa-trash"></i>
        </button>
      </div>
    </div>
  \`;
}

// ── UPDATES VIEW ───────────────────────────────────────────────────────────────
function renderUpdates() {
  const projects = (state.projects||[]).filter(p => p.status === 'approved');
  return \`
    <div class="fade-in">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px">
        <h1 style="font-size:22px;font-weight:800">Daily Updates</h1>
        \${projects.length > 0 ? \`<button class="btn btn-primary" onclick="openModal('new-update-global')"><i class="fas fa-plus"></i> Post Update</button>\` : ''}
      </div>
      \${projects.length === 0
        ? \`<div class="empty-state card"><i class="fas fa-edit"></i><h3>No approved projects</h3><p>You can only post updates for approved projects. Submit a project idea first!</p></div>\`
        : \`<div id="all-updates"><div style="display:flex;align-items:center;justify-content:center;padding:40px"><div class="spinner"></div></div></div>\`
      }
    </div>
  \`;
}

// ── TASKS VIEW ─────────────────────────────────────────────────────────────────
function renderTasks() {
  const projects = (state.projects||[]).filter(p => p.status === 'approved');
  return \`
    <div class="fade-in">
      <h1 style="font-size:22px;font-weight:800;margin-bottom:24px">My Tasks</h1>
      \${projects.length === 0
        ? \`<div class="empty-state card"><i class="fas fa-tasks"></i><h3>No tasks yet</h3><p>Tasks appear here once you have an approved project</p></div>\`
        : \`<div id="all-tasks"><div style="display:flex;align-items:center;justify-content:center;padding:40px"><div class="spinner"></div></div></div>\`
      }
    </div>
  \`;
}

// ── TIMELINE VIEW ──────────────────────────────────────────────────────────────
function renderTimeline() {
  const projects = state.projects || [];
  if (projects.length === 0) return \`<div class="empty-state card"><i class="fas fa-stream"></i><h3>No projects yet</h3></div>\`;
  const p = projects[0];
  const updates = state.currentUpdates || [];
  return \`
    <div class="fade-in">
      <h1 style="font-size:22px;font-weight:800;margin-bottom:8px">Project Timeline</h1>
      <div style="margin-bottom:20px">
        <select onchange="loadProjectTimeline(this.value)" style="max-width:300px">
          \${projects.map(pr => \`<option value="\${pr.id}" \${state.timelineProject===pr.id?'selected':''}>\${pr.title}</option>\`).join('')}
        </select>
      </div>
      <div style="position:relative;padding:10px 0" id="timeline-container">
        <div class="timeline-item">
          <div class="timeline-dot"></div>
          <div class="card" style="padding:14px">
            <div style="font-size:12px;color:var(--sub)">Project Submitted</div>
            <div style="font-weight:600">\${p?.title}</div>
            <div style="font-size:12px;color:var(--sub);margin-top:4px">\${dayjs(p?.created_at).format('MMM D, YYYY')}</div>
          </div>
        </div>
        \${p?.status !== 'pending' ? \`
          <div class="timeline-item">
            <div class="timeline-dot" style="background:\${p.status==='approved'?'#10b981':'#ef4444'}"></div>
            <div class="card" style="padding:14px;border-left:3px solid \${p.status==='approved'?'#10b981':'#ef4444'}">
              <div style="font-size:12px;color:var(--sub)">Project \${p.status==='approved'?'Approved ✅':'Rejected ❌'}</div>
              <div style="font-weight:600">\${p.status==='rejected'?'Rejection reason: '+(p.rejection_reason||'N/A'):''}</div>
            </div>
          </div>
        \` : ''}
        \${[...updates].reverse().map(u => \`
          <div class="timeline-item">
            <div class="timeline-dot" style="background:#8b5cf6"></div>
            <div class="card" style="padding:14px">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
                <div style="font-size:12px;color:var(--sub)">\${dayjs(u.created_at).format('MMM D, YYYY • h:mm A')}</div>
                <span style="font-size:16px;font-weight:700;color:var(--accent)">\${u.progress_percentage}%</span>
              </div>
              <p style="font-size:14px">\${u.message}</p>
              <div style="margin-top:8px">
                <div class="progress-bar" style="height:6px">
                  <div class="progress-fill" style="width:\${u.progress_percentage}%"></div>
                </div>
              </div>
            </div>
          </div>
        \`).join('')}
      </div>
    </div>
  \`;
}

// ── NOTIFICATIONS ──────────────────────────────────────────────────────────────
function renderNotifications() {
  const notifs = state.notifications || [];
  return \`
    <div class="fade-in">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px">
        <h1 style="font-size:22px;font-weight:800">Notifications</h1>
        \${notifs.some(n => !n.is_read) ? \`<button class="btn btn-outline" onclick="markAllRead()"><i class="fas fa-check-double"></i> Mark all read</button>\` : ''}
      </div>
      \${notifs.length === 0
        ? \`<div class="empty-state card"><i class="fas fa-bell-slash"></i><h3>No notifications</h3></div>\`
        : notifs.map(n => \`
          <div class="card" style="margin-bottom:12px;cursor:pointer;\${!n.is_read?'border-left:3px solid var(--accent)':''}" onclick="markRead(\${n.id})">
            <div style="display:flex;gap:12px;align-items:flex-start">
              <div style="width:40px;height:40px;border-radius:10px;background:\${n.type==='success'?'rgba(16,185,129,0.15)':n.type==='error'?'rgba(239,68,68,0.15)':n.type==='warning'?'rgba(245,158,11,0.15)':'rgba(99,102,241,0.15)'};display:flex;align-items:center;justify-content:center;flex-shrink:0">
                <i class="fas fa-\${n.type==='success'?'check-circle':n.type==='error'?'times-circle':n.type==='warning'?'exclamation-triangle':'info-circle'}" style="color:\${n.type==='success'?'#10b981':n.type==='error'?'#ef4444':n.type==='warning'?'#f59e0b':'#6366f1'};font-size:16px"></i>
              </div>
              <div style="flex:1">
                <div style="font-weight:600;font-size:14px;\${!n.is_read?'':'color:var(--sub)'}">\${n.title}</div>
                <div style="font-size:13px;color:var(--sub);margin-top:4px">\${n.message}</div>
                <div style="font-size:12px;color:var(--sub);margin-top:6px">\${dayjs(n.created_at).fromNow()}</div>
              </div>
              \${!n.is_read ? '<div style="width:10px;height:10px;background:var(--accent);border-radius:50%;margin-top:4px;flex-shrink:0"></div>' : ''}
            </div>
          </div>
        \`).join('')
      }
    </div>
  \`;
}

// ── TEACHER DASHBOARD ──────────────────────────────────────────────────────────
function renderTeacherDashboard() {
  const an = state.analytics;
  if (!an) return \`<div style="display:flex;align-items:center;justify-content:center;height:200px"><div class="spinner"></div></div>\`;
  const { stats, recentUpdates, topStudents } = an;
  return \`
    <div class="fade-in">
      <div style="margin-bottom:24px">
        <h1 style="font-size:24px;font-weight:800">Teacher Dashboard</h1>
        <p style="color:var(--sub);font-size:14px">Monitor all student project progress</p>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;margin-bottom:24px">
        \${statCard('fas fa-folder','#6366f1', stats.totalProjects, 'Total Projects')}
        \${statCard('fas fa-check-circle','#10b981', stats.approvedProjects, 'Approved')}
        \${statCard('fas fa-clock','#f59e0b', stats.pendingProjects, 'Pending Review')}
        \${statCard('fas fa-users','#8b5cf6', stats.totalStudents, 'Students')}
        \${statCard('fas fa-edit','#06b6d4', stats.totalUpdates, 'Total Updates')}
      </div>
      <div style="display:grid;grid-template-columns:2fr 1fr;gap:20px">
        <div>
          <h2 style="font-size:16px;font-weight:700;margin-bottom:14px">Recent Updates</h2>
          \${(recentUpdates||[]).slice(0,5).map(u => \`
            <div class="card" style="margin-bottom:12px">
              <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
                <div class="avatar">\${(u.author_name||'U').slice(0,2).toUpperCase()}</div>
                <div>
                  <div style="font-weight:600;font-size:14px">\${u.author_name}</div>
                  <div style="font-size:12px;color:var(--sub)">\${u.project_title} • \${dayjs(u.created_at).fromNow()}</div>
                </div>
                <div style="margin-left:auto;font-size:18px;font-weight:800;color:var(--accent)">\${u.progress_percentage}%</div>
              </div>
              <p style="font-size:13px;color:var(--sub)">\${u.message?.slice(0,120)}...</p>
              <div class="progress-bar" style="margin-top:8px">
                <div class="progress-fill" style="width:\${u.progress_percentage}%"></div>
              </div>
            </div>
          \`).join('') || '<div class="card" style="text-align:center;padding:20px;color:var(--sub)">No updates yet</div>'}
        </div>
        <div>
          <h2 style="font-size:16px;font-weight:700;margin-bottom:14px">Top Active Students 🏆</h2>
          \${(topStudents||[]).map((s,i) => \`
            <div class="card" style="margin-bottom:10px;padding:14px">
              <div style="display:flex;align-items:center;gap:10px">
                <div style="width:30px;height:30px;border-radius:50%;background:\${i===0?'linear-gradient(135deg,#f59e0b,#f97316)':i===1?'linear-gradient(135deg,#94a3b8,#64748b)':'linear-gradient(135deg,#d97706,#b45309)'};display:flex;align-items:center;justify-content:center;font-weight:800;color:white;font-size:13px">\${i+1}</div>
                <div class="avatar" style="width:32px;height:32px;font-size:12px">\${(s.name||'U').slice(0,2).toUpperCase()}</div>
                <div style="flex:1">
                  <div style="font-size:14px;font-weight:600">\${s.name}</div>
                  <div style="font-size:12px;color:var(--sub)">\${s.update_count} updates</div>
                </div>
                <div style="text-align:right">
                  <div style="font-size:14px;font-weight:700;color:var(--accent)">\${Math.round(s.avg_progress||0)}%</div>
                  <div style="font-size:11px;color:var(--sub)">avg</div>
                </div>
              </div>
            </div>
          \`).join('') || '<div class="card" style="text-align:center;padding:20px;color:var(--sub)">No data yet</div>'}
        </div>
      </div>
    </div>
  \`;
}

// ── REVIEW ─────────────────────────────────────────────────────────────────────
function renderReview() {
  const projects = state.projects || [];
  const pending = projects.filter(p => p.status === 'pending');
  const all = projects;
  const filtered = all.filter(p => !state.reviewFilter || state.reviewFilter==='all' || p.status===state.reviewFilter);
  return \`
    <div class="fade-in">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;flex-wrap:wrap;gap:10px">
        <h1 style="font-size:22px;font-weight:800">Project Review Panel</h1>
        \${pending.length > 0 ? \`
          <button class="btn btn-success" onclick="bulkApproveAll()" style="font-size:13px">
            <i class="fas fa-check-double"></i> Approve All Pending (\${pending.length})
          </button>
        \` : ''}
      </div>
      \${pending.length > 0 ? \`
        <div style="background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);border-radius:10px;padding:12px 16px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
          <div style="display:flex;align-items:center;gap:10px">
            <i class="fas fa-exclamation-circle" style="color:#f59e0b"></i>
            <span style="font-size:14px;font-weight:600">\${pending.length} project(s) waiting for review</span>
          </div>
        </div>
      \` : ''}
      <div style="display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap">
        \${['all','pending','approved','rejected'].map(s => \`
          <button class="btn \${(state.reviewFilter||'all')===s?'btn-primary':'btn-secondary'}" onclick="setReviewFilter('\${s}')">
            \${s.charAt(0).toUpperCase()+s.slice(1)}
            <span style="opacity:0.7;font-size:11px">(\${s==='all'?all.length:all.filter(p=>p.status===s).length})</span>
          </button>
        \`).join('')}
      </div>
      \${filtered.map(p => {
          const techStack = safeJSON(p.tech_stack, []);
          const teamMembers = safeJSON(p.team_members, []);
          const isOverdue = p.status === 'approved' && dayjs(p.expected_completion).isBefore(dayjs());
          return \`
            <div class="card" style="margin-bottom:16px;\${p.status==='pending'?'border-left:3px solid #f59e0b':''}">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px">
                <div style="flex:1;min-width:200px">
                  <h3 style="font-size:16px;font-weight:700">\${p.title}</h3>
                  <p style="font-size:13px;color:var(--sub);margin-top:4px">\${p.description?.slice(0,120)}</p>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  <span class="badge badge-\${p.status}">\${p.status}</span>
                  \${isOverdue?'<span class="badge" style="background:#fee2e2;color:#991b1b">🔴 Overdue</span>':''}
                </div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;font-size:13px;margin-bottom:12px">
                <div><span style="color:var(--sub)">Student:</span> <strong>\${p.owner_name}</strong></div>
                <div><span style="color:var(--sub)">Dept:</span> \${p.department||'N/A'}</div>
                <div><span style="color:var(--sub)">Due:</span> \${dayjs(p.expected_completion).format('MMM D, YYYY')}</div>
                <div><span style="color:var(--sub)">Progress:</span> <strong>\${p.completion_percentage||0}%</strong></div>
              </div>
              <div style="margin-bottom:10px">
                \${techStack.map(t => \`<span class="tag">\${t}</span>\`).join('')}
              </div>
              <div style="margin-bottom:12px;font-size:13px;color:var(--sub)">
                <i class="fas fa-users"></i> Team: \${teamMembers.map(m => m.name).join(', ')}
              </div>
              \${p.rejection_reason ? \`<div style="background:rgba(239,68,68,0.1);border-radius:8px;padding:8px 12px;font-size:13px;color:#ef4444;margin-bottom:12px"><i class="fas fa-times-circle"></i> Rejection: \${p.rejection_reason}</div>\` : ''}
              \${p.completion_percentage > 0 ? \`
                <div style="margin-bottom:12px">
                  <div class="progress-bar"><div class="progress-fill" style="width:\${p.completion_percentage}%"></div></div>
                </div>
              \` : ''}
              <div style="display:flex;gap:10px;flex-wrap:wrap">
                \${p.status === 'pending' ? \`
                  <button class="btn btn-success" onclick="reviewProject(\${p.id},'approved')"><i class="fas fa-check"></i> Approve</button>
                  <button class="btn btn-danger" onclick="openRejectModal(\${p.id})"><i class="fas fa-times"></i> Reject</button>
                \` : ''}
                <button class="btn btn-outline" onclick="openProjectDetail(\${p.id})"><i class="fas fa-eye"></i> View Details</button>
                \${p.status === 'approved' ? \`<button class="btn btn-secondary" onclick="printProjectReport(\${p.id})"><i class="fas fa-file-export"></i> Report</button>\` : ''}
              </div>
            </div>
          \`;
        }).join('') || '<div class="empty-state card"><i class="fas fa-clipboard-check"></i><h3>No projects found</h3></div>'
      }
    </div>
  \`;
}

// ── MONITORING ─────────────────────────────────────────────────────────────────
function renderMonitoring() {
  const an = state.analytics;
  if (!an) return \`<div style="display:flex;align-items:center;justify-content:center;height:200px"><div class="spinner"></div></div>\`;
  const { recentUpdates } = an;
  const projects = (state.projects||[]).filter(p => p.status === 'approved');
  return \`
    <div class="fade-in">
      <h1 style="font-size:22px;font-weight:800;margin-bottom:24px">Progress Monitoring</h1>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px;margin-bottom:28px">
        \${projects.map(p => \`
          <div class="card" style="cursor:pointer" onclick="openProjectDetail(\${p.id})">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">
              <div>
                <h3 style="font-size:14px;font-weight:700">\${p.title}</h3>
                <p style="font-size:12px;color:var(--sub)">\${p.owner_name} • \${p.department||''}</p>
              </div>
              <div style="text-align:right">
                <div style="font-size:22px;font-weight:800;color:var(--accent)">\${p.completion_percentage||0}%</div>
              </div>
            </div>
            <div class="progress-bar" style="margin-bottom:8px">
              <div class="progress-fill" style="width:\${p.completion_percentage||0}%"></div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--sub)">
              <span><i class="fas fa-calendar"></i> Due \${dayjs(p.expected_completion).format('MMM D')}</span>
              <span>\${dayjs(p.expected_completion).isBefore(dayjs()) ? '<span style="color:#ef4444">Overdue!</span>' : dayjs(p.expected_completion).diff(dayjs(),'day')+' days left'}</span>
            </div>
          </div>
        \`).join('') || '<div class="empty-state card"><i class="fas fa-eye"></i><h3>No active projects</h3></div>'}
      </div>
      <h2 style="font-size:16px;font-weight:700;margin-bottom:14px">All Recent Updates</h2>
      \${(recentUpdates||[]).map(u => \`
        <div class="card" style="margin-bottom:12px">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px">
            <div class="avatar">\${(u.author_name||'U').slice(0,2).toUpperCase()}</div>
            <div style="flex:1">
              <div style="font-weight:600;font-size:14px">\${u.author_name}</div>
              <div style="font-size:12px;color:var(--sub)">Project: \${u.project_title} • \${dayjs(u.created_at).fromNow()}</div>
            </div>
            <span style="font-size:20px;font-weight:800;color:var(--accent)">\${u.progress_percentage}%</span>
          </div>
          <p style="font-size:13px;color:var(--text)">\${u.message}</p>
          <div class="progress-bar" style="margin-top:8px">
            <div class="progress-fill" style="width:\${u.progress_percentage}%"></div>
          </div>
          <button class="btn btn-secondary" style="font-size:12px;padding:5px 10px;margin-top:10px" onclick="openCommentModal(\${u.id})">
            <i class="fas fa-comment"></i> Add Feedback
          </button>
        </div>
      \`).join('') || '<div class="empty-state card"><i class="fas fa-edit"></i><h3>No updates yet</h3></div>'}
    </div>
  \`;
}

// ── STUDENTS ───────────────────────────────────────────────────────────────────
function renderStudents() {
  const students = state.students || [];
  const sorted = [...students].sort((a,b) => (b.update_count||0) - (a.update_count||0));
  return \`
    <div class="fade-in">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px">
        <h1 style="font-size:22px;font-weight:800">Students Overview</h1>
        <span style="font-size:14px;color:var(--sub)">\${students.length} student(s) enrolled</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:16px">
        \${sorted.map((s,i) => {
          const score = Math.min(100, (s.update_count||0)*8 + (s.project_count||0)*15);
          const scoreColor = score >= 70 ? '#10b981' : score >= 40 ? '#f59e0b' : '#ef4444';
          return \`
            <div class="card">
              <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
                \${i < 3 ? \`<div style="width:28px;height:28px;border-radius:50%;background:\${['linear-gradient(135deg,#f59e0b,#f97316)','linear-gradient(135deg,#94a3b8,#64748b)','linear-gradient(135deg,#d97706,#b45309)'][i]};display:flex;align-items:center;justify-content:center;font-weight:800;color:white;font-size:12px;flex-shrink:0">\${i+1}</div>\` : ''}
                <div class="avatar" style="width:42px;height:42px;font-size:15px">\${(s.name||'U').slice(0,2).toUpperCase()}</div>
                <div style="flex:1;min-width:0">
                  <div style="font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">\${s.name}</div>
                  <div style="font-size:12px;color:var(--sub)">\${s.email}</div>
                  <div style="font-size:12px;color:var(--sub)">\${s.department||'N/A'}</div>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:12px;margin-bottom:12px">
                <div style="background:rgba(99,102,241,0.08);border-radius:8px;padding:8px;text-align:center">
                  <div style="font-size:18px;font-weight:800;color:var(--accent)">\${s.project_count||0}</div>
                  <div style="color:var(--sub)">Projects</div>
                </div>
                <div style="background:rgba(16,185,129,0.08);border-radius:8px;padding:8px;text-align:center">
                  <div style="font-size:18px;font-weight:800;color:#10b981">\${s.update_count||0}</div>
                  <div style="color:var(--sub)">Updates</div>
                </div>
                <div style="background:rgba(139,92,246,0.08);border-radius:8px;padding:8px;text-align:center">
                  <div style="font-size:18px;font-weight:800;color:\${scoreColor}">\${score}</div>
                  <div style="color:var(--sub)">Score</div>
                </div>
              </div>
              <div style="margin-bottom:8px">
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px">
                  <span style="color:var(--sub)">Productivity</span>
                  <span style="font-weight:600;color:\${scoreColor}">\${score}%</span>
                </div>
                <div class="progress-bar">
                  <div style="height:100%;width:\${score}%;background:\${scoreColor};border-radius:4px;transition:width 0.5s"></div>
                </div>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between">
                \${s.update_count > 5 ? '<span class="badge badge-approved">🔥 Very Active</span>' : s.update_count > 2 ? '<span class="badge badge-info">👍 Active</span>' : '<span class="badge badge-pending">⚡ Needs Updates</span>'}
                <span style="font-size:11px;color:var(--sub)">Since \${dayjs(s.created_at).format('MMM YYYY')}</span>
              </div>
            </div>
          \`;
        }).join('') || '<div class="empty-state card"><i class="fas fa-users"></i><h3>No students found</h3></div>'}
      </div>
    </div>
  \`;
}

// ── ANALYTICS ─────────────────────────────────────────────────────────────────
function renderAnalytics() {
  const an = state.analytics;
  if (!an) return \`<div style="display:flex;align-items:center;justify-content:center;height:200px"><div class="spinner"></div></div>\`;
  return \`
    <div class="fade-in">
      <h1 style="font-size:22px;font-weight:800;margin-bottom:24px">Analytics Dashboard</h1>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px">
        <div class="card">
          <h3 style="font-weight:700;margin-bottom:16px">Projects by Status</h3>
          <canvas id="statusChart" width="300" height="200"></canvas>
        </div>
        <div class="card">
          <h3 style="font-weight:700;margin-bottom:16px">Update Activity (Last 30 days)</h3>
          <canvas id="activityChart" width="300" height="200"></canvas>
        </div>
      </div>
      <div class="card">
        <h3 style="font-weight:700;margin-bottom:16px">Student Activity Heatmap</h3>
        <div id="heatmap" style="display:flex;gap:2px;flex-wrap:wrap;padding:10px"></div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;color:var(--sub)">
          <span>Less</span>
          \${[0,1,2,3,4].map(i => \`<div class="heatmap-cell" style="background:\${i===0?'var(--border)':['#c7d2fe','#a5b4fc','#818cf8','#6366f1'][i-1]}"></div>\`).join('')}
          <span>More</span>
        </div>
      </div>
    </div>
  \`;
}

// ── SEARCH VIEW ────────────────────────────────────────────────────────────────
function renderSearch() {
  const results = state.searchResults;
  const q = state.searchQuery || '';
  return \`
    <div class="fade-in">
      <h1 style="font-size:22px;font-weight:800;margin-bottom:20px"><i class="fas fa-search" style="color:var(--accent)"></i> Search</h1>
      <div style="position:relative;margin-bottom:24px">
        <input id="search-input" type="text" placeholder="Search projects, updates, descriptions..." 
          value="\${q}" 
          oninput="handleSearch(this.value)"
          style="padding-left:44px;font-size:15px;height:48px">
        <i class="fas fa-search" style="position:absolute;left:16px;top:50%;transform:translateY(-50%);color:var(--sub)"></i>
        \${q ? \`<button onclick="clearSearch()" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);border:none;background:transparent;cursor:pointer;color:var(--sub);font-size:16px">✕</button>\` : ''}
      </div>
      \${!results && !q ? \`
        <div class="empty-state card">
          <i class="fas fa-search"></i>
          <h3>Search everything</h3>
          <p>Find projects, progress updates, and more</p>
        </div>
      \` : results ? \`
        <div>
          \${results.projects?.length > 0 ? \`
            <h3 style="font-size:15px;font-weight:700;margin-bottom:12px"><i class="fas fa-folder" style="color:var(--accent)"></i> Projects (\${results.projects.length})</h3>
            \${results.projects.map(p => \`
              <div class="card" style="margin-bottom:10px;cursor:pointer" onclick="openProjectDetail(\${p.id})">
                <div style="display:flex;align-items:center;justify-content:space-between">
                  <div>
                    <div style="font-weight:700">\${highlightText(p.title, q)}</div>
                    <div style="font-size:13px;color:var(--sub);margin-top:2px">\${highlightText(p.description?.slice(0,100), q)}...</div>
                    <div style="font-size:12px;color:var(--sub);margin-top:4px"><i class="fas fa-user"></i> \${p.owner_name}</div>
                  </div>
                  <span class="badge badge-\${p.status}">\${p.status}</span>
                </div>
              </div>
            \`).join('')}
          \` : ''}
          \${results.updates?.length > 0 ? \`
            <h3 style="font-size:15px;font-weight:700;margin:20px 0 12px"><i class="fas fa-edit" style="color:var(--accent)"></i> Updates (\${results.updates.length})</h3>
            \${results.updates.map(u => \`
              <div class="card" style="margin-bottom:10px">
                <div style="display:flex;gap:10px;align-items:flex-start">
                  <div class="avatar" style="width:32px;height:32px;font-size:12px">\${(u.author_name||'U').slice(0,2).toUpperCase()}</div>
                  <div style="flex:1">
                    <div style="font-size:13px;font-weight:600">\${u.author_name} <span style="color:var(--sub);font-weight:400">in \${u.project_title}</span></div>
                    <div style="font-size:14px;margin-top:4px">\${highlightText(u.message?.slice(0,150), q)}</div>
                    <div style="font-size:12px;color:var(--sub);margin-top:4px">\${dayjs(u.created_at).fromNow()} • \${u.progress_percentage}% progress</div>
                  </div>
                </div>
              </div>
            \`).join('')}
          \` : ''}
          \${(!results.projects?.length && !results.updates?.length) ? \`
            <div class="empty-state card">
              <i class="fas fa-search-minus"></i>
              <h3>No results for "\${q}"</h3>
              <p>Try different keywords</p>
            </div>
          \` : ''}
        </div>
      \` : '<div style="display:flex;justify-content:center;padding:40px"><div class="spinner"></div></div>'}
    </div>
  \`;
}

// ── PROFILE VIEW ────────────────────────────────────────────────────────────────
function renderProfile() {
  const u = state.user;
  const productivity = state.productivity;
  const colors = ['#6366f1','#10b981','#f59e0b','#ef4444','#8b5cf6','#06b6d4','#ec4899','#84cc16'];
  const currentColor = u?.avatar_color || '#6366f1';
  const initials = u?.name?.split(' ').map(n=>n[0]).join('').toUpperCase().slice(0,2) || 'U';
  return \`
    <div class="fade-in">
      <h1 style="font-size:22px;font-weight:800;margin-bottom:24px"><i class="fas fa-user-circle" style="color:var(--accent)"></i> My Profile</h1>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">
        <div>
          <div class="card" style="margin-bottom:16px">
            <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px">
              <div style="width:64px;height:64px;border-radius:16px;background:\${currentColor};display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:800;color:white">\${initials}</div>
              <div>
                <div style="font-size:18px;font-weight:800">\${u?.name}</div>
                <div style="font-size:13px;color:var(--sub)">\${u?.email}</div>
                <span class="badge badge-info" style="margin-top:4px">\${u?.role}</span>
              </div>
            </div>
            <form onsubmit="saveProfile(event)">
              <div style="margin-bottom:14px">
                <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Full Name</label>
                <input id="prof-name" value="\${u?.name||''}" required>
              </div>
              <div style="margin-bottom:14px">
                <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Department</label>
                <input id="prof-dept" value="\${u?.department||''}" placeholder="e.g. Computer Science">
              </div>
              <div style="margin-bottom:14px">
                <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Bio</label>
                <textarea id="prof-bio" rows="2" placeholder="Tell us about yourself...">\${u?.bio||''}</textarea>
              </div>
              <div style="margin-bottom:18px">
                <label style="font-size:13px;font-weight:600;display:block;margin-bottom:8px">Avatar Color</label>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                  \${colors.map(c => \`
                    <div onclick="selectAvatarColor('\${c}')" id="color-\${c.slice(1)}" 
                      style="width:30px;height:30px;border-radius:50%;background:\${c};cursor:pointer;border:3px solid \${c===currentColor?'white':'transparent'};box-shadow:\${c===currentColor?'0 0 0 3px '+c:'none'};transition:all 0.2s"></div>
                  \`).join('')}
                </div>
              </div>
              <button type="submit" class="btn btn-primary" style="width:100%;justify-content:center">
                <i class="fas fa-save"></i> Save Profile
              </button>
              <div id="prof-msg" style="margin-top:10px;font-size:13px;text-align:center"></div>
            </form>
          </div>
          <div class="card">
            <h3 style="font-weight:700;margin-bottom:16px"><i class="fas fa-lock" style="color:var(--accent)"></i> Change Password</h3>
            <form onsubmit="changePassword(event)">
              <div style="margin-bottom:12px">
                <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Current Password</label>
                <input id="pw-current" type="password" placeholder="••••••••">
              </div>
              <div style="margin-bottom:12px">
                <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">New Password</label>
                <input id="pw-new" type="password" placeholder="••••••••" minlength="6">
              </div>
              <div style="margin-bottom:16px">
                <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Confirm New Password</label>
                <input id="pw-confirm" type="password" placeholder="••••••••">
              </div>
              <button type="submit" class="btn btn-outline" style="width:100%;justify-content:center">
                <i class="fas fa-key"></i> Update Password
              </button>
              <div id="pw-msg" style="margin-top:10px;font-size:13px;text-align:center"></div>
            </form>
          </div>
        </div>
        <div>
          <div class="card" style="margin-bottom:16px">
            <h3 style="font-weight:700;margin-bottom:16px"><i class="fas fa-chart-line" style="color:var(--accent)"></i> Productivity Score</h3>
            \${productivity ? \`
              <div style="text-align:center;margin-bottom:20px">
                <div style="font-size:56px;font-weight:900;color:\${productivity.score>=70?'#10b981':productivity.score>=40?'#f59e0b':'#ef4444'}">\${productivity.score}</div>
                <div style="font-size:14px;color:var(--sub)">out of 100</div>
                <div style="margin-top:8px">
                  \${productivity.score >= 80 ? '<span class="badge badge-approved">🔥 Outstanding</span>' :
                    productivity.score >= 60 ? '<span class="badge badge-approved">✅ Good</span>' :
                    productivity.score >= 40 ? '<span class="badge badge-info">📈 Average</span>' :
                    '<span class="badge badge-pending">⚡ Needs Improvement</span>'}
                </div>
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                \${[
                  ['fas fa-edit','#6366f1','Updates (7d)', productivity.updates7],
                  ['fas fa-calendar','#10b981','Updates (30d)', productivity.updates30],
                  ['fas fa-tasks','#f59e0b','Tasks Done', productivity.tasksCompleted],
                  ['fas fa-fire','#ef4444','Streak Days', productivity.streakDays],
                ].map(([icon,color,label,val]) => \`
                  <div style="background:rgba(99,102,241,0.06);border-radius:10px;padding:12px;text-align:center">
                    <i class="\${icon}" style="color:\${color};font-size:18px;margin-bottom:6px"></i>
                    <div style="font-size:22px;font-weight:800">\${val}</div>
                    <div style="font-size:11px;color:var(--sub)">\${label}</div>
                  </div>
                \`).join('')}
              </div>
              <div style="margin-top:14px">
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
                  <span style="color:var(--sub)">Avg Progress per Update</span>
                  <span style="font-weight:700">\${productivity.avgProgress}%</span>
                </div>
                <div class="progress-bar" style="height:10px">
                  <div class="progress-fill" style="width:\${productivity.avgProgress}%"></div>
                </div>
              </div>
            \` : '<div style="text-align:center;padding:20px"><div class="spinner" style="margin:0 auto"></div></div>'}
          </div>
          <div class="card">
            <h3 style="font-weight:700;margin-bottom:14px"><i class="fas fa-info-circle" style="color:var(--accent)"></i> Account Info</h3>
            <div style="font-size:14px;display:flex;flex-direction:column;gap:10px">
              <div style="display:flex;justify-content:space-between;padding-bottom:8px;border-bottom:1px solid var(--border)">
                <span style="color:var(--sub)">Role</span>
                <span class="badge badge-info">\${u?.role}</span>
              </div>
              <div style="display:flex;justify-content:space-between;padding-bottom:8px;border-bottom:1px solid var(--border)">
                <span style="color:var(--sub)">Member since</span>
                <span>\${dayjs(u?.created_at).format('MMM D, YYYY')}</span>
              </div>
              <div style="display:flex;justify-content:space-between;padding-bottom:8px;border-bottom:1px solid var(--border)">
                <span style="color:var(--sub)">Total Projects</span>
                <span style="font-weight:700">\${(state.projects||[]).length}</span>
              </div>
              <div style="display:flex;justify-content:space-between">
                <span style="color:var(--sub)">Active Projects</span>
                <span style="font-weight:700;color:#10b981">\${(state.projects||[]).filter(p=>p.status==='approved').length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  \`;
}

// ─────────────────────────────── MODALS ───────────────────────────────────────
function renderModal() {
  const m = state.modal;
  let content = '';
  if (m.type === 'new-project') {
    content = \`
      <h2 style="font-size:20px;font-weight:800;margin-bottom:20px"><i class="fas fa-plus-circle" style="color:var(--accent)"></i> Submit New Project</h2>
      <form onsubmit="submitProject(event)">
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Project Title *</label>
          <input id="p-title" placeholder="e.g. Smart Campus Management System" required>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Description *</label>
          <textarea id="p-desc" rows="3" placeholder="Describe your project idea..." required></textarea>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Tech Stack * (comma-separated)</label>
          <input id="p-tech" placeholder="e.g. React, Node.js, MongoDB" required>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Team Members * (name:email, comma-separated)</label>
          <input id="p-team" placeholder="e.g. Alice:alice@mail.com, Bob:bob@mail.com" required>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Expected Completion *</label>
          <input id="p-date" type="date" required>
        </div>
        <div style="margin-bottom:20px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">GitHub URL (optional)</label>
          <input id="p-github" placeholder="https://github.com/...">
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-primary" style="flex:1;justify-content:center"><i class="fas fa-paper-plane"></i> Submit Project</button>
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
        <div id="modal-error" style="color:#ef4444;font-size:13px;margin-top:10px;text-align:center"></div>
      </form>
    \`;
  } else if (m.type === 'new-update' || m.type === 'new-update-global') {
    const projects = (state.projects||[]).filter(p => p.status === 'approved');
    content = \`
      <h2 style="font-size:20px;font-weight:800;margin-bottom:20px"><i class="fas fa-edit" style="color:var(--accent)"></i> Post Daily Update</h2>
      <form onsubmit="submitUpdate(event)">
        \${m.type === 'new-update-global' ? \`
          <div style="margin-bottom:14px">
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Project *</label>
            <select id="u-project" required>
              <option value="">Select project...</option>
              \${projects.map(p => \`<option value="\${p.id}">\${p.title}</option>\`).join('')}
            </select>
          </div>
        \` : \`<input type="hidden" id="u-project" value="\${state.currentProject?.id}">\`}
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">How are you feeling today?</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            \${[['excited','🤩','Excited'],['happy','😊','Happy'],['neutral','😐','Neutral'],['tired','😴','Tired'],['stressed','😫','Stressed']].map(([v,e,l]) => \`
              <label style="cursor:pointer;display:flex;align-items:center;gap:4px;background:rgba(99,102,241,0.06);padding:6px 12px;border-radius:8px;border:2px solid transparent" id="mood-label-\${v}">
                <input type="radio" name="mood" value="\${v}" \${v==='neutral'?'checked':''} onchange="selectMood('\${v}')" style="display:none">
                <span style="font-size:18px">\${e}</span><span style="font-size:13px">\${l}</span>
              </label>
            \`).join('')}
          </div>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">What did you work on today? *</label>
          <textarea id="u-message" rows="4" placeholder="e.g. Completed the authentication module, fixed login bugs, started working on dashboard..." required></textarea>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Completed Tasks (comma-separated)</label>
          <input id="u-tasks" placeholder="e.g. JWT Auth, Login Page, Registration">
        </div>
        <div style="margin-bottom:20px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Progress Percentage: <span id="progress-val">50</span>%</label>
          <input type="range" id="u-progress" min="0" max="100" value="50" oninput="document.getElementById('progress-val').textContent=this.value" style="width:100%;accent-color:var(--accent)">
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-primary" style="flex:1;justify-content:center"><i class="fas fa-paper-plane"></i> Post Update</button>
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
        <div id="modal-error" style="color:#ef4444;font-size:13px;margin-top:10px;text-align:center"></div>
      </form>
    \`;
  } else if (m.type === 'new-task') {
    content = \`
      <h2 style="font-size:20px;font-weight:800;margin-bottom:20px"><i class="fas fa-tasks" style="color:var(--accent)"></i> Add New Task</h2>
      <form onsubmit="submitTask(event)">
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Task Title *</label>
          <input id="t-title" placeholder="e.g. Implement real-time notifications" required>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Description</label>
          <textarea id="t-desc" rows="2" placeholder="Task description..."></textarea>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:20px">
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Priority</label>
            <select id="t-priority">
              <option value="low">Low</option>
              <option value="medium" selected>Medium</option>
              <option value="high">High</option>
            </select>
          </div>
          <div>
            <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Due Date</label>
            <input id="t-due" type="date">
          </div>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-primary" style="flex:1;justify-content:center"><i class="fas fa-plus"></i> Add Task</button>
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
        <div id="modal-error" style="color:#ef4444;font-size:13px;margin-top:10px;text-align:center"></div>
      </form>
    \`;
  } else if (m.type === 'reject') {
    content = \`
      <h2 style="font-size:20px;font-weight:800;margin-bottom:20px"><i class="fas fa-times-circle" style="color:#ef4444"></i> Reject Project</h2>
      <p style="color:var(--sub);margin-bottom:16px">Please provide a reason for rejection so the student can improve their proposal.</p>
      <form onsubmit="confirmReject(event)">
        <div style="margin-bottom:20px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Rejection Reason *</label>
          <textarea id="reject-reason" rows="4" placeholder="e.g. The project scope is too broad. Please narrow down the features and resubmit..." required></textarea>
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-danger" style="flex:1;justify-content:center"><i class="fas fa-times"></i> Reject Project</button>
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
      </form>
    \`;
  } else if (m.type === 'comment') {
    content = \`
      <h2 style="font-size:20px;font-weight:800;margin-bottom:20px"><i class="fas fa-comment" style="color:var(--accent)"></i> Add Feedback</h2>
      <form onsubmit="submitComment(event)">
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Feedback *</label>
          <textarea id="c-message" rows="4" placeholder="Your feedback and suggestions..." required></textarea>
        </div>
        <div style="margin-bottom:20px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Quality Rating (1-5)</label>
          <div style="display:flex;gap:8px">
            \${[1,2,3,4,5].map(i => \`
              <button type="button" onclick="setRating(\${i})" id="star-\${i}" class="btn" style="font-size:20px;padding:4px 8px;background:transparent">⭐</button>
            \`).join('')}
          </div>
          <input type="hidden" id="c-rating" value="5">
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-primary" style="flex:1;justify-content:center"><i class="fas fa-paper-plane"></i> Submit Feedback</button>
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
      </form>
    \`;
  } else if (m.type === 'edit-project') {
    const p = state.currentProject;
    const techStack = safeJSON(p?.tech_stack, []);
    const teamMembers = safeJSON(p?.team_members, []);
    content = \`
      <h2 style="font-size:20px;font-weight:800;margin-bottom:20px"><i class="fas fa-edit" style="color:var(--accent)"></i> Edit Project</h2>
      <form onsubmit="updateProject(event)">
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Project Title *</label>
          <input id="ep-title" value="\${p?.title||''}" required>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Description *</label>
          <textarea id="ep-desc" rows="3" required>\${p?.description||''}</textarea>
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Tech Stack (comma-separated)</label>
          <input id="ep-tech" value="\${techStack.join(', ')}">
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Team Members (name:email, comma-separated)</label>
          <input id="ep-team" value="\${teamMembers.map(m => m.name+(m.email?':'+m.email:'')).join(', ')}">
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Expected Completion</label>
          <input id="ep-date" type="date" value="\${p?.expected_completion?.slice(0,10)||''}">
        </div>
        <div style="margin-bottom:14px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">GitHub URL</label>
          <input id="ep-github" value="\${p?.github_url||''}" placeholder="https://github.com/...">
        </div>
        <div style="margin-bottom:20px">
          <label style="font-size:13px;font-weight:600;display:block;margin-bottom:6px">Overall Progress: <span id="ep-prog-val">\${p?.completion_percentage||0}</span>%</label>
          <input type="range" id="ep-progress" min="0" max="100" value="\${p?.completion_percentage||0}" oninput="document.getElementById('ep-prog-val').textContent=this.value" style="width:100%;accent-color:var(--accent)">
        </div>
        <div style="display:flex;gap:10px">
          <button type="submit" class="btn btn-primary" style="flex:1;justify-content:center"><i class="fas fa-save"></i> Save Changes</button>
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
        </div>
        <div id="modal-error" style="color:#ef4444;font-size:13px;margin-top:10px;text-align:center"></div>
      </form>
    \`;
  }
  return \`
    <div class="modal-overlay" onclick="handleOverlayClick(event)">
      <div class="modal fade-in">\${content}</div>
    </div>
  \`;
}

// ─────────────────────────────── EVENTS ───────────────────────────────────────
function attachEvents() {
  // Load data for specific views
  if (state.view === 'updates') loadAllUpdates();
  if (state.view === 'tasks') loadAllTasks();
  if (state.view === 'analytics') {
    setTimeout(() => {
      renderCharts();
      renderHeatmap();
    }, 100);
  }
  if (state.view === 'timeline' && state.projects?.length > 0) {
    const firstProject = state.projects[0];
    if (!state.timelineProject) {
      state.timelineProject = firstProject.id;
      loadProjectTimeline(firstProject.id);
    }
  }
  if (state.view === 'profile' && !state.productivity) {
    loadProductivity();
  }
  if (state.view === 'search' && state.searchQuery?.length >= 2 && !state.searchResults) {
    handleSearch(state.searchQuery);
  }
  // Init mood selection
  selectMood('neutral');
}

function handleOverlayClick(e) {
  if (e.target.classList.contains('modal-overlay')) closeModal();
}

// ─────────────────────────────── ACTIONS ──────────────────────────────────────
function switchAuthTab(tab) {
  document.getElementById('tab-login').style.background = tab === 'login' ? 'white' : 'transparent';
  document.getElementById('tab-login').style.boxShadow = tab === 'login' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none';
  document.getElementById('tab-register').style.background = tab === 'register' ? 'white' : 'transparent';
  document.getElementById('tab-register').style.boxShadow = tab === 'register' ? '0 1px 4px rgba(0,0,0,0.1)' : 'none';
  document.getElementById('auth-form').innerHTML = tab === 'login' ? renderLoginForm() : renderRegisterForm();
}

async function handleLogin(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Logging in...'; }
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  try {
    const data = await api.post('/auth/login', { email, password });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('pf_token', data.token);
    await loadInitialData();
    render();
  } catch(err) {
    const errEl = document.getElementById('auth-error');
    if (errEl) errEl.textContent = err.message || 'Login failed. Please try again.';
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Login'; }
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating...'; }
  const name = document.getElementById('reg-name').value;
  const email = document.getElementById('reg-email').value;
  const password = document.getElementById('reg-password').value;
  const role = document.getElementById('reg-role').value;
  const department = document.getElementById('reg-dept').value;
  try {
    const data = await api.post('/auth/register', { name, email, password, role, department });
    state.token = data.token;
    state.user = data.user;
    localStorage.setItem('pf_token', data.token);
    await loadInitialData();
    render();
  } catch(err) {
    const errEl = document.getElementById('auth-error');
    if (errEl) errEl.textContent = err.message || 'Registration failed. Please try again.';
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-user-plus"></i> Create Account'; }
  }
}

function logout() {
  state.token = null; state.user = null; state.projects = [];
  state.notifications = []; state.analytics = null;
  localStorage.removeItem('pf_token');
  render();
}

function navigate(view) {
  state.view = view;
  render();
}

function toggleTheme() {
  state.theme = state.theme === 'light' ? 'dark' : 'light';
  localStorage.setItem('pf_theme', state.theme);
  document.documentElement.setAttribute('data-theme', state.theme);
  render();
}

function openModal(type, data) {
  state.modal = { type, data };
  render();
}

function closeModal() {
  state.modal = null;
  render();
}

function setReviewFilter(f) {
  state.reviewFilter = f;
  render();
}

function setProjectFilter(f) {
  state.projectFilter = f;
  render();
}

// Search
let searchTimer = null;
function handleSearch(q) {
  state.searchQuery = q;
  state.searchResults = null;
  if (searchTimer) clearTimeout(searchTimer);
  if (!q || q.length < 2) { render(); return; }
  render();
  searchTimer = setTimeout(async () => {
    try {
      const res = await api.get('/search?q=' + encodeURIComponent(q));
      state.searchResults = res;
      render();
    } catch(e) { state.searchResults = { projects:[], updates:[] }; render(); }
  }, 400);
}

function clearSearch() {
  state.searchQuery = '';
  state.searchResults = null;
  render();
}

function highlightText(text, q) {
  if (!text || !q) return text || '';
  // Escape regex special chars without using {} in the pattern (avoids template literal parse issues)
  const escaped = q.split('').map(c => '\\\\^$.|?*+()[]'.includes(c) ? '\\\\' + c : c).join('');
  try {
    const re = new RegExp('(' + escaped + ')', 'gi');
    return text.replace(re, '<mark style="background:#fef08a;border-radius:2px;padding:0 2px">$1</mark>');
  } catch { return text; }
}

// Avatar color picker
function selectAvatarColor(color) {
  state.selectedAvatarColor = color;
  document.querySelectorAll('[id^="color-"]').forEach(el => {
    const c = '#' + el.id.slice(6);
    el.style.border = '3px solid transparent';
    el.style.boxShadow = 'none';
  });
  const el = document.getElementById('color-' + color.slice(1));
  if (el) { el.style.border = '3px solid white'; el.style.boxShadow = '0 0 0 3px ' + color; }
}

// Save profile
async function saveProfile(e) {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...'; }
  try {
    await api.put('/profile', {
      name: document.getElementById('prof-name').value,
      department: document.getElementById('prof-dept').value,
      bio: document.getElementById('prof-bio').value,
      avatar_color: state.selectedAvatarColor || state.user?.avatar_color,
    });
    state.user = await api.get('/auth/me');
    const msg = document.getElementById('prof-msg');
    if (msg) { msg.style.color = '#10b981'; msg.textContent = '✅ Profile updated successfully!'; }
    render();
  } catch(err) {
    const msg = document.getElementById('prof-msg');
    if (msg) { msg.style.color = '#ef4444'; msg.textContent = err.message; }
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Save Profile'; }
  }
}

// Change password
async function changePassword(e) {
  e.preventDefault();
  const np = document.getElementById('pw-new').value;
  const cp = document.getElementById('pw-confirm').value;
  const msg = document.getElementById('pw-msg');
  if (np !== cp) { msg.style.color = '#ef4444'; msg.textContent = 'Passwords do not match'; return; }
  try {
    await api.put('/profile/password', {
      current_password: document.getElementById('pw-current').value,
      new_password: np,
    });
    msg.style.color = '#10b981'; msg.textContent = '✅ Password changed successfully!';
    e.target.reset();
  } catch(err) { msg.style.color = '#ef4444'; msg.textContent = err.message; }
}

// Update project
async function updateProject(e) {
  e.preventDefault();
  try {
    const p = state.currentProject;
    const techStack = document.getElementById('ep-tech').value.split(',').map(s=>s.trim()).filter(Boolean);
    const teamRaw = document.getElementById('ep-team').value;
    const teamMembers = teamRaw.split(',').map(s => {
      const parts = s.trim().split(':');
      return { name: parts[0]?.trim(), email: parts[1]?.trim() || '' };
    }).filter(m => m.name);
    await api.put('/projects/' + p.id, {
      title: document.getElementById('ep-title').value,
      description: document.getElementById('ep-desc').value,
      tech_stack: techStack,
      team_members: teamMembers,
      expected_completion: document.getElementById('ep-date').value,
      github_url: document.getElementById('ep-github').value || null,
      completion_percentage: parseInt(document.getElementById('ep-progress').value),
    });
    closeModal();
    await openProjectDetail(p.id);
    await refreshProjects();
  } catch(err) {
    const el = document.getElementById('modal-error');
    if (el) el.textContent = err.message;
  }
}

// Delete project
async function deleteProject(id) {
  if (!confirm('Delete this project and all its updates? This cannot be undone.')) return;
  try {
    await api.delete('/projects/' + id);
    await refreshProjects();
    navigate('projects');
  } catch(err) { alert(err.message); }
}

// Bulk approve
async function bulkApproveAll() {
  const pending = (state.projects||[]).filter(p => p.status === 'pending');
  if (!pending.length) return;
  if (!confirm(\`Approve all \${pending.length} pending projects?\`)) return;
  try {
    await api.post('/projects/bulk-approve', { ids: pending.map(p => p.id) });
    await refreshProjects();
    render();
    alert(\`✅ \${pending.length} project(s) approved!\`);
  } catch(err) { alert(err.message); }
}

// Print/Export project report
async function printProjectReport(id) {
  try {
    const report = await api.get('/projects/' + id + '/report');
    const p = report.project;
    const techStack = safeJSON(p.tech_stack, []);
    const teamMembers = safeJSON(p.team_members, []);
    const w = window.open('', '_blank');
    w.document.write(\`
      <!DOCTYPE html><html><head><title>Project Report - \${p.title}</title>
      <style>
        body{font-family:Arial,sans-serif;max-width:800px;margin:40px auto;padding:20px;color:#1e293b}
        h1{color:#6366f1;border-bottom:3px solid #6366f1;padding-bottom:10px}
        h2{color:#475569;margin-top:30px;border-bottom:1px solid #e2e8f0;padding-bottom:6px}
        .badge{display:inline-block;padding:3px 10px;border-radius:20px;font-size:12px;font-weight:700}
        .badge-approved{background:#d1fae5;color:#065f46} .badge-pending{background:#fef3c7;color:#92400e} .badge-rejected{background:#fee2e2;color:#991b1b}
        .info-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:20px}
        .info-item{background:#f8fafc;padding:10px;border-radius:8px}
        .info-item span{color:#64748b;font-size:12px;display:block}
        .update-card{border:1px solid #e2e8f0;border-radius:8px;padding:14px;margin-bottom:10px}
        .task-item{padding:6px 10px;border-radius:6px;margin-bottom:6px;background:#f8fafc;font-size:13px}
        .completed{text-decoration:line-through;color:#94a3b8}
        .tag{display:inline-block;background:#ede9fe;color:#6366f1;padding:2px 8px;border-radius:4px;font-size:12px;margin:2px}
        .progress-bar{background:#e2e8f0;height:10px;border-radius:5px;overflow:hidden}
        .progress-fill{height:100%;background:linear-gradient(90deg,#6366f1,#8b5cf6);border-radius:5px}
        @media print{body{margin:0}}
      </style></head><body>
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">
        <div style="width:40px;height:40px;background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:10px;display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:18px">P</div>
        <div><div style="font-size:11px;color:#64748b">ProjectFlow</div><div style="font-size:13px;font-weight:700">Project Report — Generated \${new Date().toLocaleDateString()}</div></div>
      </div>
      <h1>\${p.title}</h1>
      <p style="color:#64748b">\${p.description}</p>
      <div class="info-grid">
        <div class="info-item"><span>Status</span><span class="badge badge-\${p.status}">\${p.status}</span></div>
        <div class="info-item"><span>Completion</span><strong>\${p.completion_percentage||0}%</strong></div>
        <div class="info-item"><span>Student</span><strong>\${p.owner_name}</strong></div>
        <div class="info-item"><span>Department</span>\${p.department||'N/A'}</div>
        <div class="info-item"><span>Due Date</span>\${p.expected_completion}</div>
        <div class="info-item"><span>Team</span>\${teamMembers.map(m=>m.name).join(', ')}</div>
      </div>
      <div style="margin-bottom:6px"><strong>Tech Stack:</strong></div>
      <div style="margin-bottom:20px">\${techStack.map(t=>\`<span class="tag">\${t}</span>\`).join('')}</div>
      <div class="progress-bar" style="margin-bottom:20px"><div class="progress-fill" style="width:\${p.completion_percentage||0}%"></div></div>
      <h2>📋 Daily Updates (\${report.updates.length})</h2>
      \${report.updates.map(u => \`
        <div class="update-card">
          <div style="display:flex;justify-content:space-between;margin-bottom:6px">
            <strong>\${u.author_name}</strong>
            <span style="color:#6366f1;font-weight:700">\${u.progress_percentage}%</span>
          </div>
          <div style="font-size:12px;color:#64748b;margin-bottom:8px">\${new Date(u.created_at).toLocaleDateString()}</div>
          <p style="margin:0">\${u.message}</p>
        </div>
      \`).join('')}
      <h2>✅ Tasks (\${report.tasks.length})</h2>
      \${report.tasks.map(t=>\`<div class="task-item \${t.status==='completed'?'completed':''}">\${t.status==='completed'?'✅':'⏳'} \${t.title} <span style="float:right;color:#64748b;font-size:11px">\${t.priority}</span></div>\`).join('')}
      <h2>💬 Teacher Comments (\${report.comments.length})</h2>
      \${report.comments.map(c=>\`<div style="border-left:3px solid #6366f1;padding:8px 12px;margin-bottom:8px;font-size:13px"><strong>\${c.author_name}:</strong> \${c.message}</div>\`).join('')}
      <div style="margin-top:40px;text-align:center;color:#94a3b8;font-size:12px;border-top:1px solid #e2e8f0;padding-top:16px">Generated by ProjectFlow • \${new Date().toLocaleString()}</div>
      <script>window.onload=()=>{window.print()}</script>
      </body></html>
    \`);
    w.document.close();
  } catch(err) { alert('Could not generate report: ' + err.message); }
}

function selectMood(mood) {
  document.querySelectorAll('[id^="mood-label-"]').forEach(el => {
    el.style.borderColor = 'transparent';
    el.style.background = 'rgba(99,102,241,0.06)';
  });
  const el = document.getElementById('mood-label-' + mood);
  if (el) {
    el.style.borderColor = 'var(--accent)';
    el.style.background = 'rgba(99,102,241,0.12)';
    el.querySelector('input').checked = true;
  }
}

function setRating(n) {
  document.getElementById('c-rating').value = n;
  for (let i = 1; i <= 5; i++) {
    document.getElementById('star-' + i).style.opacity = i <= n ? '1' : '0.3';
  }
}

async function submitProject(e) {
  e.preventDefault();
  try {
    const techStack = document.getElementById('p-tech').value.split(',').map(s => s.trim()).filter(Boolean);
    const teamRaw = document.getElementById('p-team').value;
    const teamMembers = teamRaw.split(',').map(s => {
      const parts = s.trim().split(':');
      return { name: parts[0]?.trim(), email: parts[1]?.trim() || '' };
    }).filter(m => m.name);
    await api.post('/projects', {
      title: document.getElementById('p-title').value,
      description: document.getElementById('p-desc').value,
      tech_stack: techStack,
      team_members: teamMembers,
      expected_completion: document.getElementById('p-date').value,
      github_url: document.getElementById('p-github').value || undefined,
    });
    closeModal();
    await refreshProjects();
    navigate('projects');
  } catch(err) {
    document.getElementById('modal-error').textContent = err.message;
  }
}

async function submitUpdate(e) {
  e.preventDefault();
  try {
    const projectId = document.getElementById('u-project').value;
    if (!projectId) { document.getElementById('modal-error').textContent = 'Please select a project'; return; }
    const mood = document.querySelector('input[name="mood"]:checked')?.value || 'neutral';
    const tasks = document.getElementById('u-tasks').value.split(',').map(t => t.trim()).filter(Boolean);
    await api.post(\`/projects/\${projectId}/updates\`, {
      message: document.getElementById('u-message').value,
      tasks_completed: tasks,
      progress_percentage: parseInt(document.getElementById('u-progress').value),
      mood,
    });
    closeModal();
    await refreshProjects();
    if (state.currentProject?.id == projectId) {
      await openProjectDetail(projectId);
    }
  } catch(err) {
    document.getElementById('modal-error').textContent = err.message;
  }
}

async function submitTask(e) {
  e.preventDefault();
  try {
    await api.post(\`/projects/\${state.currentProject.id}/tasks\`, {
      title: document.getElementById('t-title').value,
      description: document.getElementById('t-desc').value,
      priority: document.getElementById('t-priority').value,
      due_date: document.getElementById('t-due').value || undefined,
    });
    closeModal();
    await openProjectDetail(state.currentProject.id);
  } catch(err) {
    document.getElementById('modal-error').textContent = err.message;
  }
}

async function reviewProject(id, status) {
  try {
    await api.patch(\`/projects/\${id}/status\`, { status });
    await refreshProjects();
    render();
  } catch(err) { alert(err.message); }
}

function openRejectModal(id) {
  state.modal = { type: 'reject', data: { id } };
  render();
}

async function confirmReject(e) {
  e.preventDefault();
  const reason = document.getElementById('reject-reason').value;
  await reviewProject(state.modal.data.id, 'rejected');
  await api.patch(\`/projects/\${state.modal.data.id}/status\`, { status: 'rejected', rejection_reason: reason });
  closeModal();
  await refreshProjects();
  render();
}

function openCommentModal(updateId) {
  state.modal = { type: 'comment', data: { updateId } };
  render();
}

async function submitComment(e) {
  e.preventDefault();
  try {
    await api.post(\`/updates/\${state.modal.data.updateId}/comments\`, {
      message: document.getElementById('c-message').value,
      quality_rating: parseInt(document.getElementById('c-rating').value),
    });
    closeModal();
    if (state.view === 'analytics' || state.view === 'monitoring') {
      await loadAnalytics();
      render();
    }
  } catch(err) { alert(err.message); }
}

async function toggleTask(id, checked) {
  await api.patch(\`/tasks/\${id}\`, { status: checked ? 'completed' : 'pending' });
}

async function deleteTask(id) {
  if (!confirm('Delete this task?')) return;
  await api.delete(\`/tasks/\${id}\`);
  await openProjectDetail(state.currentProject.id);
}

async function openProjectDetail(id) {
  state.view = 'project-detail';
  const [project, updates, tasks] = await Promise.all([
    api.get(\`/projects/\${id}\`),
    api.get(\`/projects/\${id}/updates\`),
    api.get(\`/projects/\${id}/tasks\`),
  ]);
  state.currentProject = project;
  state.currentUpdates = updates;
  state.currentTasks = tasks;
  render();
}

async function loadComments(updateId) {
  const el = document.getElementById('comments-' + updateId);
  if (!el) return;
  if (el.style.display === 'block') { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML = '<div style="color:var(--sub);font-size:13px">Loading...</div>';
  const comments = await api.get(\`/updates/\${updateId}/comments\`);
  el.innerHTML = \`
    \${comments.map(c => \`
      <div style="display:flex;gap:8px;margin-bottom:10px;padding:10px;background:rgba(99,102,241,0.04);border-radius:8px">
        <div class="avatar" style="width:28px;height:28px;font-size:11px">\${(c.author_name||'U').slice(0,2).toUpperCase()}</div>
        <div style="flex:1">
          <div style="font-size:13px;font-weight:600">\${c.author_name} <span style="color:var(--sub);font-weight:400;font-size:11px">\${dayjs(c.created_at).fromNow()}</span>
            \${c.quality_rating ? ' ' + '⭐'.repeat(c.quality_rating) : ''}
          </div>
          <div style="font-size:13px;margin-top:2px">\${c.message}</div>
        </div>
      </div>
    \`).join('') || '<div style="color:var(--sub);font-size:13px">No comments yet</div>'}
    <div style="display:flex;gap:8px;margin-top:10px">
      <input id="comment-input-\${updateId}" placeholder="Add a comment..." style="flex:1">
      <button class="btn btn-primary" style="padding:8px 14px" onclick="addComment(\${updateId})"><i class="fas fa-paper-plane"></i></button>
    </div>
  \`;
}

async function addComment(updateId) {
  const input = document.getElementById('comment-input-' + updateId);
  if (!input?.value.trim()) return;
  await api.post(\`/updates/\${updateId}/comments\`, { message: input.value });
  input.value = '';
  await loadComments(updateId);
  await loadComments(updateId); // reload
}

async function markRead(id) {
  await api.patch(\`/notifications/\${id}/read\`);
  await loadNotifications();
  render();
}

async function markAllRead() {
  await api.patch('/notifications/read-all');
  await loadNotifications();
  render();
}

async function loadAllUpdates() {
  try {
    const projects = (state.projects||[]).filter(p => p.status === 'approved');
    const allUpdates = [];
    for (const p of projects) {
      const updates = await api.get(\`/projects/\${p.id}/updates\`);
      allUpdates.push(...updates.map(u => ({ ...u, project_title: p.title })));
    }
    allUpdates.sort((a,b) => new Date(b.created_at) - new Date(a.created_at));
    const el = document.getElementById('all-updates');
    if (!el) return;
    el.innerHTML = allUpdates.length === 0
      ? \`<div class="empty-state card"><i class="fas fa-edit"></i><h3>No updates yet</h3><p>Post your first daily progress update from a project</p></div>\`
      : allUpdates.map(u => \`
          <div style="margin-bottom:6px;font-size:12px;color:var(--sub);font-weight:600">
            <i class="fas fa-folder" style="color:var(--accent)"></i> \${u.project_title}
          </div>
          \${renderUpdateCard(u)}
        \`).join('');
  } catch(e) {}
}

async function loadAllTasks() {
  try {
    const projects = (state.projects||[]).filter(p => p.status === 'approved');
    const el = document.getElementById('all-tasks');
    if (!el) return;
    let html = '';
    for (const p of projects) {
      const tasks = await api.get(\`/projects/\${p.id}/tasks\`);
      if (tasks.length > 0) {
        html += \`
          <div style="margin-bottom:20px">
            <h3 style="font-weight:700;margin-bottom:12px;font-size:15px">
              <i class="fas fa-folder" style="color:var(--accent)"></i> \${p.title}
            </h3>
            \${tasks.map(t => renderTaskItem(t)).join('')}
          </div>
        \`;
      }
    }
    el.innerHTML = html || \`<div class="empty-state card"><i class="fas fa-tasks"></i><h3>No tasks yet</h3><p>Add tasks in your project detail view</p></div>\`;
  } catch(e) {}
}

async function loadProjectTimeline(projectId) {
  state.timelineProject = parseInt(projectId);
  const [project, updates] = await Promise.all([
    api.get(\`/projects/\${projectId}\`),
    api.get(\`/projects/\${projectId}/updates\`),
  ]);
  state.currentProject = project;
  state.currentUpdates = updates;
  render();
}

function renderCharts() {
  const an = state.analytics;
  if (!an) return;
  // Status chart
  const ctx1 = document.getElementById('statusChart');
  if (ctx1) {
    new Chart(ctx1, {
      type: 'doughnut',
      data: {
        labels: an.projectsByStatus.map(s => s.status),
        datasets: [{ data: an.projectsByStatus.map(s => s.count), backgroundColor: ['#f59e0b','#10b981','#ef4444','#6366f1'] }]
      },
      options: { plugins: { legend: { position: 'bottom' } }, responsive: true }
    });
  }
  // Activity chart
  const ctx2 = document.getElementById('activityChart');
  if (ctx2 && an.weeklyActivity?.length > 0) {
    new Chart(ctx2, {
      type: 'bar',
      data: {
        labels: an.weeklyActivity.map(d => dayjs(d.day).format('MMM D')),
        datasets: [{ label: 'Updates', data: an.weeklyActivity.map(d => d.count), backgroundColor: '#6366f1', borderRadius: 4 }]
      },
      options: { responsive: true, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
    });
  }
}

function renderHeatmap() {
  const el = document.getElementById('heatmap');
  if (!el) return;
  const an = state.analytics;
  const activityMap = {};
  (an?.weeklyActivity||[]).forEach(d => { activityMap[d.day] = d.count; });
  const cells = [];
  for (let i = 29; i >= 0; i--) {
    const day = dayjs().subtract(i,'day').format('YYYY-MM-DD');
    const count = activityMap[day] || 0;
    const color = count === 0 ? 'var(--border)' : count === 1 ? '#c7d2fe' : count === 2 ? '#a5b4fc' : count <= 4 ? '#818cf8' : '#6366f1';
    cells.push(\`<div class="heatmap-cell" style="background:\${color}" title="\${day}: \${count} updates"></div>\`);
  }
  el.innerHTML = cells.join('');
}

// ─────────────────────────────── DATA LOADING ─────────────────────────────────
async function loadInitialData() {
  const [me, projects, notifications] = await Promise.all([
    api.get('/auth/me'),
    api.get('/projects'),
    api.get('/notifications'),
  ]);
  state.user = me;
  state.projects = projects;
  state.notifications = notifications;
  state.unreadCount = notifications.filter(n => !n.is_read).length;
  if (['teacher','admin'].includes(me.role)) {
    await Promise.all([loadAnalytics(), loadStudents()]);
  }
}

async function refreshProjects() {
  state.projects = await api.get('/projects');
}

async function loadNotifications() {
  state.notifications = await api.get('/notifications');
  state.unreadCount = state.notifications.filter(n => !n.is_read).length;
}

async function loadAnalytics() {
  state.analytics = await api.get('/analytics');
}

async function loadStudents() {
  state.students = await api.get('/students');
}

async function loadProductivity() {
  if (!state.user) return;
  try {
    state.productivity = await api.get('/productivity/' + state.user.id);
    if (state.view === 'profile') render();
  } catch(e) { console.warn('Productivity load failed', e); }
}

// ─────────────────────────────── HELPERS ──────────────────────────────────────
function safeJSON(str, fallback) {
  try { return JSON.parse(str || '[]'); } catch { return fallback; }
}

// ─────────────────────────────── INIT ─────────────────────────────────────────
async function init() {
  if (state.token) {
    try {
      await loadInitialData();
    } catch(e) {
      console.warn('Session expired, clearing token:', e);
      state.token = null;
      localStorage.removeItem('pf_token');
    }
  }
  render();
}

init();
</script>
</body>
</html>`;
}

export default app
