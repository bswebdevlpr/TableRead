// data/private/<slot>.html 에서 본문을 한 번 뽑아 data/private/<slot>.txt 로 고정한다 (D-015).
// 이미 txt가 있으면 덮어쓰지 않는다. 다시 만들려면 txt를 지우고 돌린다.
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { htmlToText } from "./script.ts";

for (const f of readdirSync("data/private").filter((f) => f.endsWith(".html"))) {
  const out = `data/private/${f.replace(/\.html$/, ".txt")}`;
  if (existsSync(out)) {
    console.log(`건너뜀 (이미 있음): ${out}`);
    continue;
  }
  const text = htmlToText(readFileSync(`data/private/${f}`, "utf8"));
  writeFileSync(out, text + "\n");
  console.log(`${out}: ${text.length}자`);
}
