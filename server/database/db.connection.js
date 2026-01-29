import { Pool } from "pg";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export const pool = new Pool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  port: parseInt(process.env.DB_PORT),
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000, // Increased from 2000ms to 10000ms
});

export const connectDB = async () => {
  try {
    const client = await pool.connect();
    console.log(`✅ Connected to Database: ${process.env.DB_NAME}`);
    client.release();
  } catch (error) {
    console.error(`❌ Error connecting to Database:`, error);
    process.exit(1);
  }
};

