
import express from "express";
import { getStats, getExecutions } from "../controller/dashboard.controller.js";

const router = express.Router();

router.get("/stats", getStats);
router.get("/executions", getExecutions);

export default router;
