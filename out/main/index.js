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
const DEFAULT_CONFIG = {
  targets: [
    { id: "gateway", name: "本地网关", address: "192.168.1.1", enabled: true },
    { id: "google-dns", name: "Google DNS", address: "8.8.8.8", enabled: true },
    { id: "china-dns", name: "阿里DNS", address: "114.114.114.114", enabled: true }
  ],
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
  dataPoints = [];
  events = [];
  lastIP = "";
  lastInterface = "";
  mainWindow = null;
  targetStates = /* @__PURE__ */ new Map();
  startTime = 0;
  constructor() {
    this.ensureDataDir();
    this.loadData();
    this.loadConfig();
    this.initTargetStates();
    this.startNetworkChangeDetection();
  }
  ensureDataDir() {
    if (!fs__namespace.existsSync(DATA_DIR)) {
      fs__namespace.mkdirSync(DATA_DIR, { recursive: true });
    }
  }
  loadData() {
    try {
      if (fs__namespace.existsSync(DATA_FILE)) {
        const data = JSON.parse(fs__namespace.readFileSync(DATA_FILE, "utf-8"));
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1e3;
        this.dataPoints = (data.dataPoints || []).filter((p) => p.timestamp > oneDayAgo);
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
        this.config = { ...DEFAULT_CONFIG, ...savedConfig };
        if (!this.config.targets || this.config.targets.length === 0) {
          this.config.targets = DEFAULT_CONFIG.targets;
        }
      }
    } catch (error) {
      console.error("Failed to load config:", error);
    }
  }
  saveData() {
    try {
      fs__namespace.writeFileSync(DATA_FILE, JSON.stringify({ dataPoints: this.dataPoints }));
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
  initTargetStates() {
    this.targetStates.clear();
    for (const target of this.config.targets) {
      if (target.enabled) {
        this.targetStates.set(target.id, {
          target,
          consecutiveFailures: 0,
          wasDisconnected: false,
          lastLatency: null
        });
      }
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
    this.saveConfig();
    this.initTargetStates();
    return this.getConfig();
  }
  addTarget(target) {
    const newTarget = {
      ...target,
      id: `target-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    };
    this.config.targets.push(newTarget);
    this.saveConfig();
    this.initTargetStates();
    return newTarget;
  }
  removeTarget(targetId) {
    const index = this.config.targets.findIndex((t) => t.id === targetId);
    if (index > -1) {
      this.config.targets.splice(index, 1);
      this.saveConfig();
      this.initTargetStates();
      return true;
    }
    return false;
  }
  updateTarget(targetId, updates) {
    const target = this.config.targets.find((t) => t.id === targetId);
    if (target) {
      Object.assign(target, updates);
      this.saveConfig();
      this.initTargetStates();
      return target;
    }
    return null;
  }
  async start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.startTime = Date.now();
    this.initTargetStates();
    await this.captureInitialState();
    this.runPingCycle();
    this.intervalId = setInterval(() => this.runPingCycle(), this.config.interval);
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
      this.addEvent("network", "network_change", `网络切换: ${this.lastIP} -> ${currentIP}`, "info", changeInfo);
    }
    this.lastIP = currentIP;
    this.lastInterface = currentInterface;
  }
  async runPingCycle() {
    const enabledTargets = this.config.targets.filter((t) => t.enabled);
    if (enabledTargets.length === 0) return;
    const pingPromises = enabledTargets.map((target) => this.pingTarget(target));
    await Promise.all(pingPromises);
    this.sendToRenderer("monitor-data", {
      dataPoints: this.dataPoints.slice(-enabledTargets.length),
      stats: this.calculateStats()
    });
  }
  async pingTarget(target) {
    const isWindows = process.platform === "win32";
    const args = isWindows ? ["-n", "1", "-w", "2000", target.address] : ["-c", "1", "-W", "2", target.address];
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
        const state = this.targetStates.get(target.id);
        if (state) {
          this.processPingResult(target, state, success, latency, now);
        }
        resolve();
      });
      pingProcess.on("error", () => {
        const now = Date.now();
        const state = this.targetStates.get(target.id);
        if (state) {
          this.processPingResult(target, state, false, null, now);
        }
        resolve();
      });
    });
  }
  processPingResult(target, state, success, latency, timestamp) {
    if (success && latency !== null) {
      state.consecutiveFailures = 0;
      state.lastLatency = latency;
      if (state.wasDisconnected) {
        state.wasDisconnected = false;
        this.addEvent(target.id, "reconnect", `${target.name} 已恢复连接`, "info");
        this.sendAlert("网络恢复", `${target.name} (${target.address}) 已恢复连接`);
      }
      if (latency > this.config.latencyThreshold) {
        this.addEvent(target.id, "high_latency", `${target.name} 高延迟: ${latency.toFixed(1)}ms`, "warning");
        if (this.config.alertEnabled) {
          this.sendAlert("高延迟警告", `${target.name} 延迟 ${latency.toFixed(1)}ms 超过阈值`);
        }
      }
    } else {
      state.consecutiveFailures++;
      if (!state.wasDisconnected && state.consecutiveFailures >= 3) {
        state.wasDisconnected = true;
        this.addEvent(target.id, "disconnect", `${target.name} 连接断开`, "error");
        this.sendAlert("网络断开", `${target.name} (${target.address}) 无法连接`);
      }
    }
    const dataPoint = {
      targetId: target.id,
      timestamp,
      latency,
      success,
      packetLoss: state.consecutiveFailures > 0 ? 100 : 0
    };
    this.dataPoints.push(dataPoint);
    this.pruneOldData();
    this.saveData();
  }
  pruneOldData() {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1e3;
    this.dataPoints = this.dataPoints.filter((p) => p.timestamp > oneDayAgo);
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1e3;
    this.events = this.events.filter((e) => e.timestamp > sevenDaysAgo);
  }
  addEvent(targetId, type, details, severity, extraInfo) {
    const event = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      targetId,
      type,
      timestamp: Date.now(),
      details,
      severity
    };
    this.events.push(event);
    this.pruneOldData();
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
  calculateStats(timeRange) {
    const now = Date.now();
    const startTime = timeRange ? now - timeRange : this.startTime || now - 24 * 60 * 60 * 1e3;
    const relevantPoints = this.dataPoints.filter((p) => p.timestamp >= startTime);
    const targetStats = [];
    let totalAvailability = 0;
    let enabledTargetCount = 0;
    for (const target of this.config.targets) {
      if (!target.enabled) continue;
      enabledTargetCount++;
      const targetPoints = relevantPoints.filter((p) => p.targetId === target.id);
      const state = this.targetStates.get(target.id);
      if (targetPoints.length === 0) {
        targetStats.push({
          targetId: target.id,
          targetName: target.name,
          targetAddress: target.address,
          uptime: 0,
          avgLatency: 0,
          minLatency: 0,
          maxLatency: 0,
          packetLossRate: 0,
          totalPings: 0,
          successfulPings: 0,
          availability: 100,
          currentStatus: "normal",
          currentLatency: state?.lastLatency || null
        });
        continue;
      }
      const successfulPings = targetPoints.filter((p) => p.success).length;
      const totalPings = targetPoints.length;
      const latencies = targetPoints.filter((p) => p.latency !== null).map((p) => p.latency);
      const avgLatency = latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
      const availability = successfulPings / totalPings * 100;
      totalAvailability += availability;
      let currentStatus = "normal";
      if (state?.wasDisconnected) {
        currentStatus = "error";
      } else if (state?.lastLatency && state.lastLatency > this.config.latencyThreshold) {
        currentStatus = "warning";
      }
      targetStats.push({
        targetId: target.id,
        targetName: target.name,
        targetAddress: target.address,
        uptime: now - targetPoints[0].timestamp,
        avgLatency,
        minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
        maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
        packetLossRate: (totalPings - successfulPings) / totalPings * 100,
        totalPings,
        successfulPings,
        availability,
        currentStatus,
        currentLatency: state?.lastLatency || null
      });
    }
    return {
      targets: targetStats,
      overallUptime: this.startTime ? now - this.startTime : 0,
      overallAvailability: enabledTargetCount > 0 ? totalAvailability / enabledTargetCount : 100
    };
  }
  getDataPoints(timeRange) {
    const now = Date.now();
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1e3;
    return this.dataPoints.filter((p) => p.timestamp >= startTime);
  }
  getEvents(limit) {
    const sorted = [...this.events].sort((a, b) => b.timestamp - a.timestamp);
    return limit ? sorted.slice(0, limit) : sorted;
  }
  getTargetEvents(targetId, limit) {
    const targetEvents = this.events.filter((e) => e.targetId === targetId || e.targetId === "network");
    const sorted = targetEvents.sort((a, b) => b.timestamp - a.timestamp);
    return limit ? sorted.slice(0, limit) : sorted;
  }
  generateReport(startTime, endTime) {
    const dataPoints = this.dataPoints.filter(
      (p) => p.timestamp >= startTime && p.timestamp <= endTime
    );
    const events = this.events.filter(
      (e) => e.timestamp >= startTime && e.timestamp <= endTime
    );
    const targetReports = [];
    for (const target of this.config.targets) {
      const targetPoints = dataPoints.filter((p) => p.targetId === target.id);
      const targetEvents = events.filter((e) => e.targetId === target.id);
      const successfulPings = targetPoints.filter((p) => p.success).length;
      const totalPings = targetPoints.length;
      const latencies = targetPoints.filter((p) => p.latency !== null).map((p) => p.latency);
      const state = this.targetStates.get(target.id);
      const stats = {
        targetId: target.id,
        targetName: target.name,
        targetAddress: target.address,
        uptime: endTime - startTime,
        avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
        minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
        maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
        packetLossRate: totalPings > 0 ? (totalPings - successfulPings) / totalPings * 100 : 0,
        totalPings,
        successfulPings,
        availability: totalPings > 0 ? successfulPings / totalPings * 100 : 100,
        currentStatus: state?.wasDisconnected ? "error" : "normal",
        currentLatency: state?.lastLatency || null
      };
      targetReports.push({
        targetId: target.id,
        targetName: target.name,
        targetAddress: target.address,
        stats,
        events: targetEvents,
        dataPoints: targetPoints
      });
    }
    return {
      startTime,
      endTime,
      targetReports
    };
  }
  clearData() {
    this.dataPoints = [];
    this.events = [];
    this.saveData();
  }
  isMonitorRunning() {
    return this.isRunning;
  }
  getTargets() {
    return [...this.config.targets];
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
electron.ipcMain.handle("monitor-get-status", () => {
  return { running: monitor.isMonitorRunning() };
});
electron.ipcMain.handle("monitor-get-stats", (_event, timeRange) => {
  return monitor.calculateStats(timeRange);
});
electron.ipcMain.handle("monitor-get-data", (_event, timeRange) => {
  return monitor.getDataPoints(timeRange);
});
electron.ipcMain.handle("monitor-get-events", (_event, limit) => {
  return monitor.getEvents(limit);
});
electron.ipcMain.handle("monitor-get-target-events", (_event, targetId, limit) => {
  return monitor.getTargetEvents(targetId, limit);
});
electron.ipcMain.handle("monitor-get-report", (_event, startTime, endTime) => {
  return monitor.generateReport(startTime, endTime);
});
electron.ipcMain.handle("monitor-clear-data", () => {
  monitor.clearData();
  return { success: true };
});
electron.ipcMain.handle("monitor-get-targets", () => {
  return monitor.getTargets();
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
