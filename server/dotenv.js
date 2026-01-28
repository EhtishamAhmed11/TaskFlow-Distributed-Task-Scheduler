import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const dotenvConnect = () => {
    try {
        // Load .env from the root directory (parent of server folder)
        dotenv.config({ path: path.resolve(__dirname, "../.env") });
        console.log("✅ Environment variables loaded");
    } catch (error) {
        console.log("❌ Error loading environment variables:", error);
        process.exit(1);
    }
}
