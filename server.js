const express = require('express');
const session = require('express-session');
const path = require('path');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const db = require('./database');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: process.env.SESSION_SECRET || 'fallback-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }
}));

// Auth Middleware: The "Security Guard"
const isAuthenticated = (req, res, next) => {
    if (req.session.user) {
        return next(); // User is logged in, proceed to the next function
    }
    // User is not logged in
    if (req.path.startsWith('/api/')) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    res.redirect('/');
};

// Device Detector Helper
const getDeviceType = (ua) => {
    if (!ua) return 'Unknown';
    if (/android/i.test(ua)) return 'Android';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    if (/Windows/i.test(ua)) return 'Windows PC';
    if (/Macintosh/i.test(ua)) return 'Mac';
    if (/Linux/i.test(ua)) return 'Linux';
    return 'Other';
};

// --- ROUTES ---

// Route: Login Page
app.get('/', (req, res) => {
    if (req.session.user) {
        return res.redirect('/dashboard');
    }
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Route: Handle Registration
app.post('/register', [
    body('username').trim().notEmpty().withMessage('Username is required').isLength({ min: 3, max: 32 }).withMessage('Username must be 3-32 characters'),
    body('password').notEmpty().withMessage('Password is required').isLength({ min: 6, max: 128 }).withMessage('Password must be at least 6 characters')
], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        const msg = encodeURIComponent(errors.array()[0].msg);
        return res.redirect(`/register.html?error=${msg}`);
    }

    const { username, password } = req.body;

    try {
        const existingUser = db.prepare('SELECT username FROM users WHERE username = ?').get(username);
        if (existingUser) {
            return res.redirect(`/register.html?error=${encodeURIComponent('Username already exists')}`);
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        db.prepare('INSERT INTO users (username, password, displayName, bio) VALUES (?, ?, ?, ?)')
          .run(username, hashedPassword, username, 'No bio yet.');

        console.log(`New user registered in DB: ${username}`);
        res.redirect('/?registration=success');
    } catch (err) {
        console.error('Registration error:', err);
        res.redirect('/register.html?error=Internal Server Error');
    }
});

// Route: Handle Forgot Password
app.post('/forgot-password', async (req, res) => {
    const { username } = req.body;
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

    if (!user) {
        return res.redirect('/forgot-password.html?error=User not found');
    }

    const token = crypto.randomBytes(20).toString('hex');
    const expires = Date.now() + 3600000; // 1 hour from now

    db.prepare('UPDATE users SET resetToken = ?, resetTokenExpires = ? WHERE username = ?')
      .run(token, expires, username);

    const resetLink = `http://localhost:${PORT}/reset-password.html?token=${token}`;
    console.log(`\n--- EMAIL SIMULATION ---`);
    console.log(`To: ${username}@example.com`);
    console.log(`Subject: Password Reset`);
    console.log(`Body: Click here to reset your password: ${resetLink}`);
    console.log(`------------------------\n`);

    res.redirect('/forgot-password.html?error=Link sent to your email (check terminal!)');
});

// Route: Handle Reset Password
app.post('/reset-password', async (req, res) => {
    const { token, password, confirmPassword } = req.body;

    if (password !== confirmPassword) {
        return res.redirect('/reset-password.html?error=Passwords do not match');
    }

    const user = db.prepare('SELECT * FROM users WHERE resetToken = ? AND resetTokenExpires > ?').get(token, Date.now());

    if (!user) {
        return res.redirect('/reset-password.html?error=Invalid or expired token');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    db.prepare('UPDATE users SET password = ?, resetToken = NULL, resetTokenExpires = NULL WHERE username = ?')
      .run(hashedPassword, user.username);

    console.log(`Password reset successfully in DB for user: ${user.username}`);
    res.redirect('/?reset=success');
});

// Route: Handle Login
app.post('/login', [
    body('username').trim().notEmpty().withMessage('Username is required'),
    body('password').notEmpty().withMessage('Password is required')
], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.redirect('/?error=1');
    }

    const { username, password } = req.body;
    console.log(`Login attempt for: ${username}`);

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

    if (user) {
        console.log(`User found. Comparing passwords...`);
        const match = await bcrypt.compare(password, user.password);
        console.log(`Bcrypt match result: ${match}`);

        if (match) {
            req.session.user = { username: user.username };
            if (req.body.remember) {
                req.session.cookie.maxAge = 30 * 24 * 60 * 60 * 1000;
            }
            res.redirect('/dashboard');
        } else {
            res.redirect('/?error=1');
        }
    } else {
        console.log(`User not found.`);
        res.redirect('/?error=1');
    }
});

// Route: Dashboard (Protected)
app.get('/dashboard', isAuthenticated, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

// Route: Verify Reset Token
app.get('/api/verify-token', (req, res) => {
    const { token } = req.query;
    const user = db.prepare('SELECT username FROM users WHERE resetToken = ? AND resetTokenExpires > ?').get(token, Date.now());

    if (user) {
        res.json({ valid: true });
    } else {
        res.status(400).json({ valid: false });
    }
});

// Route: Device Type API
app.get('/api/device', (req, res) => {
    const ua = req.headers['user-agent'];
    const device = getDeviceType(ua);
    res.json({ device });
});

// Route: Profile Data API (Protected)
app.get('/api/profile', isAuthenticated, (req, res) => {
    const user = db.prepare('SELECT displayName, bio FROM users WHERE username = ?').get(req.session.user.username);
    res.json({
        displayName: user.displayName,
        bio: user.bio
    });
});

// Route: Update Profile (Protected)
app.post('/update-profile', isAuthenticated, (req, res) => {
    const { displayName, bio } = req.body;
    db.prepare('UPDATE users SET displayName = ?, bio = ? WHERE username = ?')
      .run(displayName, bio, req.session.user.username);

    console.log(`Profile updated in DB for: ${req.session.user.username}`);
    res.redirect('/profile.html?success=1');
});

// Route: Handle Logout
app.all('/logout', (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).send('Could not log out');
        }
        res.redirect('/');
    });
});

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
