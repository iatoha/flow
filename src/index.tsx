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
<script src="/static/app.js"></script>
</body>
</html>`;
}

export default app
