import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("electronAPI", {
  getPublicIP: () => ipcRenderer.invoke("get-public-ip"),
  getNetworkInterfaces: () => ipcRenderer.invoke("get-network-interfaces"),
  ping: (target, count) => ipcRenderer.invoke("ping", target, count),
  tracert: (target) => ipcRenderer.invoke("tracert", target),
  dnsLookup: (target) => ipcRenderer.invoke("dns-lookup", target),
  whois: (target) => ipcRenderer.invoke("whois", target),
  portScan: (target, ports) => ipcRenderer.invoke("port-scan", target, ports)
});
