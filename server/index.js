import dotenv from 'dotenv';

dotenv.config({ path: 'server/.env' });

import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import crypto from 'crypto';

import watchlistRoutes from './routes/watchlists.js';
import sheetRoutes from './routes/sheets.js';
import optionRoutes from './routes/options.js';
import fyersRoutes, { completeFyersLogin } from './routes/fyers.js';
import { UserData } from './models/userData.js';
import { SharedSnapshot } from './models/share.js';
import { AccountShare } from './models/accountShare.js';

const app = express();

app.set('trust proxy', 1);

app.use(helmet());

const configuredClientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);

// Capacitor Android serves the bundled app from https://localhost.
// Keep the configured website origins and explicitly allow the native WebView origin.
const allowedClientOrigins = new Set([
  ...configuredClientOrigins,
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'https://keeprecordinoneplace.in',
  'https://www.keeprecordinoneplace.in',
  'http://keeprecordinoneplace.in',
  'http://www.keeprecordinoneplace.in'
]);

app.use(cors({
  origin(origin, callback) {
    // Native/server-to-server requests may not send an Origin header.
    if (!origin || allowedClientOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin not allowed by RECORD API CORS policy'));
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '16mb' }));

app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 250
}));

const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false
});

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  accountNumber: { type: String, unique: true, index: true },
  avatarDataUrl: { type: String, default: '', maxlength: 1200000 },
  passwordHash: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

userSchema.pre('validate', async function () {
  if (!this.accountNumber) {
    let candidate;

    do {
      candidate = `REC-${crypto.randomInt(100000, 999999)}`;
    } while (await mongoose.model('User').exists({ accountNumber: candidate }));

    this.accountNumber = candidate;
  }
});

const User = mongoose.model('User', userSchema);

const otpSchema = new mongoose.Schema({
  email: String,
  purpose: String,
  codeHash: String,
  payload: Object,
  expiresAt: Date,
  createdAt: { type: Date, default: Date.now }
});

otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const OTP = mongoose.model('OTP', otpSchema);

function mailer() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error('SMTP is not configured. Fill SMTP settings in server/.env.');
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE) === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

async function sendOtp(email, purpose, payload = {}) {
  const code = String(crypto.randomInt(100000, 1000000));

  await OTP.deleteMany({ email, purpose });

  await OTP.create({
    email,
    purpose,
    codeHash: await bcrypt.hash(code, 10),
    payload,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000)
  });

  await mailer().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: email,
    subject: 'RECORD verification code',
    text: `Your RECORD verification code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px"><h2>RECORD</h2><p>Your verification code is:</p><div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:18px;background:#f3f4f6;border-radius:12px">${code}</div><p>This code expires in 10 minutes. Never share it with anyone.</p></div>`
  });
}

function tokenFor(user) {
  return jwt.sign(
    { sub: user._id.toString() },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

async function requireAuth(req, res, next) {
  try {
    const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const decoded = jwt.verify(raw, process.env.JWT_SECRET);

    req.user = await User.findById(decoded.sub);

    if (!req.user) {
      return res.status(401).json({ error: 'Account not found' });
    }

    if (!req.user.accountNumber) {
      let candidate;

      do {
        candidate = `REC-${crypto.randomInt(100000, 999999)}`;
      } while (await User.exists({ accountNumber: candidate }));

      req.user.accountNumber = candidate;
      await req.user.save();
    }

    next();
  } catch {
    return res.status(401).json({ error: 'Please sign in again' });
  }
}

const validEmail = email => /^\S+@\S+\.\S+$/.test(String(email || ''));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'RECORD API' });
});

app.post('/api/auth/signup/request-otp', authLimit, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const clean = String(email || '').trim().toLowerCase();

    if (!name?.trim() || !validEmail(clean) || String(password || '').length < 8) {
      return res.status(400).json({
        error: 'Enter your name, a valid email and a password of at least 8 characters.'
      });
    }

    if (await User.exists({ email: clean })) {
      return res.status(409).json({
        error: 'An account with this email already exists.'
      });
    }

    await sendOtp(clean, 'signup', {
      name: name.trim(),
      passwordHash: await bcrypt.hash(password, 12)
    });

    res.json({ message: 'Verification code sent to your email.' });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Could not send email OTP' });
  }
});

app.post('/api/auth/signup/verify', authLimit, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const code = String(req.body.code || '');

    const otp = await OTP.findOne({
      email,
      purpose: 'signup',
      expiresAt: { $gt: new Date() }
    }).sort({ createdAt: -1 });

    if (!otp || !(await bcrypt.compare(code, otp.codeHash))) {
      return res.status(400).json({
        error: 'Invalid or expired verification code.'
      });
    }

    if (await User.exists({ email })) {
      return res.status(409).json({
        error: 'Account already exists. Please log in.'
      });
    }

    const user = await User.create({
      name: otp.payload.name,
      email,
      passwordHash: otp.payload.passwordHash
    });

    await OTP.deleteMany({ email, purpose: 'signup' });

    res.json({
      token: tokenFor(user),
      user: {
        name: user.name,
        email: user.email,
        avatarDataUrl: user.avatarDataUrl || '',
        accountNumber: user.accountNumber
      }
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not create account' });
  }
});

app.post('/api/auth/login', authLimit, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const user = await User.findOne({ email });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({
        error: 'Incorrect email or password.'
      });
    }

    res.json({
      token: tokenFor(user),
      user: {
        name: user.name,
        email: user.email,
        avatarDataUrl: user.avatarDataUrl || '',
        accountNumber: user.accountNumber
      }
    });
  } catch (e) {
    res.status(500).json({ error: 'Could not log in' });
  }
});

app.post('/api/auth/password/request-otp', authLimit, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({
        error: 'No account found for this email.'
      });
    }

    await sendOtp(email, 'reset');

    res.json({ message: 'Password reset code sent.' });
  } catch (e) {
    res.status(500).json({
      error: e.message || 'Could not send reset code'
    });
  }
});

app.post('/api/auth/password/reset', authLimit, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const code = String(req.body.code || '');
    const password = String(req.body.password || '');

    if (password.length < 8) {
      return res.status(400).json({
        error: 'New password must be at least 8 characters.'
      });
    }

    const otp = await OTP.findOne({
      email,
      purpose: 'reset',
      expiresAt: { $gt: new Date() }
    }).sort({ createdAt: -1 });

    if (!otp || !(await bcrypt.compare(code, otp.codeHash))) {
      return res.status(400).json({
        error: 'Invalid or expired verification code.'
      });
    }

    await User.updateOne(
      { email },
      { $set: { passwordHash: await bcrypt.hash(password, 12) } }
    );

    await OTP.deleteMany({ email, purpose: 'reset' });

    res.json({ message: 'Password updated. You can now log in.' });
  } catch {
    res.status(500).json({ error: 'Could not reset password' });
  }
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({
    user: {
      name: req.user.name,
      email: req.user.email,
      avatarDataUrl: req.user.avatarDataUrl || '',
      accountNumber: req.user.accountNumber
    }
  });
});

app.patch('/api/me', requireAuth, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const avatar = req.body.avatarDataUrl;
  if (!name || name.length > 80) return res.status(400).json({ error: 'Enter a name with up to 80 characters.' });
  if (avatar !== undefined && avatar !== null && avatar !== ''
    && (typeof avatar !== 'string' || avatar.length > 1200000 || !/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(avatar))) {
    return res.status(400).json({ error: 'Choose a valid profile image smaller than 1 MB.' });
  }
  req.user.name = name;
  if (avatar !== undefined) req.user.avatarDataUrl = avatar || '';
  try {
    await req.user.save();
    res.json({ user: { name: req.user.name, email: req.user.email, avatarDataUrl: req.user.avatarDataUrl || '', accountNumber: req.user.accountNumber } });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Could not update your profile.' });
  }
});

app.post('/api/me/password', requireAuth, async (req, res) => {
  const currentPassword = String(req.body.currentPassword || '');
  const newPassword = String(req.body.newPassword || '');
  if (newPassword.length < 8) return res.status(400).json({ error: 'Your new password must contain at least 8 characters.' });
  if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) return res.status(400).json({ error: 'Your current password is incorrect.' });
  if (await bcrypt.compare(newPassword, req.user.passwordHash)) return res.status(400).json({ error: 'Choose a password different from your current one.' });
  try {
    req.user.passwordHash = await bcrypt.hash(newPassword, 12);
    await req.user.save();
    res.json({ message: 'Password updated successfully.' });
  } catch (error) {
    res.status(500).json({ error: 'Could not update your password.' });
  }
});

app.post('/api/lot-sizes/parse-pdf', requireAuth, async (req, res) => {
  try {
    const base64 = String(req.body?.base64 || '');
    if (!base64 || base64.length > 11_200_000) return res.status(400).json({ error: 'Choose a PDF smaller than 8 MB.' });
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.subarray(0, 4).toString() !== '%PDF') return res.status(400).json({ error: 'The uploaded file is not a valid PDF.' });
    const pdfParse = (await import('pdf-parse')).default;
    const parsed = await pdfParse(bytes);
    const text = String(parsed.text || '').slice(0, 1_000_000);
    if (!text.trim()) return res.status(422).json({ error: 'This PDF has no selectable text. Enter the lot sizes manually.' });
    res.json({ text });
  } catch (error) {
    res.status(422).json({ error: error.message || 'Could not extract text from this PDF.' });
  }
});

app.get('/api/fyers/callback', completeFyersLogin);
app.use('/api/fyers', requireAuth, fyersRoutes);

app.get('/api/data', requireAuth, async (req, res) => {
  const row = await UserData.findOne({ userId: req.user._id });

  res.json({
    data: row?.data || {
      watchlists: [],
      trades: [],
      strategies: ['Breakout', 'Pullback', 'Reversal', 'Support / Resistance', 'Other'],
      journal: [],
      profile: {
        name: req.user.name,
        email: req.user.email
      }
    }
  });
});

app.put('/api/data', requireAuth, async (req, res) => {
  const data = req.body?.data;

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return res.status(400).json({ error: 'Invalid data payload' });
  }

  delete data.userId;
  delete data._id;

  data.profile = {
    ...(data.profile || {}),
    name: req.user.name,
    email: req.user.email
  };

  await UserData.findOneAndUpdate(
    { userId: req.user._id },
    { $set: { data, updatedAt: new Date() } },
    { upsert: true, new: true, runValidators: true }
  );

  res.json({ ok: true });
});

// Account-to-account sharing
app.post('/api/account-shares', requireAuth, async (req, res) => {
  try {
    const recipientNumber = String(req.body.recipientAccountNumber || '').trim().toUpperCase();
    const scope = req.body.scope || 'day';
    const recipient = await User.findOne({ accountNumber: recipientNumber });

    if (!recipient) {
      return res.status(404).json({
        error: 'No RECORD account found for that account number.'
      });
    }

    if (String(recipient._id) === String(req.user._id)) {
      return res.status(400).json({
        error: 'You cannot share with your own account.'
      });
    }

    let from = String(req.body.startDate || '');
    let to = String(req.body.endDate || '');
    let title = String(req.body.title || 'Shared trading records').slice(0, 160);

    if (scope === 'watchlist') {
      const { Watchlist, WatchlistItem } = await import('./models/watchlist.js');

      const list = await Watchlist.findOne({
        _id: req.body.watchlistId,
        userId: req.user._id
      }).lean();

      if (!list) {
        return res.status(404).json({ error: 'Watchlist not found.' });
      }

      from = to = list.tradingDate;
      title = list.name;

      const rows = await WatchlistItem.find({
        userId: req.user._id,
        watchlistId: list._id
      }).lean();

      const snapshot = rows.map(x => ({
        symbol: x.symbol,
        stockName: x.stockName,
        date: from,
        day: list.day,
        tradingType: list.tradingType,
        entry: x.entry ?? '',
        stopLoss: x.stopLoss ?? '',
        target: x.target ?? '',
        quantity: x.quantity ?? '',
        outcome: x.outcome || 'Pending',
        summary: `${x.outcome || 'Pending'} · ${list.tradingType}`
      }));

      const doc = await AccountShare.create({
        senderId: req.user._id,
        recipientId: recipient._id,
        senderAccountNumber: req.user.accountNumber,
        recipientAccountNumber: recipient.accountNumber,
        title,
        scope,
        startDate: from,
        endDate: to,
        snapshot
      });

      return res.status(201).json({
        share: doc,
        recipient: {
          name: recipient.name,
          accountNumber: recipient.accountNumber
        }
      });
    }

    if (
      !['day', 'week', 'month'].includes(scope) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
      from > to
    ) {
      return res.status(400).json({
        error: 'Choose a valid date range.'
      });
    }

    const span = (
      Date.parse(`${to}T00:00:00Z`) -
      Date.parse(`${from}T00:00:00Z`)
    ) / 86400000;

    if (span > 31) {
      return res.status(400).json({
        error: 'A share can cover at most 32 days.'
      });
    }

    const { Watchlist, WatchlistItem } = await import('./models/watchlist.js');

    const lists = await Watchlist.find({
      userId: req.user._id,
      tradingDate: { $gte: from, $lte: to }
    }).sort({ tradingDate: 1 }).lean();

    const ids = lists.map(x => x._id);

    const rows = await WatchlistItem.find({
      userId: req.user._id,
      watchlistId: { $in: ids }
    }).sort({ createdAt: 1 }).lean();

    const map = new Map(lists.map(x => [String(x._id), x]));

    const snapshot = rows.map(x => {
      const list = map.get(String(x.watchlistId));

      return {
        symbol: x.symbol,
        stockName: x.stockName,
        date: list?.tradingDate,
        day: list?.day,
        tradingType: list?.tradingType,
        entry: x.entry ?? '',
        stopLoss: x.stopLoss ?? '',
        target: x.target ?? '',
        quantity: x.quantity ?? '',
        outcome: x.outcome || 'Pending',
        summary: `${x.outcome || 'Pending'} · ${list?.tradingType || ''}`
      };
    });

    const doc = await AccountShare.create({
      senderId: req.user._id,
      recipientId: recipient._id,
      senderAccountNumber: req.user.accountNumber,
      recipientAccountNumber: recipient.accountNumber,
      title,
      scope,
      startDate: from,
      endDate: to,
      snapshot
    });

    res.status(201).json({
      share: doc,
      recipient: {
        name: recipient.name,
        accountNumber: recipient.accountNumber
      }
    });
  } catch (e) {
    res.status(500).json({
      error: e.message || 'Could not share records.'
    });
  }
});

app.get('/api/account-shares/sent', requireAuth, async (req, res) => {
  const shares = await AccountShare.find({
    senderId: req.user._id
  }).sort({ createdAt: -1 }).lean();

  res.json({ shares });
});

app.get('/api/account-shares/received', requireAuth, async (req, res) => {
  const shares = await AccountShare.find({
    recipientId: req.user._id
  }).sort({ createdAt: -1 }).lean();

  res.json({ shares });
});

app.delete('/api/account-shares/:id', requireAuth, async (req, res) => {
  const result = await AccountShare.deleteOne({
    _id: req.params.id,
    senderId: req.user._id
  });

  if (!result.deletedCount) {
    return res.status(404).json({ error: 'Sent share not found.' });
  }

  res.json({ ok: true });
});

// Public read-only share page
app.get('/api/shared/:token', async (req, res) => {
  try {
    const share = await SharedSnapshot.findOne({
      token: req.params.token,
      $or: [
        { expiresAt: null },
        { expiresAt: { $gt: new Date() } }
      ]
    }).lean();

    if (!share) {
      return res.status(404).send('This RECORD share link is invalid or has expired.');
    }

    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));

    const rows = (share.snapshot || []).map(row => `
      <tr>
        <td>${esc(row.symbol)}</td>
        <td>${esc(row.stockName)}</td>
        <td>${esc(row.date)}</td>
        <td>${esc(row.day)}</td>
        <td>${esc(row.tradingType)}</td>
        <td>${esc(row.entry)}</td>
        <td>${esc(row.stopLoss)}</td>
        <td>${esc(row.target)}</td>
        <td>${esc(row.quantity)}</td>
        <td>${esc(row.outcome || 'Pending')}</td>
        <td>${esc(row.summary || '')}</td>
      </tr>
    `).join('');

    res.type('html').send(`<!doctype html>
      <html>
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${esc(share.title)} · RECORD</title>
      <style>
        body{margin:0;background:#0b1220;color:#e8eef9;font:15px system-ui;padding:24px}
        main{max-width:1100px;margin:auto}h1{font-size:clamp(24px,4vw,36px)}
        p{color:#9eabc0}.table{overflow:auto;background:#121d30;border:1px solid #26364f;border-radius:14px}
        table{width:100%;border-collapse:collapse;min-width:680px}
        td,th{text-align:left;padding:13px;border-bottom:1px solid #26364f}
        th{color:#9eabc0}a{color:#8cb8ff}
      </style>
      <main>
        <small>READ-ONLY SHARED RECORD</small>
        <h1>${esc(share.title)}</h1>
        <p>${esc(share.startDate)} to ${esc(share.endDate)} · Shared from RECORD. This is a read-only snapshot.</p>
        <div class="table">
          <table>
            <thead>
              <tr>
                <th>Symbol</th><th>Stock</th><th>Date</th><th>Day</th>
                <th>Type</th><th>Entry</th><th>Stop loss</th><th>Target</th>
                <th>Qty</th><th>Result</th><th>Summary</th>
              </tr>
            </thead>
            <tbody>
              ${rows || '<tr><td colspan="11">No records in this period.</td></tr>'}
            </tbody>
          </table>
        </div>
      </main>
      </html>`);
  } catch (e) {
    console.error('SHARED PAGE ERROR:', e);
    res.status(500).send('Unable to open this RECORD share.');
  }
});

app.use('/api', requireAuth, watchlistRoutes, sheetRoutes, optionRoutes);

// GROK AI CHAT
app.post('/api/ai/chat', requireAuth, async (req, res) => {
  try {
    if (!process.env.GROK_API_KEY) {
      return res.status(503).json({
        error: 'Grok is not configured. Add GROK_API_KEY in server/.env.'
      });
    }

    const messages = Array.isArray(req.body.messages)
      ? req.body.messages.slice(-12)
      : [];

    const grokUrl = process.env.GROK_BASE_URL ||
      'https://api.x.ai/v1/chat/completions';

    const grokModel = process.env.GROK_MODEL || 'grok-3-mini';

    const response = await fetch(grokUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GROK_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: grokModel,
        messages: [
          {
            role: 'system',
            content: 'You are RECORD AI, an educational trading journal assistant. Help users review their own logged plans and trades, calculate and explain risk, identify process patterns, and discuss general market concepts. Do not promise returns or give certainty. Do not place trades. Clearly distinguish facts from assumptions. This is educational information, not personalized financial advice.'
          },
          ...messages
        ]
      })
    });

    const responseText = await response.text();

    let body;

    try {
      body = responseText ? JSON.parse(responseText) : {};
    } catch {
      body = { raw: responseText };
    }

    if (!response.ok) {
      console.error('GROK ERROR:', {
        status: response.status,
        statusText: response.statusText,
        url: grokUrl,
        model: grokModel,
        response: body
      });

      return res.status(502).json({
        error: body?.error?.message ||
          body?.message ||
          `Grok API returned HTTP ${response.status}`
      });
    }

    const reply = body?.choices?.[0]?.message?.content;

    if (!reply) {
      console.error('GROK EMPTY RESPONSE:', {
        url: grokUrl,
        model: grokModel,
        response: body
      });

      return res.status(502).json({
        error: 'Grok returned an empty response.'
      });
    }

    res.json({ reply });

  } catch (e) {
    console.error('GROK SERVER ERROR:', e);

    res.status(502).json({
      error: e.message || 'AI service unavailable'
    });
  }
});

const port = Number(process.env.PORT || 4000);

if (!process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET is required in server/.env');
}

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI is required in server/.env');
}

await mongoose.connect(process.env.MONGODB_URI);

app.listen(port, () => {
  console.log(`RECORD API running on port ${port}`);
});
