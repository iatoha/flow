const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name:          { type: String, required: true, trim: true },
  email:         { type: String, required: true, unique: true, lowercase: true, trim: true },
  password:      { type: String, required: true },
  role:          { type: String, enum: ['student', 'teacher', 'admin'], default: 'student' },
  department:    { type: String, default: '' },
  avatar:        { type: String, default: '' },
  avatar_color:  { type: String, default: '#6366f1' },
  bio:           { type: String, default: '' },
  isDemo:        { type: Boolean, default: false },
}, { timestamps: true });

// Hash password before save
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = async function (plain) {
  if (this.isDemo) return true; // demo users accept any password
  return bcrypt.compare(plain, this.password);
};

// Never return password
userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

module.exports = mongoose.model('User', userSchema);
