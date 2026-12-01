import type { AIExplanationResponse, ApiResult } from "./api";

export interface ReportLabels {
  title: string;
  examId: string;
  patientId: string;
  ear: string;
  analysisDate: string;
  classification: string;
  confidence: string;
  model: string;
  captureId: string;
  images: string;
  original: string;
  heatmap: string;
  explanation: string;
  overall: string;
  classificationInterpretation: string;
  segmentationFindings: string;
  segmentationUnavailable: string;
  segmentationSimulated: string;
  detected: string;
  notDetected: string;
  relationship: string;
  limitations: string;
  recommendation: string;
  disclaimer: string;
  generatedAt: string;
  footer: string;
}

interface ReportData {
  examId: string;
  patientId: string;
  ear: string;
  result: ApiResult;
  explanation: AIExplanationResponse;
  originalImageUrl: string;
  heatmapImageUrl: string;
  locale: string;
  language: string;
  labels: ReportLabels;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function safeImageUrl(value: string): string {
  const url = new URL(value, window.location.href);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("The report contains an invalid image URL.");
  }
  return url.href;
}

function section(label: string, value: string): string {
  return `<section><h2>${escapeHtml(label)}</h2><p>${escapeHtml(value)}</p></section>`;
}

export function printAnalysisReport(data: ReportData): Promise<void> {
  const { result, explanation, labels } = data;
  const detail = explanation.explanation;

  if (
    typeof detail.overall_explanation !== "string" ||
    typeof detail.classification_interpretation !== "string" ||
    typeof detail.classification_segmentation_relationship !== "string" ||
    !Array.isArray(detail.analysis_limitations) ||
    typeof detail.recommended_clinical_review !== "string" ||
    !detail.anatomical_segmentation_findings
  ) {
    throw new Error("The saved AI explanation is incomplete. Regenerate it before exporting.");
  }

  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    throw new Error("The report window was blocked. Allow pop-ups and try again.");
  }

  const findings = detail.anatomical_segmentation_findings;
  const findingItems = Array.isArray(findings.items)
    ? findings.items
        .map((item) => {
          const confidence =
            item.confidence == null
              ? ""
              : `, ${labels.confidence} ${(
                  (item.confidence <= 1 ? item.confidence * 100 : item.confidence)
                ).toFixed(1)}%`;
          const area =
            item.area_ratio == null ? "" : `, ${item.area_ratio}% of image area`;
          return `<li><strong>${escapeHtml(item.name)}</strong>: ${escapeHtml(
            item.visible ? labels.detected : labels.notDetected
          )}${escapeHtml(confidence)}${escapeHtml(area)}</li>`;
        })
        .join("")
    : "";
  const findingNotes = [
    findings.available ? "" : `<p>${escapeHtml(labels.segmentationUnavailable)}</p>`,
    findings.simulated ? `<p>${escapeHtml(labels.segmentationSimulated)}</p>` : "",
  ].join("");
  const limitations = detail.analysis_limitations
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join("");
  const analysisDate = new Date(result.created_at).toLocaleString(data.locale);
  const generatedAt = new Date(explanation.generated_at).toLocaleString(data.locale);
  const reportHtml = `<!doctype html>
<html lang="${escapeHtml(data.language)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(labels.title)} - EARIS - ${escapeHtml(data.examId)}</title>
    <style>
      @page { size: A4; margin: 15mm; }
      * { box-sizing: border-box; }
      body { color: #1f2937; font: 10pt/1.5 Arial, sans-serif; margin: 0 auto; max-width: 180mm; }
      header { border-bottom: 2px solid #1f7091; margin-bottom: 18px; padding-bottom: 10px; }
      .brand { color: #19314b; font-size: 20pt; font-weight: 700; letter-spacing: 1px; }
      h1 { font-size: 15pt; margin: 3px 0 0; }
      h2 { color: #19314b; font-size: 11pt; margin: 0 0 4px; }
      p { margin: 0 0 8px; white-space: pre-wrap; }
      .metadata { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; margin-bottom: 14px; }
      .metadata div { overflow-wrap: anywhere; }
      .label { color: #596675; display: block; font-size: 8pt; font-weight: 700; }
      .value { font-weight: 600; }
      .result { background: #f0f7fa; border-left: 4px solid #1f7091; margin: 12px 0; padding: 10px 12px; }
      .images { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 8px 0 18px; }
      .image-card { border: 1px solid #d5dde5; padding: 8px; break-inside: avoid; }
      .image-card img { display: block; height: 62mm; object-fit: contain; width: 100%; }
      .image-card h2 { margin-bottom: 6px; }
      section { margin: 12px 0; break-inside: avoid; }
      ul { margin: 4px 0 0; padding-left: 20px; }
      li { margin: 0 0 4px; }
      .disclaimer { border-top: 1px solid #d5dde5; color: #596675; font-size: 8pt; margin-top: 16px; padding-top: 10px; }
      footer { color: #788493; font-size: 8pt; margin-top: 20px; text-align: center; }
      @media print {
        body { max-width: none; }
        .result, .image-card { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      }
    </style>
  </head>
  <body>
    <header><div class="brand">EARIS</div><h1>${escapeHtml(labels.title)}</h1></header>
    <div class="metadata">
      <div><span class="label">${escapeHtml(labels.examId)}</span><span class="value">${escapeHtml(data.examId)}</span></div>
      <div><span class="label">${escapeHtml(labels.patientId)}</span><span class="value">${escapeHtml(data.patientId)}</span></div>
      <div><span class="label">${escapeHtml(labels.ear)}</span><span class="value">${escapeHtml(data.ear)}</span></div>
      <div><span class="label">${escapeHtml(labels.analysisDate)}</span><span class="value">${escapeHtml(analysisDate)}</span></div>
      <div><span class="label">${escapeHtml(labels.captureId)}</span><span class="value">${escapeHtml(result.capture_id)}</span></div>
      <div><span class="label">${escapeHtml(labels.model)}</span><span class="value">${escapeHtml(result.model)}</span></div>
    </div>
    <div class="result">
      <span class="label">${escapeHtml(labels.classification)}</span>
      <span class="value">${escapeHtml(result.classification)} | ${escapeHtml(labels.confidence)}: ${result.confidence.toFixed(1)}%</span>
    </div>
    <section>
      <h2>${escapeHtml(labels.images)}</h2>
      <div class="images">
        <div class="image-card"><h2>${escapeHtml(labels.original)}</h2><img src="${escapeHtml(safeImageUrl(data.originalImageUrl))}" alt="${escapeHtml(labels.original)}"></div>
        <div class="image-card"><h2>${escapeHtml(labels.heatmap)}</h2><img src="${escapeHtml(safeImageUrl(data.heatmapImageUrl))}" alt="${escapeHtml(labels.heatmap)}"></div>
      </div>
    </section>
    <h2>${escapeHtml(labels.explanation)}</h2>
    ${section(labels.overall, detail.overall_explanation)}
    ${section(labels.classificationInterpretation, detail.classification_interpretation)}
    <section><h2>${escapeHtml(labels.segmentationFindings)}</h2>${findingNotes}${findingItems ? `<ul>${findingItems}</ul>` : ""}</section>
    ${section(labels.relationship, detail.classification_segmentation_relationship)}
    <section><h2>${escapeHtml(labels.limitations)}</h2><ul>${limitations}</ul></section>
    ${section(labels.recommendation, detail.recommended_clinical_review)}
    <section class="disclaimer">
      <h2>${escapeHtml(labels.disclaimer)}</h2>
      <p>${escapeHtml(explanation.disclaimer)}</p>
      <p>${escapeHtml(labels.generatedAt)}: ${escapeHtml(generatedAt)}</p>
    </section>
    <footer>${escapeHtml(labels.footer)}</footer>
  </body>
</html>`;

  return new Promise((resolve, reject) => {
    let printed = false;
    const print = () => {
      if (printed) return;
      printed = true;
      const images = Array.from(printWindow.document.images);
      if (images.some((image) => !image.complete || image.naturalWidth === 0)) {
        printWindow.close();
        reject(new Error("Could not load report images. Check your connection and try again."));
        return;
      }
      try {
        printWindow.focus();
        printWindow.print();
        resolve();
      } catch (error) {
        printWindow.close();
        reject(error);
      }
    };

    printWindow.addEventListener("load", print, { once: true });
    printWindow.document.open();
    printWindow.document.write(reportHtml);
    printWindow.document.close();
  });
}
