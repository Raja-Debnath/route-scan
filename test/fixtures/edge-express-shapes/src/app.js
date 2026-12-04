const express = require("express");
const router = require("./router");

const app = express();

app.GET("/upper", (req, res) => res.send("ok"));
app["get"]("/computed", (req, res) => res.send("ok"));
app.get(`/template`, (req, res) => res.send("ok"));
app.use("/api/", router);
app.use(router);
app.use("/v2", router);

const ctx = { app: express() };
ctx.app.get("/held", (req, res) => res.send("ok"));

module.exports = app;
