const express = require("express");
const router = express.Router();
router.get("/old", (req, res) => res.send("ok"));
module.exports = router;
