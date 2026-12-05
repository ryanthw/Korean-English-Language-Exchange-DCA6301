import dotenv from 'dotenv';
import { createApp } from './app.js';
import { startMCPServer } from './mcp/server.js';
import { syncBadgeDefinitions } from './Service/milestoneService.js';
import { sequelize, alignUserProfileBioWithDatabase } from "./models/index.js";
import { assertSessionSecretConfigured } from './config/session.js';
import { installProcessHandlers } from './middleware/asyncErrors.js';

dotenv.config();
// A stray rejection is logged instead of ending the process (task 082, D6KELE-74).
installProcessHandlers();
try {
    assertSessionSecretConfigured();
} catch (err) {
    console.error(`Refusing to start: ${err.message}`);
    process.exit(1);
}
const app = createApp();

const port = process.env.PORT || 8080;

// MCP binds to port 4000 — often crashes shared hosting. Off in production unless ENABLE_MCP=1.
if (process.env.NODE_ENV !== "production" || process.env.ENABLE_MCP === "1") {
    startMCPServer().catch((err) => {
        console.error("Failed to start MCP server:", err);
    });
}

const runAfterListen = async () => {
    try {
        // Production-safe default: do not run alter unless explicitly enabled.
        // Use DB_SYNC_MODE=alter only in controlled environments.
        const syncMode = (process.env.DB_SYNC_MODE || "").trim().toLowerCase();
        if (syncMode === "off" || syncMode === "none") {
            console.log("Database sync skipped (DB_SYNC_MODE=off).");
        } else if (syncMode === "alter") {
            await sequelize.sync({ alter: true });
            console.log("Database tables synced with alter mode.");
        } else if (syncMode === "force") {
            await sequelize.sync({ force: true });
            console.log("Database tables synced with force mode.");
        } else {
            await sequelize.sync();
            console.log("Database tables synced.");
        }
    } catch (err) {
        console.error("Database sync error:", err.message);
    }
    try {
        await alignUserProfileBioWithDatabase();
    } catch (err) {
        console.warn("UserProfile bio alignment skipped:", err.message);
    }
    try {
        await syncBadgeDefinitions();
        console.log("Badge definitions synced.");
    } catch (err) {
        console.error("Badge sync skipped (tables may not exist yet):", err.message);
    }
};

// Sync DB before accepting traffic so Sequelize model matches schema (e.g. optional `bio` column).
// Node on Passenger/Plesk must call listen(process.env.PORT). Do not skip listen.
(async () => {
    try {
        await runAfterListen();
    } catch (err) {
        console.error("Startup sequence error:", err);
    }
    app.listen(port, () => {
        console.log(`Example app listening on port ${port}`);
    });
})();

export default app;
