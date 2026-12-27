const state = {
  screen: "welcome",
  layout: "strip",
  frame: "coral",
  stream: null,
  photos: [],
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

const frameDetails = {
  coral: { color: "#ed4b9a", pale: "#fff0f7", mark: "✳" },
  mint: { color: "#74a786", pale: "#edf0d2", mark: "✿" },
  lilac: { color: "#9e82cf", pale: "#f2e8f3", mark: "✦" },
};

function getLayoutShotCount(layout = state.layout) {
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
    const name = card.querySelector(".template-copy strong").textContent.toLocaleLowerCase("id");
    const matches =
      (templateFilters.slots === "all" || slots === Number(templateFilters.slots)) &&
      (templateFilters.size === "all" || card.dataset.size === templateFilters.size) &&
      (templateFilters.category === "all" || card.dataset.category === templateFilters.category) &&
      name.includes(templateFilters.search);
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
  if (layout === "single") return [{ x: 64, y: 68, width: 1072, height: 1390 }];
  if (layout === "grid") {
    return [
      { x: 64, y: 82, width: 512, height: 674 },
      { x: 624, y: 82, width: 512, height: 674 },
      { x: 64, y: 786, width: 512, height: 674 },
      { x: 624, y: 786, width: 512, height: 674 },
    ];
  }
  if (["movie-duo", "gingham-duo", "botanical-duo", "denim-duo", "receipt-duo"].includes(layout)) {
    return [
      { x: 95, y: 330, width: 440, height: 365 },
      { x: 655, y: 330, width: 440, height: 365 },
      { x: 95, y: 770, width: 440, height: 365 },
      { x: 655, y: 770, width: 440, height: 365 },
      { x: 95, y: 1210, width: 440, height: 365 },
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

function drawDuoTemplate(context, layout, cells, photos, frame) {
  const leftX = 55;
  const rightX = 625;
  const panelY = 145;
  const panelWidth = 520;
  const panelHeight = 1585;
  const cellBorder = layout === "denim-duo" ? "#f8f2e7" : "#fff";

  if (layout === "movie-duo") {
    context.fillStyle = "#dbc9a8";
    context.fillRect(0, 0, 1200, 1800);
    for (const x of [leftX, rightX]) {
      context.fillStyle = "#9b3038";
      context.fillRect(x, panelY, panelWidth, panelHeight);
      context.fillStyle = "#f4e7ca";
      context.fillRect(x + 20, panelY + 20, panelWidth - 40, panelHeight - 40);
      drawTemplateText(context, "MOVIE TICKET", x + panelWidth / 2, 220, "#9b3038", 26);
      drawTemplateText(context, "ADMIT ONE  ·  HOMEBOOTH", x + panelWidth / 2, 1680, "#9b3038", 19);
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
      drawTemplateText(context, "GOOD TIMES", x + panelWidth / 2, 220, "#a95776", 28);
      drawTemplateText(context, "MADE WITH LOVE  ✿", x + panelWidth / 2, 1680, "#a95776", 19);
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
      drawTemplateText(context, "GARDEN NOTES", x + panelWidth / 2, 220, "#536b50", 27);
      drawTemplateText(context, "LITTLE MOMENTS  ·  BIG LOVE", x + panelWidth / 2, 1680, "#536b50", 17);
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
      drawTemplateText(context, "#HOMEBOOTH", x + panelWidth / 2, 220, "#f7edd4", 28);
      drawTemplateText(context, "SMILE  ·  REPEAT  ·  KEEP", x + panelWidth / 2, 1680, "#f7edd4", 18);
      drawTemplateText(context, "✦", x + 26, 285, "#f1d06a", 38);
      drawTemplateText(context, "✿", x + panelWidth - 28, 1600, "#f1d06a", 36);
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
        31,
      );
      drawTemplateText(
        context,
        "THANK YOU FOR THE MEMORIES",
        x + panelWidth / 2,
        1680,
        index === 0 ? "#234d76" : "#fffefa",
        15,
      );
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

  context.save();
  context.strokeStyle = layout === "denim-duo" ? "rgba(255,255,255,.78)" : frame.color;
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

  if (["movie-duo", "gingham-duo", "botanical-duo", "denim-duo", "receipt-duo"].includes(state.layout)) {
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
  if (document.visibilityState === "hidden" || state.busy || state.screen === "welcome") return;
  state.timer = window.setTimeout(() => {
    state.photos = [];
    stopCamera();
    setScreen("welcome");
    showToast("Sesi direset karena tidak ada aktivitas selama 60 detik.");
  }, 60_000);
}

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
