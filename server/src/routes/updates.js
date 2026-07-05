const router = require("express").Router();
const Update = require("../models/Update");
const Comment = require("../models/Comment");
const Project = require("../models/Project");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { auth, teacherOnly } = require("../middleware/auth");

// GET /api/updates  (teacher - all updates)
router.get("/", auth, teacherOnly, async (req, res) => {
  try {
    const updates = await Update.find()
      .populate("user", "name role avatar")
      .populate("project", "title")
      .sort({ createdAt: -1 })
      .limit(50);
    return res.json(updates.map((u) => flatUpdate(u)));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/projects/:id/updates
router.get("/project/:projectId", auth, async (req, res) => {
  try {
    const updates = await Update.find({ project: req.params.projectId })
      .populate("user", "name role avatar")
      .sort({ createdAt: -1 });
    return res.json(updates.map((u) => flatUpdate(u)));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/projects/:id/updates
router.post("/project/:projectId", auth, async (req, res) => {
  try {
    const {
      message,
      tasks_completed,
      progress_percentage,
      images,
      files,
      mood,
    } = req.body;
    if (!message) return res.status(400).json({ error: "Message required" });

    const update = await Update.create({
      project: req.params.projectId,
      user: req.user._id,
      message,
      tasks_completed: tasks_completed || [],
      progress_percentage: progress_percentage || 0,
      images: images || [],
      files: files || [],
      mood: mood || "neutral",
    });

    // Update project completion
    if (progress_percentage) {
      await Project.findByIdAndUpdate(req.params.projectId, {
        completion_percentage: progress_percentage,
      });
    }

    // Notify teachers
    const teachers = await User.find({ role: { $in: ["teacher", "admin"] } });
    await Promise.all(
      teachers.map((t) =>
        Notification.create({
          user: t._id,
          title: "New Daily Update",
          message: `${req.user.name} posted a progress update.`,
          type: "info",
          related_id: update._id,
          related_type: "update",
        }),
      ),
    );

    return res.status(201).json({ id: update._id, message: "Update posted" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/updates/:id/comments
router.get("/:updateId/comments", auth, async (req, res) => {
  try {
    const comments = await Comment.find({ update: req.params.updateId })
      .populate("user", "name role avatar")
      .sort({ createdAt: 1 });
    return res.json(
      comments.map((c) => ({
        ...c.toObject(),
        id: c._id,
        author_name: c.user?.name || "",
        author_role: c.user?.role || "",
      })),
    );
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/updates/:id/comments
router.post("/:updateId/comments", auth, async (req, res) => {
  try {
    const { message, quality_rating } = req.body;
    if (!message) return res.status(400).json({ error: "Message required" });

    const comment = await Comment.create({
      update: req.params.updateId,
      user: req.user._id,
      message,
      quality_rating: quality_rating || null,
    });

    // Notify update author
    const update = await Update.findById(req.params.updateId);
    if (update && update.user.toString() !== req.user._id.toString()) {
      await Notification.create({
        user: update.user,
        title: "New Comment",
        message: `${req.user.name} commented on your update.`,
        type: "info",
        related_id: comment._id,
        related_type: "comment",
      });
    }

    return res.status(201).json({ id: comment._id, message: "Comment added" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// helper
function flatUpdate(u) {
  const obj = u.toObject ? u.toObject() : u;
  return {
    ...obj,
    id: obj._id,
    author_name: obj.user?.name || "",
    author_role: obj.user?.role || "",
    author_avatar: obj.user?.avatar || "",
    project_title: obj.project?.title || "",
  };
}

module.exports = router;
