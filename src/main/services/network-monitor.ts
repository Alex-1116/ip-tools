import { ipcMain, Notification, BrowserWindow } from 'electron'
import { spawn } from 'child_process'
import { networkInterfaces, type NetworkInterfaceInfo } from 'os'
import type { 
  NetworkMonitorConfig, 
  NetworkMonitorData, 
  NetworkEvent, 
  NetworkStats,
  MonitorAlert
} from '../../shared/types'

// 默认配置
const defaultConfig: NetworkMonitorConfig = {
  target: '8.8.8.8',
  interval: 2000,
  enabled: false,
  alertEnabled: true,
  latencyThreshold: 100,
  packetLossThreshold: 10
}

// 监控状态
let monitorConfig: NetworkMonitorConfig = { ...defaultConfig }
let monitorTimer: NodeJS.Timeout | null = null
let isMonitoring = false
let monitorData: NetworkMonitorData[] = []
let networkEvents: NetworkEvent[] = []
let alerts: MonitorAlert[] = []
let lastInterfaceState: string = ''
let floatingWindow: BrowserWindow | null = null
let mainWindow: BrowserWindow | null = null

// 数据保留限制
const MAX_DATA_POINTS = 43200 // 24小时 (每秒2次)
const MAX_EVENTS = 1000
const MAX_ALERTS = 100

// 初始化监控服务
export function initNetworkMonitorService(win: BrowserWindow): void {
  mainWindow = win
  setupIPC()
  startInterfaceWatcher()
}

// 设置IPC处理器
function setupIPC(): void {
  // 获取监控配置
  ipcMain.handle('get-monitor-config', () => monitorConfig)

  // 更新监控配置
  ipcMain.handle('update-monitor-config', (_event, config: Partial<NetworkMonitorConfig>) => {
    monitorConfig = { ...monitorConfig, ...config }
    if (isMonitoring) {
      stopMonitoring()
      startMonitoring()
    }
    return monitorConfig
  })

  // 启动监控
  ipcMain.handle('start-monitoring', () => {
    startMonitoring()
    return true
  })

  // 停止监控
  ipcMain.handle('stop-monitoring', () => {
    stopMonitoring()
    return true
  })

  // 获取监控数据
  ipcMain.handle('get-monitor-data', (_event, timeRange: number) => {
    const cutoff = Date.now() - timeRange
    return monitorData.filter(d => d.timestamp >= cutoff)
  })

  // 获取网络事件
  ipcMain.handle('get-network-events', (_event, limit: number = 100) => {
    return networkEvents.slice(-limit)
  })

  // 获取告警记录
  ipcMain.handle('get-alerts', (_event, limit: number = 50) => {
    return alerts.slice(-limit)
  })

  // 清除数据
  ipcMain.handle('clear-monitor-data', () => {
    monitorData = []
    return true
  })

  // 生成监控报告
  ipcMain.handle('generate-report', (_event, duration: number) => {
    return generateReport(duration)
  })

  // 悬浮窗控制
  ipcMain.handle('toggle-floating-window', () => {
    toggleFloatingWindow()
    return floatingWindow !== null
  })

  ipcMain.handle('get-floating-window-state', () => {
    return {
      enabled: floatingWindow !== null,
      x: floatingWindow?.getBounds().x || 0,
      y: floatingWindow?.getBounds().y || 0,
      opacity: floatingWindow?.getOpacity() || 1
    }
  })
}

// 启动监控
function startMonitoring(): void {
  if (isMonitoring) return

  isMonitoring = true
  monitorConfig.enabled = true

  // 立即执行一次
  performPing()

  // 定时执行
  monitorTimer = setInterval(performPing, monitorConfig.interval)

  // 通知渲染进程
  mainWindow?.webContents.send('monitor-status-changed', { isMonitoring: true })
}

// 停止监控
function stopMonitoring(): void {
  if (!isMonitoring) return

  isMonitoring = false
  monitorConfig.enabled = false

  if (monitorTimer) {
    clearInterval(monitorTimer)
    monitorTimer = null
  }

  mainWindow?.webContents.send('monitor-status-changed', { isMonitoring: false })
}

// 执行单次Ping
async function performPing(): Promise<void> {
  const target = monitorConfig.target
  const timestamp = Date.now()

  try {
    const result = await pingOnce(target)
    const data: NetworkMonitorData = {
      timestamp,
      latency: result.time,
      packetLoss: result.packetLoss,
      alive: result.alive,
      target
    }

    // 添加数据
    monitorData.push(data)

    // 限制数据量
    if (monitorData.length > MAX_DATA_POINTS) {
      monitorData = monitorData.slice(-MAX_DATA_POINTS)
    }

    // 检查告警
    checkAlerts(data)

    // 广播数据到渲染进程
    mainWindow?.webContents.send('monitor-data-update', data)

    // 更新悬浮窗
    updateFloatingWindow(data)
  } catch (error) {
    const data: NetworkMonitorData = {
      timestamp,
      latency: -1,
      packetLoss: 100,
      alive: false,
      target
    }
    monitorData.push(data)
    checkAlerts(data)
    mainWindow?.webContents.send('monitor-data-update', data)
    updateFloatingWindow(data)
  }
}

// 单次Ping
function pingOnce(host: string): Promise<{ time: number; packetLoss: number; alive: boolean }> {
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32'
    const args = isWindows ? ['-n', '1', host] : ['-c', '1', '-W', '2', host]

    const pingProcess = spawn('ping', args)
    let output = ''
    const timeout = setTimeout(() => {
      pingProcess.kill()
      resolve({ time: -1, packetLoss: 100, alive: false })
    }, 5000)

    pingProcess.stdout.on('data', (data: Buffer) => {
      output += data.toString()
    })

    pingProcess.stderr.on('data', (data: Buffer) => {
      output += data.toString()
    })

    pingProcess.on('close', (code: number | null) => {
      clearTimeout(timeout)

      let time = -1
      let packetLoss = 100
      let alive = false

      if (isWindows) {
        const timeMatch = output.match(/时间[=<](\d+)ms/) || output.match(/time[=<](\d+)ms/i)
        if (timeMatch) {
          time = parseInt(timeMatch[1])
          alive = true
          packetLoss = 0
        }
      } else {
        const timeMatch = output.match(/time=(\d+\.?\d*)\s*ms/i)
        if (timeMatch) {
          time = parseFloat(timeMatch[1])
          alive = true
          packetLoss = 0
        }
      }

      resolve({ time, packetLoss, alive: alive && code === 0 })
    })
  })
}

// 检查告警
function checkAlerts(data: NetworkMonitorData): void {
  if (!monitorConfig.alertEnabled) return

  const lastData = monitorData[monitorData.length - 2]

  // 断网告警
  if (!data.alive && lastData?.alive) {
    const alert: MonitorAlert = {
      type: 'disconnected',
      message: `网络连接中断 - 无法访问 ${data.target}`,
      timestamp: data.timestamp,
      value: 100,
      threshold: 0
    }
    addAlert(alert)
    addNetworkEvent('disconnected', `网络连接中断 - 目标: ${data.target}`)
    sendNotification('网络断开', `无法连接到 ${data.target}`)
  }

  // 恢复连接
  if (data.alive && !lastData?.alive) {
    addNetworkEvent('reconnected', `网络连接恢复 - 目标: ${data.target}`)
    sendNotification('网络恢复', `已重新连接到 ${data.target}`)
  }

  // 延迟告警
  if (data.alive && data.latency > monitorConfig.latencyThreshold) {
    const alert: MonitorAlert = {
      type: 'latency',
      message: `网络延迟过高 - ${data.latency.toFixed(0)}ms`,
      timestamp: data.timestamp,
      value: data.latency,
      threshold: monitorConfig.latencyThreshold
    }
    addAlert(alert)
    addNetworkEvent('latency_spike', `延迟飙升: ${data.latency.toFixed(0)}ms`)
  }

  // 丢包告警
  if (data.packetLoss > monitorConfig.packetLossThreshold) {
    const alert: MonitorAlert = {
      type: 'packet_loss',
      message: `丢包率过高 - ${data.packetLoss.toFixed(1)}%`,
      timestamp: data.timestamp,
      value: data.packetLoss,
      threshold: monitorConfig.packetLossThreshold
    }
    addAlert(alert)
    addNetworkEvent('packet_loss_high', `丢包率过高: ${data.packetLoss.toFixed(1)}%`)
  }
}

// 添加告警
function addAlert(alert: MonitorAlert): void {
  alerts.push(alert)
  if (alerts.length > MAX_ALERTS) {
    alerts = alerts.slice(-MAX_ALERTS)
  }
  mainWindow?.webContents.send('alert-received', alert)
}

// 添加网络事件
function addNetworkEvent(type: NetworkEvent['type'], message: string, details?: Record<string, unknown>): void {
  const event: NetworkEvent = {
    id: Date.now().toString(),
    type,
    message,
    timestamp: Date.now(),
    details
  }
  networkEvents.push(event)
  if (networkEvents.length > MAX_EVENTS) {
    networkEvents = networkEvents.slice(-MAX_EVENTS)
  }
  mainWindow?.webContents.send('network-event', event)
}

// 发送系统通知
function sendNotification(title: string, body: string): void {
  if (!monitorConfig.alertEnabled) return

  new Notification({
    title,
    body,
    icon: './assets/icon.png'
  }).show()
}

// 生成报告
function generateReport(duration: number): NetworkStats {
  const cutoff = Date.now() - duration
  const data = monitorData.filter(d => d.timestamp >= cutoff)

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
    }
  }

  const successfulPings = data.filter(d => d.alive).length
  const latencies = data.filter(d => d.alive).map(d => d.latency)

  return {
    target: monitorConfig.target,
    startTime: data[0].timestamp,
    endTime: data[data.length - 1].timestamp,
    totalPings: data.length,
    successfulPings,
    failedPings: data.length - successfulPings,
    availability: (successfulPings / data.length) * 100,
    avgLatency: latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0,
    minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
    maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
    avgPacketLoss: data.reduce((a, b) => a + b.packetLoss, 0) / data.length
  }
}

// 启动网络接口监控
function startInterfaceWatcher(): void {
  // 初始状态
  lastInterfaceState = JSON.stringify(networkInterfaces())

  // 每5秒检查一次网络接口变化
  setInterval(() => {
    const currentInterfaces = networkInterfaces()
    const currentState = JSON.stringify(currentInterfaces)

    if (currentState !== lastInterfaceState) {
      // 检测变化
      const prevInterfaces = JSON.parse(lastInterfaceState)
      detectInterfaceChanges(prevInterfaces, currentInterfaces)
      lastInterfaceState = currentState
    }
  }, 5000)
}

// 检测接口变化
function detectInterfaceChanges(prev: NodeJS.Dict<NetworkInterfaceInfo[]>, current: NodeJS.Dict<NetworkInterfaceInfo[]>): void {
  const prevKeys = Object.keys(prev)
  const currentKeys = Object.keys(current)

  // 检测新增接口
  currentKeys.forEach(key => {
    if (!prevKeys.includes(key)) {
      addNetworkEvent('interface_change', `网络接口新增: ${key}`)
    }
  })

  // 检测移除接口
  prevKeys.forEach(key => {
    if (!currentKeys.includes(key)) {
      addNetworkEvent('interface_change', `网络接口移除: ${key}`)
    }
  })

  // 检测IP变化
  currentKeys.forEach(key => {
    if (prevKeys.includes(key)) {
      const prevAddrs = prev[key]?.map((a: NetworkInterfaceInfo) => a.address).join(',') || ''
      const currAddrs = current[key]?.map((a: NetworkInterfaceInfo) => a.address).join(',') || ''
      if (prevAddrs !== currAddrs) {
        addNetworkEvent('ip_change', `IP地址变更: ${key}`, { prev: prevAddrs, current: currAddrs })
      }
    }
  })
}

// 切换悬浮窗
function toggleFloatingWindow(): void {
  if (floatingWindow) {
    floatingWindow.close()
    floatingWindow = null
  } else {
    createFloatingWindow()
  }
}

// 创建悬浮窗
function createFloatingWindow(): void {
  floatingWindow = new BrowserWindow({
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
  })

  floatingWindow.loadURL(`data:text/html,${encodeURIComponent(getFloatingWindowHTML())}`)

  floatingWindow.on('closed', () => {
    floatingWindow = null
  })
}

// 更新悬浮窗
function updateFloatingWindow(data: NetworkMonitorData): void {
  if (!floatingWindow || floatingWindow.isDestroyed()) return

  const status = data.alive ? (data.latency > monitorConfig.latencyThreshold ? 'warning' : 'good') : 'error'
  const html = getFloatingWindowHTML(data, status)
  floatingWindow.loadURL(`data:text/html,${encodeURIComponent(html)}`)
}

// 悬浮窗HTML
function getFloatingWindowHTML(data?: NetworkMonitorData, status?: string): string {
  const latency = data?.alive ? `${data.latency.toFixed(0)}ms` : '--'
  const packetLoss = data ? `${data.packetLoss.toFixed(1)}%` : '--'
  const color = status === 'good' ? '#22c55e' : status === 'warning' ? '#f59e0b' : '#ef4444'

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
  `
}

// 导出清理函数
export function cleanup(): void {
  stopMonitoring()
  if (floatingWindow) {
    floatingWindow.close()
    floatingWindow = null
  }
}
