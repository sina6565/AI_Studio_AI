import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { GoogleAuthError, googleClientIds, isGoogleAuthEnabled, usernameFromIdentity, verifyGoogleIdToken } from '../../auth/google';
import { User } from '../../database/models';
import { AuthenticatedRequest, authenticateToken, generateToken } from '../middleware/auth';
import { AppError } from '../../types/errors';
import { validateWithSchema, schemas } from '../../utils/validation';
import config from '../../config';

const router = Router();
const publicUser = (user: any) => ({ id: user._id.toString(), email: user.email, username: user.username, role: user.role, preferences: user.preferences });

interface RegisterInput { email: string; username: string; password: string; }
interface LoginInput { email: string; password: string; }

router.post('/register', async (req, res, next) => {
  try {
    const { email, username, password } = validateWithSchema<RegisterInput>(req.body, schemas.userRegister, 'Invalid registration data');
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ $or: [{ email: normalizedEmail }, { username: username.trim() }] })) {
      throw new AppError('CONFLICT', 'Email or username is already in use', 409);
    }
    const user = await User.create({
      email: normalizedEmail,
      username: username.trim(),
      passwordHash: await bcrypt.hash(password, config.jwt.bcryptRounds),
    });
    res.status(201).json({ success: true, data: { user: publicUser(user), token: generateToken(user._id.toString(), user.email, user.role) } });
  } catch (e) { next(e); }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = validateWithSchema<LoginInput>(req.body, schemas.userLogin, 'Invalid login data');
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new AppError('UNAUTHORIZED', 'Invalid email or password', 401);
    }
    user.lastLoginAt = new Date();
    await user.save();
    res.json({ success: true, data: { user: publicUser(user), token: generateToken(user._id.toString(), user.email, user.role) } });
  } catch (e) { next(e); }
});

/** Which sign-in methods this server offers (the web app shows only what works). */
router.get('/providers', (_req, res) => {
  res.json({
    success: true,
    data: {
      email: true,
      google: isGoogleAuthEnabled() ? { clientId: googleClientIds()[0] } : null,
      // Phone/OTP needs an SMS gateway (none free): not offered yet.
      phone: null,
    },
  });
});

const googleSchema = z.object({ credential: z.string().min(20).max(4096) }).strict();

router.post('/google', async (req, res, next) => {
  try {
    if (!isGoogleAuthEnabled()) throw new AppError('NOT_CONFIGURED', 'Google sign-in is not enabled on this server', 503);
    const { credential } = validateWithSchema<{ credential: string }>(req.body, googleSchema, 'Invalid Google sign-in');
    let identity;
    try {
      identity = await verifyGoogleIdToken(credential);
    } catch (error) {
      if (error instanceof GoogleAuthError) throw new AppError('UNAUTHORIZED', error.message, 401);
      throw error;
    }
    let user: any = await User.findOne({ $or: [{ googleId: identity.sub }, { email: identity.email }] });
    let created = false;
    if (!user) {
      user = await User.create({
        email: identity.email,
        username: usernameFromIdentity(identity, crypto.randomBytes(3).toString('hex')),
        // Google users have no password; this random hash can never be guessed.
        passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), config.jwt.bcryptRounds),
        googleId: identity.sub,
        isEmailVerified: true,
      });
      created = true;
    } else if (!user.googleId) {
      // Same verified email: link the Google account to the existing user.
      user.googleId = identity.sub;
    } else if (user.googleId !== identity.sub) {
      throw new AppError('CONFLICT', 'This email is linked to a different Google account', 409);
    }
    user.lastLoginAt = new Date();
    await user.save();
    res.status(created ? 201 : 200).json({ success: true, data: { user: publicUser(user), token: generateToken(user._id.toString(), user.email, user.role), created } });
  } catch (e) { next(e); }
});

router.post('/logout', authenticateToken, (_req, res) => res.json({ success: true, data: { loggedOut: true } }));

router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await User.findById(req.user!.userId);
    if (!user) throw new AppError('NOT_FOUND', 'User not found', 404);
    res.json({ success: true, data: publicUser(user) });
  } catch (e) { next(e); }
});

export default router;
