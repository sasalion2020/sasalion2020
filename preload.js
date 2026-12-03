const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  openPdf: () => ipcRenderer.invoke("open-pdf"),
  openPdfPath: (filePath) => ipcRenderer.invoke("open-pdf-path", filePath),
  onInitialPdf: (callback) =>
    ipcRenderer.on("open-initial-pdf", (_event, filePath) => callback(filePath)),
  openDroppedPdf: (file) => ipcRenderer.invoke(
    "open-pdf-path",
    webUtils.getPathForFile(file)
  ),
  openImage: () => ipcRenderer.invoke("open-image"),
  mergePdfs: () => ipcRenderer.invoke("merge-pdfs"),
  editPdf: (operation) => ipcRenderer.invoke("edit-pdf", operation),
  savePdf: (base64, suggestedName, sourcePath) =>
    ipcRenderer.invoke("save-pdf", base64, suggestedName, sourcePath)
});
