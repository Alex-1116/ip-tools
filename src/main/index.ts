import { app, BrowserWindow, ipcMain, screen } from 'electron'
import path from 'path'
import { fileURLToPath } from 'url'
import { setMonitorWindow } from './services/network-monitor'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL']

let mainWindow: BrowserWindow | null = null
let floatingWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true
    },
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 15, y: 15 }
  })

  setMonitorWindow(mainWindow)

  if (VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL)
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function createFloatingWindow() {
  if (floatingWindow) {
    floatingWindow.show()
    floatingWindow.focus()
    return
  }

  const { width } = screen.getPrimaryDisplay().workAreaSize

  floatingWindow = new BrowserWindow({
    width: 180,
    height: 80,
    x: width - 200,
    y: 50,
    frame: false,
    alwaysOnTop: true,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  if (VITE_DEV_SERVER_URL) {
    floatingWindow.loadURL(VITE_DEV_SERVER_URL + '#floating')
  } else {
    floatingWindow.loadFile(path.join(__dirname, '../renderer/index.html'), { hash: 'floating' })
  }

  floatingWindow.on('closed', () => {
    floatingWindow = null
  })
}

ipcMain.handle('toggle-floating-window', () => {
  if (floatingWindow) {
    if (floatingWindow.isVisible()) {
      floatingWindow.hide()
      return { visible: false }
    } else {
      floatingWindow.show()
      floatingWindow.focus()
      return { visible: true }
    }
  } else {
    createFloatingWindow()
    return { visible: true }
  }
})

ipcMain.handle('close-floating-window', () => {
  if (floatingWindow) {
    floatingWindow.close()
    floatingWindow = null
  }
  return { success: true }
})

ipcMain.handle('get-floating-status', () => {
  return { visible: floatingWindow?.isVisible() ?? false }
})

app.whenReady().then(() => {
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

import './services/ip-info'
import './services/ip-query'
import './services/ping'
import './services/network-diag'
import './services/network-monitor'
