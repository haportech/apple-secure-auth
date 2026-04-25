# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Running the Application
The project consists of two separate servers that should be run in parallel:

- **User-Facing Site**: `node server.js` (Runs on port 4000 by default)
- **Admin Panel**: `node admin_server.js` (Runs on port 5555)

### Dependency Management
- Install all dependencies: `npm install`

## Architecture & Structure

### High-Level Overview
A full-stack authentication system with a separated administrative interface. It uses a "Shared Database" pattern where both the user server and the admin server interact with the same SQLite database.

### Core Components
- **Database (`database.js`, `database.db`)**: Centralized SQLite connection. Manages the `users` table (username, password, displayName, bio, resetToken, resetTokenExpires).
- **User Server (`server.js`)**:
    - Handles authentication, session management via `express-session`, and profile updates.
    - Implements `isAuthenticated` middleware for protected routes.
    - Provides an API for the frontend to fetch/update profile data.
- **Admin Server (`admin_server.js`)**:
    - Restricted to `localhost`/`127.0.0.1` via IP-filtering middleware.
    - Provides CRUD operations for user management.
- **Frontends**:
    - `/public`: User-facing static site (HTML/CSS/JS) with an "Apple-inspired" design.
    - `/public_admin`: Admin-facing static site with a matching design.

### Security Implementation
- **Passwords**: Hashed using `bcrypt`.
- **Input Validation**: Handled via `express-validator` on the server.
- **Session Security**: Managed via `express-session` with configurable `maxAge` for "Remember Me" functionality.
- **Admin Isolation**: Enforced via port separation and IP-based access control.
