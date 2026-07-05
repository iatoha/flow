const router = require("express").Router();
const Project = require("../models/Project");
const Update = require("../models/Update");
const Task = require("../models/Task");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { auth, teacherOnly } = require("../middleware/auth");

// GET /api/projects
router.get("/", auth, async (req, res) => {
  try {
    const filter = ["teacher", "admin"].includes(req.user.role)
      ? {}
      : { owner: req.user._id };
    const projects = await Project.find(filter)
      .populate("owner", "name email department")
      .sort({ createdAt: -1 });
    // Flatten for frontend compatibility
    const result = projects.map((p) => flatProject(p));
    return res.json(result);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/projects/:id
router.get("/:id", auth, async (req, res) => {
  try {
    const p = await Project.findById(req.params.id).populate(
      "owner",
      "name email department",
    );
    if (!p) return res.status(404).json({ error: "Not found" });
    return res.json(flatProject(p));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/projects
router.post("/", auth, async (req, res) => {
  try {
    const {
      title,
      description,
      tech_stack,
      team_members,
      expected_completion,
      github_url,
      demo_url,
    } = req.body;
    if (
      !title ||
      !description ||
      !tech_stack ||
      !team_members ||
      !expected_completion
    )
      return res.status(400).json({ error: "Missing required fields" });

    const project = await Project.create({
      title,
      description,
      tech_stack,
      team_members,
      expected_completion,
      github_url,
      demo_url,
      owner: req.user._id,
    });

    // Notify all teachers
    const teachers = await User.find({ role: { $in: ["teacher", "admin"] } });
    await Promise.all(
      teachers.map((t) =>
        Notification.create({
          user: t._id,
          title: "New Project Submitted",
          message: `${req.user.name} submitted: "${title}"`,
          type: "info",
          related_id: project._id,
          related_type: "project",
        }),
      ),
    );

    return res
      .status(201)
      .json({ id: project._id, message: "Project submitted successfully" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PATCH /api/projects/:id/status  (teacher)
router.patch("/:id/status", auth, teacherOnly, async (req, res) => {
  try {
    const { status, rejection_reason } = req.body;
    const project = await Project.findByIdAndUpdate(
      req.params.id,
      { status, rejection_reason: rejection_reason || "" },
      { new: true },
    ).populate("owner", "name");

    if (project) {
      const msg =
        status === "approved"
          ? `Your project "${project.title}" has been approved!`
          : `Your project "${project.title}" was not approved. Reason: ${rejection_reason || "See feedback"}`;
      await Notification.create({
        user: project.owner._id,
        title: `Project ${status === "approved" ? "Approved" : "Rejected"}`,
        message: msg,
        type: status === "approved" ? "success" : "error",
        related_id: project._id,
        related_type: "project",
      });
    }
    return res.json({ message: `Project ${status}` });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PUT /api/projects/:id
router.put("/:id", auth, async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ error: "Not found" });

    const isOwner = project.owner.toString() === req.user._id.toString();
    const isTeacher = ["teacher", "admin"].includes(req.user.role);
    if (!isOwner && !isTeacher)
      return res.status(403).json({ error: "Forbidden" });

    const {
      title,
      description,
      tech_stack,
      team_members,
      expected_completion,
      github_url,
      demo_url,
      completion_percentage,
    } = req.body;

    await Project.findByIdAndUpdate(req.params.id, {
      title,
      description,
      tech_stack,
      team_members,
      expected_completion,
      github_url,
      demo_url,
      completion_percentage: completion_percentage || 0,
    });
    return res.json({ message: "Updated" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// DELETE /api/projects/:id
router.delete("/:id", auth, async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ error: "Not found" });

    const isOwner = project.owner.toString() === req.user._id.toString();
    const isTeacher = ["teacher", "admin"].includes(req.user.role);
    if (!isOwner && !isTeacher)
      return res.status(403).json({ error: "Forbidden" });

    await Update.deleteMany({ project: req.params.id });
    await Task.deleteMany({ project: req.params.id });
    await Project.findByIdAndDelete(req.params.id);
    return res.json({ message: "Project deleted" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/projects/bulk-approve  (teacher)
router.post("/bulk-approve", auth, teacherOnly, async (req, res) => {
  try {
    const { ids } = req.body;
    if (!ids || !ids.length)
      return res.status(400).json({ error: "No IDs provided" });
    for (const id of ids) {
      const project = await Project.findByIdAndUpdate(
        id,
        { status: "approved" },
        { new: true },
      ).populate("owner", "_id");
      if (project) {
        await Notification.create({
          user: project.owner._id,
          title: "Project Approved!",
          message: `Your project "${project.title}" has been approved!`,
          type: "success",
        });
      }
    }
    return res.json({ message: `${ids.length} project(s) approved` });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/projects/:id/report
router.get("/:id/report", auth, async (req, res) => {
  try {
    const [project, updates, tasks] = await Promise.all([
      Project.findById(req.params.id).populate(
        "owner",
        "name email department",
      ),
      Update.find({ project: req.params.id })
        .populate("user", "name")
        .sort({ createdAt: 1 }),
      Task.find({ project: req.params.id })
        .populate("user", "name")
        .sort({ createdAt: 1 }),
    ]);
    return res.json({
      project: project ? flatProject(project) : null,
      updates: updates.map((u) => flatUpdate(u)),
      tasks: tasks.map((t) => t.toObject()),
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// ── helpers ──────────────────────────────────────────────────────────────────
function flatProject(p) {
  const obj = p.toObject ? p.toObject() : p;
  return {
    ...obj,
    id: obj._id,
    owner_id: obj.owner?._id || obj.owner,
    owner_name: obj.owner?.name || "",
    owner_email: obj.owner?.email || "",
    department: obj.owner?.department || "",
  };
}
function flatUpdate(u) {
  const obj = u.toObject ? u.toObject() : u;
  return { ...obj, id: obj._id, author_name: obj.user?.name || "" };
}

module.exports = router;
