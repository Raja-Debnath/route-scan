const express = require("express");
const { ApiPath } = require("./paths");

const router = express.Router();
router.get(`${ApiPath.Users}/list`, (req, res) => res.send("ok"));
router.get(ApiPath.Orders, (req, res) => res.send("ok"));

const app = express();
app.use(ApiPath.V1, router);
app.get("/plain", (req, res) => res.send("ok"));
module.exports = app;
