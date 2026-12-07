// Steam 공식 스토어 API로 게임 정보·사용자 평가·스크린샷 주소를 받아 data/steam.json에 저장합니다.
// 이미지는 내려받지 않고 Steam이 알려 주는 공식 주소만 저장하며, 페이지가 Steam CDN에서 직접 불러옵니다.
//
// 사용하는 공식 엔드포인트
//   - 게임 정보:  https://store.steampowered.com/api/appdetails?appids=ID
//   - 사용자 평가: https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/
//                (2026년 10월 22일에 폐지된 store.steampowered.com/appreviews를 대체한 공식 API, 키 불필요)
//
// 실행: node scripts/fetch-steam.mjs        (Node.js 18 이상)
// 옵션: STEAM_CC=kr STEAM_LANG=koreana 환경 변수로 지역·언어 변경

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CC = process.env.STEAM_CC || 'kr';
const LANG = process.env.STEAM_LANG || 'koreana';
const DELAY_MS = 1600;          // 요청 제한을 피하려고 한 건씩 천천히
const MAX_SHOTS = 6;            // 게임당 스크린샷 수
const MAX_REVIEWS = 3;          // 게임당 한국어 리뷰 발췌 수
const REVIEW_CHARS = 220;       // 리뷰 발췌 최대 글자 수
const UA = { 'User-Agent': 'game-radar/1.1 (+personal info site)' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// HTML·BBCode 태그를 걷어 내고 공백 정리
export const clean = (s) => String(s ?? '')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<[^>]+>/g, '')
  .replace(/\[\/?[a-z0-9*]+(=[^\]]*)?\]/gi, '')
  .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')
  .trim();

export const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

// Steam 카테고리 ID → 플레이 방식
const MODES = { 2: '싱글', 1: '멀티', 49: 'PvP', 36: '온라인 PvP', 9: '협동', 38: '온라인 협동', 24: '분할 화면' };

export function pickDetails(id, d) {
  const p = d.price_overview;
  const rawLangs = String(d.supported_languages ?? '');
  const koIdx = rawLangs.indexOf('한국어');
  const korean = koIdx < 0 ? (/Korean/i.test(rawLangs) ? 'text' : 'none')
    : (/^한국어\s*<strong>\*<\/strong>/.test(rawLangs.slice(koIdx)) ? 'voice' : 'text');
  const cats = (d.categories || []).map((c) => c.id);
  const modes = [...new Set(cats.filter((c) => MODES[c]).map((c) => MODES[c]))];
  return {
    name: d.name,
    header_image: d.header_image,
    capsule_image: d.capsule_image,
    url: `https://store.steampowered.com/app/${id}/`,
    release_date: d.release_date?.date ?? null,
    coming_soon: !!d.release_date?.coming_soon,
    is_free: !!d.is_free,
    price: p ? {
      currency: p.currency, initial: p.initial, final: p.final,
      discount_percent: p.discount_percent, final_formatted: p.final_formatted,
    } : null,
    about: cut(clean(d.short_description), 300),
    genres: (d.genres || []).map((g) => g.description).slice(0, 4),
    developers: (d.developers || []).slice(0, 2),
    publishers: (d.publishers || []).slice(0, 2),
    korean,                       // 'voice' 음성·자막, 'text' 자막·UI, 'none' 미지원
    modes,
    metacritic: d.metacritic?.score ?? null,
    screenshots: (d.screenshots || []).slice(0, MAX_SHOTS).map((s) => ({ thumb: s.path_thumbnail, full: s.path_full })),
  };
}

// review_score(0~9) → Steam 한국어 등급 이름
const SCORE_KO = ['평가 부족', '압도적으로 부정적', '매우 부정적', '부정적', '대체로 부정적', '복합적', '대체로 긍정적', '긍정적', '매우 긍정적', '압도적으로 긍정적'];

export function pickSummary(q) {
  if (!q || !q.total_reviews) return null;
  return {
    score: q.review_score ?? 0,
    label: q.review_score_desc || SCORE_KO[q.review_score] || '',
    total: q.total_reviews,
    positive: q.total_positive,
    pct: Math.round((q.total_positive / q.total_reviews) * 100),
  };
}

export function pickReviews(list) {
  return (list || [])
    .filter((r) => clean(r.review).length >= 20)
    .slice(0, MAX_REVIEWS)
    .map((r) => ({
      up: !!r.voted_up,
      text: cut(clean(r.review), REVIEW_CHARS),
      hours: Math.round((r.author?.playtime_forever ?? 0) / 60),
      helpful: r.votes_up ?? 0,
      date: r.timestamp_created ? new Date(r.timestamp_created * 1000).toISOString().slice(0, 10) : null,
    }));
}

const reviewsUrl = (input) =>
  'https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?input_json=' +
  encodeURIComponent(JSON.stringify({ purchase_type: 1, display_language: LANG, ...input }));

async function getJSON(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function main() {
  const games = JSON.parse(await readFile(join(root, 'data/games.json'), 'utf8'));
  const ids = [...new Set(
    [...games.deals, games.spot, ...games.releases, ...games.upcoming]
      .map((g) => g && g.appid)
      .filter((id) => Number.isInteger(id))
  )];

  let prev = { apps: {} };
  try { prev = JSON.parse(await readFile(join(root, 'data/steam.json'), 'utf8')); } catch {}

  const apps = { ...prev.apps };
  let ok = 0, fail = 0;
  for (const id of ids) {
    const old = apps[id] || {};
    try {
      const json = await getJSON(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=${CC}&l=${LANG}`);
      const entry = json[id];
      if (!entry?.success) throw new Error('success=false (지역 제한 또는 잘못된 ID)');
      const info = pickDetails(id, entry.data);
      await sleep(DELAY_MS);

      // 전체 언어 평가 요약
      let summary = old.reviews ?? null;
      try {
        const all = await getJSON(reviewsUrl({ appid: id, languages: ['all'], num_per_page: 1 }));
        summary = pickSummary(all.response?.query_summary);
      } catch (e) { console.warn(`  · ${id} 평가 요약 실패: ${e.message}`); }
      await sleep(DELAY_MS);

      // 도움이 됐다는 표가 많은 한국어 리뷰
      let ko = old.ko_reviews ?? [];
      let koSummary = old.ko_summary ?? null;
      try {
        // filter 0 = 도움이 됨 순, day_range 0 = 기간 제한 없음
        const kr = await getJSON(reviewsUrl({ appid: id, languages: ['koreana'], filter: 0, day_range: 0, num_per_page: 10 }));
        ko = pickReviews(kr.response?.reviews);
        koSummary = pickSummary(kr.response?.query_summary);
      } catch (e) { console.warn(`  · ${id} 한국어 리뷰 실패: ${e.message}`); }

      apps[id] = { ...info, reviews: summary, ko_summary: koSummary, ko_reviews: ko };
      ok++;
      console.log(`✓ ${id} ${info.name} · ${summary ? `${summary.label} ${summary.pct}%` : '평가 없음'} · 한국어 리뷰 ${ko.length}개`);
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
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
