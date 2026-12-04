const express = require("express");

const app = express();

app.get("/real", handler);
app.post("/also-real", handler);

function handler(req, res) {
  const referrer = req.get("Referrer");
  const header = res.get("X-Foo");
  return referrer + header;
}

axios.get("/not-a-route");
client.get("/also-not");
http.get("/nope");

