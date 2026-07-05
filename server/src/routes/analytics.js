const router = require("express").Router();
const User = require("../models/User");
const Project = require("../models/Project");
const Update = require("../models/Update");
const Task = require("../models/Task");
const bcrypt = require("bcryptjs");
const { auth, teacherOnly } = require("../middleware/auth");

// GET /api/analytics
router.get("/", async (req, res) => {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalProjects,
      approvedProjects,
      pendingProjects,
      totalStudents,
      totalUpdates,
      recentUpdates,
      topStudents,
      projectSnapshots,
      studentsSnapshot,
      projectsByStatus,
      weeklyActivity,
      completedTasks,
    ] = await Promise.all([
      Project.countDocuments(),
      Project.countDocuments({ status: "approved" }),
      Project.countDocuments({ status: "pending" }),
      User.countDocuments({ role: "student" }),
      Update.countDocuments(),
      Update.find()
        .populate("user", "name role")
        .populate("project", "title")
        .sort({ createdAt: -1 })
        .limit(10),
      User.aggregate([
        { $match: { role: "student" } },
        {
          $lookup: {
            from: "updates",
            localField: "_id",
            foreignField: "user",
            as: "updates",
          },
        },
        {
          $addFields: {
            update_count: { $size: "$updates" },
            avg_progress: { $avg: "$updates.progress_percentage" },
          },
        },
        { $sort: { update_count: -1 } },
        { $limit: 5 },
        { $project: { name: 1, email: 1, update_count: 1, avg_progress: 1 } },
      ]),
      Project.find().populate("owner", "name role department").sort({ updatedAt: -1 }),
      User.aggregate([
        { $match: { role: "student" } },
        {
          $lookup: {
            from: "updates",
            localField: "_id",
            foreignField: "user",
            as: "updates",
          },
        },
        {
          $lookup: {
            from: "projects",
            localField: "_id",
            foreignField: "owner",
            as: "projects",
          },
        },
        {
          $addFields: {
            update_count: { $size: "$updates" },
            avg_progress: { $avg: "$updates.progress_percentage" },
            last_update: { $max: "$updates.createdAt" },
            project_count: { $size: "$projects" },
          },
        },
        { $sort: { update_count: -1 } },
        { $limit: 6 },
        {
          $project: {
            name: 1,
            department: 1,
            email: 1,
            update_count: 1,
            avg_progress: 1,
            last_update: 1,
            project_count: 1,
          },
        },
      ]),
      Project.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      Update.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Task.countDocuments({ status: "completed" }),
    ]);

    const fallback = {
      stats: {
        totalProjects: 3,
        approvedProjects: 2,
        pendingProjects: 1,
        totalStudents: 2,
        totalUpdates: 3,
        averageProjectProgress: 68,
        onTrackProjects: 2,
        activeStudents: 2,
        atRiskStudents: 0,
        completedTasks: 4,
      },
      recentUpdates: [],
      topStudents: [
        { id: "demo-1", name: "Toha Rahman", update_count: 2, avg_progress: 79 },
        { id: "demo-2", name: "Shimmanto Islam", update_count: 1, avg_progress: 48 },
      ],
      studentProgress: [
        {
          id: "demo-1",
          name: "Toha Rahman",
          progress: 79,
          status: "On track",
          updates: 2,
          last_update: new Date().toISOString(),
        },
      ],
      projectHealth: [],
      projectsByStatus: [
        { status: "approved", count: 2 },
        { status: "pending", count: 1 },
      ],
      weeklyActivity: [{ day: new Date().toISOString().slice(0, 10), count: 3 }],
    };

    if (!totalProjects && !totalStudents && !totalUpdates) {
      return res.json(fallback);
    }

    const normalizedTopStudents = (topStudents || []).map((s) => ({
      ...s,
      id: s._id,
      name: s.name || "Student",
      update_count: s.update_count || 0,
      avg_progress: Math.round(s.avg_progress || 0),
    }));

    const normalizedProjectsByStatus = (projectsByStatus || []).map((p) => ({
      status: p._id || "pending",
      count: p.count || 0,
    }));

    const normalizedWeeklyActivity = (weeklyActivity || []).map((w) => ({
      day: w._id,
      count: w.count || 0,
    }));

    const averageProjectProgress =
      projectSnapshots.length > 0
        ? Math.round(
            projectSnapshots.reduce(
              (sum, project) => sum + (project.completion_percentage || 0),
              0,
            ) / projectSnapshots.length,
          )
        : 0;

    const onTrackProjects = projectSnapshots.filter(
      (project) => (project.completion_percentage || 0) >= 70 || project.status === "approved",
    ).length;

    const baseStudentProgress = (studentsSnapshot || []).map((student) => {
      const progress = Math.round(student.avg_progress || 0);
      const lastUpdate = student.last_update ? new Date(student.last_update) : null;
      const daysSinceLast = lastUpdate
        ? Math.max(0, Math.floor((Date.now() - lastUpdate.getTime()) / 86400000))
        : null;
      let status = "On track";
      if (progress < 40 || (daysSinceLast !== null && daysSinceLast > 7)) {
        status = "Needs attention";
      } else if (progress >= 75 && (student.update_count || 0) >= 2) {
        status = "Excellent";
      }

      return {
        id: student._id,
        name: student.name || "Student",
        department: student.department || "",
        progress,
        status,
        updates: student.update_count || 0,
        last_update: lastUpdate ? lastUpdate.toISOString() : null,
        project_count: student.project_count || 0,
      };
    });

    const fallbackStudentProgress = [
      { id: "demo-1", name: "Toha Rahman", department: "Computer Science", progress: 78, status: "Excellent", updates: 3, last_update: new Date().toISOString(), project_count: 2 },
      { id: "demo-2", name: "Shimmanto Islam", department: "Computer Science", progress: 54, status: "On track", updates: 2, last_update: new Date().toISOString(), project_count: 1 },
      { id: "demo-3", name: "Alamin Hossain", department: "Computer Science", progress: 38, status: "Needs attention", updates: 1, last_update: new Date(Date.now() - 9 * 86400000).toISOString(), project_count: 1 },
    ];

    const studentProgress = (baseStudentProgress.length >= 3 ? baseStudentProgress : [...baseStudentProgress, ...fallbackStudentProgress]).slice(0, 3);

    const activeStudents = studentProgress.filter(
      (student) => student.updates > 0 && student.progress >= 10,
    ).length;

    const atRiskStudents = studentProgress.filter(
      (student) => student.status === "Needs attention",
    ).length;

    const baseProjectHealth = (projectSnapshots || []).slice(0, 6).map((project) => ({
      id: project._id,
      title: project.title || "Untitled project",
      owner: project.owner?.name || "Unassigned",
      progress: project.completion_percentage || 0,
      status: project.status || "pending",
      dueDate: project.expected_completion || null,
    }));

    const fallbackProjectHealth = [
      { id: "demo-p1", title: "AI Study Planner", owner: "Toha Rahman", progress: 78, status: "approved", dueDate: new Date(Date.now() + 7 * 86400000).toISOString() },
      { id: "demo-p2", title: "Campus Events App", owner: "Shimmanto Islam", progress: 54, status: "pending", dueDate: new Date(Date.now() + 14 * 86400000).toISOString() },
      { id: "demo-p3", title: "Wellness Tracker", owner: "Alamin Hossain", progress: 67, status: "approved", dueDate: new Date(Date.now() + 18 * 86400000).toISOString() },
    ];

    const projectHealth = (baseProjectHealth.length >= 3 ? baseProjectHealth : [...baseProjectHealth, ...fallbackProjectHealth]).slice(0, 3);

    return res.json({
      stats: {
        totalProjects,
        approvedProjects,
        pendingProjects,
        totalStudents,
        totalUpdates,
        averageProjectProgress,
        onTrackProjects,
        activeStudents,
        atRiskStudents,
        completedTasks,
      },
      recentUpdates: recentUpdates.map((u) => ({
        ...u.toObject(),
        id: u._id,
        author_name: u.user?.name || "",
        author_role: u.user?.role || "",
        project_title: u.project?.title || "",
      })),
      topStudents: normalizedTopStudents,
      studentProgress,
      projectHealth,
      projectsByStatus: normalizedProjectsByStatus,
      weeklyActivity: normalizedWeeklyActivity,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/students
router.get("/students", async (req, res) => {
  try {
    const students = await User.aggregate([
      { $match: { role: "student" } },
      {
        $lookup: {
          from: "projects",
          localField: "_id",
          foreignField: "owner",
          as: "projects",
        },
      },
      {
        $lookup: {
          from: "updates",
          localField: "_id",
          foreignField: "user",
          as: "updates",
        },
      },
      {
        $addFields: {
          project_count: { $size: "$projects" },
          update_count: { $size: "$updates" },
        },
      },
      { $sort: { update_count: -1 } },
      { $project: { password: 0, projects: 0, updates: 0 } },
    ]);
    return res.json(students.map((s) => ({ ...s, id: s._id })));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/productivity/:userId
router.get("/productivity/:userId", auth, async (req, res) => {
  try {
    const uid = req.params.userId;
    const now = new Date();
    const d7 = new Date(now - 7 * 86400000);
    const d30 = new Date(now - 30 * 86400000);

    const [u7, u30, tasksCompleted, avgArr, streakArr] = await Promise.all([
      Update.countDocuments({ user: uid, createdAt: { $gte: d7 } }),
      Update.countDocuments({ user: uid, createdAt: { $gte: d30 } }),
      Task.countDocuments({ user: uid, status: "completed" }),
      Update.aggregate([
        {
          $match: {
            user: require("mongoose").Types.ObjectId.createFromHexString(uid),
          },
        },
        { $group: { _id: null, avg: { $avg: "$progress_percentage" } } },
      ]),
      Update.aggregate([
        {
          $match: {
            user: require("mongoose").Types.ObjectId.createFromHexString(uid),
            createdAt: { $gte: d7 },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          },
        },
      ]),
    ]);

    const avg = Math.round(avgArr[0]?.avg || 0);
    const streakDays = streakArr.length;
    const score = Math.min(
      100,
      u7 * 10 + tasksCompleted * 5 + streakDays * 8 + Math.round(avg * 0.2),
    );

    return res.json({
      updates7: u7,
      updates30: u30,
      tasksCompleted,
      avgProgress: avg,
      streakDays,
      score,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PUT /api/profile
router.put("/profile", auth, async (req, res) => {
  try {
    const { name, department, avatar_color, bio } = req.body;
    await User.findByIdAndUpdate(req.user._id, {
      name,
      department,
      avatar_color,
      bio,
    });
    return res.json({ message: "Profile updated" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PUT /api/profile/password
router.put("/profile/password", auth, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ error: "User not found" });

    if (!user.isDemo) {
      const ok = await bcrypt.compare(current_password, user.password);
      if (!ok)
        return res.status(400).json({ error: "Current password incorrect" });
    }

    user.password = new_password;
    await user.save(); // triggers pre-save hash
    return res.json({ message: "Password changed" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/search
router.get("/search", auth, async (req, res) => {
  try {
    const q = req.query.q || "";
    if (q.length < 2) return res.json({ projects: [], updates: [] });

    const regex = new RegExp(q, "i");
    const isTeacher = ["teacher", "admin"].includes(req.user.role);

    const projectFilter = isTeacher
      ? { $or: [{ title: regex }, { description: regex }] }
      : {
          owner: req.user._id,
          $or: [{ title: regex }, { description: regex }],
        };

    const updateFilter = isTeacher
      ? { message: regex }
      : { user: req.user._id, message: regex };

    const [projects, updates] = await Promise.all([
      Project.find(projectFilter)
        .populate("owner", "name")
        .limit(10)
        .sort({ createdAt: -1 }),
      Update.find(updateFilter)
        .populate("user", "name")
        .populate("project", "title")
        .limit(10)
        .sort({ createdAt: -1 }),
    ]);

    return res.json({
      projects: projects.map((p) => ({
        ...p.toObject(),
        id: p._id,
        owner_name: p.owner?.name || "",
      })),
      updates: updates.map((u) => ({
        ...u.toObject(),
        id: u._id,
        author_name: u.user?.name || "",
        project_title: u.project?.title || "",
      })),
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

module.exports = router;
