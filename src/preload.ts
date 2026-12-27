import { contextBridge, ipcRenderer, webUtils } from "electron";
contextBridge.exposeInMainWorld("studio", {
  call: (action: string, data?: unknown) =>
    ipcRenderer.invoke("versant", action, data),
  drop: (files: File[]) =>
    ipcRenderer.invoke(
      "versant-drop",
      files.map((f) => webUtils.getPathForFile(f)).filter(Boolean),
    ),
  listen: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("changed", handler);
    return () => ipcRenderer.removeListener("changed", handler);
  },
});
