const express = require("express");
const router = express.Router();
router.get("/users", (req, res) => res.send("ok"));
const app = express();
app.use(process.env.API_PREFIX, router);
app.get("/plain", (req, res) => res.send("ok"));
module.exports = app;
