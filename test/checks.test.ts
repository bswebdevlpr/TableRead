// 코드 검사 단위 사례 (D-018). 사례는 규칙의 정의(D-008·D-010·D-018)에서 만들었고, 검증용 판정 결과에 맞춘 것이 아니다.
// 실행: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerOf, checkFormat, checkStyle, verifyQuote } from "../src/checks.ts";
import type { Script } from "../src/script.ts";

const script = (texts: string[], seconds: (number | null)[], language = "ko"): Script => ({
  path: "t.md",
  slot: "t",
  language,
  raw: "",
  scenes: texts.map((text, i) => ({ index: i + 1, role: i === 0 ? "훅" : "포인트", text, seconds: seconds[i] ?? null })),
});

test("높임 등급 판별", () => {
  assert.equal(registerOf("새 기록이 나왔어요."), "해요체");
  assert.equal(registerOf("올라 9.8%였대요."), "해요체");
  assert.equal(registerOf("쉽지 않죠."), "해요체");
  assert.equal(registerOf("어떻게 생각하시나요?"), "해요체");
  assert.equal(registerOf("출시됩니다."), "하십시오체");
  assert.equal(registerOf("만나 보시겠습니까?"), "하십시오체");
  assert.equal(registerOf("결국 원인은 하나였다."), "반말");
});

test("문체: 장면 사이 높임 등급이 바뀌면 결함, 문장 종류 변화는 허용", () => {
  assert.equal(checkStyle(script(["새로 나왔어요.", "지금 써 보세요."], [5, 5])).verdict, "통과");
  assert.equal(checkStyle(script(["새로 나왔어요.", "출시됩니다."], [5, 5])).verdict, "결함");
});

test("문체: 따옴표 안은 제외", () => {
  assert.equal(checkStyle(script(['그는 "이건 끝났다."라고 말했어요.', "다시 시작했어요."], [5, 5])).verdict, "통과");
});

test("문체: 한국어가 아니면 적용하지 않음", () => {
  assert.equal(checkStyle(script(["起きました。", "分かった。"], [5, 5], "ja")).applicable, false);
});

test("형식 경계: 30~45초", () => {
  assert.equal(checkFormat(script(["a"], [29.9])).verdict, "결함");
  assert.equal(checkFormat(script(["a"], [30])).verdict, "통과");
  assert.equal(checkFormat(script(["a"], [45])).verdict, "통과");
  assert.equal(checkFormat(script(["a"], [45.1])).verdict, "결함");
});

test("형식: 초 표시가 없으면 공백 포함 7자/초로 환산", () => {
  const r = checkFormat(script(["가".repeat(280)], [null]));
  assert.equal(r.basis, "글자 수 ÷ 7");
  assert.equal(r.seconds, 40);
});

const SRC = "갤럭시 S26 FE를 4일 출시한다. 가격은 104만5000원이다. 오픈 후 3일이 전체의 약 53%를 차지해요.";

test("근거 구절: 원문에 있고 숫자가 구절 안에 있으면 통과", () => {
  assert.equal(verifyQuote(SRC, "약 53퍼센트를 차지합니다", ["오픈 후 3일이 전체의 약 53%를 차지해요."]).ok, true);
});

test("근거 구절: 띄어쓰기 차이는 무시 (104만 5000원)", () => {
  assert.equal(verifyQuote(SRC, "104만 5000원에 판매", ["가격은 104만5000원이다."]).ok, true);
});

test("근거 구절: 제품명 안의 숫자(S26)는 수치 주장으로 세지 않음", () => {
  const r = verifyQuote(SRC, "갤럭시 S26 FE는 104만 5000원", ["가격은 104만5000원이다."]);
  assert.deepEqual(r.missingNumbers, []);
  assert.equal(r.ok, true);
});

test("근거 구절: 구절이 원문에 없으면 실패", () => {
  assert.equal(verifyQuote(SRC, "약 53퍼센트", ["전체의 약 53%를 차지했다"]).inSource, false);
});

test("근거 구절: 숫자가 구절에 없으면 실패", () => {
  assert.deepEqual(verifyQuote(SRC, "약 60%를 차지", ["오픈 후 3일이 전체의 약 53%를 차지해요."]).missingNumbers, ["60"]);
});

test("근거 구절: 빈 구절은 실패", () => {
  assert.equal(verifyQuote(SRC, "출시", []).ok, false);
});

test("근거 구절: 숫자는 단위로 비교 (5와 53은 다르다)", () => {
  assert.deepEqual(verifyQuote(SRC, "약 5%를 차지", ["오픈 후 3일이 전체의 약 53%를 차지해요."]).missingNumbers, ["5"]);
});
