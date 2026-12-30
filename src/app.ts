import { Hono } from "hono";
import { handovers } from "./pages/handovers";
import { rooms } from "./pages/rooms";
import { createServer } from "./platform/app";
import type { Access } from "./platform/session";
import type { App } from "./platform/space";
import { agentTools, apiActions } from "./talk/actions";
import { countForPerson } from "./talk/handovers";

export { work } from "./talk/handovers";

const start = new Hono<App>().get("/", (c) => c.redirect("/rooms"));

export const createApp = (access: Access, more: Hono<App>[] = []) => createServer({ access, api: apiActions, tools: agentTools, pages: [start, rooms, handovers, ...more], waiting: countForPerson });
