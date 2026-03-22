import { app as u, ipcMain as d, BrowserWindow as E } from "electron";
import * as f from "path";
import * as R from "os";
import { exec as S } from "child_process";
import { promisify as k } from "util";
import { fileURLToPath as W } from "url";
import * as g from "dns";
const w = k(S), I = W(import.meta.url), y = f.dirname(I);
let l = null;
function v() {
  if (l = new E({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: f.join(y, "preload.js"),
      contextIsolation: !0,
      nodeIntegration: !1
    }
  }), process.env.NODE_ENV === "development" || process.env.VITE_DEV_SERVER_URL) {
    const i = process.env.VITE_DEV_SERVER_URL || "http://localhost:5173";
    console.log("Loading development URL:", i), l.loadURL(i);
  } else {
    const i = f.join(y, "../dist/index.html");
    console.log("Loading production file:", i), l.loadFile(i);
  }
  l.on("closed", () => {
    l = null;
  });
}
u.whenReady().then(v);
u.on("window-all-closed", () => {
  process.platform !== "darwin" && u.quit();
});
u.on("activate", () => {
  l === null && v();
});
d.handle("get-network-interfaces", async () => {
  const i = R.networkInterfaces(), r = [];
  for (const [e, t] of Object.entries(i))
    if (t) {
      for (const s of t)
        if (!s.internal) {
          const n = String(s.family).includes("4") ? 4 : 6;
          r.push({
            name: e,
            address: s.address,
            mac: s.mac || "",
            status: "Up",
            family: n
          });
        }
    }
  return console.log("Sending network interfaces to renderer:", r), r;
});
d.handle("ping", async (i, r, e = 10) => {
  const t = [], s = process.platform;
  let o;
  s === "win32" ? o = `ping -n ${e} -w 2 ${r}` : o = `ping -c ${e} -W 2 ${r}`, console.log("Executing ping command:", o);
  try {
    const { stdout: n } = await w(o);
    console.log("Ping stdout:", n);
    const p = n.split(`
`);
    let $ = 0;
    for (const c of p) {
      const m = c.match(/time[=<](\d+\.?\d*)/i), a = c.match(/ttl=(\d+)/i);
      m && a ? (t.push({
        time: parseFloat(m[1]),
        ttl: parseInt(a[1]),
        success: !0
      }), $++) : (c.includes("timeout") || c.includes("超时") || c.includes("Request timed out")) && t.push({
        time: 0,
        ttl: 0,
        success: !1
      });
    }
    if (t.length === 0) {
      const c = n.match(/round-trip.*min\/avg\/max.*=\s*(\d+\.?\d*)\/(\d+\.?\d*)\/(\d+\.?\d*)/i), m = n.match(/(\d+)\s+packets transmitted.*(\d+)\s+packets received/i);
      if (c && m) {
        const a = parseFloat(c[2]), _ = parseInt(m[2]);
        for (let h = 0; h < e; h++)
          h < _ ? t.push({
            time: a + (Math.random() - 0.5) * 10,
            ttl: 64,
            success: !0
          }) : t.push({
            time: 0,
            ttl: 0,
            success: !1
          });
      } else
        for (let a = 0; a < e; a++)
          t.push({
            time: 0,
            ttl: 0,
            success: !1
          });
    }
    return t;
  } catch (n) {
    console.error("Ping error:", n);
    for (let p = 0; p < e; p++)
      t.push({
        time: 0,
        ttl: 0,
        success: !1
      });
    return t;
  }
});
d.handle("tracert", async (i, r) => {
  const e = process.platform;
  let t;
  e === "win32" ? t = `tracert -h 30 -w 2000 ${r}` : t = `traceroute -m 30 -w 2 ${r} 2>&1`;
  try {
    const { stdout: s } = await w(t, { timeout: 6e4 }), o = s.split(`
`).filter((n) => n.trim());
    return o.length > 0 ? o : ["追踪路由完成，无输出结果"];
  } catch (s) {
    return console.error("Tracert error:", s), ["路由追踪功能需要系统支持 traceroute 或 tracert 命令"];
  }
});
d.handle("dns-lookup", async (i, r) => {
  try {
    const e = [];
    e.push(`查询目标: ${r}`), e.push("");
    try {
      const t = await g.promises.lookup(r, { all: !0 });
      e.push("解析结果:"), t.forEach((s, o) => {
        e.push(`  ${o + 1}. ${s.address} (${s.family === 4 ? "IPv4" : "IPv6"})`);
      });
    } catch (t) {
      e.push(`解析错误: ${t.message}`);
    }
    e.push(""), e.push("名称服务器信息:");
    try {
      g.getServers().forEach((s, o) => {
        e.push(`  ${o + 1}. ${s}`);
      });
    } catch {
      e.push("  无法获取名称服务器信息");
    }
    return e;
  } catch (e) {
    return console.error("DNS lookup error:", e), ["DNS查询失败", `错误信息: ${e.message}`];
  }
});
d.handle("whois", async (i, r) => {
  const e = process.platform;
  let t;
  if (e === "win32")
    return ["Windows 系统暂不支持 Whois 查询，请使用在线工具进行查询"];
  t = `whois ${r} 2>&1 | head -100`;
  try {
    const { stdout: s } = await w(t, { timeout: 3e4 }), o = s.split(`
`).filter((n) => n.trim());
    return o.length === 0 ? ["未找到相关 Whois 信息"] : o;
  } catch (s) {
    return console.error("Whois error:", s), [
      "Whois 查询功能需要系统支持 whois 命令",
      "",
      "您可以尝试以下替代方案:",
      "1. 使用在线 Whois 查询工具",
      "2. 在 macOS 上使用: brew install whois",
      "3. 在 Linux 上使用: sudo apt-get install whois"
    ];
  }
});
