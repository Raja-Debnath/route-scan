const express = require("express");

const router = express.Router();

router.get("/deep", deep);

module.exports = router;

