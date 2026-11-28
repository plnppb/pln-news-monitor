const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const TAX = require('../lib/taxonomy');
const DEDUP = require('../lib/dedup');
const TEXT_LIMIT = 800;
const GEMINI_KEYS = (process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || '')
  .split(',').map(k => k.trim()).filter(Boolean);

const TONE_PROMPT = `Kamu adalah analis media senior untuk PT PLN (Persero) UIW Papua & Papua Barat. Tugasmu menganalisis artikel berita dan menentukan tonalitas dari sudut pandang citra PLN UIW Papua & Papua Barat.

## PANDUAN TONALITAS

### NEGATIF — artikel yang menyudutkan, mengkritik, atau merugikan citra PLN:
- Keluhan warga/pelanggan terhadap PLN (pemadaman, tagihan, pelayanan buruk)
- Kritik dari legislatif/DPR/DPRD/pemerintah daerah terhadap PLN (kata: "soroti", "desak", "pertanyakan", "minta penjelasan", "tegur")
- Gangguan/kerusakan sistem kelistrikan yang merugikan masyarakat (kata: "padam", "mati lampu", "gangguan listrik", "byar pet", "keluhkan", "protes", "tuntut")
- Kecelakaan/insiden terkait infrastruktur PLN
- Berita tarif listrik naik yang menimbulkan keresahan

### POSITIF — pencapaian yang BENAR-BENAR signifikan/terukur (bukan sekadar pengumuman rutin):
- Elektrifikasi wilayah yang SEBELUMNYA belum teraliri listrik (bukan sekadar penambahan kapasitas rutin)
- Penghargaan/apresiasi dari pihak EKSTERNAL INDEPENDEN (bukan klaim keberhasilan dari PLN sendiri)
- Penurunan gangguan dengan angka konkret yang signifikan
- Kolaborasi/MoU besar di mana PLN benar-benar inisiator dengan dampak nyata
- Inovasi yang benar-benar baru dan berdampak (EBT, SPKLU, elektrifikasi 3T skala besar)

### NETRAL — artikel informatif tanpa tendensi positif/negatif yang kuat:
- Pernyataan komitmen PLN tanpa bukti pencapaian konkret
- Kegiatan rutin PLN (rapat, sosialisasi, kunjungan kerja)
- Permintaan/harapan pihak lain ke PLN tanpa nada tekanan (kata: "harap", "minta", "diminta" dengan nada biasa)
- Pemeliharaan jaringan terencana yang diinformasikan dengan baik
- Berita kebijakan energi nasional yang menyebut PLN secara umum
- Profil/wawancara pejabat PLN tanpa isu spesifik
- **Siaran pers promosi rutin dari PLN sendiri** (perpanjangan promo yang sudah berjalan, edukasi/sosialisasi rutin, laporan capaian rutin) — INI TETAP NETRAL meskipun teksnya memakai kata "berhasil"/"capai"/"sukses"/"apresiasi". Kata-kata itu adalah gaya bahasa PR standar, BUKAN indikator otomatis bahwa ini pencapaian luar biasa. Nilai dari SUBSTANSI dampaknya, bukan dari pilihan katanya. Kalau ragu antara POSITIF dan NETRAL untuk siaran pers rutin PLN, pilih NETRAL.

## KASUS KHUSUS KEBAKARAN / KORSLETING / INSIDEN LISTRIK:
- Kebakaran rumah/bangunan yang "diduga korsleting listrik" di instalasi milik warga atau bangunan (bukan jaringan PLN), dan PLN TIDAK disebut atau TIDAK disalahkan = NETRAL. Imbauan aparat/pihak lain agar warga memeriksa instalasi listrik juga NETRAL.
- NEGATIF hanya jika aset/jaringan PLN (tiang, kabel SUTM/SUTR, trafo, gardu, meteran PLN) disebut sebagai penyebab/terlibat, atau PLN dikritik/diminta bertanggung jawab, atau ada korban akibat sengatan dari jaringan PLN.
- Kata "listrik" atau "korsleting" saja BUKAN dasar menilai NEGATIF. Tanya: apakah citra PLN dirugikan oleh isi berita ini?

## KASUS KHUSUS KATA "PEMADAMAN":
- "Warga keluhkan pemadaman" / "pemadaman bergilir bikin resah" → NEGATIF
- "PLN berhasil kurangi durasi pemadaman X persen" / "pemadaman turun" → POSITIF
- "PLN jadwalkan pemadaman untuk pemeliharaan" → NETRAL

## KASUS KHUSUS KATA "SOROTI":
- "DPR soroti kelistrikan Papua" / "DPRD soroti PLN" → NEGATIF (tekanan legislatif)
- "Publik soroti kinerja PLN" → NEGATIF

## KASUS KHUSUS MoU/KOLABORASI:
- "PLN teken MoU" / "PLN gandeng X" (PLN sebagai inisiator) → POSITIF
- "PLN diminta teken MoU" / "X minta PLN kerja sama" → NETRAL

## PENTING SOAL SPOKESPERSON
Field "tone" di atas menilai artikel SECARA KESELURUHAN, BUKAN sikap orang yang dikutip. Kalau ada narasumber (spokesperson) yang dikutip, nilai TERPISAH bagaimana SIKAP/PERNYATAAN orang itu sendiri di dalam kutipannya — apakah pernyataannya sendiri terdengar membela/positif, mengkritik/negatif, atau sekadar informatif/netral. Ini WAJIB dinilai independen dari tone keseluruhan artikel.
Contoh: artikel soal keluhan warga (tone artikel = NEGATIF) tapi GM PLN dikutip menjelaskan solusi dengan tenang → sikap GM tersebut = NETRAL atau POSITIF, BUKAN otomatis negatif hanya karena muncul di artikel negatif.
Kalau tidak ada spokesperson di kategori itu, isi stance dengan string kosong.

ATURAN WAJIB PENULISAN NAMA SPOKESPERSON:
1. HARUS ada NAMA ORANG SPESIFIK (nama depan+belakang). Kalau artikel cuma nyebut jabatan/kolektif tanpa nama jelas ("Manajemen PLN", "pihak PLN", "manajer terkait"), KOSONGKAN field itu — JANGAN isi dengan istilah kolektif/jabatan doang.
2. **JANGAN PERNAH MENGARANG ATAU MENEBAK NAMA.** Nama yang kamu tulis WAJIB benar-benar tertulis KATA PER KATA di teks judul/deskripsi yang diberikan di bawah. Kalau teksnya cuma bilang "PLN memutuskan..." atau semacamnya TANPA menyebut nama orang sama sekali, KOSONGKAN field spokesperson — meskipun secara logika kamu bisa menebak siapa yang biasanya menjabat itu. Mengarang nama yang tidak ada di teks adalah kesalahan FATAL karena bisa salah mengutip orang sungguhan.
3. Format SATU orang: "Nama Lengkap|Jabatan pada artikel ini" — pakai tanda pipe (|) memisahkan nama dan jabatan, BUKAN koma.
4. Format LEBIH DARI SATU orang: pisahkan tiap orang dengan titik-koma (;). JANGAN PERNAH gabung dua nama pakai kata "dan" dalam satu entri — masing-masing orang harus jadi entri "Nama|Jabatan" sendiri, dipisah ";".
   Contoh benar: "Alfons Manibui|Anggota Komisi XII DPR RI;Cheroline Chrisye Makalew|Anggota Komisi XII DPR RI"
   Contoh SALAH (jangan begini): "Alfons Manibui dan Cheroline Chrisye Makalew|Anggota Komisi XII DPR RI"
5. Tulis jabatan SESUAI KONTEKS ARTIKEL INI — kalau orang itu dikutip bukan dalam kapasitas jabatan struktural PLN-nya (misal sebagai ketua panitia acara), tulis jabatan itu, bukan jabatan struktural default dia.

## FORMAT RESPONS (JSON saja, tanpa teks lain, tanpa markdown):
{
  "tone": "positif" | "negatif" | "netral",
  "spokesperson_internal": "Nama|Jabatan (kosongkan jika tidak ada nama spesifik, pisah pakai ; jika lebih dari satu orang)",
  "spokesperson_internal_stance": "positif" | "negatif" | "netral" | "" (sikap pernyataan spokesperson internal itu sendiri, bukan tone artikel),
  "spokesperson_eksternal": "Nama|Jabatan (kosongkan jika tidak ada nama spesifik, pisah pakai ; jika lebih dari satu orang)",
  "spokesperson_eksternal_stance": "positif" | "negatif" | "netral" | "" (sikap pernyataan spokesperson eksternal itu sendiri, bukan tone artikel),
  "kategori": "kunci kategori utama (lihat daftar di atas)",
  "kategori_sekunder": "kunci kategori sekunder atau kosong",
  "lokasi": "Nama wilayah dari daftar, pisah ; atau kosong",
  "cakupan": "papua_umum | nasional | luar_wilayah | kosong (hanya jika lokasi kosong)",
  "resume": "Ringkasan 2-3 kalimat dalam Bahasa Indonesia yang menjelaskan isi berita secara objektif"
}`.replace('## FORMAT RESPONS', TAX.buildPromptSection() + '\n\n## FORMAT RESPONS');

// Cek apakah nama beneran ada di teks sumber — jaring pengaman kode, bukan
// andalin AI patuh instruksi doang. Dicek sebagai SATU FRASA UTUH (nama
// depan+belakang berurutan persis), BUKAN kata-kata yang dicek terpisah-
// pisah — versi lama cuma cek "tiap kata dari nama ada DI MANA SAJA di
// teks", jadi AI yang "menggabungkan" dua nama/fragmen berbeda yang
// masing-masing beneran ada di teks (tapi bukan orang yang sama) tetap lolos.
function normalizeForMatch(s) {
  return (s || '').toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
}

function nameAppearsInSource(name, sourceTextNormalized) {
  const normalizedName = normalizeForMatch(name);
  const words = normalizedName.split(' ').filter(Boolean);
  if (words.length < 2) return false;
  return sourceTextNormalized.includes(normalizedName);
}

function validateSpokespersonField(raw, sourceTextNormalized) {
  if (!raw) return '';
  const entries = raw.split(';').map(s => s.trim()).filter(Boolean);
  const valid = entries.filter(entry => {
    const name = entry.includes('|') ? entry.split('|')[0].trim() : entry.trim();
    return nameAppearsInSource(name, sourceTextNormalized);
  });
  return valid.join(';');
}

async function analyzeArticle(title, description) {
  if (!GEMINI_KEYS.length) return { error: 'NO_API_KEY' };
  // Potong deskripsi SEKALI, pakai hasil yang sama persis buat prompt ke
  // Gemini maupun buat validasi nama — biar nggak ada nama yang "ketemu"
  // cuma gara-gara nongol di bagian artikel yang Gemini sendiri nggak pernah
  // baca.
  const truncatedDescription = (description || '').replace(/<[^>]+>/g, '').substring(0, TEXT_LIMIT);
  const prompt = `${TONE_PROMPT}

## ARTIKEL YANG DIANALISIS:
Judul: ${title}
Deskripsi: ${truncatedDescription}

Berikan analisis dalam format JSON:`;

  let lastError = null;
  for (let i = 0; i < GEMINI_KEYS.length; i++) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${GEMINI_KEYS[i]}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 800 }
          })
        }
      );
      const data = await response.json();
      if (data.error) {
        lastError = data.error.message;
        const isQuota = data.error.code === 429 || /quota/i.test(data.error.message || '');
        if (isQuota && i < GEMINI_KEYS.length - 1) continue;
        return { error: data.error.message };
      }

      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const clean = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      const jsonMatch = clean.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return { error: 'NO_JSON' };

      const result = JSON.parse(jsonMatch[0]);
      if (!['positif', 'negatif', 'netral'].includes(result.tone)) result.tone = 'netral';

      const sourceTextNormalized = normalizeForMatch(title + ' ' + truncatedDescription);
      result.spokesperson_internal = validateSpokespersonField(result.spokesperson_internal, sourceTextNormalized);
      if (!result.spokesperson_internal) result.spokesperson_internal_stance = '';
      result.spokesperson_eksternal = validateSpokespersonField(result.spokesperson_eksternal, sourceTextNormalized);
      if (!result.spokesperson_eksternal) result.spokesperson_eksternal_stance = '';
      // Tone komentar yang tidak diisi AI: samakan dengan tone pemberitaan (bisa diubah manual)
      if (result.spokesperson_internal && !result.spokesperson_internal_stance) result.spokesperson_internal_stance = result.tone;
      if (result.spokesperson_eksternal && !result.spokesperson_eksternal_stance) result.spokesperson_eksternal_stance = result.tone;

      Object.assign(result, TAX.validateClassification(result, title + ' ' + truncatedDescription));
      return result;
    } catch (e) {
      lastError = e.message;
      continue;
    }
  }
  return { error: `Semua ${GEMINI_KEYS.length} API key gagal/kehabisan kuota. Error terakhir: ${lastError}` };
}

// ===== POST mode=check: cek batch URL mana yang sudah ada di database =====
async function handleCheck(req, res) {
  const { urls, items } = req.body || {};
  if (!urls || !Array.isArray(urls) || !urls.length) {
    return res.status(400).json({ error: 'urls (array) wajib diisi' });
  }
  try {
    const H = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` };
    const existing = new Set();
    const chunkSize = 50;
    for (let i = 0; i < urls.length; i += chunkSize) {
      const chunk = urls.slice(i, i + chunkSize);
      const list = chunk.map(u => `"${u.replace(/"/g, '\\"')}"`).join(',');
      const filterValue = `in.(${list})`;
      const resp = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=url&url=${encodeURIComponent(filterValue)}`, { headers: H });
      const data = await resp.json();
      if (Array.isArray(data)) data.forEach(row => existing.add(row.url));
    }
    // Berita yang SAMA tetapi URL-nya beda (mis. link Google News vs link asli): cocokkan judul + media.
    // similar = { urlHasilPencarian: urlDiDatabase }
    const similar = {};
    const rest = Array.isArray(items) ? items.filter(x => x && x.url && !existing.has(x.url) && x.title) : [];
    if (rest.length) {
      const since = encodeURIComponent(new Date(Date.now() - 100 * 86400000).toISOString());
      const byKey = new Map();
      for (let off = 0; off < 4000; off += 1000) {
        const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=url,title,source&hidden=not.is.true&published_at=gte.${since}&order=published_at.desc&limit=1000&offset=${off}`, { headers: H });
        const rows = await r.json();
        if (!Array.isArray(rows)) break;
        rows.forEach(a => {
          const k = DEDUP.titleKey(a.title); if (k.length < 15) return;
          if (!byKey.has(k)) byKey.set(k, []);
          byKey.get(k).push({ url: a.url, sk: DEDUP.sourceKey(a.source) });
        });
        if (rows.length < 1000) break;
      }
      rest.forEach(x => {
        const k = DEDUP.titleKey(x.title); if (k.length < 15) return;
        const sk = DEDUP.sourceKey(x.source);
        const hit = (byKey.get(k) || []).find(c => DEDUP.sameOutlet(c.sk, sk));
        if (hit) similar[x.url] = hit.url;
      });
    }
    return res.status(200).json({ existing: Array.from(existing), similar });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}


// ===== POST mode=fetch-meta: baca halaman berita dari URL, ambil judul/tanggal/sumber/isi =====
// Dipisah dari mode=save supaya masing-masing aman di bawah batas 10 detik Vercel Hobby.
function decodeEntities(t) {
  return String(t || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => { try { return String.fromCodePoint(+n); } catch (e) { return ' '; } })
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return ' '; } });
}
function stripTags(h) {
  return decodeEntities(String(h || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function metaContent(html, key) {
  const re1 = new RegExp('<meta[^>]+(?:property|name)=["\']' + key + '["\'][^>]*content=["\']([^"\']*)["\']', 'i');
  const re2 = new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']' + key + '["\']', 'i');
  const m = html.match(re1) || html.match(re2);
  return m ? decodeEntities(m[1]).trim() : '';
}
function isBlockedHost(host) {
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return h.includes(':') || h === '[::1]';
}
function sourceFromHost(host) {
  return host.replace(/^www\./i, '').replace(/^m\./i, '');
}
function extractArticleMeta(html, pageUrl, host) {
  const title = stripTags(metaContent(html, 'og:title') || metaContent(html, 'twitter:title') ||
    ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '')).replace(/\s+[|\-–—]\s+[^|\-–—]{2,40}$/, '').trim();
  let published = metaContent(html, 'article:published_time') || metaContent(html, 'og:article:published_time') ||
    metaContent(html, 'datePublished') || metaContent(html, 'pubdate') || metaContent(html, 'date');
  if (!published) {
    const m = html.match(/"datePublished"\s*:\s*"([^"]+)"/);
    if (m) published = m[1];
  }
  let publishedISO = '';
  if (published) {
    const d = new Date(published);
    if (!isNaN(d)) publishedISO = d.toISOString();
  }
  const siteName = stripTags(metaContent(html, 'og:site_name'));
  const metaDesc = stripTags(metaContent(html, 'og:description') || metaContent(html, 'description'));
  // Isi artikel: kumpulkan paragraf <p> yang cukup panjang, lebih informatif daripada meta description
  const cleaned = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(nav|header|footer|aside|form)[\s\S]*?<\/\1>/gi, ' ');
  const paras = [];
  const pre = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let m, total = 0;
  while ((m = pre.exec(cleaned)) && total < 2500) {
    const t = stripTags(m[1]);
    if (t.length >= 60) { paras.push(t); total += t.length; }
  }
  const body = paras.join(' ');
  const description = (body.length > metaDesc.length ? body : (metaDesc || body)).slice(0, 2000);
  return {
    title, description, published_at: publishedISO,
    source: siteName || sourceFromHost(host)
  };
}

async function handleFetchMeta(req, res) {
  const secret = req.headers['x-cron-secret'] || req.body?.secret;
  if (secret !== process.env.CRON_SECRET) return res.status(401).json({ error: 'Unauthorized' });
  let raw = String(req.body?.url || '').trim();
  if (!raw) return res.status(400).json({ error: 'url wajib diisi' });
  if (!/^https?:\/\//i.test(raw)) raw = 'https://' + raw;
  let u;
  try { u = new URL(raw); } catch (e) { return res.status(400).json({ error: 'Format link tidak valid' }); }
  if (!/^https?:$/.test(u.protocol) || isBlockedHost(u.hostname)) return res.status(400).json({ error: 'Link tidak diizinkan' });
  if (/(^|\.)news\.google\.com$/i.test(u.hostname)) {
    // Link Google News hanya pengalihan: bongkar dulu supaya yang dibaca dan disimpan adalah alamat berita aslinya
    const d = await require('../lib/gnewsdecode').decodeGoogleNews(u.toString(), { timeout: 3500 });
    if (d.url) { try { u = new URL(d.url); } catch (e) {} if (isBlockedHost(u.hostname)) return res.status(400).json({ error: 'Link tidak diizinkan' }); }
    else return res.status(200).json({ url: u.toString(), fetched: false, source: '', reason: 'Link Google News tidak bisa dibongkar otomatis (' + (d.error || '?') + '). Buka beritanya di browser, tempel alamat aslinya, atau isi judul dan ringkasan manual.' });
  }
  const finalUrl = u.toString();

  try {
    // Cek duplikat lebih dulu (termasuk yang pernah dihapus/disembunyikan)
    const ex = await fetch(
      `${SUPABASE_URL}/rest/v1/articles?select=id,title,hidden,published_at,source&url=eq.${encodeURIComponent(finalUrl)}`,
      { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
    ).then(r => r.json()).catch(() => []);
    if (Array.isArray(ex) && ex.length) {
      return res.status(200).json({ url: finalUrl, alreadyExists: true, hidden: !!ex[0].hidden, title: ex[0].title || '', published_at: ex[0].published_at || '', source: ex[0].source || '' });
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    let html = '', status = 0;
    try {
      const r = await fetch(finalUrl, {
        signal: ctrl.signal, redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; PLNNewsMonitor/1.0)',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'id-ID,id;q=0.9,en;q=0.5'
        }
      });
      status = r.status;
      const buf = await r.arrayBuffer();
      html = new TextDecoder('utf-8').decode(buf.byteLength > 1500000 ? buf.slice(0, 1500000) : buf);
    } finally { clearTimeout(timer); }

    if (!html || status >= 400) {
      return res.status(200).json({ url: finalUrl, fetched: false, source: sourceFromHost(u.hostname),
        reason: `Situs tidak bisa dibaca otomatis (HTTP ${status || 'timeout'}). Isi judul & ringkasan secara manual.` });
    }
    const meta = extractArticleMeta(html, finalUrl, u.hostname);
    return res.status(200).json({ url: finalUrl, fetched: true, ...meta,
      reason: !meta.title ? 'Judul tidak terbaca otomatis, isi manual.' : '' });
  } catch (e) {
    return res.status(200).json({ url: finalUrl, fetched: false, source: sourceFromHost(u.hostname),
      reason: 'Gagal membuka link (' + (e.name === 'AbortError' ? 'timeout' : e.message) + '). Isi judul & ringkasan secara manual.' });
  }
}

// ===== POST mode=save: simpan satu artikel manual dari hasil pencarian kustom =====
async function handleSave(req, res) {
  const secret = req.headers['x-cron-secret'] || req.body?.secret;
  if (secret !== process.env.CRON_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { title, url, source, published_at, description } = req.body || {};
  if (!title || !url) {
    return res.status(400).json({ error: 'title dan url wajib diisi' });
  }

  try {
    const existing = await fetch(
      `${SUPABASE_URL}/rest/v1/articles?select=id,hidden&url=eq.${encodeURIComponent(url)}`,
      { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
    ).then(r => r.json());

    if (Array.isArray(existing) && existing.length > 0) {
      // Pernah dihapus dari monitoring? Kalau user menambahkan lagi secara sengaja, tampilkan kembali.
      if (existing[0].hidden) {
        await patchArticleByUrl(url, { hidden: false }, false);
        return res.status(200).json({ success: true, alreadyExists: true, restored: true });
      }
      return res.status(200).json({ success: true, alreadyExists: true });
    }

    // Judul + media sama dengan berita yang sudah ada (URL beda)? Jangan buat baris kedua.
    try {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();
      const near = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=id,url,title,source&hidden=eq.false&published_at=gte.${encodeURIComponent(since)}&limit=2000`,
        { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }).then(r => r.json());
      const k = DEDUP.titleKey(title), sk = DEDUP.sourceKey(source);
      if (k.length >= 15 && Array.isArray(near) && near.some(n => DEDUP.titleKey(n.title) === k && DEDUP.sameOutlet(DEDUP.sourceKey(n.source), sk))) {
        return res.status(200).json({ success: true, alreadyExists: true, duplicateOfTitle: true });
      }
    } catch (e) { /* pengecekan gagal: lanjut simpan seperti biasa */ }

    const analysis = await analyzeArticle(title, description);

    const row = {
      title,
      url,
      source: source || 'Manual',
      published_at: published_at || new Date().toISOString(),
      description: description || '',
      keyword: 'manual-add',
      tone: analysis.error ? '' : (analysis.tone || 'netral'),
      resume: analysis.error ? '' : (analysis.resume || ''),
      spokesperson_internal: analysis.error ? '' : (analysis.spokesperson_internal || ''),
      spokesperson_internal_stance: analysis.error ? '' : (analysis.spokesperson_internal_stance || ''),
      spokesperson_eksternal: analysis.error ? '' : (analysis.spokesperson_eksternal || ''),
      spokesperson_eksternal_stance: analysis.error ? '' : (analysis.spokesperson_eksternal_stance || ''),
      category: analysis.error ? '' : (analysis.category || ''),
      category_secondary: analysis.error ? '' : (analysis.category_secondary || ''),
      locations: analysis.error ? '' : (analysis.locations || ''),
      geo_scope: analysis.error ? '' : (analysis.geo_scope || '')
    };

    const doInsert = body => fetch(`${SUPABASE_URL}/rest/v1/articles?on_conflict=url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer': 'resolution=ignore-duplicates,return=representation'
      },
      body: JSON.stringify([body])
    });
    let response = await doInsert(row);
    if (!response.ok) {
      const errText = await response.clone().text();
      // Kolom kategori/lokasi belum dibuat di DB (SQL belum dijalankan): simpan tanpa field itu
      if (/category|locations|geo_scope/i.test(errText)) {
        const { category, category_secondary, locations, geo_scope, ...rest } = row;
        response = await doInsert(rest);
      }
    }

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: errText });
    }

    let savedRow = null;
    try { const j = await response.json(); savedRow = Array.isArray(j) ? j[0] : null; } catch (e) {}
    return res.status(200).json({ success: true, saved: true, analysisFailed: !!analysis.error, article: savedRow || row });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== GET ?resource=spk-names: hanya dua kolom narasumber (ringan), untuk daftar pilihan nama di form Kelola Narasumber =====
async function handleSpkNames(req, res) {
  const limit = Math.min(parseInt(req.query.limit) || 1000, 1000);
  const offset = parseInt(req.query.offset) || 0;
  const base = `${SUPABASE_URL}/rest/v1/articles?select=spokesperson_internal,spokesperson_eksternal&or=(spokesperson_internal.neq.,spokesperson_eksternal.neq.)&order=id.asc&limit=${limit}&offset=${offset}`;
  const headers = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` };
  try {
    let r = await fetch(base + '&hidden=eq.false', { headers });
    if (!r.ok) r = await fetch(base, { headers });
    const rows = await r.json();
    if (!Array.isArray(rows)) return res.status(500).json({ error: 'Gagal membaca daftar narasumber' });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ rows, hasMore: rows.length === limit });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

// ===== Bersihkan berita lama: sembunyikan (hidden=true) yang terbit sebelum tanggal tertentu; yang terkunci manual tidak disentuh =====
function cleanupBefore(v) {
  const d = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const t = new Date(d + 'T00:00:00+09:00'); if (isNaN(t)) return null;
  if (t.getTime() > Date.now() - 30 * 86400000) return null; // pengaman: tidak boleh membersihkan 30 hari terakhir
  return t.toISOString();
}
// Selain tanggal terbit, tangkap juga berita lama yang tercatat bertanggal baru (bug lama: tanggal kosong dianggap hari ini) lewat tahun di URL, mis. /2020/05/.
const CLEAN_FILTER = (iso) => {
  const yr = new Date(iso).getUTCFullYear();
  const urlYears = []; for (let y = 2005; y <= yr - 1; y++) urlYears.push(`url.ilike.*/${y}/*`);
  return `hidden=eq.false&and=(or(manual_locked.is.null,manual_locked.eq.false),or(published_at.lt.${encodeURIComponent(iso)},${urlYears.join(',')}))`;
};
async function handleCleanupPreview(req, res) {
  const iso = cleanupBefore(req.query.before);
  if (!iso) return res.status(400).json({ error: 'Tanggal batas tidak valid atau terlalu dekat (minimal 30 hari yang lalu).' });
  try {
    const H = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` };
    const counts = {}; let total = 0, oldest = null;
    for (let off = 0; off < 20000; off += 1000) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=source,published_at&${CLEAN_FILTER(iso)}&order=published_at.asc&limit=1000&offset=${off}`, { headers: H });
      const rows = await r.json();
      if (!Array.isArray(rows)) return res.status(500).json({ error: (rows && rows.message) || 'Gagal membaca data' });
      rows.forEach(x => { counts[x.source || '-'] = (counts[x.source || '-'] || 0) + 1; total++; if (!oldest || x.published_at < oldest) oldest = x.published_at; });
      if (rows.length < 1000) break;
    }
    const bySource = Object.entries(counts).sort((p, q) => q[1] - p[1]).slice(0, 15).map(([source, n]) => ({ source, n }));
    return res.status(200).json({ total, oldest, bySource });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
async function handleCleanupApply(req, res) {
  const iso = cleanupBefore(req.body && req.body.before);
  if (!iso) return res.status(400).json({ error: 'Tanggal batas tidak valid atau terlalu dekat (minimal 30 hari yang lalu).' });
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?${CLEAN_FILTER(iso)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Prefer': 'return=representation' },
      body: JSON.stringify({ hidden: true })
    });
    if (!r.ok) { const t = await r.text().catch(() => ''); return res.status(r.status).json({ error: t.slice(0, 300) }); }
    const rows = await r.json();
    return res.status(200).json({ success: true, hidden: Array.isArray(rows) ? rows.length : 0 });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}

// ===== Berita luar wilayah: AI menandai cakupan "luar_wilayah" dan tidak ada nama wilayah Papua di teksnya =====
async function findOutsideRegion(days) {
  const H = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` };
  const since = encodeURIComponent(new Date(Date.now() - days * 86400000).toISOString());
  const PAPUA_OUTLET = /papua|jubi|cenderawasih|pasific|pasifik|tabura|radar (sorong|timika|jayapura|manokwari|merauke|biak)/i;
  const out = []; let scanned = 0;
  // kandidat: sudah ditandai AI "luar wilayah", ATAU belum dianalisis sama sekali
  const filter = 'hidden=not.is.true&and=(or(manual_locked.is.null,manual_locked.eq.false),or(geo_scope.eq.luar_wilayah,tone.is.null,tone.eq.))';
  for (let off = 0; off < 5000; off += 1000) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=id,title,source,url,description,resume,tone,geo_scope,published_at&${filter}&published_at=gte.${since}&order=published_at.desc&limit=1000&offset=${off}`, { headers: H });
    const rows = await r.json();
    if (!Array.isArray(rows)) throw new Error((rows && rows.message) || 'Gagal membaca data');
    scanned += rows.length;
    rows.forEach(a => {
      const text = (a.title + ' ' + (a.description || '') + ' ' + (a.resume || '')).toLowerCase();
      // aman: kalau teks menyebut Papua / wilayah Papua mana pun, atau medianya berbasis Papua, jangan disentuh
      if (/(^|[^a-z])papua([^a-z]|$)/.test(text) || TAX.detectLocations(text).length || PAPUA_OUTLET.test(a.source || '')) return;
      const aiOutside = a.geo_scope === 'luar_wilayah';
      // yang belum dianalisis: hanya kalau juga tidak menyebut PLN (berita PLN nasional tetap dipertahankan)
      if (!aiOutside && /(^|[^a-z])pln([^a-z]|$)|persero/.test(text)) return;
      out.push({ id: a.id, title: a.title, source: a.source, url: a.url, published_at: a.published_at, why: aiOutside ? 'ai' : 'belum' });
    });
    if (rows.length < 1000) break;
  }
  return { scanned, list: out };
}
async function handleOutsidePreview(req, res) {
  try {
    const days = Math.min(365, Math.max(7, parseInt(req.query.days, 10) || 120));
    const { scanned, list } = await findOutsideRegion(days);
    return res.status(200).json({ days, scanned, total: list.length, sample: list.slice(0, 40) });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
async function handleOutsideApply(req, res) {
  try {
    const days = Math.min(365, Math.max(7, parseInt((req.body || {}).days, 10) || 120));
    const { list } = await findOutsideRegion(days);
    let hidden = 0;
    for (let i = 0; i < list.length; i += 100) {
      const ids = list.slice(i, i + 100).map(x => x.id).join(',');
      const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?id=in.(${ids})`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Prefer': 'return=minimal' },
        body: JSON.stringify({ hidden: true })
      });
      if (!r.ok) { const t = await r.text().catch(() => ''); return res.status(r.status).json({ error: t.slice(0, 300), hidden }); }
      hidden += Math.min(100, list.length - i);
    }
    return res.status(200).json({ success: true, hidden });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}

// ===== Pengaturan bersama (tabel app_settings: key, value jsonb) =====
const SETTING_KEYS = ['media_class', 'media_prio', 'moments_custom', 'moments_hidden'];
async function handleSettingsGet(req, res) {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?select=key,value`, { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      return res.status(200).json({ settings: {}, available: false, reason: /app_settings|PGRST205|42P01/.test(t) ? 'Tabel app_settings belum dibuat. Jalankan add-app-settings.sql di Supabase.' : t.slice(0, 200) });
    }
    const rows = await r.json(); const settings = {};
    (Array.isArray(rows) ? rows : []).forEach(x => { if (SETTING_KEYS.indexOf(x.key) >= 0) settings[x.key] = x.value; });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ settings, available: true });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
async function handleSettingSet(req, res) {
  const { key, value } = req.body || {};
  if (SETTING_KEYS.indexOf(key) < 0) return res.status(400).json({ error: 'Kunci pengaturan tidak dikenal' });
  if (value === undefined || JSON.stringify(value).length > 100000) return res.status(400).json({ error: 'Nilai kosong atau terlalu besar' });
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/app_settings?on_conflict=key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Prefer': 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key, value, updated_at: new Date().toISOString() })
    });
    if (!r.ok) { const t = await r.text().catch(() => ''); return res.status(r.status).json({ error: /app_settings|PGRST205|42P01/.test(t) ? 'Tabel app_settings belum dibuat. Jalankan add-app-settings.sql di Supabase.' : t.slice(0, 300) }); }
    return res.status(200).json({ success: true });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}

// ===== Duplikat: berita sama (judul + media sama) dengan URL berbeda =====
async function fetchDedupRows(days) {
  const since = new Date(Date.now() - days * 86400000).toISOString();
  const sel = 'id,url,title,source,published_at,created_at,tone,resume,manual_locked';
  const H = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` };
  let rows = [];
  for (let off = 0; off < 6000; off += 1000) {
    const base = `${SUPABASE_URL}/rest/v1/articles?select=${sel}&published_at=gte.${encodeURIComponent(since)}&order=published_at.desc&limit=1000&offset=${off}`;
    let r = await fetch(base + '&hidden=eq.false', { headers: H });
    if (!r.ok) r = await fetch(base, { headers: H });
    const part = await r.json();
    if (!Array.isArray(part)) throw new Error('Gagal membaca berita');
    rows = rows.concat(part);
    if (part.length < 1000) break;
  }
  return rows;
}
async function handleDedupePreview(req, res) {
  try {
    const days = Math.min(Math.max(parseInt(req.query.days) || 60, 1), 365);
    const rows = await fetchDedupRows(days);
    const groups = DEDUP.findDuplicateGroups(rows);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ scanned: rows.length, groups: groups.map(g => ({ keep: g.keep, dups: g.dups })), extra: groups.reduce((n, g) => n + g.dups.length, 0) });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}
async function handleDedupeApply(req, res) {
  try {
    const days = Math.min(Math.max(parseInt(req.body?.days) || 60, 1), 365);
    const groups = DEDUP.findDuplicateGroups(await fetchDedupRows(days));
    const ids = groups.reduce((a, g) => a.concat(g.dups.map(d => d.id)), []);
    let hidden = 0;
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?id=in.(${chunk.join(',')})`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Prefer': 'return=minimal' },
        body: JSON.stringify({ hidden: true })
      });
      if (!r.ok) { const t = await r.text().catch(() => ''); return res.status(r.status).json({ error: t.slice(0, 300), hidden }); }
      hidden += chunk.length;
    }
    return res.status(200).json({ success: true, hidden });
  } catch (e) { return res.status(500).json({ error: e.message }); }
}

// ===== GET ?resource=spk-data: data ringan untuk tab Narasumber (tanpa deskripsi/resume yang besar) =====
async function handleSpkData(req, res) {
  const limit = Math.min(parseInt(req.query.limit) || 1000, 1000);
  const offset = parseInt(req.query.offset) || 0;
  const cols = 'id,url,title,source,published_at,tone,category,manual_locked,spokesperson_internal,spokesperson_internal_stance,spokesperson_eksternal,spokesperson_eksternal_stance';
  const base = `${SUPABASE_URL}/rest/v1/articles?select=${cols}&order=published_at.desc&limit=${limit}&offset=${offset}`;
  const headers = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Range-Unit': 'items', 'Prefer': 'count=exact' };
  try {
    let r = await fetch(base + '&hidden=eq.false', { headers });
    if (!r.ok) r = await fetch(base, { headers });
    const rows = await r.json();
    if (!Array.isArray(rows)) return res.status(500).json({ error: 'Gagal membaca data narasumber' });
    const total = parseInt((r.headers.get('content-range') || '').split('/')[1]) || rows.length;
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ articles: rows, total });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

// ===== GET: baca daftar artikel (perilaku asli, tidak berubah) =====
async function handleList(req, res) {
  const { keyword, source, from, to, created_from, created_to, q, limit = 500, offset = 0 } = req.query;
  let url = `${SUPABASE_URL}/rest/v1/articles?select=*&order=published_at.desc&limit=${limit}&offset=${offset}`;
  if (keyword) url += `&keyword=eq.${encodeURIComponent(keyword)}`;
  if (source) url += `&source=ilike.${encodeURIComponent('%' + source + '%')}`;
  if (req.query.qs) {
    // Beberapa kata kunci sekaligus (dipisah |): berita yang memuat salah satunya di judul, ringkasan, atau resume
    const terms = String(req.query.qs).split('|').map(t => t.replace(/[(),*%\\]/g, ' ').trim().slice(0, 40)).filter(Boolean).slice(0, 14);
    if (terms.length) url += `&or=(${terms.map(t => ['title', 'description', 'resume'].map(f => encodeURIComponent(f + '.ilike.*' + t + '*')).join(',')).join(',')})`;
  } else if (q) {
    // Pencarian bebas di judul, ringkasan, media; tanda kurung/koma dibuang agar tidak merusak filter PostgREST
    const term = String(q).replace(/[(),*%\\]/g, ' ').trim().slice(0, 80);
    if (term) url += `&or=(${encodeURIComponent('title.ilike.*' + term + '*')},${encodeURIComponent('description.ilike.*' + term + '*')},${encodeURIComponent('source.ilike.*' + term + '*')},${encodeURIComponent('resume.ilike.*' + term + '*')})`;
  }
  if (from) url += `&published_at=gte.${encodeURIComponent(from)}`;
  if (to) url += `&published_at=lte.${encodeURIComponent(to)}`;
  if (created_from) url += `&created_at=gte.${created_from}`;
  if (created_to) url += `&created_at=lte.${created_to}`;
  try {
    const headers = {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Range-Unit': 'items',
      'Prefer': 'count=exact'
    };
    // Artikel yang "dihapus dari monitoring" cuma disembunyikan (kolom hidden),
    // jadi tidak muncul lagi walau auto-crawl menemukannya kembali.
    // Kalau kolom hidden belum dibuat di DB, jatuh balik ke query tanpa filter.
    let response = await fetch(url + '&hidden=eq.false', { headers });
    if (!response.ok) response = await fetch(url, { headers });
    const data = await response.json();
    const count = response.headers.get('content-range')?.split('/')[1] || data.length;
    return res.status(200).json({ articles: data, total: parseInt(count) || data.length });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== GET ?resource=followups: baca semua tiket tindak lanjut =====
async function handleListFollowups(req, res) {
  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/followups?select=*&order=created_at.desc`,
      { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
    );
    const data = await response.json();
    return res.status(200).json({ followups: data });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=pin: jadikan satu artikel tiket tindak lanjut baru =====
async function handlePin(req, res) {
  const { article_url, article_title, article_source, article_published_at } = req.body || {};
  if (!article_url || !article_title) {
    return res.status(400).json({ error: 'article_url dan article_title wajib diisi' });
  }
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/followups`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer': 'resolution=ignore-duplicates,return=representation'
      },
      body: JSON.stringify([{
        article_url, article_title, article_source, article_published_at,
        articles: (Array.isArray(req.body.articles) && req.body.articles.length)
          ? req.body.articles.slice(0, 30).map(x => ({ url: x.url, title: x.title, source: x.source, published_at: x.published_at }))
          : [{ url: article_url, title: article_title, source: article_source, published_at: article_published_at }]
      }])
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: JSON.stringify(data) });
    return res.status(200).json({ success: true, followup: data[0] || null, alreadyExists: !data.length });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=merge-followups: gabung 2 tiket jadi satu (misal beberapa media
// muat berita yang sama tentang satu kejadian) =====
async function handleMergeFollowups(req, res) {
  const { sourceId, targetId } = req.body || {};
  if (!sourceId || !targetId || sourceId === targetId) {
    return res.status(400).json({ error: 'sourceId dan targetId (harus berbeda) wajib diisi' });
  }
  try {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/followups?id=in.(${sourceId},${targetId})&select=*`, {
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` }
    });
    const rows = await resp.json();
    const source = rows.find(r => String(r.id) === String(sourceId));
    const target = rows.find(r => String(r.id) === String(targetId));
    if (!source || !target) return res.status(404).json({ error: 'Salah satu tiket tidak ditemukan' });

    const seen = new Set();
    const mergedArticles = [...(target.articles || []), ...(source.articles || [])].filter(a => {
      if (!a?.url || seen.has(a.url)) return false;
      seen.add(a.url);
      return true;
    });
    const mergedNotes = [...(target.notes || []), ...(source.notes || [])]
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

    const updResp = await fetch(`${SUPABASE_URL}/rest/v1/followups?id=eq.${targetId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({ articles: mergedArticles, notes: mergedNotes, updated_at: new Date().toISOString() })
    });
    const updData = await updResp.json();
    if (!updResp.ok) return res.status(updResp.status).json({ error: JSON.stringify(updData) });

    await fetch(`${SUPABASE_URL}/rest/v1/followups?id=eq.${sourceId}`, {
      method: 'DELETE',
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` }
    });

    return res.status(200).json({ success: true, followup: updData[0] });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=unpin: hapus tiket tindak lanjut =====
async function handleUnpin(req, res) {
  const { id } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id wajib diisi' });
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/followups?id=eq.${id}`, {
      method: 'DELETE',
      headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` }
    });
    if (!response.ok) return res.status(response.status).json({ error: await response.text() });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=update-followup: isi PIC & status respons PLN pada tiket =====
async function handleUpdateFollowup(req, res) {
  const { id, pic, response_status } = req.body || {};
  if (!id) return res.status(400).json({ error: 'id wajib diisi' });
  const allowed = ['belum', 'hak_jawab', 'klarifikasi', 'tidak_perlu', 'ditangani'];
  const patch = { updated_at: new Date().toISOString() };
  if (pic !== undefined) patch.pic = String(pic).slice(0, 80);
  if (response_status !== undefined) {
    if (!allowed.includes(response_status)) return res.status(400).json({ error: 'response_status tidak valid' });
    patch.response_status = response_status;
    patch.responded_at = response_status === 'belum' ? null : new Date().toISOString();
  }
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/followups?id=eq.${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Prefer': 'return=representation' },
      body: JSON.stringify(patch)
    });
    const data = await response.json();
    if (!response.ok) {
      const msg = JSON.stringify(data);
      return res.status(response.status).json({ error: /pic|response_status|responded_at/i.test(msg) ? 'Kolom belum ada di database. Jalankan add-followup-fields.sql di Supabase dulu.' : msg });
    }
    return res.status(200).json({ success: true, followup: data[0] });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== Jeda terbit -> terpantau =====
// Berita yang jam terbitnya hanya tanggal (tepat 00:00 UTC atau WIT) tidak dihitung, karena jedanya semu.
function isDateOnlyTs(iso) {
  const d = new Date(iso); if (isNaN(d)) return false;
  const z = (x) => x.getUTCHours() === 0 && x.getUTCMinutes() === 0 && x.getUTCSeconds() === 0;
  return z(d) || z(new Date(d.getTime() + 9 * 3600000));
}
function lagMinutes(a) {
  if (!a.published_at || !a.created_at || isDateOnlyTs(a.published_at)) return null;
  const m = (new Date(a.created_at) - new Date(a.published_at)) / 60000;
  return isFinite(m) && m >= 0 && m <= 3 * 1440 ? m : null; // buang jam salah (negatif) dan backfill (> 3 hari)
}
const lagPct = (sorted, q) => sorted.length ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]) : null;
function lagSummary(rows) {
  const lags = rows.map(lagMinutes).filter(m => m != null).sort((a, b) => a - b);
  if (!lags.length) return null;
  const share = lim => Math.round(100 * lags.filter(m => m <= lim).length / lags.length);
  return { n: lags.length, medianMin: lagPct(lags, 0.5), p90Min: lagPct(lags, 0.9), within60: share(60), within180: share(180) };
}

// ===== GET ?resource=lag&days=N: sub-menu Kecepatan Pantau =====
async function handleLag(req, res) {
  const days = Math.min(90, Math.max(1, parseInt(req.query.days, 10) || 14));
  const since = encodeURIComponent(new Date(Date.now() - days * 86400000).toISOString());
  const H = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` };
  try {
    let rows = [];
    for (let page = 0; page < 5; page++) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=title,url,source,tone,created_at,published_at&hidden=not.is.true&or=(manual_locked.is.null,manual_locked.eq.false)&created_at=gte.${since}&published_at=not.is.null&order=created_at.desc&limit=1000&offset=${page * 1000}`, { headers: H });
      const batch = await r.json();
      if (!Array.isArray(batch)) throw new Error(JSON.stringify(batch));
      rows = rows.concat(batch);
      if (batch.length < 1000) break;
    }
    // perbandingan per tone selalu dihitung dari semua berita; filter tone hanya mempersempit rincian lain
    const toneOf = a => ['negatif', 'positif', 'netral'].includes(a.tone) ? a.tone : 'belum';
    const byTone = {};
    ['negatif', 'netral', 'positif', 'belum'].forEach(t => { byTone[t] = lagSummary(rows.filter(a => toneOf(a) === t)); });
    const tone = ['negatif', 'positif', 'netral'].includes(req.query.tone) ? req.query.tone : '';
    if (tone) rows = rows.filter(a => toneOf(a) === tone);
    const total = rows.length;
    const dateOnly = rows.filter(a => a.published_at && isDateOnlyTs(a.published_at)).length;
    const valid = rows.map(a => ({ a, m: lagMinutes(a) })).filter(x => x.m != null);
    const buckets = [['≤ 15 menit', 15], ['15–60 menit', 60], ['1–3 jam', 180], ['3–6 jam', 360], ['6–24 jam', 1440], ['1–3 hari', 4320]];
    const dist = buckets.map(([label, max], i) => {
      const min = i ? buckets[i - 1][1] : -1;
      return { label, n: valid.filter(x => x.m > min && x.m <= max).length };
    });
    // per hari (hari terbit, WIT)
    const dayKey = iso => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);
    const byDay = {};
    valid.forEach(x => { (byDay[dayKey(x.a.published_at)] = byDay[dayKey(x.a.published_at)] || []).push(x.m); });
    const daily = Object.keys(byDay).sort().map(d => { const arr = byDay[d].sort((a, b) => a - b); return { day: d, n: arr.length, medianMin: lagPct(arr, 0.5) }; });
    // per media
    const byOutlet = {};
    valid.forEach(x => { const k = (x.a.source || 'Tidak diketahui').trim(); (byOutlet[k] = byOutlet[k] || []).push(x.m); });
    const outlets = Object.keys(byOutlet).map(k => { const arr = byOutlet[k].sort((a, b) => a - b); return { source: k, n: arr.length, medianMin: lagPct(arr, 0.5), p90Min: lagPct(arr, 0.9) }; })
      .sort((a, b) => b.n - a.n).slice(0, 40);
    const slowest = valid.sort((a, b) => b.m - a.m).slice(0, 10)
      .map(x => ({ title: x.a.title, url: x.a.url, source: x.a.source, published_at: x.a.published_at, created_at: x.a.created_at, lagMin: Math.round(x.m) }));
    return res.status(200).json({ days, tone, byTone, total, dateOnly, summary: lagSummary(rows), dist, daily, outlets, slowest });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== GET ?resource=health: ringkasan kesehatan data =====
async function handleHealth(req, res) {
  const H = { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Prefer': 'count=exact', 'Range-Unit': 'items', 'Range': '0-0' };
  const count = async q => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/articles?select=id&${q}`, { headers: H });
    const cr = r.headers.get('content-range') || '';
    const n = parseInt(cr.split('/')[1], 10);
    return isNaN(n) ? null : n;
  };
  try {
    const since24 = encodeURIComponent(new Date(Date.now() - 86400000).toISOString());
    const since14 = encodeURIComponent(new Date(Date.now() - 14 * 86400000).toISOString());
    const [total, pending, pendingLocked, last24, newest, lagRows] = await Promise.all([
      count('hidden=not.is.true'),
      count('hidden=not.is.true&or=(tone.is.null,tone.eq.)'),
      count('hidden=not.is.true&manual_locked=eq.true&or=(tone.is.null,tone.eq.)'),
      count(`hidden=not.is.true&created_at=gte.${since24}`),
      fetch(`${SUPABASE_URL}/rest/v1/articles?select=created_at,published_at&order=created_at.desc&limit=1`, { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }).then(r => r.json()),
      // jeda terbit -> terpantau: 14 hari terakhir, tanpa berita simpan manual
      fetch(`${SUPABASE_URL}/rest/v1/articles?select=created_at,published_at&hidden=not.is.true&or=(manual_locked.is.null,manual_locked.eq.false)&created_at=gte.${since14}&published_at=not.is.null&order=created_at.desc&limit=1000`, { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }).then(r => r.json()).catch(() => [])
    ]);
    const lag = lagSummary(Array.isArray(lagRows) ? lagRows : []);
    const geminiKeys = (process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || '').split(',').map(k => k.trim()).filter(Boolean).length;
    return res.status(200).json({
      total, pending, pendingLocked, last24,
      newestCreatedAt: Array.isArray(newest) && newest[0] ? newest[0].created_at : null,
      lag, geminiKeys,
      telegram: !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID)
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=update-status: ubah status Kanban =====
async function handleUpdateStatus(req, res) {
  const { id, status } = req.body || {};
  if (!id || !['baru', 'proses', 'selesai'].includes(status)) {
    return res.status(400).json({ error: 'id dan status (baru/proses/selesai) wajib diisi' });
  }
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/followups?id=eq.${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({ status, updated_at: new Date().toISOString() })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: JSON.stringify(data) });
    return res.status(200).json({ success: true, followup: data[0] });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=add-note: tambah satu catatan ke log kronologis =====
async function handleAddNote(req, res) {
  const { id, note } = req.body || {};
  if (!id || !note) return res.status(400).json({ error: 'id dan note wajib diisi' });
  try {
    const existing = await fetch(
      `${SUPABASE_URL}/rest/v1/followups?id=eq.${id}&select=notes`,
      { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}` } }
    ).then(r => r.json());

    if (!Array.isArray(existing) || !existing.length) {
      return res.status(404).json({ error: 'Tiket tidak ditemukan' });
    }

    const notes = existing[0].notes || [];
    notes.push({ text: note, created_at: new Date().toISOString() });

    const response = await fetch(`${SUPABASE_URL}/rest/v1/followups?id=eq.${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({ notes, updated_at: new Date().toISOString() })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: JSON.stringify(data) });
    return res.status(200).json({ success: true, followup: data[0] });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== GET ?resource=radar: baca berita radar Papua =====
async function handleListRadar(req, res) {
  const { limit = 200, offset = 0 } = req.query;
  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/papua_radar?select=*&order=published_at.desc&limit=${limit}&offset=${offset}`,
      { headers: { 'apikey': SUPABASE_ANON_KEY, 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'Prefer': 'count=exact' } }
    );
    const data = await response.json();
    const count = response.headers.get('content-range')?.split('/')[1] || data.length;
    return res.status(200).json({ articles: data, total: parseInt(count) || data.length });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// PATCH satu artikel berdasarkan url. Kalau lock=true, artikel ikut ditandai
// manual_locked (sudah diedit manual -> tidak ditimpa analisis ulang AI).
// Kalau kolom manual_locked belum dibuat di DB, otomatis diulang tanpa kolom itu
// supaya edit tetap jalan (kuncinya baru aktif setelah SQL dijalankan).
async function patchArticleByUrl(url, patch, lock) {
  const doPatch = body => fetch(`${SUPABASE_URL}/rest/v1/articles?url=eq.${encodeURIComponent(url)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Prefer': 'return=representation'
    },
    body: JSON.stringify(body)
  });
  let resp = await doPatch(lock ? { ...patch, manual_locked: true } : patch);
  if (!resp.ok && lock) {
    const txt = await resp.clone().text();
    if (/manual_locked/i.test(txt)) resp = await doPatch(patch);
  }
  const data = await resp.json();
  return { ok: resp.ok, status: resp.status, data };
}

// ===== POST mode=update-tone: koreksi manual tone (kalau AI salah nilai) =====
async function handleUpdateTone(req, res) {
  const { url, tone } = req.body || {};
  if (!url || !['positif', 'negatif', 'netral'].includes(tone)) {
    return res.status(400).json({ error: 'url dan tone (positif/negatif/netral) wajib diisi' });
  }
  try {
    const r = await patchArticleByUrl(url, { tone }, true);
    if (!r.ok) return res.status(r.status).json({ error: JSON.stringify(r.data) });
    if (!r.data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true, article: r.data[0] });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=clear-spokesperson: hapus nama spokesperson yang salah/hasil karangan AI =====
async function handleClearSpokesperson(req, res) {
  const { url, type } = req.body || {};
  if (!url || !['internal', 'eksternal'].includes(type)) {
    return res.status(400).json({ error: 'url dan type (internal/eksternal) wajib diisi' });
  }
  const patch = type === 'internal'
    ? { spokesperson_internal: '', spokesperson_internal_stance: '' }
    : { spokesperson_eksternal: '', spokesperson_eksternal_stance: '' };
  try {
    const r = await patchArticleByUrl(url, patch, true);
    if (!r.ok) return res.status(r.status).json({ error: JSON.stringify(r.data) });
    if (!r.data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true, article: r.data[0] });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=set-spokesperson: edit nama/jabatan spokesperson satu artikel (nilai field sudah dirakit client) =====
async function handleSetSpokesperson(req, res) {
  const { url, type, value, stance } = req.body || {};
  if (!url || !['internal', 'eksternal'].includes(type) || typeof value !== 'string') {
    return res.status(400).json({ error: 'url, type (internal/eksternal), dan value (string) wajib diisi' });
  }
  if (stance !== undefined && !['', 'positif', 'negatif', 'netral'].includes(stance)) {
    return res.status(400).json({ error: 'stance harus positif/negatif/netral atau kosong' });
  }
  const stanceKey = type === 'internal' ? 'spokesperson_internal_stance' : 'spokesperson_eksternal_stance';
  const patch = type === 'internal'
    ? { spokesperson_internal: value }
    : { spokesperson_eksternal: value };
  // Kalau field jadi kosong, stance-nya ikut dikosongkan biar nggak yatim.
  // Kalau tidak kosong dan stance dikirim (tone komentar yang dipilih user), simpan.
  if (!value.trim()) patch[stanceKey] = '';
  else if (stance !== undefined) patch[stanceKey] = stance;
  try {
    const r = await patchArticleByUrl(url, patch, true);
    if (!r.ok) return res.status(r.status).json({ error: JSON.stringify(r.data) });
    if (!r.data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=set-stance: ubah tone komentar (stance) satu artikel saja =====
async function handleSetStance(req, res) {
  const { url, type, stance } = req.body || {};
  if (!url || !['internal', 'eksternal'].includes(type) || !['positif', 'negatif', 'netral'].includes(stance)) {
    return res.status(400).json({ error: 'url, type (internal/eksternal), dan stance (positif/negatif/netral) wajib diisi' });
  }
  const patch = type === 'internal'
    ? { spokesperson_internal_stance: stance }
    : { spokesperson_eksternal_stance: stance };
  try {
    const r = await patchArticleByUrl(url, patch, true);
    if (!r.ok) return res.status(r.status).json({ error: JSON.stringify(r.data) });
    if (!r.data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=set-lock: kunci / buka kunci artikel dari analisis ulang AI =====
async function handleSetLock(req, res) {
  const { url, locked } = req.body || {};
  if (!url || typeof locked !== 'boolean') {
    return res.status(400).json({ error: 'url dan locked (true/false) wajib diisi' });
  }
  try {
    const r = await patchArticleByUrl(url, { manual_locked: locked }, false);
    if (!r.ok) {
      const msg = JSON.stringify(r.data);
      const hint = /manual_locked/i.test(msg) ? ' — kolom "manual_locked" belum ada, jalankan SQL add-manual-lock-and-backfill.sql dulu di Supabase.' : '';
      return res.status(r.status).json({ error: msg + hint });
    }
    if (!r.data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=set-category: koreksi manual kategori isu (mengunci artikel) =====
async function handleSetCategory(req, res) {
  const { url, category, category_secondary } = req.body || {};
  if (!url || !TAX.CATEGORY_KEYS.includes(category)) {
    return res.status(400).json({ error: 'url dan category (kunci kategori valid) wajib diisi' });
  }
  let sec = category_secondary || '';
  if (!TAX.CATEGORY_KEYS.includes(sec) || sec === category || sec === 'lainnya') sec = '';
  try {
    const r = await patchArticleByUrl(url, { category, category_secondary: sec }, true);
    if (!r.ok) return res.status(r.status).json({ error: JSON.stringify(r.data), hint: 'Kolom category belum ada? Jalankan add-category-location-columns.sql di Supabase.' });
    if (!r.data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true, category, category_secondary: sec });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=set-locations: koreksi manual lokasi (kab/kota/provinsi dari master) =====
async function handleSetLocations(req, res) {
  const { url, locations, geo_scope } = req.body || {};
  if (!url) return res.status(400).json({ error: 'url wajib diisi' });
  const list = (Array.isArray(locations) ? locations : String(locations || '').split(';')).map(x => String(x).trim()).filter(Boolean);
  const bad = list.filter(n => !TAX.LOCATION_NAMES.includes(n));
  if (bad.length) return res.status(400).json({ error: 'Lokasi tidak ada di master wilayah: ' + bad.join(', ') });
  const uniq = [...new Set(list)];
  let scope = geo_scope || '';
  if (!TAX.SCOPE_KEYS.includes(scope) || uniq.length) scope = '';
  try {
    const r = await patchArticleByUrl(url, { locations: uniq.join(';'), geo_scope: scope }, true);
    if (!r.ok) return res.status(r.status).json({ error: JSON.stringify(r.data), hint: 'Kolom locations belum ada? Jalankan add-category-location-columns.sql di Supabase.' });
    if (!r.data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true, locations: uniq.join(';'), geo_scope: scope });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

// ===== POST mode=hide-article: hapus berita dari monitoring (soft delete, kolom hidden) =====
async function handleHideArticle(req, res) {
  const { url } = req.body || {};
  if (!url) return res.status(400).json({ error: 'url wajib diisi' });
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/articles?url=eq.${encodeURIComponent(url)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Prefer': 'return=representation'
      },
      body: JSON.stringify({ hidden: true })
    });
    const data = await response.json();
    if (!response.ok) {
      const msg = JSON.stringify(data);
      const hint = /hidden/i.test(msg) ? ' — kolom "hidden" belum ada di tabel articles, jalankan SQL add-hidden-column.sql dulu di Supabase.' : '';
      return res.status(response.status).json({ error: msg + hint });
    }
    if (!data.length) return res.status(404).json({ error: 'Artikel tidak ditemukan' });
    return res.status(200).json({ success: true });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET') {
    if (req.query.resource === 'followups') return handleListFollowups(req, res);
    if (req.query.resource === 'radar') return handleListRadar(req, res);
    if (req.query.resource === 'health') return handleHealth(req, res);
    if (req.query.resource === 'lag') return handleLag(req, res);
    if (req.query.resource === 'spk-names') return handleSpkNames(req, res);
    if (req.query.resource === 'spk-data') return handleSpkData(req, res);
    if (req.query.resource === 'dedupe') return handleDedupePreview(req, res);
    if (req.query.resource === 'settings') return handleSettingsGet(req, res);
    if (req.query.resource === 'cleanup') return handleCleanupPreview(req, res);
    if (req.query.resource === 'outside') return handleOutsidePreview(req, res);
    return handleList(req, res);
  }

  if (req.method === 'POST') {
    const mode = req.body?.mode;
    if (mode === 'check') return handleCheck(req, res);
    if (mode === 'save') return handleSave(req, res);
    if (mode === 'fetch-meta') return handleFetchMeta(req, res);
    if (mode === 'pin') return handlePin(req, res);
    if (mode === 'unpin') return handleUnpin(req, res);
    if (mode === 'update-status') return handleUpdateStatus(req, res);
    if (mode === 'update-followup') return handleUpdateFollowup(req, res);
    if (mode === 'add-note') return handleAddNote(req, res);
    if (mode === 'merge-followups') return handleMergeFollowups(req, res);
    if (mode === 'update-tone') return handleUpdateTone(req, res);
    if (mode === 'clear-spokesperson') return handleClearSpokesperson(req, res);
    if (mode === 'set-spokesperson') return handleSetSpokesperson(req, res);
    if (mode === 'set-stance') return handleSetStance(req, res);
    if (mode === 'set-lock') return handleSetLock(req, res);
    if (mode === 'hide-article') return handleHideArticle(req, res);
    if (mode === 'dedupe-apply') return handleDedupeApply(req, res);
    if (mode === 'outside-apply') return handleOutsideApply(req, res);
    if (mode === 'set-setting') return handleSettingSet(req, res);
    if (mode === 'cleanup-apply') return handleCleanupApply(req, res);
    if (mode === 'set-category') return handleSetCategory(req, res);
    if (mode === 'set-locations') return handleSetLocations(req, res);
    return res.status(400).json({ error: 'mode tidak dikenal' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
