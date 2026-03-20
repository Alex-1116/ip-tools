import { BrowserWindow, app, ipcMain } from "electron";
import path from "path";
import { fileURLToPath } from "url";
import { networkInterfaces } from "os";
import axios from "axios";
import { exec } from "child_process";
import { promisify } from "util";
//#region electron/main.mjs
var execAsync = promisify(exec);
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var APP_ROOT = path.join(__dirname, "..");
var VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
var MAIN_DIST = APP_ROOT;
var RENDERER_DIST = path.join(APP_ROOT, "..", "dist");
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(APP_ROOT, "public") : RENDERER_DIST;
var win = null;
function createWindow() {
	win = new BrowserWindow({
		width: 1200,
		height: 800,
		minWidth: 900,
		minHeight: 600,
		webPreferences: {
			preload: path.join(MAIN_DIST, "preload", "preload.js"),
			contextIsolation: true,
			nodeIntegration: false
		},
		titleBarStyle: "hiddenInset",
		show: false
	});
	win.webContents.on("did-finish-load", () => {
		win?.webContents.send("main-process-message", (/* @__PURE__ */ new Date()).toLocaleString());
	});
	if (VITE_DEV_SERVER_URL) win.loadURL(VITE_DEV_SERVER_URL);
	else win.loadFile(path.join(RENDERER_DIST, "index.html"));
	win.once("ready-to-show", () => {
		win?.show();
		win?.webContents.openDevTools();
	});
	win.webContents.on("preload-error", (event, preloadPath, error) => {
		console.error("Preload Error:", preloadPath, error);
	});
	win.webContents.on("console-message", (event, level, message, line, sourceId) => {
		console.log(`[Console ${level}] ${message}`);
	});
}
app.on("window-all-closed", () => {
	if (process.platform !== "darwin") {
		app.quit();
		win = null;
	}
});
app.on("activate", () => {
	if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.whenReady().then(createWindow);
ipcMain.handle("get-local-network-info", async () => {
	const interfaces = networkInterfaces();
	const networkInfo = {
		ipv4: [],
		ipv6: [],
		macAddresses: []
	};
	for (const [name, nets] of Object.entries(interfaces)) if (nets) for (const net of nets) {
		const info = {
			address: net.address,
			netmask: net.netmask,
			mac: net.mac,
			interface: name
		};
		if (net.family === "IPv4" && !net.internal) {
			networkInfo.ipv4.push(info);
			networkInfo.macAddresses.push({
				mac: net.mac,
				interface: name
			});
		} else if (net.family === "IPv6" && !net.internal) networkInfo.ipv6.push(info);
	}
	return networkInfo;
});
ipcMain.handle("get-public-ip", async () => {
	try {
		return {
			success: true,
			ip: (await axios.get("https://api.ipify.org?format=json", { timeout: 5e3 })).data.ip
		};
	} catch (error) {
		try {
			return {
				success: true,
				ip: (await axios.get("https://httpbin.org/ip", { timeout: 5e3 })).data.origin
			};
		} catch (error) {
			return {
				success: false,
				error: "无法获取公网IP"
			};
		}
	}
});
ipcMain.handle("query-ip-location", async (_, ip) => {
	try {
		const response = await axios.get(`http://ip-api.com/json/${ip}?lang=zh-CN`, { timeout: 5e3 });
		if (response.data.status === "success") return {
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
		};
		else return {
			success: false,
			error: "查询失败"
		};
	} catch (error) {
		return {
			success: false,
			error: "查询失败，请检查网络连接"
		};
	}
});
ipcMain.handle("ping-host", async (_, host, count = 4) => {
	try {
		const platform = process.platform;
		let command;
		if (platform === "win32") command = `ping -n ${count} ${host}`;
		else if (platform === "darwin") command = `ping -c ${count} -i 0.2 ${host}`;
		else command = `ping -c ${count} -i 0.2 ${host}`;
		const { stdout } = await execAsync(command, { timeout: 3e4 });
		const lines = stdout.split("\n");
		const times = [];
		let ip = "";
		let packetLoss = 0;
		let min = "";
		let max = "";
		let avg = "";
		let stddev = "";
		for (const line of lines) {
			if (!ip) {
				const ipMatch = line.match(/\((\d+\.\d+\.\d+\.\d+)\)/) || line.match(/from (\d+\.\d+\.\d+\.\d+)/);
				if (ipMatch) ip = ipMatch[1];
			}
			const timeMatch = line.match(/time[<=]([\d.]+)ms/);
			if (timeMatch) times.push(parseFloat(timeMatch[1]));
			const lossMatch = line.match(/(\d+)% packet loss/);
			if (lossMatch) packetLoss = parseInt(lossMatch[1]);
			const statsMatch = line.match(/min\/avg\/max\/stddev = ([\d.]+)\/([\d.]+)\/([\d.]+)\/([\d.]+)/);
			if (statsMatch) {
				min = statsMatch[1];
				avg = statsMatch[2];
				max = statsMatch[3];
				stddev = statsMatch[4];
			}
			const winStatsMatch = line.match(/Minimum = (\d+)ms, Maximum = (\d+)ms, Average = (\d+)ms/);
			if (winStatsMatch) {
				min = winStatsMatch[1];
				max = winStatsMatch[2];
				avg = winStatsMatch[3];
			}
		}
		return {
			success: true,
			host,
			ip,
			alive: times.length > 0,
			time: times.length > 0 ? times[times.length - 1] : void 0,
			times,
			min,
			max,
			avg,
			packetLoss,
			stddev
		};
	} catch (error) {
		return {
			success: false,
			error: `Ping 失败: ${error}`,
			host,
			alive: false
		};
	}
});
ipcMain.handle("traceroute", async (_, host) => {
	try {
		const platform = process.platform;
		let command;
		if (platform === "win32") command = `tracert -h 30 ${host}`;
		else if (platform === "darwin") command = `traceroute -m 30 ${host}`;
		else command = `traceroute -m 30 ${host}`;
		const { stdout } = await execAsync(command, { timeout: 6e4 });
		const lines = stdout.split("\n");
		const hops = [];
		for (const line of lines) {
			const match = line.match(/^\s*(\d+)\s+(.+)$/);
			if (match) {
				const hopNum = parseInt(match[1]);
				const hopData = match[2];
				const timeMatches = hopData.match(/(\d+\.?\d*)\s*ms/g);
				const times = timeMatches ? timeMatches.map((t) => parseFloat(t)) : [];
				const hostMatch = hopData.match(/(\S+)\s*\((\d+\.\d+\.\d+\.\d+)\)/);
				const hostname = hostMatch ? hostMatch[1] : void 0;
				const ip = hostMatch ? hostMatch[2] : void 0;
				hops.push({
					hop: hopNum,
					host: hostname,
					ip,
					times
				});
			}
		}
		return {
			success: true,
			hops,
			raw: stdout
		};
	} catch (error) {
		return {
			success: false,
			error: `Traceroute 失败: ${error}`
		};
	}
});
ipcMain.handle("dns-lookup", async (_, domain, type = "A") => {
	try {
		const { Resolver } = await import("dns/promises");
		const resolver = new Resolver();
		let records = [];
		switch (type.toUpperCase()) {
			case "A":
				records = await resolver.resolve4(domain);
				break;
			case "AAAA":
				records = await resolver.resolve6(domain);
				break;
			case "MX":
				records = (await resolver.resolveMx(domain)).map((r) => `${r.priority} ${r.exchange}`);
				break;
			case "TXT":
				records = (await resolver.resolveTxt(domain)).map((r) => r.join(""));
				break;
			case "NS":
				records = await resolver.resolveNs(domain);
				break;
			case "CNAME":
				records = await resolver.resolveCname(domain);
				break;
			default: return {
				success: false,
				error: "不支持的记录类型"
			};
		}
		return {
			success: true,
			domain,
			type: type.toUpperCase(),
			records
		};
	} catch (error) {
		return {
			success: false,
			error: `DNS 查询失败: ${error}`
		};
	}
});
ipcMain.handle("whois-lookup", async (_, domain) => {
	try {
		let command;
		if (process.platform === "win32") return {
			success: false,
			error: "Windows 平台请手动安装 whois 工具"
		};
		else command = `whois ${domain}`;
		const { stdout } = await execAsync(command, { timeout: 3e4 });
		const lines = stdout.split("\n");
		const info = {};
		for (const line of lines) {
			const parts = line.split(":");
			if (parts.length >= 2) {
				const key = parts[0].trim().toLowerCase();
				const value = parts.slice(1).join(":").trim();
				if (key && value && !key.startsWith("%")) info[key] = value;
			}
		}
		return {
			success: true,
			domain,
			info,
			raw: stdout
		};
	} catch (error) {
		return {
			success: false,
			error: `Whois 查询失败: ${error}`
		};
	}
});
ipcMain.handle("speed-test", async () => {
	try {
		const testUrls = ["https://speed.cloudflare.com/__down?bytes=1000000", "https://speed.cloudflare.com/__down?bytes=5000000"];
		const results = [];
		for (const url of testUrls) {
			const startTime = Date.now();
			const response = await axios.get(url, {
				responseType: "arraybuffer",
				timeout: 3e4
			});
			const duration = (Date.now() - startTime) / 1e3;
			const bytes = response.data.byteLength;
			const mbps = bytes * 8 / 1e6 / duration;
			results.push({
				size: bytes,
				duration,
				mbps: Math.round(mbps * 100) / 100
			});
		}
		const avgSpeed = results.reduce((sum, r) => sum + r.mbps, 0) / results.length;
		return {
			success: true,
			downloadSpeed: Math.round(avgSpeed * 100) / 100,
			details: results
		};
	} catch (error) {
		return {
			success: false,
			error: `速度测试失败: ${error}`
		};
	}
});
//#endregion

//# sourceMappingURL=main.js.map