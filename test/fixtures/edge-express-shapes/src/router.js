const express = require("express");
const sub = express.Router();

sub.get("/leaf", (req, res) => res.send("ok"));

const router = express.Router();
router.use("/sub", sub);
router.get("/users", (req, res) => res.send("ok"));

module.exports = router;
