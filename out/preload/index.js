"use strict";
const electron = require("electron");
electron.contextBridge.exposeInMainWorld("electronAPI", {
  // 原有功能
  getLocalIPInfo: () => electron.ipcRenderer.invoke("get-local-ip-info"),
  getPublicIP: () => electron.ipcRenderer.invoke("get-public-ip"),
  queryIPLocation: (ip) => electron.ipcRenderer.invoke("query-ip-location", ip),
  ping: (host, count) => electron.ipcRenderer.invoke("ping", host, count),
  tracert: (host) => electron.ipcRenderer.invoke("tracert", host),
  dnsLookup: (domain, type) => electron.ipcRenderer.invoke("dns-lookup", domain, type),
  whois: (domain) => electron.ipcRenderer.invoke("whois", domain),
  getHistory: () => electron.ipcRenderer.invoke("get-history"),
  clearHistory: () => electron.ipcRenderer.invoke("clear-history"),
  // 网络监控功能
  getMonitorConfig: () => electron.ipcRenderer.invoke("get-monitor-config"),
  updateMonitorConfig: (config) => electron.ipcRenderer.invoke("update-monitor-config", config),
  startMonitoring: () => electron.ipcRenderer.invoke("start-monitoring"),
  stopMonitoring: () => electron.ipcRenderer.invoke("stop-monitoring"),
  getMonitorData: (timeRange) => electron.ipcRenderer.invoke("get-monitor-data", timeRange),
  getNetworkEvents: (limit) => electron.ipcRenderer.invoke("get-network-events", limit),
  getAlerts: (limit) => electron.ipcRenderer.invoke("get-alerts", limit),
  clearMonitorData: () => electron.ipcRenderer.invoke("clear-monitor-data"),
  generateReport: (duration) => electron.ipcRenderer.invoke("generate-report", duration),
  toggleFloatingWindow: () => electron.ipcRenderer.invoke("toggle-floating-window"),
  getFloatingWindowState: () => electron.ipcRenderer.invoke("get-floating-window-state"),
  // 事件监听
  onMonitorDataUpdate: (callback) => {
    electron.ipcRenderer.on("monitor-data-update", (_event, data) => callback(data));
  },
  onMonitorStatusChange: (callback) => {
    electron.ipcRenderer.on("monitor-status-changed", (_event, status) => callback(status));
  },
  onNetworkEvent: (callback) => {
    electron.ipcRenderer.on("network-event", (_event, event) => callback(event));
  },
  onAlertReceived: (callback) => {
    electron.ipcRenderer.on("alert-received", (_event, alert) => callback(alert));
  }
});
