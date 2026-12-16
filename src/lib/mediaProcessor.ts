import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { transcribeWithBluefoxWhisper } from "./mediaExtractor";

// Atur worker PDF.js legacy agar kompatibel di semua browser mobile/desktop tanpa gagal load CDN
if (typeof window !== "undefined") {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface PreparedFramePayload {
  second?: number;
  page?: number;
  file_name: string;
  mime_type: "image/jpeg";
  size_kb: number;
  base64: string;
}

export interface VideoProcessResult {
  media_type: "video";
  frames: PreparedFramePayload[];
  transcript: string;
}

export interface PdfProcessResult {
  media_type: "pdf";
  pdf_name: string;
  pdf_text: string;
  total_pages: number;
  frames: PreparedFramePayload[];
}

const TARGET_MAX_BYTES = 195 * 1024; // Batas aman di bawah 200 KB

/**
 * Mengompres canvas ke format image/jpeg dengan ukuran pasti di bawah 200 KB.
 */
export async function compressCanvasToJpgUnder200KB(
  sourceCanvas: HTMLCanvasElement,
  maxBytes = TARGET_MAX_BYTES
): Promise<{ dataUrl: string; sizeBytes: number }> {
  let scale = 1;
  const maxInitialSide = 1024;

  if (sourceCanvas.width > maxInitialSide || sourceCanvas.height > maxInitialSide) {
    scale = Math.min(maxInitialSide / sourceCanvas.width, maxInitialSide / sourceCanvas.height);
  }

  const workingCanvas = document.createElement("canvas");
  const ctx = workingCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Gagal membuat konteks 2D canvas untuk kompresi JPG.");
  }

  while (scale >= 0.25) {
    const targetW = Math.max(160, Math.round(sourceCanvas.width * scale));
    const targetH = Math.max(160, Math.round(sourceCanvas.height * scale));
    workingCanvas.width = targetW;
    workingCanvas.height = targetH;

    // Isi background putih agar halaman PDF atau gambar transparan tidak berubah jadi hitam saat jadi JPG
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);

    for (let quality = 0.82; quality >= 0.42; quality -= 0.08) {
      const dataUrl = workingCanvas.toDataURL("image/jpeg", Number(quality.toFixed(2)));
      const base64Part = dataUrl.split(",")[1] ?? "";
      const approxBytes = Math.ceil((base64Part.length * 3) / 4);

      if (approxBytes <= maxBytes) {
        return { dataUrl, sizeBytes: approxBytes };
      }
    }

    scale *= 0.78;
  }

  const fallbackUrl = workingCanvas.toDataURL("image/jpeg", 0.4);
  const fallbackBase64 = fallbackUrl.split(",")[1] ?? "";
  return {
    dataUrl: fallbackUrl,
    sizeBytes: Math.ceil((fallbackBase64.length * 3) / 4),
  };
}

/**
 * Mengompres file foto biasa menjadi JPG di bawah 200 KB.
 */
export async function compressImageFileToJpg(
  file: File,
  index = 0
): Promise<PreparedFramePayload> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Gagal memuat gambar: ${file.name}`));
      el.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D tidak tersedia.");
    }
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const { dataUrl, sizeBytes } = await compressCanvasToJpgUnder200KB(canvas);
    const cleanBaseName = file.name.replace(/\.[^.]+$/, "") || `image_${index + 1}`;

    return {
      file_name: `${cleanBaseName}.jpg`,
      mime_type: "image/jpeg",
      size_kb: Number((sizeBytes / 1024).toFixed(1)),
      base64: dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Mengambil tepat 2 frame pertama dari video (JPG < 200 KB), menghentikan ekstraksi frame,
 * lalu menunggu hasil transkrip dari Whisper.
 */
export async function processVideoForBluefox(params: {
  videoFile: File;
  whisperEndpoint?: string;
  whisperApiKey?: string;
  whisperModel?: string;
  onStatus?: (statusText: string, progressPercent?: number) => void;
}): Promise<VideoProcessResult> {
  const {
    videoFile,
    whisperEndpoint = "https://api.neosantara.xyz/v1/audio/transcriptions",
    whisperApiKey,
    whisperModel = "whisper-large-v3-turbo",
    onStatus,
  } = params;

  onStatus?.("Mengambil 2 frame awal video...", 15);

  const videoUrl = URL.createObjectURL(videoFile);
  const frames: PreparedFramePayload[] = [];

  try {
    const videoEl = document.createElement("video");
    videoEl.preload = "metadata";
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.src = videoUrl;

    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error("Gagal membaca metadata video."));
      };
      const cleanup = () => {
        videoEl.removeEventListener("loadedmetadata", onLoaded);
        videoEl.removeEventListener("error", onErr);
      };
      videoEl.addEventListener("loadedmetadata", onLoaded);
      videoEl.addEventListener("error", onErr);
    });

    const duration = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 2;
    const firstTimestamp = Math.min(0.2, duration * 0.05);
    const secondTimestamp = duration > 1.5 ? Math.min(2.5, duration * 0.35) : Math.min(duration * 0.5, 1.0);
    const targetTimestamps =
      Math.abs(secondTimestamp - firstTimestamp) >= 0.2
        ? [firstTimestamp, secondTimestamp]
        : [firstTimestamp];

    const canvas = document.createElement("canvas");
    canvas.width = videoEl.videoWidth || 720;
    canvas.height = videoEl.videoHeight || 1280;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D tidak tersedia untuk video.");
    }

    for (let i = 0; i < targetTimestamps.length; i++) {
      const seekTime = Number(targetTimestamps[i].toFixed(2));

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          cleanup();
          resolve();
        }, 4000);
        const onSeeked = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error(`Gagal memposisikan video pada detik ${seekTime}s.`));
        };
        const cleanup = () => {
          clearTimeout(timer);
          videoEl.removeEventListener("seeked", onSeeked);
          videoEl.removeEventListener("error", onError);
        };
        videoEl.addEventListener("seeked", onSeeked);
        videoEl.addEventListener("error", onError);
        videoEl.currentTime = seekTime;
      });

      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      const { dataUrl, sizeBytes } = await compressCanvasToJpgUnder200KB(canvas);

      frames.push({
        second: Math.round(seekTime),
        file_name: `video_frame_${String(i + 1).padStart(2, "0")}.jpg`,
        mime_type: "image/jpeg",
        size_kb: Number((sizeBytes / 1024).toFixed(1)),
        base64: dataUrl,
      });

      onStatus?.(
        `Frame ${frames.length} dari ${targetTimestamps.length} selesai (${(sizeBytes / 1024).toFixed(1)} KB)...`,
        i === 0 ? 35 : 55
      );

      // Selesai tepat di 2 frame pertama, sisa frame video tidak diproses
      if (frames.length >= 2) break;
    }

    // Lepas sumber video segera setelah 2 frame selesai
    videoEl.removeAttribute("src");
    videoEl.load();
  } finally {
    URL.revokeObjectURL(videoUrl);
  }

  onStatus?.("2 frame selesai. Menunggu transkrip audio dari Whisper...", 70);

  let transcript = "";
  const trimmedApiKey = (whisperApiKey || "").trim();

  if (trimmedApiKey) {
    try {
      const formData = new FormData();
      formData.append("file", videoFile, videoFile.name);
      formData.append("model", whisperModel);
      formData.append("response_format", "json");

      const res = await fetch(whisperEndpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trimmedApiKey}`,
        },
        body: formData,
      });

      if (res.ok) {
        const json = (await res.json()) as Record<string, unknown>;
        if (typeof json.text === "string") {
          transcript = json.text.trim();
        }
      } else {
        console.warn(`Whisper mengembalikan status ${res.status}, mencoba fallback Edge Function.`);
      }
    } catch (err) {
      console.warn("Gagal mengambil transkrip Whisper langsung, mencoba fallback Edge Function:", err);
    }
  }

  // Fallback otomatis lewat Edge Function mp3-transcriptions-bluefox jika API key client kosong atau endpoint langsung gagal
  if (!transcript) {
    try {
      const fallbackTx = await transcribeWithBluefoxWhisper(videoFile, videoFile.name);
      if (fallbackTx.status === "done" && fallbackTx.text) {
        transcript = fallbackTx.text.trim();
      }
    } catch (fallbackErr) {
      console.warn("Gagal mengambil transkrip Whisper fallback, melanjutkan dengan 2 frame:", fallbackErr);
    }
  }

  onStatus?.(
    transcript ? "2 frame JPG & transkrip Whisper siap." : "2 frame JPG video selesai diproses.",
    100
  );

  return {
    media_type: "video",
    frames,
    transcript,
  };
}

export interface PdfProgressStep {
  id: string;
  label: string;
  detail?: string;
  status: "PENDING" | "PROCESSING" | "DONE" | "SCAN";
}

/**
 * Mengambil teks utuh dari PDF dan merender maksimal 2 halaman pertama ke JPG (< 200 KB).
 */
export async function processPdfForBluefox(params: {
  pdfFile: File;
  maxPagesToExtractText?: number;
  onStatus?: (statusText: string, progressPercent?: number, steps?: PdfProgressStep[]) => void;
}): Promise<PdfProcessResult> {
  const { pdfFile, maxPagesToExtractText = 30, onStatus } = params;

  const initialSteps: PdfProgressStep[] = [
    { id: "extract-text", label: "Ekstrak Teks Dokumen", detail: "Membaca halaman PDF", status: "PROCESSING" },
    { id: "page-1", label: "Halaman 1 -> JPG", detail: "Menunggu", status: "PENDING" },
    { id: "page-2", label: "Halaman 2 -> JPG", detail: "Menunggu", status: "PENDING" },
  ];

  const emitSteps = (text: string, pct: number, steps: PdfProgressStep[]) => {
    onStatus?.(text, pct, steps.map((s) => ({ ...s })));
  };

  emitSteps("Membaca teks dokumen PDF...", 18, initialSteps);

  const arrayBuffer = await pdfFile.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    useSystemFonts: true,
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const textLimit = Math.min(totalPages, maxPagesToExtractText);
    const previewPageCount = Math.min(2, totalPages);

    const steps: PdfProgressStep[] = [
      { id: "extract-text", label: "Ekstrak Teks Dokumen", detail: `0 / ${textLimit} halaman`, status: "PROCESSING" },
      ...Array.from({ length: previewPageCount }, (_, idx) => ({
        id: `page-${idx + 1}`,
        label: `Halaman ${idx + 1} -> JPG (< 200 KB)`,
        detail: "Menunggu",
        status: "PENDING" as const,
      })),
    ];

    emitSteps("Membaca teks dokumen PDF...", 28, steps);

    const pageTextList: string[] = [];
    for (let pageNum = 1; pageNum <= textLimit; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageStrings = textContent.items
        .map((item) => ("str" in item && typeof item.str === "string" ? item.str : ""))
        .filter(Boolean);

      const combinedPageText = pageStrings.join(" ").replace(/\s+/g, " ").trim();
      if (combinedPageText) {
        pageTextList.push(`[Halaman ${pageNum}]\n${combinedPageText}`);
      }
    }

    const combinedText = pageTextList.join("\n\n");
    steps[0] = {
      ...steps[0],
      detail: combinedText.trim()
        ? `${totalPages} halaman terbaca`
        : `${totalPages} hal (PDF scan / gambar)`,
      status: combinedText.trim() ? "DONE" : "SCAN",
    };

    emitSteps("Mengonversi halaman awal PDF ke JPG...", 52, steps);

    const frames: PreparedFramePayload[] = [];

    for (let pageNum = 1; pageNum <= previewPageCount; pageNum++) {
      const stepIdx = pageNum;
      steps[stepIdx] = {
        ...steps[stepIdx],
        detail: "Merender canvas...",
        status: "PROCESSING",
      };
      emitSteps(`Mengonversi halaman ${pageNum} dari ${previewPageCount} ke JPG...`, pageNum === 1 ? 62 : 82, steps);

      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const maxBaseSide = Math.max(baseViewport.width, baseViewport.height, 1);
      const safeScale = Math.min(1.6, Math.max(0.75, 1280 / maxBaseSide));
      const viewport = page.getViewport({ scale: safeScale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      try {
        await page.render({
          canvas,
          viewport,
          background: "#FFFFFF",
        }).promise;
      } catch (renderErr) {
        console.warn(`Fallback canvasContext render halaman ${pageNum}:`, renderErr);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Canvas 2D tidak tersedia untuk PDF.");
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({
          canvas: null,
          canvasContext: ctx,
          viewport,
        }).promise;
      }

      const { dataUrl, sizeBytes } = await compressCanvasToJpgUnder200KB(canvas);
      const sizeKb = Number((sizeBytes / 1024).toFixed(1));

      frames.push({
        page: pageNum,
        file_name: `pdf_page_${String(pageNum).padStart(2, "0")}.jpg`,
        mime_type: "image/jpeg",
        size_kb: sizeKb,
        base64: dataUrl,
      });

      steps[stepIdx] = {
        ...steps[stepIdx],
        detail: `${sizeKb} KB (JPG)`,
        status: "DONE",
      };

      emitSteps(
        `Halaman ${pageNum} dari ${previewPageCount} selesai (${sizeKb} KB)`,
        pageNum === 1 ? 78 : 96,
        steps
      );
    }

    emitSteps("Konversi PDF ke JPG selesai.", 100, steps);

    return {
      media_type: "pdf",
      pdf_name: pdfFile.name,
      pdf_text: combinedText,
      total_pages: totalPages,
      frames,
    };
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      // Abaikan cleanup error
    }
  }
}

/**
 * Mengirim hasil pemrosesan foto, video, atau PDF ke Edge Function process-media.
 */
export async function sendMediaToProcessMedia(params: {
  edgeFunctionUrl: string;
  supabaseAnonKey: string;
  accessToken?: string;
  sessionId: string;
  userId?: string;
  sessionTitle?: string;
  userPrompt: string;
  model?: string;
  processed:
    | { media_type: "image"; frames: PreparedFramePayload[] }
    | VideoProcessResult
    | PdfProcessResult;
}) {
  const {
    edgeFunctionUrl,
    supabaseAnonKey,
    accessToken,
    sessionId,
    userId,
    sessionTitle,
    userPrompt,
    model,
    processed,
  } = params;

  const body: Record<string, unknown> = {
    session_id: sessionId,
    user_id: userId,
    session_title: sessionTitle,
    user_prompt: userPrompt,
    model,
    media_type: processed.media_type,
    frames: processed.frames,
  };

  if (processed.media_type === "video") {
    body.transcript = processed.transcript;
  } else if (processed.media_type === "pdf") {
    body.pdf_name = processed.pdf_name;
    body.pdf_text = processed.pdf_text;
  }

  const res = await fetch(edgeFunctionUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken || supabaseAnonKey}`,
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || `Gagal memproses media (${res.status})`);
  }

  return data;
}
