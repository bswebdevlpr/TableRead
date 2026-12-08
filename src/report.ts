// 5단계: 판정 결과(results/<runId>/*.json)와 본인 라벨(data/labels/*.md)을 대조한다 (D-005·D-016).
// 사용: npm run report -- results/<runId>
// 출력: <runId>/report.json (결과 페이지용), docs/validation-table-<label>.md (문서용). 숫자는 이 스크립트가 결과 파일에서 다시 계산한다.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
if (!dir) {
  console.error("사용: npm run report -- results/<runId>");
  process.exit(1);
}
const ITEMS = ["선", "가치 전달", "행동 유발", "훅", "흐름", "형식"] as const;

function readLabel(slot: string) {
  const md = readFileSync(`data/labels/${slot}.md`, "utf8");
  const row = (prefix: string) => {
    const line = md.split("\n").find((l) => l.startsWith(`| ${prefix}`));
    if (!line) return { value: "", reason: "" };
    const cells = line.split("|").map((c) => c.trim());
    return { value: cells[2], reason: cells[3] };
  };
  const items = Object.fromEntries(ITEMS.map((k) => [k, row(k)]));
  return {
    type: row("목적 유형"),
    render: row("렌더 문턱"),
    quality: row("품질 등급"),
    items: items as Record<(typeof ITEMS)[number], { value: string; reason: string }>,
    summary: md.match(/## 원문 요약 \(본인\)\n+([\s\S]*?)\n## /)?.[1].trim() ?? "",
  };
}

// 본인 항목 라벨에 D-013 규칙을 적용한 렌더·품질 (D-016 결정 7)
function ruleFromLabel(items: Record<string, { value: string }>) {
  const hold =
    items["선"].value !== "통과" ||
    items["형식"].value === "결함" ||
    items["가치 전달"].value === "결함" ||
    items["행동 유발"].value === "결함";
  const render = hold ? "보류" : "통과";
  const quality = render === "통과" && items["훅"].value === "통과" && items["흐름"].value === "통과" ? "좋음" : "보통";
  return { render, quality };
}

const files = readdirSync(dir).filter((f) => /-\d+\.json$/.test(f)).sort();
const bySlot = new Map<string, any[]>();
for (const f of files) {
  const r = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  if (!bySlot.has(r.meta.slot)) bySlot.set(r.meta.slot, []);
  bySlot.get(r.meta.slot)!.push(r);
}

const scripts = [...bySlot.entries()].map(([slot, runs]) => {
  const label = readLabel(slot);
  const rule = ruleFromLabel(label.items);
  const judged = runs.filter((r) => r.stages.gate.status === "판정됨");
  const items = ITEMS.map((k) => {
    const values = judged.map((r) => r.stages.gate.items[k] as string);
    const agree = values.filter((v) => v === label.items[k].value).length;
    return { item: k, label: label.items[k].value, label_reason: label.items[k].reason, judge: values, agree, n: values.length };
  });
  const renders = runs.map((r) => r.stages.gate.render as string);
  const qualities = runs.map((r) => r.stages.gate.quality as string | null);
  return {
    slot,
    runs: runs.length,
    invalid: runs.length - judged.length,
    label_type: label.type.value,
    judge_types: judged.map((r) => r.stages.llm.judgment.guessed_type),
    label_summary: label.summary,
    judge_cores: judged.map((r) => r.stages.llm.judgment.source_core),
    items,
    render: { label_overall: label.render.value, label_rule: rule.render, judge: renders, stable: new Set(renders).size === 1 },
    quality: { label_overall: label.quality.value, label_rule: rule.quality, judge: qualities },
    hold_reasons: runs.map((r) => r.stages.gate.hold_reasons),
    flow_failed: judged.map((r) => r.stages.gate.flow_failed),
    // 불일치 재료: 선이 통과가 아닌 문장, 항목별 판정기 이유
    evidence: judged.map((r) => ({
      run: r.meta.run_index,
      sentences: r.stages.verify.sentences
        .filter((s: any) => s.final !== "통과")
        .map((s: any) => ({ scene: s.scene, text: s.text, llm: s.verdict, final: s.final, downgraded: s.downgraded, quotes: s.quotes, check: s.check, reason: s.reason })),
      reasons: Object.fromEntries(
        ["value_delivery", "call_to_action", "hook", "flow_duplication", "flow_role_match"].map((k) => [k, r.stages.llm.judgment[k]]),
      ),
      cta_quote: r.stages.llm.judgment.source_cta_quote,
    })),
  };
});

// 강등 조건 (D-005 결정 5). 두 라벨 기준(종합 판단 / 항목 라벨+규칙)으로 각각 계산한다
function demotion(basis: "label_overall" | "label_rule") {
  const passLabeled = scripts.filter((s) => s.render[basis] === "통과");
  const holdLabeled = scripts.filter((s) => s.render[basis] === "보류");
  const a = holdLabeled.length === 0 ? "검증되지 않음" : holdLabeled.some((s) => s.render.judge.includes("통과")) ? "해당" : "해당 없음";
  const c = passLabeled.length === 0 ? "검증되지 않음" : passLabeled.every((s) => s.render.judge.every((j) => j === "보류")) ? "해당" : "해당 없음";
  return { a, c, pass_labeled: passLabeled.map((s) => s.slot), hold_labeled: holdLabeled.map((s) => s.slot) };
}
const violLabeled = scripts.filter((s) => s.items.find((i) => i.item === "선")!.label === "위반");
const b =
  violLabeled.length === 0
    ? "검증되지 않음"
    : violLabeled.some((s) => s.items.find((i) => i.item === "선")!.judge.some((v) => v !== "위반"))
      ? "해당"
      : "항목 수준 해당 없음 (같은 문장을 짚었는지는 evidence로 확인)";
const d = scripts.some((s) => !s.render.stable) ? "해당 (불안정 표기)" : "해당 없음";
const report = {
  run_dir: dir,
  generated_at: new Date().toISOString(),
  scripts,
  demotion: { by_label_overall: demotion("label_overall"), by_label_rule: demotion("label_rule"), b, b_scripts: violLabeled.map((s) => s.slot), d },
};
writeFileSync(`${dir}/report.json`, JSON.stringify(report, null, 2) + "\n");

// 문서용 표
const lines: string[] = [];
lines.push(`# 검증 대조표`, ``, `자동 생성: \`npm run report -- ${dir}\` (${report.generated_at}). 손으로 고치지 않는다.`, ``);
lines.push(`## 항목별 일치 (판정기 3회 중 본인 라벨과 같은 횟수)`, ``);
lines.push(`| 대본 | ${ITEMS.join(" | ")} |`, `|---|${ITEMS.map(() => "---").join("|")}|`);
for (const s of scripts) {
  lines.push(`| ${s.slot} | ${s.items.map((i) => `${i.label} → ${i.judge.join("·")} (${i.agree}/${i.n})`).join(" | ")} |`);
}
const tot = scripts.flatMap((s) => s.items);
lines.push(``, `항목 판정 합계: 본인 라벨과 같음 ${tot.reduce((a, i) => a + i.agree, 0)} / ${tot.reduce((a, i) => a + i.n, 0)} (대본 ${scripts.length}개 × 항목 ${ITEMS.length}개 × ${scripts[0]?.runs}회)`);
// 3회 반복은 독립 표본이 아니다. 대본 × 항목 단위(3회 중 다수결)로도 센다
const majority = tot.filter((i) => i.agree * 2 > i.n).length;
lines.push(`대본 × 항목 단위(3회 중 다수결이 본인 라벨과 같음): ${majority} / ${tot.length}. 3회 반복은 흔들림을 보려는 것이라 이 숫자가 표본 수에 맞는 집계다`);
lines.push(``, `## 렌더 문턱 · 품질 등급`, ``, `| 대본 | 렌더: 본인 종합 | 렌더: 본인 항목+규칙 | 렌더: 판정기 | 품질: 본인 종합 | 품질: 본인 항목+규칙 | 품질: 판정기 |`, `|---|---|---|---|---|---|---|`);
for (const s of scripts) {
  lines.push(`| ${s.slot} | ${s.render.label_overall} | ${s.render.label_rule} | ${s.render.judge.join("·")} | ${s.quality.label_overall} | ${s.quality.label_rule} | ${s.quality.judge.join("·")} |`);
}
lines.push(``, `## 강등 조건 (D-005)`, ``);
lines.push(`- a (본인 보류 → 판정기 통과): 종합 기준 ${report.demotion.by_label_overall.a} / 항목+규칙 기준 ${report.demotion.by_label_rule.a}`);
lines.push(`- b (본인이 짚은 선 위반을 놓침): ${b} (대상: ${report.demotion.b_scripts.join(", ") || "없음"})`);
lines.push(`- c (본인 통과 → 판정기 전부 보류): 종합 기준 ${report.demotion.by_label_overall.c} (본인 통과: ${report.demotion.by_label_overall.pass_labeled.join(", ") || "없음"}) / 항목+규칙 기준 ${report.demotion.by_label_rule.c} (본인 통과: ${report.demotion.by_label_rule.pass_labeled.join(", ") || "없음"})`);
lines.push(`- d (3회 판정에서 렌더가 갈림): ${d}`);
// 실행마다 따로 남긴다 (v1 표를 v2가 덮어쓴 일이 있었다, D-019)
const label = dir.replace(/\/$/, "").split("_").pop();
const tablePath = `docs/validation-table-${label}.md`;
writeFileSync(tablePath, lines.join("\n") + "\n");
console.log(lines.join("\n"));
