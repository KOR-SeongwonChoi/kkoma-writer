const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (fn) => ipcRenderer.on(channel, (_e, d) => fn(d));

contextBridge.exposeInMainWorld('desk', {
  load: () => ipcRenderer.invoke('load'),
  save: (data) => ipcRenderer.send('save', data),
  onTyped: on('typed'),
  onHookFailed: on('hook-failed'),
  setExpanded: (v) => ipcRenderer.send('set-expanded', v),
  setOnTop: (v) => ipcRenderer.send('set-ontop', v),
  setInputMode: (v) => ipcRenderer.send('set-input-mode', v),
  setGuest: (v) => ipcRenderer.send('set-guest', v),
  imeStatus: () => ipcRenderer.invoke('ime-status'),
  minimize: () => ipcRenderer.send('minimize'),
  quit: () => ipcRenderer.send('quit'),
  // 클라우드
  ack: (id) => ipcRenderer.send('ack', id),
  onFlush: on('flush'),
  cloudStatus: () => ipcRenderer.invoke('cloud-status'),
  cloudSignIn: (v) => ipcRenderer.invoke('cloud-signin', v),
  cloudSignUp: (v) => ipcRenderer.invoke('cloud-signup', v),
  cloudSignOut: () => ipcRenderer.invoke('cloud-signout'),
  cloudChoice: (kind) => ipcRenderer.send('cloud-choice', kind),
  cloudSyncNow: () => ipcRenderer.send('cloud-sync-now'),
  onCloudStatus: on('cloud-status'),
  onCloudLoad: on('cloud-load'),
  onCloudPrompt: on('cloud-prompt'),
  // 자동 업데이트
  onUpdateReady: on('update-ready'),
  installUpdate: () => ipcRenderer.send('install-update'),
});
