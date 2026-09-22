import { Router } from "express";
import { authRouter } from "../modules/auth/auth.routes";
import { usersRouter } from "../modules/users/users.routes";
import { streamRouter } from "../modules/stream/stream.routes";
import { dashboardRouter } from "../modules/dashboard/dashboard.routes";

export const v1Router = Router();

v1Router.use("/auth", authRouter);
v1Router.use("/users", usersRouter);
v1Router.use("/stream", streamRouter);
v1Router.use("/dashboard", dashboardRouter);
