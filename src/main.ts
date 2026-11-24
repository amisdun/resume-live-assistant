import 'dotenv/config'; // must stay first: AppModule reads env vars when it loads
import { startServer } from './server.js';

// Localhost only by default: the API has no auth. Set HOST=0.0.0.0 to expose it on purpose.
const { url } = await startServer({
  host: process.env.HOST ?? '127.0.0.1',
  port: Number(process.env.PORT ?? 3000),
});
console.log(`Live assistant running at ${url}`);
