// Vercel entry point: every /api/*, /kindle.png and /frame request is rewritten here
// (see vercel.json). Static files under public/ are served by Vercel itself.
import { createApp } from '../src/app.js';
import { toNodeHandler } from '../src/server.js';

const handler = toNodeHandler(createApp(), { serveStatic: false });
export default handler;
