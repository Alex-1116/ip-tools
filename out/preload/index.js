"use strict";
const electron = require("electron");
electron.contextBridge.exposeInMainWorld("electronAPI", {
  getLocalIPInfo: () => electron.ipcRenderer.invoke("get-local-ip-info"),
  getPublicIP: () => electron.ipcRenderer.invoke("get-public-ip"),
  queryIPLocation: (ip) => electron.ipcRenderer.invoke("query-ip-location", ip),
  ping: (host, count) => electron.ipcRenderer.invoke("ping", host, count),
  tracert: (host) => electron.ipcRenderer.invoke("tracert", host),
  dnsLookup: (domain, type) => electron.ipcRenderer.invoke("dns-lookup", domain, type),
  whois: (domain) => electron.ipcRenderer.invoke("whois", domain),
  getHistory: () => electron.ipcRenderer.invoke("get-history"),
  clearHistory: () => electron.ipcRenderer.invoke("clear-history")
});
