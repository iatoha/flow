const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  user:         { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title:        { type: String, required: true },
  message:      { type: String, required: true },
  type:         { type: String, enum: ['info', 'success', 'warning', 'error'], default: 'info' },
  is_read:      { type: Boolean, default: false },
  related_id:   { type: mongoose.Schema.Types.ObjectId, default: null },
  related_type: { type: String, default: '' },
}, { timestamps: true });

module.exports = mongoose.model('Notification', notificationSchema);
