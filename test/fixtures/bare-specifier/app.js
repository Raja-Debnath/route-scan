import express from "express";
import user from './user';

const app = express();

app.use('/api/user', user);

export default app;

