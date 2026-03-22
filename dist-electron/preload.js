import { contextBridge as n, ipcRenderer as o } from "electron";
console.log("Preload script executing...");
n.exposeInMainWorld("electronAPI", {
  getNetworkInterfaces: () => (console.log("Calling getNetworkInterfaces from renderer"), o.invoke("get-network-interfaces")),
  ping: (e, r) => (console.log("Calling ping from renderer:", e, r), o.invoke("ping", e, r)),
  tracert: (e) => (console.log("Calling tracert from renderer:", e), o.invoke("tracert", e)),
  dnsLookup: (e) => (console.log("Calling dnsLookup from renderer:", e), o.invoke("dns-lookup", e)),
  whois: (e) => (console.log("Calling whois from renderer:", e), o.invoke("whois", e))
});
console.log("electronAPI exposed successfully");
