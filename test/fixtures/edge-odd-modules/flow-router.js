// @flow
import express from "express";

const router = express.Router();

type Payload = { id: string };

function handler(req: any, res: any): Payload {
  return { id: "1" };
}

router.get("/typed", handler);
export default router;
