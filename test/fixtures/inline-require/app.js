const express = require("express");

const app = express();

app.use("/api/v1", require("./controllers/api_v1"));

module.exports = app;

