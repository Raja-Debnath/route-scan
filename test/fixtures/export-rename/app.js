const express = require("express");
const apiv1 = require("./api_v1");

const app = express();

app.use("/api/v1", apiv1);

module.exports = app;

