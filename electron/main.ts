import { app, BrowserWindow, ipcMain } from 'electron'
import * as path from 'path'
import * as os from 'os'
import { exec } from 'child_process'
import { promisify } from 'util'
import { fileURLToPath } from 'url'

const execAsync = promisify(exec)
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

let mainWindow: BrowserWindow | null = null

function createWindow() {
  if (mainWindow) {
    mainWindow.focus()
    return
  }

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 15, y: 15 }
  })

  if (process.env.NODE_ENV === 'development' || process.env.VITE_DEV_SERVER_URL) {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173'
    mainWindow.loadURL(devServerUrl)
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow()
  }
})

ipcMain.handle('get-network-interfaces', async () => {
  const interfaces = os.networkInterfaces()
  const result: { name: string; address: string; mac: string; status: string; family: string }[] = []

  for (const [name, iface] of Object.entries(interfaces)) {
    if (iface) {
      for (const addr of iface) {
        if (!addr.internal) {
          result.push({
            name,
            address: addr.address,
            mac: addr.mac || '',
            status: 'Up',
            family: addr.family === 4 ? 'IPv4' : 'IPv6'
          })
        }
      }
    }
  }

  console.log('Network interfaces:', result)
  return result
})

ipcMain.handle('ping', async (_, target: string, count: number = 10) => {
  const results: { time: number; ttl: number; success: boolean }[] = []
  const platform = process.platform

  let command: string
  if (platform === 'win32') {
    command = `ping -n ${count} ${target}`
  } else {
    command = `ping -c ${count} ${target}`
  }

  try {
    console.log('Executing ping command:', command)
    const { stdout } = await execAsync(command, { timeout: 30000 })
    console.log('Ping output:', stdout)
    const lines = stdout.split('\n')

    for (const line of lines) {
      const timeMatch = line.match(/time[=<](\d+\.?\d*)\s*ms/i) || 
                        line.match(/time=(\d+\.?\d*)\s*ms/i) ||
                        line.match(/(\d+\.?\d*)\s*ms/i)
      const ttlMatch = line.match(/ttl=(\d+)/i)
      const timeoutMatch = line.match(/(timeout|请求超时|Request timed out|100(\.0)?% packet loss)/i)

      if (timeMatch && ttlMatch) {
        results.push({
          time: parseFloat(timeMatch[1]),
          ttl: parseInt(ttlMatch[1]),
          success: true
        })
      } else if (timeoutMatch || line.includes('timeout') || line.includes('超时') || line.includes('100% packet loss')) {
        results.push({
          time: 0,
          ttl: 0,
          success: false
        })
      }
    }

    if (results.length === 0) {
      const bytesMatch = stdout.match(/(\d+)\s+bytes\s+from/i)
      if (bytesMatch) {
        for (let i = 0; i < count; i++) {
          results.push({
            time: 0,
            ttl: 64,
            success: true
          })
        }
      }
    }
  } catch (error) {
    console.error('Ping error:', error)
    for (let i = 0; i < count; i++) {
      results.push({
        time: 0,
        ttl: 0,
        success: false
      })
    }
  }

  console.log('Ping results:', results)
  return results
})

ipcMain.handle('tracert', async (_, target: string) => {
  const platform = process.platform
  let command: string

  if (platform === 'win32') {
    command = `tracert -d ${target}`
  } else {
    command = `traceroute ${target}`
  }

  try {
    console.log('Executing tracert command:', command)
    const { stdout } = await execAsync(command, { timeout: 60000 })
    console.log('Tracert output:', stdout)
    return stdout.split('\n').filter(line => line.trim())
  } catch (error) {
    console.error('Tracert error:', error)
    const err = error as { message?: string; stderr?: string; stdout?: string }
    if (err.stdout) {
      return err.stdout.split('\n').filter(line => line.trim())
    }
    if (err.stderr) {
      return err.stderr.split('\n').filter(line => line.trim())
    }
    return [`执行路由追踪失败: ${err.message || '未知错误'}`]
  }
})

ipcMain.handle('dns-lookup', async (_, target: string) => {
  const command = `nslookup ${target}`

  try {
    console.log('Executing DNS lookup command:', command)
    const { stdout } = await execAsync(command, { timeout: 10000 })
    console.log('DNS lookup output:', stdout)
    return stdout.split('\n').filter(line => line.trim())
  } catch (error) {
    console.error('DNS lookup error:', error)
    const err = error as { message?: string; stderr?: string; stdout?: string }
    if (err.stdout) {
      return err.stdout.split('\n').filter(line => line.trim())
    }
    if (err.stderr) {
      return err.stderr.split('\n').filter(line => line.trim())
    }
    return [`执行DNS查询失败: ${err.message || '未知错误'}`]
  }
})

ipcMain.handle('whois', async (_, target: string) => {
  try {
    console.log('Executing whois command for:', target)
    const { stdout } = await execAsync(`whois ${target}`, { timeout: 30000 })
    console.log('Whois output length:', stdout.length)
    return stdout.split('\n').filter(line => line.trim())
  } catch (error) {
    console.error('Whois error:', error)
    const err = error as { message?: string; stderr?: string; stdout?: string }
    if (err.stdout) {
      return err.stdout.split('\n').filter(line => line.trim())
    }
    return [
      '执行Whois查询失败',
      '可能原因：',
      '1. 未安装whois命令（macOS可运行: brew install whois）',
      '2. 网络连接问题',
      '3. 目标地址无效'
    ]
  }
})
