import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLE_LIST, ROLES } from '../constants/roles.js';

const userSchema = new mongoose.Schema(
  {
    organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6, select: false },
    role: { type: String, enum: ROLE_LIST, default: ROLES.DRIVER, index: true },
    roleRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Role' },
    customPermissions: [{ type: String }],
    phone: { type: String, trim: true },
    avatar: { type: String },
    timezone: { type: String, default: 'Asia/Kolkata' },
    assignedLocationIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Location' }],
    fleetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fleet', default: null },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null },
    notificationPreferences: {
      emailAlerts: { type: Boolean, default: true },
      faultAlerts: { type: Boolean, default: true },
      sessionUpdates: { type: Boolean, default: true },
      billingAlerts: { type: Boolean, default: true },
    },
    status: { type: String, enum: ['Active', 'Invited', 'Suspended'], default: 'Active' },
    lastLoginAt: { type: Date },
    tokenVersion: { type: Number, default: 0, select: false },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

export const User = mongoose.model('User', userSchema);
