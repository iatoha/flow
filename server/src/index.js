require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");

const app = express();

async function seedDemoData() {
  const User = require('./models/User');
  const Project = require('./models/Project');
  const Update = require('./models/Update');
  const Comment = require('./models/Comment');
  const Task = require('./models/Task');

  let teacher = await User.findOne({ email: 'teacher@demo.com' });
  if (!teacher) {
    teacher = await User.create({
      name: 'Prof. Nasim Ahmed',
      email: 'teacher@demo.com',
      password: 'password123',
      role: 'teacher',
      department: 'Computer Science',
      isDemo: true,
    });
  }

  const studentEmails = ['alice@demo.com', 'charlie@demo.com', 'maya@demo.com'];
  const studentsByEmail = {};
  for (const email of studentEmails) {
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        name: email === 'alice@demo.com' ? 'Toha Rahman' : email === 'charlie@demo.com' ? 'Shimmanto Islam' : 'Alamin Hossain',
        email,
        password: 'password123',
        role: 'student',
        department: 'Computer Science',
        isDemo: true,
      });
    }
    studentsByEmail[email] = user;
  }

  const projectDefinitions = [
    {
      title: 'AI Study Planner',
      description: 'A smart planner for weekly coursework.',
      tech_stack: ['React', 'Node'],
      expected_completion: new Date(Date.now() + 7 * 86400000),
      status: 'approved',
      completion_percentage: 78,
      ownerEmail: 'alice@demo.com',
      update: {
        message: 'Completed the first dashboard prototype and improved the weekly planner flow.',
        tasks_completed: ['Wireframes', 'API setup'],
        progress_percentage: 78,
        mood: 'happy',
      },
    },
    {
      title: 'Campus Events App',
      description: 'A portal for student club events.',
      tech_stack: ['Express', 'MongoDB'],
      expected_completion: new Date(Date.now() + 14 * 86400000),
      status: 'pending',
      completion_percentage: 54,
      ownerEmail: 'charlie@demo.com',
      update: {
        message: 'Connected the main event form and validation flow.',
        tasks_completed: ['Form UI'],
        progress_percentage: 54,
        mood: 'neutral',
      },
    },
    {
      title: 'IoT Lab Monitor',
      description: 'Monitor sensor data for lab sessions.',
      tech_stack: ['Python', 'FastAPI'],
      expected_completion: new Date(Date.now() + 21 * 86400000),
      status: 'approved',
      completion_percentage: 86,
      ownerEmail: 'alice@demo.com',
      update: {
        message: 'Integrated sensor mock data and chart cards for the lab dashboard.',
        tasks_completed: ['Charts', 'Mock data'],
        progress_percentage: 86,
        mood: 'excited',
      },
    },
    {
      title: 'Smart Attendance Board',
      description: 'A dashboard for daily attendance and streak insights.',
      tech_stack: ['Vue', 'Firebase'],
      expected_completion: new Date(Date.now() + 18 * 86400000),
      status: 'pending',
      completion_percentage: 41,
      ownerEmail: 'maya@demo.com',
      update: {
        message: 'Added the first attendance summary view and started the check-in workflow.',
        tasks_completed: ['Summary cards'],
        progress_percentage: 41,
        mood: 'tired',
      },
    },
    {
      title: 'Wellness Tracker',
      description: 'A student wellness dashboard with weekly focus insights.',
      tech_stack: ['React', 'Supabase'],
      expected_completion: new Date(Date.now() + 25 * 86400000),
      status: 'approved',
      completion_percentage: 67,
      ownerEmail: 'maya@demo.com',
      update: {
        message: 'Connected mood reporting and started traction on the weekly review layout.',
        tasks_completed: ['Mood alerts', 'Weekly review'],
        progress_percentage: 67,
        mood: 'happy',
      },
    },
  ];

  for (const definition of projectDefinitions) {
    let project = await Project.findOne({ title: definition.title });
    if (!project) {
      project = await Project.create({
        title: definition.title,
        description: definition.description,
        tech_stack: definition.tech_stack,
        expected_completion: definition.expected_completion,
        status: definition.status,
        completion_percentage: definition.completion_percentage,
        owner: studentsByEmail[definition.ownerEmail]._id,
      });
    }

    const ownerUser = studentsByEmail[definition.ownerEmail];
    let update = await Update.findOne({ project: project._id, user: ownerUser._id });
    if (!update) {
      update = await Update.create({
        project: project._id,
        user: ownerUser._id,
        ...definition.update,
      });
    }

    const taskTitles = [
      ['Planning', 'Research'],
      ['UI Work', 'Testing'],
    ];
    for (const [first, second] of taskTitles) {
      const existingTask = await Task.findOne({ project: project._id, title: first });
      if (!existingTask) {
        await Task.create({
          project: project._id,
          user: ownerUser._id,
          title: first,
          description: `${definition.title} task`,
          status: first === 'Planning' ? 'completed' : 'in_progress',
          priority: 'high',
        });
      }
      const secondTask = await Task.findOne({ project: project._id, title: second });
      if (!secondTask) {
        await Task.create({
          project: project._id,
          user: ownerUser._id,
          title: second,
          description: `${definition.title} task`,
          status: 'todo',
          priority: 'medium',
        });
      }
    }
  }

  const commentCount = await Comment.countDocuments();
  if (commentCount === 0) {
    const firstUpdate = await Update.findOne({}).sort({ createdAt: 1 });
    if (firstUpdate) {
      await Comment.create([
        { update: firstUpdate._id, user: teacher._id, message: 'Great progress, keep the testing flow strong.', quality_rating: 5 },
        { update: firstUpdate._id, user: teacher._id, message: 'The validation looks solid; add a confirmation screen next.', quality_rating: 4 },
      ]);
    }
  }
}

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(
  cors({ origin: "*", methods: ["GET", "POST", "PUT", "DELETE", "PATCH"] }),
);
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/auth", require("./routes/auth"));
app.use("/api/projects", require("./routes/projects"));
app.use("/api/updates", require("./routes/updates"));
app.use("/api/tasks", require("./routes/tasks"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/announcements", require("./routes/announcements"));
app.use("/api/grades", require("./routes/grades"));
app.use("/api/analytics", require("./routes/analytics"));
app.use("/api", require("./routes/analytics")); // analytics, students, profile, search, productivity

app.get(["/users", "/api/users"], async (req, res) => {
  const User = require("./models/User");
  const users = await User.find({}, "name email role department")
    .sort({ createdAt: -1 })
    .limit(20);
  res.json(users.map((u) => ({ id: u._id, ...u.toObject() })));
});

app.get(["/comments", "/comment", "/api/comments", "/api/comment"], async (req, res) => {
  const Comment = require("./models/Comment");
  const comments = await Comment.find()
    .populate("user", "name")
    .populate("update", "message")
    .sort({ createdAt: -1 })
    .limit(20);
  res.json(
    comments.map((c) => ({
      id: c._id,
      ...c.toObject(),
      user_name: c.user?.name || "",
    })),
  );
});

// ── Serve React build in production ──────────────────────────────────────────
if (process.env.NODE_ENV === "production") {
  app.use(express.static(path.join(__dirname, "../../client/dist")));
  app.get("*", (req, res) => {
    res.sendFile(path.join(__dirname, "../../client/dist/index.html"));
  });
}

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/api/health", (req, res) =>
  res.json({ status: "ok", time: new Date() }),
);
app.get("/", (req, res) =>
  res.json({
    status: "ok",
    message: "ProjectFlow API is running",
    frontend: "http://localhost:3000",
  }),
);

// ── Connect DB & Start ────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

async function start() {
  const mongoUri =
    process.env.MONGO_URI || "mongodb://127.0.0.1:27017/projectflow";

  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 1500 });
    console.log("✅ MongoDB connected");
    await seedDemoData();
  } catch (err) {
    console.warn(
      "⚠️ MongoDB connection unavailable, continuing without database:",
      err.message,
    );
  }

  const server = app.listen(PORT, () =>
    console.log(`🚀 Server running on http://localhost:${PORT}`),
  );

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `❌ Port ${PORT} is already in use. Stop the other process or change PORT.`,
      );
      process.exit(1);
    } else {
      console.error("❌ Server startup failed:", err.message);
      process.exit(1);
    }
  });
}

start();
