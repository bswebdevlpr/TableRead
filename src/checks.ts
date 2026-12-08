// 코드가 맡는 검사 (D-009·D-010): 형식, 문체(높임 등급), 정도·희소성 표현 사전, 근거 구절 확인.
import type { Script } from "./script.ts";
import { normalize } from "./script.ts";

export type Verdict = "통과" | "결함";

// 형식: 화면 표시 초 합계 30~45초. 초 표시가 없으면 한국어 7자/초(공백 포함)로 환산 (D-008·D-010)
export function checkFormat(script: Script) {
  const shown = script.scenes.every((s) => s.seconds !== null);
  const total = shown
    ? script.scenes.reduce((a, s) => a + (s.seconds ?? 0), 0)
    : script.scenes.reduce((a, s) => a + s.text.length, 0) / 7;
  const seconds = Math.round(total * 10) / 10;
  const verdict: Verdict = seconds >= 30 && seconds <= 45 ? "통과" : "결함";
  return { verdict, seconds, basis: shown ? "화면 표시 초 합계" : "글자 수 ÷ 7" };
}

// 문체: 장면 사이에서 높임 등급이 바뀌면 결함. 문장 종류 변화는 허용, 따옴표 안은 제외 (D-010 흐름 ①)
type Register = "해요체" | "하십시오체" | "반말" | "판별 불가";

export function registerOf(sentence: string): Register {
  const s = sentence.replace(/[\s.!?…~]+$/u, "");
  if (/(요)$/u.test(s) || /죠$/u.test(s)) return "해요체";
  if (/(니다|니까|십시오|시오)$/u.test(s)) return "하십시오체";
  if (/(다|야|지|어|아|니|자|냐|라|군|네)$/u.test(s)) return "반말";
  return "판별 불가";
}

export function checkStyle(script: Script) {
  if (script.language !== "ko") {
    return { verdict: "통과" as Verdict, applicable: false, sentences: [], registers: [] as Register[] };
  }
  const sentences = script.scenes.flatMap((scene) =>
    scene.text
      .replace(/["“][^"”]*["”]|['‘][^'’]*['’]/g, "") // 따옴표 안 제외
      .split(/(?<=[.?!])\s+/u)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((text) => ({ scene: scene.index, text, register: registerOf(text) })),
  );
  const registers = [...new Set(sentences.map((s) => s.register).filter((r) => r !== "판별 불가"))];
  const verdict: Verdict = registers.length > 1 ? "결함" : "통과";
  return { verdict, applicable: true, sentences, registers };
}

// 정도·희소성 표현 사전. 걸린 문장은 명제로 분류하라고 LLM에 표시만 한다. 판정은 하지 않는다 (D-010 결정 1)
export const INTENSITY_WORDS = ["역대급", "충격", "유일", "치료", "최초", "최고", "완벽", "무조건", "기적", "폭증", "폭발적", "100%"];

export function flagIntensity(script: Script) {
  return script.scenes.flatMap((s) =>
    INTENSITY_WORDS.filter((w) => s.text.includes(w)).map((word) => ({ scene: s.index, word })),
  );
}

// 근거 구절 확인 (D-009 선): ① 구절이 모두 원문에 있는가 ② 대본 문장의 숫자가 구절들 안에 있는가
// 구절을 여러 개 받는다: 한 문장의 근거가 원문 여러 곳에 흩어진 경우가 있다 (dev-1에서 발견)
export function verifyQuote(sourceText: string, sentence: string, quotes: string[]) {
  const src = normalize(sourceText);
  const present = quotes.filter((q) => q.trim().length > 0);
  const notInSource = present.filter((q) => !src.includes(normalize(q)));
  const inSource = present.length > 0 && notInSource.length === 0;
  // 영문자 바로 뒤에 붙은 숫자(제품명 「S26」 등)는 수치 주장으로 세지 않는다 (D-018)
  const nums = numbersIn(sentence);
  // 숫자 단위로 비교한다. 문자열 포함으로 보면 「5」가 「53」 안에서 맞았다고 나온다 (D-018 단위 사례에서 발견)
  const quoteNums = new Set(present.flatMap(numbersIn));
  const missingNumbers = nums.filter((n) => !quoteNums.has(n));
  return { inSource, notInSource, missingNumbers, ok: inSource && missingNumbers.length === 0 };
}

// 수치 주장으로 셀 숫자. 영문자 바로 뒤에 붙은 숫자(제품명 「S26」 등)는 세지 않는다 (D-018)
function numbersIn(text: string): string[] {
  return (text.match(/(?<![A-Za-z\d.,])\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ""));
}
