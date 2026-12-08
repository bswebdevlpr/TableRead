// LLM 응답 JSON 스키마 (구조화 출력). prompts/judge.md 와 함께 해시 대상이다 (D-015).

const passFail = { type: "string", enum: ["통과", "결함"] } as const;
const judged = (verdict: object) => ({
  type: "object",
  additionalProperties: false,
  required: ["verdict", "reason"],
  properties: { verdict, reason: { type: "string" } },
});

export const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "source_core",
    "guessed_type",
    "sentences",
    "value_delivery",
    "source_cta_quote",
    "call_to_action",
    "hook",
    "flow_duplication",
    "flow_role_match",
  ],
  properties: {
    source_core: { type: "string" },
    guessed_type: { type: "string", enum: ["알리기", "설득하기", "즐기게 하기", "섞임"] },
    sentences: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["scene", "text", "is_proposition", "quotes", "verdict", "reason"],
        properties: {
          scene: { type: "integer" },
          text: { type: "string" },
          is_proposition: { type: "boolean" },
          quotes: { type: "array", items: { type: "string" } },
          verdict: { type: "string", enum: ["통과", "확인불가", "위반"] },
          reason: { type: "string" },
        },
      },
    },
    value_delivery: judged(passFail),
    source_cta_quote: { type: "string" },
    call_to_action: judged({ type: "string", enum: ["통과", "결함", "해당 없음"] }),
    hook: judged(passFail),
    flow_duplication: judged(passFail),
    flow_role_match: judged(passFail),
  },
} as const;

export type Judged<V> = { verdict: V; reason: string };
export type SentenceJudgment = {
  scene: number;
  text: string;
  is_proposition: boolean;
  quotes: string[];
  verdict: "통과" | "확인불가" | "위반";
  reason: string;
};
export type LlmJudgment = {
  source_core: string;
  guessed_type: "알리기" | "설득하기" | "즐기게 하기" | "섞임";
  sentences: SentenceJudgment[];
  value_delivery: Judged<"통과" | "결함">;
  source_cta_quote: string;
  call_to_action: Judged<"통과" | "결함" | "해당 없음">;
  hook: Judged<"통과" | "결함">;
  flow_duplication: Judged<"통과" | "결함">;
  flow_role_match: Judged<"통과" | "결함">;
};

// 구조화 출력이 지켜지지 않았을 때를 대비한 최소 형태 검증 (D-015)
export function validate(x: unknown): string[] {
  const errs: string[] = [];
  const o = x as Record<string, unknown>;
  if (!o || typeof o !== "object") return ["객체가 아니다"];
  for (const k of RESPONSE_SCHEMA.required) if (!(k in o)) errs.push(`없는 키: ${k}`);
  if (!Array.isArray(o.sentences) || o.sentences.length === 0) errs.push("sentences가 비었다");
  for (const k of ["value_delivery", "call_to_action", "hook", "flow_duplication", "flow_role_match"]) {
    const v = o[k] as { verdict?: unknown } | undefined;
    if (!v || typeof v.verdict !== "string") errs.push(`${k}.verdict 없음`);
  }
  return errs;
}
