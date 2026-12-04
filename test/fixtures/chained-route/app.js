const express = require("express");

const router = express.Router();

router.route("/items").get(listItems).post(createItem).put(updateItem);

const app = express();
app.use("/api", router);

module.exports = app;

