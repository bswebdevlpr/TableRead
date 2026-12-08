// 사후 계산 (D-020): 형식을 렌더 문턱에서 뺐다면 렌더가 어떻게 되는가. 검증이 아니다.
// 결과를 본 뒤 만든 규칙이라 같은 데이터로는 아무것도 증명하지 않는다. LLM을 다시 부르지 않고 저장된 판정 결과에서 계산한다.
// 사용: npm run whatif -- results/<runId> [results/<runId> ...]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const dirs = process.argv.slice(2);
const label = (slot: string, item: string) =>
  readFileSync(`data/labels/${slot}.md`, "utf8")
    .split("\n")
    .find((l) => l.startsWith(`| ${item}`))!
    .split("|")[2]
    .trim();

const holdWithout형식 = (items: Record<string, string>) =>
  items["선"] !== "통과" || items["가치 전달"] === "결함" || items["행동 유발"] === "결함" ? "보류" : "통과";

const rows: string[] = [];
for (const dir of dirs) {
  const bySlot = new Map<string, any[]>();
  for (const f of readdirSync(dir).filter((f) => /-\d+\.json$/.test(f)).sort()) {
    const r = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
    if (!bySlot.has(r.meta.slot)) bySlot.set(r.meta.slot, []);
    bySlot.get(r.meta.slot)!.push(r);
  }
  for (const [slot, runs] of bySlot) {
    const judgeNow = runs.map((r) => r.stages.gate.render).join("·");
    const judgeWhatIf = runs.map((r) => (r.stages.gate.status === "판정됨" ? holdWithout형식(r.stages.gate.items) : "보류")).join("·");
    const items = Object.fromEntries(["선", "가치 전달", "행동 유발"].map((k) => [k, label(slot, k)]));
    rows.push(`| ${dir.split("_").pop()} | ${slot} | ${label(slot, "형식")} | ${label(slot, "렌더 문턱")} | ${judgeNow} | ${holdWithout형식(items)} | ${judgeWhatIf} |`);
  }
}
const out = [
  "# 사후 계산: 형식을 렌더 문턱에서 뺐다면",
  "",
  `자동 생성: \`npm run whatif -- ${dirs.join(" ")}\`. 실행 v2의 v2-inform은 원문 추출 결함 실행이고, 재실행은 v2fix다 (D-019). **검증이 아니다.** 결과를 본 뒤 만든 규칙을 같은 데이터에 적용했다 (D-020). 규칙은 D-013 그대로다.`,
  "",
  "| 실행 | 대본 | 형식 (본인) | 렌더: 본인 종합 | 렌더: 판정기 (D-013) | 렌더: 본인 항목, 형식 제외 | 렌더: 판정기, 형식 제외 |",
  "|---|---|---|---|---|---|---|",
  ...rows,
].join("\n");
writeFileSync("docs/whatif-format.md", out + "\n");
console.log(out);
