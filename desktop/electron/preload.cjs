/**
 * جسر آمن بين العملية الرئيسية والعملية الفرعية.
 * يعرّف window.sawaDesktop ليخفي عناصر الويب غير المناسبة لسطح المكتب (كزر تثبيت PWA).
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sawaDesktop", {
  isDesktop: true,
  platform: process.platform,
  getInfo: () => ipcRenderer.invoke("desktop:info"),
  openDataDir: () => ipcRenderer.invoke("desktop:openDataDir"),
  openExternal: (url) => ipcRenderer.invoke("desktop:openExternal", url),
  onNavigate: (cb) => {
    const handler = (_e, path) => cb(path);
    ipcRenderer.on("navigate", handler);
    return () => ipcRenderer.removeListener("navigate", handler);
  },
});
