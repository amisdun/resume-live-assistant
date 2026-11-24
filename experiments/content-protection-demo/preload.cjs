const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('demo', { protect: (on) => ipcRenderer.invoke('protect', on) });
