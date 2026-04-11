"use strict";
const electron = require("electron");
const path = require("path");
const url = require("url");
const child_process = require("child_process");
const os = require("os");
const fs = require("fs");
const axios = require("axios");
const dns = require("dns");
const util = require("util");
function _interopNamespaceDefault(e) {
  const n = Object.create(null, { [Symbol.toStringTag]: { value: "Module" } });
  if (e) {
    for (const k in e) {
      if (k !== "default") {
        const d = Object.getOwnPropertyDescriptor(e, k);
        Object.defineProperty(n, k, d.get ? d : {
          enumerable: true,
          get: () => e[k]
        });
      }
    }
  }
  n.default = e;
  return Object.freeze(n);
}
const path__namespace = /* @__PURE__ */ _interopNamespaceDefault(path);
const os__namespace = /* @__PURE__ */ _interopNamespaceDefault(os);
const fs__namespace = /* @__PURE__ */ _interopNamespaceDefault(fs);
const DATA_DIR = path__namespace.join(electron.app.getPath("userData"), "network-monitor");
const DATA_FILE = path__namespace.join(DATA_DIR, "monitor-data.json");
const EVENTS_FILE = path__namespace.join(DATA_DIR, "events.json");
const CONFIG_FILE = path__namespace.join(DATA_DIR, "config.json");
const DEFAULT_TARGETS = [
  { id: "gateway", name: "本地网关", host: "", enabled: true },
  { id: "dns-google", name: "Google DNS", host: "8.8.8.8", enabled: true },
  { id: "dns-114", name: "114 DNS", host: "114.114.114.114", enabled: true }
];
const DEFAULT_CONFIG = {
  targets: DEFAULT_TARGETS,
  interval: 2e3,
  latencyThreshold: 100,
  packetLossThreshold: 10,
  alertEnabled: true,
  soundEnabled: false
};
class NetworkMonitor {
  isRunning = false;
  intervalId = null;
  config = { ...DEFAULT_CONFIG };
  dataPoints = /* @__PURE__ */ new Map();
  events = [];
  lastIP = "";
  lastInterface = "";
  consecutiveFailures = /* @__PURE__ */ new Map();
  wasDisconnected = /* @__PURE__ */ new Map();
  mainWindow = null;
  currentLatency = /* @__PURE__ */ new Map();
  targetOnlineStatus = /* @__PURE__ */ new Map();
  constructor() {
    this.ensureDataDir();
    this.loadData();
    this.loadConfig();
    this.initializeTargets();
    this.startNetworkChangeDetection();
  }
  ensureDataDir() {
    if (!fs__namespace.existsSync(DATA_DIR)) {
      fs__namespace.mkdirSync(DATA_DIR, { recursive: true });
    }
  }
  initializeTargets() {
    this.config.targets.forEach((target) => {
      if (!this.dataPoints.has(target.id)) {
        this.dataPoints.set(target.id, []);
      }
      if (!this.consecutiveFailures.has(target.id)) {
        this.consecutiveFailures.set(target.id, 0);
      }
      if (!this.wasDisconnected.has(target.id)) {
        this.wasDisconnected.set(target.id, false);
      }
      this.currentLatency.set(target.id, null);
      this.targetOnlineStatus.set(target.id, true);
    });
  }
  loadData() {
    try {
      if (fs__namespace.existsSync(DATA_FILE)) {
        const data = JSON.parse(fs__namespace.readFileSync(DATA_FILE, "utf-8"));
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1e3;
        if (data.dataPoints && typeof data.dataPoints === "object") {
          Object.keys(data.dataPoints).forEach((targetId) => {
            const points = data.dataPoints[targetId].filter((p) => p.timestamp > oneDayAgo);
            this.dataPoints.set(targetId, points);
          });
        }
      }
      if (fs__namespace.existsSync(EVENTS_FILE)) {
        const data = JSON.parse(fs__namespace.readFileSync(EVENTS_FILE, "utf-8"));
        const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1e3;
        this.events = (data.events || []).filter((e) => e.timestamp > sevenDaysAgo);
      }
    } catch (error) {
      console.error("Failed to load monitor data:", error);
    }
  }
  loadConfig() {
    try {
      if (fs__namespace.existsSync(CONFIG_FILE)) {
        const savedConfig = JSON.parse(fs__namespace.readFileSync(CONFIG_FILE, "utf-8"));
        if (savedConfig.targets && savedConfig.targets.length > 0) {
          this.config = { ...DEFAULT_CONFIG, ...savedConfig };
        } else {
          this.config = { ...DEFAULT_CONFIG };
        }
      } else {
        this.config = { ...DEFAULT_CONFIG };
        this.detectGateway();
      }
    } catch (error) {
      console.error("Failed to load config:", error);
      this.config = { ...DEFAULT_CONFIG };
    }
  }
  detectGateway() {
    try {
      const interfaces = os__namespace.networkInterfaces();
      for (const name of Object.keys(interfaces)) {
        const iface = interfaces[name];
        if (iface) {
          for (const addr of iface) {
            if (addr.family === "IPv4" && !addr.internal) {
              const parts = addr.address.split(".");
              if (parts.length === 4) {
                const gateway = `${parts[0]}.${parts[1]}.${parts[2]}.1`;
                const gatewayTarget = this.config.targets.find((t) => t.id === "gateway");
                if (gatewayTarget) {
                  gatewayTarget.host = gateway;
                }
              }
              break;
            }
          }
        }
      }
    } catch (error) {
      console.error("Failed to detect gateway:", error);
    }
  }
  saveData() {
    try {
      const dataPointsObj = {};
      this.dataPoints.forEach((value, key) => {
        dataPointsObj[key] = value;
      });
      fs__namespace.writeFileSync(DATA_FILE, JSON.stringify({ dataPoints: dataPointsObj }));
      fs__namespace.writeFileSync(EVENTS_FILE, JSON.stringify({ events: this.events }));
    } catch (error) {
      console.error("Failed to save monitor data:", error);
    }
  }
  saveConfig() {
    try {
      fs__namespace.writeFileSync(CONFIG_FILE, JSON.stringify(this.config));
    } catch (error) {
      console.error("Failed to save config:", error);
    }
  }
  setMainWindow(window) {
    this.mainWindow = window;
  }
  getConfig() {
    return { ...this.config };
  }
  updateConfig(newConfig) {
    this.config = { ...this.config, ...newConfig };
    this.initializeTargets();
    this.saveConfig();
    return this.getConfig();
  }
  addTarget(target) {
    if (this.config.targets.length >= 5) {
      throw new Error("最多只能添加5个监控目标");
    }
    const newTarget = {
      ...target,
      id: `target-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    };
    this.config.targets.push(newTarget);
    this.dataPoints.set(newTarget.id, []);
    this.consecutiveFailures.set(newTarget.id, 0);
    this.wasDisconnected.set(newTarget.id, false);
    this.currentLatency.set(newTarget.id, null);
    this.targetOnlineStatus.set(newTarget.id, true);
    this.saveConfig();
    return newTarget;
  }
  removeTarget(targetId) {
    const index = this.config.targets.findIndex((t) => t.id === targetId);
    if (index === -1) return false;
    this.config.targets.splice(index, 1);
    this.dataPoints.delete(targetId);
    this.consecutiveFailures.delete(targetId);
    this.wasDisconnected.delete(targetId);
    this.currentLatency.delete(targetId);
    this.targetOnlineStatus.delete(targetId);
    this.saveConfig();
    return true;
  }
  updateTarget(targetId, updates) {
    const target = this.config.targets.find((t) => t.id === targetId);
    if (!target) return null;
    Object.assign(target, updates);
    this.saveConfig();
    return target;
  }
  async start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.config.targets.forEach((target) => {
      this.consecutiveFailures.set(target.id, 0);
      this.wasDisconnected.set(target.id, false);
    });
    await this.captureInitialState();
    await this.runPingAll();
    this.intervalId = setInterval(() => this.runPingAll(), this.config.interval);
    this.sendToRenderer("monitor-status", { running: true });
  }
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    this.sendToRenderer("monitor-status", { running: false });
  }
  async captureInitialState() {
    const interfaces = os__namespace.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name];
      if (iface) {
        for (const addr of iface) {
          if (addr.family === "IPv4" && !addr.internal) {
            this.lastIP = addr.address;
            this.lastInterface = name;
            return;
          }
        }
      }
    }
  }
  startNetworkChangeDetection() {
    setInterval(() => {
      if (!this.isRunning) return;
      this.checkNetworkChange();
    }, 5e3);
  }
  checkNetworkChange() {
    const interfaces = os__namespace.networkInterfaces();
    let currentIP = "";
    let currentInterface = "";
    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name];
      if (iface) {
        for (const addr of iface) {
          if (addr.family === "IPv4" && !addr.internal) {
            currentIP = addr.address;
            currentInterface = name;
            break;
          }
        }
      }
      if (currentIP) break;
    }
    if (this.lastIP && currentIP && this.lastIP !== currentIP) {
      const changeInfo = {
        previousIP: this.lastIP,
        currentIP,
        previousInterface: this.lastInterface,
        currentInterface,
        changeType: this.lastInterface !== currentInterface ? "wifi_switch" : "ip_change"
      };
      this.config.targets.forEach((target) => {
        this.addEvent(
          target.id,
          target.name,
          "network_change",
          `网络切换: ${this.lastIP} -> ${currentIP}`,
          "info",
          changeInfo
        );
      });
    }
    this.lastIP = currentIP;
    this.lastInterface = currentInterface;
  }
  async runPingAll() {
    const enabledTargets = this.config.targets.filter((t) => t.enabled);
    await Promise.all(enabledTargets.map((target) => this.runPing(target)));
  }
  async runPing(target) {
    if (!target.host) {
      this.detectGateway();
      const gatewayTarget = this.config.targets.find((t) => t.id === "gateway");
      if (gatewayTarget && !gatewayTarget.host) {
        return;
      }
    }
    const host = target.host;
    const isWindows = process.platform === "win32";
    const args = isWindows ? ["-n", "1", "-w", "2000", host] : ["-c", "1", "-W", "2", host];
    return new Promise((resolve) => {
      const pingProcess = child_process.spawn("ping", args);
      let output = "";
      pingProcess.stdout.on("data", (data) => {
        output += data.toString();
      });
      pingProcess.stderr.on("data", (data) => {
        output += data.toString();
      });
      pingProcess.on("close", (code) => {
        const now = Date.now();
        let latency = null;
        let success = code === 0;
        if (isWindows) {
          const timeMatch = output.match(/时间[=<](\d+)ms/) || output.match(/time[=<](\d+)ms/i);
          if (timeMatch) {
            latency = parseInt(timeMatch[1]);
          }
        } else {
          const timeMatch = output.match(/time=(\d+\.?\d*)\s*ms/i);
          if (timeMatch) {
            latency = parseFloat(timeMatch[1]);
          }
        }
        const consecutiveFails = this.consecutiveFailures.get(target.id) || 0;
        const wasDisconnected = this.wasDisconnected.get(target.id) || false;
        if (success && latency !== null) {
          this.consecutiveFailures.set(target.id, 0);
          this.currentLatency.set(target.id, latency);
          this.targetOnlineStatus.set(target.id, true);
          if (wasDisconnected) {
            this.wasDisconnected.set(target.id, false);
            this.addEvent(
              target.id,
              target.name,
              "reconnect",
              `网络恢复连接到 ${target.name} (${host})`,
              "info"
            );
            this.sendAlert("网络恢复", `${target.name} 已重新连接`);
          }
          if (latency > this.config.latencyThreshold) {
            this.addEvent(
              target.id,
              target.name,
              "high_latency",
              `${target.name} 高延迟警告: ${latency.toFixed(1)}ms`,
              "warning"
            );
            if (this.config.alertEnabled) {
              this.sendAlert(
                "高延迟警告",
                `${target.name} 延迟 ${latency.toFixed(1)}ms 超过阈值 ${this.config.latencyThreshold}ms`
              );
            }
          }
        } else {
          this.consecutiveFailures.set(target.id, consecutiveFails + 1);
          this.currentLatency.set(target.id, null);
          this.targetOnlineStatus.set(target.id, false);
          if (!wasDisconnected && consecutiveFails + 1 >= 3) {
            this.wasDisconnected.set(target.id, true);
            this.addEvent(
              target.id,
              target.name,
              "disconnect",
              `${target.name} 网络断开: 无法连接到 ${host}`,
              "error"
            );
            this.sendAlert("网络断开", `${target.name} 无法连接到 ${host}`);
          }
        }
        const dataPoint = {
          targetId: target.id,
          timestamp: now,
          latency,
          success,
          packetLoss: consecutiveFails > 0 ? 100 : 0
        };
        const points = this.dataPoints.get(target.id) || [];
        points.push(dataPoint);
        this.pruneOldData(target.id);
        this.dataPoints.set(target.id, points);
        this.saveData();
        const stats = this.calculateTargetStats(target.id);
        this.sendToRenderer("monitor-data", {
          targetId: target.id,
          dataPoint,
          stats
        });
        resolve();
      });
      pingProcess.on("error", () => {
        const dataPoint = {
          targetId: target.id,
          timestamp: Date.now(),
          latency: null,
          success: false,
          packetLoss: 100
        };
        const points = this.dataPoints.get(target.id) || [];
        points.push(dataPoint);
        this.dataPoints.set(target.id, points);
        this.saveData();
        this.sendToRenderer("monitor-data", {
          targetId: target.id,
          dataPoint,
          stats: this.calculateTargetStats(target.id)
        });
        resolve();
      });
    });
  }
  pruneOldData(targetId) {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1e3;
    const points = this.dataPoints.get(targetId) || [];
    const filtered = points.filter((p) => p.timestamp > oneDayAgo);
    this.dataPoints.set(targetId, filtered);
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1e3;
    this.events = this.events.filter((e) => e.timestamp > sevenDaysAgo);
  }
  addEvent(targetId, targetName, type, details, severity, extraInfo) {
    const event = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      targetId,
      targetName,
      type,
      timestamp: Date.now(),
      details,
      severity
    };
    this.events.push(event);
    this.pruneOldData(targetId);
    this.saveData();
    this.sendToRenderer("monitor-event", { event, extraInfo });
  }
  sendAlert(title, body) {
    if (!this.config.alertEnabled) return;
    if (electron.Notification.isSupported()) {
      const notification = new electron.Notification({ title, body });
      notification.show();
    }
    if (this.config.soundEnabled) {
      electron.app.dock?.bounce?.("critical");
    }
  }
  sendToRenderer(channel, data) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, data);
    }
  }
  calculateTargetStats(targetId, timeRange) {
    const now = Date.now();
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1e3;
    const points = this.dataPoints.get(targetId) || [];
    const relevantPoints = points.filter((p) => p.timestamp >= startTime);
    if (relevantPoints.length === 0) {
      return {
        targetId,
        uptime: 0,
        avgLatency: 0,
        minLatency: 0,
        maxLatency: 0,
        packetLossRate: 0,
        totalPings: 0,
        successfulPings: 0,
        availability: 100,
        currentLatency: this.currentLatency.get(targetId) || null,
        isOnline: this.targetOnlineStatus.get(targetId) || false
      };
    }
    const successfulPings = relevantPoints.filter((p) => p.success).length;
    const totalPings = relevantPoints.length;
    const latencies = relevantPoints.filter((p) => p.latency !== null).map((p) => p.latency);
    return {
      targetId,
      uptime: now - relevantPoints[0].timestamp,
      avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
      packetLossRate: (totalPings - successfulPings) / totalPings * 100,
      totalPings,
      successfulPings,
      availability: successfulPings / totalPings * 100,
      currentLatency: this.currentLatency.get(targetId) || null,
      isOnline: this.targetOnlineStatus.get(targetId) || false
    };
  }
  getAllTargetsStats(timeRange) {
    const stats = {};
    this.config.targets.forEach((target) => {
      stats[target.id] = this.calculateTargetStats(target.id, timeRange);
    });
    return stats;
  }
  getDataPoints(targetId, timeRange) {
    const now = Date.now();
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1e3;
    const points = this.dataPoints.get(targetId) || [];
    return points.filter((p) => p.timestamp >= startTime);
  }
  getAllDataPoints(timeRange) {
    const result = {};
    this.config.targets.forEach((target) => {
      result[target.id] = this.getDataPoints(target.id, timeRange);
    });
    return result;
  }
  getEvents(targetId, limit) {
    let filtered = targetId ? this.events.filter((e) => e.targetId === targetId) : this.events;
    const sorted = [...filtered].sort((a, b) => b.timestamp - a.timestamp);
    return limit ? sorted.slice(0, limit) : sorted;
  }
  generateTargetReport(targetId, startTime, endTime) {
    const points = this.dataPoints.get(targetId) || [];
    const dataPoints = points.filter(
      (p) => p.timestamp >= startTime && p.timestamp <= endTime
    );
    const events = this.events.filter(
      (e) => e.targetId === targetId && e.timestamp >= startTime && e.timestamp <= endTime
    );
    const successfulPings = dataPoints.filter((p) => p.success).length;
    const totalPings = dataPoints.length;
    const latencies = dataPoints.filter((p) => p.latency !== null).map((p) => p.latency);
    const stats = {
      targetId,
      uptime: endTime - startTime,
      avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
      packetLossRate: totalPings > 0 ? (totalPings - successfulPings) / totalPings * 100 : 0,
      totalPings,
      successfulPings,
      availability: totalPings > 0 ? successfulPings / totalPings * 100 : 100,
      currentLatency: this.currentLatency.get(targetId) || null,
      isOnline: this.targetOnlineStatus.get(targetId) || false
    };
    return {
      targetId,
      startTime,
      endTime,
      stats,
      events,
      dataPoints
    };
  }
  clearData(targetId) {
    if (targetId) {
      this.dataPoints.set(targetId, []);
      this.events = this.events.filter((e) => e.targetId !== targetId);
    } else {
      this.dataPoints.clear();
      this.events = [];
    }
    this.saveData();
  }
  isMonitorRunning() {
    return this.isRunning;
  }
}
const monitor = new NetworkMonitor();
function setMonitorWindow(window) {
  monitor.setMainWindow(window);
}
electron.ipcMain.handle("monitor-start", async () => {
  await monitor.start();
  return { success: true };
});
electron.ipcMain.handle("monitor-stop", () => {
  monitor.stop();
  return { success: true };
});
electron.ipcMain.handle("monitor-get-config", () => {
  return monitor.getConfig();
});
electron.ipcMain.handle("monitor-update-config", (_event, config) => {
  return monitor.updateConfig(config);
});
electron.ipcMain.handle("monitor-add-target", (_event, target) => {
  return monitor.addTarget(target);
});
electron.ipcMain.handle("monitor-remove-target", (_event, targetId) => {
  return monitor.removeTarget(targetId);
});
electron.ipcMain.handle("monitor-update-target", (_event, targetId, updates) => {
  return monitor.updateTarget(targetId, updates);
});
electron.ipcMain.handle("monitor-get-status", () => {
  return { running: monitor.isMonitorRunning() };
});
electron.ipcMain.handle("monitor-get-target-stats", (_event, targetId, timeRange) => {
  return monitor.calculateTargetStats(targetId, timeRange);
});
electron.ipcMain.handle("monitor-get-all-stats", (_event, timeRange) => {
  return monitor.getAllTargetsStats(timeRange);
});
electron.ipcMain.handle("monitor-get-data", (_event, targetId, timeRange) => {
  return monitor.getDataPoints(targetId, timeRange);
});
electron.ipcMain.handle("monitor-get-all-data", (_event, timeRange) => {
  return monitor.getAllDataPoints(timeRange);
});
electron.ipcMain.handle("monitor-get-events", (_event, targetId, limit) => {
  return monitor.getEvents(targetId, limit);
});
electron.ipcMain.handle("monitor-get-target-report", (_event, targetId, startTime, endTime) => {
  return monitor.generateTargetReport(targetId, startTime, endTime);
});
electron.ipcMain.handle("monitor-clear-data", (_event, targetId) => {
  monitor.clearData(targetId);
  return { success: true };
});
electron.ipcMain.handle("get-local-ip-info", async () => {
  const interfaces = os.networkInterfaces();
  const ipv4 = [];
  const ipv6 = [];
  let primaryMac = "";
  const interfaceList = [];
  for (const [name, nets] of Object.entries(interfaces)) {
    if (!nets) continue;
    for (const net of nets) {
      interfaceList.push({
        name,
        address: net.address,
        netmask: net.netmask,
        family: net.family,
        mac: net.mac,
        internal: net.internal
      });
      if (!net.internal) {
        if (net.family === "IPv4") {
          ipv4.push(net.address);
          if (!primaryMac && net.mac !== "00:00:00:00:00:00") {
            primaryMac = net.mac;
          }
        } else if (net.family === "IPv6") {
          ipv6.push(net.address);
        }
      }
    }
  }
  return {
    ipv4,
    ipv6,
    mac: primaryMac,
    interfaces: interfaceList
  };
});
electron.ipcMain.handle("get-public-ip", async () => {
  try {
    const response = await axios.get("https://api.ipify.org?format=json", {
      timeout: 5e3
    });
    return response.data.ip;
  } catch {
    try {
      const response = await axios.get("https://api.ip.sb/jsonip", {
        timeout: 5e3
      });
      return response.data.ip;
    } catch {
      return null;
    }
  }
});
const historyFile = path.join(electron.app.getPath("userData"), "query-history.json");
function loadHistory() {
  try {
    if (fs.existsSync(historyFile)) {
      const data = fs.readFileSync(historyFile, "utf-8");
      return JSON.parse(data);
    }
  } catch {
    return [];
  }
  return [];
}
function saveHistory(history) {
  try {
    fs.writeFileSync(historyFile, JSON.stringify(history, null, 2));
  } catch (error) {
    console.error("Failed to save history:", error);
  }
}
electron.ipcMain.handle("query-ip-location", async (_event, ip) => {
  try {
    const response = await axios.get(`http://ip-api.com/json/${ip}`, {
      params: {
        fields: "status,country,regionName,city,isp,lat,lon,timezone,query"
      },
      timeout: 5e3
    });
    if (response.data.status === "success") {
      const result = {
        ip: response.data.query,
        country: response.data.country,
        region: response.data.regionName,
        city: response.data.city,
        isp: response.data.isp,
        latitude: response.data.lat,
        longitude: response.data.lon,
        timezone: response.data.timezone
      };
      const history = loadHistory();
      history.unshift({
        id: Date.now().toString(),
        type: "ip",
        query: ip,
        result,
        timestamp: Date.now()
      });
      saveHistory(history.slice(0, 100));
      return result;
    }
    return null;
  } catch {
    try {
      const response = await axios.get(`https://ip.sb/geoip/${ip}`, {
        timeout: 5e3
      });
      const data = response.data;
      return {
        ip: data.ip,
        country: data.country || "",
        region: data.region || "",
        city: data.city || "",
        isp: data.organization || "",
        latitude: data.latitude,
        longitude: data.longitude,
        timezone: data.timezone
      };
    } catch {
      return null;
    }
  }
});
electron.ipcMain.handle("get-history", async () => {
  return loadHistory();
});
electron.ipcMain.handle("clear-history", async () => {
  saveHistory([]);
});
electron.ipcMain.handle("ping", async (_event, host, count = 4) => {
  return new Promise((resolve) => {
    const isWindows = process.platform === "win32";
    const args = isWindows ? ["-n", count.toString(), host] : ["-c", count.toString(), host];
    const pingProcess = child_process.spawn("ping", args);
    let output = "";
    pingProcess.stdout.on("data", (data) => {
      output += data.toString();
    });
    pingProcess.stderr.on("data", (data) => {
      output += data.toString();
    });
    pingProcess.on("close", (code) => {
      const results = [];
      let min = 0, max = 0, avg = 0;
      let packetLoss = 0;
      let ttl;
      if (isWindows) {
        const timeMatches = output.match(/时间[=<](\d+)ms/g) || output.match(/time[=<](\d+)ms/gi);
        if (timeMatches) {
          timeMatches.forEach((match, index) => {
            const timeMatch = match.match(/(\d+)/);
            if (timeMatch) {
              results.push({ seq: index + 1, time: parseInt(timeMatch[1]) });
            }
          });
        }
        const lossMatch = output.match(/(\d+)%.*丢失/) || output.match(/(\d+)%.*lost/i);
        if (lossMatch) {
          packetLoss = parseInt(lossMatch[1]);
        }
        const ttlMatch = output.match(/TTL=(\d+)/i);
        if (ttlMatch) {
          ttl = parseInt(ttlMatch[1]);
        }
        const statsMatch = output.match(/最小 = (\d+)ms.*最大 = (\d+)ms.*平均 = (\d+)ms/i) || output.match(/Minimum = (\d+)ms.*Maximum = (\d+)ms.*Average = (\d+)ms/i);
        if (statsMatch) {
          min = parseInt(statsMatch[1]);
          max = parseInt(statsMatch[2]);
          avg = parseInt(statsMatch[3]);
        }
      } else {
        const timeMatches = output.match(/time=(\d+\.?\d*)\s*ms/gi);
        if (timeMatches) {
          timeMatches.forEach((match, index) => {
            const timeMatch = match.match(/(\d+\.?\d*)/);
            if (timeMatch) {
              results.push({ seq: index + 1, time: parseFloat(timeMatch[1]) });
            }
          });
        }
        const lossMatch = output.match(/(\d+)%\s*packet loss/i);
        if (lossMatch) {
          packetLoss = parseInt(lossMatch[1]);
        }
        const ttlMatch = output.match(/ttl=(\d+)/i);
        if (ttlMatch) {
          ttl = parseInt(ttlMatch[1]);
        }
        const statsMatch = output.match(/min\/avg\/max\/mdev = ([\d.]+)\/([\d.]+)\/([\d.]+)/);
        if (statsMatch) {
          min = parseFloat(statsMatch[1]);
          avg = parseFloat(statsMatch[2]);
          max = parseFloat(statsMatch[3]);
        }
      }
      if (results.length > 0 && min === 0) {
        const times = results.map((r) => r.time);
        min = Math.min(...times);
        max = Math.max(...times);
        avg = times.reduce((a, b) => a + b, 0) / times.length;
      }
      resolve({
        host,
        alive: code === 0 && results.length > 0,
        time: avg,
        ttl,
        packetLoss,
        min,
        max,
        avg,
        results
      });
    });
  });
});
const dnsLookup = util.promisify(dns.lookup);
const dnsResolve = util.promisify(dns.resolve);
electron.ipcMain.handle("tracert", async (_event, host) => {
  return new Promise((resolve) => {
    const isWindows = process.platform === "win32";
    const args = isWindows ? ["-d", host] : ["-n", "30", host];
    const command = isWindows ? "tracert" : "traceroute";
    const tracertProcess = child_process.spawn(command, args);
    const hops = [];
    let output = "";
    tracertProcess.stdout.on("data", (data) => {
      output += data.toString();
    });
    tracertProcess.on("close", () => {
      const lines = output.split("\n");
      if (isWindows) {
        lines.forEach((line) => {
          const match = line.match(/^\s*(\d+)\s+(?:\*|\d+\s*ms)\s+(?:\*|\d+\s*ms)\s+(?:\*|\d+\s*ms)\s+([\d.]+|[\da-f:]+|\*)/i);
          if (match) {
            const hop = parseInt(match[1]);
            const ip = match[2];
            if (ip !== "*" && ip) {
              const timeMatch = line.match(/(\d+)\s*ms/);
              hops.push({
                hop,
                ip,
                time: timeMatch ? parseInt(timeMatch[1]) : 0
              });
            }
          }
        });
      } else {
        lines.forEach((line) => {
          const match = line.match(/^\s*(\d+)\s+(?:\*|[\d.]+\s*ms)\s+(?:\*|[\d.]+\s*ms)\s+(?:\*|[\d.]+\s*ms)\s+([\d.]+|[\da-f:]+|\*)/i);
          if (match) {
            const hop = parseInt(match[1]);
            const ip = match[2];
            if (ip !== "*" && ip) {
              const timeMatch = line.match(/([\d.]+)\s*ms/);
              hops.push({
                hop,
                ip,
                time: timeMatch ? parseFloat(timeMatch[1]) : 0
              });
            }
          }
        });
      }
      resolve(hops);
    });
    tracertProcess.on("error", () => {
      resolve([]);
    });
  });
});
electron.ipcMain.handle("dns-lookup", async (_event, domain, type = "A") => {
  const records = [];
  try {
    if (type === "A") {
      const result = await dnsLookup(domain, { family: 4 });
      records.push({ type: "A", name: domain, value: result.address });
    } else if (type === "AAAA") {
      const result = await dnsLookup(domain, { family: 6 });
      records.push({ type: "AAAA", name: domain, value: result.address });
    } else if (type === "MX") {
      const mxRecords = await dnsResolve(domain, "MX");
      mxRecords.forEach((mx) => {
        records.push({ type: "MX", name: domain, value: mx.exchange, ttl: mx.priority });
      });
    } else if (type === "NS") {
      const nsRecords = await dnsResolve(domain, "NS");
      nsRecords.forEach((ns) => {
        records.push({ type: "NS", name: domain, value: ns });
      });
    } else if (type === "TXT") {
      const txtRecords = await dnsResolve(domain, "TXT");
      txtRecords.forEach((txt) => {
        records.push({ type: "TXT", name: domain, value: txt.join("") });
      });
    } else if (type === "CNAME") {
      const cnameRecords = await dnsResolve(domain, "CNAME");
      cnameRecords.forEach((cname) => {
        records.push({ type: "CNAME", name: domain, value: cname });
      });
    }
  } catch (error) {
    console.error("DNS lookup error:", error);
  }
  return records;
});
electron.ipcMain.handle("whois", async (_event, domain) => {
  return new Promise((resolve) => {
    const whoisProcess = child_process.spawn("whois", [domain]);
    let output = "";
    whoisProcess.stdout.on("data", (data) => {
      output += data.toString();
    });
    whoisProcess.on("close", () => {
      const result = {
        domain,
        registrar: "",
        createdDate: "",
        updatedDate: "",
        expiryDate: "",
        nameservers: [],
        status: ""
      };
      const registrarMatch = output.match(/Registrar:\s*(.+)/i) || output.match(/Registrar Name:\s*(.+)/i);
      if (registrarMatch) {
        result.registrar = registrarMatch[1].trim();
      }
      const createdMatch = output.match(/Creation Date:\s*(.+)/i) || output.match(/Created:\s*(.+)/i);
      if (createdMatch) {
        result.createdDate = createdMatch[1].trim();
      }
      const updatedMatch = output.match(/Updated Date:\s*(.+)/i) || output.match(/Last Modified:\s*(.+)/i);
      if (updatedMatch) {
        result.updatedDate = updatedMatch[1].trim();
      }
      const expiryMatch = output.match(/Registry Expiry Date:\s*(.+)/i) || output.match(/Expiry Date:\s*(.+)/i);
      if (expiryMatch) {
        result.expiryDate = expiryMatch[1].trim();
      }
      const nsMatches = output.matchAll(/Name Server:\s*(.+)/gi);
      for (const match of nsMatches) {
        result.nameservers.push(match[1].trim());
      }
      const statusMatch = output.match(/Status:\s*(.+)/i);
      if (statusMatch) {
        result.status = statusMatch[1].trim();
      }
      resolve(result);
    });
    whoisProcess.on("error", () => {
      resolve(null);
    });
  });
});
const __dirname$1 = path.dirname(url.fileURLToPath(require("url").pathToFileURL(__filename).href));
const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
let mainWindow = null;
let floatingWindow = null;
function createWindow() {
  mainWindow = new electron.BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname$1, "../preload/index.js"),
      nodeIntegration: false,
      contextIsolation: true
    },
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 15, y: 15 }
  });
  setMonitorWindow(mainWindow);
  if (VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname$1, "../renderer/index.html"));
  }
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}
function createFloatingWindow() {
  if (floatingWindow) {
    floatingWindow.show();
    floatingWindow.focus();
    return;
  }
  const { width } = electron.screen.getPrimaryDisplay().workAreaSize;
  floatingWindow = new electron.BrowserWindow({
    width: 180,
    height: 80,
    x: width - 200,
    y: 50,
    frame: false,
    alwaysOnTop: true,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname$1, "../preload/index.js"),
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  if (VITE_DEV_SERVER_URL) {
    floatingWindow.loadURL(VITE_DEV_SERVER_URL + "#floating");
  } else {
    floatingWindow.loadFile(path.join(__dirname$1, "../renderer/index.html"), { hash: "floating" });
  }
  floatingWindow.on("closed", () => {
    floatingWindow = null;
  });
}
electron.ipcMain.handle("toggle-floating-window", () => {
  if (floatingWindow) {
    if (floatingWindow.isVisible()) {
      floatingWindow.hide();
      return { visible: false };
    } else {
      floatingWindow.show();
      floatingWindow.focus();
      return { visible: true };
    }
  } else {
    createFloatingWindow();
    return { visible: true };
  }
});
electron.ipcMain.handle("close-floating-window", () => {
  if (floatingWindow) {
    floatingWindow.close();
    floatingWindow = null;
  }
  return { success: true };
});
electron.ipcMain.handle("get-floating-status", () => {
  return { visible: floatingWindow?.isVisible() ?? false };
});
electron.app.whenReady().then(() => {
  createWindow();
  electron.app.on("activate", () => {
    if (electron.BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});
electron.app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    electron.app.quit();
  }
});
