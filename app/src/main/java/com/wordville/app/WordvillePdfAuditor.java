package com.wordville.app;

import android.content.Context;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.util.Base64;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Renders user-selected local PDF pages via Android's built-in PdfRenderer and
 * runs offline on-device ML Kit Korean/Latin OCR on a dedicated worker thread.
 * Bitmaps are recycled immediately after each page to stay memory-safe across
 * large vocabulary PDFs.
 */
final class WordvillePdfAuditor {
 interface Listener {
  void onEvent(String jsMethod, String payloadJson);
 }

 private final Context appContext;
 private final Listener listener;
 private final ExecutorService worker = Executors.newSingleThreadExecutor();
 private final AtomicBoolean cancelled = new AtomicBoolean(false);
 private final AtomicBoolean closed = new AtomicBoolean(false);

 private ParcelFileDescriptor pfd;
 private PdfRenderer renderer;
 private TextRecognizer recognizer;
 private String currentName = "";
 private int currentPageCount = 0;

 WordvillePdfAuditor(Context context, Listener listener) {
  this.appContext = context.getApplicationContext();
  this.listener = listener;
 }

 void openPdf(Uri uri) {
  if (uri == null || closed.get()) return;
  cancelled.set(true);
  worker.execute(() -> {
   if (closed.get()) return;
   closeDocumentLocked();
   try {
    String displayName = queryDisplayName(uri);
    ParcelFileDescriptor opened = appContext.getContentResolver().openFileDescriptor(uri, "r");
    if (opened == null) throw new IllegalStateException("PDF 파일을 열 수 없습니다.");
    PdfRenderer pdf = new PdfRenderer(opened);
    pfd = opened;
    renderer = pdf;
    currentName = displayName;
    currentPageCount = pdf.getPageCount();
    JSONObject out = new JSONObject();
    out.put("name", currentName);
    out.put("pageCount", currentPageCount);
    out.put("error", "");
    listener.onEvent("onPdfSelected", out.toString());
   } catch (Exception ex) {
    closeDocumentLocked();
    emitError("onPdfSelected", ex.getMessage() == null ? "PDF를 읽지 못했습니다." : ex.getMessage());
   }
  });
 }

 void scanPages(int[] pages, int sessionId) {
  if (pages == null || pages.length == 0 || closed.get()) return;
  cancelled.set(false);
  worker.execute(() -> {
   if (closed.get()) return;
   if (renderer == null || currentPageCount < 1) {
    emitScanComplete(sessionId, false, 0, "먼저 PDF 파일을 선택해 주세요.");
    return;
   }
   int scanned = 0;
   try {
    if (recognizer == null) {
     recognizer = TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build());
    }
    for (int idx = 0; idx < pages.length; idx++) {
     if (cancelled.get() || closed.get()) {
      emitScanComplete(sessionId, true, scanned, "");
      return;
     }
     int pageNumber = pages[idx];
     if (pageNumber < 1 || pageNumber > currentPageCount) continue;
     JSONArray lines = ocrPageLocked(pageNumber);
     scanned++;
     JSONObject pagePayload = new JSONObject();
     pagePayload.put("sessionId", sessionId);
     pagePayload.put("page", pageNumber);
     pagePayload.put("index", idx + 1);
     pagePayload.put("total", pages.length);
     pagePayload.put("lines", lines);
     listener.onEvent("onPageResult", pagePayload.toString());
    }
    emitScanComplete(sessionId, cancelled.get(), scanned, "");
   } catch (Exception ex) {
    emitScanComplete(sessionId, cancelled.get(), scanned,
     ex.getMessage() == null ? "OCR 처리 중 오류가 발생했습니다." : ex.getMessage());
   }
  });
 }

 void renderPagePreview(int pageNumber, int requestId) {
  if (closed.get()) return;
  worker.execute(() -> {
   if (closed.get()) return;
   JSONObject out = new JSONObject();
   try {
    out.put("requestId", requestId);
    out.put("page", pageNumber);
    if (renderer == null || pageNumber < 1 || pageNumber > currentPageCount) {
     out.put("error", "선택된 PDF에서 해당 쪽을 찾을 수 없습니다.");
     listener.onEvent("onPreviewResult", out.toString());
     return;
    }
    Bitmap bitmap = renderBitmapLocked(pageNumber, 720, 1200);
    try {
     ByteArrayOutputStream baos = new ByteArrayOutputStream();
     bitmap.compress(Bitmap.CompressFormat.JPEG, 78, baos);
     String dataUrl = "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
     out.put("dataUrl", dataUrl);
     out.put("error", "");
    } finally {
     bitmap.recycle();
    }
    listener.onEvent("onPreviewResult", out.toString());
   } catch (Exception ex) {
    try {
     out.put("requestId", requestId);
     out.put("page", pageNumber);
     out.put("error", ex.getMessage() == null ? "미리보기 생성 실패" : ex.getMessage());
     listener.onEvent("onPreviewResult", out.toString());
    } catch (Exception ignored) {}
   }
  });
 }

 void cancel() {
  cancelled.set(true);
 }

 void close() {
  closed.set(true);
  cancelled.set(true);
  worker.execute(() -> {
   closeDocumentLocked();
   if (recognizer != null) {
    try { recognizer.close(); } catch (Exception ignored) {}
    recognizer = null;
   }
  });
  worker.shutdown();
 }

 private JSONArray ocrPageLocked(int pageNumber) throws Exception {
  Bitmap bitmap = renderBitmapLocked(pageNumber, 1500, 2300);
  int width = Math.max(1, bitmap.getWidth());
  int height = Math.max(1, bitmap.getHeight());
  Text result;
  try {
   InputImage image = InputImage.fromBitmap(bitmap, 0);
   result = Tasks.await(recognizer.process(image));
  } finally {
   bitmap.recycle();
  }
  JSONArray lines = new JSONArray();
  if (result == null) return lines;
  for (Text.TextBlock block : result.getTextBlocks()) {
   for (Text.Line line : block.getLines()) {
    String text = line.getText();
    if (text == null || text.trim().isEmpty()) continue;
    Rect box = line.getBoundingBox();
    JSONObject item = new JSONObject();
    item.put("t", text.trim());
    if (box != null) {
     item.put("x", round4((double) box.left / width));
     item.put("y", round4((double) box.top / height));
     item.put("w", round4((double) box.width() / width));
     item.put("h", round4((double) box.height() / height));
    } else {
     item.put("x", 0.0);
     item.put("y", 0.0);
     item.put("w", 0.0);
     item.put("h", 0.02);
    }
    lines.put(item);
   }
  }
  return lines;
 }

 private Bitmap renderBitmapLocked(int pageNumber, int maxWidth, int maxHeight) {
  try (PdfRenderer.Page page = renderer.openPage(pageNumber - 1)) {
   int srcW = Math.max(1, page.getWidth());
   int srcH = Math.max(1, page.getHeight());
   float scale = Math.min((float) maxWidth / srcW, (float) maxHeight / srcH);
   if (maxWidth >= 1200) {
    scale = Math.min(scale, 2.5f);
   }
   int targetW = Math.max(1, Math.round(srcW * scale));
   int targetH = Math.max(1, Math.round(srcH * scale));
   Bitmap bitmap = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888);
   Canvas canvas = new Canvas(bitmap);
   canvas.drawColor(Color.WHITE);
   page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
   return bitmap;
  }
 }

 private String queryDisplayName(Uri uri) {
  try (Cursor cursor = appContext.getContentResolver().query(
    uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
   if (cursor != null && cursor.moveToFirst()) {
    int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
    if (idx >= 0) {
     String name = cursor.getString(idx);
     if (name != null && !name.trim().isEmpty()) return name.trim();
    }
   }
  } catch (Exception ignored) {}
  return "선택한 PDF";
 }

 private void closeDocumentLocked() {
  if (renderer != null) {
   try { renderer.close(); } catch (Exception ignored) {}
   renderer = null;
  }
  if (pfd != null) {
   try { pfd.close(); } catch (Exception ignored) {}
   pfd = null;
  }
  currentName = "";
  currentPageCount = 0;
 }

 private void emitScanComplete(int sessionId, boolean wasCancelled, int scannedCount, String error) {
  try {
   JSONObject out = new JSONObject();
   out.put("sessionId", sessionId);
   out.put("cancelled", wasCancelled);
   out.put("scannedCount", scannedCount);
   out.put("error", error == null ? "" : error);
   listener.onEvent("onScanComplete", out.toString());
  } catch (Exception ignored) {}
 }

 private void emitError(String method, String message) {
  try {
   JSONObject out = new JSONObject();
   out.put("error", message == null ? "오류가 발생했습니다." : message);
   listener.onEvent(method, out.toString());
  } catch (Exception ignored) {}
 }

 private static double round4(double v) {
  return Math.round(v * 10000.0) / 10000.0;
 }
}
