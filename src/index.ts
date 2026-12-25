import path from "node:path";
import express from "express";
import { createApp } from "../server/dist/app.js";

const app = createApp({
  clientDist: path.resolve(process.cwd(), "client", "dist"),
  connectDatabase: true,
});

void express;
export default app;
