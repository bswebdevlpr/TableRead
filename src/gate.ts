// ④ 코드 사후확인과 ⑤ 게이트 (D-009·D-010·D-013).
import { verifyQuote, type Verdict } from "./checks.ts";
import type { LlmJudgment } from "./schema.ts";

export type LineVerdict = "통과" | "확인불가" | "위반";

// ④ LLM이 「통과」라 한 명제 문장의 근거 구절을 코드가 확인한다. 실패하면 확인불가로 내린다 (D-014 재시도 C)
export function verify(sourceText: string, j: LlmJudgment) {
  const sentences = j.sentences.map((s) => {
    if (!s.is_proposition) return { ...s, check: null, final: "통과" as LineVerdict, downgraded: false };
    const check = verifyQuote(sourceText, s.text, s.quotes);
    const downgraded = s.verdict === "통과" && !check.ok;
    const final: LineVerdict = downgraded ? "확인불가" : s.verdict;
    return { ...s, check, final, downgraded };
  });
  const ctaQuoteInSource =
    j.source_cta_quote === "" ? null : verifyQuote(sourceText, "", [j.source_cta_quote]).inSource;
  return { sentences, cta_quote_in_source: ctaQuoteInSource };
}

export function gate(input: {
  format: Verdict;
  style: Verdict;
  llm: LlmJudgment;
  verified: ReturnType<typeof verify>;
}) {
  const lines = input.verified.sentences.map((s) => s.final);
  const fidelity: LineVerdict = lines.includes("위반") ? "위반" : lines.includes("확인불가") ? "확인불가" : "통과";
  const flowFailed: string[] = [];
  if (input.style === "결함") flowFailed.push("① 문체");
  if (input.llm.flow_duplication.verdict === "결함") flowFailed.push("② 중복");
  if (input.llm.flow_role_match.verdict === "결함") flowFailed.push("③ 역할 이름");

  const items = {
    선: fidelity,
    "가치 전달": input.llm.value_delivery.verdict,
    "행동 유발": input.llm.call_to_action.verdict,
    훅: input.llm.hook.verdict,
    흐름: (flowFailed.length ? "결함" : "통과") as Verdict,
    형식: input.format,
  };

  // 렌더 보류: 선 위반·확인불가, 형식·가치 전달·행동 유발 결함 (D-013)
  const holdReasons: string[] = [];
  if (items.선 !== "통과") holdReasons.push(`선 ${items.선}`);
  if (items.형식 === "결함") holdReasons.push("형식 결함");
  if (items["가치 전달"] === "결함") holdReasons.push("가치 전달 결함");
  if (items["행동 유발"] === "결함") holdReasons.push("행동 유발 결함");
  const render = holdReasons.length ? "보류" : "통과";
  const quality = render === "통과" && items.훅 === "통과" && items.흐름 === "통과" ? "좋음" : "보통";
  return { items, flow_failed: flowFailed, render, hold_reasons: holdReasons, quality };
}
