import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { WsAdapter } from '@nestjs/platform-ws';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { AppModule } from './app.module.js';

// Env vars (ANTHROPIC_*) must be loaded before this module is imported: AppModule reads them.

/** Starts the HTTP + WebSocket server. Shared by the CLI entry (main.ts) and the Electron app. */
export async function startServer({ host = '127.0.0.1', port = 3000 } = {}) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useWebSocketAdapter(new WsAdapter(app));
  app.useStaticAssets(fileURLToPath(new URL('../public', import.meta.url)));
  await app.listen(port, host);
  const address = app.getHttpServer().address() as AddressInfo;
  return { app, url: `http://${host}:${address.port}` };
}
