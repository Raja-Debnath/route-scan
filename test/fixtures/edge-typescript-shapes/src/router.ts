import express from "express";

const router = express.Router<{ Params: { id: string } }>();

router.get("/users/:id", (req, res) => res.send("ok"));

export default router;
