// 판정 CLI (D-015): ① 입력 → ② 코드 사전검사 → ③ LLM 1회 → ④ 코드 사후확인 → ⑤ 게이트
// 사용: npm run judge -- data/scripts/dev-2.md [더 많은 대본...] [--runs 3] [--label dev]
// 결과: results/<runId>/<slot>-<회차>.json (덮어쓰지 않는다)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { loadScript, loadSource } from "./script.ts";
import { checkFormat, checkStyle, flagIntensity } from "./checks.ts";
import { callJudge } from "./llm.ts";
import { verify, gate } from "./gate.ts";
import { RESPONSE_SCHEMA } from "./schema.ts";

const args = process.argv.slice(2);
const flag = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : dflt;
};
const runs = Number(flag("runs", "1"));
const label = flag("label", "run");
const scripts = args;
if (scripts.length === 0) {
  console.error("사용: npm run judge -- <대본.md...> [--runs N] [--label 이름]");
  process.exit(1);
}

const model = process.env.JUDGE_MODEL ?? "anthropic/claude-opus-5.5";
const effort = process.env.JUDGE_EFFORT ?? "high";
const system = readFileSync("prompts/judge.md", "utf8");
const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const rubricHash = sha(system + JSON.stringify(RESPONSE_SCHEMA));
const runId = `${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}_${label}`;
const dir = `results/${runId}`;
mkdirSync(dir, { recursive: true });

for (const path of scripts) {
  const script = loadScript(path);
  const source = loadSource(script.slot);
  const format = checkFormat(script);
  const style = checkStyle(script);
  const intensity = flagIntensity(script);

  const user = [
    "## 원문",
    source.text,
    "",
    "## 대본 (장면 번호 · 역할 이름 · 화면 표시 초)",
    ...script.scenes.map((s) => `[장면 ${s.index} · ${s.role} · ${s.seconds ?? "?"}초] ${s.text}`),
    "",
    intensity.length
      ? `## 정도 표현 사전에 걸린 장면\n${intensity.map((f) => `장면 ${f.scene}: 「${f.word}」`).join("\n")}`
      : "## 정도 표현 사전에 걸린 장면\n없음",
  ].join("\n");

  for (let runIndex = 1; runIndex <= runs; runIndex++) {
    const out = `${dir}/${script.slot}-${runIndex}.json`;
    if (existsSync(out)) throw new Error(`덮어쓰지 않는다: ${out}`);
    const started = new Date().toISOString();
    const llm = await callJudge({ system, user, model, effort, runId, slot: script.slot, runIndex });

    let verified = null;
    let final;
    if (llm.valid && llm.judgment) {
      verified = verify(source.text, llm.judgment);
      final = { status: "판정됨", ...gate({ format: format.verdict, style: style.verdict, llm: llm.judgment, verified }) };
    } else {
      // 재시도 초과: 무효. 렌더는 보류, 사람 확인 필요 (D-014 재시도 A)
      final = {
        status: "무효",
        render: "보류",
        hold_reasons: ["판정 불가, 사람 확인 필요"],
        quality: null,
        last_error: llm.attempts.at(-1)?.error ?? null,
      };
    }

    const result = {
      meta: {
        run_id: runId,
        slot: script.slot,
        run_index: runIndex,
        model,
        effort,
        started_at: started,
        finished_at: new Date().toISOString(),
        hashes: {
          rubric: rubricHash, // prompts/judge.md + 응답 스키마
          script: sha(script.raw),
          source: sha(source.text),
        },
      },
      stages: {
        input: {
          script_path: script.path,
          source_path: source.path,
          language: script.language,
          scenes: script.scenes,
          source_chars: source.text.length,
        },
        precheck: { format, style, intensity },
        llm: {
          valid: llm.valid,
          attempts: llm.attempts,
          cost_usd: llm.cost_usd,
          judgment: llm.judgment ?? null,
        },
        verify: verified,
        gate: final,
      },
    };
    writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
    const g = final as { render: string; hold_reasons: string[]; quality: string | null; status: string };
    console.log(
      `${script.slot} #${runIndex}: ${g.status} · 렌더 ${g.render}${g.hold_reasons.length ? ` (${g.hold_reasons.join(", ")})` : ""} · 품질 ${g.quality ?? "-"} · $${llm.cost_usd.toFixed(4)}`,
    );
  }
}
console.log(`결과: ${dir}`);
