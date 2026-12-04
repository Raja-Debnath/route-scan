const express = require("express");
const userRouter = require("./routes/user");

const app = express();

app.use("/api/users", userRouter);

module.exports = app;

