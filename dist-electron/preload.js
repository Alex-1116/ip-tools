import { contextBridge, ipcRenderer } from "electron";
const electronAPI = {
  getNetworkInterfaces: () => ipcRenderer.invoke("get-network-interfaces"),
  ping: (target, count) => ipcRenderer.invoke("ping", target, count),
  tracert: (target) => ipcRenderer.invoke("tracert", target),
  dnsLookup: (target) => ipcRenderer.invoke("dns-lookup", target),
  whois: (target) => ipcRenderer.invoke("whois", target)
};
try {
  contextBridge.exposeInMainWorld("electronAPI", electronAPI);
  console.log("Preload: electronAPI exposed successfully");
} catch (error) {
  console.error("Preload: Failed to expose electronAPI", error);
}
