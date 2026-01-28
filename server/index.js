import { dotenvConnect } from "./dotenv.js";
dotenvConnect()
import express from "express";
import { connectDB } from "./database/db.connection.js";
const app = express();

app.listen(3000, () => {
  console.log(`Server is running`);
  connectDB();
});
