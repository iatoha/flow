const router = require("express").Router();
const Announcement = require("../models/Announcement");
const Notification = require("../models/Notification");
const User = require("../models/User");
const { auth, teacherOnly } = require("../middleware/auth");

// GET /api/announcements  — everyone sees
router.get("/", auth, async (req, res) => {
  try {
    const items = await Announcement.find()
      .populate("author", "name role")
      .sort({ pinned: -1, createdAt: -1 })
      .limit(50);
    return res.json(
      items.map((a) => ({
        ...a.toObject(),
        id: a._id,
        author_name: a.author?.name || "",
      })),
    );
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/announcements  — teacher only
router.post("/", auth, teacherOnly, async (req, res) => {
  try {
    const { title, content, priority, pinned } = req.body;
    if (!title || !content)
      return res.status(400).json({ error: "Title and content required" });

    const ann = await Announcement.create({
      title,
      content,
      author: req.user._id,
      priority: priority || "normal",
      pinned: pinned || false,
    });

    // Notify all students
    const students = await User.find({ role: "student" });
    await Promise.all(
      students.map((s) =>
        Notification.create({
          user: s._id,
          title: `📢 ${title}`,
          message: content.slice(0, 120) + (content.length > 120 ? "..." : ""),
          type: priority === "urgent" ? "warning" : "info",
          related_id: ann._id,
          related_type: "announcement",
        }),
      ),
    );

    return res
      .status(201)
      .json({ id: ann._id, message: "Announcement posted" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PUT /api/announcements/:id  — teacher only
router.put("/:id", auth, teacherOnly, async (req, res) => {
  try {
    const { title, content, priority, pinned } = req.body;
    await Announcement.findByIdAndUpdate(req.params.id, {
      title,
      content,
      priority,
      pinned,
    });
    return res.json({ message: "Updated" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// DELETE /api/announcements/:id  — teacher only
router.delete("/:id", auth, teacherOnly, async (req, res) => {
  try {
    await Announcement.findByIdAndDelete(req.params.id);
    return res.json({ message: "Deleted" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

module.exports = router;
