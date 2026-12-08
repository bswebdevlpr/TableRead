// 키 없이 돌릴 수 있는 코드 검사만 출력한다 (형식·문체·정도 표현·원문 추출 길이).
// 사용: npm run checks -- data/scripts/dev-2.md
import { loadScript, loadSource } from "./script.ts";
import { checkFormat, checkStyle, flagIntensity } from "./checks.ts";

for (const path of process.argv.slice(2)) {
  const script = loadScript(path);
  const source = loadSource(script.slot);
  const style = checkStyle(script);
  console.log(
    JSON.stringify(
      {
        slot: script.slot,
        scenes: script.scenes.map((s) => `${s.index}.${s.role} (${s.seconds}초) ${s.text.slice(0, 30)}…`),
        format: checkFormat(script),
        style: { verdict: style.verdict, applicable: style.applicable, registers: style.registers },
        intensity: flagIntensity(script),
        source_chars: source.text.length,
      },
      null,
      2,
    ),
  );
}
