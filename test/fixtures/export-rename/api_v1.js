const express = require("express");

const apiv1 = express.Router();

apiv1.get("/status", status);
apiv1.get("/items", items);

module.exports = apiv1;

