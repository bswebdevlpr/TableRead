// 키 없이 돌릴 수 있는 코드 검사만 출력한다 (형식·문체·정도 표현·원문 추출 길이).
// 사용: npm run checks -- data/scripts/dev-2.md
import { loadScript, loadSource } from "./script.ts";
import { checkFormat, checkStyle, flagIntensity } from "./checks.ts";

for (const path of process.argv.slice(2)) {
  const script = loadScript(path);
  // 원문 txt는 저작권 때문에 저장소에 없다. 코드 검사에는 필요 없으므로 없으면 건너뛴다
  let sourceChars: number | null = null;
  try {
    sourceChars = loadSource(script.slot).text.length;
  } catch {}
  const style = checkStyle(script);
  console.log(
    JSON.stringify(
      {
        slot: script.slot,
        scenes: script.scenes.map((s) => `${s.index}.${s.role} (${s.seconds}초) ${s.text.slice(0, 30)}…`),
        format: checkFormat(script),
        style: { verdict: style.verdict, applicable: style.applicable, registers: style.registers },
        intensity: flagIntensity(script),
        source_chars: sourceChars ?? "원문 txt 없음 (data/private/, 저작권)",
      },
      null,
      2,
    ),
  );
}
