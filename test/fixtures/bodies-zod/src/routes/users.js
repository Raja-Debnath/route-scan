const express = require("express");
const { z } = require("zod");

const router = express.Router();

const CreateUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  age: z.number().int().optional(),
  role: z.enum(["admin", "user"]),
});

router.post("/users", (req, res) => {
  const data = CreateUserSchema.parse(req.body);
  res.json(data);
});

module.exports = router;

