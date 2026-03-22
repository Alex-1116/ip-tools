"use strict";
const electron = require("electron");
const path = require("path");
const url = require("url");
const os = require("os");
const axios = require("axios");
const fs = require("fs");
const child_process = require("child_process");
const dns = require("dns");
const util = require("util");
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
const __dirname$2 = path.dirname(url.fileURLToPath(require("url").pathToFileURL(__filename).href));
const VITE_DEV_SERVER_URL$1 = process.env["VITE_DEV_SERVER_URL"];
class NetworkMonitorService {
  constructor() {
    this.isRunning = false;
    this.pingInterval = null;
    this.monitorData = [];
    this.events = [];
    this.settings = {
      enabled: false,
      host: "8.8.8.8",
      interval: 2e3,
      alertEnabled: true,
      latencyThreshold: 100,
      packetLossThreshold: 10,
      soundAlert: true
    };
    this.floatingConfig = {
      enabled: false,
      position: { x: 20, y: 20 },
      size: { width: 200, height: 60 },
      alwaysOnTop: true
    };
    this.stats = {
      availability: 100,
      avgLatency: 0,
      minLatency: 0,
      maxLatency: 0,
      totalPackets: 0,
      lostPackets: 0,
      startTime: Date.now()
    };
    this.previousIPs = [];
    this.previousInterfaces = [];
    this.alertCooldown = false;
    this.mainWindow = null;
    this.floatingWindow = null;
    this.loadSettings();
    this.loadData();
    this.checkNetworkChanges();
  }
  setMainWindow(window) {
    this.mainWindow = window;
  }
  loadSettings() {
    try {
      const saved = electron.app.getPath("userData");
      const fs2 = require("fs");
      const path2 = require("path");
      const settingsPath = path2.join(saved, "monitor-settings.json");
      if (fs2.existsSync(settingsPath)) {
        const data = fs2.readFileSync(settingsPath, "utf-8");
        this.settings = JSON.parse(data);
      }
    } catch (e) {
      console.log("Using default monitor settings");
    }
  }
  saveSettings() {
    try {
      const saved = electron.app.getPath("userData");
      const fs2 = require("fs");
      const path2 = require("path");
      const settingsPath = path2.join(saved, "monitor-settings.json");
      fs2.writeFileSync(settingsPath, JSON.stringify(this.settings, null, 2));
    } catch (e) {
      console.error("Failed to save monitor settings");
    }
  }
  loadData() {
    try {
      const saved = electron.app.getPath("userData");
      const fs2 = require("fs");
      const path2 = require("path");
      const dataPath = path2.join(saved, "monitor-data.json");
      if (fs2.existsSync(dataPath)) {
        const data = JSON.parse(fs2.readFileSync(dataPath, "utf-8"));
        this.monitorData = data.monitorData || [];
        this.events = data.events || [];
      }
    } catch (e) {
      console.log("No saved monitor data found");
    }
  }
  saveData() {
    try {
      const saved = electron.app.getPath("userData");
      const fs2 = require("fs");
      const path2 = require("path");
      const dataPath = path2.join(saved, "monitor-data.json");
      const now = Date.now();
      const oneDayAgo = now - 24 * 60 * 60 * 1e3;
      const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1e3;
      const filteredData = this.monitorData.filter((d) => d.timestamp > oneDayAgo);
      const filteredEvents = this.events.filter((e) => e.timestamp > sevenDaysAgo);
      fs2.writeFileSync(dataPath, JSON.stringify({
        monitorData: filteredData,
        events: filteredEvents
      }, null, 2));
    } catch (e) {
      console.error("Failed to save monitor data");
    }
  }
  async pingHost(host) {
    return new Promise((resolve) => {
      const isWindows = process.platform === "win32";
      const args = isWindows ? ["-n", "1", "-w", "2000", host] : ["-c", "1", "-W", "2", host];
      const pingProcess = child_process.spawn("ping", args);
      let output = "";
      pingProcess.stdout.on("data", (data) => {
        output += data.toString();
      });
      pingProcess.stderr.on("data", (data) => {
        output += data.toString();
      });
      pingProcess.on("close", () => {
        let alive = false;
        let time = 0;
        let packetLoss = 100;
        if (isWindows) {
          const timeMatch = output.match(/时间[=<](\d+)ms/) || output.match(/time[=<](\d+)ms/i);
          if (timeMatch) {
            time = parseInt(timeMatch[1]);
            alive = true;
            packetLoss = 0;
          }
        } else {
          const timeMatch = output.match(/time=(\d+\.?\d*)\s*ms/i);
          if (timeMatch) {
            time = parseFloat(timeMatch[1]);
            alive = true;
            packetLoss = 0;
          }
        }
        resolve({ alive, time, packetLoss });
      });
      setTimeout(() => {
        pingProcess.kill();
        resolve({ alive: false, time: 0, packetLoss: 100 });
      }, 3e3);
    });
  }
  async doPing() {
    if (!this.isRunning)
      return;
    try {
      const result = await this.pingHost(this.settings.host);
      const data = {
        host: this.settings.host,
        alive: result.alive,
        time: result.time,
        timestamp: Date.now(),
        packetLoss: result.packetLoss
      };
      this.monitorData.push(data);
      this.stats.totalPackets++;
      if (!result.alive) {
        this.stats.lostPackets++;
      }
      this.updateStats();
      this.checkAlerts(data);
      this.notifyRenderer("network-monitor-data", data);
      if (this.monitorData.length % 10 === 0) {
        this.saveData();
      }
    } catch (error) {
      console.error("Ping error:", error);
    }
  }
  updateStats() {
    const recentData = this.monitorData.slice(-100);
    if (recentData.length === 0)
      return;
    const successfulPings = recentData.filter((d) => d.alive && d.time > 0);
    const times = successfulPings.map((d) => d.time);
    this.stats.availability = successfulPings.length / recentData.length * 100;
    this.stats.avgLatency = times.length > 0 ? times.reduce((a, b) => a + b, 0) / times.length : 0;
    this.stats.minLatency = times.length > 0 ? Math.min(...times) : 0;
    this.stats.maxLatency = times.length > 0 ? Math.max(...times) : 0;
  }
  checkAlerts(data) {
    if (!this.settings.alertEnabled || this.alertCooldown)
      return;
    let shouldAlert = false;
    let alertMessage = "";
    let alertType = null;
    if (!data.alive) {
      shouldAlert = true;
      alertMessage = "网络连接断开 - 无法连接到 " + this.settings.host;
      alertType = "disconnect";
    } else if (data.time > this.settings.latencyThreshold && this.settings.latencyThreshold > 0) {
      shouldAlert = true;
      alertMessage = "高延迟警告 - 当前延迟: " + data.time.toFixed(0) + "ms";
      alertType = "high-latency";
    } else if (data.packetLoss >= this.settings.packetLossThreshold && this.settings.packetLossThreshold > 0) {
      shouldAlert = true;
      alertMessage = "高丢包率警告 - 当前丢包率: " + data.packetLoss + "%";
      alertType = "high-loss";
    }
    if (shouldAlert && alertType) {
      this.sendNotification("网络监控告警", alertMessage);
      this.addEvent(alertType, alertMessage, { latency: data.time, packetLoss: data.packetLoss });
      this.alertCooldown = true;
      setTimeout(() => {
        this.alertCooldown = false;
      }, 1e4);
    }
  }
  sendNotification(title, message) {
    if (electron.Notification.isSupported()) {
      const notification = new electron.Notification({
        title,
        body: message,
        silent: !this.settings.soundAlert
      });
      notification.show();
    }
  }
  addEvent(type, message, details) {
    const event = {
      id: Date.now().toString(),
      type,
      message,
      timestamp: Date.now(),
      details
    };
    this.events.unshift(event);
    this.notifyRenderer("network-monitor-event", event);
  }
  notifyRenderer(channel, data) {
    this.broadcastToWindows(channel, data);
  }
  checkNetworkChanges() {
    setInterval(() => {
      const interfaces = os.networkInterfaces();
      const currentIPs = [];
      const currentInterfaceNames = [];
      Object.entries(interfaces).forEach(([name, iface]) => {
        if (iface) {
          iface.forEach((info) => {
            if (!info.internal && info.family === "IPv4") {
              currentIPs.push(info.address);
              currentInterfaceNames.push(name);
            }
          });
        }
      });
      const ipChanged = JSON.stringify(this.previousIPs.sort()) !== JSON.stringify(currentIPs.sort());
      const interfaceChanged = JSON.stringify(this.previousInterfaces.sort()) !== JSON.stringify(currentInterfaceNames.sort());
      if (ipChanged && this.previousIPs.length > 0) {
        const oldIPs = this.previousIPs.filter((ip) => !currentIPs.includes(ip));
        const newIPs = currentIPs.filter((ip) => !this.previousIPs.includes(ip));
        this.addEvent("ip-change", "IP地址变更 - 新IP: " + newIPs.join(", "), {
          oldIPs: this.previousIPs,
          newIPs: currentIPs
        });
        this.notifyRenderer("network-changed", { type: "ip-change", oldIPs, newIPs });
      }
      if (interfaceChanged && this.previousInterfaces.length > 0) {
        this.addEvent("switch", "网络接口变更", {
          oldInterfaces: this.previousInterfaces,
          newInterfaces: currentInterfaceNames
        });
        this.notifyRenderer("network-changed", { type: "switch" });
      }
      this.previousIPs = currentIPs;
      this.previousInterfaces = currentInterfaceNames;
    }, 5e3);
  }
  start() {
    if (this.isRunning)
      return;
    this.isRunning = true;
    this.stats.startTime = Date.now();
    this.doPing();
    this.pingInterval = setInterval(() => this.doPing(), this.settings.interval);
    this.addEvent("connect", "开始监控 " + this.settings.host);
  }
  stop() {
    this.isRunning = false;
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.saveData();
    this.addEvent("disconnect", "停止监控");
  }
  getMonitorData(timeRange = 15) {
    const now = Date.now();
    const startTime = now - timeRange * 60 * 1e3;
    return this.monitorData.filter((d) => d.timestamp > startTime);
  }
  getEvents() {
    return this.events.slice(0, 100);
  }
  getStats() {
    return this.stats;
  }
  getSettings() {
    return this.settings;
  }
  updateSettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.saveSettings();
    if (this.isRunning && this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = setInterval(() => this.doPing(), this.settings.interval);
    }
  }
  isMonitorRunning() {
    return this.isRunning;
  }
  createFloatingWindow() {
    if (this.floatingWindow && !this.floatingWindow.isDestroyed()) {
      this.floatingWindow.show();
      return;
    }
    this.floatingWindow = new electron.BrowserWindow({
      width: this.floatingConfig.size.width,
      height: this.floatingConfig.size.height,
      x: this.floatingConfig.position.x,
      y: this.floatingConfig.position.y,
      frame: false,
      transparent: true,
      alwaysOnTop: this.floatingConfig.alwaysOnTop,
      skipTaskbar: true,
      movable: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      closable: true,
      focusable: false,
      webPreferences: {
        preload: path.join(__dirname$2, "../preload/index.js"),
        nodeIntegration: false,
        contextIsolation: true
      }
    });
    if (VITE_DEV_SERVER_URL$1) {
      this.floatingWindow.loadURL(VITE_DEV_SERVER_URL$1 + "/index-floating.html");
    } else {
      this.floatingWindow.loadFile(path.join(__dirname$2, "../renderer/index-floating.html"));
    }
    this.floatingWindow.on("move", () => {
      const [x, y] = this.floatingWindow.getPosition();
      this.floatingConfig.position = { x, y };
    });
    this.floatingWindow.on("closed", () => {
      this.floatingWindow = null;
    });
  }
  closeFloatingWindow() {
    if (this.floatingWindow && !this.floatingWindow.isDestroyed()) {
      this.floatingWindow.close();
      this.floatingWindow = null;
    }
  }
  toggleFloatingWindow() {
    if (this.floatingWindow && !this.floatingWindow.isDestroyed()) {
      this.closeFloatingWindow();
    } else {
      this.createFloatingWindow();
    }
  }
  showMainWindow() {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.show();
      this.mainWindow.focus();
    }
  }
  getFloatingConfig() {
    return this.floatingConfig;
  }
  updateFloatingConfig(config) {
    this.floatingConfig = { ...this.floatingConfig, ...config };
    if (this.floatingWindow && !this.floatingWindow.isDestroyed()) {
      this.floatingWindow.setAlwaysOnTop(this.floatingConfig.alwaysOnTop);
    }
  }
  broadcastToWindows(channel, data) {
    const windows = electron.BrowserWindow.getAllWindows();
    windows.forEach((win) => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, data);
      }
    });
  }
}
const monitorService = new NetworkMonitorService();
electron.ipcMain.handle("network-monitor-start", () => {
  monitorService.start();
  return { success: true };
});
electron.ipcMain.handle("network-monitor-stop", () => {
  monitorService.stop();
  return { success: true };
});
electron.ipcMain.handle("network-monitor-data", (_event, timeRange) => {
  return monitorService.getMonitorData(timeRange);
});
electron.ipcMain.handle("network-monitor-events", () => {
  return monitorService.getEvents();
});
electron.ipcMain.handle("network-monitor-stats", () => {
  return monitorService.getStats();
});
electron.ipcMain.handle("network-monitor-settings", () => {
  return monitorService.getSettings();
});
electron.ipcMain.handle("network-monitor-update-settings", (_event, settings) => {
  monitorService.updateSettings(settings);
  return { success: true };
});
electron.ipcMain.handle("network-monitor-status", () => {
  return { running: monitorService.isMonitorRunning() };
});
electron.ipcMain.handle("floating-window-open", () => {
  monitorService.createFloatingWindow();
  return { success: true };
});
electron.ipcMain.handle("floating-window-close", () => {
  monitorService.closeFloatingWindow();
  return { success: true };
});
electron.ipcMain.handle("floating-window-toggle", () => {
  monitorService.toggleFloatingWindow();
  return { success: true };
});
electron.ipcMain.handle("floating-window-config", () => {
  return monitorService.getFloatingConfig();
});
electron.ipcMain.handle("floating-window-update-config", (_event, config) => {
  monitorService.updateFloatingConfig(config);
  return { success: true };
});
electron.ipcMain.handle("main-window-show", () => {
  monitorService.showMainWindow();
  return { success: true };
});
function initNetworkMonitor(mainWindow) {
  monitorService.setMainWindow(mainWindow);
}
const __dirname$1 = path.dirname(url.fileURLToPath(require("url").pathToFileURL(__filename).href));
const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
function createWindow() {
  const mainWindow = new electron.BrowserWindow({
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
  initNetworkMonitor(mainWindow);
  if (VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname$1, "../renderer/index.html"));
  }
}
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
