import express from "express";
import configViewEngine from "./config/viewEngine.js";
import initWebRoute from './route/web.js';
import initAPIRoute from './route/api.js';
import cors from 'cors';
import mysql from "mysql2/promise";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";
import { createSessionMiddleware } from './config/session.js';
import { requireAuthExceptPublic } from './middleware/auth.js';
import { requireTrustedOrigin } from './middleware/origin.js';
import { errorHandler } from './middleware/asyncErrors.js';

const defaultOrigins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "https://languagematchmaker.modlangs.gatech.edu",
    "http://languagematchmaker.modlangs.gatech.edu",
];

function isLocalhostDevOrigin(origin) {
    try {
        const u = new URL(origin);
        const h = u.hostname;
        const local =
            h === "localhost" ||
            h === "127.0.0.1" ||
            h === "::1" ||
            h === "[::1]";
        return local && (u.protocol === "http:" || u.protocol === "https:");
    } catch {
        return false;
    }
}

const __filename_app = fileURLToPath(import.meta.url);
const __dirname_app  = path.dirname(__filename_app);

/**
 * Builds the Express app (middleware + routes). No DB sync, MCP server or listen():
 * those stay in server.js so tests can create the app without side effects.
 * `sessionStore` defaults to the MySQL store; tests pass express-session's MemoryStore.
 */
export function createApp({ sessionStore } = {}) {
    const app = express();

    const extraOrigins = (process.env.CORS_ORIGINS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    const allowedOrigins = [...new Set([...defaultOrigins, ...extraOrigins])];

    const isAllowedOrigin = (origin) =>
        allowedOrigins.includes(origin) ||
        (process.env.NODE_ENV !== "production" && isLocalhostDevOrigin(origin));

    app.use(
        cors({
            credentials: true,
            origin(origin, cb) {
                if (!origin) return cb(null, true);
                return cb(null, isAllowedOrigin(origin));
            },
        })
    );
    // CSRF: writes must come from our own pages (middleware/origin.js).
    app.use(requireTrustedOrigin(isAllowedOrigin));
    app.set("trust proxy", 1);

    //Take data from users
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));
    app.use('/uploads', (req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Cross-Origin-Resource-Policy', 'cross-origin');
      next();
    }, express.static(path.join(__dirname_app, 'uploads')));

    app.get("/api/health", (req, res) => {
        res.json({ ok: true, time: new Date().toISOString() });
    });

    /** MySQL check without loading Sequelize models (avoids Passenger crashes on model load) */
    app.get("/api/db-health", async (req, res) => {
        try {
            const cfg = {
                user: process.env.DB_USER || "root",
                database: process.env.DB_NAME || "languageexchangematchmaker",
            };
            if (process.env.DB_PASSWORD !== undefined) {
                cfg.password = process.env.DB_PASSWORD;
            } else {
                cfg.password = "";
            }
            if (process.env.DB_SOCKET) {
                cfg.socketPath = process.env.DB_SOCKET;
            } else {
                cfg.host = process.env.DB_HOST || "127.0.0.1";
            }
            const conn = await mysql.createConnection(cfg);
            await conn.ping();
            await conn.end();
            res.json({ ok: true, database: "connected" });
        } catch (err) {
            console.error("db-health:", err);
            res.status(500).json({
                ok: false,
                message: err.message,
                code: err.code,
            });
        }
    });

    // After /uploads and the health checks so static files and probes don't read or roll a session.
    app.use(createSessionMiddleware({ store: sessionStore }));
    // Every /api route needs a session except login/logout/register/me (middleware/auth.js).
    app.use('/api', requireAuthExceptPublic);

    configViewEngine(app);
    //init web route


    initWebRoute(app);
    //init API route
    initAPIRoute(app);

    const spaIndexCandidates = [
        path.join(__dirname_app, "public", "index.html"),
        path.join(__dirname_app, "..", "public", "index.html"),
    ];
    app.get("*", (req, res, next) => {
        if (req.path.startsWith("/api")) return next();
        if (req.path.startsWith("/uploads")) return next();
        const accept = req.headers.accept || "";
        if (!accept.includes("text/html")) return next();
        for (const p of spaIndexCandidates) {
            if (fs.existsSync(p)) {
                return res.sendFile(path.resolve(p));
            }
        }
        next();
    });

    // Last: any error a handler passed on (or threw) becomes a generic 500 (task 082, D6KELE-74).
    app.use(errorHandler);

    return app;
}
