const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const { PDFDocument, degrees, rgb } = require("pdf-lib");
const fs = require("fs");
const path = require("path");

let openedPdf = null;

function createWindow() {
  app.commandLine.appendSwitch("disable-gpu");
  app.commandLine.appendSwitch("disk-cache-dir", path.join(app.getPath("temp"), "noor-pdf-cache"));
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: "adam PDF",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.maximize();
  win.loadFile(path.join(__dirname, "src", "index.html"));
  const initialPath = process.argv.find(
    (argument) => typeof argument === "string" && argument.toLowerCase().endsWith(".pdf")
  );
  if (initialPath) {
    win.webContents.once("did-finish-load", () => {
      setTimeout(() => {
        win.webContents.send("open-initial-pdf", initialPath);
      }, 150);
    });
  }
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

ipcMain.handle("open-pdf", async () => {
  try {
    const result = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [{ name: "PDF", extensions: ["pdf"] }],
      title: "اختر ملف PDF"
    });
    if (result.canceled) return null;

    const filePath = result.filePaths[0];
    const bytes = fs.readFileSync(filePath);
    const document = await PDFDocument.load(bytes);
    const pageCount = document.getPageCount();
    openedPdf = {
      name: path.basename(filePath),
      bytes
    };
    return {
      name: openedPdf.name,
      pageCount,
      data: bytes.toString("base64"),
      path: filePath
    };
  } catch (error) {
    return {
      error: `تعذر قراءة ملف PDF: ${error && error.message ? error.message : "الملف غير صالح أو محمي"}`
    };
  }
});

ipcMain.handle("open-pdf-path", async (_event, filePath) => {
  if (!filePath || !filePath.toLowerCase().endsWith(".pdf")) {
    return { error: "اسحب ملف PDF بامتداد pdf فقط." };
  }
  try {
    const bytes = fs.readFileSync(filePath);
    const document = await PDFDocument.load(bytes);
    openedPdf = { name: path.basename(filePath), bytes };
    return {
      name: openedPdf.name,
      pageCount: document.getPageCount(),
      data: bytes.toString("base64"),
      path: filePath
    };
  } catch (error) {
    return {
      error: `تعذر قراءة ملف PDF: ${error && error.message ? error.message : "الملف غير صالح أو محمي"}`
    };
  }
});

ipcMain.handle("open-image", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openFile"],
    filters: [{
      name: "الصور",
      extensions: ["png", "jpg", "jpeg"]
    }]
  });
  if (result.canceled) return null;

  const filePath = result.filePaths[0];
  return {
    name: path.basename(filePath),
    data: fs.readFileSync(filePath).toString("base64")
  };
});

ipcMain.handle("merge-pdfs", async () => {
  try {
    const result = await dialog.showOpenDialog({
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "PDF", extensions: ["pdf"] }],
      title: "اختر ملفات PDF لدمجها"
    });
    if (result.canceled) return null;

    const output = await PDFDocument.create();
    for (const filePath of result.filePaths) {
      const source = await PDFDocument.load(fs.readFileSync(filePath));
      const pages = await output.copyPages(source, source.getPageIndices());
      pages.forEach((page) => output.addPage(page));
    }
    return Buffer.from(await output.save()).toString("base64");
  } catch {
    return { error: "تعذر دمج الملفات. تأكد من أنها ليست محمية بكلمة مرور." };
  }
});

async function addTextAnnotations(output, page, originalIndex, annotations) {
  const matching = annotations.filter(
    (annotation) => annotation.originalIndex === originalIndex
  );

  for (const annotation of matching) {
    const png = await output.embedPng(Buffer.from(annotation.data, "base64"));
    const height = annotation.heightPoints;
    const width = height * (annotation.pixelWidth / annotation.pixelHeight);
    const x = (page.getWidth() * annotation.xPercent) / 100;
    const y = page.getHeight() -
      (page.getHeight() * annotation.yPercent) / 100 -
      height;

    page.drawImage(png, {
      x: Math.max(0, Math.min(page.getWidth() - width, x)),
      y: Math.max(0, Math.min(page.getHeight() - height, y)),
      width,
      height
    });
  }
}

async function addEditAnnotations(output, page, originalIndex, annotations) {
  const matching = annotations.filter(
    (annotation) => annotation.originalIndex === originalIndex
  );

  for (const annotation of matching) {
    const x = (page.getWidth() * annotation.xPercent) / 100;
    const yTop = (page.getHeight() * annotation.yPercent) / 100;
    const width = (page.getWidth() * annotation.widthPercent) / 100;
    const height = (page.getHeight() * annotation.heightPercent) / 100;
    const y = page.getHeight() - yTop - height;

    if (annotation.type === "highlight") {
      page.drawRectangle({
        x,
        y,
        width,
        height,
        color: rgb(1, 0.82, 0),
        opacity: 0.35
      });
    } else if (annotation.type === "redact" || annotation.type === "rectangle") {
      page.drawRectangle({
        x,
        y,
        width,
        height,
        color: annotation.type === "redact" ? rgb(0, 0, 0) : rgb(0.2, 0.45, 0.85),
        opacity: annotation.type === "redact" ? 1 : 0,
        borderWidth: annotation.type === "rectangle" ? 2 : 0,
        borderColor: annotation.type === "rectangle" ? rgb(0.2, 0.45, 0.85) : undefined
      });
    } else if (annotation.type === "line") {
      page.drawLine({
        start: { x, y: y + height },
        end: { x: x + width, y },
        thickness: 2,
        color: rgb(0.9, 0.2, 0.2)
      });
    } else if (annotation.type === "image") {
      const bytes = Buffer.from(annotation.data, "base64");
      let image;
      if ((annotation.name || "").toLowerCase().match(/\.jpe?g$/)) {
        image = await output.embedJpg(bytes);
      } else {
        image = await output.embedPng(bytes);
      }
      page.drawImage(image, { x, y, width, height });
    }
  }
}

ipcMain.handle("edit-pdf", async (_event, operation) => {
  if (!openedPdf) throw new Error("لا يوجد ملف مفتوح");

  const source = await PDFDocument.load(openedPdf.bytes);
  const output = await PDFDocument.create();

  if (operation.type === "extract") {
    const [page] = await output.copyPages(source, [operation.selected]);
    const baseRotation = page.getRotation().angle;
    page.setRotation(degrees((baseRotation + operation.rotation) % 360));
    await addTextAnnotations(output, page, operation.selected, operation.textAnnotations || []);
    await addEditAnnotations(output, page, operation.selected, operation.editAnnotations || []);
    output.addPage(page);
  } else {
    for (const item of operation.pages) {
      const [page] = await output.copyPages(source, [item.originalIndex]);
      const baseRotation = page.getRotation().angle;
      page.setRotation(degrees((baseRotation + item.rotation) % 360));
      await addTextAnnotations(output, page, item.originalIndex, operation.textAnnotations || []);
      await addEditAnnotations(output, page, item.originalIndex, operation.editAnnotations || []);
      output.addPage(page);
    }
  }

  return Buffer.from(await output.save()).toString("base64");
});

ipcMain.handle("save-pdf", async (_event, base64, suggestedName, sourcePath) => {
  let defaultPath = suggestedName || "document.pdf";
  if (sourcePath) {
    const sourceDirectory = path.dirname(sourcePath);
    const sourceExtension = path.extname(suggestedName || sourcePath) || ".pdf";
    const sourceBaseName = path.basename(
      suggestedName || sourcePath,
      sourceExtension
    );
    defaultPath = path.join(sourceDirectory, `${sourceBaseName}${sourceExtension}`);
  }

  const result = await dialog.showSaveDialog({
    defaultPath,
    filters: [{ name: "PDF", extensions: ["pdf"] }]
  });
  if (result.canceled) return { canceled: true };

  if (
    sourcePath &&
    path.resolve(result.filePath).toLowerCase() === path.resolve(sourcePath).toLowerCase()
  ) {
    return {
      error: "لا يمكن استبدال الملف الأصلي. اختر اسمًا آخر للنسخة المعدلة."
    };
  }

  fs.writeFileSync(result.filePath, Buffer.from(base64, "base64"));
  return { saved: true, path: result.filePath };
});
