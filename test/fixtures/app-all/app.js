const express = require("express");

const app = express();

app.all("/webhook", handleWebhook);
app.all("/events", handleEvents);

module.exports = app;

