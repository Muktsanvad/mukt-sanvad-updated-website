import * as pdfjsLib from "./pdf.mjs";
pdfjsLib.GlobalWorkerOptions.workerSrc = "./pdf.worker.mjs";

const statusBox = document.getElementById("pageStatus");
const loadingBox = document.getElementById("loading");
const errorBox = document.getElementById("error");
const bookContainer = document.getElementById("flipBook");
const bookViewport = document.getElementById("book");
const stageElement = document.getElementById("stage");
const pageInput = document.getElementById("pageInput");
const totalPagesText = document.getElementById("totalPages");
const zoomLabel = document.getElementById("zoomLabel");
const zoomValue = document.getElementById("zoomValue");
const cropPanel = document.getElementById("cropPanel");
const cropCanvas = document.getElementById("cropCanvas");
const cropSelection = document.getElementById("cropSelection");

const PDF_URL = "./newspaper.pdf";
let pdfDocument = null;
let pageFlip = null;
let totalPages = 0;
let currentPage = 1;
let zoomLevel = 1;
let activePointers = new Map();
let pinchStartDistance = 0;
let pinchStartZoom = 1;
let panX = 0;
let panY = 0;
let panPointerId = null;
let panStartX = 0;
let panStartY = 0;
let panOriginX = 0;
let panOriginY = 0;
let cropPage = 1;
let cropStart = null;
let cropRect = null;

const CREDIT = "साभार: मुक्त संवाद | राष्ट्रीय हिंदी साप्ताहिक समाचार पत्र";

function setStatus(message) {
  if (statusBox) statusBox.textContent = message;
}
function showLoading(message) {
  if (loadingBox) {
    loadingBox.hidden = false;
    loadingBox.textContent = message;
  }
  if (errorBox) errorBox.hidden = true;
}
function showError(message) {
  if (loadingBox) loadingBox.hidden = true;
  if (errorBox) {
    errorBox.hidden = false;
    const paragraph = errorBox.querySelector("p");
    if (paragraph) paragraph.textContent = message;
  }
  setStatus("अखबार लोड नहीं हो सका");
  console.error(message);
}
function updatePageNumber(page) {
  currentPage = Math.max(1, Math.min(totalPages, page));
  if (pageInput) pageInput.value = currentPage;
  setStatus(`पेज ${currentPage} / ${totalPages}`);
  const first = currentPage === 1;
  const last = currentPage === totalPages;
  ["prevBtn", "prevSmall", "firstBtn"].forEach(id => {
    const button = document.getElementById(id);
    if (button) button.disabled = first;
  });
  ["nextBtn", "nextSmall", "lastBtn"].forEach(id => {
    const button = document.getElementById(id);
    if (button) button.disabled = last;
  });
}
function goToPage(page) {
  if (!pageFlip || totalPages === 0) return;
  const target = Math.max(1, Math.min(totalPages, Number(page) || 1));
  pageFlip.turnToPage(target - 1);
  updatePageNumber(target);
}

/* Zoom transforms the complete book wrapper. At 100%, PageFlip receives
   ordinary one-finger gestures. Above 100%, custom pan takes ownership. */
function updateZoom() {
  const zoomed = zoomLevel > 1.001;
  if (!zoomed) {
    zoomLevel = 1;
    panX = 0;
    panY = 0;
  }
  if (bookViewport) {
    bookViewport.style.transform =
      `translate3d(${panX}px, ${panY}px, 0) scale(${zoomLevel})`;
    bookViewport.style.transformOrigin = "center center";
  }
  if (stageElement) {
    stageElement.classList.toggle("reading-zoom", zoomed);
  }
  const percent = `${Math.round(zoomLevel * 100)}%`;
  if (zoomLabel) zoomLabel.textContent = percent;
  if (zoomValue) zoomValue.textContent = percent;
}
function clampPan() {
  if (!stageElement || !bookViewport) return;
  const scaledWidth = bookViewport.offsetWidth * zoomLevel;
  const scaledHeight = bookViewport.offsetHeight * zoomLevel;
  const maxX = Math.max(0, (scaledWidth - stageElement.clientWidth) / 2);
  const maxY = Math.max(0, (scaledHeight - stageElement.clientHeight) / 2);
  panX = Math.max(-maxX, Math.min(maxX, panX));
  panY = Math.max(-maxY, Math.min(maxY, panY));
}
function getPageFlipClass() {
  return window.St?.PageFlip || window.PageFlip?.PageFlip || window.PageFlip;
}
function getPublicationDate() {
  const dateElement = document.querySelector(".reader-head strong");
  return dateElement
    ? dateElement.textContent.trim().replace(/\s+का अंक\s*$/, "")
    : "मुक्त संवाद";
}

async function renderAllPages() {
  const firstPage = await pdfDocument.getPage(1);
  const originalViewport = firstPage.getViewport({ scale: 1 });
  const stage = document.getElementById("stage");
  const availableWidth = Math.min(560, Math.max(300, (stage?.clientWidth || 900) / 2));
  const scale = Math.min(2, Math.max(1.15, availableWidth / originalViewport.width));
  const width = Math.round(originalViewport.width * scale);
  const height = Math.round(originalViewport.height * scale);
  bookContainer.innerHTML = "";

  for (let i = 1; i <= totalPages; i++) {
    showLoading(`अखबार के पन्ने तैयार हो रहे हैं... ${i}/${totalPages}`);
    const page = await pdfDocument.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const pageElement = document.createElement("div");
    pageElement.className = "page";
    pageElement.style.width = width + "px";
    pageElement.style.height = height + "px";
    pageElement.appendChild(canvas);
    bookContainer.appendChild(pageElement);
  }
  return { width, height };
}

async function createFlipBook(dimensions) {
  const PageFlip = getPageFlipClass();
  if (!PageFlip) throw new Error("Page Flip लाइब्रेरी लोड नहीं हुई।");
  pageFlip = new PageFlip(bookContainer, {
    width: dimensions.width,
    height: dimensions.height,
    size: "stretch",
    minWidth: 250,
    maxWidth: 1200,
    minHeight: 300,
    maxHeight: 1600,
    drawShadow: true,
    flippingTime: 750,
    usePortrait: true,
    startPage: 0,
    autoSize: true,
    maxShadowOpacity: 0.35,
    showCover: true,
    mobileScrollSupport: false,
    swipeDistance: 30,
    clickEventForward: true,
    useMouseEvents: true
  });
  pageFlip.loadFromHTML(bookContainer.querySelectorAll(".page"));
  pageFlip.on("flip", event => updatePageNumber(Number(event.data) + 1));
  updatePageNumber(1);
}

async function loadNewspaper() {
  try {
    showLoading("PDF लोड हो रही है...");
    const loadingTask = pdfjsLib.getDocument({ url: PDF_URL });
    pdfDocument = await loadingTask.promise;
    totalPages = pdfDocument.numPages;
    if (totalPages < 1) throw new Error("PDF में कोई पेज नहीं मिला।");
    if (totalPagesText) totalPagesText.textContent = "/ " + totalPages;
    if (pageInput) pageInput.max = totalPages;
    const dimensions = await renderAllPages();
    await createFlipBook(dimensions);
    if (loadingBox) loadingBox.hidden = true;
    if (errorBox) errorBox.hidden = true;
    updatePageNumber(1);
    console.log("Mukt Sanvad Newspaper Loaded:", totalPages, "Pages");
  } catch (error) {
    console.error("PDF Loading Error:", error);
    showError(error.message || "अखबार लोड नहीं हो सका।");
  }
}

function setupControls() {
  document.getElementById("prevBtn")?.addEventListener("click", () => goToPage(currentPage - 1));
  document.getElementById("prevSmall")?.addEventListener("click", () => goToPage(currentPage - 1));
  document.getElementById("firstBtn")?.addEventListener("click", () => goToPage(1));
  document.getElementById("nextBtn")?.addEventListener("click", () => goToPage(currentPage + 1));
  document.getElementById("nextSmall")?.addEventListener("click", () => goToPage(currentPage + 1));
  document.getElementById("lastBtn")?.addEventListener("click", () => goToPage(totalPages));
  pageInput?.addEventListener("change", () => goToPage(pageInput.value));

  document.getElementById("zoomIn")?.addEventListener("click", () => {
    zoomLevel = Math.min(8, zoomLevel + 0.1);
    updateZoom();
  });
  document.getElementById("zoomOut")?.addEventListener("click", () => {
    zoomLevel = Math.max(1, zoomLevel - 0.1);
    updateZoom();
  });
  document.getElementById("zoomReset")?.addEventListener("click", () => {
    zoomLevel = 1;
    updateZoom();
  });
  // Desktop mouse wheel zoom (only while pointer is over the newspaper)
// Desktop Mouse Wheel Zoom
stageElement?.addEventListener("wheel", function(event) {

  if (!event.target.closest("#flipBook")) return;

  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

  const zoomStep = 0.15;

  if (event.deltaY < 0) {
    zoomLevel = Math.min(8, zoomLevel + zoomStep);
  } else if (event.deltaY > 0) {
    zoomLevel = Math.max(1, zoomLevel - zoomStep);
  }

  clampPan();
  updateZoom();

}, { capture: true, passive: false });
  document.getElementById("fullscreenBtn")?.addEventListener("click", async () => {
    const reader = document.querySelector(".reader");
    try {
      if (!document.fullscreenElement) await reader?.requestFullscreen();
      else await document.exitFullscreen();
    } catch (error) {
      console.warn(error);
    }
  });
  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();
}

async function openCropPage(pageNumber) {
  cropPage = Math.max(1, Math.min(totalPages, pageNumber));
  const page = await pdfDocument.getPage(cropPage);
  const wrapper = document.querySelector(".crop-canvas-wrap");
  const original = page.getViewport({ scale: 1 });
  const fitScale = Math.min(1000, wrapper.clientWidth || 1000) / original.width;
  const qualityScale = Math.max(2.5, fitScale * 3.5);
  const pixelBudgetScale = Math.sqrt(16000000 / (original.width * original.height));
  const scale = Math.max(1, Math.min(4, qualityScale, pixelBudgetScale));
  const viewport = page.getViewport({ scale });
  cropCanvas.width = Math.ceil(viewport.width);
  cropCanvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: cropCanvas.getContext("2d"), viewport }).promise;
  const label = document.getElementById("cropPageLabel");
  if (label) label.textContent = `पेज ${cropPage} / ${totalPages}`;
  clearCrop();
}
function clearCrop() {
  cropRect = null;
  if (cropSelection) cropSelection.hidden = true;
  document.getElementById("cropDownload").disabled = true;
  document.getElementById("cropShare").disabled = true;
}
function getCropPoint(event) {
  const rect = cropCanvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
    y: Math.max(0, Math.min(rect.height, event.clientY - rect.top))
  };
}
function drawCrop(start, end) {
  const rect = cropCanvas.getBoundingClientRect();
  const sx = cropCanvas.width / rect.width;
  const sy = cropCanvas.height / rect.height;
  const left = Math.min(start.x, end.x);
  const top = Math.min(start.y, end.y);
  const width = Math.abs(end.x - start.x);
  const height = Math.abs(end.y - start.y);
  cropRect = {
    x: Math.round(left * sx),
    y: Math.round(top * sy),
    width: Math.round(width * sx),
    height: Math.round(height * sy)
  };
  cropSelection.hidden = false;
  cropSelection.style.left = left + "px";
  cropSelection.style.top = top + "px";
  cropSelection.style.width = width + "px";
  cropSelection.style.height = height + "px";
  const valid = width > 8 && height > 8;
  document.getElementById("cropDownload").disabled = !valid;
  document.getElementById("cropShare").disabled = !valid;
}
async function createCropImage() {
  if (!cropRect || cropRect.width < 8 || cropRect.height < 8) {
    throw new Error("पहले लेख का हिस्सा चुनिए।");
  }
  const padding = 24;
  const output = document.createElement("canvas");
  const ctx = output.getContext("2d");
  const contentWidth = cropRect.width;
  const creditText = CREDIT;
  const pageText = `पेज ${cropPage}`;
  const creditFont = "bold 15px sans-serif";
  const dateFont = "14px sans-serif";
  const pageFont = "bold 14px sans-serif";
  const gap = 12;
  ctx.font = pageFont;
  const pageWidth = ctx.measureText(pageText).width;
  const creditMaxWidth = Math.max(60, contentWidth - pageWidth - gap);
  ctx.font = creditFont;
  const words = creditText.split(/\s+/);
  const creditLines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > creditMaxWidth) {
      creditLines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) creditLines.push(line);
  const creditLineHeight = 21;
  const footerHeight = 14 + creditLines.length * creditLineHeight + 30;
  output.width = contentWidth + padding * 2;
  output.height = cropRect.height + padding * 2 + footerHeight;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, output.width, output.height);
  ctx.drawImage(cropCanvas, cropRect.x, cropRect.y, cropRect.width, cropRect.height,
    padding, padding, cropRect.width, cropRect.height);
  const lineY = cropRect.height + padding * 2 + 8;
  ctx.strokeStyle = "#d7dce4";
  ctx.beginPath();
  ctx.moveTo(padding, lineY);
  ctx.lineTo(output.width - padding, lineY);
  ctx.stroke();
  ctx.fillStyle = "#172033";
  ctx.font = creditFont;
  ctx.textBaseline = "alphabetic";
  let textY = lineY + 25;
  for (const creditLine of creditLines) {
    ctx.fillText(creditLine, padding, textY, creditMaxWidth);
    textY += creditLineHeight;
  }
  ctx.font = pageFont;
  ctx.textAlign = "right";
  ctx.fillText(pageText, output.width - padding, lineY + 25);
  ctx.textAlign = "left";
  ctx.fillStyle = "#596579";
  ctx.font = dateFont;
  ctx.fillText(`प्रकाशन तिथि: ${getPublicationDate()}`, padding, textY + 2, contentWidth);
  return new Promise((resolve, reject) => {
    output.toBlob(blob => blob ? resolve(blob) : reject(new Error("तस्वीर तैयार नहीं हुई।")), "image/png");
  });
}
async function downloadCropImage() {
  try {
    const blob = await createCropImage();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `mukt-sanvad-page-${cropPage}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch (error) {
    alert(error.message);
  }
}
async function shareCropImage() {
  try {
    const blob = await createCropImage();
    const file = new File([blob], `mukt-sanvad-page-${cropPage}.png`, { type: "image/png" });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({
        files: [file],
        title: "मुक्त संवाद",
        text: CREDIT + "\nप्रकाशन तिथि: " + getPublicationDate()
      });
    } else {
      await downloadCropImage();
      alert("तस्वीर डाउनलोड हो गई है। अब इसे WhatsApp में संलग्न करें।");
    }
  } catch (error) {
    if (error.name !== "AbortError") alert(error.message);
  }
}
function setupCropControls() {
  document.getElementById("cropOpen")?.addEventListener("click", async () => {
    cropPanel.hidden = false;
    await openCropPage(currentPage);
    cropPanel.scrollIntoView({ behavior: "smooth" });
  });
  document.getElementById("cropClose")?.addEventListener("click", () => { cropPanel.hidden = true; });
  document.getElementById("cropPrev")?.addEventListener("click", () => openCropPage(cropPage - 1));
  document.getElementById("cropNext")?.addEventListener("click", () => openCropPage(cropPage + 1));
  document.getElementById("cropClear")?.addEventListener("click", clearCrop);
  document.getElementById("cropDownload")?.addEventListener("click", downloadCropImage);
  document.getElementById("cropShare")?.addEventListener("click", shareCropImage);
  cropCanvas.addEventListener("pointerdown", event => {    cropCanvas.setPointerCapture(event.pointerId);
    cropStart = getCropPoint(event);
    clearCrop();
  });
  cropCanvas.addEventListener("pointermove", event => {
    if (cropStart) drawCrop(cropStart, getCropPoint(event));
  });
  function finishCrop(event) {
    if (!cropStart) return;
    drawCrop(cropStart, getCropPoint(event));
    cropStart = null;
  }
  cropCanvas.addEventListener("pointerup", finishCrop);
  cropCanvas.addEventListener("pointercancel", finishCrop);
}

/* Gesture ownership is handled in capture phase:
   - At 100% let PageFlip receive the single-finger gesture.
   - At zoom >100%, stop PageFlip from receiving pan/pinch gestures.
   - Pinch remains available at any zoom level. */
function setupPinchZoom() {
  if (!stageElement || !bookViewport) return;

  stageElement.addEventListener("pointerdown", event => {
  // Desktop mouse drag support
if (event.pointerType === "mouse") {
  if (event.button !== 0 || zoomLevel <= 1.001) return;

  activePointers.set(event.pointerId, {
    x: event.clientX,
    y: event.clientY
  });

  panPointerId = event.pointerId;
  panStartX = event.clientX;
  panStartY = event.clientY;
  panOriginX = panX;
  panOriginY = panY;

  try {
    stageElement.setPointerCapture(event.pointerId);
  } catch (_) {}

  stageElement.classList.add("dragging");
  event.preventDefault();
  event.stopPropagation();
  return;
}

if (event.pointerType !== "touch") return;

activePointers.set(event.pointerId, {
  x: event.clientX,
  y: event.clientY
});
    if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      pinchStartDistance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartZoom = zoomLevel;
      panPointerId = null;
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (zoomLevel > 1.001 && activePointers.size === 1) {
      panPointerId = event.pointerId;
      panStartX = event.clientX;
      panStartY = event.clientY;
      panOriginX = panX;
      panOriginY = panY;
      try { stageElement.setPointerCapture(event.pointerId); } catch (_) {}
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true, passive: false });

  stageElement.addEventListener("pointermove", event => {
    if (!activePointers.has(event.pointerId)) return;
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointers.size >= 2 && pinchStartDistance > 0) {
      const pts = [...activePointers.values()];
      const distance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      zoomLevel = Math.max(1, Math.min(8, pinchStartZoom * distance / pinchStartDistance));
      clampPan();
      updateZoom();
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (panPointerId === event.pointerId && zoomLevel > 1.001) {
      panX = panOriginX + event.clientX - panStartX;
      panY = panOriginY + event.clientY - panStartY;
      clampPan();
      updateZoom();
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true, passive: false });

  const release = event => {
    activePointers.delete(event.pointerId);
    if (activePointers.size < 2) pinchStartDistance = 0;
    if (panPointerId === event.pointerId) panPointerId = null;

    if (activePointers.size === 1 && zoomLevel > 1.001) {
      const [id, point] = [...activePointers.entries()][0];
      panPointerId = id;
      panStartX = point.x;
      panStartY = point.y;
      panOriginX = panX;
      panOriginY = panY;
    }
    if (activePointers.size === 0) panPointerId = null;
  };
  stageElement.addEventListener("pointerup", release, true);
  stageElement.addEventListener("pointercancel", release, true);
  stageElement.addEventListener("lostpointercapture", release, true);
}

// PUBLIC ADVERTISEMENT DISPLAY
const SUPABASE_URL = "https://iqfupfcbcfybkazuxdlv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4zh7-CXB-cSbPZSpaIBxDg_TxJemkbD";

async function loadPublicAdvertisements() {
  const slots = {
    reader_top: document.getElementById("adsTop"),
    reader_bottom: document.getElementById("adsBottom"),
    sidebar: document.getElementById("adsSidebar")
  };
  try {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    const today = new Date().toISOString().slice(0, 10);
    const { data, error } = await supabase
      .from("ads")
      .select("id, advertiser_name, title, image_url, target_url, placement, start_date, end_date, status")
      .eq("status", "active")
      .lte("start_date", today)
      .gte("end_date", today)
      .in("placement", ["reader_top", "reader_bottom", "sidebar"])
      .order("created_at", { ascending: false });
    if (error) throw error;
    Object.values(slots).forEach(slot => { if (slot) slot.replaceChildren(); });
    (data || []).forEach(ad => {
      const slot = slots[ad.placement];
      if (!slot) return;
      const card = document.createElement("article");
      card.className = "public-ad";
      const heading = document.createElement("p");
      heading.className = "public-ad-label";
      heading.textContent = "विज्ञापन";
      card.appendChild(heading);
      const image = document.createElement("img");
      image.src = ad.image_url || "";
      image.alt = ad.title || ad.advertiser_name || "विज्ञापन";
      image.loading = "lazy";
      image.onerror = () => image.remove();
      if (ad.target_url) {
        let safeUrl;
        try {
          safeUrl = new URL(ad.target_url);
          if (!["http:", "https:"].includes(safeUrl.protocol)) safeUrl = null;
        } catch (_) { safeUrl = null; }
        if (safeUrl) {
          const link = document.createElement("a");
          link.href = safeUrl.href;
          link.target = "_blank";
          link.rel = "noopener noreferrer sponsored";
          link.appendChild(image);
          card.appendChild(link);
        } else card.appendChild(image);
      } else card.appendChild(image);
      const title = document.createElement("div");
      title.className = "public-ad-title";
      title.textContent = ad.title || ad.advertiser_name || "";
      card.appendChild(title);
      slot.appendChild(card);
    });
    Object.values(slots).forEach(slot => {
      if (slot) slot.hidden = slot.childElementCount === 0;
    });
  } catch (error) {
    console.error("Advertisement loading error:", error);
    Object.values(slots).forEach(slot => { if (slot) slot.hidden = true; });
  }
}

async function startWebsite() {
  setupControls();
  loadPublicAdvertisements();
  setupCropControls();
  setupPinchZoom();
  updateZoom();
  if (!bookContainer) {
    showError("Flipbook का HTML तत्व नहीं मिला।");
    return;
  }
  await loadNewspaper();
}
startWebsite();
