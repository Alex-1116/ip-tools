"use strict";
const electron = require("electron");
const path = require("path");
const url = require("url");
const child_process = require("child_process");
const os = require("os");
const axios = require("axios");
const fs = require("fs");
const dns = require("dns");
const util = require("util");
const defaultConfig = {
  target: "8.8.8.8",
  interval: 2e3,
  enabled: false,
  alertEnabled: true,
  latencyThreshold: 100,
  packetLossThreshold: 10
};
let monitorConfig = { ...defaultConfig };
let monitorTimer = null;
let isMonitoring = false;
let monitorData = [];
let networkEvents = [];
let alerts = [];
let lastInterfaceState = "";
let floatingWindow = null;
let mainWindow = null;
const MAX_DATA_POINTS = 43200;
const MAX_EVENTS = 1e3;
const MAX_ALERTS = 100;
function initNetworkMonitorService(win) {
  mainWindow = win;
  setupIPC();
  startInterfaceWatcher();
}
function setupIPC() {
  electron.ipcMain.handle("get-monitor-config", () => monitorConfig);
  electron.ipcMain.handle("update-monitor-config", (_event, config) => {
    monitorConfig = { ...monitorConfig, ...config };
    if (isMonitoring) {
      stopMonitoring();
      startMonitoring();
    }
    return monitorConfig;
  });
  electron.ipcMain.handle("start-monitoring", () => {
    startMonitoring();
    return true;
  });
  electron.ipcMain.handle("stop-monitoring", () => {
    stopMonitoring();
    return true;
  });
  electron.ipcMain.handle("get-monitor-data", (_event, timeRange) => {
    const cutoff = Date.now() - timeRange;
    return monitorData.filter((d) => d.timestamp >= cutoff);
  });
  electron.ipcMain.handle("get-network-events", (_event, limit = 100) => {
    return networkEvents.slice(-limit);
  });
  electron.ipcMain.handle("get-alerts", (_event, limit = 50) => {
    return alerts.slice(-limit);
  });
  electron.ipcMain.handle("clear-monitor-data", () => {
    monitorData = [];
    return true;
  });
  electron.ipcMain.handle("generate-report", (_event, duration) => {
    return generateReport(duration);
  });
  electron.ipcMain.handle("toggle-floating-window", () => {
    toggleFloatingWindow();
    return floatingWindow !== null;
  });
  electron.ipcMain.handle("get-floating-window-state", () => {
    return {
      enabled: floatingWindow !== null,
      x: floatingWindow?.getBounds().x || 0,
      y: floatingWindow?.getBounds().y || 0,
      opacity: floatingWindow?.getOpacity() || 1
    };
  });
}
function startMonitoring() {
  if (isMonitoring) return;
  isMonitoring = true;
  monitorConfig.enabled = true;
  performPing();
  monitorTimer = setInterval(performPing, monitorConfig.interval);
  mainWindow?.webContents.send("monitor-status-changed", { isMonitoring: true });
}
function stopMonitoring() {
  if (!isMonitoring) return;
  isMonitoring = false;
  monitorConfig.enabled = false;
  if (monitorTimer) {
    clearInterval(monitorTimer);
    monitorTimer = null;
  }
  mainWindow?.webContents.send("monitor-status-changed", { isMonitoring: false });
}
async function performPing() {
  const target = monitorConfig.target;
  const timestamp = Date.now();
  try {
    const result = await pingOnce(target);
    const data = {
      timestamp,
      latency: result.time,
      packetLoss: result.packetLoss,
      alive: result.alive,
      target
    };
    monitorData.push(data);
    if (monitorData.length > MAX_DATA_POINTS) {
      monitorData = monitorData.slice(-MAX_DATA_POINTS);
    }
    checkAlerts(data);
    mainWindow?.webContents.send("monitor-data-update", data);
    updateFloatingWindow(data);
  } catch (error) {
    const data = {
      timestamp,
      latency: -1,
      packetLoss: 100,
      alive: false,
      target
    };
    monitorData.push(data);
    checkAlerts(data);
    mainWindow?.webContents.send("monitor-data-update", data);
    updateFloatingWindow(data);
  }
}
function pingOnce(host) {
  return new Promise((resolve) => {
    const isWindows = process.platform === "win32";
    const args = isWindows ? ["-n", "1", host] : ["-c", "1", "-W", "2", host];
    const pingProcess = child_process.spawn("ping", args);
    let output = "";
    const timeout = setTimeout(() => {
      pingProcess.kill();
      resolve({ time: -1, packetLoss: 100, alive: false });
    }, 5e3);
    pingProcess.stdout.on("data", (data) => {
      output += data.toString();
    });
    pingProcess.stderr.on("data", (data) => {
      output += data.toString();
    });
    pingProcess.on("close", (code) => {
      clearTimeout(timeout);
      let time = -1;
      let packetLoss = 100;
      let alive = false;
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
      resolve({ time, packetLoss, alive: alive && code === 0 });
    });
  });
}
function checkAlerts(data) {
  if (!monitorConfig.alertEnabled) return;
  const lastData = monitorData[monitorData.length - 2];
  if (!data.alive && lastData?.alive) {
    const alert = {
      type: "disconnected",
      message: `网络连接中断 - 无法访问 ${data.target}`,
      timestamp: data.timestamp,
      value: 100,
      threshold: 0
    };
    addAlert(alert);
    addNetworkEvent("disconnected", `网络连接中断 - 目标: ${data.target}`);
    sendNotification("网络断开", `无法连接到 ${data.target}`);
  }
  if (data.alive && !lastData?.alive) {
    addNetworkEvent("reconnected", `网络连接恢复 - 目标: ${data.target}`);
    sendNotification("网络恢复", `已重新连接到 ${data.target}`);
  }
  if (data.alive && data.latency > monitorConfig.latencyThreshold) {
    const alert = {
      type: "latency",
      message: `网络延迟过高 - ${data.latency.toFixed(0)}ms`,
      timestamp: data.timestamp,
      value: data.latency,
      threshold: monitorConfig.latencyThreshold
    };
    addAlert(alert);
    addNetworkEvent("latency_spike", `延迟飙升: ${data.latency.toFixed(0)}ms`);
  }
  if (data.packetLoss > monitorConfig.packetLossThreshold) {
    const alert = {
      type: "packet_loss",
      message: `丢包率过高 - ${data.packetLoss.toFixed(1)}%`,
      timestamp: data.timestamp,
      value: data.packetLoss,
      threshold: monitorConfig.packetLossThreshold
    };
    addAlert(alert);
    addNetworkEvent("packet_loss_high", `丢包率过高: ${data.packetLoss.toFixed(1)}%`);
  }
}
function addAlert(alert) {
  alerts.push(alert);
  if (alerts.length > MAX_ALERTS) {
    alerts = alerts.slice(-MAX_ALERTS);
  }
  mainWindow?.webContents.send("alert-received", alert);
}
function addNetworkEvent(type, message, details) {
  const event = {
    id: Date.now().toString(),
    type,
    message,
    timestamp: Date.now(),
    details
  };
  networkEvents.push(event);
  if (networkEvents.length > MAX_EVENTS) {
    networkEvents = networkEvents.slice(-MAX_EVENTS);
  }
  mainWindow?.webContents.send("network-event", event);
}
function sendNotification(title, body) {
  if (!monitorConfig.alertEnabled) return;
  new electron.Notification({
    title,
    body,
    icon: "./assets/icon.png"
  }).show();
}
function generateReport(duration) {
  const cutoff = Date.now() - duration;
  const data = monitorData.filter((d) => d.timestamp >= cutoff);
  if (data.length === 0) {
    return {
      target: monitorConfig.target,
      startTime: cutoff,
      endTime: Date.now(),
      totalPings: 0,
      successfulPings: 0,
      failedPings: 0,
      availability: 0,
      avgLatency: 0,
      minLatency: 0,
      maxLatency: 0,
      avgPacketLoss: 0
    };
  }
  const successfulPings = data.filter((d) => d.alive).length;
  const latencies = data.filter((d) => d.alive).map((d) => d.latency);
  return {
    target: monitorConfig.target,
    startTime: data[0].timestamp,
    endTime: data[data.length - 1].timestamp,
    totalPings: data.length,
    successfulPings,
    failedPings: data.length - successfulPings,
    availability: successfulPings / data.length * 100,
    avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
    minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
    maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
    avgPacketLoss: data.reduce((a, b) => a + b.packetLoss, 0) / data.length
  };
}
function startInterfaceWatcher() {
  lastInterfaceState = JSON.stringify(os.networkInterfaces());
  setInterval(() => {
    const currentInterfaces = os.networkInterfaces();
    const currentState = JSON.stringify(currentInterfaces);
    if (currentState !== lastInterfaceState) {
      const prevInterfaces = JSON.parse(lastInterfaceState);
      detectInterfaceChanges(prevInterfaces, currentInterfaces);
      lastInterfaceState = currentState;
    }
  }, 5e3);
}
function detectInterfaceChanges(prev, current) {
  const prevKeys = Object.keys(prev);
  const currentKeys = Object.keys(current);
  currentKeys.forEach((key) => {
    if (!prevKeys.includes(key)) {
      addNetworkEvent("interface_change", `网络接口新增: ${key}`);
    }
  });
  prevKeys.forEach((key) => {
    if (!currentKeys.includes(key)) {
      addNetworkEvent("interface_change", `网络接口移除: ${key}`);
    }
  });
  currentKeys.forEach((key) => {
    if (prevKeys.includes(key)) {
      const prevAddrs = prev[key]?.map((a) => a.address).join(",") || "";
      const currAddrs = current[key]?.map((a) => a.address).join(",") || "";
      if (prevAddrs !== currAddrs) {
        addNetworkEvent("ip_change", `IP地址变更: ${key}`, { prev: prevAddrs, current: currAddrs });
      }
    }
  });
}
function toggleFloatingWindow() {
  if (floatingWindow) {
    floatingWindow.close();
    floatingWindow = null;
  } else {
    createFloatingWindow();
  }
}
function createFloatingWindow() {
  floatingWindow = new electron.BrowserWindow({
    width: 200,
    height: 120,
    x: 100,
    y: 100,
    frame: false,
    alwaysOnTop: true,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });
  floatingWindow.loadURL(`data:text/html,${encodeURIComponent(getFloatingWindowHTML())}`);
  floatingWindow.on("closed", () => {
    floatingWindow = null;
  });
}
function updateFloatingWindow(data) {
  if (!floatingWindow || floatingWindow.isDestroyed()) return;
  const status = data.alive ? data.latency > monitorConfig.latencyThreshold ? "warning" : "good" : "error";
  const html = getFloatingWindowHTML(data, status);
  floatingWindow.loadURL(`data:text/html,${encodeURIComponent(html)}`);
}
function getFloatingWindowHTML(data, status) {
  const latency = data?.alive ? `${data.latency.toFixed(0)}ms` : "--";
  const packetLoss = data ? `${data.packetLoss.toFixed(1)}%` : "--";
  const color = status === "good" ? "#22c55e" : status === "warning" ? "#f59e0b" : "#ef4444";
  return `
<!DOCTYPE html>
<html>
<head>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, sans-serif;
      background: rgba(30, 41, 59, 0.95);
      color: white;
      padding: 12px;
      border-radius: 8px;
      user-select: none;
      -webkit-app-region: drag;
    }
    .header { font-size: 12px; opacity: 0.7; margin-bottom: 8px; }
    .latency { font-size: 32px; font-weight: bold; color: ${color}; }
    .details { font-size: 11px; opacity: 0.8; margin-top: 4px; }
    .status { 
      width: 8px; height: 8px; border-radius: 50%; background: ${color}; 
      display: inline-block; margin-right: 6px;
    }
  </style>
</head>
<body>
  <div class="header">${monitorConfig.target}</div>
  <div><span class="status"></span><span class="latency">${latency}</span></div>
  <div class="details">丢包: ${packetLoss}</div>
</body>
</html>
  `;
}
function cleanup() {
  stopMonitoring();
  if (floatingWindow) {
    floatingWindow.close();
    floatingWindow = null;
  }
}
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
function createWindow() {
  const mainWindow2 = new electron.BrowserWindow({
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
  if (VITE_DEV_SERVER_URL) {
    mainWindow2.loadURL(VITE_DEV_SERVER_URL);
    mainWindow2.webContents.openDevTools();
  } else {
    mainWindow2.loadFile(path.join(__dirname$1, "../renderer/index.html"));
  }
  initNetworkMonitorService(mainWindow2);
  return mainWindow2;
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
  cleanup();
  if (process.platform !== "darwin") {
    electron.app.quit();
  }
});
electron.app.on("before-quit", () => {
  cleanup();
});
