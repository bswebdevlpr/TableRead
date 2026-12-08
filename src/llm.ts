// OpenRouter 호출 (D-014): 구조화 출력, 재시도 2회, 무효 처리, 비용 장부·MAX_USD 차단.
import { appendFileSync, existsSync, readFileSync, mkdirSync } from "node:fs";
import { RESPONSE_SCHEMA, validate, type LlmJudgment } from "./schema.ts";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const LEDGER = "results/ledger.jsonl";
// 2026-12-08 21:36 OpenRouter 공개 모델 목록에서 확인한 단가 (USD / 토큰) (D-014)
const PRICE: Record<string, { input: number; output: number }> = {
  "anthropic/claude-opus-5.5": { input: 4e-6, output: 20e-6 },
};
const MAX_ATTEMPTS = 3; // 첫 시도 + 재시도 2회
const TIMEOUT_MS = 300_000;

export type Attempt = {
  n: number;
  ok: boolean;
  error?: string;
  status?: number;
  finish_reason?: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
  cost_usd: number;
  raw_content?: string;
};
export type LlmResult = {
  valid: boolean;
  judgment?: LlmJudgment;
  attempts: Attempt[];
  cost_usd: number;
};

export function spentSoFar(): number {
  if (!existsSync(LEDGER)) return 0;
  return readFileSync(LEDGER, "utf8")
    .split("\n")
    .filter(Boolean)
    .reduce((a, l) => a + (JSON.parse(l).cost_usd ?? 0), 0);
}

export async function callJudge(opts: {
  system: string;
  user: string;
  model: string;
  effort: string;
  runId: string;
  slot: string;
  runIndex: number;
}): Promise<LlmResult> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY 가 없다 (.env)");
  const maxUsd = Number(process.env.MAX_USD ?? "5");
  const price = PRICE[opts.model];
  if (!price) throw new Error(`단가를 모르는 모델: ${opts.model} (src/llm.ts PRICE에 추가)`);

  const attempts: Attempt[] = [];
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    const spent = spentSoFar();
    if (spent >= maxUsd) {
      attempts.push({ n, ok: false, error: `비용 상한 도달: 누적 $${spent.toFixed(4)} ≥ MAX_USD ${maxUsd}`, cost_usd: 0 });
      break;
    }
    const a: Attempt = { n, ok: false, cost_usd: 0 };
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: opts.model,
          messages: [
            { role: "system", content: opts.system },
            { role: "user", content: opts.user },
          ],
          reasoning: { effort: opts.effort },
          max_tokens: 32000,
          response_format: {
            type: "json_schema",
            json_schema: { name: "script_judgment", strict: true, schema: RESPONSE_SCHEMA },
          },
        }),
      });
      a.status = res.status;
      const body = (await res.json()) as any;
      if (body.usage) {
        a.usage = { prompt_tokens: body.usage.prompt_tokens, completion_tokens: body.usage.completion_tokens };
        a.cost_usd = a.usage.prompt_tokens * price.input + a.usage.completion_tokens * price.output;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(body.error ?? body).slice(0, 300)}`);
      const choice = body.choices?.[0];
      a.finish_reason = choice?.finish_reason;
      a.raw_content = choice?.message?.content ?? "";
      if (a.finish_reason && a.finish_reason !== "stop") throw new Error(`finish_reason=${a.finish_reason}`);
      const parsed = JSON.parse(a.raw_content!);
      const errs = validate(parsed);
      if (errs.length) throw new Error(`형태 검증 실패: ${errs.join(", ")}`);
      a.ok = true;
      record(opts, a);
      attempts.push(a);
      return { valid: true, judgment: parsed as LlmJudgment, attempts, cost_usd: total(attempts) };
    } catch (e) {
      a.error = (e as Error).message;
      record(opts, a); // 실패한 호출도 비용에 센다 (D-014)
      attempts.push(a);
    }
  }
  return { valid: false, attempts, cost_usd: total(attempts) };
}

function total(attempts: Attempt[]) {
  return attempts.reduce((s, a) => s + a.cost_usd, 0);
}

function record(opts: { runId: string; slot: string; runIndex: number; model: string }, a: Attempt) {
  mkdirSync("results", { recursive: true });
  appendFileSync(
    LEDGER,
    JSON.stringify({
      at: new Date().toISOString(),
      run_id: opts.runId,
      slot: opts.slot,
      run_index: opts.runIndex,
      attempt: a.n,
      model: opts.model,
      ok: a.ok,
      usage: a.usage ?? null,
      cost_usd: a.cost_usd,
      error: a.error ?? null,
    }) + "\n",
  );
}
