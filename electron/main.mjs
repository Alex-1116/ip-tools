import { app, BrowserWindow, ipcMain } from 'electron'
import path from 'path'
import { fileURLToPath } from 'url'
import { networkInterfaces } from 'os'
import axios from 'axios'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

// Get __dirname equivalent in ES modules
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// The built directory structure
// __dirname is dist-electron/main when built
const APP_ROOT = path.join(__dirname, '..')

// 🚧 Use ['ENV_NAME'] avoid vite:define plugin - Vite@2.x
const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']
const MAIN_DIST = APP_ROOT
const RENDERER_DIST = path.join(APP_ROOT, '..', 'dist')

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
  ? path.join(APP_ROOT, 'public')
  : RENDERER_DIST

let win = null

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(MAIN_DIST, 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    titleBarStyle: 'hiddenInset',
    show: false,
  })

  // Test active push message to Renderer-process.
  win.webContents.on('did-finish-load', () => {
    win?.webContents.send('main-process-message', (new Date).toLocaleString())
  })

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(RENDERER_DIST, 'index.html'))
  }

  win.once('ready-to-show', () => {
    win?.show()
    // 打开开发者工具以便调试
    win?.webContents.openDevTools()
  })

  // 监听 preload 加载错误
  win.webContents.on('preload-error', (event, preloadPath, error) => {
    console.error('Preload Error:', preloadPath, error)
  })

  // 监听控制台消息
  win.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[Console ${level}] ${message}`)
  })
}

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
    win = null
  }
})

app.on('activate', () => {
  // On OS X it's common to re-create a window in the app when the
  // dock icon is clicked and there are no other windows open.
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

app.whenReady().then(createWindow)

// IPC Handlers

// 获取本机网络信息
ipcMain.handle('get-local-network-info', async () => {
  const interfaces = networkInterfaces()
  const networkInfo = {
    ipv4: [],
    ipv6: [],
    macAddresses: []
  }

  for (const [name, nets] of Object.entries(interfaces)) {
    if (nets) {
      for (const net of nets) {
        const info = {
          address: net.address,
          netmask: net.netmask,
          mac: net.mac,
          interface: name
        }

        if (net.family === 'IPv4' && !net.internal) {
          networkInfo.ipv4.push(info)
          networkInfo.macAddresses.push({ mac: net.mac, interface: name })
        } else if (net.family === 'IPv6' && !net.internal) {
          networkInfo.ipv6.push(info)
        }
      }
    }
  }

  return networkInfo
})

// 获取公网IP
ipcMain.handle('get-public-ip', async () => {
  try {
    const response = await axios.get('https://api.ipify.org?format=json', {
      timeout: 5000
    })
    return { success: true, ip: response.data.ip }
  } catch (error) {
    try {
      const response = await axios.get('https://httpbin.org/ip', {
        timeout: 5000
      })
      return { success: true, ip: response.data.origin }
    } catch (error) {
      return { success: false, error: '无法获取公网IP' }
    }
  }
})

// 查询IP归属地
ipcMain.handle('query-ip-location', async (_, ip) => {
  try {
    // 使用 ip-api.com (免费，无需API key)
    const response = await axios.get(`http://ip-api.com/json/${ip}?lang=zh-CN`, {
      timeout: 5000
    })
    
    if (response.data.status === 'success') {
      return {
        success: true,
        data: {
          ip: response.data.query,
          country: response.data.country,
          region: response.data.regionName,
          city: response.data.city,
          isp: response.data.isp,
          lat: response.data.lat,
          lon: response.data.lon,
          timezone: response.data.timezone
        }
      }
    } else {
      return { success: false, error: '查询失败' }
    }
  } catch (error) {
    return { success: false, error: '查询失败，请检查网络连接' }
  }
})

// Ping 测试 - 使用系统 ping 命令
ipcMain.handle('ping-host', async (_, host, count = 4) => {
  try {
    const platform = process.platform
    let command
    
    if (platform === 'win32') {
      command = `ping -n ${count} ${host}`
    } else if (platform === 'darwin') {
      command = `ping -c ${count} -i 0.2 ${host}`
    } else {
      command = `ping -c ${count} -i 0.2 ${host}`
    }

    const { stdout } = await execAsync(command, { timeout: 30000 })
    
    // 解析 ping 输出
    const lines = stdout.split('\n')
    const times = []
    let ip = ''
    let packetLoss = 0
    let min = ''
    let max = ''
    let avg = ''
    let stddev = ''
    
    for (const line of lines) {
      // 解析 IP 地址
      if (!ip) {
        const ipMatch = line.match(/\((\d+\.\d+\.\d+\.\d+)\)/) || line.match(/from (\d+\.\d+\.\d+\.\d+)/)
        if (ipMatch) {
          ip = ipMatch[1]
        }
      }
      
      // 解析响应时间
      const timeMatch = line.match(/time[<=]([\d.]+)ms/)
      if (timeMatch) {
        times.push(parseFloat(timeMatch[1]))
      }
      
      // 解析丢包率
      const lossMatch = line.match(/(\d+)% packet loss/)
      if (lossMatch) {
        packetLoss = parseInt(lossMatch[1])
      }
      
      // 解析统计信息 (macOS/Linux)
      const statsMatch = line.match(/min\/avg\/max\/stddev = ([\d.]+)\/([\d.]+)\/([\d.]+)\/([\d.]+)/)
      if (statsMatch) {
        min = statsMatch[1]
        avg = statsMatch[2]
        max = statsMatch[3]
        stddev = statsMatch[4]
      }
      
      // 解析统计信息 (Windows)
      const winStatsMatch = line.match(/Minimum = (\d+)ms, Maximum = (\d+)ms, Average = (\d+)ms/)
      if (winStatsMatch) {
        min = winStatsMatch[1]
        max = winStatsMatch[2]
        avg = winStatsMatch[3]
      }
    }

    return {
      success: true,
      host,
      ip,
      alive: times.length > 0,
      time: times.length > 0 ? times[times.length - 1] : undefined,
      times,
      min,
      max,
      avg,
      packetLoss,
      stddev
    }
  } catch (error) {
    return {
      success: false,
      error: `Ping 失败: ${error}`,
      host,
      alive: false
    }
  }
})

// Traceroute
ipcMain.handle('traceroute', async (_, host) => {
  try {
    const platform = process.platform
    let command
    
    if (platform === 'win32') {
      command = `tracert -h 30 ${host}`
    } else if (platform === 'darwin') {
      command = `traceroute -m 30 ${host}`
    } else {
      command = `traceroute -m 30 ${host}`
    }

    const { stdout } = await execAsync(command, { timeout: 60000 })
    
    // 解析 traceroute 输出
    const lines = stdout.split('\n')
    const hops = []
    
    for (const line of lines) {
      // 匹配 traceroute 输出行
      const match = line.match(/^\s*(\d+)\s+(.+)$/)
      if (match) {
        const hopNum = parseInt(match[1])
        const hopData = match[2]
        
        // 解析时间和IP
        const timeMatches = hopData.match(/(\d+\.?\d*)\s*ms/g)
        const times = timeMatches ? timeMatches.map(t => parseFloat(t)) : []
        
        // 解析主机名和IP
        const hostMatch = hopData.match(/(\S+)\s*\((\d+\.\d+\.\d+\.\d+)\)/)
        const hostname = hostMatch ? hostMatch[1] : undefined
        const ip = hostMatch ? hostMatch[2] : undefined
        
        hops.push({ hop: hopNum, host: hostname, ip, times })
      }
    }

    return { success: true, hops, raw: stdout }
  } catch (error) {
    return { success: false, error: `Traceroute 失败: ${error}` }
  }
})

// DNS 查询
ipcMain.handle('dns-lookup', async (_, domain, type = 'A') => {
  try {
    const { Resolver } = await import('dns/promises')
    const resolver = new Resolver()
    
    let records = []
    
    switch (type.toUpperCase()) {
      case 'A':
        records = await resolver.resolve4(domain)
        break
      case 'AAAA':
        records = await resolver.resolve6(domain)
        break
      case 'MX':
        const mxRecords = await resolver.resolveMx(domain)
        records = mxRecords.map(r => `${r.priority} ${r.exchange}`)
        break
      case 'TXT':
        const txtRecords = await resolver.resolveTxt(domain)
        records = txtRecords.map(r => r.join(''))
        break
      case 'NS':
        records = await resolver.resolveNs(domain)
        break
      case 'CNAME':
        records = await resolver.resolveCname(domain)
        break
      default:
        return { success: false, error: '不支持的记录类型' }
    }

    return { success: true, domain, type: type.toUpperCase(), records }
  } catch (error) {
    return { success: false, error: `DNS 查询失败: ${error}` }
  }
})

// Whois 查询
ipcMain.handle('whois-lookup', async (_, domain) => {
  try {
    let command
    
    if (process.platform === 'win32') {
      // Windows 可能需要安装 whois 工具
      return { success: false, error: 'Windows 平台请手动安装 whois 工具' }
    } else {
      command = `whois ${domain}`
    }

    const { stdout } = await execAsync(command, { timeout: 30000 })
    
    // 解析关键信息
    const lines = stdout.split('\n')
    const info = {}
    
    for (const line of lines) {
      const parts = line.split(':')
      if (parts.length >= 2) {
        const key = parts[0].trim().toLowerCase()
        const value = parts.slice(1).join(':').trim()
        if (key && value && !key.startsWith('%')) {
          info[key] = value
        }
      }
    }

    return { success: true, domain, info, raw: stdout }
  } catch (error) {
    return { success: false, error: `Whois 查询失败: ${error}` }
  }
})

// 网络速度测试 (简化版 - 通过下载测试文件估算)
ipcMain.handle('speed-test', async () => {
  try {
    const testUrls = [
      'https://speed.cloudflare.com/__down?bytes=1000000', // 1MB
      'https://speed.cloudflare.com/__down?bytes=5000000', // 5MB
    ]
    
    const results = []
    
    for (const url of testUrls) {
      const startTime = Date.now()
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 30000,
      })
      const endTime = Date.now()
      
      const duration = (endTime - startTime) / 1000 // 秒
      const bytes = response.data.byteLength
      const mbps = (bytes * 8 / 1000000) / duration
      
      results.push({
        size: bytes,
        duration,
        mbps: Math.round(mbps * 100) / 100
      })
    }

    // 取平均值
    const avgSpeed = results.reduce((sum, r) => sum + r.mbps, 0) / results.length

    return {
      success: true,
      downloadSpeed: Math.round(avgSpeed * 100) / 100,
      details: results
    }
  } catch (error) {
    return { success: false, error: `速度测试失败: ${error}` }
  }
})
