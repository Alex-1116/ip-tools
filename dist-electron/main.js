import { app, ipcMain, BrowserWindow } from "electron";
import * as path from "path";
import * as os from "os";
import * as net from "net";
import { exec } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
const execAsync = promisify(exec);
const __filename$1 = fileURLToPath(import.meta.url);
const __dirname$1 = path.dirname(__filename$1);
let mainWindow = null;
let isQuitting = false;
function createWindow() {
  if (mainWindow !== null) {
    console.log("Window already exists, focusing...");
    if (!mainWindow.isDestroyed()) {
      mainWindow.focus();
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
    }
    return mainWindow;
  }
  console.log("Creating new window...");
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname$1, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
      // 开发模式下禁用web安全策略
    },
    titleBarStyle: "hiddenInset",
    show: false
  });
  mainWindow.once("ready-to-show", () => {
    console.log("Window ready to show");
    mainWindow == null ? void 0 : mainWindow.show();
    mainWindow == null ? void 0 : mainWindow.focus();
  });
  const isDev = process.env.NODE_ENV === "development" || process.env.VITE_DEV_SERVER_URL;
  if (isDev) {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL || "http://localhost:5173";
    console.log("Loading dev server:", devServerUrl);
    mainWindow.loadURL(devServerUrl);
    mainWindow.webContents.openDevTools();
  } else {
    console.log("Loading production build");
    mainWindow.loadFile(path.join(__dirname$1, "../dist/index.html"));
  }
  mainWindow.on("closed", () => {
    console.log("Window closed");
    mainWindow = null;
  });
  mainWindow.on("close", (event) => {
    if (!isQuitting && process.platform === "darwin") {
      event.preventDefault();
      mainWindow == null ? void 0 : mainWindow.hide();
    }
  });
  return mainWindow;
}
app.whenReady().then(() => {
  console.log("App ready, creating window...");
  createWindow();
});
app.on("window-all-closed", () => {
  console.log("All windows closed");
  if (process.platform !== "darwin") {
    app.quit();
  }
});
app.on("activate", () => {
  console.log("App activated");
  if (mainWindow === null) {
    createWindow();
  } else {
    mainWindow == null ? void 0 : mainWindow.show();
  }
});
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  console.log("Another instance is running, quitting...");
  app.quit();
} else {
  app.on("second-instance", () => {
    console.log("Second instance detected, focusing existing window...");
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}
app.on("before-quit", () => {
  isQuitting = true;
});
async function getPublicIP() {
  const endpoints = [
    "https://api.ipify.org?format=json",
    "https://api.ip.sb/geoip",
    "https://httpbin.org/ip"
  ];
  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5e3);
      const response = await fetch(endpoint, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        }
      });
      clearTimeout(timeoutId);
      if (!response.ok) continue;
      const data = await response.json();
      const ip = data.ip || data.origin;
      if (ip && ip !== "127.0.0.1") {
        return ip;
      }
    } catch (err) {
      console.error(`Failed to fetch from ${endpoint}:`, err);
      continue;
    }
  }
  return "获取失败";
}
ipcMain.handle("get-public-ip", async () => {
  console.log("IPC: get-public-ip called");
  return getPublicIP();
});
ipcMain.handle("get-network-interfaces", async () => {
  console.log("IPC: get-network-interfaces called");
  const interfaces = os.networkInterfaces();
  const result = [];
  for (const [name, iface] of Object.entries(interfaces)) {
    if (iface) {
      for (const addr of iface) {
        result.push({
          name,
          address: addr.address,
          mac: addr.mac || "",
          status: addr.internal ? "Internal" : "Up",
          family: addr.family,
          internal: addr.internal
        });
      }
    }
  }
  return result;
});
ipcMain.handle("ping", async (_, target, count = 10) => {
  console.log("IPC: ping called", target, count);
  const results = [];
  const platform = process.platform;
  let command;
  if (platform === "win32") {
    command = `ping -n ${count} ${target}`;
  } else {
    command = `ping -c ${count} ${target}`;
  }
  try {
    const { stdout } = await execAsync(command, { timeout: 6e4 });
    const lines = stdout.split("\n");
    for (const line of lines) {
      const timeMatch = line.match(/time[=:<]([\d.]+)\s*ms/i);
      const ttlMatch = line.match(/ttl[=:](\d+)/i);
      if (timeMatch) {
        results.push({
          time: parseFloat(timeMatch[1]),
          ttl: ttlMatch ? parseInt(ttlMatch[1]) : 64,
          success: true
        });
      }
    }
    if (results.length === 0) {
      for (let i = 0; i < count; i++) {
        results.push({ time: 0, ttl: 0, success: false });
      }
    }
  } catch (error) {
    const stdout = (error == null ? void 0 : error.stdout) || "";
    if (stdout) {
      const lines = stdout.split("\n");
      for (const line of lines) {
        const timeMatch = line.match(/time[=:<]([\d.]+)\s*ms/i);
        const ttlMatch = line.match(/ttl[=:](\d+)/i);
        if (timeMatch) {
          results.push({
            time: parseFloat(timeMatch[1]),
            ttl: ttlMatch ? parseInt(ttlMatch[1]) : 64,
            success: true
          });
        }
      }
    }
    while (results.length < count) {
      results.push({ time: 0, ttl: 0, success: false });
    }
  }
  return results.slice(0, count);
});
ipcMain.handle("tracert", async (_, target) => {
  console.log("IPC: tracert called", target);
  const platform = process.platform;
  let command;
  if (platform === "win32") {
    command = `tracert -h 30 ${target}`;
  } else {
    command = `traceroute -m 30 -w 2 ${target}`;
  }
  try {
    const { stdout } = await execAsync(command, { timeout: 12e4 });
    return stdout.split("\n").filter((line) => line.trim());
  } catch (error) {
    const stdout = (error == null ? void 0 : error.stdout) || "";
    if (stdout) {
      return stdout.split("\n").filter((line) => line.trim());
    }
    return [`路由追踪执行失败: ${(error == null ? void 0 : error.message) || "未知错误"}`];
  }
});
ipcMain.handle("dns-lookup", async (_, target) => {
  console.log("IPC: dns-lookup called", target);
  const results = [];
  try {
    const commands = [
      `nslookup ${target}`,
      `dig +short ${target}`,
      `host ${target}`
    ];
    for (const cmd of commands) {
      try {
        const { stdout } = await execAsync(cmd, { timeout: 1e4 });
        if (stdout.trim()) {
          results.push(`> ${cmd}`);
          results.push(...stdout.split("\n").filter((l) => l.trim()));
          results.push("");
        }
      } catch {
      }
    }
    if (results.length === 0) {
      return ["DNS查询未返回结果"];
    }
  } catch (error) {
    return [`DNS查询失败: ${(error == null ? void 0 : error.message) || "未知错误"}`];
  }
  return results;
});
ipcMain.handle("whois", async (_, target) => {
  console.log("IPC: whois called", target);
  try {
    const { stdout } = await execAsync(`whois ${target}`, { timeout: 3e4 });
    return stdout.split("\n").filter((line) => line.trim());
  } catch (error) {
    const stdout = (error == null ? void 0 : error.stdout) || "";
    if (stdout) {
      return stdout.split("\n").filter((line) => line.trim());
    }
    return ["Whois查询失败，请确保系统已安装whois工具"];
  }
});
function checkPort(host, port, timeout = 2e3) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let status = "closed";
    socket.setTimeout(timeout);
    socket.on("connect", () => {
      status = "open";
      socket.destroy();
    });
    socket.on("timeout", () => {
      status = "filtered";
      socket.destroy();
    });
    socket.on("error", (err) => {
      if (err.code === "ECONNREFUSED") {
        status = "closed";
      } else {
        status = "filtered";
      }
      socket.destroy();
    });
    socket.on("close", () => {
      resolve(status);
    });
    socket.connect(port, host);
  });
}
ipcMain.handle("port-scan", async (_, target, ports) => {
  console.log("IPC: port-scan called", target, ports);
  const results = [];
  const concurrencyLimit = 10;
  for (let i = 0; i < ports.length; i += concurrencyLimit) {
    const chunk = ports.slice(i, i + concurrencyLimit);
    const chunkResults = await Promise.all(
      chunk.map(async (port) => {
        const status = await checkPort(target, port, 1500);
        return { port, status };
      })
    );
    results.push(...chunkResults);
  }
  return results.sort((a, b) => a.port - b.port);
});
//# sourceMappingURL=main.js.map
