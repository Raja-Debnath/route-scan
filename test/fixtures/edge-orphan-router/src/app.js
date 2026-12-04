const express = require("express");
const app = express();
app.get("/live", (req, res) => res.send("ok"));
module.exports = app;
