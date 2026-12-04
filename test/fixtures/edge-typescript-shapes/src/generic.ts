import express from "express";

const app = express() satisfies Express;

app.get<{ Params: { id: string } }>("/generic/:id", (req, res) => res.send("ok"));
app.post("/cast", (req, res) => res.send("ok"));

export default app;
