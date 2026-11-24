// Hello world for BrowserWindow.setContentProtection(). Standalone: not part of the assistant app.
// Run: npm run demo:content-protection   (from the project root)
// Frameless: no native title bar or window buttons; the page draws its own (see index.html).
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 420,
    height: 280,
    frame: false,
    title: 'Content protection demo',
    backgroundColor: '#ffffff',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.setContentProtection(true); // on from the start; the button toggles it

  ipcMain.handle('protect', (_event, on) => {
    win.setContentProtection(on);
    return win.isContentProtected();
  });
  ipcMain.on('window', (_event, action) => {
    if (action === 'close') win.close();
    else if (action === 'minimize') win.minimize();
    else if (action === 'maximize') (win.isMaximized() ? win.unmaximize() : win.maximize());
  });
  win.on('maximize', () => win.webContents.send('maximized', true));
  win.on('unmaximize', () => win.webContents.send('maximized', false));

  win.loadFile(path.join(__dirname, 'index.html'));
});
app.on('window-all-closed', () => app.quit());
