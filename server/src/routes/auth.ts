import { Router } from 'express';
import bcrypt from 'bcryptjs';
import {
  changePasswordSchema,
  loginSchema,
  updateOwnProfileSchema,
  type LoginInput,
  type UpdateOwnProfileInput,
  type ChangePasswordInput,
} from '@ems/shared';
import { authenticate, clearAuthCookie, setAuthCookie, signAuthToken } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { bodyOf, sendData } from '../lib/http.js';
import { ApiError, conflict, unauthorized } from '../lib/errors.js';
import { recordAudit } from '../lib/audit.js';
import { User } from '../models/User.js';
import { publicUser } from '../lib/serialize.js';

const router = Router();

const EMPLOYEE_PUBLIC_FIELDS = 'employeeId firstName lastName';

async function loadPublicUser(id: string) {
  const user = await User.findById(id).populate('employee', EMPLOYEE_PUBLIC_FIELDS).lean();
  return publicUser(user);
}

router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password } = bodyOf<LoginInput>(req);

  const user = await User.findOne({ email: email.trim().toLowerCase() })
    .select('+passwordHash +tokenVersion')
    .populate('employee', EMPLOYEE_PUBLIC_FIELDS)
    .lean();

  const passwordOk = user ? await bcrypt.compare(password, user.passwordHash ?? '') : false;

  if (!user || !passwordOk) {
    throw unauthorized('Email or password is incorrect.', 'INVALID_CREDENTIALS');
  }
  if (!user.isActive) {
    throw unauthorized('Your account is disabled. Contact an administrator.', 'ACCOUNT_DISABLED');
  }

  const token = signAuthToken(user);
  setAuthCookie(res, token);

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  sendData(res, { user: publicUser(user) });
});

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  sendData(res, { message: 'Signed out.' });
});

router.get('/me', authenticate, async (req, res) => {
  const user = await loadPublicUser(req.user!.id);
  if (!user) throw unauthorized('Your session is no longer valid. Sign in again.', 'INVALID_SESSION');
  sendData(res, { user });
});

router.patch('/profile', authenticate, validate(updateOwnProfileSchema), async (req, res) => {
  const { name, email } = bodyOf<UpdateOwnProfileInput>(req);
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail, _id: { $ne: req.user!.id } }).lean();
  if (existing) {
    throw conflict('That email address is already in use.', 'EMAIL_TAKEN', { fields: ['email'] });
  }

  await User.updateOne({ _id: req.user!.id }, { $set: { name: name.trim(), email: normalizedEmail } });
  await recordAudit({
    actor: req.user,
    action: 'user.update_profile',
    entityType: 'user',
    entityId: req.user!.id,
    summary: `${req.user!.name} updated their account profile`,
  });

  sendData(res, { user: await loadPublicUser(req.user!.id) });
});

router.post('/change-password', authenticate, validate(changePasswordSchema), async (req, res) => {
  const { currentPassword, newPassword } = bodyOf<ChangePasswordInput>(req);

  const user = await User.findById(req.user!.id).select('+passwordHash +tokenVersion').lean();
  if (!user) throw unauthorized('Your session is no longer valid. Sign in again.', 'INVALID_SESSION');

  const ok = await bcrypt.compare(currentPassword, user.passwordHash ?? '');
  if (!ok) {
    throw new ApiError(400, 'INVALID_PASSWORD', 'Your current password is incorrect.', {
      fields: ['currentPassword'],
    });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const nextVersion = (user.tokenVersion ?? 0) + 1;
  await User.updateOne({ _id: user._id }, { $set: { passwordHash }, $inc: { tokenVersion: 1 } });

  // Keep this session signed in with a fresh token; other sessions are now invalid.
  setAuthCookie(res, signAuthToken({ _id: user._id, tokenVersion: nextVersion }));

  await recordAudit({
    actor: req.user,
    action: 'auth.change_password',
    entityType: 'user',
    entityId: req.user!.id,
    summary: `${req.user!.name} changed their password`,
  });

  sendData(res, { message: 'Password updated. Other sessions have been signed out.' });
});

export default router;
