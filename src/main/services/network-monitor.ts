import { ipcMain, BrowserWindow, Notification, app } from 'electron';
import { spawn } from 'child_process';
import { networkInterfaces } from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  NetworkMonitorData,
  NetworkEvent,
  MonitorSettings,
  MonitorStats,
  FloatingWindowConfig
} from '../../shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL'];

class NetworkMonitorService {
  private isRunning = false;
  private pingInterval: NodeJS.Timeout | null = null;
  private monitorData: NetworkMonitorData[] = [];
  private events: NetworkEvent[] = [];
  private settings: MonitorSettings = {
    enabled: false,
    host: '8.8.8.8',
    interval: 2000,
    alertEnabled: true,
    latencyThreshold: 100,
    packetLossThreshold: 10,
    soundAlert: true
  };
  private floatingConfig: FloatingWindowConfig = {
    enabled: false,
    position: { x: 20, y: 20 },
    size: { width: 200, height: 60 },
    alwaysOnTop: true
  };
  private stats: MonitorStats = {
    availability: 100,
    avgLatency: 0,
    minLatency: 0,
    maxLatency: 0,
    totalPackets: 0,
    lostPackets: 0,
    startTime: Date.now()
  };
  private previousIPs: string[] = [];
  private previousInterfaces: string[] = [];
  private alertCooldown = false;
  private mainWindow: BrowserWindow | null = null;
  private floatingWindow: BrowserWindow | null = null;

  constructor() {
    this.loadSettings();
    this.loadData();
    this.checkNetworkChanges();
  }

  setMainWindow(window: BrowserWindow) {
    this.mainWindow = window;
  }

  private loadSettings() {
    try {
      const saved = app.getPath('userData');
      const fs = require('fs');
      const path = require('path');
      const settingsPath = path.join(saved, 'monitor-settings.json');
      if (fs.existsSync(settingsPath)) {
        const data = fs.readFileSync(settingsPath, 'utf-8');
        this.settings = JSON.parse(data);
      }
    } catch (e) {
      console.log('Using default monitor settings');
    }
  }

  private saveSettings() {
    try {
      const saved = app.getPath('userData');
      const fs = require('fs');
      const path = require('path');
      const settingsPath = path.join(saved, 'monitor-settings.json');
      fs.writeFileSync(settingsPath, JSON.stringify(this.settings, null, 2));
    } catch (e) {
      console.error('Failed to save monitor settings');
    }
  }

  private loadData() {
    try {
      const saved = app.getPath('userData');
      const fs = require('fs');
      const path = require('path');
      const dataPath = path.join(saved, 'monitor-data.json');
      if (fs.existsSync(dataPath)) {
        const data = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
        this.monitorData = data.monitorData || [];
        this.events = data.events || [];
      }
    } catch (e) {
      console.log('No saved monitor data found');
    }
  }

  private saveData() {
    try {
      const saved = app.getPath('userData');
      const fs = require('fs');
      const path = require('path');
      const dataPath = path.join(saved, 'monitor-data.json');
      const now = Date.now();
      const oneDayAgo = now - 24 * 60 * 60 * 1000;
      const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

      const filteredData = this.monitorData.filter(d => d.timestamp > oneDayAgo);
      const filteredEvents = this.events.filter(e => e.timestamp > sevenDaysAgo);

      fs.writeFileSync(dataPath, JSON.stringify({
        monitorData: filteredData,
        events: filteredEvents
      }, null, 2));
    } catch (e) {
      console.error('Failed to save monitor data');
    }
  }

  private async pingHost(host: string): Promise<{ alive: boolean; time: number; packetLoss: number }> {
    return new Promise((resolve) => {
      const isWindows = process.platform === 'win32';
      const args = isWindows ? ['-n', '1', '-w', '2000', host] : ['-c', '1', '-W', '2', host];

      const pingProcess = spawn('ping', args);
      let output = '';

      pingProcess.stdout.on('data', (data: Buffer) => {
        output += data.toString();
      });

      pingProcess.stderr.on('data', (data: Buffer) => {
        output += data.toString();
      });

      pingProcess.on('close', () => {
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
      }, 3000);
    });
  }

  private async doPing() {
    if (!this.isRunning)
      return;

    try {
      const result = await this.pingHost(this.settings.host);

      const data: NetworkMonitorData = {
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
      this.notifyRenderer('network-monitor-data', data);

      if (this.monitorData.length % 10 === 0) {
        this.saveData();
      }
    } catch (error) {
      console.error('Ping error:', error);
    }
  }

  private updateStats() {
    const recentData = this.monitorData.slice(-100);
    if (recentData.length === 0)
      return;

    const successfulPings = recentData.filter(d => d.alive && d.time > 0);
    const times = successfulPings.map(d => d.time);

    this.stats.availability = (successfulPings.length / recentData.length) * 100;
    this.stats.avgLatency = times.length > 0
      ? times.reduce((a, b) => a + b, 0) / times.length
      : 0;
    this.stats.minLatency = times.length > 0 ? Math.min(...times) : 0;
    this.stats.maxLatency = times.length > 0 ? Math.max(...times) : 0;
  }

  private checkAlerts(data: NetworkMonitorData) {
    if (!this.settings.alertEnabled || this.alertCooldown)
      return;

    let shouldAlert = false;
    let alertMessage = '';
    let alertType: NetworkEvent['type'] | null = null;

    if (!data.alive) {
      shouldAlert = true;
      alertMessage = '网络连接断开 - 无法连接到 ' + this.settings.host;
      alertType = 'disconnect';
    } else if (data.time > this.settings.latencyThreshold && this.settings.latencyThreshold > 0) {
      shouldAlert = true;
      alertMessage = '高延迟警告 - 当前延迟: ' + data.time.toFixed(0) + 'ms';
      alertType = 'high-latency';
    } else if (data.packetLoss >= this.settings.packetLossThreshold && this.settings.packetLossThreshold > 0) {
      shouldAlert = true;
      alertMessage = '高丢包率警告 - 当前丢包率: ' + data.packetLoss + '%';
      alertType = 'high-loss';
    }

    if (shouldAlert && alertType) {
      this.sendNotification('网络监控告警', alertMessage);
      this.addEvent(alertType, alertMessage, { latency: data.time, packetLoss: data.packetLoss });

      this.alertCooldown = true;
      setTimeout(() => {
        this.alertCooldown = false;
      }, 10000);
    }
  }

  private sendNotification(title: string, message: string) {
    if (Notification.isSupported()) {
      const notification = new Notification({
        title,
        body: message,
        silent: !this.settings.soundAlert
      });
      notification.show();
    }
  }

  private addEvent(type: NetworkEvent['type'], message: string, details?: Record<string, unknown>) {
    const event: NetworkEvent = {
      id: Date.now().toString(),
      type,
      message,
      timestamp: Date.now(),
      details
    };
    this.events.unshift(event);
    this.notifyRenderer('network-monitor-event', event);
  }

  private notifyRenderer(channel: string, data: unknown) {
    this.broadcastToWindows(channel, data);
  }

  private checkNetworkChanges() {
    setInterval(() => {
      const interfaces = networkInterfaces();
      const currentIPs: string[] = [];
      const currentInterfaceNames: string[] = [];

      Object.entries(interfaces).forEach(([name, iface]) => {
        if (iface) {
          (iface as any[]).forEach((info: any) => {
            if (!info.internal && info.family === 'IPv4') {
              currentIPs.push(info.address);
              currentInterfaceNames.push(name);
            }
          });
        }
      });

      const ipChanged = JSON.stringify(this.previousIPs.sort()) !== JSON.stringify(currentIPs.sort());
      const interfaceChanged = JSON.stringify(this.previousInterfaces.sort()) !== JSON.stringify(currentInterfaceNames.sort());

      if (ipChanged && this.previousIPs.length > 0) {
        const oldIPs = this.previousIPs.filter(ip => !currentIPs.includes(ip));
        const newIPs = currentIPs.filter(ip => !this.previousIPs.includes(ip));
        this.addEvent('ip-change', 'IP地址变更 - 新IP: ' + newIPs.join(', '), {
          oldIPs: this.previousIPs, newIPs: currentIPs
        });
        this.notifyRenderer('network-changed', { type: 'ip-change', oldIPs, newIPs });
      }

      if (interfaceChanged && this.previousInterfaces.length > 0) {
        this.addEvent('switch', '网络接口变更', {
          oldInterfaces: this.previousInterfaces,
          newInterfaces: currentInterfaceNames
        });
        this.notifyRenderer('network-changed', { type: 'switch' });
      }

      this.previousIPs = currentIPs;
      this.previousInterfaces = currentInterfaceNames;
    }, 5000);
  }

  start() {
    if (this.isRunning)
      return;

    this.isRunning = true;
    this.stats.startTime = Date.now();
    this.doPing();
    this.pingInterval = setInterval(() => this.doPing(), this.settings.interval);
    this.addEvent('connect', '开始监控 ' + this.settings.host);
  }

  stop() {
    this.isRunning = false;
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.saveData();
    this.addEvent('disconnect', '停止监控');
  }

  getMonitorData(timeRange: number = 15) {
    const now = Date.now();
    const startTime = now - timeRange * 60 * 1000;
    return this.monitorData.filter(d => d.timestamp > startTime);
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

  updateSettings(settings: Partial<MonitorSettings>) {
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

    this.floatingWindow = new BrowserWindow({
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
        preload: path.join(__dirname, '../preload/index.js'),
        nodeIntegration: false,
        contextIsolation: true
      }
    });

    if (VITE_DEV_SERVER_URL) {
      this.floatingWindow.loadURL(VITE_DEV_SERVER_URL + '/index-floating.html');
    } else {
      this.floatingWindow.loadFile(path.join(__dirname, '../renderer/index-floating.html'));
    }

    this.floatingWindow.on('move', () => {
      const [x, y] = this.floatingWindow!.getPosition();
      this.floatingConfig.position = { x, y };
    });

    this.floatingWindow.on('closed', () => {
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

  updateFloatingConfig(config: Partial<FloatingWindowConfig>) {
    this.floatingConfig = { ...this.floatingConfig, ...config };
    if (this.floatingWindow && !this.floatingWindow.isDestroyed()) {
      this.floatingWindow.setAlwaysOnTop(this.floatingConfig.alwaysOnTop);
    }
  }

  broadcastToWindows(channel: string, data: unknown) {
    const windows = BrowserWindow.getAllWindows();
    windows.forEach((win: BrowserWindow) => {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, data);
      }
    });
  }
}

const monitorService = new NetworkMonitorService();

ipcMain.handle('network-monitor-start', () => {
  monitorService.start();
  return { success: true };
});

ipcMain.handle('network-monitor-stop', () => {
  monitorService.stop();
  return { success: true };
});

ipcMain.handle('network-monitor-data', (_event: any, timeRange?: number) => {
  return monitorService.getMonitorData(timeRange);
});

ipcMain.handle('network-monitor-events', () => {
  return monitorService.getEvents();
});

ipcMain.handle('network-monitor-stats', () => {
  return monitorService.getStats();
});

ipcMain.handle('network-monitor-settings', () => {
  return monitorService.getSettings();
});

ipcMain.handle('network-monitor-update-settings', (_event: any, settings: Partial<MonitorSettings>) => {
  monitorService.updateSettings(settings);
  return { success: true };
});

ipcMain.handle('network-monitor-status', () => {
  return { running: monitorService.isMonitorRunning() };
});

ipcMain.handle('floating-window-open', () => {
  monitorService.createFloatingWindow();
  return { success: true };
});

ipcMain.handle('floating-window-close', () => {
  monitorService.closeFloatingWindow();
  return { success: true };
});

ipcMain.handle('floating-window-toggle', () => {
  monitorService.toggleFloatingWindow();
  return { success: true };
});

ipcMain.handle('floating-window-config', () => {
  return monitorService.getFloatingConfig();
});

ipcMain.handle('floating-window-update-config', (_event: any, config: Partial<FloatingWindowConfig>) => {
  monitorService.updateFloatingConfig(config);
  return { success: true };
});

ipcMain.handle('main-window-show', () => {
  monitorService.showMainWindow();
  return { success: true };
});

export function initNetworkMonitor(mainWindow: BrowserWindow) {
  monitorService.setMainWindow(mainWindow);
}
