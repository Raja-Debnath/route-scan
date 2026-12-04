import express = require("express");

const app = express();
app.get("/equals", (req, res) => res.send("ok"));
export default app;
