import { Router } from "express";
import type { Request, Response } from "express";

interface User {
  id: string;
  name: string;
}

const router = Router();

router.get("/:id", async (req: Request, res: Response) => {
  const id = req.params.id;
  res.json({ id });
});

router.post("/", (req, res) => res.status(201).send());

export default router;

