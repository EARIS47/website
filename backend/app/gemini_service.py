
"""Gemini explanation service for EARIS examination results."""

import json

from google import genai

from . import config


class GeminiNotConfiguredError(Exception):
    """Raised when the Gemini API key is missing."""


class GeminiServiceError(Exception):
    """Raised when Gemini cannot generate a valid explanation."""


RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "overall_explanation": {"type": "STRING"},
        "classification_interpretation": {"type": "STRING"},
        "classification_segmentation_relationship": {"type": "STRING"},
        "analysis_limitations": {
            "type": "ARRAY",
            "items": {"type": "STRING"},
        },
        "recommended_clinical_review": {"type": "STRING"},
    },
    "required": [
        "overall_explanation",
        "classification_interpretation",
        "classification_segmentation_relationship",
        "analysis_limitations",
        "recommended_clinical_review",
    ],
}


SYSTEM_INSTRUCTION = """
You are an AI explanation assistant for the EARIS otoendoscopy platform.

Your task is to explain outputs from existing classification and
segmentation models. You are NOT a doctor and must NOT make an
independent medical diagnosis.

LANGUAGE AND STYLE:
1. Use Indonesian.
2. Use clear, professional, concise language suitable for healthcare
   professionals.
3. Organize the explanation into the requested structured fields.

CLASSIFICATION RULES:
4. Treat the classification label, confidence, and probabilities as
   outputs from the classification model.
5. Never change or override the supplied classification label.
6. Explain confidence carefully. A model confidence score is not a
   clinical probability or diagnostic certainty.
7. Do not infer a specific disease, severity, cause, treatment, or
   medication.

SEGMENTATION RULES:
8. Segmentation evidence is supplied separately from this explanation.
   Do not invent anatomical structures or segmentation findings.
9. Do not claim that an anatomical structure is healthy or pathological
   merely because it is detected or not detected.
10. If segmentation evidence is absent or simulated, explicitly state
    that reliable anatomical interpretation cannot be made.

RELATIONSHIP:
11. Explain the relationship between classification and segmentation
    only to the extent supported by the supplied outputs.
12. If the outputs do not establish a clear relationship, say so.

LIMITATIONS AND REVIEW:
13. Explain uncertainty and model limitations.
14. Recommend that a qualified healthcare professional review the
    original image, model outputs, and relevant clinical context.
15. Do not invent findings that are not present in the supplied data.
"""


def generate_explanation(examination_data: dict) -> dict:
    """Generate a structured explanation from EARIS model outputs."""

    if not config.GEMINI_API_KEY:
        raise GeminiNotConfiguredError(
            "Gemini API key is not configured."
        )

    prompt = (
        "Generate an EARIS examination explanation using the supplied "
        "model outputs. Return only the requested JSON fields. "
        "Do not create anatomical segmentation findings; those are "
        "handled separately from the actual segmentation model output.\n\n"
        "EXAMINATION MODEL OUTPUTS:\n"
        + json.dumps(examination_data, ensure_ascii=False, indent=2)
    )

    try:
        with genai.Client(api_key=config.GEMINI_API_KEY) as client:
            response = client.models.generate_content(
                model=config.GEMINI_MODEL,
                contents=prompt,
                config={
                    "system_instruction": SYSTEM_INSTRUCTION,
                    "response_mime_type": "application/json",
                    "response_json_schema": RESPONSE_SCHEMA,
                    "temperature": 0.2,
                },
            )

        if not response.text:
            raise ValueError("Gemini returned an empty response.")

        result = json.loads(response.text)

        required_fields = (
            "overall_explanation",
            "classification_interpretation",
            "classification_segmentation_relationship",
            "analysis_limitations",
            "recommended_clinical_review",
        )

        if not all(field in result for field in required_fields):
            raise ValueError(
                "Gemini response is missing required fields."
            )

        if not isinstance(result["analysis_limitations"], list):
            raise ValueError(
                "Gemini analysis_limitations must be a list."
            )

        return result

    except Exception as exc:
        raise GeminiServiceError(
            "Failed to generate an explanation with Gemini."
        ) from exc
