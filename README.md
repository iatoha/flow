# ProjectFlow — Student Project Monitoring System

## Project Overview
- **Name**: ProjectFlow
- **Goal**: A full-stack workflow and monitoring system for students and teachers to manage, track, and review software development projects
- **Stack**: Hono + TypeScript + Cloudflare D1 + TailwindCSS (CDN) + Chart.js

## 🔗 URLs
- **Live (local dev)**: http://localhost:3000
- **Public sandbox**: https://3000-i4lserqo4cttrqmaql6pv-3c7ff1b5.sandbox.novita.ai

## 🎭 Demo Accounts
| Role    | Email              | Password     |
|---------|--------------------|--------------|
| Teacher | teacher@demo.com   | any password |
| Student | alice@demo.com     | any password |
| Student | charlie@demo.com   | any password |

## ✅ Implemented Features

### 🎓 Student Side
- **Authentication** — Register/Login with JWT, role-based access (student / teacher / admin)
- **Project Submission** — Submit project ideas with title, description, tech stack, team members, expected completion date
- **Daily Progress Updates** ⭐ — Post daily work logs with mood indicator, completed task list, progress percentage slider
- **Project Timeline** — Visual timeline of all project milestones, status changes, and daily updates
- **Task Management** — Create, complete, and delete tasks per project with priorities & due dates
- **Notifications** — Real-time notification feed for approvals, rejections, comments, deadlines
- **Dark / Light Mode** — Toggle between themes, persisted in localStorage

### 👨‍🏫 Teacher / Admin Side
- **Project Review Panel** — View all submitted projects, filter by status, approve or reject with reason
- **Progress Monitoring Dashboard** — See all active projects with live completion percentages & deadline countdowns
- **Comment & Feedback System** — Add feedback on any daily update with 1–5 star quality rating
- **Students Overview** — Grid of all students showing project count, update count, and activity level badge
- **Analytics Dashboard** — 
  - Doughnut chart: Projects by status
  - Bar chart: Update activity last 30 days
  - Activity Heatmap: GitHub-style 30-day contribution grid
  - Top 5 most active students leaderboard

## 🗄️ Data Architecture
### Models (Cloudflare D1 / SQLite)
- **users** — id, name, email, password_hash, role, department, avatar
- **projects** — id, title, description, tech_stack (JSON), team_members (JSON), expected_completion, status, rejection_reason, owner_id, completion_percentage
- **updates** — id, project_id, user_id, message, tasks_completed (JSON), progress_percentage, images, files, mood
- **comments** — id, update_id, user_id, message, quality_rating
- **tasks** — id, project_id, user_id, title, description, status, priority, due_date
- **notifications** — id, user_id, title, message, type, is_read, related_id, related_type

## 🚀 Deployment
- **Platform**: Cloudflare Pages + D1
- **Status**: ✅ Running locally
- **Build**: `npm run build` → `dist/_worker.js`
- **Last Updated**: 2026-06-05

## 🛠️ Development Commands
```bash
npm run build           # Build
npm run db:migrate:local  # Apply migrations locally
npm run db:seed         # Seed demo data
npm run db:reset        # Full reset + re-seed
pm2 start ecosystem.config.cjs  # Start with PM2
pm2 logs projectflow --nostream # Check logs
```
