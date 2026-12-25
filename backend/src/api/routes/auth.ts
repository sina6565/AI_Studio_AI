import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { GoogleAuthError, googleClientIds, isGoogleAuthEnabled, usernameFromIdentity, verifyGoogleIdToken } from '../../auth/google';
import { PhoneAuthError, isPhoneAuthEnabled, phoneAuthMode, phonePlaceholderEmail, startPhoneOtp, verifyPhoneOtp } from '../../auth/phone';
import { Content, Job, Project, User } from '../../database/models';
import { AuthenticatedRequest, authenticateToken, generateToken } from '../middleware/auth';
import { AppError } from '../../types/errors';
import { validateWithSchema, schemas } from '../../utils/validation';
import config from '../../config';
import { termsAcceptance } from '../../legal/terms';
import { loginGuard } from '../../auth/loginThrottle';

const router = Router();
const publicUser = (user: any) => ({ id: user._id.toString(), email: user.email, username: user.username, role: user.role, preferences: user.preferences });

interface RegisterInput { email: string; username: string; password: string; }
// Compared against when the email is unknown so a missing account costs the same
// bcrypt work as a wrong password (no account-existence timing oracle on /login).
let dummyHash: string | null = null;
const getDummyHash = async (): Promise<string> => {
  if (!dummyHash) dummyHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), config.jwt.bcryptRounds);
  return dummyHash;
};

interface LoginInput { email: string; password: string; }

router.post('/register', async (req, res, next) => {
  try {
    const { email, username, password } = validateWithSchema<RegisterInput>(req.body, schemas.userRegister, 'Invalid registration data');
    // Sign-up needs the ticked "I have read and agree to the Terms of Use and Privacy Policy" box.
    if (req.body?.acceptTerms !== true) {
      throw new AppError('TERMS_REQUIRED', 'Please accept the Terms of Use and Privacy Policy to create an account', 400);
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ $or: [{ email: normalizedEmail }, { username: username.trim() }] })) {
      throw new AppError('CONFLICT', 'Email or username is already in use', 409);
    }
    const user = await User.create({
      email: normalizedEmail,
      username: username.trim(),
      passwordHash: await bcrypt.hash(password, config.jwt.bcryptRounds),
      ...termsAcceptance(),
    });
    res.status(201).json({ success: true, data: { user: publicUser(user), token: generateToken(user._id.toString(), user.email, user.role) } });
  } catch (e) { next(e); }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = validateWithSchema<LoginInput>(req.body, schemas.userLogin, 'Invalid login data');
    const key = email.trim().toLowerCase();
    const wait = await loginGuard.retryAfterSeconds(key);
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      throw new AppError('RATE_LIMITED', 'Too many failed sign-in attempts for this account. Please try again later.', 429);
    }
    const user = await User.findOne({ email: key });
    const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : await getDummyHash());
    if (!user || !passwordOk) {
      await loginGuard.recordFailure(key);
      throw new AppError('UNAUTHORIZED', 'Invalid email or password', 401);
    }
    await loginGuard.recordSuccess(key);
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
      // Phone/OTP: off unless PHONE_AUTH_ENABLED=true; "live" with OTPy (OTPY_API_KEY), else "test".
      phone: isPhoneAuthEnabled() ? { mode: phoneAuthMode() } : null,
    },
  });
});

const googleSchema = z.object({ credential: z.string().min(20).max(4096), acceptTerms: z.boolean().optional() }).strict();

router.post('/google', async (req, res, next) => {
  try {
    if (!isGoogleAuthEnabled()) throw new AppError('NOT_CONFIGURED', 'Google sign-in is not enabled on this server', 503);
    const { credential, acceptTerms } = validateWithSchema<{ credential: string; acceptTerms?: boolean }>(req.body, googleSchema, 'Invalid Google sign-in');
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
      // A new account (sign-up) needs the Terms/Privacy box ticked; returning users do not.
      if (acceptTerms !== true) {
        throw new AppError('TERMS_REQUIRED', 'Please accept the Terms of Use and Privacy Policy to create an account', 400);
      }
      user = await User.create({
        email: identity.email,
        username: usernameFromIdentity(identity, crypto.randomBytes(3).toString('hex')),
        // Google users have no password; this random hash can never be guessed.
        passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), config.jwt.bcryptRounds),
        googleId: identity.sub,
        isEmailVerified: true,
        ...termsAcceptance(),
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

const phoneStartSchema = z.object({ phone: z.string().min(6).max(32), acceptTerms: z.literal(true) }).strict();
const phoneVerifySchema = z.object({ phone: z.string().min(6).max(32), code: z.string().min(4).max(12), acceptTerms: z.literal(true) }).strict();

const PHONE_STATUS: Record<PhoneAuthError['code'], number> = {
  INVALID_PHONE: 400, UNSUPPORTED_PHONE: 400, TOO_SOON: 429, RATE_LIMITED: 429, DAILY_LIMIT: 429,
  NO_CODE: 400, EXPIRED: 410, WRONG_CODE: 401, LOCKED: 429, NOT_CONFIGURED: 503, SMS_UNAVAILABLE: 503,
};
const phoneError = (error: unknown) => (error instanceof PhoneAuthError
  ? new AppError(error.code, error.message, PHONE_STATUS[error.code], error.retryAfterMs ? { retryAfterMs: error.retryAfterMs } : undefined)
  : error);

/** Phone sign-up / sign-in, step 1: send a one-time code (test mode returns it as devCode). */
router.post('/phone/start', async (req, res, next) => {
  try {
    if (!isPhoneAuthEnabled()) throw new AppError('NOT_CONFIGURED', 'Phone sign-in is not enabled on this server', 503);
    const { phone } = validateWithSchema<{ phone: string; acceptTerms: true }>(req.body, phoneStartSchema, 'Enter your mobile number and accept the Privacy Policy and Terms');
    const sent = await startPhoneOtp(phone, Date.now(), { ip: req.ip }).catch((e) => { throw phoneError(e); });
    res.json({ success: true, data: { phone: sent.phone, expiresInSeconds: Math.round(sent.expiresInMs / 1000), mode: phoneAuthMode(), ...(sent.devCode ? { devCode: sent.devCode } : {}) } });
  } catch (e) { next(e); }
});

/** Step 2: check the code; signs in, or creates the account on first use. */
router.post('/phone/verify', async (req, res, next) => {
  try {
    if (!isPhoneAuthEnabled()) throw new AppError('NOT_CONFIGURED', 'Phone sign-in is not enabled on this server', 503);
    const body = validateWithSchema<{ phone: string; code: string; acceptTerms: true }>(req.body, phoneVerifySchema, 'Enter the code and accept the Privacy Policy and Terms');
    let phone: string;
    try {
      phone = await verifyPhoneOtp(body.phone, body.code);
    } catch (e) {
      throw phoneError(e);
    }
    let user: any = await User.findOne({ phone });
    let created = false;
    if (!user) {
      user = await User.create({
        email: phonePlaceholderEmail(phone),
        username: `sina-${phone.slice(-4)}-${crypto.randomBytes(3).toString('hex')}`,
        // Phone users sign in with codes; this random hash can never be guessed.
        passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), config.jwt.bcryptRounds),
        phone,
        isPhoneVerified: true,
        ...termsAcceptance(),
      });
      created = true;
    }
    user.lastLoginAt = new Date();
    await user.save();
    res.status(created ? 201 : 200).json({ success: true, data: { user: { ...publicUser(user), phone }, token: generateToken(user._id.toString(), user.email, user.role), created } });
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

// Account + data deletion (store policy requirement). Password accounts must re-enter
// their password; phone/Google accounts confirm with the literal word DELETE.
router.delete('/account', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = (req.body ?? {}) as { confirm?: unknown; password?: unknown };
    if (body.confirm !== 'DELETE') throw new AppError('INVALID_INPUT', 'Send {"confirm":"DELETE"} to delete the account', 400);
    const user = await User.findById(req.user!.userId);
    if (!user) throw new AppError('NOT_FOUND', 'User not found', 404);
    const passwordless = Boolean((user as any).googleId || (user as any).phone);
    if (!passwordless) {
      const ok = typeof body.password === 'string' && body.password.length <= 128 && await bcrypt.compare(body.password, (user as any).passwordHash);
      if (!ok) throw new AppError('UNAUTHORIZED', 'Password is incorrect', 401);
    }
    const userId = user._id.toString();
    await Promise.all([Job.deleteMany({ userId }), Project.deleteMany({ userId }), Content.deleteMany({ userId })]);
    await User.deleteOne({ _id: user._id });
    res.json({ success: true, data: { deleted: true } });
  } catch (e) { next(e); }
});

export default router;
