const router = require('express').Router();
const User = require('../models/User');
const Project = require('../models/Project');
const Update = require('../models/Update');
const Task = require('../models/Task');
const bcrypt = require('bcryptjs');
const { auth, teacherOnly } = require('../middleware/auth');

// GET /api/analytics  (teacher)
router.get('/', auth, teacherOnly, async (req, res) => {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalProjects, approvedProjects, pendingProjects,
      totalStudents, totalUpdates,
      recentUpdates, topStudents, projectsByStatus, weeklyActivity
    ] = await Promise.all([
      Project.countDocuments(),
      Project.countDocuments({ status: 'approved' }),
      Project.countDocuments({ status: 'pending' }),
      User.countDocuments({ role: 'student' }),
      Update.countDocuments(),
      Update.find().populate('user', 'name role').populate('project', 'title')
        .sort({ createdAt: -1 }).limit(10),
      User.aggregate([
        { $match: { role: 'student' } },
        { $lookup: { from: 'updates', localField: '_id', foreignField: 'user', as: 'updates' } },
        { $addFields: { update_count: { $size: '$updates' }, avg_progress: { $avg: '$updates.progress_percentage' } } },
        { $sort: { update_count: -1 } }, { $limit: 5 },
        { $project: { name: 1, email: 1, update_count: 1, avg_progress: 1 } }
      ]),
      Project.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Update.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ])
    ]);

    return res.json({
      stats: { totalProjects, approvedProjects, pendingProjects, totalStudents, totalUpdates },
      recentUpdates: recentUpdates.map(u => ({
        ...u.toObject(), id: u._id,
        author_name: u.user?.name || '', author_role: u.user?.role || '',
        project_title: u.project?.title || '',
      })),
      topStudents,
      projectsByStatus: projectsByStatus.map(p => ({ status: p._id, count: p.count })),
      weeklyActivity: weeklyActivity.map(w => ({ day: w._id, count: w.count })),
    });
  } catch (e) { return res.status(500).json({ error: e.message }); }
});

// GET /api/students  (teacher)
router.get('/students', auth, teacherOnly, async (req, res) => {
  try {
    const students = await User.aggregate([
      { $match: { role: 'student' } },
      { $lookup: { from: 'projects', localField: '_id', foreignField: 'owner', as: 'projects' } },
      { $lookup: { from: 'updates', localField: '_id', foreignField: 'user', as: 'updates' } },
      { $addFields: { project_count: { $size: '$projects' }, update_count: { $size: '$updates' } } },
      { $sort: { update_count: -1 } },
      { $project: { password: 0, projects: 0, updates: 0 } }
    ]);
    return res.json(students.map(s => ({ ...s, id: s._id })));
  } catch (e) { return res.status(500).json({ error: e.message }); }
});

// GET /api/productivity/:userId
router.get('/productivity/:userId', auth, async (req, res) => {
  try {
    const uid = req.params.userId;
    const now = new Date();
    const d7  = new Date(now - 7  * 86400000);
    const d30 = new Date(now - 30 * 86400000);

    const [u7, u30, tasksCompleted, avgArr, streakArr] = await Promise.all([
      Update.countDocuments({ user: uid, createdAt: { $gte: d7 } }),
      Update.countDocuments({ user: uid, createdAt: { $gte: d30 } }),
      Task.countDocuments({ user: uid, status: 'completed' }),
      Update.aggregate([{ $match: { user: require('mongoose').Types.ObjectId.createFromHexString(uid) } }, { $group: { _id: null, avg: { $avg: '$progress_percentage' } } }]),
      Update.aggregate([
        { $match: { user: require('mongoose').Types.ObjectId.createFromHexString(uid), createdAt: { $gte: d7 } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } } } }
      ]),
    ]);

    const avg = Math.round(avgArr[0]?.avg || 0);
    const streakDays = streakArr.length;
    const score = Math.min(100, (u7 * 10) + (tasksCompleted * 5) + (streakDays * 8) + Math.round(avg * 0.2));

    return res.json({ updates7: u7, updates30: u30, tasksCompleted, avgProgress: avg, streakDays, score });
  } catch (e) { return res.status(500).json({ error: e.message }); }
});

// PUT /api/profile
router.put('/profile', auth, async (req, res) => {
  try {
    const { name, department, avatar_color, bio } = req.body;
    await User.findByIdAndUpdate(req.user._id, { name, department, avatar_color, bio });
    return res.json({ message: 'Profile updated' });
  } catch (e) { return res.status(500).json({ error: e.message }); }
});

// PUT /api/profile/password
router.put('/profile/password', auth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    if (!user.isDemo) {
      const ok = await bcrypt.compare(current_password, user.password);
      if (!ok) return res.status(400).json({ error: 'Current password incorrect' });
    }

    user.password = new_password;
    await user.save(); // triggers pre-save hash
    return res.json({ message: 'Password changed' });
  } catch (e) { return res.status(500).json({ error: e.message }); }
});

// GET /api/search
router.get('/search', auth, async (req, res) => {
  try {
    const q = req.query.q || '';
    if (q.length < 2) return res.json({ projects: [], updates: [] });

    const regex = new RegExp(q, 'i');
    const isTeacher = ['teacher', 'admin'].includes(req.user.role);

    const projectFilter = isTeacher
      ? { $or: [{ title: regex }, { description: regex }] }
      : { owner: req.user._id, $or: [{ title: regex }, { description: regex }] };

    const updateFilter = isTeacher
      ? { message: regex }
      : { user: req.user._id, message: regex };

    const [projects, updates] = await Promise.all([
      Project.find(projectFilter).populate('owner', 'name').limit(10).sort({ createdAt: -1 }),
      Update.find(updateFilter).populate('user', 'name').populate('project', 'title').limit(10).sort({ createdAt: -1 }),
    ]);

    return res.json({
      projects: projects.map(p => ({ ...p.toObject(), id: p._id, owner_name: p.owner?.name || '' })),
      updates: updates.map(u => ({
        ...u.toObject(), id: u._id,
        author_name: u.user?.name || '', project_title: u.project?.title || '',
      })),
    });
  } catch (e) { return res.status(500).json({ error: e.message }); }
});

module.exports = router;
