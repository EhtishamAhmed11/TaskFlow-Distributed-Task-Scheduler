import { dotenvConnect } from "./dotenv.js";
dotenvConnect()
import express from "express";
import cors from "cors";
import { connectDB } from "./database/db.connection.js";
import dashboardRoutes from "./routes/dashboard.routes.js";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(cors());

app.use("/api/dashboard", dashboardRoutes);

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  connectDB();
});
