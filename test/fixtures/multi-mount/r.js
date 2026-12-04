const express = require("express");

const router = express.Router();

router.get("/x", getX);

module.exports = router;

