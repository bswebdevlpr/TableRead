// 대본 파일(data/scripts/*.md)과 원문 스냅샷(data/private/*)을 읽는다.
import { readFileSync, existsSync } from "node:fs";
import { basename } from "node:path";

export type Scene = { index: number; role: string; text: string; seconds: number | null };
export type Script = {
  path: string;
  slot: string; // 파일 이름 (예: val-inform)
  language: string;
  scenes: Scene[];
  raw: string;
};

// 쇼더스 기본 형식에 나온 역할 이름. 화면 복사본에서 장면 경계로 쓴다.
const ROLES = new Set(["훅", "포인트", "통계", "행동 유도", "본문", "인용", "수치", "마무리"]);
// 화면 복사본에 섞이는 쇼더스 화면 문구. 「여기에 섹션 추가」는 v2-inform 복사본에서 발견 (D-019)
const UI_LINES = new Set(["읽는 법", "확정 준비", "되돌리기", "처음 상태로", "여기에 섹션 추가"]);

export function loadScript(path: string): Script {
  const raw = readFileSync(path, "utf8");
  const slot = basename(path, ".md");
  const fm = raw.match(/^---\n([\s\S]*?)\n---/);
  const language = fm?.[1].match(/^language:\s*(\S+)/m)?.[1] ?? "ko";
  const body = raw
    .replace(/^---\n[\s\S]*?\n---/, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  const scenes: Scene[] = [];
  let role = "";
  let pending: string[] = [];
  for (const line of body.split("\n").map((l) => l.trim())) {
    if (!line || UI_LINES.has(line)) continue;
    if (ROLES.has(line)) {
      role = line;
      continue;
    }
    const sec = line.match(/^약\s*([\d.]+)\s*초$/);
    if (sec) {
      scenes.push({
        index: scenes.length + 1,
        // 첫 장면 역할 이름이 복사 범위에서 빠진 경우가 있다 (val-inform). 첫 순서는 훅으로 고정이다 (D-008)
        role: role || (scenes.length === 0 ? "훅" : "(없음)"),
        text: pending.join(" "),
        seconds: Number(sec[1]),
      });
      pending = [];
      role = "";
      continue;
    }
    pending.push(line);
  }
  if (scenes.length === 0) throw new Error(`장면을 찾지 못했다: ${path}`);
  return { path, slot, language, scenes, raw };
}

// 판정기는 고정된 원문 txt만 읽는다 (D-015). txt는 src/extract-source.ts 로 HTML에서 한 번 만든다.
// 이미지 안의 내용은 들어오지 않는다 (D-011).
export function loadSource(slot: string): { path: string; text: string } {
  const path = `data/private/${slot}.txt`;
  if (!existsSync(path)) throw new Error(`원문 txt가 없다: ${path} (npm run extract 로 만든다)`);
  return { path, text: readFileSync(path, "utf8") };
}

function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

export function htmlToText(html: string): string {
  const cleaned = html.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, "");
  const blocks = [...cleaned.matchAll(/<(p|h1|h2|h3|h4|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map((m) => decode(m[2].replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim())
    .filter((t) => t.length >= 15);
  // 본문을 <p> 없이 <br>로 나누는 페이지가 있다 (v2-inform 노컷뉴스, D-019).
  // <br>로 나뉜 긴 줄도 뽑는다. 메뉴 같은 짧은 줄은 길이로 거른다
  const brLines = [...cleaned.matchAll(/<br\s*\/?>([^<]{40,})/gi)]
    .map((m) => decode(m[1]).replace(/\s+/g, " ").trim())
    .filter((t) => t.length >= 40);
  // 같은 문단이 여러 번 나오는 페이지가 있다 (요약 박스 등)
  return [...new Set([...blocks, ...brLines])].join("\n");
}

export function normalize(s: string): string {
  return s.replace(/[\s ]+/g, "").replace(/[“”"'‘’「」]/g, "");
}
