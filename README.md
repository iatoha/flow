# ProjectFlow — MERN Stack

> **Student Project Workflow & Monitoring System** built with MongoDB, Express, React, Node.js

---

## 🚀 Features

- 🔐 JWT Authentication (Student / Teacher / Admin roles)
- 📁 Project Submission & Approval Workflow
- 📝 Daily Progress Updates with mood tracking
- ✅ Task Management (Kanban-style)
- 📊 Analytics Dashboard with Charts
- 🔔 Real-time Notifications
- 🏆 Student Leaderboard
- 🔍 Search across projects & updates
- 📈 Productivity Score
- 🌙 Dark Mode
- 📋 Project Report Export

---

## 🛠️ Tech Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Frontend | React 18, Vite, Tailwind CSS (CDN)|
| Backend  | Node.js, Express.js               |
| Database | MongoDB with Mongoose ODM         |
| Auth     | JWT (jsonwebtoken) + bcryptjs     |

---

## 📋 Prerequisites

- **Node.js** v18 or higher → https://nodejs.org
- **MongoDB** running locally → https://www.mongodb.com/try/download/community
  - Or use **MongoDB Atlas** (free cloud): https://cloud.mongodb.com

---

## ⚡ Quick Start

### 1. Clone the repository
```bash
git clone https://github.com/iatoha/flow.git
cd flow
```

### 2. Install dependencies
```bash
# Install everything at once
npm run install:all

# Or install separately
npm install --prefix server
npm install --prefix client
```

### 3. Configure environment
```bash
cd server
cp .env.example .env
```
Edit `server/.env`:
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/projectflow
JWT_SECRET=your_very_secret_key_here
NODE_ENV=development
```

### 4. Seed demo data (optional but recommended)
```bash
npm run seed
```

### 5. Start development servers

**Option A — Run both together:**
```bash
npm install          # root devDependencies
npm run dev          # starts both server (5000) + client (3000)
```

**Option B — Run separately:**
```bash
# Terminal 1 — Backend
cd server && npm run dev

# Terminal 2 — Frontend
cd client && npm run dev
```

### 6. Open in browser
```
http://localhost:3000
```

---

## 🎭 Demo Accounts (after seeding)

| Role    | Email               | Password    |
|---------|---------------------|-------------|
| 👩‍🏫 Teacher | teacher@demo.com | password123 |
| 👑 Admin   | admin@demo.com   | password123 |
| 👨‍🎓 Student | alice@demo.com   | password123 |
| 👨‍🎓 Student | bob@demo.com     | password123 |
| 👨‍🎓 Student | charlie@demo.com | password123 |

---

## 🗄️ MongoDB Atlas (Cloud)

To use MongoDB Atlas instead of local MongoDB:

1. Create a free cluster at https://cloud.mongodb.com
2. Get your connection string
3. Update `.env`:
```env
MONGO_URI=mongodb+srv://username:password@cluster.mongodb.net/projectflow
```

---

## 📁 Project Structure

```
projectflow/
├── server/                   # Express backend
│   ├── src/
│   │   ├── models/           # Mongoose models
│   │   │   ├── User.js
│   │   │   ├── Project.js
│   │   │   ├── Update.js
│   │   │   ├── Comment.js
│   │   │   ├── Task.js
│   │   │   └── Notification.js
│   │   ├── routes/           # Express routes
│   │   │   ├── auth.js
│   │   │   ├── projects.js
│   │   │   ├── updates.js
│   │   │   ├── tasks.js
│   │   │   ├── notifications.js
│   │   │   └── analytics.js
│   │   ├── middleware/
│   │   │   └── auth.js       # JWT middleware
│   │   ├── seed.js           # Demo data seeder
│   │   └── index.js          # Main server entry
│   ├── .env                  # Environment variables
│   └── package.json
│
├── client/                   # React frontend
│   ├── src/
│   │   ├── App.jsx           # Full SPA application
│   │   ├── main.jsx
│   │   └── index.css
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
├── package.json              # Root scripts
└── README.md
```

---

## 🔌 API Endpoints

### Auth
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login |
| GET  | `/api/auth/me` | Get current user |

### Projects
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | `/api/projects` | List projects |
| POST   | `/api/projects` | Submit project |
| GET    | `/api/projects/:id` | Get single project |
| PUT    | `/api/projects/:id` | Edit project |
| DELETE | `/api/projects/:id` | Delete project |
| PATCH  | `/api/projects/:id/status` | Approve/reject |
| POST   | `/api/projects/bulk-approve` | Bulk approve |
| GET    | `/api/projects/:id/report` | Project report |

### Updates & Comments
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | `/api/updates` | All updates (teacher) |
| GET    | `/api/updates/project/:id` | Project updates |
| POST   | `/api/updates/project/:id` | Post update |
| GET    | `/api/updates/:id/comments` | Get comments |
| POST   | `/api/updates/:id/comments` | Add comment |

### Tasks
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | `/api/tasks/project/:id` | Get project tasks |
| POST   | `/api/tasks/project/:id` | Create task |
| PATCH  | `/api/tasks/:id` | Update task status |
| DELETE | `/api/tasks/:id` | Delete task |

### More
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET    | `/api/analytics` | Analytics data |
| GET    | `/api/students` | Students leaderboard |
| GET    | `/api/search?q=` | Search |
| GET    | `/api/productivity/:userId` | Productivity score |
| PUT    | `/api/profile` | Update profile |
| PUT    | `/api/profile/password` | Change password |

---

## 🚢 Production Build

```bash
# Build React frontend
npm run build

# Start production server (serves built React app)
NODE_ENV=production npm start
```

Access at: `http://localhost:5000`

---

## Platform | Cloudflare Pages → Node.js/Express + MongoDB
**Status:** ✅ MERN Stack
**Last Updated:** 2026-06-17
