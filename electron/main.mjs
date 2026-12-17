// Electron shell: starts the Nest server in-process on a random localhost port and opens
// a compact always-on-top window on it. Speech-to-text runs here (see deepgram.mjs).
import 'dotenv/config'; // loads .env from the working directory before the server module reads it
import { app, BrowserWindow, desktopCapturer, ipcMain, screen as displays, session } from 'electron';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeepgramStream } from './deepgram.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));

if (!app.requestSingleInstanceLock()) app.quit();

let win;
let stt;

/**
 * Keep the window above every other app: the highest window level, on every desktop / Space,
 * and over full-screen apps (a plain always-on-top window can drop behind those on macOS).
 */
function floatOnTop(target, on) {
  target.setAlwaysOnTop(on, on ? 'screen-saver' : 'normal');
  target.setVisibleOnAllWorkspaces(on, { visibleOnFullScreen: true });
}

async function createWindow() {
  // Desktop data lives in the OS app-data folder, not in the repo.
  process.env.KNOWLEDGE_FILE ??= join(app.getPath('userData'), 'knowledge.json');
  const { startServer } = await import('../dist/server.js');
  const server = await startServer({ host: '127.0.0.1', port: 0 });
  const origin = new URL(server.url).origin;

  const ses = session.defaultSession;
  // Mic + system-audio capture only for our own page.
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const fromUs = new URL(details.requestingUrl ?? wc.getURL()).origin === origin;
    callback(fromUs && (permission === 'media' || permission === 'display-capture'));
  });
  const sameOrigin = (url) => { try { return new URL(url).origin === origin; } catch { return false; } };
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) =>
    sameOrigin(requestingOrigin) && (permission === 'media' || permission === 'display-capture'),
  );
  // getDisplayMedia() from the page -> whole-screen source with system audio (loopback).
  // Loopback audio is supported by Electron on Windows; on macOS pick an input device instead.
  ses.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      const [screen] = await desktopCapturer.getSources({ types: ['screen'] });
      if (!screen) return callback({});
      callback({ video: screen, audio: 'loopback' });
    },
    { useSystemPicker: false },
  );

  // Open in the top-right corner of the screen the mouse is on, clear of the menu bar / taskbar,
  // so it stays out of the way of other content. Shorter on small screens.
  const MARGIN = 16;
  const WIDTH = 480;
  const { workArea } = displays.getDisplayNearestPoint(displays.getCursorScreenPoint());
  const height = Math.min(760, workArea.height - 2 * MARGIN);

  win = new BrowserWindow({
    width: WIDTH,
    height,
    x: workArea.x + workArea.width - WIDTH - MARGIN,
    y: workArea.y + MARGIN,
    minWidth: 360,
    minHeight: 400,
    title: 'Live Assistant',
    backgroundColor: '#0b0d12', // the UI defaults to dark; avoids a white flash on launch
    // Frameless: no native title bar or window buttons. The page's header is the drag area and
    // has its own minimize / maximize / close buttons (IPC 'window:control').
    frame: false,
    webPreferences: {
      preload: join(here, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.setContentProtection(true); // on from the start; the button toggles it
  
  floatOnTop(win, true); // pinned on top by default; the pin button toggles it
  win.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('maximize', () => win.webContents.send('window:maximized', true));
  win.on('unmaximize', () => win.webContents.send('window:maximized', false));
  win.on('closed', () => {
    stt?.stop();
    stt = undefined;
    win = undefined;
  });
  await win.loadURL(server.url);

  app.on('before-quit', () => server.app.close());
}

  ipcMain.handle('protect', (_event, on) => {
    win.setContentProtection(on);
    return win.isContentProtected();
  });

ipcMain.on('window:always-on-top', (event, on) => {
  const target = BrowserWindow.fromWebContents(event.sender);
  if (target) floatOnTop(target, on);
});
ipcMain.on('window:control', (event, action) => {
  const target = BrowserWindow.fromWebContents(event.sender);
  if (!target) return;
  if (action === 'close') target.close();
  else if (action === 'minimize') target.minimize();
  else if (action === 'maximize') (target.isMaximized() ? target.unmaximize() : target.maximize());
});

ipcMain.handle('stt:start', async (event, options) => {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) return { ok: false, error: 'Set DEEPGRAM_API_KEY in .env to use live listening.' };
  stt?.stop();
  const sender = event.sender;
  stt = createDeepgramStream({
    apiKey,
    model: process.env.DEEPGRAM_MODEL ?? 'nova-3',
    language: process.env.DEEPGRAM_LANGUAGE ?? 'en',
    channels: options?.channels === 2 ? 2 : 1,
    onEvent: (payload) => {
      if (!sender.isDestroyed()) sender.send('stt:event', payload);
    },
  });
  try {
    await stt.opened;
    return { ok: true };
  } catch (error) {
    stt.stop();
    stt = undefined;
    return { ok: false, error: `Could not connect to Deepgram: ${error.message}` };
  }
});
ipcMain.on('stt:audio', (_event, chunk) => stt?.sendAudio(chunk));
ipcMain.on('stt:stop', () => {
  stt?.stop();
  stt = undefined;
});

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.whenReady().then(createWindow).catch((error) => {
  console.error(error);
  app.exit(1);
});
app.on('window-all-closed', () => app.quit());
