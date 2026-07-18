/**
 * ProjectFlow — Preview Server (No MongoDB Required)
 * Uses in-memory store with pre-seeded demo data.
 * Run: node preview-server.js
 */

const express = require('express');
const cors    = require('cors');
const path    = require('path');
const crypto  = require('crypto');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));

// ── In-memory store ───────────────────────────────────────────────────────────
const DB = {
  users: [], projects: [], updates: [], tasks: [],
  notifications: [], announcements: [], grades: [], comments: []
};

// ── Tiny ID / password helpers ────────────────────────────────────────────────
const uid   = () => crypto.randomBytes(12).toString('hex');
const now   = () => new Date().toISOString();
const hashPw = pw => crypto.createHash('sha256').update(pw + 'pf_salt').digest('hex');
const checkPw = (pw, h) => hashPw(pw) === h;

// ── JWT-like token (simple HMAC) ──────────────────────────────────────────────
const SECRET = 'pf_preview_secret';
const signToken = payload => {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64');
  const sig  = crypto.createHmac('sha256', SECRET).update(data).digest('base64');
  return `${data}.${sig}`;
};
const verifyToken = token => {
  try {
    const [data, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', SECRET).update(data).digest('base64');
    if (sig !== expected) return null;
    return JSON.parse(Buffer.from(data, 'base64').toString());
  } catch { return null; }
};

// ── Auth middleware ───────────────────────────────────────────────────────────
const auth = (req, res, next) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ error: 'Invalid token' });
  const user = DB.users.find(u => u._id === payload.id);
  if (!user) return res.status(401).json({ error: 'User not found' });
  req.user = user;
  next();
};
const teacherOnly = (req, res, next) =>
  ['teacher', 'admin'].includes(req.user?.role) ? next() : res.status(403).json({ error: 'Teacher only' });

// ── Letter grade ──────────────────────────────────────────────────────────────
const letterGrade = s => s >= 80 ? 'A+' : s >= 70 ? 'A' : s >= 60 ? 'A-' : s >= 50 ? 'B' : s >= 40 ? 'C' : s >= 33 ? 'D' : 'F';

// ══════════════════════════════════════════════════════════════════════════════
// SEED DATA
// ══════════════════════════════════════════════════════════════════════════════
// Fixed IDs so tokens survive server restarts
const TEACHER_ID  = 'aaa000000001000000000001';
const ALICE_ID    = 'aaa000000002000000000002';
const BOB_ID      = 'aaa000000003000000000003';
const CHARLIE_ID  = 'aaa000000004000000000004';
const P1_ID = 'bbb000000001000000000001', P2_ID = 'bbb000000002000000000002', P3_ID = 'bbb000000003000000000003', P4_ID = 'bbb000000004000000000004', P5_ID = 'bbb000000005000000000005';
const A1_ID = 'ccc000000001000000000001', A2_ID = 'ccc000000002000000000002', A3_ID = 'ccc000000003000000000003';
const G1_ID = 'ddd000000001000000000001', G2_ID = 'ddd000000002000000000002';

DB.users = [
  { _id: TEACHER_ID, name: 'Prof. Nasim Ahmed', email: 'teacher@demo.com', password: hashPw('password123'), role: 'teacher', department: 'Computer Science', avatar_color: '#6366f1', bio: 'Senior lecturer in software engineering', createdAt: now() },
  { _id: ALICE_ID,   name: 'Toha Rahman',  email: 'alice@demo.com',   password: hashPw('password123'), role: 'student', department: 'Computer Science', avatar_color: '#10b981', bio: 'Passionate about full-stack development', createdAt: now() },
  { _id: BOB_ID,     name: 'Alamin Hossain',   email: 'bob@demo.com',     password: hashPw('password123'), role: 'student', department: 'Software Engineering', avatar_color: '#f59e0b', bio: 'AI/ML enthusiast', createdAt: now() },
  { _id: CHARLIE_ID, name: 'Shimmanto Islam', email: 'charlie@demo.com', password: hashPw('password123'), role: 'student', department: 'Data Science', avatar_color: '#8b5cf6', bio: 'Data science and visualisation', createdAt: now() },
];

const d30 = n => new Date(Date.now() + n * 86400000).toISOString();

DB.projects = [
  { _id: P1_ID, title: 'E-Commerce Platform', description: 'Full-stack shopping app with React and Node.js', owner: ALICE_ID, owner_name: 'Toha Rahman', department: 'Computer Science', status: 'approved', completion_percentage: 72, tech_stack: ['React', 'Node.js', 'MongoDB', 'Stripe'], expected_completion: d30(12), team_members: [{ name: 'Toha Rahman' }], createdAt: now() },
  { _id: P2_ID, title: 'AI Chatbot Assistant', description: 'NLP-powered support chatbot with sentiment analysis', owner: BOB_ID, owner_name: 'Alamin Hossain', department: 'Software Engineering', status: 'approved', completion_percentage: 45, tech_stack: ['Python', 'TensorFlow', 'Flask', 'React'], expected_completion: d30(5), team_members: [{ name: 'Alamin Hossain' }], createdAt: now() },
  { _id: P3_ID, title: 'Student Grade Tracker', description: 'Dashboard for tracking academic performance', owner: CHARLIE_ID, owner_name: 'Shimmanto Islam', department: 'Data Science', status: 'pending', completion_percentage: 20, tech_stack: ['Vue.js', 'Django', 'PostgreSQL'], expected_completion: d30(20), team_members: [{ name: 'Shimmanto Islam' }], createdAt: now() },
  { _id: P4_ID, title: 'Smart Home IoT System', description: 'Arduino-based home automation with mobile app', owner: ALICE_ID, owner_name: 'Toha Rahman', department: 'Computer Science', status: 'approved', completion_percentage: 91, tech_stack: ['Arduino', 'React Native', 'MQTT', 'Node.js'], expected_completion: d30(3), team_members: [{ name: 'Toha Rahman' }], createdAt: now() },
  { _id: P5_ID, title: 'Blockchain Voting DApp', description: 'Decentralised voting application on Ethereum', owner: BOB_ID, owner_name: 'Alamin Hossain', department: 'Software Engineering', status: 'pending', completion_percentage: 10, tech_stack: ['Solidity', 'Web3.js', 'React', 'Hardhat'], expected_completion: d30(28), team_members: [{ name: 'Alamin Hossain' }], createdAt: now() },
];

DB.updates = [
  { _id: uid(), project: P1_ID, project_title: 'E-Commerce Platform', author: ALICE_ID, author_name: 'Toha Rahman', message: 'Completed product listing page with filters and search functionality. Added pagination.', tasks_completed: ['Product page', 'Search filters', 'Pagination'], progress_percentage: 72, mood: 'happy', createdAt: new Date(Date.now() - 1 * 3600000).toISOString() },
  { _id: uid(), project: P2_ID, project_title: 'AI Chatbot Assistant', author: BOB_ID, author_name: 'Alamin Hossain', message: 'Trained the intent classifier with 94% accuracy on validation set. Starting API integration.', tasks_completed: ['Intent classifier', 'Model validation'], progress_percentage: 45, mood: 'excited', createdAt: new Date(Date.now() - 4 * 3600000).toISOString() },
  { _id: uid(), project: P4_ID, project_title: 'Smart Home IoT System', author: ALICE_ID, author_name: 'Toha Rahman', message: 'Motion sensor and light automation working. Final testing of mobile app push notifications.', tasks_completed: ['Motion sensor', 'Light automation', 'Mobile app'], progress_percentage: 91, mood: 'excited', createdAt: new Date(Date.now() - 8 * 3600000).toISOString() },
  { _id: uid(), project: P3_ID, project_title: 'Student Grade Tracker', author: CHARLIE_ID, author_name: 'Shimmanto Islam', message: 'Database schema designed and Django models created. Starting on the REST API endpoints.', tasks_completed: ['DB schema', 'Django models'], progress_percentage: 20, mood: 'neutral', createdAt: new Date(Date.now() - 24 * 3600000).toISOString() },
  { _id: uid(), project: P1_ID, project_title: 'E-Commerce Platform', author: ALICE_ID, author_name: 'Toha Rahman', message: 'Shopping cart and checkout flow complete. Integrated Stripe payment gateway successfully.', tasks_completed: ['Shopping cart', 'Checkout flow', 'Stripe integration'], progress_percentage: 65, mood: 'happy', createdAt: new Date(Date.now() - 2 * 86400000).toISOString() },
];

DB.tasks = [
  { _id: uid(), project: P1_ID, title: 'Implement payment flow', description: 'Stripe checkout integration', priority: 'high', status: 'completed', due_date: d30(2), createdAt: now() },
  { _id: uid(), project: P1_ID, title: 'User auth with JWT', description: 'Login/register with token', priority: 'high', status: 'completed', due_date: d30(-5), createdAt: now() },
  { _id: uid(), project: P1_ID, title: 'Product recommendation engine', description: 'ML-based recommendations', priority: 'medium', status: 'pending', due_date: d30(8), createdAt: now() },
  { _id: uid(), project: P2_ID, title: 'Fine-tune GPT model', description: 'Domain-specific training', priority: 'high', status: 'pending', due_date: d30(3), createdAt: now() },
  { _id: uid(), project: P2_ID, title: 'Build REST API endpoints', description: 'Flask API for chatbot', priority: 'medium', status: 'pending', due_date: d30(6), createdAt: now() },
];

DB.announcements = [
  { _id: A1_ID, title: 'Final Project Submission Deadline', content: 'All final projects must be submitted via the portal by end of semester. Late submissions will not be accepted without prior approval. Ensure your README is complete, all features are documented, and demo video is uploaded.', author: TEACHER_ID, author_name: 'Prof. Nasim Ahmed', priority: 'urgent', pinned: true, createdAt: new Date(Date.now() - 2 * 86400000).toISOString() },
  { _id: A2_ID, title: 'Code Review Sessions This Week', content: 'I will be holding optional code review sessions on Wednesday 2-4pm and Friday 10am-12pm in Lab 3. Bring your current codebase. These sessions are a great opportunity to get feedback before final submission.', author: TEACHER_ID, author_name: 'Prof. Nasim Ahmed', priority: 'normal', pinned: false, createdAt: new Date(Date.now() - 5 * 86400000).toISOString() },
  { _id: A3_ID, title: 'New Resources Added to Portal', content: 'I have uploaded additional reference materials on REST API design patterns and database normalisation. Check the Resources section. Also, the sample rubric for grading is now available under Assessment Tools.', author: TEACHER_ID, author_name: 'Prof. Nasim Ahmed', priority: 'low', pinned: false, createdAt: new Date(Date.now() - 10 * 86400000).toISOString() },
];

DB.grades = [
  { _id: G1_ID, project: P1_ID, project_title: 'E-Commerce Platform', student: ALICE_ID, student_name: 'Toha Rahman', gradedBy: TEACHER_ID, graded_by_name: 'Prof. Nasim Ahmed', score: 88, letter: 'A+', feedback: 'Excellent implementation of the payment flow. The UI is polished and responsive. Improve error handling in edge cases.', criteria: { innovation: 8, technical: 9, presentation: 9, teamwork: 8, documentation: 8 }, student_id: ALICE_ID, createdAt: new Date(Date.now() - 3 * 86400000).toISOString() },
  { _id: G2_ID, project: P2_ID, project_title: 'AI Chatbot Assistant', student: BOB_ID, student_name: 'Alamin Hossain', gradedBy: TEACHER_ID, graded_by_name: 'Prof. Nasim Ahmed', score: 75, letter: 'A', feedback: 'Good concept and solid ML implementation. The API integration needs more work and the documentation could be more thorough.', criteria: { innovation: 9, technical: 7, presentation: 7, teamwork: 7, documentation: 6 }, student_id: BOB_ID, createdAt: new Date(Date.now() - 5 * 86400000).toISOString() },
];

DB.notifications = [
  { _id: uid(), user: ALICE_ID, title: 'Project Approved', message: 'Your project "E-Commerce Platform" has been approved by your teacher.', type: 'success', is_read: false, createdAt: new Date(Date.now() - 1 * 86400000).toISOString() },
  { _id: uid(), user: ALICE_ID, title: 'New Grade Posted', message: 'Prof. Nasim Ahmed graded your project "E-Commerce Platform" — Score: 88/100 (A+)', type: 'info', is_read: false, createdAt: new Date(Date.now() - 3 * 86400000).toISOString() },
  { _id: uid(), user: ALICE_ID, title: 'New Announcement', message: 'Prof. Nasim Ahmed posted: "Final Project Submission Deadline"', type: 'warning', is_read: true, createdAt: new Date(Date.now() - 2 * 86400000).toISOString() },
  { _id: uid(), user: BOB_ID,   title: 'New Grade Posted', message: 'Prof. Nasim Ahmed graded your project "AI Chatbot Assistant" — Score: 75/100 (A)', type: 'info', is_read: false, createdAt: new Date(Date.now() - 5 * 86400000).toISOString() },
  { _id: uid(), user: TEACHER_ID, title: 'New Project Submitted', message: 'Shimmanto Islam submitted "Student Grade Tracker" for review.', type: 'info', is_read: false, createdAt: new Date(Date.now() - 6 * 86400000).toISOString() },
  { _id: uid(), user: TEACHER_ID, title: 'New Project Submitted', message: 'Alamin Hossain submitted "Blockchain Voting DApp" for review.', type: 'info', is_read: false, createdAt: new Date(Date.now() - 2 * 86400000).toISOString() },
];

// ══════════════════════════════════════════════════════════════════════════════
// AUTH ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const user = DB.users.find(u => u.email === email);
  if (!user || !checkPw(password, user.password)) return res.status(401).json({ error: 'Invalid email or password' });
  const token = signToken({ id: user._id });
  const { password: _, ...safeUser } = user;
  res.json({ token, user: safeUser });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role, department } = req.body;
  if (DB.users.find(u => u.email === email)) return res.status(400).json({ error: 'Email already in use' });
  const newUser = { _id: uid(), name, email, password: hashPw(password), role: role || 'student', department: department || '', avatar_color: '#6366f1', bio: '', createdAt: now() };
  DB.users.push(newUser);
  const token = signToken({ id: newUser._id });
  const { password: _, ...safeUser } = newUser;
  res.json({ token, user: safeUser });
});

app.get('/api/auth/me', auth, (req, res) => {
  const { password: _, ...safeUser } = req.user;
  res.json(safeUser);
});

// ══════════════════════════════════════════════════════════════════════════════
// PROJECTS ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.get('/api/projects', auth, (req, res) => {
  const isTeacher = ['teacher', 'admin'].includes(req.user.role);
  const projects  = isTeacher ? DB.projects : DB.projects.filter(p => p.owner === req.user._id);
  res.json(projects);
});

app.post('/api/projects', auth, (req, res) => {
  const { title, description, tech_stack, team_members, expected_completion } = req.body;
  const p = { _id: uid(), title, description, owner: req.user._id, owner_name: req.user.name, department: req.user.department, status: 'pending', completion_percentage: 0, tech_stack: tech_stack || [], team_members: team_members || [], expected_completion, createdAt: now() };
  DB.projects.push(p);
  // notify teachers
  DB.users.filter(u => ['teacher','admin'].includes(u.role)).forEach(t => {
    DB.notifications.push({ _id: uid(), user: t._id, title: 'New Project Submitted', message: `${req.user.name} submitted "${title}" for review.`, type: 'info', is_read: false, createdAt: now() });
  });
  res.status(201).json(p);
});

app.put('/api/projects/:id', auth, (req, res) => {
  const idx = DB.projects.findIndex(p => p._id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  DB.projects[idx] = { ...DB.projects[idx], ...req.body, _id: req.params.id };
  res.json(DB.projects[idx]);
});

app.delete('/api/projects/:id', auth, (req, res) => {
  DB.projects = DB.projects.filter(p => p._id !== req.params.id);
  res.json({ success: true });
});

app.patch('/api/projects/:id/status', auth, teacherOnly, (req, res) => {
  const p = DB.projects.find(p => p._id === req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  p.status = req.body.status;
  if (req.body.rejection_reason) p.rejection_reason = req.body.rejection_reason;
  // notify owner
  DB.notifications.push({ _id: uid(), user: p.owner, title: `Project ${p.status}`, message: `Your project "${p.title}" was ${p.status}${p.status === 'rejected' ? ': ' + (p.rejection_reason || '') : ''}`, type: p.status === 'approved' ? 'success' : 'error', is_read: false, createdAt: now() });
  res.json(p);
});

app.post('/api/projects/bulk-approve', auth, teacherOnly, (req, res) => {
  const { ids } = req.body;
  ids.forEach(id => {
    const p = DB.projects.find(p => p._id === id);
    if (p) {
      p.status = 'approved';
      DB.notifications.push({ _id: uid(), user: p.owner, title: 'Project Approved', message: `Your project "${p.title}" has been approved.`, type: 'success', is_read: false, createdAt: now() });
    }
  });
  res.json({ approved: ids.length });
});

// ══════════════════════════════════════════════════════════════════════════════
// UPDATES ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.get('/api/updates', auth, (req, res) => {
  const updates = [...DB.updates].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(updates);
});

app.get('/api/updates/project/:id', auth, (req, res) => {
  res.json(DB.updates.filter(u => u.project === req.params.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
});

app.post('/api/updates/project/:id', auth, (req, res) => {
  const project = DB.projects.find(p => p._id === req.params.id);
  const { message, tasks_completed, progress_percentage, mood } = req.body;
  const u = { _id: uid(), project: req.params.id, project_title: project?.title || '', author: req.user._id, author_name: req.user.name, message, tasks_completed: tasks_completed || [], progress_percentage: Number(progress_percentage) || 0, mood: mood || 'neutral', createdAt: now() };
  DB.updates.push(u);
  if (project) project.completion_percentage = Number(progress_percentage) || project.completion_percentage;
  res.status(201).json(u);
});

app.delete('/api/updates/:id', auth, (req, res) => {
  DB.updates = DB.updates.filter(u => u._id !== req.params.id);
  res.json({ success: true });
});

// ══════════════════════════════════════════════════════════════════════════════
// TASKS ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.get('/api/tasks/project/:id', auth, (req, res) => {
  res.json(DB.tasks.filter(t => t.project === req.params.id));
});

app.post('/api/tasks/project/:id', auth, (req, res) => {
  const t = { _id: uid(), project: req.params.id, ...req.body, status: 'pending', createdAt: now() };
  DB.tasks.push(t);
  res.status(201).json(t);
});

app.patch('/api/tasks/:id/toggle', auth, (req, res) => {
  const t = DB.tasks.find(t => t._id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Not found' });
  t.status = t.status === 'completed' ? 'pending' : 'completed';
  res.json(t);
});

// ══════════════════════════════════════════════════════════════════════════════
// NOTIFICATIONS ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.get('/api/notifications', auth, (req, res) => {
  res.json(DB.notifications.filter(n => n.user === req.user._id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
});

app.patch('/api/notifications/:id/read', auth, (req, res) => {
  const n = DB.notifications.find(n => n._id === req.params.id);
  if (n) n.is_read = true;
  res.json({ success: true });
});

app.patch('/api/notifications/read-all', auth, (req, res) => {
  DB.notifications.filter(n => n.user === req.user._id).forEach(n => n.is_read = true);
  res.json({ success: true });
});

// ══════════════════════════════════════════════════════════════════════════════
// ANNOUNCEMENTS ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.get('/api/announcements', auth, (req, res) => {
  res.json([...DB.announcements].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  }));
});

app.post('/api/announcements', auth, teacherOnly, (req, res) => {
  const a = { _id: uid(), ...req.body, author: req.user._id, author_name: req.user.name, createdAt: now() };
  DB.announcements.unshift(a);
  DB.users.filter(u => u.role === 'student').forEach(s => {
    DB.notifications.push({ _id: uid(), user: s._id, title: 'New Announcement', message: `${req.user.name} posted: "${a.title}"`, type: 'warning', is_read: false, createdAt: now() });
  });
  res.status(201).json(a);
});

app.put('/api/announcements/:id', auth, teacherOnly, (req, res) => {
  const idx = DB.announcements.findIndex(a => a._id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  DB.announcements[idx] = { ...DB.announcements[idx], ...req.body };
  res.json(DB.announcements[idx]);
});

app.delete('/api/announcements/:id', auth, teacherOnly, (req, res) => {
  DB.announcements = DB.announcements.filter(a => a._id !== req.params.id);
  res.json({ success: true });
});

// ══════════════════════════════════════════════════════════════════════════════
// GRADES ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.get('/api/grades/my', auth, (req, res) => {
  res.json(DB.grades.filter(g => g.student === req.user._id));
});

app.get('/api/grades/all', auth, teacherOnly, (req, res) => {
  res.json([...DB.grades].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
});

app.get('/api/grades/project/:id', auth, (req, res) => {
  res.json(DB.grades.filter(g => g.project === req.params.id));
});

app.post('/api/grades', auth, teacherOnly, (req, res) => {
  const { project_id, student_id, score, feedback, criteria } = req.body;
  const project = DB.projects.find(p => p._id === project_id);
  const student = DB.users.find(u => u._id === student_id);
  // upsert
  const existing = DB.grades.findIndex(g => g.project === project_id && g.student === student_id);
  const g = { _id: existing >= 0 ? DB.grades[existing]._id : uid(), project: project_id, project_title: project?.title || '', student: student_id, student_id, student_name: student?.name || '', gradedBy: req.user._id, graded_by_name: req.user.name, score: Number(score), letter: letterGrade(Number(score)), feedback: feedback || '', criteria: criteria || {}, createdAt: now() };
  if (existing >= 0) DB.grades[existing] = g; else DB.grades.push(g);
  DB.notifications.push({ _id: uid(), user: student_id, title: 'New Grade Posted', message: `${req.user.name} graded "${project?.title}" — Score: ${score}/100 (${g.letter})`, type: 'info', is_read: false, createdAt: now() });
  res.status(201).json(g);
});

app.delete('/api/grades/:id', auth, teacherOnly, (req, res) => {
  DB.grades = DB.grades.filter(g => g._id !== req.params.id);
  res.json({ success: true });
});

// ══════════════════════════════════════════════════════════════════════════════
// ANALYTICS ROUTES
// ══════════════════════════════════════════════════════════════════════════════
app.get('/api/analytics', auth, (req, res) => {
  const students = DB.users.filter(u => u.role === 'student');
  const now = Date.now();
  const sevenDaysAgo = now - 7 * 86400000;

  // Per-student stats
  const studentStats = students.map(s => {
    const ups = DB.updates.filter(u => u.author === s._id);
    const recentUps = ups.filter(u => new Date(u.createdAt).getTime() > sevenDaysAgo);
    const avgProgress = ups.length ? Math.round(ups.reduce((a, u) => a + (u.progress_percentage || 0), 0) / ups.length) : 0;
    const lastUpdate = ups.sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt))[0]?.createdAt || null;
    const isActive = recentUps.length > 0;
    const isAtRisk = !isActive && ups.length === 0;
    return { ...s, password: undefined, ups, recentUps, avgProgress, lastUpdate, isActive, isAtRisk };
  });

  const activeStudents = studentStats.filter(s => s.isActive).length;
  const atRiskStudents = studentStats.filter(s => s.isAtRisk).length;
  const allProgress = DB.projects.map(p => p.completion_percentage || 0);
  const avgProjectProgress = allProgress.length ? Math.round(allProgress.reduce((a,b) => a+b, 0) / allProgress.length) : 0;

  const statsByStatus = ['pending','approved','rejected'].map(s => ({
    status: s, count: DB.projects.filter(p => p.status === s).length
  })).filter(s => s.count > 0);

  const topStudents = studentStats.map(s => ({
    id: s._id, _id: s._id, name: s.name,
    update_count: s.ups.length,
    avg_progress: s.avgProgress,
  })).sort((a, b) => b.update_count - a.update_count).slice(0, 5);

  const studentProgress = studentStats.map(s => ({
    id: s._id, name: s.name, department: s.department,
    progress: s.avgProgress,
    updates: s.ups.length,
    last_update: s.lastUpdate,
    status: s.isAtRisk ? 'At risk' : s.avgProgress >= 70 ? 'On track' : s.recentUps.length > 0 ? 'Active' : 'Slow',
  }));

  const projectHealth = DB.projects.map(p => {
    const pUpdates = DB.updates.filter(u => u.project === p._id);
    const lastUp = pUpdates.sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt))[0];
    const daysSince = lastUp ? Math.floor((now - new Date(lastUp.createdAt)) / 86400000) : 999;
    return {
      id: p._id, title: p.title, status: p.status,
      progress: p.completion_percentage || 0,
      owner_name: p.owner_name,
      health: daysSince < 3 ? 'good' : daysSince < 7 ? 'warning' : 'critical',
      days_since_update: daysSince,
    };
  });

  const last30 = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(now - (29 - i) * 86400000).toISOString().split('T')[0];
    return { day: d, count: DB.updates.filter(u => u.createdAt?.startsWith(d)).length };
  });

  const recentUpdates = [...DB.updates]
    .sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 10)
    .map(u => ({ ...u, id: u._id }));

  res.json({
    stats: {
      totalProjects: DB.projects.length,
      approvedProjects: DB.projects.filter(p => p.status === 'approved').length,
      pendingProjects: DB.projects.filter(p => p.status === 'pending').length,
      totalStudents: students.length,
      totalUpdates: DB.updates.length,
      averageProjectProgress: avgProjectProgress,
      activeStudents,
      atRiskStudents,
      onTrackProjects: DB.projects.filter(p => (p.completion_percentage||0) >= 50).length,
      completedTasks: DB.tasks.filter(t => t.status === 'completed').length,
    },
    projectsByStatus: statsByStatus,
    topStudents,
    studentProgress,
    projectHealth,
    recentUpdates,
    weeklyActivity: last30,
  });
});

// ── Students list ─────────────────────────────────────────────────────────────
app.get('/api/students', auth, (req, res) => {
  const students = DB.users.filter(u => u.role === 'student').map(s => ({
    ...s,
    password: undefined,
    project_count: DB.projects.filter(p => p.owner === s._id).length,
    update_count: DB.updates.filter(u => u.author === s._id).length,
  }));
  res.json(students);
});

// ── Productivity ──────────────────────────────────────────────────────────────
app.get('/api/productivity/:userId', auth, (req, res) => {
  const uid = req.params.userId;
  const updates7  = DB.updates.filter(u => u.author === uid && Date.now() - new Date(u.createdAt) < 7 * 86400000).length;
  const updates30 = DB.updates.filter(u => u.author === uid && Date.now() - new Date(u.createdAt) < 30 * 86400000).length;
  const tasks     = DB.tasks.filter(t => {
    const p = DB.projects.find(p => p._id === t.project);
    return p?.owner === uid;
  });
  const tasksCompleted = tasks.filter(t => t.status === 'completed').length;
  const projUpdates = DB.updates.filter(u => u.author === uid);
  const avgProgress = projUpdates.length ? Math.round(projUpdates.reduce((a, u) => a + u.progress_percentage, 0) / projUpdates.length) : 0;
  const score = Math.min(100, updates7 * 15 + tasksCompleted * 10 + (avgProgress / 10));
  res.json({ score: Math.round(score), updates7, updates30, tasksCompleted, streakDays: Math.min(updates7, 7), avgProgress });
});

// ── Profile ───────────────────────────────────────────────────────────────────
app.put('/api/profile', auth, (req, res) => {
  const u = DB.users.find(u => u._id === req.user._id);
  if (!u) return res.status(404).json({ error: 'Not found' });
  Object.assign(u, req.body);
  const { password: _, ...safe } = u;
  res.json(safe);
});

app.put('/api/profile/password', auth, (req, res) => {
  const u = DB.users.find(u => u._id === req.user._id);
  if (!checkPw(req.body.current_password, u.password)) return res.status(400).json({ error: 'Wrong current password' });
  u.password = hashPw(req.body.new_password);
  res.json({ success: true });
});

// ── Search ────────────────────────────────────────────────────────────────────
app.get('/api/search', auth, (req, res) => {
  const q = (req.query.q || '').toLowerCase();
  const isTeacher = ['teacher','admin'].includes(req.user.role);
  const projects = (isTeacher ? DB.projects : DB.projects.filter(p => p.owner === req.user._id))
    .filter(p => p.title?.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q));
  const updates = DB.updates.filter(u => u.message?.toLowerCase().includes(q) || u.author_name?.toLowerCase().includes(q) || u.project_title?.toLowerCase().includes(q));
  res.json({ projects, updates });
});

// ══════════════════════════════════════════════════════════════════════════════
// SERVE REACT BUILD
// ══════════════════════════════════════════════════════════════════════════════
const clientDist = path.join(__dirname, '../client/dist');
app.use(express.static(clientDist));
app.get('*', (req, res) => res.sendFile(path.join(clientDist, 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 ProjectFlow Preview Server running on http://0.0.0.0:${PORT}`);
  console.log(`📦 Serving React build from: ${clientDist}`);
  console.log(`🗄️  In-memory store with demo data (no MongoDB needed)`);
  console.log(`\n🔑 Demo accounts:`);
  console.log(`   Teacher: teacher@demo.com / password123`);
  console.log(`   Student: alice@demo.com / password123`);
  console.log(`   Student: charlie@demo.com / password123`);
});
