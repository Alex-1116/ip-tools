import { app, BrowserWindow, ipcMain } from 'electron'
import * as path from 'path'
import * as os from 'os'
import * as net from 'net'
import { exec } from 'child_process'
import { promisify } from 'util'
import { fileURLToPath } from 'url'

const execAsync = promisify(exec)
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// 全局单一窗口实例
let mainWindow: BrowserWindow | null = null
let isQuitting = false

function createWindow() {
  // 严格防止创建多个窗口
  if (mainWindow !== null) {
    console.log('Window already exists, focusing...')
    if (!mainWindow.isDestroyed()) {
      mainWindow.focus()
      if (mainWindow.isMinimized()) {
        mainWindow.restore()
      }
    }
    return mainWindow
  }

  console.log('Creating new window...')
  
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false // 开发模式下禁用web安全策略
    },
    titleBarStyle: 'hiddenInset',
    show: false
  })

  // 窗口加载完成后再显示
  mainWindow.once('ready-to-show', () => {
    console.log('Window ready to show')
    mainWindow?.show()
    mainWindow?.focus()
  })

  // 根据环境加载不同内容
  const isDev = process.env.NODE_ENV === 'development' || process.env.VITE_DEV_SERVER_URL
  
  if (isDev) {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173'
    console.log('Loading dev server:', devServerUrl)
    mainWindow.loadURL(devServerUrl)
    mainWindow.webContents.openDevTools()
  } else {
    console.log('Loading production build')
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  // 窗口关闭时清理引用
  mainWindow.on('closed', () => {
    console.log('Window closed')
    mainWindow = null
  })

  // 处理窗口关闭行为
  mainWindow.on('close', (event) => {
    if (!isQuitting && process.platform === 'darwin') {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  return mainWindow
}

// 应用准备就绪时创建窗口
app.whenReady().then(() => {
  console.log('App ready, creating window...')
  createWindow()
})

// 所有窗口关闭时退出应用（Windows/Linux）
app.on('window-all-closed', () => {
  console.log('All windows closed')
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// macOS: 点击dock图标时重新创建窗口
app.on('activate', () => {
  console.log('App activated')
  if (mainWindow === null) {
    createWindow()
  } else {
    mainWindow?.show()
  }
})

// 防止多次启动应用实例
const gotTheLock = app.requestSingleInstanceLock()

if (!gotTheLock) {
  console.log('Another instance is running, quitting...')
  app.quit()
} else {
  app.on('second-instance', () => {
    console.log('Second instance detected, focusing existing window...')
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}

app.on('before-quit', () => {
  isQuitting = true
})

// 获取公网IP - 在主进程中执行避免CORS问题
async function getPublicIP(): Promise<string> {
  const endpoints = [
    'https://api.ipify.org?format=json',
    'https://api.ip.sb/geoip',
    'https://httpbin.org/ip'
  ]

  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)
      
      const response = await fetch(endpoint, { 
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      })
      
      clearTimeout(timeoutId)
      
      if (!response.ok) continue
      
      const data = await response.json()
      const ip = data.ip || data.origin
      
      if (ip && ip !== '127.0.0.1') {
        return ip
      }
    } catch (err) {
      console.error(`Failed to fetch from ${endpoint}:`, err)
      continue
    }
  }
  
  return '获取失败'
}

// IPC handlers
ipcMain.handle('get-public-ip', async () => {
  console.log('IPC: get-public-ip called')
  return getPublicIP()
})

ipcMain.handle('get-network-interfaces', async () => {
  console.log('IPC: get-network-interfaces called')
  const interfaces = os.networkInterfaces()
  const result: { name: string; address: string; mac: string; status: string; family: string; internal: boolean }[] = []

  for (const [name, iface] of Object.entries(interfaces)) {
    if (iface) {
      for (const addr of iface) {
        result.push({
          name,
          address: addr.address,
          mac: addr.mac || '',
          status: addr.internal ? 'Internal' : 'Up',
          family: addr.family,
          internal: addr.internal
        })
      }
    }
  }

  return result
})

ipcMain.handle('ping', async (_, target: string, count: number = 10) => {
  console.log('IPC: ping called', target, count)
  const results: { time: number; ttl: number; success: boolean }[] = []
  const platform = process.platform

  let command: string
  if (platform === 'win32') {
    command = `ping -n ${count} ${target}`
  } else {
    command = `ping -c ${count} ${target}`
  }

  try {
    const { stdout } = await execAsync(command, { timeout: 60000 })
    const lines = stdout.split('\n')

    for (const line of lines) {
      const timeMatch = line.match(/time[=:<]([\d.]+)\s*ms/i)
      const ttlMatch = line.match(/ttl[=:](\d+)/i)

      if (timeMatch) {
        results.push({
          time: parseFloat(timeMatch[1]),
          ttl: ttlMatch ? parseInt(ttlMatch[1]) : 64,
          success: true
        })
      }
    }

    if (results.length === 0) {
      for (let i = 0; i < count; i++) {
        results.push({ time: 0, ttl: 0, success: false })
      }
    }
  } catch (error: any) {
    const stdout = error?.stdout || ''
    if (stdout) {
      const lines = stdout.split('\n')
      for (const line of lines) {
        const timeMatch = line.match(/time[=:<]([\d.]+)\s*ms/i)
        const ttlMatch = line.match(/ttl[=:](\d+)/i)
        if (timeMatch) {
          results.push({
            time: parseFloat(timeMatch[1]),
            ttl: ttlMatch ? parseInt(ttlMatch[1]) : 64,
            success: true
          })
        }
      }
    }

    while (results.length < count) {
      results.push({ time: 0, ttl: 0, success: false })
    }
  }

  return results.slice(0, count)
})

ipcMain.handle('tracert', async (_, target: string) => {
  console.log('IPC: tracert called', target)
  const platform = process.platform
  let command: string

  if (platform === 'win32') {
    command = `tracert -h 30 ${target}`
  } else {
    command = `traceroute -m 30 -w 2 ${target}`
  }

  try {
    const { stdout } = await execAsync(command, { timeout: 120000 })
    return stdout.split('\n').filter((line: string) => line.trim())
  } catch (error: any) {
    const stdout = error?.stdout || ''
    if (stdout) {
      return stdout.split('\n').filter((line: string) => line.trim())
    }
    return [`路由追踪执行失败: ${error?.message || '未知错误'}`]
  }
})

ipcMain.handle('dns-lookup', async (_, target: string) => {
  console.log('IPC: dns-lookup called', target)
  const results: string[] = []

  try {
    const commands = [
      `nslookup ${target}`,
      `dig +short ${target}`,
      `host ${target}`
    ]

    for (const cmd of commands) {
      try {
        const { stdout } = await execAsync(cmd, { timeout: 10000 })
        if (stdout.trim()) {
          results.push(`> ${cmd}`)
          results.push(...stdout.split('\n').filter((l: string) => l.trim()))
          results.push('')
        }
      } catch {
        // 继续尝试下一个命令
      }
    }

    if (results.length === 0) {
      return ['DNS查询未返回结果']
    }
  } catch (error: any) {
    return [`DNS查询失败: ${error?.message || '未知错误'}`]
  }

  return results
})

ipcMain.handle('whois', async (_, target: string) => {
  console.log('IPC: whois called', target)
  try {
    const { stdout } = await execAsync(`whois ${target}`, { timeout: 30000 })
    return stdout.split('\n').filter((line: string) => line.trim())
  } catch (error: any) {
    const stdout = error?.stdout || ''
    if (stdout) {
      return stdout.split('\n').filter((line: string) => line.trim())
    }
    return ['Whois查询失败，请确保系统已安装whois工具']
  }
})

// Port scan function
function checkPort(host: string, port: number, timeout: number = 2000): Promise<'open' | 'closed' | 'filtered'> {
  return new Promise((resolve) => {
    const socket = new net.Socket()
    let status: 'open' | 'closed' | 'filtered' = 'closed'

    socket.setTimeout(timeout)

    socket.on('connect', () => {
      status = 'open'
      socket.destroy()
    })

    socket.on('timeout', () => {
      status = 'filtered'
      socket.destroy()
    })

    socket.on('error', (err: any) => {
      if (err.code === 'ECONNREFUSED') {
        status = 'closed'
      } else {
        status = 'filtered'
      }
      socket.destroy()
    })

    socket.on('close', () => {
      resolve(status)
    })

    socket.connect(port, host)
  })
}

ipcMain.handle('port-scan', async (_, target: string, ports: number[]) => {
  console.log('IPC: port-scan called', target, ports)
  const results: { port: number; status: 'open' | 'closed' | 'filtered' }[] = []

  const concurrencyLimit = 10
  for (let i = 0; i < ports.length; i += concurrencyLimit) {
    const chunk = ports.slice(i, i + concurrencyLimit)
    const chunkResults = await Promise.all(
      chunk.map(async (port) => {
        const status = await checkPort(target, port, 1500)
        return { port, status }
      })
    )
    results.push(...chunkResults)
  }

  return results.sort((a, b) => a.port - b.port)
})
