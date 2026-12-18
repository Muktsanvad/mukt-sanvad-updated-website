
import * as pdfjsLib from "./pdf.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = "./pdf.worker.mjs";

// ======================================
// SUPABASE STORAGE
// ======================================

const SUPABASE_PDF_BASE =
  "https://iqfupfcbcfybkazuxdlv.supabase.co/storage/v1/object/public/newspaper-archive";

const ISSUES = {
  "2026-11-07": `${SUPABASE_PDF_BASE}/2026/November/07.pdf`,
  "2026-11-14": `${SUPABASE_PDF_BASE}/2026/November/14.pdf`,
  "2026-11-21": `${SUPABASE_PDF_BASE}/2026/November/21.pdf`,
  "2026-11-28": `${SUPABASE_PDF_BASE}/2026/November/28.pdf`,

  "2026-12-05": `${SUPABASE_PDF_BASE}/2026/December/05.pdf`,
  "2026-12-12": `${SUPABASE_PDF_BASE}/2026/December/12.pdf`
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

let year = 2026;
let month = 11;
let selected = "2026-12-05";

let pdfDocument = null;
let currentPage = 1;
let totalPages = 0;

let zoomLevel = 1;
let baseWidth = 0;
let baseHeight = 0;

let renderTask = null;
let loadingTask = null;
let renderToken = 0;
let loadToken = 0;

let pinchDistance = 0;
let pinchStartZoom = 1;

const $ = id => document.getElementById(id);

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

    button.innerHTML =
      `<span>${d}</span>` +
      (available
        ? "<small>PDF उपलब्ध</small>"
        : upcoming
        ? "<small>आगामी</small>"
        : "");

    if(available) {
      button.addEventListener("click",() => openReader(key));
    }

    else if(upcoming) {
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

  $("readerHint").textContent =
    "PDF लोड हो रही है...";

  $("pdfStatus").hidden = false;
  $("pdfStatus").textContent =
    "अखबार लोड हो रहा है...";

  $("pdfError").hidden = true;

  $("pdfPages").replaceChildren();

  $("pageThumbnails").innerHTML =
    '<span class="thumb-loading">थंबनेल तैयार हो रहे हैं...</span>';

  $("downloadBtn").href =
    ISSUES[key] + "?download=1";

  $("pageNumber").value = 1;
  $("pageTotal").textContent = "/ 0";

  $("zoomLabel").textContent = "100%";

  window.scrollTo({
    top:0,
    behavior:"smooth"
  });

  await loadPDF(key);
}

// ======================================
// LOAD PDF
// ======================================

async function loadPDF(key) {

  const myLoadToken = ++loadToken;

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

    if(myLoadToken !== loadToken) return;

    pdfDocument = null;
    currentPage = 1;
    totalPages = 0;
    zoomLevel = 1;

    const url = ISSUES[key];

    loadingTask = pdfjsLib.getDocument({
      url,
      withCredentials:false,
      disableRange:true,
      disableStream:true
    });

    const task = loadingTask;
    const document = await task.promise;

    if(myLoadToken !== loadToken) {
      try { await document.destroy(); } catch(e) {}
      return;
    }

    pdfDocument = document;
    totalPages = pdfDocument.numPages;

    $("pageTotal").textContent =
      "/ " + totalPages;

    $("pageNumber").max = totalPages;
    $("pageNumber").value = 1;

    $("readerHint").textContent =
      totalPages + " पेज उपलब्ध";

    $("pageThumbnails").replaceChildren();

    // मुख्य पेज पहले दिखाएँ
    await showPage(1);

    if(myLoadToken !== loadToken) return;

    // फिर थंबनेल बनाएँ
    generateThumbnails(myLoadToken);

  }

  catch(error) {

    if(myLoadToken !== loadToken) return;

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
// DISPLAY MAIN PAGE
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
    Math.min(totalPages,Number(number) || 1)
  );

  $("pageNumber").value = currentPage;

  $("pdfStatus").hidden = false;
  $("pdfStatus").textContent =
    "पेज तैयार हो रहा है...";

  $("pdfError").hidden = true;

  try {

    const page = await pdfDocument.getPage(currentPage);

    if(token !== renderToken) return;

    const viewer = $("pdfViewer");

    const availableWidth = Math.max(
      260,
      Math.min(viewer.clientWidth-24,1100)
    );

    const originalViewport =
      page.getViewport({scale:1});

    const fitScale =
      availableWidth / originalViewport.width;

    baseWidth =
      originalViewport.width * fitScale;

    baseHeight =
      originalViewport.height * fitScale;

    const renderScale = Math.min(
      2,
      window.devicePixelRatio || 1
    );

    const viewport = page.getViewport({
      scale:fitScale * renderScale
    });

    const canvas = document.createElement("canvas");

    const context = canvas.getContext("2d",{
      alpha:false
    });

    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    canvas.style.width = baseWidth + "px";
    canvas.style.height = baseHeight + "px";

    const pageWrap = document.createElement("div");

    pageWrap.className = "pdf-page-wrap";

    pageWrap.style.width = baseWidth + "px";
    pageWrap.style.height = baseHeight + "px";

    pageWrap.append(canvas);

    $("pdfPages").replaceChildren(pageWrap);

    renderTask = page.render({
      canvasContext:context,
      viewport
    });

    await renderTask.promise;

    if(token !== renderToken) return;

    renderTask = null;

    updateZoom();

    $("pdfStatus").hidden = true;

    $("pdfViewer").scrollTop = 0;
    $("pdfViewer").scrollLeft = 0;

    $("prevPage").disabled =
      currentPage === 1;

    $("nextPage").disabled =
      currentPage === totalPages;

    updateActiveThumbnail();

  }

  catch(error) {

    if(error.name === "RenderingCancelledException") return;

    console.error("Page render error:",error);

    showPdfError(
      "पेज Render नहीं हो सका: " + error.message
    );

  }
}

// ======================================
// PAGE THUMBNAILS
// ======================================

async function generateThumbnails(myLoadToken) {

  if(!pdfDocument) return;

  const container = $("pageThumbnails");

  container.replaceChildren();

  for(let pageNumber=1;pageNumber<=totalPages;pageNumber++) {

    if(myLoadToken !== loadToken || !pdfDocument) return;

    try {

      const page = await pdfDocument.getPage(pageNumber);

      if(myLoadToken !== loadToken) return;

      const originalViewport =
        page.getViewport({scale:1});

      const thumbScale =
        76 / originalViewport.width;

      const viewport = page.getViewport({
        scale:thumbScale
      });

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

      if(myLoadToken !== loadToken) return;

      const button = document.createElement("button");

      button.type = "button";
      button.className = "page-thumb";
      button.dataset.page = pageNumber;

      button.setAttribute(
        "aria-label",
        "पेज " + pageNumber + " खोलें"
      );

      const label = document.createElement("span");

      label.textContent = "पेज " + pageNumber;

      button.append(canvas,label);

      button.addEventListener("click",() => {
        showPage(pageNumber);

        $("pdfViewer").scrollIntoView({
          behavior:"smooth",
          block:"start"
        });
      });

      container.append(button);

      if(pageNumber === currentPage) {
        button.classList.add("active");
      }

      // छोटे PDF के लिए ब्राउज़र को काम करने का मौका दें
      if(pageNumber % 5 === 0) {
        await new Promise(resolve => setTimeout(resolve,0));
      }

    }

    catch(error) {

      console.error(
        "Thumbnail error on page " + pageNumber,
        error
      );

    }
  }

  if(myLoadToken === loadToken) {
    updateActiveThumbnail();
  }
}

function updateActiveThumbnail() {

  const thumbs =
    document.querySelectorAll(".page-thumb");

  thumbs.forEach(button => {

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

  const wrap =
    $("pdfPages").firstElementChild;

  if(!wrap) return;

  wrap.style.width =
    (baseWidth * zoomLevel) + "px";

  wrap.style.height =
    (baseHeight * zoomLevel) + "px";

  const canvas = wrap.querySelector("canvas");

  if(!canvas) return;

  canvas.style.width =
    (baseWidth * zoomLevel) + "px";

  canvas.style.height =
    (baseHeight * zoomLevel) + "px";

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

// ======================================
// BUTTON EVENTS
// ======================================

$("backBtn").addEventListener(
  "click",
  backToCalendar
);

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

// PAGE NAVIGATION

$("prevPage").addEventListener("click",() => {
  showPage(currentPage-1);
});

$("nextPage").addEventListener("click",() => {
  showPage(currentPage+1);
});

$("pageNumber").addEventListener("change",() => {

  const number = Number($("pageNumber").value);

  showPage(
    Math.max(1,Math.min(totalPages,number))
  );

});

// ZOOM BUTTONS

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

// DESKTOP MOUSE WHEEL ZOOM

$("pdfViewer").addEventListener("wheel",event => {

  if(!pdfDocument || event.ctrlKey) return;

  event.preventDefault();

  changeZoom(
    event.deltaY < 0 ? 0.15 : -0.15
  );

},{passive:false});

// ======================================
// MOBILE PINCH ZOOM
// ======================================

const pointers = new Map();

$("pdfViewer").addEventListener("pointerdown",event => {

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

$("pdfViewer").addEventListener("pointermove",event => {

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
      Math.min(
        8,
        pinchStartZoom * distance / pinchDistance
      )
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

$("pdfViewer").addEventListener(
  "pointerup",
  releasePointer
);

$("pdfViewer").addEventListener(
  "pointercancel",
  releasePointer
);

// ======================================
// INITIALIZE
// ======================================

renderCalendar();

console.log("Mukt Sanvad Mobile Archive Reader Ready");
