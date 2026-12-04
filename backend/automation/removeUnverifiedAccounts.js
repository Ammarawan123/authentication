import cron from "node-cron";
import { pool } from "../database/dbconnection.js";

export const removeUnverifiedAccounts = () => {
  cron.schedule("*/30 * * * *", async () => {
    try {
      const result = await pool.query(`
        DELETE FROM users
        WHERE account_verified = FALSE
          AND created_at < NOW() - INTERVAL '30 minutes'
      `);

      console.log(
        `[Account Cleanup] Deleted ${result.rowCount} unverified accounts.`
      );
    } catch (error) {
      console.error("[Account Cleanup] Failed:", error.message);
    }
  });

  console.log("Unverified account cleanup scheduled.");
};