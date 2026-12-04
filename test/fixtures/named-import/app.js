import express from "express";
import { adminRouter } from "./routes/admin.js";

const app = express();

app.use("/admin", adminRouter);

export default app;

