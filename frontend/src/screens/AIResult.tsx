import { useState, useEffect } from "react";
import { NavProps } from "../App";
import * as api from "../api";
import type { ApiResult } from "../api";
import type { AIExplanationResponse } from "../api";
import { printAnalysisReport } from "../reportPrint";
import { StageIndicator } from "./PatientInfo";
import { useI18n } from "../i18n";
import type { TKey } from "../i18n";
import {
  BrainCircuit, CheckCircle2, AlertCircle, Loader2,
  RotateCcw, ArrowLeft, Info, Ear, FileDown,
  ZapOff,
} from "lucide-react";

type AIStage = "processing" | "failure" | "success";

export default function AIResult({ goTo, patient, exam, setExam }: NavProps) {
  const { t, lang } = useI18n();
  // Coming from the dashboard / back from captures with the same frame: show the stored result.
  const cached = exam?.result && exam.result.capture_id === exam.selected_capture_id ? exam.result : null;
  const [aiStage, setAIStage] = useState<AIStage>(cached ? "success" : "processing");
  const [result, setResult] = useState<ApiResult | null>(cached);
  const [attempt, setAttempt] = useState(0);
  const examId = exam?.id;
  const captureId = exam?.selected_capture_id;
  const [aiExplanation, setAiExplanation] =
    useState<AIExplanationResponse | null>(null);

  const anatomicalFindings =
    aiExplanation?.explanation?.anatomical_segmentation_findings;

  const anatomicalItems = Array.isArray(anatomicalFindings?.items)
    ? anatomicalFindings.items
    : [];
  const [isGeneratingExplanation, setIsGeneratingExplanation] =
    useState(false);

  const [explanationError, setExplanationError] =
    useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);


  // Load the saved Gemini explanation whenever the opened examination changes.
  useEffect(() => {
    let active = true;

    setAiExplanation(null);
    setExplanationError(null);

    if (!examId) {
      return () => {
        active = false;
      };
    }

    api.getAIExplanation(examId)
      .then((response) => {
        if (!active) return;

        const explanation = response?.explanation;

        // Older saved records may use the previous five-field response schema.
        if (
          !explanation ||
          typeof explanation.overall_explanation !== "string" ||
          !explanation.anatomical_segmentation_findings ||
          !Array.isArray(explanation.analysis_limitations)
        ) {
          setExplanationError(
            "This examination has an older explanation format. Please regenerate the AI explanation."
          );
          return;
        }

        setAiExplanation(response);
      })
      .catch((error) => {
        if (!active) return;

        if (error instanceof api.ApiError && error.status === 404) {
          // No saved explanation is normal for a newly analyzed examination.
          setAiExplanation(null);
          return;
        }

        console.error("Failed to load saved Gemini explanation:", error);
        setExplanationError(
          error instanceof Error
            ? error.message
            : "Failed to load saved AI explanation."
        );
      });

    return () => {
      active = false;
    };
  }, [examId]);

  const handleGenerateExplanation = async () => {
    if (isGeneratingExplanation) return;

    if (!examId) {
      setExplanationError("Examination ID is not available.");
      return;
    }

    if (!result || result.mock) {
      setExplanationError(
        "AI explanation is unavailable for simulated classification results."
      );
      return;
    }

    try {
      setIsGeneratingExplanation(true);
      setExplanationError(null);

      // POST generates the explanation and persists it in the backend database.
      const response = await api.aiExplanation(examId);

      if (!response?.explanation?.overall_explanation) {
        throw new Error("Gemini returned an incomplete explanation.");
      }

      // Keep the returned saved record in React state for immediate display.
      setAiExplanation(response);
    } catch (error) {
      console.error("Gemini explanation error:", error);
      setExplanationError(
        error instanceof Error
          ? error.message
          : "Failed to generate AI explanation."
      );
    } finally {
      setIsGeneratingExplanation(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!patient || !result || !examId || !aiExplanation || isDownloadingPdf) return;

    try {
      setIsDownloadingPdf(true);
      setPdfError(null);
      await printAnalysisReport({
        examId,
        patientId: patient.id,
        ear: t(`ear.${patient.ear}` as TKey),
        result,
        explanation: aiExplanation,
        originalImageUrl: api.mediaUrl(result.original_url),
        heatmapImageUrl: api.mediaUrl(
          `${result.heatmap_url}?v=${encodeURIComponent(result.created_at)}`
        ),
        locale: lang === "id" ? "id-ID" : "en-US",
        language: lang,
        labels: {
          title: t("ai.pdfReportTitle"),
          examId: t("ai.pdfExamId"),
          patientId: t("ai.pdfPatientId"),
          ear: t("ai.pdfEar"),
          analysisDate: t("ai.pdfAnalysisDate"),
          classification: t("ai.pdfClassification"),
          confidence: t("ai.pdfConfidence"),
          model: t("ai.pdfModel"),
          captureId: t("ai.pdfCaptureId"),
          images: t("ai.pdfImages"),
          original: t("ai.pdfOriginal"),
          heatmap: t("ai.pdfHeatmap"),
          explanation: t("ai.pdfExplanation"),
          overall: t("ai.pdfOverall"),
          classificationInterpretation: t("ai.pdfClassificationInterpretation"),
          segmentationFindings: t("ai.pdfSegmentationFindings"),
          segmentationUnavailable: t("ai.pdfSegmentationUnavailable"),
          segmentationSimulated: t("ai.pdfSegmentationSimulated"),
          detected: t("ai.pdfDetected"),
          notDetected: t("ai.pdfNotDetected"),
          relationship: t("ai.pdfRelationship"),
          limitations: t("ai.pdfLimitations"),
          recommendation: t("ai.pdfRecommendation"),
          disclaimer: t("ai.pdfDisclaimer"),
          generatedAt: t("ai.pdfGeneratedAt"),
          footer: t("ai.pdfFooter"),
        },
      });
    } catch (error) {
      console.error("Failed to generate analysis PDF:", error);
      setPdfError(
        t("ai.pdfError", {
          error: error instanceof Error ? error.message : "Unknown error",
        })
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // Restore the selected examination result or run analysis if it is not cached.
  useEffect(() => {
    let live = true;

    if (!examId || !captureId) {
      setResult(null);
      setAIStage("failure");
      return () => {
        live = false;
      };
    }

    if (cached) {
      setResult(cached);
      setAIStage("success");
      return () => {
        live = false;
      };
    }

    setResult(null);
    setAIStage("processing");

    api.analyze(examId, captureId)
      .then((analysisResult) => {
        if (!live) return;

        setResult(analysisResult);
        setAIStage("success");

        if (exam) {
          setExam({
            ...exam,
            status: "analyzed",
            result: analysisResult,
          });
        }
      })
      .catch((error) => {
        console.error("Examination analysis failed:", error);
        if (live) setAIStage("failure");
      });

    return () => {
      live = false;
    };
    // `cached` and `exam` are derived from the current examination props.
    // The identifiers and retry counter determine when analysis should rerun.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId, captureId, attempt]);

  const handleRetry = () => setAttempt((n) => n + 1);

  if (!patient || !exam || !exam.selected_capture_id) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 py-20 text-center px-4">
        <AlertCircle size={32} className="text-coral-ink dark:text-coral-soft" />
        <p className="text-muted dark:text-muted-dark text-sm">{t("ai.noPatient")}</p>
        <button
          onClick={() => goTo("dashboard")}
          className="px-4 py-2 bg-primary-hover text-white rounded-xl text-sm font-medium"
        >
          {t("ai.backDash")}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[960px] mx-auto px-5 sm:px-6 py-6 sm:py-8 stagger">
      <div className="accent-rule mb-6" />

      <StageIndicator current={3} />

      <div className="mt-6 mb-5">
        <span className="text-[10px] font-bold tracking-widest uppercase text-coral-ink dark:text-coral-soft block mb-1">
          {t("ai.stage")}
        </span>
        <h2 className="text-2xl font-extrabold text-[#1F1F1F] dark:text-white font-display">
          {t("ai.title")}
        </h2>
        <p className="text-sm text-muted dark:text-muted-dark mt-1">
          {t("ai.subtitle")}
        </p>
      </div>

      {/* Patient context */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-xl bg-[#E6F7FF] dark:bg-primary/10 border border-primary/15 mb-6">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-primary-hover flex items-center justify-center text-white text-xs font-bold font-display shrink-0">
            {patient.name.charAt(0)}
          </span>
          <div>
            <span className="block text-xs font-bold text-[#1F1F1F] dark:text-[#F1F5F9] font-display">
              {patient.name}
            </span>
            <span className="block text-[11px] text-muted dark:text-muted-dark font-mono">
              {patient.id}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 ml-auto">
          <Ear size={13} className="text-coral-ink dark:text-coral-soft" />
          <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
            {t("earLabel", { ear: t(`ear.${patient.ear}`) })}
          </span>
        </div>
      </div>

      {/* ── Processing ── */}
      {aiStage === "processing" && (
        <div className="rounded-2xl card-gradient border border-[#E8E8E8] dark:border-[#1E293B] shadow-sm">
          <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
            <div className="relative w-20 h-20 mb-6">
              <div className="absolute inset-0 rounded-full border-4 border-[#E6F7FF] dark:border-primary/10" />
              <div className="absolute inset-0 rounded-full border-4 border-t-primary border-r-transparent border-b-transparent border-l-transparent animate-spin" />
              <div className="absolute inset-3 rounded-full bg-[#E6F7FF] dark:bg-primary/10 flex items-center justify-center">
                <BrainCircuit size={22} className="text-primary-ink dark:text-primary-soft" />
              </div>
            </div>
            <p className="text-lg font-extrabold text-[#1F1F1F] dark:text-white font-display mb-2">
              {t("ai.analyzing")}
            </p>
            <p className="text-sm text-muted dark:text-muted-dark max-w-xs">
              {t("ai.analyzingDesc")}
            </p>
            <div className="mt-6 flex gap-2 items-center">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-primary"
                  style={{ animation: `ocedaPulse 1.4s ease-in-out ${i * 0.2}s infinite` }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Failure ── */}
      {aiStage === "failure" && (
        <div className="rounded-2xl card-gradient border border-accent/30 shadow-sm">
          <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-[#FFF1F1] dark:bg-accent/10 flex items-center justify-center mb-5">
              <ZapOff size={28} className="text-coral-ink dark:text-coral-soft" />
            </div>
            <p className="text-base font-extrabold text-[#1F1F1F] dark:text-white font-display mb-2">
              {t("ai.failed")}
            </p>
            <p className="text-sm text-muted dark:text-muted-dark max-w-sm mb-6">
              {t("ai.failedDesc")}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={handleRetry}
                className="flex items-center gap-2 px-5 py-2.5 btn-gradient rounded-xl text-sm font-semibold shadow-sm"
              >
                <RotateCcw size={15} />
                {t("ai.retry")}
              </button>
              <button
                onClick={() => goTo("capture")}
                className="px-5 py-2.5 border border-[#E8E8E8] dark:border-[#1E293B] text-muted dark:text-muted-dark rounded-xl text-sm font-medium hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120]"
              >
                {t("ai.backCapture")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Success ── */}
      {aiStage === "success" && result && (
        <div className="space-y-5">
          {/* Classification banner */}
          <div
            className={`rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4 ${result.classification === "Normal"
              ? "bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/40"
              : "bg-[#FFF1F1] dark:bg-accent/10 border border-accent/25"
              }`}
          >
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${result.classification === "Normal"
                ? "bg-emerald-100 dark:bg-emerald-900/40"
                : "bg-[#FFE4E4] dark:bg-accent/20"
                }`}
            >
              {result.classification === "Normal" ? (
                <CheckCircle2 size={24} className="text-emerald-900 dark:text-emerald-400" />
              ) : (
                <AlertCircle size={24} className="text-coral-ink dark:text-coral-soft" />
              )}
            </div>
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h3
                  className={`text-2xl font-extrabold font-display ${result.classification === "Normal"
                    ? "text-emerald-900 dark:text-emerald-400"
                    : "text-coral-ink dark:text-coral-soft"
                    }`}
                >
                  {t(`cls.${result.classification}` as TKey)}
                </h3>
                <ConfidencePill confidence={result.confidence} classification={result.classification} />
              </div>
              <p
                className={`text-sm mt-1 ${result.classification === "Normal"
                  ? "text-emerald-900/70 dark:text-emerald-400/70"
                  : "text-coral-ink dark:text-coral-soft/80"
                  }`}
              >
                {result.classification === "Normal"
                  ? t("ai.normalMsg")
                  : t("ai.abnormalMsg")}
              </p>
            </div>
          </div>

          {result.mock && (
            <div role="status" className="rounded-xl border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700/40 p-3 flex gap-2 items-start">
              <AlertCircle size={15} className="text-amber-800 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-900 dark:text-amber-300">{t("ai.mock")}</p>
            </div>
          )}

          {/* Image panels — side by side on desktop, stacked on mobile */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ImagePanel label={t("ai.original")} src={api.mediaUrl(result.original_url)} tag={t("ai.originalTag")} />
            <ImagePanel label={t("ai.heatmap")} src={api.mediaUrl(`${result.heatmap_url}?v=${encodeURIComponent(result.created_at)}`)} tag={t("ai.heatmapTag")} accent />
          </div>

          {result.segmentation_overlay_url && (
            <div className="rounded-2xl overflow-hidden border border-[#E8E8E8] dark:border-[#1E293B] shadow-sm card-gradient">
              <div className="px-4 py-2.5 border-b border-[#E8E8E8] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]">
                <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
                  Anatomical segmentation
                </span>
              </div>
              <div className="bg-medical-bg flex items-center justify-center">
                <img
                  src={api.mediaUrl(`${result.segmentation_overlay_url}?v=${encodeURIComponent(result.created_at)}`)}
                  alt="Anatomical segmentation overlay"
                  className="w-full object-contain"
                  style={{ maxHeight: 420 }}
                />
              </div>

              {result.segmentation_evidence && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 p-4 border-t border-[#E8E8E8] dark:border-[#1E293B]">
                  {Object.values(result.segmentation_evidence).map((item) => {
                    const color =
                      Array.isArray(item.color) && item.color.length === 3
                        ? `rgb(${item.color.join(",")})`
                        : "#9CA3AF";

                    return (
                      <div
                        key={item.name}
                        className="flex flex-col items-center text-center gap-1.5"
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/10 dark:border-white/20"
                          style={{ backgroundColor: color }}
                        />

                        <div className="text-[11px] font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">
                          {item.name}
                        </div>

                        <div className="text-[10px] text-muted dark:text-muted-dark">
                          {item.visible
                            ? `${item.area_ratio}% visible`
                            : "Not detected"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}



          {/* ── Gemini AI Explanation ── */}
          <section className="rounded-2xl border border-violet-200 dark:border-violet-900/50 card-gradient shadow-sm overflow-hidden">

            {/* Header */}
            <div className="px-5 py-4 border-b border-violet-100 dark:border-violet-900/40 bg-violet-50/80 dark:bg-violet-950/20 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center">
                <BrainCircuit size={21} className="text-violet-700 dark:text-violet-300" />
              </div>

              <div className="flex-1">
                <h3 className="text-base font-bold text-[#1F1F1F] dark:text-white font-display">
                  AI Analysis Explanation
                </h3>
                <p className="text-xs text-muted dark:text-muted-dark mt-0.5">
                  Gemini-generated interpretation based on ONNX model evidence
                </p>
              </div>

              <span className="text-xs font-bold text-violet-600 dark:text-violet-300">
                ✦ Gemini
              </span>
            </div>

            <div className="p-5 space-y-5">

              {/* Generate / Regenerate */}
              <div>
                {!aiExplanation && (
                  <p className="text-sm text-muted dark:text-muted-dark mb-3">
                    Generate an AI-assisted explanation based on the classification
                    and segmentation outputs.
                  </p>
                )}

                <button
                  onClick={handleGenerateExplanation}
                  disabled={isGeneratingExplanation || result.mock || !examId}
                  className="flex items-center justify-center gap-2 px-5 py-3 btn-gradient rounded-xl text-sm font-semibold shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                >
                  {isGeneratingExplanation ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Generating Explanation...
                    </>
                  ) : (
                    <>
                      <BrainCircuit size={16} />
                      {aiExplanation
                        ? "Regenerate AI Explanation"
                        : "Generate AI Explanation"}
                    </>
                  )}
                </button>

                {result.mock && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 mt-2">
                    Gemini explanation is unavailable because this classification
                    result is simulated.
                  </p>
                )}
              </div>

              {/* Error */}
              {explanationError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-4 flex gap-3"
                >
                  <AlertCircle size={18} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-red-800 dark:text-red-300">
                      Failed to generate or load explanation
                    </p>
                    <p className="text-xs text-red-700 dark:text-red-400 mt-1">
                      {explanationError}
                    </p>
                  </div>
                </div>
              )}

              {/* Saved explanation */}
              {aiExplanation && (
                <div className="space-y-5">

                  {/* Provider information */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E8E8] dark:border-[#1E293B]">
                    <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                      Generated by {aiExplanation.provider}
                    </span>
                    <span className="text-[10px] text-muted dark:text-muted-dark font-mono">
                      {aiExplanation.model}
                    </span>
                  </div>

                  {/* 1. Overall Explanation */}
                  <div>
                    <h4 className="text-sm font-bold text-[#1F1F1F] dark:text-white mb-2 flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-violet-600 dark:text-violet-300" />
                      Overall Explanation
                    </h4>
                    <p className="text-sm text-muted dark:text-muted-dark leading-relaxed">
                      {aiExplanation.explanation.overall_explanation}
                    </p>
                  </div>

                  {/* 2. Classification Interpretation */}
                  <div className="rounded-xl bg-violet-50/70 dark:bg-violet-950/20 border border-violet-100 dark:border-violet-900/40 p-4">
                    <h4 className="text-sm font-bold text-[#1F1F1F] dark:text-white mb-2">
                      Classification Interpretation
                    </h4>
                    <p className="text-sm text-muted dark:text-muted-dark leading-relaxed">
                      {aiExplanation.explanation.classification_interpretation}
                    </p>
                  </div>


                  {/* 3. Anatomical Segmentation Findings */}
                  <div>
                    <h4 className="text-sm font-bold text-[#1F1F1F] dark:text-white mb-3">
                      Anatomical Segmentation Findings
                    </h4>

                    {!anatomicalFindings?.available ||
                      anatomicalItems.length === 0 ? (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 p-4">
                        <p className="text-sm font-semibold text-amber-900 dark:text-amber-300">
                          Segmentation evidence unavailable
                        </p>
                        <p className="text-xs text-amber-800 dark:text-amber-200 mt-1">
                          Reliable anatomical interpretation cannot be made because
                          segmentation evidence is not available.
                        </p>
                      </div>
                    ) : (
                      <>
                        {anatomicalFindings.simulated && (
                          <div className="rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 p-3 mb-3">
                            <p className="text-xs text-amber-900 dark:text-amber-300">
                              Segmentation output is simulated and must not be treated
                              as reliable anatomical evidence.
                            </p>
                          </div>
                        )}

                        <div className="space-y-3">
                          {anatomicalItems.map((item) => {
                            const confidence =
                              item.confidence == null
                                ? null
                                : item.confidence <= 1
                                  ? item.confidence * 100
                                  : item.confidence;

                            return (
                              <div
                                key={item.key}
                                className="rounded-xl border border-[#E8E8E8] dark:border-[#1E293B] p-4"
                              >

                                <div className="flex items-center gap-2">
                                  <span
                                    className="w-3 h-3 rounded-full border border-black/10 dark:border-white/20 shrink-0"
                                    style={{
                                      backgroundColor:
                                        Array.isArray(item.color) && item.color.length === 3
                                          ? `rgb(${item.color.join(",")})`
                                          : "#9CA3AF",
                                    }}
                                  />

                                  <h5 className="text-sm font-bold text-[#1F1F1F] dark:text-white">
                                    {item.name}
                                  </h5>
                                </div>


                                <p className="text-sm text-muted dark:text-muted-dark mt-1">
                                  {item.visible ? "Terdeteksi" : "Tidak terdeteksi"}
                                </p>

                                <p className="text-xs text-muted dark:text-muted-dark mt-2">
                                  Evidence:{" "}
                                  {item.visible
                                    ? `Struktur ${item.name} teridentifikasi`
                                    : `Model segmentasi tidak mengidentifikasi struktur ${item.name}`}
                                  {confidence !== null &&
                                    ` dengan tingkat kepercayaan ${confidence.toFixed(1)}%`}
                                  {item.area_ratio != null &&
                                    ` dan mencakup ${item.area_ratio}% area citra`}
                                  .
                                </p>

                                <p className="text-xs text-amber-700 dark:text-amber-400 mt-2">
                                  Note: Hasil segmentasi hanya menunjukkan output
                                  deteksi model dan tidak dengan sendirinya
                                  mengindikasikan kondisi patologis.
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>


                  {/* 4. Classification and Segmentation Relationship */}
                  <div>
                    <h4 className="text-sm font-bold text-[#1F1F1F] dark:text-white mb-2">
                      Classification and Segmentation Relationship
                    </h4>
                    <p className="text-sm text-muted dark:text-muted-dark leading-relaxed">
                      {aiExplanation.explanation.classification_segmentation_relationship}
                    </p>
                  </div>

                  {/* 5. Analysis Limitations */}
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/40 bg-amber-50/70 dark:bg-amber-950/20 p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <Info size={16} className="text-amber-700 dark:text-amber-400" />
                      <h4 className="text-sm font-bold text-amber-900 dark:text-amber-300">
                        Analysis Limitations
                      </h4>
                    </div>

                    <ul className="space-y-2">
                      {aiExplanation.explanation.analysis_limitations.map(
                        (limitation, index) => (
                          <li
                            key={index}
                            className="flex gap-2 text-sm text-amber-900 dark:text-amber-200 leading-relaxed"
                          >
                            <span className="shrink-0">•</span>
                            <span>{limitation}</span>
                          </li>
                        )
                      )}
                    </ul>
                  </div>

                  {/* 6. Recommended Clinical Review */}
                  <div>
                    <h4 className="text-sm font-bold text-[#1F1F1F] dark:text-white mb-2">
                      Recommended Clinical Review
                    </h4>
                    <p className="text-sm text-muted dark:text-muted-dark leading-relaxed">
                      {aiExplanation.explanation.recommended_clinical_review}
                    </p>
                  </div>

                  {/* Gemini Disclaimer */}
                  <div className="border-t border-[#E8E8E8] dark:border-[#1E293B] pt-4">
                    <p className="text-[10px] text-muted dark:text-muted-dark leading-relaxed">
                      {aiExplanation.disclaimer}
                    </p>
                    <p className="text-[10px] text-muted dark:text-muted-dark mt-2">
                      Generated at: {new Date(aiExplanation.generated_at).toLocaleString()}
                    </p>
                  </div>

                </div>
              )}
            </div>
          </section>


          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <button
              onClick={() => goTo("capture")}
              className="flex items-center gap-2 px-4 py-2.5 border border-[#E8E8E8] dark:border-[#1E293B] text-muted dark:text-muted-dark rounded-xl text-sm font-medium hover:bg-[#F5F7FA] dark:hover:bg-[#0B1120] transition-colors"
            >
              <ArrowLeft size={15} />
              {t("ai.backCaptures")}
            </button>
            <div className="flex flex-col items-center sm:items-end gap-2">
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={!aiExplanation || isDownloadingPdf}
                  title={!aiExplanation ? t("ai.pdfRequiresExplanation") : undefined}
                  className="flex items-center gap-2 px-4 py-2.5 border border-primary/30 text-primary-ink dark:text-primary-soft rounded-xl text-sm font-semibold hover:bg-primary/5 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isDownloadingPdf ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <FileDown size={15} />
                  )}
                  {isDownloadingPdf ? t("ai.pdfPreparing") : t("ai.downloadPdf")}
                </button>
                <button
                  onClick={() => goTo("dashboard")}
                  className="flex items-center gap-2 px-6 py-2.5 btn-gradient rounded-xl text-sm font-semibold shadow-sm transition-colors"
                >
                  {t("ai.backDash")}
                  <ArrowLeft size={15} className="rotate-180" />
                </button>
              </div>
              {pdfError && (
                <p role="alert" className="max-w-sm text-xs text-red-700 dark:text-red-400 text-center sm:text-right">
                  {pdfError}
                </p>
              )}
              {!aiExplanation && (
                <p className="max-w-sm text-xs text-muted dark:text-muted-dark text-center sm:text-right">
                  {result.mock ? t("ai.pdfUnavailable") : t("ai.pdfRequiresExplanation")}
                </p>
              )}
              {aiExplanation && (
                <p className="max-w-sm text-xs text-muted dark:text-muted-dark text-center sm:text-right">
                  {t("ai.pdfSaveHint")}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function ConfidencePill({
  confidence,
  classification,
}: {
  confidence: number;
  classification: string;
}) {
  const { t } = useI18n();
  const color =
    classification === "Normal"
      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-400"
      : "bg-[#FFE4E4] text-coral-ink dark:text-coral-soft dark:bg-accent/20 dark:text-coral-soft";
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold ${color}`}>
      <span className="font-mono">{confidence.toFixed(1)}%</span>
      <span className="font-normal text-xs opacity-70">{t("ai.confidence")}</span>
    </span>
  );
}

function ImagePanel({
  label,
  src,
  tag,
  accent,
}: {
  label: string;
  src: string;
  tag: string;
  accent?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="rounded-2xl overflow-hidden border border-[#E8E8E8] dark:border-[#1E293B] shadow-sm card-gradient">
      {/* Label bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#E8E8E8] dark:border-[#1E293B] bg-[#F5F7FA] dark:bg-[#0B1120]">
        <span className="text-xs font-semibold text-[#1F1F1F] dark:text-[#F1F5F9]">{label}</span>
        <span
          className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full ${accent
            ? "bg-primary/10 text-primary-ink dark:text-primary-soft"
            : "bg-[#E8E8E8] dark:bg-[#334155] text-muted dark:text-muted-dark"
            }`}
        >
          {tag}
        </span>
      </div>
      {/* Image */}
      <div className="bg-medical-bg flex items-center justify-center" style={{ minHeight: 260 }}>
        <img
          src={src}
          alt={label}
          className="w-full object-contain"
          style={{ maxHeight: 340 }}
        />
      </div>
      {accent && (
        <div className="px-4 py-2.5 bg-[#F5F7FA] dark:bg-[#0B1120] border-t border-[#E8E8E8] dark:border-[#1E293B]">
          <p className="text-[10px] text-muted dark:text-muted-dark flex items-center gap-1">
            <Info size={10} />
            {t("ai.gradcam")}
          </p>
        </div>
      )}
    </div>
  );
}
