const mongoose = require('mongoose');

const gradeSchema = new mongoose.Schema({
  project:   { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  student:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  gradedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  score:     { type: Number, required: true, min: 0, max: 100 },
  letter:    { type: String, default: '' },   // A, B, C, D, F
  feedback:  { type: String, default: '' },
  criteria: {
    innovation:    { type: Number, min: 0, max: 10, default: 0 },
    technical:     { type: Number, min: 0, max: 10, default: 0 },
    presentation:  { type: Number, min: 0, max: 10, default: 0 },
    teamwork:      { type: Number, min: 0, max: 10, default: 0 },
    documentation: { type: Number, min: 0, max: 10, default: 0 },
  },
}, { timestamps: true });

// Auto-compute letter grade before save
gradeSchema.pre('save', function (next) {
  const s = this.score;
  this.letter = s >= 90 ? 'A' : s >= 80 ? 'B' : s >= 70 ? 'C' : s >= 60 ? 'D' : 'F';
  next();
});

module.exports = mongoose.model('Grade', gradeSchema);
