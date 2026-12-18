import { useLanguage } from "../context/patientLanguage";
import { getReport } from "../services/reportDownload";
import React, { useEffect, useRef, useState } from "react";
import { Download, Minus, Plus, X } from "lucide-react";

export default function ReportViewer({ visit, patient, onClose }) {
  const { t } = useLanguage();
  const dialog = useRef(null);
  const canvas = useRef(null);
  const [record] = useState({ visit, patient });
  const [download, setDownload] = useState(null);
  const [zoom, setZoom] = useState(() => window.matchMedia("(max-width: 600px)").matches ? 115 : 100);
  const [status, setStatus] = useState("Preparing report…");

  useEffect(() => {
    const scroller = canvas.current.parentElement;
    scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2;
  }, [zoom, status]);

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    const controller = new AbortController();
    let disposed = false;
    let file;
    let task;
    async function open() {
      const { bytes, name } = await getReport(record.visit, record.patient, controller.signal);
      if (disposed) return;
      file = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setDownload({ url: file, name });
      const [viewer, worker] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
      ]);
      if (disposed) return;
      viewer.GlobalWorkerOptions.workerSrc = worker.default;
      task = viewer.getDocument({ data: bytes, useSystemFonts: true });
      const page = await (await task.promise).getPage(1);
      if (disposed) return;
      const viewport = page.getViewport({ scale: 3 });
      const target = canvas.current;
      target.width = viewport.width;
      target.height = viewport.height;
      await page.render({ canvas: target, viewport }).promise;
      if (!disposed) setStatus("");
    }
    open().catch(() => {
      if (!disposed) setStatus(file ? "Preview unavailable. Download the PDF to read it." : "Could not create the report. Close and try again.");
    });
    return () => {
      disposed = true;
      controller.abort();
      modal.close();
      task?.destroy();
      if (file) URL.revokeObjectURL(file);
    };
  }, [record]);

  return (
    <dialog ref={dialog} aria-label={t("Vitals report")} onCancel={onClose}
      onClick={event => { if (event.target === dialog.current) onClose(); }}
      className="m-auto w-[96vw] max-w-5xl rounded-2xl bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm dark:bg-slate-900 dark:text-white">
      <div className="flex flex-col h-[90dvh]">
        <header className="flex flex-wrap gap-2 items-center px-4 py-3 border-b border-slate-300 dark:border-slate-700">
          <h2 className="mr-auto font-semibold">{t("Vitals report")}</h2>
          <div className="flex items-center text-xs tabular-nums max-sm:order-last max-sm:w-full max-sm:justify-center">
            <button aria-label={t("Zoom out")} className="p-3 disabled:opacity-40" disabled={zoom <= 75} onClick={() => setZoom(Math.max(75, Math.floor((zoom - 1) / 25) * 25))}><Minus size={16} /></button>
            <button className="w-14" title={t("Fit to width")} onClick={() => setZoom(100)}>{zoom}%</button>
            <button aria-label={t("Zoom in")} className="p-3 disabled:opacity-40" disabled={zoom >= 250} onClick={() => setZoom(Math.min(250, Math.ceil((zoom + 1) / 25) * 25))}><Plus size={16} /></button>
          </div>
          {download && <a href={download.url} download={download.name} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"><Download size={16} />{t("Download PDF")}</a>}
          <button aria-label={t("Close report")} onClick={onClose} className="p-2"><X size={20} /></button>
        </header>
        <div className="flex-1 overflow-auto overscroll-contain bg-slate-200 dark:bg-slate-800 p-2 sm:p-6">
          {status && <p role="status" className="text-sm text-center py-8">{t(status)}</p>}
          <canvas ref={canvas} hidden={!!status} aria-label={t("One-page vitals report. Download the PDF for selectable text.")}
            className="mx-auto max-w-none bg-white" style={{ width: "min(" + zoom + "%, " + zoom * 7.5 + "px)" }} />
        </div>
      </div>
    </dialog>
  );
}
