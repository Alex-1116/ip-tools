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
  clearHistory: () => electron.ipcRenderer.invoke("clear-history"),
  networkMonitorStart: () => electron.ipcRenderer.invoke("network-monitor-start"),
  networkMonitorStop: () => electron.ipcRenderer.invoke("network-monitor-stop"),
  getNetworkMonitorData: (timeRange) => electron.ipcRenderer.invoke("network-monitor-data", timeRange),
  getNetworkMonitorEvents: () => electron.ipcRenderer.invoke("network-monitor-events"),
  getNetworkMonitorStats: () => electron.ipcRenderer.invoke("network-monitor-stats"),
  getNetworkMonitorSettings: () => electron.ipcRenderer.invoke("network-monitor-settings"),
  updateNetworkMonitorSettings: (settings) => electron.ipcRenderer.invoke("network-monitor-update-settings", settings),
  getNetworkMonitorStatus: () => electron.ipcRenderer.invoke("network-monitor-status"),
  onNetworkMonitorData: (callback) => {
    electron.ipcRenderer.on("network-monitor-data", (_event, data) => callback(data));
  },
  onNetworkMonitorEvent: (callback) => {
    electron.ipcRenderer.on("network-monitor-event", (_event, event) => callback(event));
  },
  onNetworkChanged: (callback) => {
    electron.ipcRenderer.on("network-changed", (_event, data) => callback(data));
  },
  removeNetworkMonitorListeners: () => {
    electron.ipcRenderer.removeAllListeners("network-monitor-data");
    electron.ipcRenderer.removeAllListeners("network-monitor-event");
    electron.ipcRenderer.removeAllListeners("network-changed");
  },
  openFloatingWindow: () => electron.ipcRenderer.invoke("floating-window-open"),
  closeFloatingWindow: () => electron.ipcRenderer.invoke("floating-window-close"),
  toggleFloatingWindow: () => electron.ipcRenderer.invoke("floating-window-toggle"),
  getFloatingWindowConfig: () => electron.ipcRenderer.invoke("floating-window-config"),
  updateFloatingWindowConfig: (config) => electron.ipcRenderer.invoke("floating-window-update-config", config),
  openMainWindow: () => electron.ipcRenderer.invoke("main-window-show")
});
