const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('demo', {
  protect: (on) => ipcRenderer.invoke('protect', on),
  window: (action) => ipcRenderer.send('window', action), // 'close' | 'minimize' | 'maximize'
  onMaximized: (callback) => ipcRenderer.on('maximized', (_event, value) => callback(value)),
});
