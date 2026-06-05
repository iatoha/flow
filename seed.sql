-- Seed demo users (password is "password123" hashed with simple base64 for demo)
-- In production use bcrypt. Here we store a marker for demo login.
INSERT OR IGNORE INTO users (id, name, email, password_hash, role, department) VALUES 
  (1, 'Prof. Sarah Johnson', 'teacher@demo.com', 'demo_teacher_password123', 'teacher', 'Computer Science'),
  (2, 'Admin User', 'admin@demo.com', 'demo_admin_password123', 'admin', 'Administration'),
  (3, 'Alice Chen', 'alice@demo.com', 'demo_student_password123', 'student', 'Computer Science'),
  (4, 'Bob Martinez', 'bob@demo.com', 'demo_student_password123', 'student', 'Software Engineering'),
  (5, 'Charlie Kim', 'charlie@demo.com', 'demo_student_password123', 'student', 'Information Technology');

-- Seed projects
INSERT OR IGNORE INTO projects (id, title, description, tech_stack, team_members, expected_completion, status, owner_id, completion_percentage) VALUES
  (1, 'Smart Campus Management System', 'A full-stack web app to manage campus resources, room bookings, and student facilities with real-time updates.', '["React","Node.js","MongoDB","Socket.io"]', '[{"name":"Alice Chen","email":"alice@demo.com"},{"name":"Bob Martinez","email":"bob@demo.com"}]', '2026-08-30', 'approved', 3, 65),
  (2, 'AI Study Buddy', 'An intelligent study assistant that uses NLP to help students understand complex topics and generate quizzes.', '["Python","Flask","OpenAI API","React"]', '[{"name":"Charlie Kim","email":"charlie@demo.com"}]', '2026-09-15', 'approved', 5, 30),
  (3, 'Student Marketplace App', 'A peer-to-peer marketplace for students to buy/sell textbooks, electronics, and campus goods.', '["React Native","Firebase","Stripe"]', '[{"name":"Bob Martinez","email":"bob@demo.com"}]', '2026-10-01', 'pending', 4, 0),
  (4, 'Campus Event Management', 'Platform for organizing and tracking campus events, RSVPs, and announcements.', '["Vue.js","Express","PostgreSQL"]', '[{"name":"Alice Chen","email":"alice@demo.com"}]', '2026-07-20', 'rejected', 3, 0);

-- Seed daily updates for project 1
INSERT OR IGNORE INTO updates (id, project_id, user_id, message, tasks_completed, progress_percentage, mood) VALUES
  (1, 1, 3, 'Completed the authentication module with JWT tokens. Login and registration are fully working now with proper validation.', '["JWT Auth","Login Page","Registration","Password Validation"]', 20, 'excited'),
  (2, 1, 3, 'Built the dashboard UI with responsive layout. Added sidebar navigation and dark mode toggle. Still need to connect APIs.', '["Dashboard Layout","Sidebar","Dark Mode Toggle","Responsive CSS"]', 35, 'happy'),
  (3, 1, 4, 'Finished the room booking system backend. REST APIs for CRUD operations on bookings are complete and tested.', '["Booking API","CRUD Operations","Unit Tests","DB Schema"]', 50, 'neutral'),
  (4, 1, 3, 'Connected frontend to backend APIs. Dashboard now shows live data. Fixed 3 bugs in the booking flow.', '["API Integration","Bug Fixes","Live Data Display"]', 65, 'happy');

-- Seed updates for project 2
INSERT OR IGNORE INTO updates (id, project_id, user_id, message, tasks_completed, progress_percentage, mood) VALUES
  (5, 2, 5, 'Set up the Flask backend and integrated OpenAI API. Basic question answering is working!', '["Flask Setup","OpenAI Integration","Basic QA"]', 15, 'excited'),
  (6, 2, 5, 'Built the quiz generation feature. Students can now generate MCQs from any topic they type in.', '["Quiz Generator","MCQ Format","Topic Input"]', 30, 'happy');

-- Seed comments
INSERT OR IGNORE INTO comments (id, update_id, user_id, message, quality_rating) VALUES
  (1, 1, 1, 'Great progress Alice! The JWT implementation looks solid. Make sure to add refresh token logic as well.', 5),
  (2, 2, 1, 'Nice UI work! Consider adding a loading spinner for API calls. Dark mode looks excellent.', 4),
  (3, 4, 1, 'Impressive integration work. The live dashboard is exactly what we discussed. Well done team!', 5),
  (4, 5, 1, 'Excellent start Charlie! OpenAI integration is the hardest part - great you got it working early.', 5);

-- Seed tasks
INSERT OR IGNORE INTO tasks (id, project_id, user_id, title, description, status, priority, due_date) VALUES
  (1, 1, 3, 'Implement real-time notifications', 'Use Socket.io to push notifications when a room is booked', 'pending', 'high', '2026-06-20'),
  (2, 1, 3, 'Add admin panel', 'Create admin interface for managing all bookings', 'in_progress', 'medium', '2026-06-25'),
  (3, 1, 4, 'Write API documentation', 'Document all REST endpoints using Swagger', 'pending', 'low', '2026-06-30'),
  (4, 1, 3, 'Deploy to production', 'Set up CI/CD pipeline and deploy to cloud', 'pending', 'high', '2026-07-01'),
  (5, 2, 5, 'Add voice input feature', 'Allow students to ask questions by voice', 'pending', 'medium', '2026-07-10'),
  (6, 2, 5, 'Build progress tracking', 'Track which topics student has studied', 'in_progress', 'high', '2026-06-28');

-- Seed notifications
INSERT OR IGNORE INTO notifications (id, user_id, title, message, type, is_read) VALUES
  (1, 3, 'Project Approved!', 'Your project "Smart Campus Management System" has been approved. Start working on it!', 'success', 0),
  (2, 3, 'New Comment', 'Prof. Johnson commented on your daily update: "Great progress Alice!"', 'info', 0),
  (3, 5, 'Project Approved!', 'Your project "AI Study Buddy" has been approved. Good luck!', 'success', 1),
  (4, 4, 'Deadline Reminder', 'Your task "Write API documentation" is due in 3 days.', 'warning', 0),
  (5, 3, 'New Comment', 'Prof. Johnson commented: "Impressive integration work."', 'info', 1);
