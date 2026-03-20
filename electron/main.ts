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
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // Check if we're in development mode (dev server running)
  if (process.env.NODE_ENV === 'development' || process.env.VITE_DEV_SERVER_URL) {
    const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173'
    mainWindow.loadURL(devServerUrl)
  } else {
    // Load the built files in production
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

// IPC handlers
ipcMain.handle('get-network-interfaces', async () => {
  const interfaces = os.networkInterfaces()
  const result: { name: string; address: string; mac: string; status: string }[] = []

  for (const [name, iface] of Object.entries(interfaces)) {
    if (iface) {
      for (const addr of iface) {
        if (!addr.internal && addr.family === 'IPv4') {
          result.push({
            name,
            address: addr.address,
            mac: addr.mac || '',
            status: 'Up'
          })
        }
      }
    }
  }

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
    const { stdout } = await execAsync(command)
    const lines = stdout.split('\n')

    for (const line of lines) {
      const timeMatch = line.match(/time[=<](\d+\.?\d*)/i)
      const ttlMatch = line.match(/ttl=(\d+)/i)
      const timeoutMatch = line.match(/(timeout|请求超时|Request timed out|100(\.0)?% packet loss)/i)

      if (timeMatch && ttlMatch) {
        results.push({
          time: parseFloat(timeMatch[1]),
          ttl: parseInt(ttlMatch[1]),
          success: true
        })
      } else if (timeoutMatch || (line.includes('timeout') || line.includes('超时') || line.includes('100% packet loss'))) {
        results.push({
          time: 0,
          ttl: 0,
          success: false
        })
      }
    }
  } catch (error) {
    console.error('Ping error:', error)
    // Fill with failed results if command failed
    for (let i = 0; i < count; i++) {
      results.push({
        time: 0,
        ttl: 0,
        success: false
      })
    }
  }

  return results
})

ipcMain.handle('tracert', async (_, target: string) => {
  const platform = process.platform
  let command: string

  if (platform === 'win32') {
    command = `tracert ${target}`
  } else {
    command = `traceroute ${target}`
  }

  try {
    const { stdout } = await execAsync(command)
    return stdout.split('\n').filter(line => line.trim())
  } catch (error) {
    console.error('Tracert error:', error)
    return ['Error running tracert']
  }
})

ipcMain.handle('dns-lookup', async (_, target: string) => {
  try {
    const { stdout } = await execAsync(`nslookup ${target}`)
    return stdout.split('\n').filter(line => line.trim())
  } catch (error) {
    console.error('DNS lookup error:', error)
    return ['Error running DNS lookup']
  }
})

ipcMain.handle('whois', async (_, target: string) => {
  try {
    const { stdout } = await execAsync(`whois ${target}`)
    return stdout.split('\n').filter(line => line.trim())
  } catch (error) {
    console.error('Whois error:', error)
    return ['Error running whois']
  }
})