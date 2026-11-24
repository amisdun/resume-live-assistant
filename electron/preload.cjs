// Sandboxed preload (must be CommonJS). Exposes a small, fixed API to the page.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  setAlwaysOnTop: (on) => ipcRenderer.send('window:always-on-top', Boolean(on)),
  stt: {
    start: (options) => ipcRenderer.invoke('stt:start', options),
    stop: () => ipcRenderer.send('stt:stop'),
    sendAudio: (arrayBuffer) => ipcRenderer.send('stt:audio', arrayBuffer),
    onEvent: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('stt:event', listener);
      return () => ipcRenderer.removeListener('stt:event', listener);
    },
  },
});
