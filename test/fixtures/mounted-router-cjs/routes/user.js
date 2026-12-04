const express = require("express");

const router = express.Router();

router.get("/", listUsers);
router.post("/", createUser);

module.exports = router;

