import * as pdfjsLib from "../node_modules/pdfjs-dist/legacy/build/pdf.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "../node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs";

const elements = {
  open: document.querySelector("#openButton"),
  emptyOpen: document.querySelector("#emptyOpenButton"),
  preview: document.querySelector("#previewButton"),
  zoomIn: document.querySelector("#zoomInButton"),
  zoomOut: document.querySelector("#zoomOutButton"),
  toggleText: document.querySelector("#toggleTextButton"),
  image: document.querySelector("#imageButton"),
  highlight: document.querySelector("#highlightButton"),
  shape: document.querySelector("#shapeButton"),
  redact: document.querySelector("#redactButton"),
  merge: document.querySelector("#mergeButton"),
  textPanel: document.querySelector("#textPanel"),
  textContent: document.querySelector("#textContent"),
  textSize: document.querySelector("#textSize"),
  textColor: document.querySelector("#textColor"),
  textX: document.querySelector("#textX"),
  textY: document.querySelector("#textY"),
  addText: document.querySelector("#addTextButton"),
  editPanel: document.querySelector("#editPanel"),
  editPanelTitle: document.querySelector("#editPanelTitle"),
  editShapeType: document.querySelector("#editShapeType"),
  editX: document.querySelector("#editX"),
  editY: document.querySelector("#editY"),
  editWidth: document.querySelector("#editWidth"),
  editHeight: document.querySelector("#editHeight"),
  addEdit: document.querySelector("#addEditButton"),
  workspace: document.querySelector("#workspace"),
  pagePreview: document.querySelector("#pagePreview"),
  pdfCanvas: document.querySelector("#pdfCanvas"),
  rotateLeft: document.querySelector("#rotateLeftButton"),
  rotateRight: document.querySelector("#rotateRightButton"),
  moveUp: document.querySelector("#moveUpButton"),
  moveDown: document.querySelector("#moveDownButton"),
  delete: document.querySelector("#deleteButton"),
  extract: document.querySelector("#extractButton"),
  save: document.querySelector("#saveButton"),
  pages: document.querySelector("#pages"),
  empty: document.querySelector("#emptyState"),
  title: document.querySelector("#documentTitle"),
  meta: document.querySelector("#documentMeta"),
  status: document.querySelector("#status")
};

let documentName = "";
let pdfDataUrl = "";
let pdfBytes = null;
let previewFileUrl = "";
let sourcePdfPath = "";
let pageState = [];
let selectedPage = null;
let textAnnotations = [];
let editAnnotations = [];
let activeEditMode = "";
let zoomLevel = 1;
let pdfDocumentPromise = null;

window.addEventListener("error", (event) => {
  if (elements.status) {
    elements.status.textContent = `خطأ في واجهة التطبيق: ${event.message || "غير معروف"}`;
  }
});

function setEnabled(enabled) {
  [
    elements.preview,
    elements.zoomIn,
    elements.zoomOut,
    elements.toggleText,
    elements.image,
    elements.highlight,
    elements.shape,
    elements.redact,
    elements.rotateLeft,
    elements.rotateRight,
    elements.moveUp,
    elements.moveDown,
    elements.delete,
    elements.extract,
    elements.save
  ].forEach((button) => {
    button.disabled = !enabled;
  });
}

function activateRibbonTab(tabName) {
  document.querySelectorAll(".tab[data-tab]").forEach((tab) => {
    const active = tab.dataset.tab === tabName;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".ribbon-tools [data-tools]").forEach((button) => {
    button.hidden = !button.dataset.tools.split(/\s+/).includes(tabName);
  });
}

function getPdfDocument() {
  if (!pdfDocumentPromise && pdfBytes) {
    pdfDocumentPromise = pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
  }
  return pdfDocumentPromise;
}

function renderPages() {
  elements.pages.replaceChildren();

  pageState.forEach((page, position) => {
    const card = document.createElement("article");
    card.className = "page-card";
    card.classList.toggle("selected", position === selectedPage);

    const thumbnail = document.createElement("canvas");
    thumbnail.className = "page-thumbnail";
    thumbnail.dataset.rendered = "false";
    thumbnail.setAttribute("aria-label", `معاينة الصفحة ${position + 1}`);
    renderThumbnail(page.originalIndex + 1, page.rotation, thumbnail);

    const label = document.createElement("figcaption");
    label.textContent = `الصفحة ${position + 1}`;

    card.append(thumbnail, label);
    card.addEventListener("click", () => {
      selectedPage = position;
      renderPages();
      updatePagePreview();
      elements.status.textContent = `تم اختيار الصفحة ${position + 1}`;
    });
    elements.pages.append(card);
  });
}

async function renderThumbnail(pageNumber, rotation, canvas) {
  try {
    const pdf = await getPdfDocument();
    if (!pdf) return;
    const page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1, rotation });
    const viewport = page.getViewport({
      scale: Math.min(112 / baseViewport.width, 150 / baseViewport.height),
      rotation
    });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({
      canvasContext: canvas.getContext("2d"),
      viewport
    }).promise;
    canvas.dataset.rendered = "true";
  } catch (error) {
    elements.status.textContent =
      `تعذر إنشاء معاينة الصفحة ${pageNumber}: ${error.message || "خطأ غير معروف"}`;
  }
}

async function updatePagePreview() {
  if (selectedPage == null || !pdfDataUrl) return;
  const pageNumber = pageState[selectedPage].originalIndex + 1;
  try {
    if (!pdfBytes) return;
    const pdf = await getPdfDocument();
    if (!pdf) return;
    const page = await pdf.getPage(pageNumber);
    const rotation = pageState[selectedPage].rotation;
    const baseViewport = page.getViewport({ scale: 1, rotation });
    const availableWidth = Math.max(320, elements.pagePreview.clientWidth - 36);
    const availableHeight = Math.max(320, elements.pagePreview.clientHeight - 48);
    const fitScale = Math.min(
      availableWidth / baseViewport.width,
      availableHeight / baseViewport.height
    );
    const scale = fitScale * zoomLevel;
    const viewport = page.getViewport({ scale, rotation });
    const canvas = elements.pdfCanvas;
    const context = canvas.getContext("2d");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: context, viewport }).promise;
    elements.status.textContent = `تم عرض الصفحة ${pageNumber}`;
  } catch (error) {
    elements.status.textContent = `تعذر عرض الصفحة: ${error.message || "خطأ غير معروف"}`;
  }
}

function loadOpenedPdf(opened) {
  if (!opened || opened.error) {
    sourcePdfPath = "";
    elements.status.textContent = opened?.error || "تعذر فتح الملف";
    elements.empty.hidden = false;
    elements.empty.style.display = "";
    elements.workspace.hidden = true;
    elements.workspace.style.display = "none";
    return;
  }

  documentName = opened.name;
  sourcePdfPath = opened.path || "";
  pdfDocumentPromise = null;
  zoomLevel = 1;
  pdfDataUrl = `data:application/pdf;base64,${opened.data}`;
  pdfBytes = Uint8Array.from(atob(opened.data), (char) => char.charCodeAt(0));
  previewFileUrl = opened.path
    ? `file:///` + opened.path.replace(/\\/g, "/")
    : "";
  pageState = Array.from({ length: opened.pageCount }, (_, originalIndex) => ({
    originalIndex,
    rotation: 0
  }));
  selectedPage = opened.pageCount ? 0 : null;
  textAnnotations = [];
  editAnnotations = [];
  elements.textPanel.hidden = true;
  elements.editPanel.hidden = true;
  elements.title.textContent = documentName;
  elements.meta.textContent = `${opened.pageCount} صفحة`;
  elements.meta.hidden = false;
  elements.status.textContent = "تم فتح الملف";
  elements.empty.hidden = true;
  elements.empty.style.display = "none";
  elements.workspace.hidden = false;
  elements.workspace.style.display = "grid";
  setEnabled(opened.pageCount > 0);
  renderPages();
  updatePagePreview();
}

async function openPdf() {
  try {
    if (!window.desktop || typeof window.desktop.openPdf !== "function") {
      elements.status.textContent = "تعذر الاتصال بمحدد الملفات. أعد تشغيل التطبيق.";
      return;
    }
    const file = await window.desktop.openPdf();
    if (!file) {
      elements.status.textContent = "لم يتم اختيار ملف";
      return;
    }
    loadOpenedPdf(file);
  } catch (error) {
    console.error(error);
    elements.status.textContent = `تعذر فتح الملف: ${error.message || "خطأ غير معروف"}`;
  }
}

async function savePdf(extractOnly = false) {
  if (selectedPage == null) return;

  let base64;
  try {
    if (extractOnly) {
      base64 = await window.desktop.editPdf({
        type: "extract",
        selected: pageState[selectedPage].originalIndex,
        rotation: pageState[selectedPage].rotation,
        textAnnotations,
        editAnnotations
      });
    } else {
      base64 = await window.desktop.editPdf({
        type: "edit",
        pages: pageState,
        textAnnotations,
        editAnnotations
      });
    }

    const baseName = documentName.replace(/\.pdf$/i, "") || "document";
    const suffix = extractOnly ? "-صفحة" : "-معدل";
    const saved = await window.desktop.savePdf(
      base64,
      `${baseName}${suffix}.pdf`,
      sourcePdfPath
    );
    if (saved?.error) {
      elements.status.textContent = saved.error;
    } else if (saved?.canceled) {
      elements.status.textContent = "لم يتم الحفظ";
    } else if (saved?.saved) {
      elements.status.textContent = "تم حفظ النسخة المعدلة";
    } else {
      elements.status.textContent = "تم حفظ النسخة المعدلة";
    }
  } catch (error) {
    console.error(error);
    elements.status.textContent = "تعذر حفظ الملف";
  }
}

function rotate(rotation) {
  if (selectedPage == null) return;
  pageState[selectedPage].rotation =
    (pageState[selectedPage].rotation + rotation + 360) % 360;
  renderPages();
  updatePagePreview();
  elements.status.textContent = "تمت إضافة التدوير — احفظ النسخة لتطبيقه";
}

function moveSelected(delta) {
  if (selectedPage == null) return;
  const target = selectedPage + delta;
  if (target < 0 || target >= pageState.length) return;

  [pageState[selectedPage], pageState[target]] =
    [pageState[target], pageState[selectedPage]];
  selectedPage = target;
  renderPages();
  elements.status.textContent = "تم تغيير ترتيب الصفحة";
}

function createTextPng(text, size, color) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  context.font = `700 ${size}px "Segoe UI", Tahoma, Arial`;
  context.direction = "rtl";
  context.textAlign = "right";
  context.textBaseline = "middle";

  const metrics = context.measureText(text);
  const padding = Math.ceil(size * 0.35);
  canvas.width = Math.ceil(metrics.width + padding * 2);
  canvas.height = Math.ceil(size * 1.6);

  context.font = `700 ${size}px "Segoe UI", Tahoma, Arial`;
  context.direction = "rtl";
  context.textAlign = "right";
  context.textBaseline = "middle";
  context.fillStyle = color;
  context.fillText(text, canvas.width - padding, canvas.height / 2);

  return {
    data: canvas.toDataURL("image/png").split(",")[1],
    width: canvas.width,
    height: canvas.height
  };
}

function addTextAnnotation() {
  if (selectedPage == null) return;

  const text = elements.textContent.value.trim();
  if (!text) {
    elements.status.textContent = "اكتب النص قبل الإضافة";
    return;
  }

  const size = Math.max(8, Math.min(72, Number(elements.textSize.value) || 24));
  const image = createTextPng(text, size, elements.textColor.value);
  textAnnotations.push({
    originalIndex: pageState[selectedPage].originalIndex,
    data: image.data,
    xPercent: Math.max(0, Math.min(100, Number(elements.textX.value) || 0)),
    yPercent: Math.max(0, Math.min(100, Number(elements.textY.value) || 0)),
    heightPoints: size * 1.35,
    pixelWidth: image.width,
    pixelHeight: image.height
  });
  elements.status.textContent = `تمت إضافة النص إلى الصفحة ${selectedPage + 1}`;
}

function deleteSelected() {
  if (selectedPage == null) return;
  pageState.splice(selectedPage, 1);
  selectedPage = pageState.length
    ? Math.min(selectedPage, pageState.length - 1)
    : null;

  elements.meta.textContent = `${pageState.length} صفحة`;
  setEnabled(pageState.length > 0);
  if (!pageState.length) {
    elements.workspace.hidden = true;
    elements.empty.hidden = false;
  }
  renderPages();
  elements.status.textContent = "تم حذف الصفحة";
}

function openEditPanel(mode) {
  if (selectedPage == null) return;
  activeEditMode = mode;
  elements.textPanel.hidden = true;
  elements.editPanel.hidden = false;

  const titles = {
    highlight: "تظليل النص أو المنطقة",
    shape: "إضافة مربع أو خط",
    redact: "حجب معلومات بمستطيل",
    image: "إضافة صورة أو ختم"
  };
  elements.editPanelTitle.textContent = titles[mode] || "إضافة تعديل";
}

function addEditAnnotation() {
  if (selectedPage == null) return;
  editAnnotations.push({
    type: activeEditMode === "shape"
      ? elements.editShapeType.value
      : activeEditMode,
    originalIndex: pageState[selectedPage].originalIndex,
    xPercent: Math.max(0, Math.min(100, Number(elements.editX.value) || 0)),
    yPercent: Math.max(0, Math.min(100, Number(elements.editY.value) || 0)),
    widthPercent: Math.max(5, Math.min(100, Number(elements.editWidth.value) || 30)),
    heightPercent: Math.max(5, Math.min(100, Number(elements.editHeight.value) || 10))
  });
  elements.status.textContent = `تمت إضافة التعديل إلى الصفحة ${selectedPage + 1}`;
}

async function addImage() {
  if (selectedPage == null) return;
  const image = await window.desktop.openImage();
  if (!image) return;

  editAnnotations.push({
    type: "image",
    originalIndex: pageState[selectedPage].originalIndex,
    data: image.data,
    name: image.name,
    xPercent: Math.max(0, Math.min(100, Number(elements.editX.value) || 10)),
    yPercent: Math.max(0, Math.min(100, Number(elements.editY.value) || 10)),
    widthPercent: Math.max(5, Math.min(100, Number(elements.editWidth.value) || 30)),
    heightPercent: Math.max(5, Math.min(100, Number(elements.editHeight.value) || 20))
  });
  elements.status.textContent = `تمت إضافة الصورة إلى الصفحة ${selectedPage + 1}`;
}

async function mergePdfs() {
  const result = await window.desktop.mergePdfs();
  if (!result) return;
  if (result.error) {
    elements.status.textContent = result.error;
    return;
  }
  const base64 = typeof result === "string" ? result : result.data;
  if (!base64) return;
  await window.desktop.savePdf(base64, "ملفات-مدمجة.pdf");
  elements.status.textContent = "تم دمج وحفظ ملفات PDF";
}

function previewSelected() {
  if (selectedPage == null) return;
  updatePagePreview();
  elements.status.textContent = `معاينة الصفحة ${selectedPage + 1}`;
}

elements.open.addEventListener("click", openPdf);
elements.emptyOpen.addEventListener("click", openPdf);
elements.preview.addEventListener("click", previewSelected);
elements.zoomIn.addEventListener("click", () => {
  zoomLevel = Math.min(3, zoomLevel + 0.2);
  updatePagePreview();
});
elements.zoomOut.addEventListener("click", () => {
  zoomLevel = Math.max(0.4, zoomLevel - 0.2);
  updatePagePreview();
});
document.querySelectorAll(".tab[data-tab]").forEach((tab) => {
  tab.addEventListener("click", () => activateRibbonTab(tab.dataset.tab));
});
elements.toggleText.addEventListener("click", () => {
  elements.textPanel.hidden = !elements.textPanel.hidden;
  elements.editPanel.hidden = true;
});
elements.addText.addEventListener("click", addTextAnnotation);
elements.highlight.addEventListener("click", () => openEditPanel("highlight"));
elements.shape.addEventListener("click", () => openEditPanel("shape"));
elements.redact.addEventListener("click", () => openEditPanel("redact"));
elements.image.addEventListener("click", addImage);
elements.addEdit.addEventListener("click", () => {
  if (activeEditMode === "image") addImage();
  else addEditAnnotation();
});
elements.merge.addEventListener("click", mergePdfs);
elements.rotateLeft.addEventListener("click", () => rotate(-90));
elements.rotateRight.addEventListener("click", () => rotate(90));
elements.moveUp.addEventListener("click", () => moveSelected(-1));
elements.moveDown.addEventListener("click", () => moveSelected(1));
elements.delete.addEventListener("click", deleteSelected);
elements.extract.addEventListener("click", () => savePdf(true));
elements.save.addEventListener("click", () => savePdf(false));
activateRibbonTab("home");

window.desktop.onInitialPdf(async (filePath) => {
  const opened = await window.desktop.openPdfPath(filePath);
  loadOpenedPdf(opened);
});

document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", async (event) => {
  event.preventDefault();
  const file = event.dataTransfer && event.dataTransfer.files
    ? event.dataTransfer.files[0]
    : null;
  if (!file) return;

  const opened = await window.desktop.openDroppedPdf(file);
  if (!opened) return;
  loadOpenedPdf(opened);
});
