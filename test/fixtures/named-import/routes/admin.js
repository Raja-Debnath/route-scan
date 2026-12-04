import { Router } from "express";

export const adminRouter = Router();

adminRouter.get("/stats", getStats);
adminRouter.post("/users/:id/ban", banUser);

