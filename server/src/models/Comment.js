const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema({
  update:         { type: mongoose.Schema.Types.ObjectId, ref: 'Update', required: true },
  user:           { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  message:        { type: String, required: true },
  quality_rating: { type: Number, min: 1, max: 5, default: null },
}, { timestamps: true });

module.exports = mongoose.model('Comment', commentSchema);
