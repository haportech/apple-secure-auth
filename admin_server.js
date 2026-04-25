const express = require('express');
const path = require('path');
const bcrypt = require('bcrypt');
const db = require('./database');
require('dotenv').config();

const app = express();
const PORT = 5555;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// IP Restriction Middleware: Only allow localhost/127.0.0.1
const restrictToLocalhost = (req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;
    // Normalize IP (remove IPv6 prefix if present)
    const normalizedIp = ip.replace('::ffff:', '');

    if (normalizedIp === '127.0.0.1' || normalizedIp === '::1' || normalizedIp === 'localhost') {
        next();
    } else {
        console.log(`Blocked unauthorized access attempt from IP: ${ip}`);
        res.status(403).send('<h1>403 Forbidden</h1><p>Access restricted to localhost only.</p>');
    }
};

app.use(restrictToLocalhost);

// Serve admin static files
app.use(express.static(path.join(__dirname, 'public_admin')));

// API: Get all users
app.get('/api/users', (req, res) => {
    const users = db.prepare('SELECT username, displayName, bio FROM users').all();
    res.json(users);
});

// API: Create User
app.post('/api/users', async (req, res) => {
    const { username, password, displayName, bio } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        db.prepare('INSERT INTO users (username, password, displayName, bio) VALUES (?, ?, ?, ?)')
          .run(username, hashedPassword, displayName, bio);
        res.status(201).json({ message: 'User created' });
    } catch (err) {
        res.status(500).json({ error: 'Could not create user' });
    }
});

// API: Update User
app.put('/api/users/:username', async (req, res) => {
    const { username } = req.params;
    const { displayName, bio, password } = req.body;
    try {
        if (password && password.trim() !== '') {
            const hashedPassword = await bcrypt.hash(password, 10);
            db.prepare('UPDATE users SET displayName = ?, bio = ?, password = ? WHERE username = ?')
              .run(displayName, bio, hashedPassword, username);
        } else {
            db.prepare('UPDATE users SET displayName = ?, bio = ? WHERE username = ?')
              .run(displayName, bio, username);
        }
        res.json({ message: 'User updated' });
    } catch (err) {
        res.status(500).json({ error: 'Could not update user' });
    }
});

// API: Delete User
app.delete('/api/users/:username', (req, res) => {
    const { username } = req.params;
    try {
        db.prepare('DELETE FROM users WHERE username = ?').run(username);
        res.json({ message: 'User deleted' });
    } catch (err) {
        res.status(500).json({ error: 'Could not delete user' });
    }
});

app.listen(PORT, () => {
    console.log(`Admin Panel running on http://localhost:${PORT}`);
});
