const express = require("express");

const router = express.Router();

router.get("/ping", ping);
router.post("/echo", echo);

module.exports = router;

