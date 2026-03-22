import { ipcMain, Notification, BrowserWindow, app } from 'electron'
import { spawn } from 'child_process'
import * as os from 'os'
import * as fs from 'fs'
import * as path from 'path'
import type { 
  MonitorConfig, 
  MonitorDataPoint, 
  NetworkEvent, 
  MonitorStats,
  MonitorReport,
  NetworkChangeInfo
} from '../../shared/types'

const DATA_DIR = path.join(app.getPath('userData'), 'network-monitor')
const DATA_FILE = path.join(DATA_DIR, 'monitor-data.json')
const EVENTS_FILE = path.join(DATA_DIR, 'events.json')
const CONFIG_FILE = path.join(DATA_DIR, 'config.json')

const DEFAULT_CONFIG: MonitorConfig = {
  target: '8.8.8.8',
  interval: 2000,
  latencyThreshold: 100,
  packetLossThreshold: 10,
  alertEnabled: true,
  soundEnabled: false
}

class NetworkMonitor {
  private isRunning = false
  private intervalId: NodeJS.Timeout | null = null
  private config: MonitorConfig = { ...DEFAULT_CONFIG }
  private dataPoints: MonitorDataPoint[] = []
  private events: NetworkEvent[] = []
  private lastIP: string = ''
  private lastInterface: string = ''
  private consecutiveFailures = 0
  private wasDisconnected = false
  private mainWindow: BrowserWindow | null = null

  constructor() {
    this.ensureDataDir()
    this.loadData()
    this.loadConfig()
    this.startNetworkChangeDetection()
  }

  private ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true })
    }
  }

  private loadData() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'))
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000
        this.dataPoints = (data.dataPoints || []).filter((p: MonitorDataPoint) => p.timestamp > oneDayAgo)
      }
      if (fs.existsSync(EVENTS_FILE)) {
        const data = JSON.parse(fs.readFileSync(EVENTS_FILE, 'utf-8'))
        const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
        this.events = (data.events || []).filter((e: NetworkEvent) => e.timestamp > sevenDaysAgo)
      }
    } catch (error) {
      console.error('Failed to load monitor data:', error)
    }
  }

  private loadConfig() {
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        this.config = { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) }
      }
    } catch (error) {
      console.error('Failed to load config:', error)
    }
  }

  private saveData() {
    try {
      fs.writeFileSync(DATA_FILE, JSON.stringify({ dataPoints: this.dataPoints }))
      fs.writeFileSync(EVENTS_FILE, JSON.stringify({ events: this.events }))
    } catch (error) {
      console.error('Failed to save monitor data:', error)
    }
  }

  private saveConfig() {
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.config))
    } catch (error) {
      console.error('Failed to save config:', error)
    }
  }

  setMainWindow(window: BrowserWindow) {
    this.mainWindow = window
  }

  getConfig(): MonitorConfig {
    return { ...this.config }
  }

  updateConfig(newConfig: Partial<MonitorConfig>): MonitorConfig {
    this.config = { ...this.config, ...newConfig }
    this.saveConfig()
    return this.getConfig()
  }

  async start(): Promise<void> {
    if (this.isRunning) return
    this.isRunning = true
    this.consecutiveFailures = 0
    this.wasDisconnected = false
    
    await this.captureInitialState()
    this.runPing()
    this.intervalId = setInterval(() => this.runPing(), this.config.interval)
    
    this.sendToRenderer('monitor-status', { running: true })
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId)
      this.intervalId = null
    }
    this.isRunning = false
    this.sendToRenderer('monitor-status', { running: false })
  }

  private async captureInitialState() {
    const interfaces = os.networkInterfaces()
    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name]
      if (iface) {
        for (const addr of iface) {
          if (addr.family === 'IPv4' && !addr.internal) {
            this.lastIP = addr.address
            this.lastInterface = name
            return
          }
        }
      }
    }
  }

  private startNetworkChangeDetection() {
    setInterval(() => {
      if (!this.isRunning) return
      this.checkNetworkChange()
    }, 5000)
  }

  private checkNetworkChange() {
    const interfaces = os.networkInterfaces()
    let currentIP = ''
    let currentInterface = ''

    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name]
      if (iface) {
        for (const addr of iface) {
          if (addr.family === 'IPv4' && !addr.internal) {
            currentIP = addr.address
            currentInterface = name
            break
          }
        }
      }
      if (currentIP) break
    }

    if (this.lastIP && currentIP && this.lastIP !== currentIP) {
      const changeInfo: NetworkChangeInfo = {
        previousIP: this.lastIP,
        currentIP,
        previousInterface: this.lastInterface,
        currentInterface,
        changeType: this.lastInterface !== currentInterface ? 'wifi_switch' : 'ip_change'
      }
      
      this.addEvent('network_change', `网络切换: ${this.lastIP} -> ${currentIP}`, 'info', changeInfo)
    }

    this.lastIP = currentIP
    this.lastInterface = currentInterface
  }

  private async runPing(): Promise<void> {
    const isWindows = process.platform === 'win32'
    const args = isWindows 
      ? ['-n', '1', '-w', '2000', this.config.target]
      : ['-c', '1', '-W', '2', this.config.target]

    return new Promise((resolve) => {
      const pingProcess = spawn('ping', args)
      let output = ''

      pingProcess.stdout.on('data', (data: Buffer) => {
        output += data.toString()
      })

      pingProcess.stderr.on('data', (data: Buffer) => {
        output += data.toString()
      })

      pingProcess.on('close', (code: number) => {
        const now = Date.now()
        let latency: number | null = null
        let success = code === 0

        if (isWindows) {
          const timeMatch = output.match(/时间[=<](\d+)ms/) || output.match(/time[=<](\d+)ms/i)
          if (timeMatch) {
            latency = parseInt(timeMatch[1])
          }
        } else {
          const timeMatch = output.match(/time=(\d+\.?\d*)\s*ms/i)
          if (timeMatch) {
            latency = parseFloat(timeMatch[1])
          }
        }

        if (success && latency !== null) {
          this.consecutiveFailures = 0
          
          if (this.wasDisconnected) {
            this.wasDisconnected = false
            this.addEvent('reconnect', `网络恢复连接到 ${this.config.target}`, 'info')
            this.sendAlert('网络恢复', `已重新连接到 ${this.config.target}`)
          }

          if (latency > this.config.latencyThreshold) {
            this.addEvent('high_latency', `高延迟警告: ${latency.toFixed(1)}ms`, 'warning')
            if (this.config.alertEnabled) {
              this.sendAlert('高延迟警告', `延迟 ${latency.toFixed(1)}ms 超过阈值 ${this.config.latencyThreshold}ms`)
            }
          }
        } else {
          this.consecutiveFailures++
          
          if (!this.wasDisconnected && this.consecutiveFailures >= 3) {
            this.wasDisconnected = true
            this.addEvent('disconnect', `网络断开: 无法连接到 ${this.config.target}`, 'error')
            this.sendAlert('网络断开', `无法连接到 ${this.config.target}`)
          }
        }

        const dataPoint: MonitorDataPoint = {
          timestamp: now,
          latency,
          success,
          packetLoss: this.consecutiveFailures > 0 ? 100 : 0
        }

        this.dataPoints.push(dataPoint)
        this.pruneOldData()
        this.saveData()

        this.sendToRenderer('monitor-data', {
          dataPoint,
          stats: this.calculateStats()
        })

        resolve()
      })

      pingProcess.on('error', () => {
        const dataPoint: MonitorDataPoint = {
          timestamp: Date.now(),
          latency: null,
          success: false,
          packetLoss: 100
        }
        this.dataPoints.push(dataPoint)
        this.pruneOldData()
        this.saveData()
        this.sendToRenderer('monitor-data', { dataPoint, stats: this.calculateStats() })
        resolve()
      })
    })
  }

  private pruneOldData() {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000
    this.dataPoints = this.dataPoints.filter(p => p.timestamp > oneDayAgo)
    
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    this.events = this.events.filter(e => e.timestamp > sevenDaysAgo)
  }

  private addEvent(
    type: NetworkEvent['type'], 
    details: string, 
    severity: NetworkEvent['severity'],
    extraInfo?: NetworkChangeInfo
  ): void {
    const event: NetworkEvent = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      timestamp: Date.now(),
      details,
      severity
    }
    this.events.push(event)
    this.pruneOldData()
    this.saveData()
    this.sendToRenderer('monitor-event', { event, extraInfo })
  }

  private sendAlert(title: string, body: string): void {
    if (!this.config.alertEnabled) return

    if (Notification.isSupported()) {
      const notification = new Notification({ title, body })
      notification.show()
    }

    if (this.config.soundEnabled) {
      app.dock?.bounce?.('critical')
    }
  }

  private sendToRenderer(channel: string, data: unknown): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, data)
    }
  }

  calculateStats(timeRange?: number): MonitorStats {
    const now = Date.now()
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1000
    const relevantPoints = this.dataPoints.filter(p => p.timestamp >= startTime)

    if (relevantPoints.length === 0) {
      return {
        uptime: 0,
        avgLatency: 0,
        minLatency: 0,
        maxLatency: 0,
        packetLossRate: 0,
        totalPings: 0,
        successfulPings: 0,
        availability: 100
      }
    }

    const successfulPings = relevantPoints.filter(p => p.success).length
    const totalPings = relevantPoints.length
    const latencies = relevantPoints.filter(p => p.latency !== null).map(p => p.latency as number)

    return {
      uptime: now - relevantPoints[0].timestamp,
      avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
      packetLossRate: ((totalPings - successfulPings) / totalPings) * 100,
      totalPings,
      successfulPings,
      availability: (successfulPings / totalPings) * 100
    }
  }

  getDataPoints(timeRange?: number): MonitorDataPoint[] {
    const now = Date.now()
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1000
    return this.dataPoints.filter(p => p.timestamp >= startTime)
  }

  getEvents(limit?: number): NetworkEvent[] {
    const sorted = [...this.events].sort((a, b) => b.timestamp - a.timestamp)
    return limit ? sorted.slice(0, limit) : sorted
  }

  generateReport(startTime: number, endTime: number): MonitorReport {
    const dataPoints = this.dataPoints.filter(
      p => p.timestamp >= startTime && p.timestamp <= endTime
    )
    const events = this.events.filter(
      e => e.timestamp >= startTime && e.timestamp <= endTime
    )

    const successfulPings = dataPoints.filter(p => p.success).length
    const totalPings = dataPoints.length
    const latencies = dataPoints.filter(p => p.latency !== null).map(p => p.latency as number)

    const stats: MonitorStats = {
      uptime: endTime - startTime,
      avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
      packetLossRate: totalPings > 0 ? ((totalPings - successfulPings) / totalPings) * 100 : 0,
      totalPings,
      successfulPings,
      availability: totalPings > 0 ? (successfulPings / totalPings) * 100 : 100
    }

    return {
      startTime,
      endTime,
      stats,
      events,
      dataPoints
    }
  }

  clearData(): void {
    this.dataPoints = []
    this.events = []
    this.saveData()
  }

  isMonitorRunning(): boolean {
    return this.isRunning
  }
}

const monitor = new NetworkMonitor()

export function setMonitorWindow(window: BrowserWindow) {
  monitor.setMainWindow(window)
}

ipcMain.handle('monitor-start', async () => {
  await monitor.start()
  return { success: true }
})

ipcMain.handle('monitor-stop', () => {
  monitor.stop()
  return { success: true }
})

ipcMain.handle('monitor-get-config', () => {
  return monitor.getConfig()
})

ipcMain.handle('monitor-update-config', (_event, config: Partial<MonitorConfig>) => {
  return monitor.updateConfig(config)
})

ipcMain.handle('monitor-get-status', () => {
  return { running: monitor.isMonitorRunning() }
})

ipcMain.handle('monitor-get-stats', (_event, timeRange?: number) => {
  return monitor.calculateStats(timeRange)
})

ipcMain.handle('monitor-get-data', (_event, timeRange?: number) => {
  return monitor.getDataPoints(timeRange)
})

ipcMain.handle('monitor-get-events', (_event, limit?: number) => {
  return monitor.getEvents(limit)
})

ipcMain.handle('monitor-get-report', (_event, startTime: number, endTime: number) => {
  return monitor.generateReport(startTime, endTime)
})

ipcMain.handle('monitor-clear-data', () => {
  monitor.clearData()
  return { success: true }
})

export default monitor
