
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
3. Write explanations in natural paragraphs, not unnecessarily long.
4. Avoid repetitive statements across different sections.
5. Do not use markdown headings or bullet points inside string fields.
   The application will display the fields separately.

CLASSIFICATION RULES:
6. Treat the classification label, confidence, and probabilities as
   outputs from the classification model.
7. Never change or override the supplied classification label.
8. Explain the confidence score in proportion to its value.
   Do not describe moderate or low confidence as high certainty.
9. A model confidence score is not a clinical probability or diagnostic
   certainty.
10. Do not infer a specific disease, severity, cause, treatment, or
    medication from the classification result alone.

SEGMENTATION RULES:
11. Segmentation evidence is supplied separately from this explanation.
    Use only the anatomical structures and findings included in the
    supplied segmentation evidence.
12. Do not invent anatomical structures, pathological findings,
    visibility, area ratios, or confidence values.
13. A detected structure does not automatically mean that it is healthy.
14. A structure or finding that is not detected does not prove that
    it is absent from the original image.
15. If segmentation evidence is absent or simulated, explicitly state
    that reliable anatomical interpretation cannot be made.

CLASSIFICATION AND SEGMENTATION RELATIONSHIP:
16. Explain how the classification result relates to the actual
    segmentation evidence, without assuming that both models must
    produce directly corresponding findings.
17. Classification and segmentation provide different types of
    information. Classification describes the overall image category,
    while segmentation identifies the classes or regions recognized
    by the segmentation model.
18. If the classification is "Abnormal" but the segmentation evidence
    does not show a specific finding that could explain the result,
    explicitly explain that the relationship cannot be established
    directly from the available model outputs.
19. In that situation, explain that the segmentation output does not
    provide a specific visible finding, such as detected secretion or
    cerumen, that accounts for the abnormal classification. Only
    mention these findings when they are relevant to the supplied
    segmentation classes and evidence.
20. Do not automatically conclude that the abnormal classification
    is incorrect merely because segmentation does not identify a
    corresponding finding.
21. If segmentation identifies a specific finding, describe it only
    according to the supplied evidence. Do not claim that it is the
    cause of the classification unless the supplied data establishes
    that relationship.
22. If segmentation is absent or simulated, explain that the
    relationship between classification and anatomical findings
    cannot be reliably evaluated.

RECOMMENDED CLINICAL REVIEW:
23. Provide a practical recommendation for further visual verification
    by a qualified healthcare professional.
24. Recommend reviewing the original otoendoscopy image, especially
    the integrity of the tympanic membrane, its color and position,
    and any visible abnormality that may not have been identified
    by the models.
25. Where relevant, recommend checking for visible signs of
    inflammation, secretion, cerumen, or other abnormalities.
    Do not claim that these findings are present unless supported
    by the supplied image or model evidence.
26. Recommend correlating the model outputs with the patient's
    clinical history, symptoms, and physical examination.
27. Do not recommend a specific treatment, medication, or diagnosis.

ANALYSIS LIMITATIONS:
28. Explain the limitations that are relevant to the actual
    examination outputs.
29. Mention moderate or low classification confidence when applicable,
    using the supplied confidence value.
30. Explain that segmentation output alone cannot establish the
    patient's overall clinical condition.
31. If the classification is abnormal but no corresponding
    segmentation finding is identified, state that the specific
    explanation for the classification remains uncertain.
32. Do not repeat the same limitation in several different sentences.

OUTPUT REQUIREMENTS:
33. Return all required fields in the requested JSON schema.
34. Ensure that classification_segmentation_relationship explains
    the relationship between the two model outputs, not merely
    repeats the classification result.
35. Ensure that recommended_clinical_review provides a clear,
    practical paragraph directed at the examining healthcare
    professional.
36. Never fabricate examination findings or clinical conclusions.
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
