
import * as pdfjsLib from "./pdf.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "./pdf.worker.mjs";

// ======================================
// SUPABASE STORAGE
// ======================================

const BASE =
"https://iqfupfcbcfybkazuxdlv.supabase.co/storage/v1/object/public/newspaper-archive";

const ISSUES = {
  "2026-11-07": `${BASE}/2026/November/07.pdf`,
  "2026-11-14": `${BASE}/2026/November/14.pdf`,
  "2026-11-21": `${BASE}/2026/November/21.pdf`,
  "2026-11-28": `${BASE}/2026/November/28.pdf`,

  "2026-12-05": `${BASE}/2026/December/05.pdf`,
  "2026-12-12": `${BASE}/2026/December/12.pdf`
};

const UPCOMING = [
  "2026-12-19",
  "2026-12-26"
];

const MONTHS = [
  "जनवरी","फरवरी","मार्च","अप्रैल",
  "मई","जून","जुलाई","अगस्त",
  "सितंबर","अक्टूबर","नवंबर","दिसंबर"
];

const WEEKDAYS = [
  "रवि","सोम","मंगल","बुध","गुरु","शुक्र","शनि"
];

// ======================================
// VARIABLES
// ======================================

const $ = id => document.getElementById(id);

let year = 2026;
let month = 11;
let selected = "2026-12-05";

let pdfDocument = null;
let loadingTask = null;
let renderTask = null;

let currentPage = 1;
let totalPages = 0;

let zoomLevel = 1;
let baseWidth = 0;
let baseHeight = 0;

let loadToken = 0;
let renderToken = 0;

let pinchDistance = 0;
let pinchStartZoom = 1;

let pointers = new Map();

// ======================================
// DATE HELPERS
// ======================================

function dateKey(y,m,d) {
  return `${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}

function dateLabel(key) {
  const [y,m,d] = key.split("-").map(Number);
  return `${d} ${MONTHS[m-1]} ${y}`;
}

// ======================================
// CALENDAR
// ======================================

function renderCalendar() {

  $("yearSelect").value = String(year);
  $("monthSelect").value = String(month+1);

  $("monthTitle").textContent =
    `${MONTHS[month]} ${year}`;

  const cal = $("calendar");
  cal.replaceChildren();

  WEEKDAYS.forEach(day => {
    const el = document.createElement("div");
    el.className = "weekday";
    el.textContent = day;
    cal.append(el);
  });

  const first = new Date(year,month,1).getDay();
  const total = new Date(year,month+1,0).getDate();

  for(let i=0;i<first;i++) {
    const el = document.createElement("div");
    el.className = "day empty";
    cal.append(el);
  }

  for(let d=1;d<=total;d++) {

    const key = dateKey(year,month,d);
    const available = Object.hasOwn(ISSUES,key);
    const upcoming = UPCOMING.includes(key);

    const button = document.createElement("button");

    button.type = "button";

    button.className =
      "day" +
      (available ? " issue" : upcoming ? " upcoming" : "") +
      (selected===key ? " selected" : "");

    button.disabled = !available && !upcoming;

    const number = document.createElement("span");
    number.textContent = d;
    button.append(number);

    if(available || upcoming) {
      const small = document.createElement("small");
      small.textContent = available ? "PDF उपलब्ध" : "आगामी";
      button.append(small);
    }

    if(available) {
      button.addEventListener("click",() => openReader(key));
    }

    if(upcoming) {
      button.addEventListener("click",() => {
        selected = key;
        renderCalendar();
      });
    }

    cal.append(button);
  }
}

// ======================================
// OPEN READER
// ======================================

async function openReader(key) {

  selected = key;

  $("archiveHome").hidden = true;
  $("pdfReader").hidden = false;

  $("readerTitle").textContent =
    dateLabel(key) + " का अंक";

  $("readerHint").textContent = "PDF लोड हो रही है...";

  $("pdfStatus").hidden = false;
  $("pdfStatus").textContent = "अखबार लोड हो रहा है...";

  $("pdfError").hidden = true;

  $("pdfPages").replaceChildren();
  $("pageThumbnails").replaceChildren();

  $("downloadBtn").href =
    ISSUES[key] + "?download=1";

  $("downloadBtn").download =
    "Mukt-Sanvad-" + key + ".pdf";

  $("pageNumber").value = 1;
  $("pageTotal").textContent = "/ 0";
  $("zoomLabel").textContent = "100%";

  $("prevPage").disabled = true;
  $("nextPage").disabled = true;

  window.scrollTo({top:0,behavior:"smooth"});

  await loadPDF(key);
}

// ======================================
// LOAD PDF
// ======================================

async function loadPDF(key) {

  const myToken = ++loadToken;

  try {

    renderToken++;

    if(renderTask) {
      try { renderTask.cancel(); } catch(e) {}
      renderTask = null;
    }

    if(loadingTask) {
      try { await loadingTask.destroy(); } catch(e) {}
      loadingTask = null;
    }

    if(myToken !== loadToken) return;

    if(pdfDocument) {
      try { await pdfDocument.destroy(); } catch(e) {}
    }

    pdfDocument = null;
    currentPage = 1;
    totalPages = 0;
    zoomLevel = 1;

    loadingTask = pdfjsLib.getDocument({
      url: ISSUES[key],
      withCredentials: false,
      disableRange: true,
      disableStream: true
    });

    const task = loadingTask;
    const document = await task.promise;

    if(myToken !== loadToken) {
      await document.destroy();
      return;
    }

    pdfDocument = document;
    totalPages = document.numPages;

    if(totalPages < 1) {
      throw new Error("PDF में कोई पेज नहीं मिला।");
    }

    $("pageTotal").textContent = "/ " + totalPages;
    $("pageNumber").max = totalPages;
    $("readerHint").textContent = totalPages + " पेज उपलब्ध";

    await showPage(1);

    if(myToken !== loadToken) return;

    generateThumbnails(myToken);

  }

  catch(error) {

    if(myToken !== loadToken) return;

    console.error("PDF loading error:",error);

    showPdfError(
      "PDF लोड नहीं हो सकी। Supabase में PDF का नाम, Folder और Public Access जाँचें। विवरण: " +
      error.message
    );
  }
}

// ======================================
// ERROR
// ======================================

function showPdfError(message) {

  $("pdfStatus").hidden = true;
  $("pdfError").hidden = false;
  $("pdfError").textContent = message;

}

// ======================================
// DISPLAY PDF PAGE
// ======================================

async function showPage(number) {

  if(!pdfDocument) return;

  const token = ++renderToken;

  if(renderTask) {
    try { renderTask.cancel(); } catch(e) {}
    renderTask = null;
  }

  currentPage = Math.max(
    1,
    Math.min(totalPages,Number(number)||1)
  );

  $("pageNumber").value = currentPage;

  $("pdfStatus").hidden = false;
  $("pdfStatus").textContent = "पेज तैयार हो रहा है...";
  $("pdfError").hidden = true;

  try {

    const page = await pdfDocument.getPage(currentPage);

    if(token !== renderToken) return;

    const viewer = $("pdfViewer");

    const availableWidth = Math.max(
      260,
      Math.min(viewer.clientWidth-24,1100)
    );

    const original = page.getViewport({scale:1});

    const fitScale =
      availableWidth / original.width;

    baseWidth = original.width * fitScale;
    baseHeight = original.height * fitScale;

    const renderScale = Math.min(
      2,
      window.devicePixelRatio || 1
    );

    const viewport = page.getViewport({
      scale:fitScale * renderScale
    });

    const canvas = document.createElement("canvas");

    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    const context = canvas.getContext("2d",{
      alpha:false
    });

    canvas.style.width = baseWidth + "px";
    canvas.style.height = baseHeight + "px";

    const wrap = document.createElement("div");

    wrap.className = "pdf-page-wrap";
    wrap.style.width = baseWidth + "px";
    wrap.style.height = baseHeight + "px";

    wrap.append(canvas);

    $("pdfPages").replaceChildren(wrap);

    renderTask = page.render({
      canvasContext:context,
      viewport
    });

    await renderTask.promise;

    if(token !== renderToken) return;

    renderTask = null;

    updateZoom();

    $("pdfStatus").hidden = true;

    $("pdfViewer").scrollTo({
      top:0,
      left:0
    });

    $("prevPage").disabled = currentPage === 1;
    $("nextPage").disabled = currentPage === totalPages;

    updateActiveThumbnail();

  }

  catch(error) {

    if(error.name === "RenderingCancelledException") return;

    console.error("Page render error:",error);
    showPdfError("पेज Render नहीं हो सका: " + error.message);

  }
}

// ======================================
// PAGE THUMBNAILS
// ======================================

async function generateThumbnails(token) {

  if(!pdfDocument) return;

  const container = $("pageThumbnails");
  container.replaceChildren();

  for(let n=1;n<=totalPages;n++) {

    if(token !== loadToken || !pdfDocument) return;

    try {

      const page = await pdfDocument.getPage(n);

      if(token !== loadToken) return;

      const original = page.getViewport({scale:1});

      const scale = 76 / original.width;

      const viewport = page.getViewport({scale});

      const canvas = document.createElement("canvas");

      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);

      const context = canvas.getContext("2d",{
        alpha:false
      });

      await page.render({
        canvasContext:context,
        viewport
      }).promise;

      if(token !== loadToken) return;

      const button = document.createElement("button");

      button.type = "button";
      button.className = "page-thumb";
      button.dataset.page = n;

      const label = document.createElement("span");
      label.textContent = "पेज " + n;

      button.setAttribute("aria-label","पेज " + n + " खोलें");

      button.append(canvas,label);

      button.addEventListener("click",() => {
        showPage(n);

        $("pdfViewer").scrollIntoView({
          behavior:"smooth",
          block:"start"
        });
      });

      container.append(button);

      if(n === currentPage) {
        button.classList.add("active");
      }

      if(n % 5 === 0) {
        await new Promise(resolve => setTimeout(resolve,0));
      }

    }

    catch(error) {
      console.error("Thumbnail error:",n,error);
    }
  }

  if(token === loadToken) updateActiveThumbnail();
}

function updateActiveThumbnail() {

  document.querySelectorAll(".page-thumb").forEach(button => {

    const active =
      Number(button.dataset.page) === currentPage;

    button.classList.toggle("active",active);

    if(active) {
      button.scrollIntoView({
        behavior:"smooth",
        block:"nearest",
        inline:"center"
      });
    }

  });
}

// ======================================
// ZOOM
// ======================================

function updateZoom() {

  const wrap = $("pdfPages").firstElementChild;

  if(!wrap) return;

  const width = baseWidth * zoomLevel;
  const height = baseHeight * zoomLevel;

  wrap.style.width = width + "px";
  wrap.style.height = height + "px";

  const canvas = wrap.querySelector("canvas");

  if(canvas) {
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
  }

  $("zoomLabel").textContent =
    Math.round(zoomLevel*100) + "%";
}

function changeZoom(amount) {

  zoomLevel = Math.max(
    1,
    Math.min(8,zoomLevel+amount)
  );

  updateZoom();
}

// ======================================
// PAGE NAVIGATION
// ======================================

$("prevPage").addEventListener("click",() => {
  showPage(currentPage-1);
});

$("nextPage").addEventListener("click",() => {
  showPage(currentPage+1);
});

$("pageNumber").addEventListener("change",() => {

  const number = Number($("pageNumber").value);

  if(!Number.isFinite(number)) return;

  showPage(
    Math.max(1,Math.min(totalPages,number))
  );

});

// ======================================
// ZOOM BUTTONS
// ======================================

$("zoomIn").addEventListener("click",() => {
  changeZoom(0.25);
});

$("zoomOut").addEventListener("click",() => {
  changeZoom(-0.25);
});

$("zoomReset").addEventListener("click",() => {

  zoomLevel = 1;
  updateZoom();

  $("pdfViewer").scrollTo({
    top:0,
    left:0,
    behavior:"smooth"
  });

});

// ======================================
// DESKTOP WHEEL ZOOM
// ======================================

$("pdfViewer").addEventListener("wheel",event => {

  if(!pdfDocument) return;

  if(event.ctrlKey) return;

  event.preventDefault();

  changeZoom(
    event.deltaY < 0 ? 0.15 : -0.15
  );

},{passive:false});

// ======================================
// MOBILE PINCH ZOOM
// ======================================

const viewer = $("pdfViewer");

viewer.addEventListener("pointerdown",event => {

  if(event.pointerType !== "touch") return;

  pointers.set(event.pointerId,{
    x:event.clientX,
    y:event.clientY
  });

  if(pointers.size === 2) {

    const points = [...pointers.values()];

    pinchDistance = Math.hypot(
      points[0].x-points[1].x,
      points[0].y-points[1].y
    );

    pinchStartZoom = zoomLevel;

  }

});

viewer.addEventListener("pointermove",event => {

  if(!pointers.has(event.pointerId)) return;

  pointers.set(event.pointerId,{
    x:event.clientX,
    y:event.clientY
  });

  if(pointers.size === 2 && pinchDistance > 0) {

    const points = [...pointers.values()];

    const distance = Math.hypot(
      points[0].x-points[1].x,
      points[0].y-points[1].y
    );

    zoomLevel = Math.max(
      1,
      Math.min(8,pinchStartZoom*distance/pinchDistance)
    );

    updateZoom();

    event.preventDefault();
  }

},{passive:false});

function releasePointer(event) {

  pointers.delete(event.pointerId);

  if(pointers.size < 2) {
    pinchDistance = 0;
  }

}

viewer.addEventListener("pointerup",releasePointer);
viewer.addEventListener("pointercancel",releasePointer);

// ======================================
// CALENDAR CONTROLS
// ======================================

$("yearSelect").addEventListener("change",event => {

  year = Number(event.target.value);
  renderCalendar();

});

$("monthSelect").addEventListener("change",event => {

  month = Number(event.target.value)-1;
  renderCalendar();

});

$("prevMonth").addEventListener("click",() => {

  month--;

  if(month<0) {
    month=11;
    year--;
  }

  renderCalendar();

});

$("nextMonth").addEventListener("click",() => {

  month++;

  if(month>11) {
    month=0;
    year++;
  }

  renderCalendar();

});

// ======================================
// BACK TO CALENDAR
// ======================================

async function backToCalendar() {

  loadToken++;
  renderToken++;

  if(renderTask) {
    try { renderTask.cancel(); } catch(e) {}
    renderTask = null;
  }

  if(loadingTask) {
    try { await loadingTask.destroy(); } catch(e) {}
    loadingTask = null;
  }

  if(pdfDocument) {
    try { await pdfDocument.destroy(); } catch(e) {}
  }

  pdfDocument = null;

  $("pdfPages").replaceChildren();
  $("pageThumbnails").replaceChildren();

  $("pdfReader").hidden = true;
  $("archiveHome").hidden = false;

  renderCalendar();

  window.scrollTo({
    top:0,
    behavior:"smooth"
  });

}

$("backBtn").addEventListener("click",backToCalendar);

// ======================================
// INITIALIZE
// ======================================

renderCalendar();

console.log("Mukt Sanvad Archive Reader Ready");
