import express from "express";
const router = express.Router();
router.get("/items", (req, res) => res.send("ok"));
export default router;
