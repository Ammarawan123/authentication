import pg from "pg";
import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), "../config.env"),
});

const { Pool } = pg;


export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Uncomment the line below if connecting to a hosted cloud database (e.g., Render, Neon, Supabase)
  // ssl: { rejectUnauthorized: false },
});

export const connectDB = async () => {
  try {
    const client = await pool.connect();
    console.log("Connected to PostgreSQL database successfully");
    client.release();
  } catch (error) {
    console.error("PostgreSQL connection error:", error.message);
    process.exit(1);
  }
};
