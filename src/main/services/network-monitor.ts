import { ipcMain, Notification, BrowserWindow, app } from 'electron'
import { spawn } from 'child_process'
import * as os from 'os'
import * as fs from 'fs'
import * as path from 'path'
import type { 
  MonitorConfig, 
  MonitorTarget,
  MonitorDataPoint, 
  NetworkEvent, 
  TargetStats,
  AllTargetsStats,
  TargetReport,
  NetworkChangeInfo
} from '../../shared/types'

const DATA_DIR = path.join(app.getPath('userData'), 'network-monitor')
const DATA_FILE = path.join(DATA_DIR, 'monitor-data.json')
const EVENTS_FILE = path.join(DATA_DIR, 'events.json')
const CONFIG_FILE = path.join(DATA_DIR, 'config.json')

const DEFAULT_TARGETS: MonitorTarget[] = [
  { id: 'gateway', name: '本地网关', host: '', enabled: true },
  { id: 'dns-google', name: 'Google DNS', host: '8.8.8.8', enabled: true },
  { id: 'dns-114', name: '114 DNS', host: '114.114.114.114', enabled: true }
]

const DEFAULT_CONFIG: MonitorConfig = {
  targets: DEFAULT_TARGETS,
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
  private dataPoints: Map<string, MonitorDataPoint[]> = new Map()
  private events: NetworkEvent[] = []
  private lastIP: string = ''
  private lastInterface: string = ''
  private consecutiveFailures: Map<string, number> = new Map()
  private wasDisconnected: Map<string, boolean> = new Map()
  private mainWindow: BrowserWindow | null = null
  private currentLatency: Map<string, number | null> = new Map()
  private targetOnlineStatus: Map<string, boolean> = new Map()

  constructor() {
    this.ensureDataDir()
    this.loadData()
    this.loadConfig()
    this.initializeTargets()
    this.startNetworkChangeDetection()
  }

  private ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true })
    }
  }

  private initializeTargets() {
    this.config.targets.forEach(target => {
      if (!this.dataPoints.has(target.id)) {
        this.dataPoints.set(target.id, [])
      }
      if (!this.consecutiveFailures.has(target.id)) {
        this.consecutiveFailures.set(target.id, 0)
      }
      if (!this.wasDisconnected.has(target.id)) {
        this.wasDisconnected.set(target.id, false)
      }
      this.currentLatency.set(target.id, null)
      this.targetOnlineStatus.set(target.id, true)
    })
  }

  private loadData() {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'))
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000
        
        if (data.dataPoints && typeof data.dataPoints === 'object') {
          Object.keys(data.dataPoints).forEach(targetId => {
            const points = data.dataPoints[targetId].filter((p: MonitorDataPoint) => p.timestamp > oneDayAgo)
            this.dataPoints.set(targetId, points)
          })
        }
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
        if (savedConfig.targets && savedConfig.targets.length > 0) {
          this.config = { ...DEFAULT_CONFIG, ...savedConfig }
        } else {
          this.config = { ...DEFAULT_CONFIG }
        }
      } else {
        this.config = { ...DEFAULT_CONFIG }
        this.detectGateway()
      }
    } catch (error) {
      console.error('Failed to load config:', error)
      this.config = { ...DEFAULT_CONFIG }
    }
  }

  private detectGateway() {
    try {
      const interfaces = os.networkInterfaces()
      for (const name of Object.keys(interfaces)) {
        const iface = interfaces[name]
        if (iface) {
          for (const addr of iface) {
            if (addr.family === 'IPv4' && !addr.internal) {
              const parts = addr.address.split('.')
              if (parts.length === 4) {
                const gateway = `${parts[0]}.${parts[1]}.${parts[2]}.1`
                const gatewayTarget = this.config.targets.find(t => t.id === 'gateway')
                if (gatewayTarget) {
                  gatewayTarget.host = gateway
                }
              }
              break
            }
          }
        }
      }
    } catch (error) {
      console.error('Failed to detect gateway:', error)
    }
  }

  private saveData() {
    try {
      const dataPointsObj: { [key: string]: MonitorDataPoint[] } = {}
      this.dataPoints.forEach((value, key) => {
        dataPointsObj[key] = value
      })
      fs.writeFileSync(DATA_FILE, JSON.stringify({ dataPoints: dataPointsObj }))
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
    this.initializeTargets()
    this.saveConfig()
    return this.getConfig()
  }

  addTarget(target: Omit<MonitorTarget, 'id'>): MonitorTarget {
    if (this.config.targets.length >= 5) {
      throw new Error('最多只能添加5个监控目标')
    }
    
    const newTarget: MonitorTarget = {
      ...target,
      id: `target-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    }
    
    this.config.targets.push(newTarget)
    this.dataPoints.set(newTarget.id, [])
    this.consecutiveFailures.set(newTarget.id, 0)
    this.wasDisconnected.set(newTarget.id, false)
    this.currentLatency.set(newTarget.id, null)
    this.targetOnlineStatus.set(newTarget.id, true)
    this.saveConfig()
    
    return newTarget
  }

  removeTarget(targetId: string): boolean {
    const index = this.config.targets.findIndex(t => t.id === targetId)
    if (index === -1) return false
    
    this.config.targets.splice(index, 1)
    this.dataPoints.delete(targetId)
    this.consecutiveFailures.delete(targetId)
    this.wasDisconnected.delete(targetId)
    this.currentLatency.delete(targetId)
    this.targetOnlineStatus.delete(targetId)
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
      this.consecutiveFailures.set(target.id, 0)
      this.wasDisconnected.set(target.id, false)
    })
    
    await this.captureInitialState()
    await this.runPingAll()
    this.intervalId = setInterval(() => this.runPingAll(), this.config.interval)
    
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
      
      this.config.targets.forEach(target => {
        this.addEvent(target.id, target.name, 'network_change', 
          `网络切换: ${this.lastIP} -> ${currentIP}`, 'info', changeInfo)
      })
    }

    this.lastIP = currentIP
    this.lastInterface = currentInterface
  }

  private async runPingAll(): Promise<void> {
    const enabledTargets = this.config.targets.filter(t => t.enabled)
    await Promise.all(enabledTargets.map(target => this.runPing(target)))
  }

  private async runPing(target: MonitorTarget): Promise<void> {
    if (!target.host) {
      this.detectGateway()
      const gatewayTarget = this.config.targets.find(t => t.id === 'gateway')
      if (gatewayTarget && !gatewayTarget.host) {
        return
      }
    }

    const host = target.host
    const isWindows = process.platform === 'win32'
    const args = isWindows 
      ? ['-n', '1', '-w', '2000', host]
      : ['-c', '1', '-W', '2', host]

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

        const consecutiveFails = this.consecutiveFailures.get(target.id) || 0
        const wasDisconnected = this.wasDisconnected.get(target.id) || false

        if (success && latency !== null) {
          this.consecutiveFailures.set(target.id, 0)
          this.currentLatency.set(target.id, latency)
          this.targetOnlineStatus.set(target.id, true)
          
          if (wasDisconnected) {
            this.wasDisconnected.set(target.id, false)
            this.addEvent(target.id, target.name, 'reconnect', 
              `网络恢复连接到 ${target.name} (${host})`, 'info')
            this.sendAlert('网络恢复', `${target.name} 已重新连接`)
          }

          if (latency > this.config.latencyThreshold) {
            this.addEvent(target.id, target.name, 'high_latency', 
              `${target.name} 高延迟警告: ${latency.toFixed(1)}ms`, 'warning')
            if (this.config.alertEnabled) {
              this.sendAlert('高延迟警告', 
                `${target.name} 延迟 ${latency.toFixed(1)}ms 超过阈值 ${this.config.latencyThreshold}ms`)
            }
          }
        } else {
          this.consecutiveFailures.set(target.id, consecutiveFails + 1)
          this.currentLatency.set(target.id, null)
          this.targetOnlineStatus.set(target.id, false)
          
          if (!wasDisconnected && consecutiveFails + 1 >= 3) {
            this.wasDisconnected.set(target.id, true)
            this.addEvent(target.id, target.name, 'disconnect', 
              `${target.name} 网络断开: 无法连接到 ${host}`, 'error')
            this.sendAlert('网络断开', `${target.name} 无法连接到 ${host}`)
          }
        }

        const dataPoint: MonitorDataPoint = {
          targetId: target.id,
          timestamp: now,
          latency,
          success,
          packetLoss: consecutiveFails > 0 ? 100 : 0
        }

        const points = this.dataPoints.get(target.id) || []
        points.push(dataPoint)
        this.pruneOldData(target.id)
        this.dataPoints.set(target.id, points)
        this.saveData()

        const stats = this.calculateTargetStats(target.id)
        this.sendToRenderer('monitor-data', {
          targetId: target.id,
          dataPoint,
          stats
        })

        resolve()
      })

      pingProcess.on('error', () => {
        const dataPoint: MonitorDataPoint = {
          targetId: target.id,
          timestamp: Date.now(),
          latency: null,
          success: false,
          packetLoss: 100
        }
        
        const points = this.dataPoints.get(target.id) || []
        points.push(dataPoint)
        this.dataPoints.set(target.id, points)
        this.saveData()
        
        this.sendToRenderer('monitor-data', { 
          targetId: target.id,
          dataPoint, 
          stats: this.calculateTargetStats(target.id) 
        })
        resolve()
      })
    })
  }

  private pruneOldData(targetId: string) {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000
    const points = this.dataPoints.get(targetId) || []
    const filtered = points.filter(p => p.timestamp > oneDayAgo)
    this.dataPoints.set(targetId, filtered)
    
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
    this.events = this.events.filter(e => e.timestamp > sevenDaysAgo)
  }

  private addEvent(
    targetId: string,
    targetName: string,
    type: NetworkEvent['type'], 
    details: string, 
    severity: NetworkEvent['severity'],
    extraInfo?: NetworkChangeInfo
  ): void {
    const event: NetworkEvent = {
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      targetId,
      targetName,
      type,
      timestamp: Date.now(),
      details,
      severity
    }
    this.events.push(event)
    this.pruneOldData(targetId)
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

  calculateTargetStats(targetId: string, timeRange?: number): TargetStats {
    const now = Date.now()
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1000
    const points = this.dataPoints.get(targetId) || []
    const relevantPoints = points.filter(p => p.timestamp >= startTime)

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
      }
    }

    const successfulPings = relevantPoints.filter(p => p.success).length
    const totalPings = relevantPoints.length
    const latencies = relevantPoints.filter(p => p.latency !== null).map(p => p.latency as number)

    return {
      targetId,
      uptime: now - relevantPoints[0].timestamp,
      avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
      packetLossRate: ((totalPings - successfulPings) / totalPings) * 100,
      totalPings,
      successfulPings,
      availability: (successfulPings / totalPings) * 100,
      currentLatency: this.currentLatency.get(targetId) || null,
      isOnline: this.targetOnlineStatus.get(targetId) || false
    }
  }

  getAllTargetsStats(timeRange?: number): AllTargetsStats {
    const stats: AllTargetsStats = {}
    this.config.targets.forEach(target => {
      stats[target.id] = this.calculateTargetStats(target.id, timeRange)
    })
    return stats
  }

  getDataPoints(targetId: string, timeRange?: number): MonitorDataPoint[] {
    const now = Date.now()
    const startTime = timeRange ? now - timeRange : now - 24 * 60 * 60 * 1000
    const points = this.dataPoints.get(targetId) || []
    return points.filter(p => p.timestamp >= startTime)
  }

  getAllDataPoints(timeRange?: number): { [targetId: string]: MonitorDataPoint[] } {
    const result: { [targetId: string]: MonitorDataPoint[] } = {}
    this.config.targets.forEach(target => {
      result[target.id] = this.getDataPoints(target.id, timeRange)
    })
    return result
  }

  getEvents(targetId?: string, limit?: number): NetworkEvent[] {
    let filtered = targetId 
      ? this.events.filter(e => e.targetId === targetId)
      : this.events
    
    const sorted = [...filtered].sort((a, b) => b.timestamp - a.timestamp)
    return limit ? sorted.slice(0, limit) : sorted
  }

  generateTargetReport(targetId: string, startTime: number, endTime: number): TargetReport {
    const points = this.dataPoints.get(targetId) || []
    const dataPoints = points.filter(
      p => p.timestamp >= startTime && p.timestamp <= endTime
    )
    const events = this.events.filter(
      e => e.targetId === targetId && e.timestamp >= startTime && e.timestamp <= endTime
    )

    const successfulPings = dataPoints.filter(p => p.success).length
    const totalPings = dataPoints.length
    const latencies = dataPoints.filter(p => p.latency !== null).map(p => p.latency as number)

    const stats: TargetStats = {
      targetId,
      uptime: endTime - startTime,
      avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
      minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
      packetLossRate: totalPings > 0 ? ((totalPings - successfulPings) / totalPings) * 100 : 0,
      totalPings,
      successfulPings,
      availability: totalPings > 0 ? (successfulPings / totalPings) * 100 : 100,
      currentLatency: this.currentLatency.get(targetId) || null,
      isOnline: this.targetOnlineStatus.get(targetId) || false
    }

    return {
      targetId,
      startTime,
      endTime,
      stats,
      events,
      dataPoints
    }
  }

  clearData(targetId?: string): void {
    if (targetId) {
      this.dataPoints.set(targetId, [])
      this.events = this.events.filter(e => e.targetId !== targetId)
    } else {
      this.dataPoints.clear()
      this.events = []
    }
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

ipcMain.handle('monitor-get-target-stats', (_event, targetId: string, timeRange?: number) => {
  return monitor.calculateTargetStats(targetId, timeRange)
})

ipcMain.handle('monitor-get-all-stats', (_event, timeRange?: number) => {
  return monitor.getAllTargetsStats(timeRange)
})

ipcMain.handle('monitor-get-data', (_event, targetId: string, timeRange?: number) => {
  return monitor.getDataPoints(targetId, timeRange)
})

ipcMain.handle('monitor-get-all-data', (_event, timeRange?: number) => {
  return monitor.getAllDataPoints(timeRange)
})

ipcMain.handle('monitor-get-events', (_event, targetId?: string, limit?: number) => {
  return monitor.getEvents(targetId, limit)
})

ipcMain.handle('monitor-get-target-report', (_event, targetId: string, startTime: number, endTime: number) => {
  return monitor.generateTargetReport(targetId, startTime, endTime)
})

ipcMain.handle('monitor-clear-data', (_event, targetId?: string) => {
  monitor.clearData(targetId)
  return { success: true }
})

export default monitor
