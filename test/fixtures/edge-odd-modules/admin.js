const express = require("express");
const adminRouter = express.Router();
adminRouter.get("/users", (req, res) => res.send("ok"));
module.exports = { adminRouter };
