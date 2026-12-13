import { Router } from 'express';
import { getMe, login, logout, refresh, register, updateProfile } from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { enforceTenant } from '../middleware/tenant.js';
import { validate } from '../middleware/validate.js';
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  updateProfileSchema,
} from '../validators/authValidators.js';

const router = Router();

router.post('/login', validate(loginSchema), login);
router.post('/register', validate(registerSchema), register);
router.post('/refresh', validate(refreshSchema), refresh);
router.post('/logout', validate(logoutSchema), logout);
router.get('/me', authenticate, enforceTenant, getMe);
router.patch('/profile', authenticate, enforceTenant, validate(updateProfileSchema), updateProfile);

export default router;
