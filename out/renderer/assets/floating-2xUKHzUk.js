let isRunning = false;
let isOnline = true;
let currentLatency = 0;
let monitorHost = "8.8.8.8";
const statusDot = document.getElementById("statusDot");
const latencyDisplay = document.getElementById("latency");
const hostLabel = document.getElementById("hostLabel");
const toggleBtn = document.getElementById("toggleBtn");
const settingsBtn = document.getElementById("settingsBtn");
const closeBtn = document.getElementById("closeBtn");
function updateUI() {
  if (statusDot) {
    statusDot.className = "status-dot";
    if (!isRunning) {
      statusDot.classList.add("offline");
    } else if (!isOnline) {
      statusDot.classList.add("offline");
    } else if (currentLatency > 100) {
      statusDot.classList.add("warning");
    }
  }
  if (latencyDisplay) {
    latencyDisplay.textContent = isRunning ? `${currentLatency.toFixed(0)}ms` : "--";
    latencyDisplay.className = "latency";
    if (!isRunning) {
      latencyDisplay.classList.add("offline");
    } else if (!isOnline) {
      latencyDisplay.classList.add("offline");
    } else if (currentLatency > 100) {
      latencyDisplay.classList.add("danger");
    } else if (currentLatency > 50) {
      latencyDisplay.classList.add("warning");
    } else {
      latencyDisplay.classList.add("good");
    }
  }
  if (hostLabel) {
    hostLabel.textContent = isRunning ? monitorHost : "已暂停";
  }
  if (toggleBtn) {
    toggleBtn.textContent = isRunning ? "⏸" : "▶";
  }
}
async function init() {
  try {
    const status = await window.electronAPI.getNetworkMonitorStatus();
    isRunning = status.running;
    const settings = await window.electronAPI.getNetworkMonitorSettings();
    monitorHost = settings.host;
    updateUI();
    window.electronAPI.onNetworkMonitorData((data) => {
      isOnline = data.alive;
      currentLatency = data.time;
      updateUI();
    });
    toggleBtn?.addEventListener("click", async () => {
      if (isRunning) {
        await window.electronAPI.networkMonitorStop();
      } else {
        await window.electronAPI.networkMonitorStart();
      }
      isRunning = !isRunning;
      updateUI();
    });
    settingsBtn?.addEventListener("click", () => {
      window.electronAPI.openMainWindow();
    });
    closeBtn?.addEventListener("click", () => {
      window.electronAPI.closeFloatingWindow();
    });
  } catch (error) {
    console.error("Failed to initialize floating window:", error);
  }
}
init();
