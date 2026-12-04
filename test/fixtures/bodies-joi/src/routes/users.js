const express = require("express");
const Joi = require("joi");

const router = express.Router();

const UpdateUserSchema = Joi.object({
  name: Joi.string().required(),
  age: Joi.number().integer().optional(),
  email: Joi.string().email().required(),
});

router.put("/users/:id", (req, res) => {
  const data = UpdateUserSchema.validate(req.body);
  res.json(data);
});

module.exports = router;

