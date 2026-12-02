/**
 * 국내 유튜브 채널 상위 N개(기본 10,000) 수집 → public/data/channels.json
 *
 * YouTube API 에는 "국가별 구독자 순위" 가 없어서, 큰 채널부터 차례로
 *   - 공개 구독 목록(subscriptions.list, 1 unit)
 *   - 추천 채널 섹션(channelSections.list, 1 unit)
 * 을 따라가며 채널을 발견하고(구독자 많은 채널을 먼저 확장), channels.list(50개당 1 unit)로 구독자를 확인한다.
 * 첫 실행엔 카테고리 키워드 검색(search.list, 100 units)으로 시드를 넓히고,
 * 실행할 때마다 그날의 국내 인기 동영상 차트(videos.list mostPopular, 카테고리별)에 오른 채널도 넣는다.
 *
 * 진행 상태는 scripts/.crawl/state.json 에 저장되어 쿼터가 끝나면 다음 날 이어서 실행된다.
 * 키는 .env 의 YT_API_KEY 에서만 읽고 요청 헤더로만 보낸다.
 *
 *   npm run data:crawl                 # 기본 예산 9,000 units
 *   npm run data:crawl -- --budget=3000
 *   npm run data:crawl -- --build      # API 호출 없이 결과 파일만 다시 생성
 *   npm run data:crawl -- --build --new-min=100000 --top=20000
 *                                      # 지금 있는 채널은 두고 새 채널은 구독자 10만 이상만 추가
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = path.join(__dirname, '.crawl');
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const OUT_FILE = path.resolve(__dirname, '../public/data/channels.json');
const API = 'https://www.googleapis.com/youtube/v3';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const BUDGET = Number(args.budget || 9000);
const TOP_N = Number(args.top || 10000);
const MIN_SUBS = 10000;
/** 버튜버는 작은 채널도 넣는다 (상위 N 명 제한에도 포함되지 않음) */
const VT_MIN_SUBS = Number(args['vt-min'] || 500);
/** 롤 선수 공식 채널은 작아도 넣는다 (extra-handles.json 의 lol 에 지정한 채널만) */
const LOL_MIN_SUBS = 3000;
/** --vt: 버튜버 검색·확장에만 쿼터를 쓴다 */
const VT_ONLY = !!args.vt;
const PARALLEL = 6;

/** 순위 구간(상위 비율) → 레어도. rate 는 뽑기 확률(%) */
const TIERS = [
  { key: 'LR', share: 0.001, rate: 0.5, pt: 150 },
  { key: 'UR', share: 0.005, rate: 1.5, pt: 50 },
  { key: 'SSR', share: 0.03, rate: 6, pt: 20 },
  { key: 'SR', share: 0.1, rate: 12, pt: 10 },
  { key: 'R', share: 0.3, rate: 30, pt: 4 },
  { key: 'N', share: 1, rate: 50, pt: 2 },
];

const PACKS = ['game', 'lol', 'vtuber', 'music', 'entertain', 'knowledge', 'life'];

/** 국적과 상관없이 넣는 채널. pick 은 구독자 수와 상관없이 직접 고른 채널(핸들: 장르), famous 는 범세계적으로 유명한 사람, lol 은 롤로 유명한 사람·팀, vtuber 는 외국 버튜버 대표 */
const EXTRA_HANDLES = JSON.parse(fs.readFileSync(path.join(__dirname, 'extra-handles.json'), 'utf8'));
const PICK_IDS = new Set();
const FAMOUS_IDS = new Set();
const LOL_IDS = new Set();
const VT_EXTRA = new Set();

const SEARCH_SEEDS = [
  '먹방', '게임', '브이로그', '뷰티', '요리', 'K-POP', '예능', '교육', '키즈', '동물',
  '스포츠', '자동차', 'IT 리뷰', '버튜버', '영화 리뷰', 'ASMR', '여행', '뉴스', '댄스', '운동',
  '주식', '코미디', '애니메이션', '웹드라마',
  // 2차: 위 키워드로 안 닿던 분야
  '웹예능', '방송국 공식', '드라마 클립', '연예인 유튜브', '개그맨', '배우 브이로그', '아이돌 개인 채널', '토크쇼',
  '트로트', '발라드 커버', '노래 커버', '힙합', '인디 밴드', '피아노 연주', '보컬 레슨',
  '게임 실황', '마인크래프트', '리그 오브 레전드', '배틀그라운드', '모바일 게임', '스타크래프트', '공포 게임',
  '축구', '야구', '농구', '골프', '헬스', '다이어트', '격투기', '낚시', '캠핑',
  '재테크', '부동산', '경제 뉴스', '시사', '역사', '과학', '공부', '영어 회화', '의사', '법률', '심리학',
  '육아', '가족 브이로그', '커플', '자취', '직장인 브이로그', '대학생', '군대',
  '패션', '메이크업', '인테리어', '살림', '반려견', '고양이', '자동차 리뷰', '스마트폰 리뷰',
  '그림 그리기', '만들기', '장난감', '동요', '웹툰', '몰래카메라', '리액션', '미스터리', '썰',
];

/** 국내 인기 동영상 차트를 볼 카테고리 (영화·자동차·음악·동물·스포츠·여행·게임·인물·코미디·엔터·뉴스·노하우·교육·과학) */
const TRENDING_CATEGORIES = ['1', '2', '10', '15', '17', '19', '20', '22', '23', '24', '25', '26', '27', '28'];

const VT_SEARCH_SEEDS = [
  '버튜버', '버츄얼 유튜버', '버츄얼 스트리머', '버튜버 노래', '버튜버 데뷔',
  '버튜버 게임', '버츄얼 아이돌', '개인세 버튜버', '버튜버 클립', 'VTuber KR',
];

/** 유명 소속·그룹이 빠지지 않도록 이름으로도 한 번씩 찾는다 (관련도순만) */
const VT_NAME_SEEDS = [
  '스텔라이브', '이세계아이돌', '왁타버스', '아이리 칸나', '니지산지 KR', '버추얼 걸그룹', '버추얼 보이그룹', '치지직 버튜버',
];

const SEED_IDS = [
  'UCOmHUn--16B90oW2L6FRR3A', // BLACKPINK
  'UCLkAepWjdylmXSltofFvsYQ', // BANGTANTV
  'UC3IZKseVpdzPSBaWxBxundA', // HYBE LABELS
  'UCEf_Bc-KVd7onSeifS3py9g', // SMTOWN
  'UCaO6TYtlC8U5ttz62hTrZgg', // JYP Entertainment
  'UCweOkPb1wVVH0Q0Tlj4a5Pw', // 1theK
  'UCbD8EppRX3ZwJSou-TVo90A', // Mnet K-POP
  'UCcdwLMPsaU2ezNSJU1nFoBQ', // Pinkfong
];

/** YT_API_KEY, YT_API_KEY_2, ... — 한 키의 쿼터가 끝나면 다음 키로 넘어간다 (BUDGET 은 키마다 적용) */
const KEYS = Object.entries(process.env)
  .filter(([k, v]) => /^YT_API_KEY(_\d+)?$/.test(k) && v)
  .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
  .map(([, v]) => v);
const onlyBuild = !!args.build;
if (!KEYS.length && !onlyBuild) {
  console.error('YT_API_KEY 가 없습니다. .env 에 YT_API_KEY=... 를 넣고 `npm run data:crawl` 로 실행하세요.');
  process.exit(1);
}

class QuotaError extends Error {}

let used = 0;
let usedTotal = 0;
let keyIdx = 0;
const nextKey = (why, from = keyIdx) => {
  if (from !== keyIdx) return;
  keyIdx++;
  used = 0;
  if (keyIdx < KEYS.length) console.log(`  키 ${keyIdx}번 ${why} → 키 ${keyIdx + 1}번으로 계속`);
};
async function yt(endpoint, params, cost = 1) {
  for (;;) {
    if (keyIdx >= KEYS.length) throw new QuotaError('budget');
    if (used + cost > BUDGET) {
      nextKey('예산 도달');
      continue;
    }
    used += cost;
    usedTotal += cost;
    const k = keyIdx;
    const res = await fetch(`${API}/${endpoint}?${new URLSearchParams(params)}`, {
      headers: { 'x-goog-api-key': KEYS[k] },
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    const reason = body?.error?.errors?.[0]?.reason || String(res.status);
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      nextKey('쿼터 소진', k);
      continue;
    }
    if (reason === 'rateLimitExceeded') throw new QuotaError(reason);
    const err = new Error(`${endpoint} ${reason}`);
    err.reason = reason;
    throw err;
  }
}

const load = () => {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return { ch: {}, pending: [], expanded: {}, searched: {} };
  }
};
const S = load();
S.resolved = S.resolved || {};
const save = () => {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.writeFileSync(STATE_FILE, JSON.stringify(S));
};

/** 한글 표기가 없는 국내 기업·키즈 채널 등 휴리스틱으로 못 잡는 채널 */
const KR_ALLOW = new Set(SEED_IDS);

/** 설명에 단서가 없어 키워드로 못 잡는 버츄얼 채널 (scripts/vtuber-ids.json) */
const VT_IDS = new Set(Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, 'vtuber-ids.json'), 'utf8'))));
const VTUBER = new RegExp(
  [
    '버튜버', '버츄얼', '버추얼', '브이튜버', '가상\\s?(유튜버|아이돌|스트리머)', 'v\\s?-?tuber', 'v\\s?streamer',
    'virtual\\s?(youtuber|streamer|idol|artist|singer)', 'live2d', '라이브2d', '개인세', '기업세',
    '(^|[\\s/|·(\\[])(마마|파파|mama|papa|리깅|rigging)\\s*[:：]',
    '스텔라이브', 'stellive', '이세계\\s?아이돌', 'isegye', '이세돌', '왁타버스', 'waktaverse',
    '홀로라이브', 'hololive', 'ホロライブ', '니지산지', 'nijisanji', 'にじさんじ',
    'vshojo', 'phase\\s?connect', 'vspo', 'ぶいすぽ', 'kizuna\\s?ai', 'キズナアイ', '輝夜月',
    'plave', '플레이브', 'vrecord', '브이레코드', 'vlyz',
  ].join('|'),
  'i',
);
const CLIP = /clip|clips|切り抜き|클립|다시보기|fan\s?ch|팬클립/i;
const isVtuber = (id, c) => {
  if (VT_IDS.has(id) || VT_EXTRA.has(id)) return true;
  const head = `${c.t || ''} ${c.h || ''}`;
  if (VTUBER.test(head)) return true;
  const domestic = c.country === 'KR' || HANGUL.test(c.t || '');
  return domestic && VTUBER.test(c.d || '');
};

const HANGUL = /[\uac00-\ud7a3]/;
const KR_HINT = /\bkorea|k-?pop|seoul|대한민국/i;
const isKorean = (id, c) => {
  if (c.t == null || / - (Topic|주제)$/.test(c.t)) return false;
  if (PICK_IDS.has(id)) return true;
  if (FAMOUS_IDS.has(id)) return c.s >= MIN_SUBS;
  if (LOL_IDS.has(id)) return c.s >= LOL_MIN_SUBS;
  if (isVtuber(id, c) && c.s >= VT_MIN_SUBS) {
    const hangul = HANGUL.test(c.t || '');
    const domestic = c.country === 'KR' || hangul || KR_ALLOW.has(id) || VT_IDS.has(id);
    if (domestic || VT_EXTRA.has(id) || !CLIP.test(c.t || '')) return true;
  }
  if (c.s < MIN_SUBS) return false;
  if (KR_ALLOW.has(id)) return true;
  if (c.country && c.country !== 'KR') return false;
  return (
    c.country === 'KR' ||
    c.lang?.startsWith('ko') ||
    HANGUL.test(c.t) ||
    (c.d.match(/[\uac00-\ud7a3]/g) || []).length >= 8 ||
    KR_HINT.test(`${c.t} ${c.d.slice(0, 400)}`)
  );
};

function queue(ids) {
  const pend = new Set(S.pending);
  for (const id of ids) if (id && !S.ch[id] && !pend.has(id)) pend.add(id);
  S.pending = [...pend];
}

async function fetchPending(force = false) {
  while (S.pending.length >= 50 || (force && S.pending.length)) {
    const batch = S.pending.slice(0, 50);
    const r = await yt('channels', {
      part: 'snippet,statistics,topicDetails',
      id: batch.join(','),
      maxResults: '50',
    });
    const got = new Set();
    for (const it of r.items || []) {
      got.add(it.id);
      const sn = it.snippet || {};
      const st = it.statistics || {};
      const th = sn.thumbnails || {};
      const s = st.hiddenSubscriberCount ? 0 : Number(st.subscriberCount || 0);
      const pick = PICK_IDS.has(it.id);
      if (s < VT_MIN_SUBS && !pick) {
        S.ch[it.id] = { kr: false, s, vtc: 1 };
        continue;
      }
      const c = {
        t: sn.title || '',
        d: (sn.description || '').slice(0, 600),
        country: sn.country || '',
        lang: sn.defaultLanguage || '',
        s,
        v: Number(st.viewCount || 0),
        h: sn.customUrl || '',
        i: (th.high || th.medium || th.default || {}).url || '',
        tp: (it.topicDetails?.topicCategories || []).map((u) => u.split('/').pop()),
      };
      if (s < MIN_SUBS && !pick && !isVtuber(it.id, c) && !(LOL_IDS.has(it.id) && s >= LOL_MIN_SUBS)) {
        S.ch[it.id] = { kr: false, s, vtc: 1 };
        continue;
      }
      c.kr = isKorean(it.id, c);
      S.ch[it.id] = c;
    }
    for (const id of batch) if (!got.has(id)) S.ch[id] = { kr: false, s: 0 };
    S.pending = S.pending.slice(batch.length);
  }
}

async function expand(id, pages = 1) {
  const found = [];
  try {
    let pageToken = '';
    for (let p = 0; p < pages; p++) {
      const r = await yt('subscriptions', { part: 'snippet', channelId: id, maxResults: '50', ...(pageToken && { pageToken }) });
      for (const it of r.items || []) found.push(it.snippet?.resourceId?.channelId);
      pageToken = r.nextPageToken;
      if (!pageToken) break;
    }
  } catch (e) {
    if (e instanceof QuotaError) throw e;
  }
  try {
    const r = await yt('channelSections', { part: 'contentDetails', channelId: id });
    for (const it of r.items || []) for (const c of it.contentDetails?.channels || []) found.push(c);
  } catch (e) {
    if (e instanceof QuotaError) throw e;
  }
  S.expanded[id] = 1;
  queue(found);
}

function stateByHandle() {
  const map = new Map();
  for (const [id, c] of Object.entries(S.ch)) {
    const h = (c.h || '').replace(/^@/, '').toLowerCase();
    if (h && c.t) map.set(h, id);
  }
  return map;
}

function takeResolved(group, bucket) {
  const known = stateByHandle();
  const missing = [];
  const handles = EXTRA_HANDLES[group] || [];
  for (const raw of Array.isArray(handles) ? handles : Object.keys(handles)) {
    const key = raw.replace(/^@/, '').toLowerCase();
    const id = known.get(key) || S.resolved[key] || '';
    if (id) bucket.add(id);
    else if (!(key in S.resolved)) missing.push(key);
  }
  return missing;
}

async function resolveMissing(keys, bucket) {
  for (let i = 0; i < keys.length; i += 4) {
    await Promise.all(
      keys.slice(i, i + 4).map(async (key) => {
        try {
          const r = await yt('channels', { part: 'id', forHandle: key });
          const id = r.items?.[0]?.id || '';
          S.resolved[key] = id;
          if (id) bucket.add(id);
          else console.log(`  핸들 없음 @${key}`);
        } catch (e) {
          if (e instanceof QuotaError) throw e;
          console.log(`  핸들 확인 실패 @${key}`);
        }
      }),
    );
  }
  save();
}

async function prepareExtra() {
  const jobs = [
    ['pick', PICK_IDS],
    ['famous', FAMOUS_IDS],
    ['lol', LOL_IDS],
    ['vtuber', VT_EXTRA],
  ];
  const pending = [];
  for (const [group, bucket] of jobs) pending.push([group, bucket, takeResolved(group, bucket)]);
  if (!onlyBuild) {
    for (const [group, bucket, missing] of pending) {
      if (!missing.length) continue;
      console.log(`${group} 핸들 ${missing.length}개 확인`);
      await resolveMissing(missing, bucket);
      takeResolved(group, bucket);
    }
  }
  const left = pending.flatMap(([, , missing]) => missing).filter((key) => !S.resolved[key]);
  console.log(`지정 채널: 직접 ${PICK_IDS.size} · 유명 ${FAMOUS_IDS.size} · 롤 ${LOL_IDS.size} · 버튜버 ${VT_EXTRA.size}${left.length ? ` · 다음 쿼터에 ${left.length}개` : ''}`);
}

const WORLD_SEARCHES = [
  'hololive', 'ホロライブ', 'hololive English', 'nijisanji', 'にじさんじ', 'Nijisanji EN',
  'VShojo', 'ぶいすぽっ！', 'Phase Connect', 'Kizuna AI', 'Gawr Gura', 'Houshou Marine',
  'Usada Pekora', 'Mori Calliope', 'Hoshimachi Suisei', 'Shirakami Fubuki', 'Ironmouse',
  'T1 Faker', 'T1 Zeus', 'T1 Oner', 'Gen.G LoL', 'G2 Esports', 'Cloud9 LoL', 'LCK', 'LoL Esports',
];

async function crawl() {
  queue(SEED_IDS);
  for (const id of PICK_IDS) if (S.ch[id]?.t == null) delete S.ch[id];
  queue([...PICK_IDS, ...FAMOUS_IDS, ...LOL_IDS, ...VT_EXTRA]);
  for (const [id, c] of Object.entries(S.ch)) c.kr = isKorean(id, c);
  try {
    queue(JSON.parse(fs.readFileSync(path.join(__dirname, 'seed-ids.json'), 'utf8')));
  } catch {}
  const stale = Object.entries(S.ch)
    .filter(([, c]) => c.t == null && (c.s >= MIN_SUBS || (c.s >= VT_MIN_SUBS && !c.vtc)))
    .map(([id]) => id);
  if (stale.length) {
    console.log(`예전 기준으로 제외된 ${stale.length.toLocaleString()}개 채널 정보 다시 받기 (버츄얼 여부 확인)`);
    for (const id of stale) delete S.ch[id];
    queue(stale);
  }
  // 버튜버는 관련도순 + 최신순(갓 데뷔한 작은 채널)으로 찾는다
  const searches = [
    ...VT_NAME_SEEDS.map((q) => ({ q, order: 'relevance', key: `vt:${q}:relevance` })),
    ...VT_SEARCH_SEEDS.flatMap((q) => ['relevance', 'date'].map((order) => ({ q, order, key: `vt:${q}:${order}` }))),
    ...(VT_ONLY ? [] : SEARCH_SEEDS.map((q) => ({ q, order: 'viewCount', key: q }))),
  ];
  // 국내 인기 동영상 차트(50개당 1 unit)에 오른 채널. 날마다 바뀌므로 날짜별로 한 번씩 본다
  const today = new Date().toISOString().slice(0, 10);
  for (const cat of VT_ONLY ? [] : TRENDING_CATEGORIES) {
    const key = `trend:${cat}:${today}`;
    if (S.searched[key]) continue;
    let pageToken = '';
    try {
      for (let p = 0; p < 4; p++) {
        const r = await yt('videos', {
          part: 'snippet',
          chart: 'mostPopular',
          regionCode: 'KR',
          videoCategoryId: cat,
          maxResults: '50',
          ...(pageToken && { pageToken }),
        });
        queue((r.items || []).map((it) => it.snippet?.channelId));
        pageToken = r.nextPageToken;
        if (!pageToken) break;
      }
    } catch (e) {
      if (e instanceof QuotaError) throw e;
    }
    S.searched[key] = 1;
  }
  save();
  for (const q of args['no-search'] ? [] : WORLD_SEARCHES) {
    const key = `world:${q}`;
    if (S.searched[key]) continue;
    let r;
    try {
      r = await yt('search', { part: 'snippet', type: 'channel', q, order: 'relevance', maxResults: '25' }, 100);
    } catch (e) {
      if (!(e instanceof QuotaError) || e.message === 'budget') throw e;
      console.log('검색 일일 한도 소진 — 남은 해외 검색은 다음 실행에서 합니다.');
      break;
    }
    queue((r.items || []).map((it) => it.snippet?.channelId));
    S.searched[key] = 1;
    save();
  }
  for (const { q, order, key } of args['no-search'] ? [] : searches) {
    if (S.searched[key]) continue;
    let r;
    try {
      r = await yt(
        'search',
        { part: 'snippet', type: 'channel', q, regionCode: 'KR', relevanceLanguage: 'ko', order, maxResults: '50' },
        100,
      );
    } catch (e) {
      if (!(e instanceof QuotaError) || e.message === 'budget') throw e;
      console.log('검색 일일 한도 소진 — 이번 실행은 검색 없이 진행하고, 다음 실행에서 남은 키워드를 검색합니다.');
      break;
    }
    queue((r.items || []).map((it) => it.snippet?.channelId));
    S.searched[key] = 1;
    save();
  }
  await fetchPending(true);

  let rounds = 0;
  for (;;) {
    // 버츄얼의 구독 목록에는 다른 버츄얼이 많아서 먼저 확장한다
    const vt = ([id, c]) => (isVtuber(id, c) ? 1 : 0);
    const frontier = Object.entries(S.ch)
      .filter(([id, c]) => c.kr && !S.expanded[id] && (!VT_ONLY || vt([id, c])) && (!args.focus || vt([id, c]) || LOL_IDS.has(id) || FAMOUS_IDS.has(id)))
      .sort((a, b) => vt(b) - vt(a) || b[1].s - a[1].s)
      .slice(0, PARALLEL);
    if (!frontier.length) {
      if (!S.pending.length) break;
      await fetchPending(true);
      continue;
    }
    await Promise.all(frontier.map((e) => expand(e[0], vt(e) ? 3 : 1)));
    await fetchPending();
    if (++rounds % 20 === 0) {
      save();
      const kr = Object.values(S.ch).filter((c) => c.kr).length;
      console.log(`  ${usedTotal} units · 국내 채널 ${kr.toLocaleString()}개 발견 · 확장 ${Object.keys(S.expanded).length}`);
    }
  }
}

const PACK_TOPICS = {
  game: /game|Video_game/i,
  music: /music|Music/,
  life: /Food|Lifestyle|Fashion|Physical_attractiveness|Health|Hobby|Pet|Tourism|Vehicle|Sport|football|ball|Boxing|Golf|Mixed_martial|Wrestling/i,
  knowledge: /Knowledge|Technology|Society|Politics|Business|Military|Religion|Science|Education/i,
  entertain: /Entertainment|Film|Humour|Television|Performing_arts/i,
};
const PICK_PACK = Object.fromEntries(Object.entries(EXTRA_HANDLES.pick || {}).map(([h, p]) => [h.toLowerCase(), p]));
function packOf(id, c) {
  const picked = PICK_IDS.has(id) && PICK_PACK[c.h.replace(/^@/, '').toLowerCase()];
  if (PACKS.includes(picked)) return picked;
  if (LOL_IDS.has(id)) return 'lol';
  if (isVtuber(id, c)) return 'vtuber';
  const score = Object.fromEntries(Object.keys(PACK_TOPICS).map((k) => [k, 0]));
  for (const t of c.tp) for (const [k, re] of Object.entries(PACK_TOPICS)) if (re.test(t)) score[k]++;
  if (score.game) return 'game';
  const order = ['music', 'life', 'knowledge', 'entertain'];
  const best = order.reduce((b, k) => (score[k] > score[b] ? k : b), 'entertain');
  return score[best] ? best : 'entertain';
}

function oneLine(d) {
  const line = d
    .split('\n')
    .map((s) => s.replace(/https?:\/\/\S+|\S+@\S+\.\S+/g, '').trim())
    .find((s) => s.length >= 2);
  return (line || '').slice(0, 60);
}

const iconToken = (url) => {
  const m = /^https:\/\/yt3\.ggpht\.com\/([^=]+)=/.exec(url);
  return m ? m[1] : url;
};

/** --new-min=N: 지금 결과 파일에 있는 채널은 그대로 두고, 새로 찾은 채널은 구독자 N 이상인 국내 채널만 넣는다 */
const NEW_MIN = args['new-min'] ? Number(args['new-min']) : 0;
function currentIds() {
  try {
    return new Set(JSON.parse(fs.readFileSync(OUT_FILE, 'utf8')).rows.map((r) => r[0]));
  } catch {
    return null;
  }
}

function build() {
  for (const [id, c] of Object.entries(S.ch)) c.kr = isKorean(id, c);
  const keep = NEW_MIN ? currentIds() : null;
  const listed = (id) => PICK_IDS.has(id) || LOL_IDS.has(id) || FAMOUS_IDS.has(id);
  let general = 0;
  const list = Object.entries(S.ch)
    .filter(([, c]) => c.kr)
    .filter(([id, c]) => !keep || keep.has(id) || listed(id) || (c.s >= NEW_MIN && (c.country === 'KR' || HANGUL.test(`${c.t} ${c.d}`))))
    .sort((a, b) => b[1].s - a[1].s || b[1].v - a[1].v)
    .filter(([id, c]) => isVtuber(id, c) || listed(id) || general++ < TOP_N);
  const n = list.length;
  const cut = TIERS.map((t) => Math.max(1, Math.round(n * t.share)));
  const tierAt = (i) => TIERS[cut.findIndex((c) => i < c)].key;

  const rows = list.map(([id, c], i) => [
    id,
    c.t,
    PACKS.indexOf(packOf(id, c)),
    c.s,
    tierAt(i),
    c.h.replace(/^@/, ''),
    oneLine(c.d),
    iconToken(c.i),
  ]);

  const out = {
    ver: `kr-top-${new Date().toISOString().slice(0, 10)}`,
    date: new Date().toISOString().slice(0, 10),
    packs: PACKS,
    ranks: TIERS.map((t, k) => ({ key: t.key, top: cut[k], rate: t.rate, pt: t.pt })),
    cols: ['id', 'name', 'pack', 'subs', 'rank', 'handle', 'desc', 'icon'],
    rows,
  };
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(out));

  console.log(`\n결과: ${n.toLocaleString()}명 → ${path.relative(process.cwd(), OUT_FILE)}`);
  let prev = 0;
  for (const [k, t] of TIERS.entries()) {
    const a = list[prev]?.[1].s;
    const b = list[cut[k] - 1]?.[1].s;
    if (a != null) console.log(`  ${t.key.padEnd(3)} ${String(cut[k] - prev).padStart(5)}명  순위 ${prev + 1}~${cut[k]}  구독자 ${b.toLocaleString()} ~ ${a.toLocaleString()}`);
    prev = cut[k];
  }
  const pc = Object.fromEntries(PACKS.map((p) => [p, 0]));
  for (const r of rows) pc[PACKS[r[2]]]++;
  console.log('  장르', pc);
}

if (!onlyBuild) {
  try {
    await prepareExtra();
    await crawl();
    console.log('발견 가능한 채널을 모두 확장했습니다.');
  } catch (e) {
    if (!(e instanceof QuotaError)) {
      save();
      throw e;
    }
    console.log(e.message === 'budget' ? `모든 키(${KEYS.length}개)의 예산·쿼터 소진 — 다음 실행에서 이어집니다.` : `YouTube 요청 제한(${e.message}) — 잠시 뒤 다시 실행하세요.`);
  }
  save();
  console.log(`이번 실행 사용량 약 ${usedTotal.toLocaleString()} units`);
} else {
  await prepareExtra();
}
build();
