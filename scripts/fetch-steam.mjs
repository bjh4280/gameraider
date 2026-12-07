// Steam 공식 스토어 API(appdetails)로 게임 정보를 받아 data/steam.json에 저장합니다.
// 이미지는 내려받지 않고, Steam이 알려 주는 공식 이미지 주소만 저장합니다.
// 페이지는 그 주소로 Steam CDN에서 이미지를 직접 불러옵니다(핫링크).
//
// 실행: node scripts/fetch-steam.mjs        (Node.js 18 이상)
// 옵션: STEAM_CC=kr STEAM_LANG=koreana 환경 변수로 지역·언어 변경

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CC = process.env.STEAM_CC || 'kr';
const LANG = process.env.STEAM_LANG || 'koreana';
const DELAY_MS = 1600; // Steam 스토어 API 요청 제한을 피하려고 한 건씩 천천히 요청

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const games = JSON.parse(await readFile(join(root, 'data/games.json'), 'utf8'));
const ids = [...new Set(
  [...games.deals, games.spot, ...games.releases, ...games.upcoming]
    .map((g) => g && g.appid)
    .filter((id) => Number.isInteger(id))
)];

let prev = { apps: {} };
try { prev = JSON.parse(await readFile(join(root, 'data/steam.json'), 'utf8')); } catch {}

export function pick(id, data) {
  const p = data.price_overview;
  return {
    name: data.name,
    header_image: data.header_image,
    capsule_image: data.capsule_image,
    url: `https://store.steampowered.com/app/${id}/`,
    release_date: data.release_date?.date ?? null,
    coming_soon: !!data.release_date?.coming_soon,
    is_free: !!data.is_free,
    price: p ? {
      currency: p.currency,
      initial: p.initial,
      final: p.final,
      discount_percent: p.discount_percent,
      final_formatted: p.final_formatted,
    } : null,
  };
}

const apps = { ...prev.apps };
let ok = 0, fail = 0;
for (const id of ids) {
  const url = `https://store.steampowered.com/api/appdetails?appids=${id}&cc=${CC}&l=${LANG}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'game-radar/1.0 (+personal info site)' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const entry = json[id];
    if (!entry?.success) throw new Error('success=false (지역 제한 또는 잘못된 ID)');
    apps[id] = pick(id, entry.data);
    ok++;
    console.log(`✓ ${id} ${entry.data.name}`);
  } catch (err) {
    fail++;
    console.warn(`✗ ${id} ${err.message} — 이전 값 유지`);
  }
  await sleep(DELAY_MS);
}

const out = { updated: new Date().toISOString(), cc: CC, apps };
await writeFile(join(root, 'data/steam.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`완료: 성공 ${ok}, 실패 ${fail}, 총 ${ids.length}`);
if (ok === 0 && ids.length) process.exitCode = 1;
