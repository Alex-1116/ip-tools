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
  monitorStart: () => electron.ipcRenderer.invoke("monitor-start"),
  monitorStop: () => electron.ipcRenderer.invoke("monitor-stop"),
  monitorGetConfig: () => electron.ipcRenderer.invoke("monitor-get-config"),
  monitorUpdateConfig: (config) => electron.ipcRenderer.invoke("monitor-update-config", config),
  monitorGetStatus: () => electron.ipcRenderer.invoke("monitor-get-status"),
  monitorAddTarget: (target) => electron.ipcRenderer.invoke("monitor-add-target", target),
  monitorRemoveTarget: (targetId) => electron.ipcRenderer.invoke("monitor-remove-target", targetId),
  monitorUpdateTarget: (targetId, updates) => electron.ipcRenderer.invoke("monitor-update-target", targetId, updates),
  monitorGetTargetStats: (targetId, timeRange) => electron.ipcRenderer.invoke("monitor-get-target-stats", targetId, timeRange),
  monitorGetAllStats: (timeRange) => electron.ipcRenderer.invoke("monitor-get-all-stats", timeRange),
  monitorGetData: (targetId, timeRange) => electron.ipcRenderer.invoke("monitor-get-data", targetId, timeRange),
  monitorGetAllData: (timeRange) => electron.ipcRenderer.invoke("monitor-get-all-data", timeRange),
  monitorGetEvents: (targetId, limit) => electron.ipcRenderer.invoke("monitor-get-events", targetId, limit),
  monitorGetTargetReport: (targetId, startTime, endTime) => electron.ipcRenderer.invoke("monitor-get-target-report", targetId, startTime, endTime),
  monitorClearData: (targetId) => electron.ipcRenderer.invoke("monitor-clear-data", targetId),
  onMonitorData: (callback) => {
    const listener = (_event, data) => callback(data);
    electron.ipcRenderer.on("monitor-data", listener);
    return () => electron.ipcRenderer.removeListener("monitor-data", listener);
  },
  onMonitorStatus: (callback) => {
    const listener = (_event, data) => callback(data);
    electron.ipcRenderer.on("monitor-status", listener);
    return () => electron.ipcRenderer.removeListener("monitor-status", listener);
  },
  onMonitorEvent: (callback) => {
    const listener = (_event, data) => callback(data);
    electron.ipcRenderer.on("monitor-event", listener);
    return () => electron.ipcRenderer.removeListener("monitor-event", listener);
  },
  toggleFloatingWindow: () => electron.ipcRenderer.invoke("toggle-floating-window"),
  closeFloatingWindow: () => electron.ipcRenderer.invoke("close-floating-window"),
  getFloatingStatus: () => electron.ipcRenderer.invoke("get-floating-status")
});
