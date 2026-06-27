const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
  project:     { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  user:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title:       { type: String, required: true },
  description: { type: String, default: '' },
  status:      { type: String, enum: ['todo', 'in_progress', 'completed'], default: 'todo' },
  priority:    { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  due_date:    { type: Date, default: null },
}, { timestamps: true });

module.exports = mongoose.model('Task', taskSchema);
