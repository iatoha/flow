const router = require("express").Router();
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Notification = require("../models/Notification");

const DEMO_ACCOUNTS = [
  {
    name: "Prof. Nasim Ahmed",
    email: "teacher@demo.com",
    role: "teacher",
    department: "Computer Science",
  },
  {
    name: "Toha Rahman",
    email: "alice@demo.com",
    role: "student",
    department: "Computer Science",
  },
  {
    name: "Shimmanto Islam",
    email: "charlie@demo.com",
    role: "student",
    department: "Computer Science",
  },
];

const sign = (user) =>
  jwt.sign(
    { id: user._id, email: user.email, role: user.role, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: "7d" },
  );

async function ensureDemoUser(email, password) {
  const demoAccount = DEMO_ACCOUNTS.find(
    (acc) => acc.email === email.toLowerCase(),
  );
  if (!demoAccount) return null;

  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({
      ...demoAccount,
      password,
      isDemo: true,
    });

    await Notification.create({
      user: user._id,
      title: "Demo account ready",
      message: `Welcome ${demoAccount.name}! Your demo account is ready to use.`,
      type: "success",
    });
  }

  return user;
}

// POST /api/auth/register
router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role = "student", department } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: "Missing fields" });

    const existing = await User.findOne({ email });
    if (existing)
      return res.status(409).json({ error: "Email already registered" });

    const user = await User.create({ name, email, password, role, department });
    await Notification.create({
      user: user._id,
      title: "Welcome to ProjectFlow!",
      message: `Hi ${name}! Your account has been created. Start by submitting your project idea.`,
      type: "success",
    });

    const token = sign(user);
    return res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
      },
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: "Missing credentials" });

    let user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      user = await ensureDemoUser(email.toLowerCase(), password);
    }

    if (!user)
      return res.status(401).json({ error: "Invalid email or password" });

    const ok = await user.comparePassword(password);
    if (!ok)
      return res.status(401).json({ error: "Invalid email or password" });

    const token = sign(user);
    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        avatar: user.avatar,
      },
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// GET /api/auth/me
router.get("/me", require("../middleware/auth").auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    return res.json(user);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

module.exports = router;
