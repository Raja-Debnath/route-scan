const express = require("express");
const { USERS_PATH } = require("./paths");
const PREFIX = "/api";

const router = express.Router();
router.get("/users", (req, res) => res.send("ok"));

const app = express();
app.use(PREFIX, router);
app.get(USERS_PATH, (req, res) => res.send("ok"));
module.exports = app;
