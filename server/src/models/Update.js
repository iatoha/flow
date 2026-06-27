const mongoose = require('mongoose');

const updateSchema = new mongoose.Schema({
  project:             { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  user:                { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  message:             { type: String, required: true },
  tasks_completed:     { type: [String], default: [] },
  progress_percentage: { type: Number, default: 0, min: 0, max: 100 },
  images:              { type: [String], default: [] },
  files:               { type: [String], default: [] },
  mood:                { type: String, enum: ['excited', 'happy', 'neutral', 'tired', 'stressed'], default: 'neutral' },
}, { timestamps: true });

module.exports = mongoose.model('Update', updateSchema);
