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
  TargetMonitorStats
} from '../../shared/types'

const DATA_DIR = path.join(app.getPath('userData'), 'network-monitor')
const DATA_FILE = path.join(DATA_DIR, 'monitor-data.json')
const EVENTS_FILE = path.join(DATA_DIR, 'events.json')
const CONFIG_FILE = path.join(DATA_DIR, 'config.json')

const getDefaultGateway = (): string => {
  try {
    const interfaces = os.networkInterfaces()
    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name]
      if (iface) {
        for (const addr of iface) {
          if (addr.family === 'IPv4' && !addr.internal) {
            const parts = addr.address.split('.')
            return `${parts[0]}.${parts[1]}.${parts[2]}.1`
          }
        }
      }
    }
  } catch (e) {
    console.error('Failed to detect gateway:', e)
  }
  return '192.168.1.1'
}

const DEFAULT_TARGETS: MonitorTarget[] = [
  { id: 'gateway', name: '本地网关', host: getDefaultGateway(), enabled: true },
  { id: 'google-dns', name: 'Google DNS', host: '8.8.8.8', enabled: true },
  { id: '114-dns', name: '114 DNS', host: '114.114.114.114', enabled: true }
]

const DEFAULT_CONFIG: MonitorConfig = {
  targets: DEFAULT_TARGETS,
  interval: 2000,
  latencyThreshold: 100,
  packetLossThreshold: 10,
  alertEnabled: true,
  soundEnabled: false
}

interface TargetState {
  consecutiveFailures: number
  wasDisconnected: boolean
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
          this.config.targets = DEFAULT_TARGETS
        }
      }
    } catch (error) {
      console.error('Failed to load config:', error)
      this.config = { ...DEFAULT_CONFIG }
    }
  }

  private initTargetStates() {
    this.config.targets.forEach(target => {
      if (!this.targetStates.has(target.id)) {
        this.targetStates.set(target.id, {
          consecutiveFailures: 0,
          wasDisconnected: false
        })
      }
    })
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
    return { ...this.config, targets: [...this.config.targets] }
  }

  updateConfig(newConfig: Partial<MonitorConfig>): MonitorConfig {
    this.config = { ...this.config, ...newConfig }
    this.saveConfig()
    this.initTargetStates()
    return this.getConfig()
  }

  addTarget(target: Omit<MonitorTarget, 'id'>): MonitorTarget | null {
    if (this.config.targets.length >= 5) {
      return null
    }
    const newTarget: MonitorTarget = {
      ...target,
      id: `target-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    }
    this.config.targets.push(newTarget)
    this.targetStates.set(newTarget.id, {
      consecutiveFailures: 0,
      wasDisconnected: false
    })
    this.saveConfig()
    return newTarget
  }

  removeTarget(targetId: string): boolean {
    const index = this.config.targets.findIndex(t => t.id === targetId)
    if (index === -1) return false
    this.config.targets.splice(index, 1)
    this.targetStates.delete(targetId)
    this.saveConfig()
    return true
  }

  updateTarget(targetId: string, updates: Partial<MonitorTarget>): MonitorTarget | null {
    const target = this.config.targets.find(t => t.id === targetId)
    if (!target) return null
    Object.assign(target, updates)
    this.saveConfig()
    return target
  }

  async start(): Promise<void> {
    if (this.isRunning) return
    this.isRunning = true
    
    this.config.targets.forEach(target => {
      const state = this.targetStates.get(target.id)
      if (state) {
        state.consecutiveFailures = 0
        state.wasDisconnected = false
      }
    })
    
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
      
      this.addEvent('network_change', `网络切换: ${this.lastIP} -> ${currentIP}`, 'info', undefined, changeInfo)
    }

    this.lastIP = currentIP
    this.lastInterface = currentInterface
  }

  private async runPingCycle(): Promise<void> {
    const enabledTargets = this.config.targets.filter(t => t.enabled)
    const pingPromises = enabledTargets.map(target => this.runPingForTarget(target))
    await Promise.all(pingPromises)
    
    this.pruneOldData()
    this.saveData()
    
    this.sendToRenderer('monitor-data', {
      stats: this.calculateStats()
    })
  }

  private async runPingForTarget(target: MonitorTarget): Promise<void> {
    const isWindows = process.platform === 'win32'
    const args = isWindows 
      ? ['-n', '1', '-w', '2000', target.host]
      : ['-c', '1', '-W', '2', target.host]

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
        const state = this.targetStates.get(target.id) || { consecutiveFailures: 0, wasDisconnected: false }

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
          state.consecutiveFailures = 0
          
          if (state.wasDisconnected) {
            state.wasDisconnected = false
            this.addEvent('reconnect', `网络恢复: ${target.name} (${target.host})`, 'info', target)
            this.sendAlert('网络恢复', `${target.name} 已恢复连接`)
          }

          if (latency > this.config.latencyThreshold) {
            this.addEvent('high_latency', `${target.name} 高延迟: ${latency.toFixed(1)}ms`, 'warning', target)
            if (this.config.alertEnabled) {
              this.sendAlert('高延迟警告', `${target.name} 延迟 ${latency.toFixed(1)}ms 超过阈值`)
            }
          }
        } else {
          state.consecutiveFailures++
          
          if (!state.wasDisconnected && state.consecutiveFailures >= 3) {
            state.wasDisconnected = true
            this.addEvent('disconnect', `${target.name} (${target.host}) 网络断开`, 'error', target)
            this.sendAlert('网络断开', `无法连接到 ${target.name} (${target.host})`)
          }
        }

        const dataPoint: MonitorDataPoint = {
          targetId: target.id,
          timestamp: now,
          latency,
          success,
          packetLoss: state.consecutiveFailures > 0 ? 100 : 0
        }

        this.dataPoints.push(dataPoint)
        this.targetStates.set(target.id, state)
        resolve()
      })

      pingProcess.on('error', () => {
        const state = this.targetStates.get(target.id) || { consecutiveFailures: 0, wasDisconnected: false }
        state.consecutiveFailures++
        
        if (!state.wasDisconnected && state.consecutiveFailures >= 3) {
          state.wasDisconnected = true
          this.addEvent('disconnect', `${target.name} (${target.host}) 网络断开`, 'error', target)
          this.sendAlert('网络断开', `无法连接到 ${target.name} (${target.host})`)
        }

        const dataPoint: MonitorDataPoint = {
          targetId: target.id,
          timestamp: Date.now(),
          latency: null,
          success: false,
          packetLoss: 100
        }
        this.dataPoints.push(dataPoint)
        this.targetStates.set(target.id, state)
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
    target?: MonitorTarget,
    extraInfo?: NetworkChangeInfo
  ): void {
    const event: NetworkEvent = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type,
      timestamp: Date.now(),
      details,
      severity,
      targetId: target?.id,
      targetName: target?.name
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
    
    const targetStats: TargetMonitorStats[] = this.config.targets.map(target => {
      const relevantPoints = this.dataPoints.filter(
        p => p.targetId === target.id && p.timestamp >= startTime
      )
      
      if (relevantPoints.length === 0) {
        return {
          targetId: target.id,
          targetName: target.name,
          uptime: 0,
          avgLatency: 0,
          minLatency: 0,
          maxLatency: 0,
          packetLossRate: 0,
          totalPings: 0,
          successfulPings: 0,
          availability: 100,
          status: 'normal',
          currentLatency: null
        }
      }

      const successfulPings = relevantPoints.filter(p => p.success).length
      const totalPings = relevantPoints.length
      const latencies = relevantPoints.filter(p => p.latency !== null).map(p => p.latency as number)
      const lastPoint = relevantPoints[relevantPoints.length - 1]
      const state = this.targetStates.get(target.id)
      
      let status: 'normal' | 'warning' | 'error' = 'normal'
      if (state?.wasDisconnected) {
        status = 'error'
      } else if (lastPoint.latency && lastPoint.latency > this.config.latencyThreshold) {
        status = 'warning'
      }

      return {
        targetId: target.id,
        targetName: target.name,
        uptime: now - relevantPoints[0].timestamp,
        avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
        minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
        maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
        packetLossRate: ((totalPings - successfulPings) / totalPings) * 100,
        totalPings,
        successfulPings,
        availability: (successfulPings / totalPings) * 100,
        status,
        currentLatency: lastPoint.latency
      }
    })

    const totalPings = targetStats.reduce((sum, t) => sum + t.totalPings, 0)
    const successfulPings = targetStats.reduce((sum, t) => sum + t.successfulPings, 0)
    const avgAvailability = targetStats.length > 0
      ? targetStats.reduce((sum, t) => sum + t.availability, 0) / targetStats.length
      : 100

    return {
      targets: targetStats,
      overall: {
        totalPings,
        successfulPings,
        avgAvailability
      }
    }
  }

  getDataPoints(targetId?: string, timeRange?: number): MonitorDataPoint[] {
    const now = Date.now()
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1000
    let points = this.dataPoints.filter(p => p.timestamp >= startTime)
    if (targetId) {
      points = points.filter(p => p.targetId === targetId)
    }
    return points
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

    return {
      startTime,
      endTime,
      stats: this.calculateStats(endTime - startTime),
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

ipcMain.handle('monitor-add-target', (_event, target: Omit<MonitorTarget, 'id'>) => {
  return monitor.addTarget(target)
})

ipcMain.handle('monitor-remove-target', (_event, targetId: string) => {
  return monitor.removeTarget(targetId)
})

ipcMain.handle('monitor-update-target', (_event, targetId: string, updates: Partial<MonitorTarget>) => {
  return monitor.updateTarget(targetId, updates)
})

ipcMain.handle('monitor-get-status', () => {
  return { running: monitor.isMonitorRunning() }
})

ipcMain.handle('monitor-get-stats', (_event, timeRange?: number) => {
  return monitor.calculateStats(timeRange)
})

ipcMain.handle('monitor-get-data', (_event, targetId?: string, timeRange?: number) => {
  return monitor.getDataPoints(targetId, timeRange)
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
