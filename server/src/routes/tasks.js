const router = require("express").Router();
const Task = require("../models/Task");
const { auth } = require("../middleware/auth");

// GET /api/tasks/project/:projectId
router.get("/project/:projectId", auth, async (req, res) => {
  try {
    const tasks = await Task.find({ project: req.params.projectId })
      .populate("user", "name")
      .sort({ createdAt: -1 });
    return res.json(
      tasks.map((t) => ({
        ...t.toObject(),
        id: t._id,
        assignee_name: t.user?.name || "",
      })),
    );
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/tasks/project/:projectId
router.post("/project/:projectId", auth, async (req, res) => {
  try {
    const { title, description, priority, due_date } = req.body;
    if (!title) return res.status(400).json({ error: "Title required" });
    const task = await Task.create({
      project: req.params.projectId,
      user: req.user._id,
      title,
      description: description || "",
      priority: priority || "medium",
      due_date: due_date || null,
    });
    return res.status(201).json({ id: task._id });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PATCH /api/tasks/:id
router.patch("/:id", auth, async (req, res) => {
  try {
    const { status } = req.body;
    await Task.findByIdAndUpdate(req.params.id, { status });
    return res.json({ message: "Task updated" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// DELETE /api/tasks/:id
router.delete("/:id", auth, async (req, res) => {
  try {
    await Task.findByIdAndDelete(req.params.id);
    return res.json({ message: "Deleted" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

module.exports = router;
