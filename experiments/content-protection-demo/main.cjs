// Hello world for BrowserWindow.setContentProtection(). Standalone: not part of the assistant app.
// Run: npm run demo:content-protection   (from the project root)
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 420,
    height: 260,
    title: 'Content protection demo',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.setContentProtection(true); // on from the start; the button toggles it
  ipcMain.handle('protect', (_event, on) => {
    win.setContentProtection(on);
    return win.isContentProtected();
  });
  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
