require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const Project = require('./models/Project');
const Update = require('./models/Update');
const Comment = require('./models/Comment');
const Task = require('./models/Task');
const Notification = require('./models/Notification');
const Announcement = require('./models/Announcement');
const Grade = require('./models/Grade');

async function seed() {
  console.log('🌱 Connecting to MongoDB...');
  await mongoose.connect(process.env.MONGO_URI);
  console.log('✅ Connected');

  // Clear existing data
  await Promise.all([
    User.deleteMany({}), Project.deleteMany({}),
    Update.deleteMany({}), Comment.deleteMany({}),
    Task.deleteMany({}), Notification.deleteMany({}),
    Announcement.deleteMany({}), Grade.deleteMany({}),
  ]);
  console.log('🗑️  Cleared existing data');

  // ── Users ────────────────────────────────────────────────────────────────────
  const [teacher, admin, alice, bob, charlie] = await User.create([
    { name: 'Prof. Sarah Johnson', email: 'teacher@demo.com', password: 'password123', role: 'teacher', department: 'Computer Science', avatar_color: '#6366f1', isDemo: true },
    { name: 'Admin User',          email: 'admin@demo.com',   password: 'password123', role: 'admin',   department: 'Administration',    avatar_color: '#ef4444', isDemo: true },
    { name: 'Alice Chen',          email: 'alice@demo.com',   password: 'password123', role: 'student', department: 'Computer Science',  avatar_color: '#10b981', isDemo: true },
    { name: 'Bob Martinez',        email: 'bob@demo.com',     password: 'password123', role: 'student', department: 'Software Engineering', avatar_color: '#f59e0b', isDemo: true },
    { name: 'Charlie Kim',         email: 'charlie@demo.com', password: 'password123', role: 'student', department: 'Information Technology', avatar_color: '#8b5cf6', isDemo: true },
  ]);
  console.log('👥 Users created');

  // ── Projects ─────────────────────────────────────────────────────────────────
  const [p1, p2, p3, p4] = await Project.create([
    {
      title: 'Smart Campus Management System',
      description: 'A full-stack web app to manage campus resources, room bookings, and student facilities with real-time updates.',
      tech_stack: ['React', 'Node.js', 'MongoDB', 'Socket.io'],
      team_members: [{ name: 'Alice Chen', email: 'alice@demo.com' }, { name: 'Bob Martinez', email: 'bob@demo.com' }],
      expected_completion: new Date('2026-08-30'),
      status: 'approved', completion_percentage: 65, owner: alice._id,
    },
    {
      title: 'AI Study Buddy',
      description: 'An intelligent study assistant that uses NLP to help students understand complex topics and generate quizzes.',
      tech_stack: ['Python', 'Flask', 'OpenAI API', 'React'],
      team_members: [{ name: 'Charlie Kim', email: 'charlie@demo.com' }],
      expected_completion: new Date('2026-09-15'),
      status: 'approved', completion_percentage: 30, owner: charlie._id,
    },
    {
      title: 'Student Marketplace App',
      description: 'A peer-to-peer marketplace for students to buy/sell textbooks, electronics, and campus goods.',
      tech_stack: ['React Native', 'Firebase', 'Stripe'],
      team_members: [{ name: 'Bob Martinez', email: 'bob@demo.com' }],
      expected_completion: new Date('2026-10-01'),
      status: 'pending', completion_percentage: 0, owner: bob._id,
    },
    {
      title: 'Campus Event Management',
      description: 'Platform for organizing and tracking campus events, RSVPs, and announcements.',
      tech_stack: ['Vue.js', 'Express', 'PostgreSQL'],
      team_members: [{ name: 'Alice Chen', email: 'alice@demo.com' }],
      expected_completion: new Date('2026-07-20'),
      status: 'rejected', rejection_reason: 'Needs a clearer scope and technical justification.',
      completion_percentage: 0, owner: alice._id,
    },
  ]);
  console.log('📁 Projects created');

  // ── Updates ──────────────────────────────────────────────────────────────────
  const [u1, u2, u3, u4, u5, u6] = await Update.create([
    { project: p1._id, user: alice._id, message: 'Completed the authentication module with JWT tokens. Login and registration are fully working now with proper validation.', tasks_completed: ['JWT Auth', 'Login Page', 'Registration', 'Password Validation'], progress_percentage: 20, mood: 'excited' },
    { project: p1._id, user: alice._id, message: 'Built the dashboard UI with responsive layout. Added sidebar navigation and dark mode toggle. Still need to connect APIs.', tasks_completed: ['Dashboard Layout', 'Sidebar', 'Dark Mode Toggle', 'Responsive CSS'], progress_percentage: 35, mood: 'happy' },
    { project: p1._id, user: bob._id,   message: 'Finished the room booking system backend. REST APIs for CRUD operations on bookings are complete and tested.', tasks_completed: ['Booking API', 'CRUD Operations', 'Unit Tests', 'DB Schema'], progress_percentage: 50, mood: 'neutral' },
    { project: p1._id, user: alice._id, message: 'Connected frontend to backend APIs. Dashboard now shows live data. Fixed 3 bugs in the booking flow.', tasks_completed: ['API Integration', 'Bug Fixes', 'Live Data Display'], progress_percentage: 65, mood: 'happy' },
    { project: p2._id, user: charlie._id, message: 'Set up the Flask backend and integrated OpenAI API. Basic question answering is working!', tasks_completed: ['Flask Setup', 'OpenAI Integration', 'Basic QA'], progress_percentage: 15, mood: 'excited' },
    { project: p2._id, user: charlie._id, message: 'Built the quiz generation feature. Students can now generate MCQs from any topic they type in.', tasks_completed: ['Quiz Generator', 'MCQ Format', 'Topic Input'], progress_percentage: 30, mood: 'happy' },
  ]);
  console.log('📝 Updates created');

  // ── Comments ─────────────────────────────────────────────────────────────────
  await Comment.create([
    { update: u1._id, user: teacher._id, message: 'Great start! The authentication flow looks solid. Make sure to add rate limiting next.', quality_rating: 4 },
    { update: u2._id, user: teacher._id, message: 'Beautiful UI work! Dark mode is a nice touch. Looking forward to seeing the API integration.', quality_rating: 5 },
    { update: u3._id, user: teacher._id, message: 'Good backend work. Please add input validation on all endpoints before the next review.', quality_rating: 4 },
    { update: u5._id, user: teacher._id, message: 'Impressive progress on the AI integration! What model are you using?', quality_rating: 5 },
  ]);
  console.log('💬 Comments created');

  // ── Tasks ────────────────────────────────────────────────────────────────────
  await Task.create([
    { project: p1._id, user: alice._id, title: 'Set up CI/CD pipeline', description: 'Configure GitHub Actions for automated testing', priority: 'high', status: 'todo', due_date: new Date('2026-07-15') },
    { project: p1._id, user: alice._id, title: 'Write unit tests', description: 'Cover auth and booking modules', priority: 'medium', status: 'in_progress', due_date: new Date('2026-07-10') },
    { project: p1._id, user: bob._id,   title: 'Optimize database queries', description: 'Add indexes for frequently queried fields', priority: 'medium', status: 'completed' },
    { project: p2._id, user: charlie._id, title: 'Add flashcard feature', description: 'Generate study flashcards from notes', priority: 'high', status: 'todo', due_date: new Date('2026-08-01') },
    { project: p2._id, user: charlie._id, title: 'Deploy to Heroku', description: 'Set up production deployment', priority: 'low', status: 'todo', due_date: new Date('2026-09-01') },
    { project: p1._id, user: alice._id, title: 'Mobile responsive fixes', description: 'Fix layout issues on small screens', priority: 'high', status: 'completed' },
  ]);
  console.log('✅ Tasks created');

  // ── Notifications ─────────────────────────────────────────────────────────────
  await Notification.create([
    { user: alice._id,   title: 'Project Approved!',  message: 'Your project "Smart Campus Management System" has been approved!', type: 'success', is_read: true },
    { user: charlie._id, title: 'Project Approved!',  message: 'Your project "AI Study Buddy" has been approved!', type: 'success', is_read: true },
    { user: bob._id,     title: 'Project Submitted',  message: 'Your project "Student Marketplace App" is under review.', type: 'info' },
    { user: alice._id,   title: 'Project Rejected',   message: 'Your project "Campus Event Management" was not approved. Needs clearer scope.', type: 'error', is_read: false },
    { user: teacher._id, title: 'New Update Posted',  message: 'Alice Chen posted a progress update on Smart Campus.', type: 'info' },
  ]);
  console.log('🔔 Notifications created');

  // ── Announcements ────────────────────────────────────────────────────────────
  await Announcement.create([
    { title: '📅 Mid-Semester Project Review', content: 'All students must present their current project status by July 15th. Prepare a 5-minute demo showing your progress. Make sure your GitHub is updated.', author: teacher._id, priority: 'urgent', pinned: true },
    { title: '🏆 Best Project Award', content: 'The top 3 projects this semester will receive certificates and bonus marks. Judging criteria: innovation, technical depth, and presentation quality.', author: teacher._id, priority: 'normal', pinned: false },
    { title: '📚 Resource Library Updated', content: 'New learning resources have been added to the portal including React 18 docs, MongoDB Atlas guides, and Node.js best practices.', author: admin._id, priority: 'low', pinned: false },
  ]);
  console.log('📢 Announcements created');

  // ── Grades ───────────────────────────────────────────────────────────────────
  await Grade.create([
    { project: p1._id, student: alice._id, gradedBy: teacher._id, score: 88, feedback: 'Excellent work on the authentication module. The UI is clean and responsive. Consider adding unit tests for better code coverage.', criteria: { innovation: 9, technical: 8, presentation: 9, teamwork: 9, documentation: 8 } },
    { project: p2._id, student: charlie._id, gradedBy: teacher._id, score: 75, feedback: 'Good integration with OpenAI API. The quiz feature is creative. Needs better error handling and loading states.', criteria: { innovation: 9, technical: 7, presentation: 7, teamwork: 7, documentation: 6 } },
  ]);
  console.log('📝 Grades created');

  console.log('\n🎉 Seed complete! Demo accounts:');
  console.log('   👩‍🏫 Teacher : teacher@demo.com / password123');
  console.log('   👑 Admin  : admin@demo.com   / password123');
  console.log('   👨‍🎓 Student: alice@demo.com  / password123');
  console.log('   👨‍🎓 Student: bob@demo.com    / password123');
  console.log('   👨‍🎓 Student: charlie@demo.com/ password123');

  await mongoose.disconnect();
  process.exit(0);
}

seed().catch(err => { console.error('❌ Seed failed:', err); process.exit(1); });
