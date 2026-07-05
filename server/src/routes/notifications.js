const router = require("express").Router();
const Notification = require("../models/Notification");
const { auth } = require("../middleware/auth");

// GET /api/notifications
router.get("/", auth, async (req, res) => {
  try {
    const notes = await Notification.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);
    return res.json(notes.map((n) => ({ ...n.toObject(), id: n._id })));
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PATCH /api/notifications/:id/read
router.patch("/:id/read", auth, async (req, res) => {
  try {
    await Notification.findByIdAndUpdate(req.params.id, { is_read: true });
    return res.json({ message: "Marked read" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// PATCH /api/notifications/read-all
router.patch("/read-all", auth, async (req, res) => {
  try {
    await Notification.updateMany({ user: req.user._id }, { is_read: true });
    return res.json({ message: "All read" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

module.exports = router;
