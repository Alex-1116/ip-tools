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
  NetworkChangeInfo,
  MonitorTarget,
  TargetStats,
  TargetReport,
  DEFAULT_TARGETS
} from '../../shared/types'

const DATA_DIR = path.join(app.getPath('userData'), 'network-monitor')
const DATA_FILE = path.join(DATA_DIR, 'monitor-data.json')
const EVENTS_FILE = path.join(DATA_DIR, 'events.json')
const CONFIG_FILE = path.join(DATA_DIR, 'config.json')

const DEFAULT_CONFIG: MonitorConfig = {
  targets: [
    { id: 'gateway', name: '本地网关', address: '192.168.1.1', enabled: true },
    { id: 'google-dns', name: 'Google DNS', address: '8.8.8.8', enabled: true },
    { id: 'china-dns', name: '阿里DNS', address: '114.114.114.114', enabled: true }
  ],
  interval: 2000,
  latencyThreshold: 100,
  packetLossThreshold: 10,
  alertEnabled: true,
  soundEnabled: false
}

interface TargetState {
  target: MonitorTarget
  consecutiveFailures: number
  wasDisconnected: boolean
  lastLatency: number | null
}

class NetworkMonitor {
  private isRunning = false
  private intervalId: NodeJS.Timeout | null = null
  private config: MonitorConfig = { ...DEFAULT_CONFIG }
  private dataPoints: MonitorDataPoint[] = []
  private events: NetworkEvent[] = []
  private lastIP: string = ''
  private lastInterface: string = ''
  private mainWindow: BrowserWindow | null = null
  private targetStates: Map<string, TargetState> = new Map()
  private startTime: number = 0

  constructor() {
    this.ensureDataDir()
    this.loadData()
    this.loadConfig()
    this.initTargetStates()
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
        const savedConfig = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'))
        this.config = { ...DEFAULT_CONFIG, ...savedConfig }
        if (!this.config.targets || this.config.targets.length === 0) {
          this.config.targets = DEFAULT_CONFIG.targets
        }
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

  private initTargetStates() {
    this.targetStates.clear()
    for (const target of this.config.targets) {
      if (target.enabled) {
        this.targetStates.set(target.id, {
          target,
          consecutiveFailures: 0,
          wasDisconnected: false,
          lastLatency: null
        })
      }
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
    this.initTargetStates()
    return this.getConfig()
  }

  addTarget(target: Omit<MonitorTarget, 'id'>): MonitorTarget {
    const newTarget: MonitorTarget = {
      ...target,
      id: `target-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    }
    this.config.targets.push(newTarget)
    this.saveConfig()
    this.initTargetStates()
    return newTarget
  }

  removeTarget(targetId: string): boolean {
    const index = this.config.targets.findIndex(t => t.id === targetId)
    if (index > -1) {
      this.config.targets.splice(index, 1)
      this.saveConfig()
      this.initTargetStates()
      return true
    }
    return false
  }

  updateTarget(targetId: string, updates: Partial<MonitorTarget>): MonitorTarget | null {
    const target = this.config.targets.find(t => t.id === targetId)
    if (target) {
      Object.assign(target, updates)
      this.saveConfig()
      this.initTargetStates()
      return target
    }
    return null
  }

  async start(): Promise<void> {
    if (this.isRunning) return
    this.isRunning = true
    this.startTime = Date.now()
    this.initTargetStates()
    
    await this.captureInitialState()
    this.runPingCycle()
    this.intervalId = setInterval(() => this.runPingCycle(), this.config.interval)
    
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
      
      this.addEvent('network', 'network_change', `网络切换: ${this.lastIP} -> ${currentIP}`, 'info', changeInfo)
    }

    this.lastIP = currentIP
    this.lastInterface = currentInterface
  }

  private async runPingCycle(): Promise<void> {
    const enabledTargets = this.config.targets.filter(t => t.enabled)
    if (enabledTargets.length === 0) return

    const pingPromises = enabledTargets.map(target => this.pingTarget(target))
    await Promise.all(pingPromises)

    this.sendToRenderer('monitor-data', {
      dataPoints: this.dataPoints.slice(-enabledTargets.length),
      stats: this.calculateStats()
    })
  }

  private async pingTarget(target: MonitorTarget): Promise<void> {
    const isWindows = process.platform === 'win32'
    const args = isWindows 
      ? ['-n', '1', '-w', '2000', target.address]
      : ['-c', '1', '-W', '2', target.address]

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

        const state = this.targetStates.get(target.id)
        if (state) {
          this.processPingResult(target, state, success, latency, now)
        }

        resolve()
      })

      pingProcess.on('error', () => {
        const now = Date.now()
        const state = this.targetStates.get(target.id)
        if (state) {
          this.processPingResult(target, state, false, null, now)
        }
        resolve()
      })
    })
  }

  private processPingResult(
    target: MonitorTarget, 
    state: TargetState, 
    success: boolean, 
    latency: number | null,
    timestamp: number
  ): void {
    if (success && latency !== null) {
      state.consecutiveFailures = 0
      state.lastLatency = latency
      
      if (state.wasDisconnected) {
        state.wasDisconnected = false
        this.addEvent(target.id, 'reconnect', `${target.name} 已恢复连接`, 'info')
        this.sendAlert('网络恢复', `${target.name} (${target.address}) 已恢复连接`)
      }

      if (latency > this.config.latencyThreshold) {
        this.addEvent(target.id, 'high_latency', `${target.name} 高延迟: ${latency.toFixed(1)}ms`, 'warning')
        if (this.config.alertEnabled) {
          this.sendAlert('高延迟警告', `${target.name} 延迟 ${latency.toFixed(1)}ms 超过阈值`)
        }
      }
    } else {
      state.consecutiveFailures++
      
      if (!state.wasDisconnected && state.consecutiveFailures >= 3) {
        state.wasDisconnected = true
        this.addEvent(target.id, 'disconnect', `${target.name} 连接断开`, 'error')
        this.sendAlert('网络断开', `${target.name} (${target.address}) 无法连接`)
      }
    }

    const dataPoint: MonitorDataPoint = {
      targetId: target.id,
      timestamp,
      latency,
      success,
      packetLoss: state.consecutiveFailures > 0 ? 100 : 0
    }

    this.dataPoints.push(dataPoint)
    this.pruneOldData()
    this.saveData()
  }

  private pruneOldData() {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000
    this.dataPoints = this.dataPoints.filter(p => p.timestamp > oneDayAgo)
    
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    this.events = this.events.filter(e => e.timestamp > sevenDaysAgo)
  }

  private addEvent(
    targetId: string,
    type: NetworkEvent['type'], 
    details: string, 
    severity: NetworkEvent['severity'],
    extraInfo?: NetworkChangeInfo
  ): void {
    const event: NetworkEvent = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      targetId,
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
    const startTime = timeRange ? now - timeRange : this.startTime || now - 24 * 60 * 60 * 1000
    const relevantPoints = this.dataPoints.filter(p => p.timestamp >= startTime)

    const targetStats: TargetStats[] = []
    let totalAvailability = 0
    let enabledTargetCount = 0

    for (const target of this.config.targets) {
      if (!target.enabled) continue
      
      enabledTargetCount++
      const targetPoints = relevantPoints.filter(p => p.targetId === target.id)
      const state = this.targetStates.get(target.id)
      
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
          currentStatus: 'normal',
          currentLatency: state?.lastLatency || null
        })
        continue
      }

      const successfulPings = targetPoints.filter(p => p.success).length
      const totalPings = targetPoints.length
      const latencies = targetPoints.filter(p => p.latency !== null).map(p => p.latency as number)
      
      const avgLatency = latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0
      const availability = (successfulPings / totalPings) * 100
      totalAvailability += availability

      let currentStatus: 'normal' | 'warning' | 'error' = 'normal'
      if (state?.wasDisconnected) {
        currentStatus = 'error'
      } else if (state?.lastLatency && state.lastLatency > this.config.latencyThreshold) {
        currentStatus = 'warning'
      }

      targetStats.push({
        targetId: target.id,
        targetName: target.name,
        targetAddress: target.address,
        uptime: now - targetPoints[0].timestamp,
        avgLatency,
        minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
        maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
        packetLossRate: ((totalPings - successfulPings) / totalPings) * 100,
        totalPings,
        successfulPings,
        availability,
        currentStatus,
        currentLatency: state?.lastLatency || null
      })
    }

    return {
      targets: targetStats,
      overallUptime: this.startTime ? now - this.startTime : 0,
      overallAvailability: enabledTargetCount > 0 ? totalAvailability / enabledTargetCount : 100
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

  getTargetEvents(targetId: string, limit?: number): NetworkEvent[] {
    const targetEvents = this.events.filter(e => e.targetId === targetId || e.targetId === 'network')
    const sorted = targetEvents.sort((a, b) => b.timestamp - a.timestamp)
    return limit ? sorted.slice(0, limit) : sorted
  }

  generateReport(startTime: number, endTime: number): MonitorReport {
    const dataPoints = this.dataPoints.filter(
      p => p.timestamp >= startTime && p.timestamp <= endTime
    )
    const events = this.events.filter(
      e => e.timestamp >= startTime && e.timestamp <= endTime
    )

    const targetReports: TargetReport[] = []

    for (const target of this.config.targets) {
      const targetPoints = dataPoints.filter(p => p.targetId === target.id)
      const targetEvents = events.filter(e => e.targetId === target.id)
      
      const successfulPings = targetPoints.filter(p => p.success).length
      const totalPings = targetPoints.length
      const latencies = targetPoints.filter(p => p.latency !== null).map(p => p.latency as number)
      
      const state = this.targetStates.get(target.id)

      const stats: TargetStats = {
        targetId: target.id,
        targetName: target.name,
        targetAddress: target.address,
        uptime: endTime - startTime,
        avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
        minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
        maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
        packetLossRate: totalPings > 0 ? ((totalPings - successfulPings) / totalPings) * 100 : 0,
        totalPings,
        successfulPings,
        availability: totalPings > 0 ? (successfulPings / totalPings) * 100 : 100,
        currentStatus: state?.wasDisconnected ? 'error' : 'normal',
        currentLatency: state?.lastLatency || null
      }

      targetReports.push({
        targetId: target.id,
        targetName: target.name,
        targetAddress: target.address,
        stats,
        events: targetEvents,
        dataPoints: targetPoints
      })
    }

    return {
      startTime,
      endTime,
      targetReports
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

  getTargets(): MonitorTarget[] {
    return [...this.config.targets]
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

ipcMain.handle('monitor-get-target-events', (_event, targetId: string, limit?: number) => {
  return monitor.getTargetEvents(targetId, limit)
})

ipcMain.handle('monitor-get-report', (_event, startTime: number, endTime: number) => {
  return monitor.generateReport(startTime, endTime)
})

ipcMain.handle('monitor-clear-data', () => {
  monitor.clearData()
  return { success: true }
})

ipcMain.handle('monitor-get-targets', () => {
  return monitor.getTargets()
})

ipcMain.handle('monitor-add-target', (_event, target: Omit<MonitorTarget, 'id'>) => {
  return monitor.addTarget(target)
})

ipcMain.handle('monitor-remove-target', (_event, targetId: string) => {
  return monitor.removeTarget(targetId)
})

ipcMain.handle('monitor-update-target', (_event, targetId: string, updates: Partial<MonitorTarget>) => {
  return monitor.updateTarget(targetId, updates)
})

export default monitor
