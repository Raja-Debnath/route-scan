const express = require("express");

const router = express.Router();
const sub = require("./sub");

router.use("/sub", sub);
router.get("/top", top);

module.exports = router;

