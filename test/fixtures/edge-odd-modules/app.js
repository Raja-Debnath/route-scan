const express = require("express").default;

const { adminRouter } = require("./admin");
const { ns } = require("./ns-routes");

const app = express();
app.use("/admin", adminRouter);
app.use("/ns", ns.default);
app.get("/health", (req, res) => res.send("ok"));
module.exports = app;
