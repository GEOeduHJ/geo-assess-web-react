import type { EvaluationElement, GradingType, Provider, Rubric, StudentInput } from "../types";

export const MODEL = "gpt-6-luna";
export const GROQ_MODEL = "qwen/qwen3.8-27b";
export const REASONING_EFFORT = "high";

async function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("이미지 파일을 읽지 못했습니다."));
    reader.readAsDataURL(file);
  });
}

function rubricText(rubric: Rubric): string {
  return rubric.elements.map((element) =>
    "평가 요소: " + element.name + " (최대 " + element.max_score + "점)\n" +
    element.criteria.map((criterion) => "  " + criterion.score + "점: " + criterion.description).join("\n")
  ).join("\n\n");
}

function outputSchema(rubric: Rubric) {
  return {
    type: "object",
    additionalProperties: false,
    properties: {
      elements: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            element_name: { type: "string", enum: rubric.elements.map((element) => element.name) },
            score: { type: "integer" },
            reasoning: { type: "string" },
          },
          required: ["element_name", "score", "reasoning"],
        },
      },
      feedback: { type: "string" },
    },
    required: ["elements", "feedback"],
  };
}

export async function gradeStudent(
  provider: Provider,
  apiKey: string,
  type: GradingType,
  rubric: Rubric,
  student: StudentInput,
  referenceImage?: File,
  signal?: AbortSignal,
) {
  const system = type === "map"
    ? "당신은 지리 교과 백지도 답안의 평가자입니다. 모범 답안 이미지와 학생 답안 이미지를 비교하고, 평가 루브릭에 근거해 채점합니다. 이미지에 표시된 위치·범위·방향을 확인하고, 루브릭에 없는 기준을 임의로 추가하지 않습니다. 학생 이름은 판단에 사용하지 않습니다."
    : "당신은 지리 교과 서술형 답안의 평가자입니다. 제공된 답안과 평가 루브릭만 근거로 채점합니다. 기준별 점수와 답안에 드러난 구체적 근거, 학습을 돕는 피드백을 작성합니다. 학생 이름은 판단에 사용하지 않습니다.";

  const prompt = type === "map"
    ? "학생 답안 이미지를 모범 답안과 비교해 평가해 주세요.\n\n평가 루브릭:\n" + rubricText(rubric) + "\n\n이미지 순서: 첫 번째는 모범 답안, 두 번째는 학생 답안입니다. 평가 요소마다 루브릭에 정의된 점수 중 하나를 선택하세요. 판단 근거는 이미지에서 관찰한 특징을 구체적으로 적으세요."
    : "다음 학생 답안을 평가해 주세요.\n\n학생 답안:\n" + student.answer + "\n\n평가 루브릭:\n" + rubricText(rubric) + "\n\n평가 요소마다 루브릭에 정의된 점수 중 하나를 선택하세요. 판단 근거에는 답안의 표현 또는 논리 중 기준과 직접 연결되는 부분을 적으세요.";

  const content: Array<Record<string, unknown>> = [{ type: "input_text", text: prompt }];
  const groqContent: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
  if (type === "map") {
    if (!referenceImage || !student.image) throw new Error("모범 답안과 학생 답안 이미지가 필요합니다.");
    const referenceUrl = await dataUrl(referenceImage);
    const studentUrl = await dataUrl(student.image);
    content.push({ type: "input_image", image_url: referenceUrl, detail: "high" });
    content.push({ type: "input_image", image_url: studentUrl, detail: "high" });
    groqContent.push({ type: "image_url", image_url: { url: referenceUrl } });
    groqContent.push({ type: "image_url", image_url: { url: studentUrl } });
  }

  const isGroq = provider === "groq";
  const response = await fetch(
    isGroq ? "https://api.groq.com/openai/v1/chat/completions" : "https://api.openai.com/v1/responses",
    {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify(isGroq ? {
        model: GROQ_MODEL,
        reasoning_effort: REASONING_EFFORT,
        messages: [
          { role: "system", content: system },
          { role: "user", content: groqContent },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "geography_grading_result",
            strict: true,
            schema: outputSchema(rubric),
          },
        },
        max_completion_tokens: 4096,
      } : {
        model: MODEL,
        reasoning: { effort: REASONING_EFFORT },
        input: [
          { role: "system", content: [{ type: "input_text", text: system }] },
          { role: "user", content },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "geography_grading_result",
            strict: true,
            schema: outputSchema(rubric),
          },
        },
        store: false,
      }),
    },
  );

  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message || (isGroq ? "Groq API 요청을 처리하지 못했습니다." : "OpenAI API 요청을 처리하지 못했습니다."));

  const outputText = isGroq
    ? body.choices?.[0]?.message?.content || ""
    : body.output_text || (body.output || [])
      .flatMap((item: { content?: Array<{ type: string; text?: string }> }) => item.content || [])
      .filter((item: { type: string }) => item.type === "output_text")
      .map((item: { text?: string }) => item.text || "")
      .join("\n");
  if (!outputText) throw new Error("모델 응답에서 채점 결과를 읽지 못했습니다.");

  const parsed = JSON.parse(outputText) as {
    elements: Array<{ element_name: string; score: number; reasoning: string }>;
    feedback: string;
  };
  if (!Array.isArray(parsed.elements) || !parsed.feedback) throw new Error("채점 결과 형식이 올바르지 않습니다.");
  if (parsed.elements.length !== rubric.elements.length) throw new Error("평가 요소 수가 루브릭과 일치하지 않습니다.");

  const scores = rubric.elements.map((element: EvaluationElement) => {
    const item = parsed.elements.find((candidate) => candidate.element_name === element.name);
    const allowed = element.criteria.map((criterion) => criterion.score);
    if (!item || !allowed.includes(item.score) || !item.reasoning?.trim()) {
      throw new Error(element.name + " 평가 결과가 루브릭 기준을 충족하지 않습니다.");
    }
    return { element_name: element.name, score: item.score, max_score: element.max_score, reasoning: item.reasoning };
  });

  return { element_scores: scores, overall_feedback: parsed.feedback };
}
