const router = require("express").Router();
const Grade = require("../models/Grade");
const Project = require("../models/Project");
const Notification = require("../models/Notification");
const { auth, teacherOnly } = require("../middleware/auth");

// GET /api/grades/my  — student sees their own grades
router.get("/my", auth, async (req, res) => {
  try {
    const grades = await Grade.find({ student: req.user._id })
      .populate("project", "title")
      .populate("gradedBy", "name")
      .sort({ createdAt: -1 });
    return res.json(
      grades.map((g) => ({
        ...g.toObject(),
        id: g._id,
        project_title: g.project?.title || "",
        graded_by_name: g.gradedBy?.name || "",
      })),
    );
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/grades/project/:id  — teacher sees grades for a project
router.get("/project/:id", auth, teacherOnly, async (req, res) => {
  try {
    const grades = await Grade.find({ project: req.params.id })
      .populate("student", "name email")
      .populate("gradedBy", "name")
      .sort({ createdAt: -1 });
    return res.json(
      grades.map((g) => ({
        ...g.toObject(),
        id: g._id,
        student_name: g.student?.name || "",
        student_email: g.student?.email || "",
        graded_by_name: g.gradedBy?.name || "",
      })),
    );
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/grades/all  — teacher sees all grades
router.get("/all", auth, teacherOnly, async (req, res) => {
  try {
    const grades = await Grade.find()
      .populate("project", "title")
      .populate("student", "name email")
      .populate("gradedBy", "name")
      .sort({ createdAt: -1 });
    return res.json(
      grades.map((g) => ({
        ...g.toObject(),
        id: g._id,
        project_title: g.project?.title || "",
        student_name: g.student?.name || "",
        graded_by_name: g.gradedBy?.name || "",
      })),
    );
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/grades  — teacher submits a grade
router.post("/", auth, teacherOnly, async (req, res) => {
  try {
    const { project_id, student_id, score, feedback, criteria } = req.body;
    if (!project_id || !student_id || score == null) {
      return res
        .status(400)
        .json({ error: "project_id, student_id and score are required" });
    }

    // Upsert: update if already graded
    const existing = await Grade.findOne({
      project: project_id,
      student: student_id,
    });
    let grade;
    if (existing) {
      existing.score = score;
      existing.feedback = feedback || "";
      existing.criteria = criteria || existing.criteria;
      existing.gradedBy = req.user._id;
      await existing.save();
      grade = existing;
    } else {
      grade = await Grade.create({
        project: project_id,
        student: student_id,
        gradedBy: req.user._id,
        score,
        feedback: feedback || "",
        criteria: criteria || {},
      });
    }

    // Notify student
    const project = await Project.findById(project_id);
    await Notification.create({
      user: student_id,
      title: "📝 Your Project Has Been Graded",
      message: `"${project?.title || "Your project"}" received a score of ${score}/100 (${grade.letter}).`,
      type: score >= 70 ? "success" : "warning",
      related_id: grade._id,
      related_type: "grade",
    });

    return res
      .status(201)
      .json({ id: grade._id, letter: grade.letter, message: "Grade saved" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// DELETE /api/grades/:id  — teacher deletes a grade
router.delete("/:id", auth, teacherOnly, async (req, res) => {
  try {
    await Grade.findByIdAndDelete(req.params.id);
    return res.json({ message: "Grade deleted" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

module.exports = router;
