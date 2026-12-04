const express = require("express");
const router = require("./r");

const app = express();

app.use("/api", router);
app.use("/v2", router);

module.exports = app;

