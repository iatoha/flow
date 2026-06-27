const mongoose = require('mongoose');

const projectSchema = new mongoose.Schema({
  title:                { type: String, required: true, trim: true },
  description:          { type: String, required: true },
  tech_stack:           { type: [String], default: [] },
  team_members:         { type: mongoose.Schema.Types.Mixed, default: [] },
  expected_completion:  { type: Date, required: true },
  status:               { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  rejection_reason:     { type: String, default: '' },
  completion_percentage:{ type: Number, default: 0, min: 0, max: 100 },
  github_url:           { type: String, default: '' },
  demo_url:             { type: String, default: '' },
  owner:                { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

module.exports = mongoose.model('Project', projectSchema);
