const https = require('https');
const http = require('http');
const FF = require('../lib/feedfind');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const NEWS_API_KEY = process.env.NEWS_API_KEY;
const GNEWSIO_API_KEY = process.env.GNEWSIO_API_KEY;
const REDDIT_CLIENT_ID = process.env.REDDIT_CLIENT_ID;
const REDDIT_CLIENT_SECRET = process.env.REDDIT_CLIENT_SECRET;
const REDDIT_USER_AGENT = process.env.REDDIT_USER_AGENT || 'web:pln-news-monitor:v1.0';
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY;

// Semua kabupaten/kota di wilayah kerja PLN UIW Papua & Papua Barat, mencakup
// 6 provinsi hasil pemekaran (Papua, Papua Barat, Papua Tengah, Papua Pegunungan,
// Papua Selatan, Papua Barat Daya). Dipakai supaya artikel yang menyebut nama
// kabupaten/kota tanpa kata literal "papua" (mis. berita "PLN Nduga" atau feed
// "Infonesia Maybrat") tetap dianggap relevan, bukan malah ikut kesaring keluar.
const PAPUA_REGION_TERMS = [
  'papua',
  // Papua Barat Daya
  'sorong', 'maybrat', 'tambrauw', 'raja ampat',
  // Papua Barat
  'manokwari', 'arfak', 'bintuni', 'wondama', 'fakfak', 'kaimana',
  // Papua Tengah
  'nabire', 'paniai', 'mimika', 'timika', 'puncak jaya', 'kabupaten puncak', 'dogiyai', 'deiyai', 'intan jaya',
  // Papua Pegunungan
  'jayawijaya', 'wamena', 'lanny jaya', 'nduga', 'mamberamo tengah', 'yalimo', 'tolikara', 'pegunungan bintang', 'yahukimo',
  // Papua Selatan
  'merauke', 'boven digoel', 'mappi', 'asmat',
  // Papua (induk)
  'jayapura', 'keerom', 'sarmi', 'biak', 'supiori', 'waropen', 'mamberamo raya', 'yapen', 'kepulauan yapen',
];

// Cocok per KATA UTUH (bukan potongan kata), supaya "biak", "asmat", "sorong", "mappi" dsb.
// tidak ikut cocok di dalam kata lain.
const PAPUA_REGION_RE = new RegExp('(?<![a-z0-9])(' + PAPUA_REGION_TERMS.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![a-z0-9])');
function matchesPapuaRegion(text) {
  return PAPUA_REGION_RE.test(text);
}
// Media yang memang berbasis Papua walau namanya tidak memuat kata "Papua".
const PAPUA_OUTLET_RE = /jubi|cenderawasih|pasific|pasifik|tabura|seputar papua|radar (sorong|timika|jayapura|manokwari|merauke|biak)/i;

// Cocokkan tiap kata kunci ke teks artikel.
// - "papua" dianggap cocok juga kalau teksnya menyebut nama kabupaten/kota
//   spesifik di wilayah Papua (tidak wajib ada kata literal "papua").
//   regionText (opsional) = teks khusus untuk pemeriksaan wilayah. Dipakai untuk Google News:
//   deskripsinya memuat daftar judul berita TERKAIT dari media lain, jadi nama daerah di situ
//   bukan nama daerah berita itu sendiri.
// - "pln" dianggap cocok juga kalau teksnya menyebut "listrik" (banyak berita
//   soal kelistrikan Papua yang tidak literal menyebut "PLN").
const LISTRIK_RE = /listrik|pln|padam|pemadaman|byarpet|blackout|gardu|trafo|kwh|token/;
function keywordMatch(text, keywords, regionText) {
  return keywords.every(k => {
    if (k === 'papua') return matchesPapuaRegion(regionText != null ? regionText : text);
    if (k === 'pln') return text.includes('pln') || text.includes('listrik');
    // "listrik" juga mencakup istilah yang dipakai media untuk berita yang sama (judul sering tanpa kata "listrik").
    if (k === 'listrik') return LISTRIK_RE.test(text);
    return text.includes(k);
  });
}
// Teks untuk cek wilayah: Google News hanya judul + nama media.
function regionTextFor(a) {
  if (a.origin_api !== 'googlenews') return undefined;
  const src = String(a.source || '');
  return (a.title + ' ' + src + (PAPUA_OUTLET_RE.test(src) ? ' papua' : '')).toLowerCase();
}

// Gerbang wilayah untuk SEMUA jalur (Google News, NewsAPI, feed, Reddit, YouTube).
// Kata kunci umum seperti "tersengat listrik" atau "listrik" tidak memuat nama daerah, jadi tanpa
// gerbang ini berita dari Jawa ikut masuk. Lolos kalau: menyebut wilayah Papua, atau menyebut PLN
// secara harfiah (isu nasional PLN tetap relevan; AI yang menandai cakupannya), atau berasal dari media Papua.
function srcName(a) { return typeof a.source === 'string' ? a.source : ((a.source && a.source.name) || ''); }
function matchArticle(a, keywords) {
  const text = (String(a.title || '') + ' ' + String(a.description || '')).toLowerCase();
  const rt = regionTextFor(a);
  if (!keywordMatch(text, keywords, rt)) return false;
  const gateText = a.origin_api === 'googlenews' ? String(a.title || '').toLowerCase() : text;
  const src = srcName(a);
  return matchesPapuaRegion(rt != null ? rt : text)
    || /(^|[^a-z])pln([^a-z]|$)|persero/.test(gateText)
    || PAPUA_OUTLET_RE.test(src) || /papua/i.test(src);
}

async function fetchUrl(urlStr) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;
    const options = {
      hostname: url.hostname,
      port: url.port || (isHttps ? 443 : 80),
      path: url.pathname + url.search,
      method: 'GET',
      rejectUnauthorized: false,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
      },
      timeout: 8000
    };
    const req = lib.request(options, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchUrl(res.headers.location).then(resolve).catch(reject);
      }
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.end();
  });
}

function parseRSS(xml, feedUrl) {
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/g;
  let match;
  const sourceName = xml.match(/<channel>[\s\S]*?<title>([\s\S]*?)<\/title>/)?.[1]
    ?.replace(/<[^>]+>/g, '')?.trim() || new URL(feedUrl).hostname;

  while ((match = itemRegex.exec(xml)) !== null) {
    const item = match[1];
    const getTag = (tag) => {
      const m = item.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
      return m ? (m[1] || m[2] || '').trim() : '';
    };
    const title = getTag('title');
    const link = getTag('link') || getTag('guid');
    const pubDate = getTag('pubDate');
    const description = getTag('description').replace(/<[^>]+>/g, '').substring(0, 500);
    if (!title || !link) continue;
    items.push({ title, url: link, source: sourceName, published_at: (pubDate && !isNaN(new Date(pubDate))) ? new Date(pubDate).toISOString() : new Date().toISOString(), description, origin_api: 'rss' });
  }
  return items;
}

async function getFeedsFromDB() {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/feeds?select=*&enabled=eq.true`, {
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
    }
  });
  return await response.json();
}

async function fetchFromNewsAPI(keyword) {
  if (!NEWS_API_KEY) return { articles: [], error: 'NEWS_API_KEY tidak diset' };
  try {
    const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(keyword)}&language=id&sortBy=publishedAt&pageSize=100&apiKey=${NEWS_API_KEY}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const data = await response.json();
    if (!response.ok || data.status === 'error') {
      return { articles: [], error: `NewsAPI ${response.status}: ${data.message || data.code || 'unknown error'}` };
    }
    if (!data.articles) return { articles: [], error: null };
    return {
      articles: data.articles.map(a => ({
        title: a.title,
        url: a.url,
        source: a.source?.name || 'NewsAPI',
        published_at: a.publishedAt || new Date().toISOString(),
        description: (a.description || '').substring(0, 500),
        origin_api: 'newsapi'
      })),
      error: null
    };
  } catch (e) {
    return { articles: [], error: 'NewsAPI exception: ' + e.message };
  }
}

async function fetchFromGoogleNewsRSS(keyword) {
  try {
    const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(keyword)}&hl=id&gl=ID&ceid=ID:id`;
    const xml = await fetchUrl(rssUrl);
    const items = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match;
    while ((match = itemRegex.exec(xml)) !== null) {
      const item = match[1];
      const getTag = (tag) => {
        const m = item.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
        return m ? (m[1] || m[2] || '').trim() : '';
      };
      const title = getTag('title');
      const link = getTag('link');
      const pubDate = getTag('pubDate');
      const source = getTag('source');
      let description = getTag('description');
      description = description
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .substring(0, 500);
      if (!title || !link) continue;
      items.push({
        title,
        url: link,
        source: source || 'Google News',
        published_at: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
        description,
        origin_api: 'googlenews'
      });
    }
    return items;
  } catch (e) {
    return [];
  }
}

async function fetchFromGNewsIo(keyword) {
  if (!GNEWSIO_API_KEY) return { articles: [], error: 'GNEWSIO_API_KEY tidak diset' };
  try {
    const url = `https://gnews.io/api/v4/search?q=${encodeURIComponent(keyword)}&lang=id&country=id&max=10&apikey=${GNEWSIO_API_KEY}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const data = await response.json();
    if (!response.ok || data.errors) {
      return { articles: [], error: `GNews.io ${response.status}: ${(data.errors || []).join(', ') || 'unknown error'}` };
    }
    if (!data.articles) return { articles: [], error: null };
    return {
      articles: data.articles.map(a => ({
        title: a.title,
        url: a.url,
        source: a.source?.name || 'GNews.io',
        published_at: a.publishedAt || new Date().toISOString(),
        description: (a.description || '').substring(0, 500),
        origin_api: 'gnewsio'
      })),
      error: null
    };
  } catch (e) {
    return { articles: [], error: 'GNews.io exception: ' + e.message };
  }
}

// ==================== REDDIT (Fase 2: OAuth app-only, gratis, cukup untuk skala kecil-menengah) ====================
let redditTokenCache = { token: null, expiresAt: 0 };

async function getRedditToken() {
  if (!REDDIT_CLIENT_ID || !REDDIT_CLIENT_SECRET) return null;
  if (redditTokenCache.token && Date.now() < redditTokenCache.expiresAt) return redditTokenCache.token;
  try {
    const basicAuth = Buffer.from(`${REDDIT_CLIENT_ID}:${REDDIT_CLIENT_SECRET}`).toString('base64');
    const response = await fetch('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': REDDIT_USER_AGENT
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(8000)
    });
    const data = await response.json();
    if (!data.access_token) return null;
    redditTokenCache = { token: data.access_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
    return data.access_token;
  } catch (e) {
    return null;
  }
}

async function fetchFromReddit(keyword) {
  if (!REDDIT_CLIENT_ID || !REDDIT_CLIENT_SECRET) return { articles: [], error: 'REDDIT_CLIENT_ID/SECRET tidak diset' };
  try {
    const token = await getRedditToken();
    if (!token) return { articles: [], error: 'Gagal ambil token Reddit (cek client id/secret)' };
    const url = `https://oauth.reddit.com/search?q=${encodeURIComponent(keyword)}&sort=new&limit=25&t=month&raw_json=1`;
    const response = await fetch(url, {
      headers: { 'Authorization': `Bearer ${token}`, 'User-Agent': REDDIT_USER_AGENT },
      signal: AbortSignal.timeout(8000)
    });
    const data = await response.json();
    const children = data?.data?.children || [];
    return {
      articles: children.map(c => {
        const p = c.data;
        return {
          title: p.title,
          url: `https://www.reddit.com${p.permalink}`,
          source: `Reddit r/${p.subreddit}`,
          published_at: new Date(p.created_utc * 1000).toISOString(),
          description: (p.selftext || '').substring(0, 500)
        };
      }),
      error: null
    };
  } catch (e) {
    return { articles: [], error: 'Reddit exception: ' + e.message };
  }
}

// ==================== YOUTUBE (Fase 3: YouTube Data API v3, gratis 10.000 unit/hari) ====================
async function fetchFromYouTube(keyword) {
  if (!YOUTUBE_API_KEY) return { articles: [], error: 'YOUTUBE_API_KEY tidak diset' };
  try {
    const publishedAfter = (() => {
      const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString();
    })();
    const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=date&maxResults=50&relevanceLanguage=id&regionCode=ID&publishedAfter=${publishedAfter}&q=${encodeURIComponent(keyword)}&key=${YOUTUBE_API_KEY}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const data = await response.json();
    if (!response.ok || data.error) {
      return { articles: [], error: `YouTube ${response.status}: ${data.error?.message || 'unknown error'}` };
    }
    const items = data.items || [];
    if (!items.length) return { articles: [], error: null };

    // Ambil statistics (view/like/comment count) lewat videos.list — 1 unit per call, jauh lebih murah dari search (100 unit)
    const videoIds = items.map(v => v.id.videoId).filter(Boolean).join(',');
    const statsMap = {};
    if (videoIds) {
      try {
        const statsUrl = `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${videoIds}&key=${YOUTUBE_API_KEY}`;
        const statsResp = await fetch(statsUrl, { signal: AbortSignal.timeout(8000) });
        const statsData = await statsResp.json();
        (statsData.items || []).forEach(v => {
          statsMap[v.id] = {
            view_count: v.statistics?.viewCount != null ? parseInt(v.statistics.viewCount) : null,
            like_count: v.statistics?.likeCount != null ? parseInt(v.statistics.likeCount) : null,
            comment_count: v.statistics?.commentCount != null ? parseInt(v.statistics.commentCount) : null
          };
        });
      } catch (e) {
        // Kalau gagal ambil statistics, tetap lanjut tanpa itu — jangan sampai gagalin seluruh crawl
      }
    }

    return {
      articles: items.map(v => {
        const stats = statsMap[v.id.videoId] || {};
        return {
          title: v.snippet.title,
          url: `https://www.youtube.com/watch?v=${v.id.videoId}`,
          source: `YouTube - ${v.snippet.channelTitle}`,
          published_at: v.snippet.publishedAt,
          description: (v.snippet.description || '').substring(0, 500),
          view_count: stats.view_count ?? null,
          like_count: stats.like_count ?? null,
          comment_count: stats.comment_count ?? null,
          origin_api: 'youtube'
        };
      }),
      error: null
    };
  } catch (e) {
    return { articles: [], error: 'YouTube exception: ' + e.message };
  }
}



// PENTING: crawl.js SENGAJA tidak memanggil Gemini sama sekali. Artikel disimpan
// dengan tone/resume kosong, lalu disapu & dianalisis belakangan oleh
// api/analyze-batch.js (yang punya jeda antar-request sesuai rate limit Gemini).
// Kalau analisis dipaksa dilakukan di sini (per-artikel, sinkron), saat crawl
// dapat banyak artikel sekaligus, requestnya bisa timeout / kena rate limit
// 15 request/menit dari Gemini.

// Deduplikasi kedua: berita yang SAMA dari media yang SAMA tapi beda URL
// (mis. feed langsung "Berita Terkini - ANTARA News" vs Google News "ANTARA News").
// Kunci = judul ternormalisasi (tanpa akhiran " - Nama Media") + inti nama media.
// Berita berjudul sama dari media BERBEDA tetap disimpan (liputan ulang itu data).
function dedupTitleKey(t) {
  let x = String(t || '').toLowerCase();
  const m = x.match(/^(.*\S)\s+[-|–—]\s+([^-|–—]{2,40})$/);
  if (m) x = m[1];
  return x.replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}
function dedupSourceKey(s) {
  return String(s || '').toLowerCase().replace(/berita terkini|terkini|terbaru|\.com|\.id|\.co\.id|\.net|\.org|www\./g, '').replace(/[^a-z0-9]/g, '');
}
function sameOutlet(a, b) { return !!a && !!b && (a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0); }

async function dropNearDuplicates(articles) {
  const out = [], seen = [];
  let existing = [];
  try {
    const since = new Date(Date.now() - 21 * 86400000).toISOString();
    const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=title,source&published_at=gte.${encodeURIComponent(since)}&limit=2000`, {
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` }
    });
    if (r.ok) existing = await r.json();
  } catch (e) { existing = []; }
  const byTitle = new Map();
  const add = (title, source) => {
    const k = dedupTitleKey(title); if (k.length < 15) return;
    if (!byTitle.has(k)) byTitle.set(k, []);
    byTitle.get(k).push(dedupSourceKey(source));
  };
  (Array.isArray(existing) ? existing : []).forEach(e => add(e.title, e.source));
  for (const a of articles) {
    const k = dedupTitleKey(a.title), sk = dedupSourceKey(a.source);
    const hit = k.length >= 15 && (byTitle.get(k) || []).some(x => sameOutlet(x, sk));
    if (hit) continue;
    out.push(a); add(a.title, a.source);
  }
  return out;
}

async function saveToSupabase(articles, keyword) {
  if (!articles.length) return { saved: 0 };
  articles = await dropNearDuplicates(articles);
  if (!articles.length) return { saved: 0 };

  const rows = articles.map(a => ({
    title: a.title,
    url: a.url,
    source: a.source,
    published_at: a.published_at,
    description: a.description || '',
    keyword: keyword,
    tone: '',
    resume: '',
    spokesperson_internal: '',
    spokesperson_internal_stance: '',
    spokesperson_eksternal: '',
    spokesperson_eksternal_stance: '',
    view_count: a.view_count ?? null,
    like_count: a.like_count ?? null,
    comment_count: a.comment_count ?? null,
    origin_api: a.origin_api || null
  }));

  const response = await fetch(`${SUPABASE_URL}/rest/v1/articles?on_conflict=url`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Prefer': 'resolution=ignore-duplicates,return=representation'
    },
    body: JSON.stringify(rows)
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    return { saved: 0, status: response.status, error: errText, analysisFailures: 0 };
  }
  // Dengan return=representation, Supabase cuma ngembaliin baris yang BENERAN
  // masuk baru (yang duplikat dilewatin dan nggak ikut dikembaliin). Jadi ini
  // hitungan artikel baru yang sesungguhnya, bukan jumlah yang dicoba disimpan.
  let inserted = [];
  try { inserted = await response.json(); } catch (e) { inserted = []; }
  return {
    saved: Array.isArray(inserted) ? inserted.length : 0,
    attempted: rows.length,
    status: response.status,
    analysisFailures: 0
  };
}

// Update view/like/comment count untuk video YouTube yang SUDAH ADA di database
// (insert biasa cuma nyimpen baris baru — baris yang url-nya udah ada otomatis di-skip,
// jadi statistiknya nggak pernah ke-update kalau cuma andalin insert doang).
// Sengaja cuma update 3 kolom ini, TIDAK menyentuh tone/resume yang mungkin udah dianalisis.
async function updateYoutubeStats(articles) {
  // Paralel per 10 video (bukan satu-satu) supaya tetap aman dari batas
  // eksekusi 10 detik Vercel Hobby, walau hasil pencarian sampai 50 video.
  let updated = 0;
  let failed = 0;
  const targets = articles.filter(a => !(a.view_count == null && a.like_count == null && a.comment_count == null));
  const CHUNK = 10;
  for (let i = 0; i < targets.length; i += CHUNK) {
    const chunk = targets.slice(i, i + CHUNK);
    const results = await Promise.all(chunk.map(async a => {
      try {
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/articles?url=eq.${encodeURIComponent(a.url)}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify({
            view_count: a.view_count ?? null,
            like_count: a.like_count ?? null,
            comment_count: a.comment_count ?? null
          })
        });
        return resp.ok;
      } catch (e) {
        return false;
      }
    }));
    results.forEach(ok => ok ? updated++ : failed++);
  }
  return { updated, failed };
}

// ==================== MAIN HANDLER ====================

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const secret = req.headers['x-cron-secret'] || req.query.secret;
  if (secret !== process.env.CRON_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const keyword = req.query.keyword || 'PLN Papua';
  const batchSize = parseInt(req.query.batch) || 30;
  const batchIndex = parseInt(req.query.batchIndex) || 0;
  const source = req.query.source || 'feeds';

  try {
    const keywords = keyword.toLowerCase().split(/\s+/).filter(k => k.length > 1);

    // ===== MODE: RADAR (berita umum Papua, di luar konteks PLN) =====
    if (source === 'radar') {
      const radarKeyword = req.query.keyword || 'Papua';
      const [newsApiRes, googleNewsArts, gnewsioRes] = await Promise.all([
        fetchFromNewsAPI(radarKeyword),
        fetchFromGoogleNewsRSS(radarKeyword),
        fetchFromGNewsIo(radarKeyword)
      ]);
      let combined = [...newsApiRes.articles, ...googleNewsArts, ...gnewsioRes.articles];
      const rawTotal = combined.length;

      // Filter ringan: cukup wajib mengandung kata "papua" literal, tanpa syarat topik PLN/listrik
      combined = combined.filter(a => (a.title + ' ' + a.description).toLowerCase().includes('papua'));

      const qDateFrom = req.query.dateFrom;
      const qDateTo = req.query.dateTo;
      const cutoffDate = qDateFrom ? new Date(qDateFrom) : (() => {
        const d = new Date(); d.setDate(d.getDate() - 30); return d;
      })();
      combined = combined.filter(a => new Date(a.published_at) >= cutoffDate);
      if (qDateTo) {
        const toDate = new Date(qDateTo + 'T23:59:59');
        combined = combined.filter(a => new Date(a.published_at) <= toDate);
      }

      function normTitleRadar(t) {
        return t.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 8).join(' ');
      }
      const seen = new Set();
      combined = combined.filter(a => {
        const n = normTitleRadar(a.title);
        if (seen.has(n)) return false;
        seen.add(n);
        return true;
      });

      let saved = 0;
      if (combined.length) {
        const rows = combined.map(a => ({
          title: a.title, url: a.url, source: a.source,
          published_at: a.published_at, description: a.description || ''
        }));
        const resp = await fetch(`${SUPABASE_URL}/rest/v1/papua_radar?on_conflict=url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Prefer': 'resolution=ignore-duplicates,return=representation'
          },
          body: JSON.stringify(rows)
        });
        const savedRows = await resp.json();
        saved = Array.isArray(savedRows) ? savedRows.length : 0;
      }

      return res.status(200).json({
        success: true, source: 'radar', saved,
        funnel: { mentah: rawTotal, lolos_filter_papua: combined.length, tersimpan_baru: saved }
      });
    }

    // ===== MODE: REDDIT (Fase 2) =====
    if (source === 'reddit') {
      const redditRes = await fetchFromReddit(keyword);
      let combined = redditRes.articles;
      const rawTotal = combined.length;

      combined = combined.filter(a => matchArticle(a, keywords));
      const afterKeywordFilter = combined.length;

      const seenUrls = new Set();
      combined = combined.filter(a => {
        if (seenUrls.has(a.url)) return false;
        seenUrls.add(a.url);
        return true;
      });

      const saved = await saveToSupabase(combined, keyword);
      return res.status(200).json({
        success: true, source: 'reddit', saved: saved.saved,
        error: redditRes.error,
        funnel: { mentah: rawTotal, lolos_kata_kunci: afterKeywordFilter, tersimpan_baru: saved.saved }
      });
    }

    // ===== MODE: YOUTUBE (Fase 3) =====
    // ===== MODE: REFRESH STATISTIK YOUTUBE (semua video lama di DB, bukan cuma yang baru ke-search) =====
    if (source === 'youtube-refresh-stats') {
      const batchSize = parseInt(req.query.batch) || 25;
      const offset = parseInt(req.query.offset) || 0;

      const listResp = await fetch(
        `${SUPABASE_URL}/rest/v1/articles?select=id,url&url=ilike.*youtube.com%2Fwatch*&order=id.asc&limit=${batchSize}&offset=${offset}`,
        { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
      );
      const rows = await listResp.json();

      if (!Array.isArray(rows) || !rows.length) {
        return res.status(200).json({ success: true, message: 'Semua video sudah di-refresh statistiknya', updated: 0 });
      }

      const idMap = {};
      rows.forEach(r => {
        const m = r.url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
        if (m) idMap[m[1]] = r;
      });
      const videoIds = Object.keys(idMap);
      const nextOffset = offset + batchSize;

      if (!videoIds.length) {
        return res.status(200).json({ success: true, updated: 0, nextOffset, note: rows.length < batchSize ? 'Selesai' : 'Lanjut' });
      }
      if (!YOUTUBE_API_KEY) {
        return res.status(200).json({ error: 'YOUTUBE_API_KEY tidak diset' });
      }

      let updated = 0, failed = 0;
      try {
        const statsUrl = `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${videoIds.join(',')}&key=${YOUTUBE_API_KEY}`;
        const statsResp = await fetch(statsUrl, { signal: AbortSignal.timeout(8000) });
        const statsData = await statsResp.json();
        if (statsData.error) {
          return res.status(200).json({ error: `YouTube ${statsData.error.message}` });
        }
        for (const v of (statsData.items || [])) {
          const row = idMap[v.id];
          if (!row) continue;
          const patchResp = await fetch(`${SUPABASE_URL}/rest/v1/articles?id=eq.${row.id}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              'apikey': SUPABASE_ANON_KEY,
              'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
              'Prefer': 'return=minimal'
            },
            body: JSON.stringify({
              view_count: v.statistics?.viewCount != null ? parseInt(v.statistics.viewCount) : null,
              like_count: v.statistics?.likeCount != null ? parseInt(v.statistics.likeCount) : null,
              comment_count: v.statistics?.commentCount != null ? parseInt(v.statistics.commentCount) : null
            })
          });
          if (patchResp.ok) updated++; else failed++;
        }
      } catch (e) {
        return res.status(500).json({ error: e.message });
      }

      return res.status(200).json({
        success: true, updated, failed, nextOffset,
        note: rows.length < batchSize ? 'Selesai' : `Masih ada, panggil lagi dengan offset=${nextOffset}`
      });
    }

    if (source === 'youtube') {
      const ytRes = await fetchFromYouTube(keyword);
      let combined = ytRes.articles;
      const rawTotal = combined.length;

      combined = combined.filter(a => matchArticle(a, keywords));
      const afterKeywordFilter = combined.length;

      const seenUrls = new Set();
      combined = combined.filter(a => {
        if (seenUrls.has(a.url)) return false;
        seenUrls.add(a.url);
        return true;
      });

      const saved = await saveToSupabase(combined, keyword);
      const statsUpdate = await updateYoutubeStats(combined);
      return res.status(200).json({
        success: true, source: 'youtube', saved: saved.saved,
        error: ytRes.error || saved.error,
        funnel: { mentah: rawTotal, lolos_kata_kunci: afterKeywordFilter, tersimpan_baru: saved.saved, sudah_ada: Math.max(0, (saved.attempted || 0) - (saved.saved || 0)), statistik_diupdate: statsUpdate.updated, statistik_gagal: statsUpdate.failed }
      });
    }

    // ===== MODE: EXTERNAL =====
    if (source === 'external') {
      const [newsApiRes, googleNewsArts, gnewsioRes] = await Promise.all([
        fetchFromNewsAPI(keyword),
        fetchFromGoogleNewsRSS(keyword),
        fetchFromGNewsIo(keyword)
      ]);
      const newsApiArts = newsApiRes.articles;
      const gnewsioArts = gnewsioRes.articles;

      let combined = [...newsApiArts, ...googleNewsArts, ...gnewsioArts];
      const rawTotal = combined.length;

      combined = combined.filter(a => matchArticle(a, keywords));
      const afterKeywordFilter = combined.length;

      const qDateFrom = req.query.dateFrom;
      const qDateTo = req.query.dateTo;
      const cutoffDate = qDateFrom ? new Date(qDateFrom) : (() => {
        const d = new Date();
        d.setDate(d.getDate() - 30);
        return d;
      })();
      combined = combined.filter(a => new Date(a.published_at) >= cutoffDate);
      if (qDateTo) {
        const toDate = new Date(qDateTo + 'T23:59:59');
        combined = combined.filter(a => new Date(a.published_at) <= toDate);
      }
      const afterDateFilter = combined.length;

      function normalizeTitle(t) {
        return t.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 8).join(' ');
      }
      const seenTitles = new Set();
      combined = combined.filter(a => {
        const norm = normalizeTitle(a.title);
        if (seenTitles.has(norm)) return false;
        seenTitles.add(norm);
        return true;
      });
      const afterDedup = combined.length;

      const saved = await saveToSupabase(combined, keyword);
      const sourceErrors = {};
      if (newsApiRes.error) sourceErrors.newsapi = newsApiRes.error;
      if (gnewsioRes.error) sourceErrors.gnewsio = gnewsioRes.error;

      return res.status(200).json({
        success: true,
        source: 'external',
        total: combined.length,
        saved: saved.saved,
        breakdown: { newsapi: newsApiArts.length, googlenews: googleNewsArts.length, gnewsio: gnewsioArts.length },
        sourceErrors,
        funnel: {
          mentah: rawTotal,
          lolos_kata_kunci: afterKeywordFilter,
          lolos_tanggal: afterDateFilter,
          setelah_dedup: afterDedup,
          tersimpan_baru: saved.saved,
          sudah_ada: Math.max(0, (saved.attempted || 0) - (saved.saved || 0)),
          analisis_gagal: saved.analysisFailures || 0
        },
        error: saved.error || undefined
      });
    }

    // ===== MODE: FEEDS =====
    const allFeeds = await getFeedsFromDB();
    if (!allFeeds.length) {
      return res.status(200).json({ success: true, message: 'No feeds in DB.' });
    }

    const skipInfonesia = req.query.skipInfonesia === 'true';
    const activeFeeds = skipInfonesia ? allFeeds.filter(f => !f.is_infonesia) : allFeeds;

    const start = batchIndex * batchSize;
    const batch = activeFeeds.slice(start, start + batchSize);
    if (!batch.length) {
      return res.status(200).json({ success: true, message: 'All batches processed', total: activeFeeds.length });
    }

    const results = { total: 0, saved: 0, errors: [], batchIndex, totalFeeds: activeFeeds.length };

    await Promise.allSettled(batch.map(async (feed) => {
      try {
        const xml = await fetchUrl(feed.url);
        const isSitemap = FF.looksLikeNewsSitemap(xml);
        const articles = isSitemap ? FF.parseNewsSitemap(xml, feed.url)
          : FF.looksLikeAtom(xml) && !/<item[\s>]/i.test(xml) ? FF.parseAtom(xml, feed.url)
          : parseRSS(xml, feed.url);
        // PENTING: semua feed — termasuk subdomain Infonesia manapun (is_infonesia) —
        // WAJIB lolos filter kata kunci penuh di bawah ini. Jangan buat jalan pintas
        // khusus untuk Infonesia lagi (pernah ada bug: feed is_infonesia cuma dicek
        // mengandung "pln" doang, akibatnya berita PLN di luar Papua ikut kesedot).
        let filtered = articles.filter(a => matchArticle(a, keywords));
        // Sumber sitemap hanya memuat judul. Berita yang judulnya menyebut PLN/listrik tapi daerahnya
        // baru disebut di isi berita ikut diperiksa: ambil ringkasan halamannya (maks 8 per putaran).
        if (isSitemap) {
          const have = new Set(filtered.map(a => a.url));
          const cand = articles.filter(a => !have.has(a.url) && /pln|listrik|kelistrikan/i.test(a.title)).slice(0, 8);
          const fetched = await Promise.all(cand.map(async a => {
            const r = await FF.fetchText(a.url, { timeout: 4000, maxBytes: 600000 });
            if (!r.ok) return null;
            const description = FF.pageDescription(r.body);
            return matchArticle({ ...a, description }, keywords) ? { ...a, description } : null;
          }));
          filtered = filtered.concat(fetched.filter(Boolean));
        }
        // Batas umur berita: feed/sitemap sering memuat arsip lama (mis. sitemap penuh atau feed yang
        // menyertakan berita bertahun-tahun lalu). Tanpa batas ini semuanya ikut tersimpan.
        // Default 30 hari ke belakang; ubah lewat ?days=N atau ?dateFrom=YYYY-MM-DD.
        const feedDays = Math.max(1, parseInt(req.query.days, 10) || 30);
        const feedCutoff = req.query.dateFrom ? new Date(req.query.dateFrom) : new Date(Date.now() - feedDays * 86400000);
        const beforeAge = filtered.length;
        filtered = filtered.filter(a => {
          const t = new Date(a.published_at).getTime();
          return !isNaN(t) && t >= feedCutoff.getTime();
        });
        results.tooOld = (results.tooOld || 0) + (beforeAge - filtered.length);
        results.total += filtered.length;
        if (filtered.length > 0) {
          const saved = await saveToSupabase(filtered, keyword);
          results.saved += saved.saved;
        }
      } catch (e) {
        results.errors.push({ feed: feed.url, error: e.message });
      }
    }));

    return res.status(200).json({ success: true, source: 'feeds', ...results });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
