const state = {
  screen: "welcome",
  layout: "lanyard-duo",
  frame: "lilac",
  stream: null,
  photos: [],
  customTemplate: null,
  busy: false,
  timer: null,
  toastTimer: null,
};

const screens = [...document.querySelectorAll("[data-screen]")];
const video = document.querySelector("#camera-video");
const cameraStage = document.querySelector("#camera-stage");
const cameraPlaceholder = document.querySelector("#camera-placeholder");
const cameraStatus = document.querySelector("#camera-status");
const captureButton = document.querySelector("#capture-button");
const captureLabel = document.querySelector("#capture-label");
const shotCount = document.querySelector("#shot-count");
const countdown = document.querySelector("#countdown");
const flashOverlay = document.querySelector("#flash-overlay");
const resultCanvas = document.querySelector("#photo-result");
const resultWrap = document.querySelector("#photo-result-wrap");
const toast = document.querySelector("#toast");
const layoutOptions = document.querySelector(".layout-options");
const templateCloudStatus = document.querySelector("#template-cloud-status");
const operatorLoginForm = document.querySelector("#operator-login-form");
const operatorLoginStatus = document.querySelector("#operator-login-status");
const operatorDashboardStatus = document.querySelector("#operator-dashboard-status");
const templateEditorForm = document.querySelector("#template-editor-form");
const templateEditorStatus = document.querySelector("#template-editor-status");
const slotEditorCanvas = document.querySelector("#slot-editor-canvas");
const slotEditorContext = slotEditorCanvas.getContext("2d");
const managedTemplateList = document.querySelector("#managed-template-list");
const editorSlotCount = document.querySelector("#editor-slot-count");

const frameDetails = {
  coral: { color: "#ed4b9a", pale: "#fff0f7", mark: "✳" },
  mint: { color: "#74a786", pale: "#edf0d2", mark: "✿" },
  lilac: { color: "#9e82cf", pale: "#f2e8f3", mark: "✦" },
};

const customTemplates = new Map();
const operatorStorageKey = "homebooth.operator.session";
let managedTemplates = [];
let editorFrameImage = null;
let editorFrameFile = null;
let editorFramePath = null;
let editorSlots = [];
let editorSelectedSlot = -1;
let editorPointer = null;
let editorDraft = null;
let editingTemplateId = null;
const duoLayouts = new Set([
  "movie-duo",
  "gingham-duo",
  "botanical-duo",
  "denim-duo",
  "receipt-duo",
  "lanyard-duo",
  "choco-duo",
  "blue-film-duo",
]);

function getLayoutShotCount(layout = state.layout) {
  const customTemplate = customTemplates.get(layout);
  if (customTemplate) return customTemplate.photo_slots.length;
  const template = document.querySelector(`[data-layout="${layout}"]`);
  return template?.querySelectorAll(".layout-art i").length ?? 0;
}

const templateFilters = { slots: "all", size: "all", category: "all", search: "" };

function selectFrame(frame) {
  state.frame = frame;
  document.querySelectorAll(".frame-option").forEach((option) => {
    const selected = option.dataset.frame === frame;
    option.classList.toggle("is-selected", selected);
    option.setAttribute("aria-pressed", String(selected));
  });
  cameraStage.dataset.frame = frame;
  resultWrap.dataset.frame = frame;
  if (state.photos.length) drawComposite(resultCanvas, state.photos);
}

function selectTemplate(button) {
  state.layout = button.dataset.layout;
  state.customTemplate = customTemplates.get(state.layout) ?? null;
  document.querySelectorAll(".layout-option").forEach((option) => {
    const selected = option === button;
    option.classList.toggle("is-selected", selected);
    option.setAttribute("aria-pressed", String(selected));
  });
  if (button.dataset.frame) selectFrame(button.dataset.frame);
  updateShotCount();
}

function applyTemplateFilters() {
  const cards = [...document.querySelectorAll(".layout-option")];
  const visibleCards = [];
  cards.forEach((card) => {
    const slots = getLayoutShotCount(card.dataset.layout);
    const searchableText = `${card.querySelector(".template-copy").textContent} ${card.querySelector(".template-meta").textContent}`
      .toLocaleLowerCase("id");
    const matches =
      (templateFilters.slots === "all" || slots === Number(templateFilters.slots)) &&
      (templateFilters.size === "all" || card.dataset.size === templateFilters.size) &&
      (templateFilters.category === "all" || card.dataset.category === templateFilters.category) &&
      searchableText.includes(templateFilters.search);
    card.hidden = !matches;
    if (matches) visibleCards.push(card);
  });

  const count = document.querySelector("#template-total");
  count.textContent = `${visibleCards.length} template`;
  document.querySelector("#empty-templates").hidden = visibleCards.length > 0;
  const selected = document.querySelector(".layout-option.is-selected");
  if (selected?.hidden && visibleCards[0]) selectTemplate(visibleCards[0]);
}

function setScreen(name) {
  state.screen = name;
  screens.forEach((screen) => {
    const active = screen.dataset.screen === name;
    screen.hidden = !active;
    screen.classList.toggle("is-active", active);
  });
  window.scrollTo(0, 0);
  resetIdleTimer();

  if (name === "camera") {
    updateShotCount();
    updateCaptureButton();
  } else {
    stopCamera();
  }
}

function updateShotCount() {
  const total = getLayoutShotCount();
  const current = Math.min(state.photos.length + 1, total);
  shotCount.textContent = `FOTO ${current} DARI ${total}`;
}

function updateCaptureButton() {
  if (state.busy) {
    captureButton.disabled = true;
    captureLabel.textContent = "Siap-siap...";
    return;
  }

  captureButton.disabled = false;
  if (!state.stream) {
    captureLabel.textContent = "Nyalakan kamera";
  } else if (state.photos.length < getLayoutShotCount()) {
    captureLabel.textContent = state.photos.length ? "Foto berikutnya" : "Mulai foto";
  } else {
    captureLabel.textContent = "Foto ulang";
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 5200);
}

function stopCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }
  video.srcObject = null;
  video.dataset.ready = "false";
  cameraPlaceholder.hidden = false;
}

async function startCamera() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    cameraStatus.textContent = "Kamera perlu Safari dengan koneksi aman (HTTPS).";
    cameraStatus.classList.add("error");
    showToast("Buka Homebooth lewat HTTPS, lalu izinkan akses kamera di Safari.");
    return false;
  }

  cameraStatus.classList.remove("error");
  cameraStatus.textContent = "Meminta izin kamera...";
  captureButton.disabled = true;

  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 1920 },
        height: { ideal: 1440 },
      },
    });
    video.srcObject = state.stream;
    await video.play();
    await new Promise((resolve) => {
      if (video.videoWidth) resolve();
      else video.addEventListener("loadedmetadata", resolve, { once: true });
    });
    video.dataset.ready = "true";
    cameraPlaceholder.hidden = true;
    cameraStatus.textContent = "Kamera aktif — siap-siap senyum!";
    state.photos = [];
    updateShotCount();
    updateCaptureButton();
    resetIdleTimer();
    return true;
  } catch (error) {
    stopCamera();
    cameraStatus.classList.add("error");
    if (error.name === "NotAllowedError" || error.name === "PermissionDeniedError") {
      cameraStatus.textContent = "Izin kamera belum diberikan. Aktifkan di Pengaturan Safari, lalu coba lagi.";
      showToast("Homebooth perlu izin kamera. Buka Pengaturan > Safari > Kamera, lalu pilih Izinkan.");
    } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      cameraStatus.textContent = "Kamera tidak ditemukan di perangkat ini.";
      showToast("Kamera tidak ditemukan. Coba gunakan perangkat dengan kamera depan.");
    } else if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      cameraStatus.textContent = "Kamera sedang dipakai aplikasi lain.";
      showToast("Tutup aplikasi lain yang memakai kamera, lalu coba lagi.");
    } else {
      cameraStatus.textContent = "Kamera belum bisa dinyalakan. Coba lagi.";
      showToast(`Kamera gagal dinyalakan: ${error.message || "periksa izin dan koneksi aman."}`);
    }
    updateCaptureButton();
    return false;
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

async function countdownForPhoto() {
  state.busy = true;
  updateCaptureButton();
  for (const number of [3, 2, 1]) {
    countdown.textContent = number;
    await wait(750);
  }
  countdown.textContent = "";
}

function captureCurrentPhoto() {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("Pratinjau kamera belum siap. Tunggu sebentar lalu coba lagi.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Kamera belum bisa mengambil foto di browser ini.");
  context.translate(canvas.width, 0);
  context.scale(-1, 1);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function triggerFlash() {
  flashOverlay.classList.remove("flash");
  void flashOverlay.offsetWidth;
  flashOverlay.classList.add("flash");
}

function getPhotoCells(layout) {
  const customTemplate = customTemplates.get(layout);
  if (customTemplate) {
    return customTemplate.photo_slots.map((slot) => ({
      x: Math.round(slot.x * 1200),
      y: Math.round(slot.y * 1800),
      width: Math.round(slot.width * 1200),
      height: Math.round(slot.height * 1800),
    }));
  }
  if (layout === "single") return [{ x: 64, y: 68, width: 1072, height: 1390 }];
  if (layout === "grid") {
    return [
      { x: 64, y: 82, width: 512, height: 674 },
      { x: 624, y: 82, width: 512, height: 674 },
      { x: 64, y: 786, width: 512, height: 674 },
      { x: 624, y: 786, width: 512, height: 674 },
    ];
  }
  if (duoLayouts.has(layout)) {
    if (layout === "lanyard-duo") {
      return [
        { x: 95, y: 300, width: 440, height: 340 },
        { x: 95, y: 690, width: 440, height: 340 },
        { x: 95, y: 1080, width: 440, height: 340 },
        { x: 655, y: 300, width: 440, height: 340 },
        { x: 655, y: 690, width: 440, height: 340 },
        { x: 655, y: 1080, width: 440, height: 340 },
      ];
    }
    return [
      { x: 95, y: 330, width: 440, height: 365 },
      { x: 95, y: 770, width: 440, height: 365 },
      { x: 95, y: 1210, width: 440, height: 365 },
      { x: 655, y: 330, width: 440, height: 365 },
      { x: 655, y: 770, width: 440, height: 365 },
      { x: 655, y: 1210, width: 440, height: 365 },
    ];
  }
  return [
    { x: 116, y: 70, width: 968, height: 444 },
    { x: 116, y: 548, width: 968, height: 444 },
    { x: 116, y: 1026, width: 968, height: 444 },
  ];
}

function drawCover(context, image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.width - sourceWidth) / 2;
  const sourceY = (image.height - sourceHeight) / 2;
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  context.restore();
}

function drawGingham(context) {
  context.fillStyle = "#faeaf0";
  context.fillRect(0, 0, 1200, 1800);
  for (let y = 0; y < 1800; y += 64) {
    for (let x = 0; x < 1200; x += 64) {
      if ((Math.floor(x / 64) + Math.floor(y / 64)) % 2 === 0) {
        context.fillStyle = "rgba(224, 114, 153, 0.2)";
        context.fillRect(x, y, 64, 64);
      }
    }
  }
}

function drawDenim(context) {
  context.fillStyle = "#18304f";
  context.fillRect(0, 0, 1200, 1800);
  context.save();
  context.lineWidth = 1;
  for (let x = -1800; x < 2400; x += 15) {
    context.strokeStyle = "rgba(224, 236, 244, 0.10)";
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x + 1800, 1800);
    context.stroke();
    context.strokeStyle = "rgba(1, 12, 30, 0.16)";
    context.beginPath();
    context.moveTo(x + 7, 0);
    context.lineTo(x + 1807, 1800);
    context.stroke();
  }
  context.restore();
}

function drawTemplateText(context, text, x, y, color, size = 30, align = "center") {
  context.fillStyle = color;
  context.font = `700 ${size}px Avenir Next, Arial, sans-serif`;
  context.textAlign = align;
  context.textBaseline = "middle";
  context.fillText(text, x, y);
  context.textAlign = "left";
}

function drawFloralSticker(context, x, y, color) {
  context.save();
  context.fillStyle = color;
  for (let petal = 0; petal < 5; petal += 1) {
    const angle = (Math.PI * 2 * petal) / 5;
    context.beginPath();
    context.arc(x + Math.cos(angle) * 15, y + Math.sin(angle) * 15, 10, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = "#e5bc54";
  context.beginPath();
  context.arc(x, y, 8, 0, Math.PI * 2);
  context.fill();
  context.restore();
}

function drawStarSticker(context, x, y, radius, color) {
  context.save();
  context.translate(x, y);
  context.beginPath();
  for (let point = 0; point < 10; point += 1) {
    const angle = (Math.PI * point) / 5 - Math.PI / 2;
    const distance = point % 2 === 0 ? radius : radius * 0.46;
    const drawX = Math.cos(angle) * distance;
    const drawY = Math.sin(angle) * distance;
    if (point === 0) context.moveTo(drawX, drawY);
    else context.lineTo(drawX, drawY);
  }
  context.closePath();
  context.fillStyle = "#fff9ed";
  context.strokeStyle = color;
  context.lineWidth = 7;
  context.lineJoin = "round";
  context.fill();
  context.stroke();
  context.restore();
}

function drawStickerLabel(context, text, x, y, angle, background, foreground) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.font = "800 30px Avenir Next, Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  const width = context.measureText(text).width + 30;
  context.fillStyle = background;
  context.strokeStyle = "#fffaf0";
  context.lineWidth = 8;
  context.fillRect(-width / 2, -24, width, 48);
  context.strokeRect(-width / 2, -24, width, 48);
  context.fillStyle = foreground;
  context.fillText(text, 0, 1);
  context.restore();
}

function drawMusicCard(context, x, y, width, height, accent) {
  context.save();
  context.fillStyle = "#f4f1e9";
  context.fillRect(x, y, width, height);
  context.strokeStyle = "#fff";
  context.lineWidth = 5;
  context.strokeRect(x + 3, y + 3, width - 6, height - 6);
  context.fillStyle = accent;
  context.fillRect(x + 12, y + 12, 82, height - 24);
  drawStarSticker(context, x + 53, y + height / 2, 20, "#f1c861");
  drawTemplateText(context, "NOW PLAYING", x + 112, y + 32, "#28344a", 18, "left");
  drawTemplateText(context, "HOMEBOOTH MIXTAPE", x + 112, y + 68, "#28344a", 27, "left");
  drawTemplateText(context, "your favorite moment · 01:26", x + 112, y + 104, "#69717a", 18, "left");
  context.fillStyle = "#d7d4cc";
  context.fillRect(x + 112, y + height - 22, width - 132, 5);
  context.fillStyle = accent;
  context.fillRect(x + 112, y + height - 22, (width - 132) * 0.43, 5);
  context.restore();
}

function drawAstronautSticker(context, x, y, scale = 1) {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.lineWidth = 8;
  context.lineJoin = "round";
  context.strokeStyle = "#203b63";
  context.fillStyle = "#f5f0e4";
  context.fillRect(39, 57, 40, 68);
  context.strokeRect(39, 57, 40, 68);
  context.fillRect(13, 73, 28, 45);
  context.strokeRect(13, 73, 28, 45);
  context.fillRect(77, 73, 28, 45);
  context.strokeRect(77, 73, 28, 45);
  context.fillRect(40, 117, 25, 35);
  context.strokeRect(40, 117, 25, 35);
  context.fillRect(63, 117, 25, 35);
  context.strokeRect(63, 117, 25, 35);
  context.beginPath();
  context.arc(59, 37, 32, 0, Math.PI * 2);
  context.fillStyle = "#fffaf0";
  context.fill();
  context.stroke();
  context.beginPath();
  context.arc(59, 39, 21, 0, Math.PI * 2);
  context.fillStyle = "#9dc4d6";
  context.fill();
  context.strokeStyle = "#fff";
  context.lineWidth = 4;
  context.stroke();
  context.fillStyle = "#e39b85";
  context.fillRect(53, 81, 12, 12);
  context.restore();
}

function drawRoseSticker(context, x, y, scale = 1) {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.fillStyle = "#537b5a";
  context.beginPath();
  context.ellipse(-20, 18, 17, 8, -0.6, 0, Math.PI * 2);
  context.ellipse(20, 22, 17, 8, 0.6, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#c74752";
  context.strokeStyle = "#7e2637";
  context.lineWidth = 5;
  for (const [petalX, petalY, radius] of [[0, -12, 18], [-15, 0, 17], [15, 0, 17], [0, 8, 18]]) {
    context.beginPath();
    context.arc(petalX, petalY, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
  }
  context.beginPath();
  context.arc(0, 0, 8, 0, Math.PI * 2);
  context.fillStyle = "#f2cb6b";
  context.fill();
  context.restore();
}

function drawBarcode(context, x, y, width, height, color) {
  context.save();
  context.fillStyle = color;
  for (let index = 0; index < 31; index += 1) {
    if (index % 5 === 2) continue;
    const step = width / 31;
    const barWidth = step * (index % 3 === 0 ? 0.68 : 0.34);
    context.fillRect(x + index * step, y, barWidth, height);
  }
  context.restore();
}

function drawDuoTemplate(context, layout, cells, photos, frame) {
  const leftX = 55;
  const rightX = 625;
  const panelY = 145;
  const panelWidth = 520;
  const panelHeight = 1585;
  const cellBorder = ["denim-duo", "lanyard-duo", "blue-film-duo"].includes(layout) ? "#f8f2e7" : "#fff";

  if (layout === "movie-duo") {
    context.fillStyle = "#dbc9a8";
    context.fillRect(0, 0, 1200, 1800);
    for (const x of [leftX, rightX]) {
      context.fillStyle = "#9b3038";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.fillStyle = "#f4e7ca";
      context.fillRect(x + 20, panelY + 20, panelWidth - 40, panelHeight - 40);
      drawTemplateText(context, "MOVIE TICKET", x + panelWidth / 2, 220, "#9b3038", 38);
      drawTemplateText(context, "ADMIT ONE  ·  HOMEBOOTH", x + panelWidth / 2, 1680, "#9b3038", 27);
      [300, 1580].forEach((y) => {
        context.fillStyle = "#dbc9a8";
        context.beginPath();
        context.arc(x + panelWidth / 2, y, 19, 0, Math.PI * 2);
        context.fill();
      });
    }
  } else if (layout === "gingham-duo") {
    drawGingham(context);
    for (const x of [leftX, rightX]) {
      context.fillStyle = "#fffaf4";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.strokeStyle = "#e8a1b8";
      context.lineWidth = 10;
      context.strokeRect(x + 8, panelY + 8, panelWidth - 16, panelHeight - 16);
      drawTemplateText(context, "GOOD TIMES", x + panelWidth / 2, 220, "#a95776", 38);
      drawTemplateText(context, "MADE WITH LOVE  ✿", x + panelWidth / 2, 1680, "#a95776", 26);
      drawFloralSticker(context, x + 28, 280, "#e997ad");
      drawFloralSticker(context, x + panelWidth - 28, 1600, "#e997ad");
    }
  } else if (layout === "botanical-duo") {
    context.fillStyle = "#dfe8d9";
    context.fillRect(0, 0, 1200, 1800);
    for (const x of [leftX, rightX]) {
      context.fillStyle = "#f8f4e7";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.strokeStyle = "#879c76";
      context.lineWidth = 5;
      context.strokeRect(x + 12, panelY + 12, panelWidth - 24, panelHeight - 24);
      drawTemplateText(context, "GARDEN NOTES", x + panelWidth / 2, 220, "#536b50", 36);
      drawTemplateText(context, "LITTLE MOMENTS  ·  BIG LOVE", x + panelWidth / 2, 1680, "#536b50", 24);
      drawFloralSticker(context, x + 35, 285, "#d98470");
      drawFloralSticker(context, x + panelWidth - 35, 1600, "#d98470");
    }
  } else if (layout === "denim-duo") {
    drawDenim(context);
    for (const x of [leftX, rightX]) {
      context.fillStyle = "rgba(5, 18, 38, 0.38)";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.strokeStyle = "rgba(245, 240, 226, 0.88)";
      context.lineWidth = 5;
      context.strokeRect(x + 11, panelY + 11, panelWidth - 22, panelHeight - 22);
      drawTemplateText(context, "#HOMEBOOTH", x + panelWidth / 2, 220, "#f7edd4", 38);
      drawTemplateText(context, "SMILE  ·  REPEAT  ·  KEEP", x + panelWidth / 2, 1680, "#f7edd4", 25);
      drawTemplateText(context, "✦", x + 26, 285, "#f1d06a", 38);
      drawTemplateText(context, "✿", x + panelWidth - 28, 1600, "#f1d06a", 36);
    }
  } else if (layout === "lanyard-duo") {
    drawDenim(context);
    for (const [index, x] of [leftX, rightX].entries()) {
      context.fillStyle = "rgba(5, 18, 38, 0.38)";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.strokeStyle = "rgba(245, 240, 226, 0.95)";
      context.lineWidth = 7;
      context.setLineDash([12, 10]);
      context.strokeRect(x + 15, panelY + 15, panelWidth - 30, panelHeight - 30);
      context.setLineDash([]);
      drawTemplateText(context, "#PHOTOBOOTH", x + panelWidth / 2, 215, "#f7edd4", 42);
      drawTemplateText(context, `HOMEBOOTH  ·  ${String(index + 1).padStart(2, "0")}`, x + panelWidth / 2, 1710, "#f7edd4", 22);
      drawFloralSticker(context, x + panelWidth - 34, 1040, "#e75c68");
      drawStarSticker(context, x + 35, 1450, 30, "#d8b94e");
      drawMusicCard(context, x + 43, 1460, 434, 190, index === 0 ? "#dbe9e9" : "#e8d9e3");
    }
  } else if (layout === "choco-duo") {
    context.fillStyle = "#4a2e25";
    context.fillRect(0, 0, 1200, 1800);
    for (let y = 25; y < 1800; y += 62) {
      for (let x = 25; x < 1200; x += 62) {
        context.fillStyle = "rgba(255, 237, 206, 0.72)";
        context.beginPath();
        context.arc(x, y, 7, 0, Math.PI * 2);
        context.fill();
      }
    }
    for (const x of [leftX, rightX]) {
      context.fillStyle = "#f2e2c9";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.strokeStyle = "#fff8e8";
      context.lineWidth = 8;
      context.strokeRect(x + 9, panelY + 9, panelWidth - 18, panelHeight - 18);
      drawTemplateText(context, "SWEET LITTLE THINGS", x + panelWidth / 2, 220, "#634234", 32);
      drawTemplateText(context, "SAVED WITH LOVE  ·  HB", x + panelWidth / 2, 1680, "#634234", 25);
      drawFloralSticker(context, x + 32, 280, "#d98175");
      drawFloralSticker(context, x + panelWidth - 32, 1600, "#d98175");
    }
  } else if (layout === "blue-film-duo") {
    context.fillStyle = "#163f74";
    context.fillRect(0, 0, 1200, 1800);
    for (const x of [leftX, rightX]) {
      context.fillStyle = "#f2ead7";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.fillStyle = "#194778";
      context.fillRect(x + 18, panelY + 18, panelWidth - 36, panelHeight - 36);
      for (let y = 190; y < 1710; y += 42) {
        context.fillStyle = "#f6edda";
        context.fillRect(x + 3, y, 12, 23);
        context.fillRect(x + panelWidth - 15, y, 12, 23);
      }
      drawTemplateText(context, "GOOD TIMES ONLY", x + panelWidth / 2, 220, "#f6edda", 32);
      drawTemplateText(context, "HOMEBOOTH PHOTO CLUB", x + panelWidth / 2, 1680, "#f6edda", 24);
      drawStarSticker(context, x + 36, 285, 27, "#dfba4c");
      drawStarSticker(context, x + panelWidth - 35, 1600, 29, "#dfba4c");
    }
  } else {
    context.fillStyle = "#dce5eb";
    context.fillRect(0, 0, 1200, 1800);
    [leftX, rightX].forEach((x, index) => {
      context.fillStyle = index === 0 ? "#fffefa" : "#234d76";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.strokeStyle = index === 0 ? "#c9d6d8" : "#a9c1d4";
      context.setLineDash([10, 8]);
      context.lineWidth = 3;
      context.strokeRect(x + 12, panelY + 12, panelWidth - 24, panelHeight - 24);
      context.setLineDash([]);
      drawTemplateText(
        context,
        "RECEIPT",
        x + panelWidth / 2,
        220,
        index === 0 ? "#234d76" : "#fffefa",
        40,
      );
      drawTemplateText(
        context,
        "THANK YOU FOR THE MEMORIES",
        x + panelWidth / 2,
        1680,
        index === 0 ? "#234d76" : "#fffefa",
        22,
      );
      drawBarcode(context, x + 360, 1608, 150, 35, index === 0 ? "#234d76" : "#fffefa");
    });
  }

  for (const cell of cells) {
    context.fillStyle = cellBorder;
    context.fillRect(cell.x - 13, cell.y - 13, cell.width + 26, cell.height + 26);
  }

  cells.forEach((cell, index) => {
    if (photos[index]) drawCover(context, photos[index], cell.x, cell.y, cell.width, cell.height);
    else {
      context.fillStyle = "#fffefa";
      context.fillRect(cell.x, cell.y, cell.width, cell.height);
    }
  });

  if (layout === "lanyard-duo") {
    for (const x of [leftX, rightX]) {
      drawStickerLabel(context, "BEST DAY EVER", x + 270, 665, 0.06, "#dff1bb", "#273e61");
      drawAstronautSticker(context, x + 8, 1215, 1.15);
      drawRoseSticker(context, x + 480, 895, 1.15);
      drawStickerLabel(context, "KEEP THIS", x + 265, 1440, -0.04, "#fff4d9", "#31466b");
    }
  } else if (layout === "choco-duo") {
    for (const x of [leftX, rightX]) {
      drawFloralSticker(context, x + 35, 715, "#d98175");
      drawStickerLabel(context, "SWEET ON YOU", x + 265, 1150, -0.05, "#fff9ec", "#634234");
    }
  } else if (layout === "blue-film-duo") {
    for (const x of [leftX, rightX]) {
      drawStickerLabel(context, "PHOTO CLUB", x + 260, 715, 0.04, "#f8e7bd", "#173d70");
      drawStarSticker(context, x + 36, 1150, 30, "#dfba4c");
    }
  } else if (layout === "movie-duo") {
    for (const x of [leftX, rightX]) {
      drawBarcode(context, x + 350, 1620, 120, 28, "#9b3038");
      drawStickerLabel(context, "ADMIT ONE", x + 260, 730, 0, "#fff0d0", "#9b3038");
    }
  } else if (layout === "gingham-duo") {
    for (const x of [leftX, rightX]) {
      drawFloralSticker(context, x + 480, 725, "#df8ba8");
      drawStickerLabel(context, "BESTIES", x + 260, 1150, 0.04, "#fff7f0", "#a95776");
    }
  } else if (layout === "botanical-duo") {
    for (const x of [leftX, rightX]) {
      drawFloralSticker(context, x + 35, 725, "#d98470");
      drawFloralSticker(context, x + 480, 1150, "#dfb45c");
      drawStickerLabel(context, "GROW TOGETHER", x + 260, 730, -0.04, "#f7f0dd", "#536b50");
    }
  } else if (layout === "denim-duo") {
    for (const x of [leftX, rightX]) {
      drawStarSticker(context, x + 36, 725, 30, "#dfba4c");
      drawRoseSticker(context, x + 485, 1150, 0.72);
      drawStickerLabel(context, "GOOD VIBES", x + 260, 730, 0.04, "#f8f1e6", "#1b3559");
    }
  } else if (layout === "receipt-duo") {
    for (const x of [leftX, rightX]) {
      drawStickerLabel(context, "PHOTO CLUB", x + 260, 730, 0, "#f1f5f3", "#234d76");
    }
  }

  context.save();
  context.strokeStyle = ["denim-duo", "lanyard-duo", "blue-film-duo"].includes(layout) ? "rgba(255,255,255,.78)" : frame.color;
  context.lineWidth = 4;
  context.setLineDash([12, 11]);
  context.beginPath();
  context.moveTo(600, 165);
  context.lineTo(600, 1720);
  context.stroke();
  context.restore();
}

function drawComposite(canvas, photos) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Hasil foto belum bisa ditampilkan.");
  const frame = frameDetails[state.frame];
  const cells = getPhotoCells(state.layout);
  if (cells.length !== getLayoutShotCount()) {
    throw new Error("Jumlah slot template dan foto belum cocok. Pilih template lagi.");
  }
  canvas.width = 1200;
  canvas.height = 1800;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);

  if (state.customTemplate && state.customTemplate.layout === state.layout) {
    cells.forEach((cell, index) => {
      if (photos[index]) drawCover(context, photos[index], cell.x, cell.y, cell.width, cell.height);
    });
    context.drawImage(state.customTemplate.frameImage, 0, 0, canvas.width, canvas.height);
    return;
  }

  if (duoLayouts.has(state.layout)) {
    drawDuoTemplate(context, state.layout, cells, photos, frame);
    return;
  }

  context.fillStyle = frame.pale;
  context.fillRect(0, 0, canvas.width, canvas.height);
  cells.forEach((cell, index) => {
    const border = 12;
    context.fillStyle = frame.color;
    context.fillRect(cell.x - border, cell.y - border, cell.width + border * 2, cell.height + border * 2);
    if (photos[index]) drawCover(context, photos[index], cell.x, cell.y, cell.width, cell.height);
    else {
      context.fillStyle = "#fffafd";
      context.fillRect(cell.x, cell.y, cell.width, cell.height);
    }
  });

  const footerY = 1650;
  context.fillStyle = frame.color;
  context.fillRect(64, footerY, 1072, 62);
  for (let x = 64; x < 1136; x += 24) {
    context.beginPath();
    context.arc(x + 12, footerY, 12, Math.PI, 0, true);
    context.fill();
  }
  context.font = "700 24px Avenir Next, Arial, sans-serif";
  context.textBaseline = "middle";
  context.fillStyle = "#fffafd";
  context.fillText("HOMEBOOTH  ·  MOMENTS TO KEEP", 80, footerY + 34);
  context.textAlign = "right";
  context.font = "700 29px Georgia, serif";
  context.fillText(frame.mark, 1120, footerY + 34);
  context.textAlign = "left";
}

async function captureSequence() {
  if (state.busy) return;
  if (!state.stream && !(await startCamera())) return;

  try {
    state.photos = [];
    updateShotCount();
    const totalShots = getLayoutShotCount();
    if (totalShots < 1) throw new Error("Template ini belum memiliki slot foto.");
    for (let index = 0; index < totalShots; index += 1) {
      await countdownForPhoto();
      const photo = captureCurrentPhoto();
      state.photos.push(photo);
      triggerFlash();
      updateShotCount();
      await wait(350);
    }
    drawComposite(resultCanvas, state.photos);
    resultWrap.dataset.frame = state.frame;
    setScreen("review");
  } catch (error) {
    showToast(error.message || "Foto belum bisa diambil. Coba lagi.");
    cameraStatus.textContent = "Ada kendala saat mengambil foto. Coba lagi.";
    cameraStatus.classList.add("error");
  } finally {
    state.busy = false;
    updateCaptureButton();
    resetIdleTimer();
  }
}

function resetIdleTimer() {
  clearTimeout(state.timer);
  if (
    document.visibilityState === "hidden" ||
    state.busy ||
    state.screen === "welcome" ||
    state.screen.startsWith("operator-")
  ) return;
  state.timer = window.setTimeout(() => {
    state.photos = [];
    stopCamera();
    setScreen("welcome");
    showToast("Sesi direset karena tidak ada aktivitas selama 60 detik.");
  }, 60_000);
}

function setStatus(element, message = "", type = "error") {
  element.textContent = message;
  element.hidden = !message;
  element.classList.toggle("is-success", type === "success" && Boolean(message));
}

function supabaseConfig() {
  const config = window.HOMEBOOTH_SUPABASE;
  if (!config?.url || !config?.publishableKey) {
    throw new Error("Koneksi Supabase belum disiapkan. Periksa konfigurasi aplikasi.");
  }
  return { url: config.url.replace(/\/+$/, ""), key: config.publishableKey };
}

function readOperatorSession() {
  try {
    const session = JSON.parse(localStorage.getItem(operatorStorageKey) || "null");
    return session?.access_token && session?.refresh_token ? session : null;
  } catch {
    localStorage.removeItem(operatorStorageKey);
    return null;
  }
}

function saveOperatorSession(session) {
  const expiresAt = session.expires_at || Math.floor(Date.now() / 1000) + (session.expires_in || 3600);
  localStorage.setItem(operatorStorageKey, JSON.stringify({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: expiresAt,
    user: session.user,
  }));
}

async function parseSupabaseResponse(response) {
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }
  if (!response.ok) {
    const error = new Error(
      data?.msg ||
      data?.message ||
      data?.error_description ||
      data?.error ||
      `Permintaan Supabase gagal (${response.status}).`,
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

async function supabaseRequest(path, options = {}) {
  const { url, key } = supabaseConfig();
  const headers = new Headers(options.headers || {});
  headers.set("apikey", key);

  let token = options.token;
  if (token === undefined) token = await getOperatorAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let body = options.body;
  if (body !== undefined && !(body instanceof Blob) && typeof body !== "string") {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${url}/${path.replace(/^\/+/, "")}`, {
      method: options.method || "GET",
      headers,
      body,
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Tidak bisa terhubung ke Supabase. Periksa koneksi internet lalu coba lagi.");
    }
    throw error;
  }
  return parseSupabaseResponse(response);
}

async function getOperatorAccessToken() {
  const session = readOperatorSession();
  if (!session) return null;
  if (Number(session.expires_at) > Math.floor(Date.now() / 1000) + 60) return session.access_token;

  try {
    const refreshed = await supabaseRequest("auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: session.refresh_token },
      token: null,
    });
    saveOperatorSession({ ...refreshed, user: refreshed.user || session.user });
    return refreshed.access_token;
  } catch (error) {
    if (error.status === 400 || error.status === 401) {
      localStorage.removeItem(operatorStorageKey);
      throw new Error(`Sesi operator berakhir. Silakan masuk lagi. (${error.message})`);
    }
    throw error;
  }
}

function publicFrameUrl(path) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const { url } = supabaseConfig();
  return `${url}/storage/v1/object/public/homebooth-frames/${encodedPath}`;
}

function loadFrameImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Frame template gagal dimuat. Periksa akses file di Supabase Storage."));
    image.src = url;
  });
}

function createCustomTemplateCard(template) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "layout-option custom-layout-option";
  card.dataset.layout = template.layout;
  card.dataset.frame = template.accent;
  card.dataset.size = template.size;
  card.dataset.category = "custom";
  card.setAttribute("aria-pressed", String(state.layout === template.layout));
  card.classList.toggle("is-selected", state.layout === template.layout);

  const art = document.createElement("span");
  art.className = "layout-art custom-art";
  art.setAttribute("aria-hidden", "true");
  const image = document.createElement("img");
  image.src = template.frameUrl;
  image.alt = "";
  art.append(image);
  template.photo_slots.forEach((slot, index) => {
    const marker = document.createElement("i");
    marker.className = "custom-slot-preview";
    marker.textContent = String(index + 1);
    marker.style.left = `${slot.x * 100}%`;
    marker.style.top = `${slot.y * 100}%`;
    marker.style.width = `${slot.width * 100}%`;
    marker.style.height = `${slot.height * 100}%`;
    art.append(marker);
  });

  const copy = document.createElement("span");
  copy.className = "template-copy";
  const title = document.createElement("strong");
  title.textContent = template.name;
  const subtitle = document.createElement("small");
  subtitle.textContent = "Frame buatan operator";
  copy.append(title, subtitle);

  const meta = document.createElement("span");
  meta.className = "template-meta";
  const slots = document.createElement("span");
  slots.className = "slot-count";
  slots.textContent = `${template.photo_slots.length} FOTO`;
  const tag = document.createElement("span");
  tag.className = "template-tag";
  tag.textContent = "Custom";
  meta.append(slots, tag);
  card.append(art, copy, meta);
  card.addEventListener("click", () => selectTemplate(card));
  return card;
}

async function cacheTemplates(rows) {
  const activeLayouts = new Set();
  for (const row of rows) {
    const photoSlots = Array.isArray(row.photo_slots)
      ? row.photo_slots.map((slot) => slot && typeof slot === "object"
        ? {
          x: Number(slot.x),
          y: Number(slot.y),
          width: Number(slot.width),
          height: Number(slot.height),
        }
        : { x: NaN, y: NaN, width: NaN, height: NaN })
      : [];
    const invalidSlots = photoSlots.length < 1 ||
      photoSlots.length > 12 ||
      photoSlots.length !== Number(row.slot_count) ||
      photoSlots.some((slot) =>
        !Number.isFinite(slot.x) ||
        !Number.isFinite(slot.y) ||
        !Number.isFinite(slot.width) ||
        !Number.isFinite(slot.height) ||
        slot.x < 0 ||
        slot.y < 0 ||
        slot.width <= 0 ||
        slot.height <= 0 ||
        slot.x + slot.width > 1 ||
        slot.y + slot.height > 1
      );
    if (invalidSlots || !row.frame_path || !row.name || !frameDetails[row.accent]) {
      throw new Error(`Data template "${row.name || row.id}" belum valid.`);
    }
    const layout = `custom-${row.id}`;
    activeLayouts.add(layout);
    const previous = customTemplates.get(layout);
    const template = {
      ...row,
      layout,
      photo_slots: photoSlots,
      frameUrl: publicFrameUrl(row.frame_path),
    };
    template.frameImage = previous?.frame_path === row.frame_path
      ? previous.frameImage
      : await loadFrameImage(template.frameUrl);
    customTemplates.set(layout, template);
  }
  for (const layout of customTemplates.keys()) {
    if (!activeLayouts.has(layout)) customTemplates.delete(layout);
  }
  renderCustomTemplateCards();
}

function renderCustomTemplateCards() {
  document.querySelectorAll(".custom-layout-option").forEach((card) => card.remove());
  customTemplates.forEach((template) => {
    if (!template.is_active) return;
    layoutOptions.append(createCustomTemplateCard(template));
  });
  const selectedTemplate = customTemplates.get(state.layout);
  if (selectedTemplate?.is_active) {
    state.customTemplate = selectedTemplate;
  } else if (state.customTemplate) {
    state.customTemplate = null;
    const fallback = layoutOptions.querySelector('[data-layout="lanyard-duo"]');
    if (fallback) selectTemplate(fallback);
  }
  applyTemplateFilters();
}

async function loadPublicTemplates() {
  const query = new URLSearchParams({
    select: "id,name,slot_count,photo_slots,frame_path,size,accent,is_active",
    is_active: "eq.true",
    order: "created_at.desc",
  });
  const rows = await supabaseRequest(`rest/v1/homebooth_templates?${query}`, { token: null }) || [];
  await cacheTemplates(rows);
  setStatus(templateCloudStatus);
}

async function loginOperator(email, password) {
  setStatus(operatorLoginStatus);
  const session = await supabaseRequest("auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password },
    token: null,
  });
  saveOperatorSession(session);
}

async function loadManagedTemplates() {
  const query = new URLSearchParams({
    select: "id,name,slot_count,photo_slots,frame_path,size,accent,is_active,created_at",
    order: "created_at.desc",
  });
  const rows = await supabaseRequest(`rest/v1/homebooth_templates?${query}`);
  managedTemplates = rows || [];
  await cacheTemplates(managedTemplates);
  renderManagedTemplates();
}

function renderManagedTemplates() {
  managedTemplateList.replaceChildren();
  if (!managedTemplates.length) {
    const empty = document.createElement("p");
    empty.className = "managed-empty";
    empty.textContent = "Belum ada template custom. Unggah frame PNG untuk mulai.";
    managedTemplateList.append(empty);
    return;
  }

  managedTemplates.forEach((template) => {
    const row = document.createElement("article");
    row.className = "managed-template-row";
    const summary = document.createElement("div");
    summary.className = "managed-template-summary";
    const title = document.createElement("strong");
    title.textContent = template.name;
    const details = document.createElement("small");
    details.textContent = `${template.slot_count} foto · ${template.is_active ? "Aktif" : "Nonaktif"}`;
    summary.append(title, details);

    const actions = document.createElement("div");
    actions.className = "managed-template-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "text-button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => beginTemplateEdit(template));

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "text-button";
    toggle.textContent = template.is_active ? "Nonaktifkan" : "Aktifkan";
    toggle.addEventListener("click", () => toggleTemplate(template));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-button is-danger";
    remove.textContent = "Hapus";
    remove.addEventListener("click", () => deleteTemplate(template));
    actions.append(edit, toggle, remove);
    row.append(summary, actions);
    managedTemplateList.append(row);
  });
}

function setEditorSlotSelection(index) {
  editorSelectedSlot = index;
  document.querySelector("#remove-slot-button").disabled = index < 0;
}

function drawSlotEditor() {
  const width = slotEditorCanvas.width;
  const height = slotEditorCanvas.height;
  slotEditorContext.clearRect(0, 0, width, height);
  slotEditorContext.fillStyle = "#f5edf2";
  slotEditorContext.fillRect(0, 0, width, height);
  if (editorFrameImage) slotEditorContext.drawImage(editorFrameImage, 0, 0, width, height);

  const drawSlot = (slot, index, draft = false) => {
    const x = slot.x * width;
    const y = slot.y * height;
    const slotWidth = slot.width * width;
    const slotHeight = slot.height * height;
    slotEditorContext.fillStyle = draft ? "rgba(237, 75, 154, 0.14)" : "rgba(86, 162, 123, 0.18)";
    slotEditorContext.fillRect(x, y, slotWidth, slotHeight);
    slotEditorContext.lineWidth = index === editorSelectedSlot ? 5 : 3;
    slotEditorContext.setLineDash(draft ? [9, 7] : []);
    slotEditorContext.strokeStyle = index === editorSelectedSlot ? "#ed4b9a" : "#36875c";
    slotEditorContext.strokeRect(x, y, slotWidth, slotHeight);
    slotEditorContext.setLineDash([]);
    if (!draft) {
      slotEditorContext.fillStyle = "#36875c";
      slotEditorContext.fillRect(x, y, 34, 34);
      slotEditorContext.fillStyle = "#ffffff";
      slotEditorContext.font = "700 22px sans-serif";
      slotEditorContext.textAlign = "center";
      slotEditorContext.textBaseline = "middle";
      slotEditorContext.fillText(String(index + 1), x + 17, y + 17);
      slotEditorContext.fillStyle = "#ed4b9a";
      slotEditorContext.fillRect(x + slotWidth - 18, y + slotHeight - 18, 18, 18);
    }
  };
  editorSlots.forEach(drawSlot);
  if (editorDraft) drawSlot(editorDraft, -1, true);
  editorSlotCount.textContent = `${editorSlots.length} slot`;
}

function pointerPosition(event) {
  const rect = slotEditorCanvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
  };
}

function beginTemplateEdit(template) {
  editingTemplateId = template.id;
  editorFramePath = template.frame_path;
  editorFrameFile = null;
  editorFrameImage = customTemplates.get(`custom-${template.id}`)?.frameImage || null;
  editorSlots = template.photo_slots.map((slot) => ({
    x: Number(slot.x),
    y: Number(slot.y),
    width: Number(slot.width),
    height: Number(slot.height),
  }));
  document.querySelector("#custom-template-name").value = template.name;
  document.querySelector("#custom-template-size").value = template.size;
  document.querySelector("#custom-template-accent").value = template.accent;
  document.querySelector("#custom-frame-file").value = "";
  document.querySelector("#template-editor-heading").textContent = "Edit template";
  document.querySelector("#save-template-button").textContent = "Simpan perubahan";
  document.querySelector("#cancel-template-edit").hidden = false;
  setEditorSlotSelection(-1);
  setStatus(templateEditorStatus);
  drawSlotEditor();
  document.querySelector("#template-editor-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

function resetTemplateEditor() {
  templateEditorForm.reset();
  document.querySelector("#custom-template-size").value = "4R";
  editingTemplateId = null;
  editorFramePath = null;
  editorFrameFile = null;
  editorFrameImage = null;
  editorSlots = [];
  editorDraft = null;
  editorPointer = null;
  document.querySelector("#template-editor-heading").textContent = "Tambah template";
  document.querySelector("#save-template-button").textContent = "Simpan template";
  document.querySelector("#cancel-template-edit").hidden = true;
  document.querySelector("#custom-frame-file").value = "";
  setEditorSlotSelection(-1);
  setStatus(templateEditorStatus);
  drawSlotEditor();
}

async function toggleTemplate(template) {
  setStatus(operatorDashboardStatus);
  try {
    await supabaseRequest(`rest/v1/homebooth_templates?id=eq.${encodeURIComponent(template.id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: { is_active: !template.is_active },
    });
    await loadManagedTemplates();
    setStatus(operatorDashboardStatus, `Template ${template.is_active ? "dinonaktifkan" : "diaktifkan"}.`, "success");
  } catch (error) {
    setStatus(operatorDashboardStatus, `Gagal mengubah status template: ${error.message}`);
  }
}

async function removeStoredFrame(path) {
  if (!path) return;
  await supabaseRequest("storage/v1/object/homebooth-frames", {
    method: "DELETE",
    body: { prefixes: [path] },
  });
}

async function deleteTemplate(template) {
  if (!window.confirm(`Hapus template "${template.name}"? Tindakan ini tidak bisa dibatalkan.`)) return;
  setStatus(operatorDashboardStatus);
  try {
    await supabaseRequest(`rest/v1/homebooth_templates?id=eq.${encodeURIComponent(template.id)}`, {
      method: "DELETE",
      headers: { Prefer: "return=minimal" },
    });
    try {
      await removeStoredFrame(template.frame_path);
    } catch (error) {
      await loadManagedTemplates();
      setStatus(operatorDashboardStatus, `Template terhapus, tetapi file PNG gagal dihapus dari Storage: ${error.message}`);
      return;
    }
    await loadManagedTemplates();
    setStatus(operatorDashboardStatus, "Template berhasil dihapus.", "success");
  } catch (error) {
    setStatus(operatorDashboardStatus, `Gagal menghapus template: ${error.message}`);
  }
}

async function uploadFrame(file) {
  const session = readOperatorSession();
  const userId = session?.user?.id;
  if (!userId) throw new Error("Sesi operator tidak ditemukan. Silakan masuk lagi.");
  const path = `${userId}/${crypto.randomUUID()}.png`;
  await supabaseRequest(`storage/v1/object/homebooth-frames/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "POST",
    headers: { "Content-Type": "image/png", "x-upsert": "false" },
    body: file,
  });
  return path;
}

function validateEditorSlots() {
  if (!editorFrameImage || (!editorFrameFile && !editorFramePath)) {
    throw new Error("Unggah frame PNG sebelum menyimpan template.");
  }
  if (editorSlots.length < 1 || editorSlots.length > 12) {
    throw new Error("Buat minimal 1 dan maksimal 12 slot foto.");
  }
  const invalidSlot = editorSlots.some((slot) =>
    !Number.isFinite(slot.x) ||
    !Number.isFinite(slot.y) ||
    !Number.isFinite(slot.width) ||
    !Number.isFinite(slot.height) ||
    slot.x < 0 ||
    slot.y < 0 ||
    slot.width <= 0 ||
    slot.height <= 0 ||
    slot.x + slot.width > 1 ||
    slot.y + slot.height > 1
  );
  if (invalidSlot) throw new Error("Ada slot foto yang berada di luar frame. Atur ulang sebelum menyimpan.");
}

async function saveTemplate(event) {
  event.preventDefault();
  const button = document.querySelector("#save-template-button");
  button.disabled = true;
  setStatus(templateEditorStatus);
  let uploadedPath = null;
  try {
    validateEditorSlots();
    const formData = new FormData(templateEditorForm);
    const name = formData.get("name").trim();
    if (!name) throw new Error("Isi nama template terlebih dahulu.");
    let framePath = editorFramePath;
    if (editorFrameFile) {
      uploadedPath = await uploadFrame(editorFrameFile);
      framePath = uploadedPath;
    }

    const payload = {
      name,
      slot_count: editorSlots.length,
      photo_slots: editorSlots,
      frame_path: framePath,
      size: formData.get("size"),
      accent: formData.get("accent"),
    };
    const requestPath = editingTemplateId
      ? `rest/v1/homebooth_templates?id=eq.${encodeURIComponent(editingTemplateId)}`
      : "rest/v1/homebooth_templates";
    try {
      await supabaseRequest(requestPath, {
        method: editingTemplateId ? "PATCH" : "POST",
        headers: { Prefer: "return=representation" },
        body: payload,
      });
    } catch (error) {
      if (uploadedPath) {
        try {
          await removeStoredFrame(uploadedPath);
        } catch (cleanupError) {
          throw new Error(`${error.message} File PNG baru juga gagal dibersihkan: ${cleanupError.message}`);
        }
      }
      throw error;
    }

    const oldPath = editingTemplateId
      ? managedTemplates.find((template) => template.id === editingTemplateId)?.frame_path
      : null;
    resetTemplateEditor();
    let statusMessage = "";
    if (oldPath && uploadedPath && oldPath !== uploadedPath) {
      try {
        await removeStoredFrame(oldPath);
      } catch (error) {
        statusMessage = `Template tersimpan, tetapi file frame lama gagal dihapus: ${error.message}`;
      }
    }
    try {
      await loadManagedTemplates();
    } catch (error) {
      statusMessage = `Template tersimpan, tetapi daftar gagal diperbarui: ${error.message}`;
      setStatus(operatorDashboardStatus, statusMessage);
      return;
    }
    setStatus(
      operatorDashboardStatus,
      statusMessage || "Template berhasil disimpan dan tampil di pilihan tamu.",
      statusMessage ? "error" : "success",
    );
  } catch (error) {
    setStatus(templateEditorStatus, `Gagal menyimpan template: ${error.message}`);
  } finally {
    button.disabled = false;
  }
}

async function handleEditorFile(file) {
  if (!file) return;
  if (file.type !== "image/png") {
    setStatus(templateEditorStatus, "Frame harus berupa file PNG transparan.");
    document.querySelector("#custom-frame-file").value = "";
    return;
  }
  const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
  const fileSignature = new Uint8Array(await file.slice(0, pngSignature.length).arrayBuffer());
  if (!pngSignature.every((byte, index) => fileSignature[index] === byte)) {
    setStatus(templateEditorStatus, "File ini bukan PNG yang valid.");
    document.querySelector("#custom-frame-file").value = "";
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    setStatus(templateEditorStatus, "Ukuran PNG maksimal 10 MB.");
    document.querySelector("#custom-frame-file").value = "";
    return;
  }

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    URL.revokeObjectURL(objectUrl);
    if (Math.abs(image.width / image.height - 2 / 3) > 0.015) {
      setStatus(templateEditorStatus, "Rasio frame harus 2:3 (contoh ukuran 1200 × 1800 piksel).");
      document.querySelector("#custom-frame-file").value = "";
      return;
    }
    const sample = document.createElement("canvas");
    sample.width = 120;
    sample.height = 180;
    const sampleContext = sample.getContext("2d", { willReadFrequently: true });
    if (!sampleContext) {
      setStatus(templateEditorStatus, "Frame PNG belum bisa diperiksa di browser ini.");
      document.querySelector("#custom-frame-file").value = "";
      return;
    }
    sampleContext.drawImage(image, 0, 0, sample.width, sample.height);
    const pixels = sampleContext.getImageData(0, 0, sample.width, sample.height).data;
    let transparentPixels = 0;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] < 250) transparentPixels += 1;
    }
    if (transparentPixels / (sample.width * sample.height) < 0.05) {
      setStatus(templateEditorStatus, "Frame PNG perlu memiliki area transparan tempat foto akan terlihat.");
      document.querySelector("#custom-frame-file").value = "";
      return;
    }
    editorFrameImage = image;
    editorFrameFile = file;
    drawSlotEditor();
    setStatus(templateEditorStatus, "Frame siap. Seret pada area frame untuk menambahkan slot.", "success");
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    setStatus(templateEditorStatus, "File PNG tidak bisa dibaca. Coba ekspor ulang frame.");
    document.querySelector("#custom-frame-file").value = "";
  };
  image.src = objectUrl;
}

function onSlotEditorPointerDown(event) {
  if (!editorFrameImage) {
    setStatus(templateEditorStatus, "Unggah frame PNG terlebih dahulu.");
    return;
  }
  event.preventDefault();
  slotEditorCanvas.setPointerCapture(event.pointerId);
  const point = pointerPosition(event);
  let selectedIndex = -1;
  let resize = false;
  for (let index = editorSlots.length - 1; index >= 0; index -= 1) {
    const slot = editorSlots[index];
    if (point.x >= slot.x && point.x <= slot.x + slot.width && point.y >= slot.y && point.y <= slot.y + slot.height) {
      selectedIndex = index;
      resize = point.x >= slot.x + slot.width - 0.05 && point.y >= slot.y + slot.height - 0.05;
      break;
    }
  }

  if (selectedIndex < 0) {
    editorDraft = { x: point.x, y: point.y, width: 0, height: 0 };
    editorPointer = { id: event.pointerId, start: point, mode: "draw" };
    setEditorSlotSelection(-1);
  } else {
    setEditorSlotSelection(selectedIndex);
    editorPointer = {
      id: event.pointerId,
      start: point,
      mode: resize ? "resize" : "move",
      original: { ...editorSlots[selectedIndex] },
    };
  }
  drawSlotEditor();
}

function onSlotEditorPointerMove(event) {
  if (!editorPointer || editorPointer.id !== event.pointerId) return;
  event.preventDefault();
  const point = pointerPosition(event);
  if (editorPointer.mode === "draw") {
    const { start } = editorPointer;
    editorDraft = {
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    };
  } else {
    const { start, original } = editorPointer;
    const slot = editorSlots[editorSelectedSlot];
    if (editorPointer.mode === "move") {
      slot.x = Math.max(0, Math.min(1 - slot.width, original.x + point.x - start.x));
      slot.y = Math.max(0, Math.min(1 - slot.height, original.y + point.y - start.y));
    } else {
      slot.width = Math.max(0.025, Math.min(1 - slot.x, original.width + point.x - start.x));
      slot.height = Math.max(0.025, Math.min(1 - slot.y, original.height + point.y - start.y));
    }
  }
  drawSlotEditor();
}

function onSlotEditorPointerUp(event) {
  if (!editorPointer || editorPointer.id !== event.pointerId) return;
  if (editorPointer.mode === "draw" && editorDraft.width >= 0.025 && editorDraft.height >= 0.025) {
    editorSlots.push(editorDraft);
    setEditorSlotSelection(editorSlots.length - 1);
  }
  editorPointer = null;
  editorDraft = null;
  drawSlotEditor();
}

document.querySelector("#operator-open-button").addEventListener("click", async () => {
  if (!readOperatorSession()) {
    setStatus(operatorLoginStatus);
    setScreen("operator-login");
    return;
  }
  setScreen("operator-dashboard");
  setStatus(operatorDashboardStatus);
  try {
    await loadManagedTemplates();
  } catch (error) {
    if (!readOperatorSession()) {
      setStatus(operatorLoginStatus, error.message);
      setScreen("operator-login");
    } else {
      setStatus(operatorDashboardStatus, `Template gagal dimuat: ${error.message}`);
    }
  }
});

operatorLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.querySelector("#operator-login-button");
  button.disabled = true;
  setStatus(operatorLoginStatus);
  const formData = new FormData(operatorLoginForm);
  try {
    await loginOperator(formData.get("email").trim(), formData.get("password"));
    operatorLoginForm.reset();
    setScreen("operator-dashboard");
    try {
      await loadManagedTemplates();
    } catch (error) {
      setStatus(operatorDashboardStatus, `Berhasil masuk, tetapi template gagal dimuat: ${error.message}`);
    }
  } catch (error) {
    setStatus(operatorLoginStatus, `Gagal masuk: ${error.message}`);
    if (readOperatorSession()) localStorage.removeItem(operatorStorageKey);
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#operator-logout-button").addEventListener("click", () => {
  localStorage.removeItem(operatorStorageKey);
  resetTemplateEditor();
  managedTemplates = [];
  renderManagedTemplates();
  setScreen("welcome");
});

document.querySelector("#reload-templates-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  setStatus(operatorDashboardStatus);
  try {
    await loadManagedTemplates();
    setStatus(operatorDashboardStatus, "Daftar template sudah diperbarui.", "success");
  } catch (error) {
    setStatus(operatorDashboardStatus, `Gagal memuat template: ${error.message}`);
  } finally {
    button.disabled = false;
  }
});

templateEditorForm.addEventListener("submit", saveTemplate);
document.querySelector("#custom-frame-file").addEventListener("change", (event) => {
  handleEditorFile(event.currentTarget.files[0]).catch((error) => {
    setStatus(templateEditorStatus, `Frame PNG gagal dibaca: ${error.message}`);
  });
});
document.querySelector("#cancel-template-edit").addEventListener("click", resetTemplateEditor);
document.querySelector("#clear-slots-button").addEventListener("click", () => {
  editorSlots = [];
  setEditorSlotSelection(-1);
  drawSlotEditor();
});
document.querySelector("#remove-slot-button").addEventListener("click", () => {
  if (editorSelectedSlot < 0) return;
  editorSlots.splice(editorSelectedSlot, 1);
  setEditorSlotSelection(-1);
  drawSlotEditor();
});
slotEditorCanvas.addEventListener("pointerdown", onSlotEditorPointerDown);
slotEditorCanvas.addEventListener("pointermove", onSlotEditorPointerMove);
slotEditorCanvas.addEventListener("pointerup", onSlotEditorPointerUp);
slotEditorCanvas.addEventListener("pointercancel", onSlotEditorPointerUp);
window.addEventListener("online", () => {
  loadPublicTemplates().catch((error) => setStatus(templateCloudStatus, `Template online gagal dimuat: ${error.message}`));
});

document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.go === "camera") {
      state.photos = [];
      cameraStage.dataset.frame = state.frame;
    }
    setScreen(button.dataset.go);
  });
});

document.querySelectorAll("[data-layout]").forEach((button) => {
  button.addEventListener("click", () => {
    selectTemplate(button);
  });
});

document.querySelectorAll(".frame-option").forEach((button) => {
  button.addEventListener("click", () => selectFrame(button.dataset.frame));
});

document.querySelectorAll("[data-slot-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    templateFilters.slots = button.dataset.slotFilter;
    document.querySelectorAll("[data-slot-filter]").forEach((option) => {
      const active = option === button;
      option.classList.toggle("is-active", active);
      option.setAttribute("aria-pressed", String(active));
    });
    applyTemplateFilters();
    drawSlotEditor();
    loadPublicTemplates().catch((error) => {
      setStatus(templateCloudStatus, `Template custom belum bisa dimuat: ${error.message}`);
    });
  });
});

document.querySelectorAll("[data-size-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    templateFilters.size = button.dataset.sizeFilter;
    document.querySelectorAll("[data-size-filter]").forEach((option) => {
      const active = option === button;
      option.classList.toggle("is-active", active);
      option.setAttribute("aria-pressed", String(active));
    });
    applyTemplateFilters();
  });
});

document.querySelector("#template-category-filter").addEventListener("change", (event) => {
  templateFilters.category = event.target.value;
  applyTemplateFilters();
});

document.querySelector("#template-search").addEventListener("input", (event) => {
  templateFilters.search = event.target.value.trim().toLocaleLowerCase("id");
  applyTemplateFilters();
});

applyTemplateFilters();

captureButton.addEventListener("click", captureSequence);

document.querySelector("#retake-button").addEventListener("click", () => {
  state.photos = [];
  setScreen("camera");
});

document.querySelector("#continue-button").addEventListener("click", () => {
  showToast("Tahap kamera dan frame selesai. Fitur berikutnya dibuka setelah kamu tes tahap ini.");
});

document.addEventListener("pointerdown", resetIdleTimer, { passive: true });
document.addEventListener("keydown", resetIdleTimer);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    clearTimeout(state.timer);
  } else {
    resetIdleTimer();
  }
});
window.addEventListener("pagehide", () => clearTimeout(state.timer));

window.addEventListener("beforeunload", stopCamera);
