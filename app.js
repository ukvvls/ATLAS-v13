const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const STORE_KEY = 'atlas_v6_1_store';
const KEY_STORAGE = 'atlas_session_ai_key'; // session-only: cleared when this tab/session ends
const MAX_PDF_BYTES = 180 * 1024 * 1024;
const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const RANK_ORDER = ['E', 'D', 'C', 'B', 'A', 'S'];

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
const OPENROUTER_FREE_MODELS = [
  'openrouter/free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'google/gemma-3-27b-it:free',
  'mistralai/mistral-small-3.1-24b-instruct:free'
];

const SUBJECTS = [
  'اللغة العربية', 'اللغة الإنجليزية', 'اللغة الفرنسية', 'اللغة الألمانية',
  'الرياضيات البحتة', 'الرياضيات التطبيقية',
  'الفيزياء', 'الكيمياء', 'الأحياء', 'الجيولوجيا',
  'التاريخ', 'الجغرافيا', 'الفلسفة والمنطق', 'علم النفس والاجتماع',
  'المواد الشرعية'
];

const DEFAULT_DATA = {
  profile: { name: 'طالب ATLAS', year: 'الصف الثالث الثانوي', track: 'عام - علمي' },
  accent: 'crimson',
  language: 'ar',
  hours: 0,
  rank: 'E',
  sourceName: '',
  sourceText: '',
  lessonsQueue: [],
  currentLessonIndex: 0,
  analyzedLessonsCount: 0,
  currentLesson: null,
  archive: [],
  sessions: [],
  quizBest: 0
};

let data = loadData();
let currentFile = null;
let quiz = null;
let quizTimerId = null;
let toastTimerId = null;

function normalizeRank(raw) {
  const up = String(raw || '').trim().toUpperCase();
  return RANK_ORDER.includes(up) ? up : 'E';
}

function rankFromPct(pct) {
  if (pct >= 95) return 'S';
  if (pct >= 85) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 55) return 'C';
  if (pct >= 40) return 'D';
  return 'E';
}

function loadData() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    const merged = {
      ...structuredClone(DEFAULT_DATA),
      ...raw,
      profile: { ...DEFAULT_DATA.profile, ...(raw.profile || {}) }
    };
    merged.rank = normalizeRank(merged.rank);
    merged.lessonsQueue = Array.isArray(merged.lessonsQueue) ? merged.lessonsQueue : [];
    merged.archive = Array.isArray(merged.archive) ? merged.archive : [];
    return merged;
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

function saveData() {
  localStorage.setItem(STORE_KEY, JSON.stringify(data));
  renderDashboard();
}

function toast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimerId);
  toastTimerId = setTimeout(() => el.classList.remove('show'), 3600);
}

function escapeHTML(val = '') {
  return String(val).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

/* Dock Indicator */
function updateDockIndicator(btn) {
  const indicator = $('#dockIndicator');
  const dock = $('.floating-dock');
  if (!indicator || !btn || !dock) return;
  const dRect = dock.getBoundingClientRect();
  const bRect = btn.getBoundingClientRect();
  const left = bRect.left - dRect.left - 6;
  indicator.style.width = `${bRect.width}px`;
  indicator.style.transform = `translate3d(${left}px, 0, 0)`;
}

function navigate(page) {
  const sec = $(`#page-${page}`);
  if (!sec) return;
  $$('.view').forEach(v => v.classList.remove('active'));
  sec.classList.add('active');
  $$('.dock-item').forEach(b => {
    const active = b.dataset.page === page;
    b.classList.toggle('active', active);
    if (active) updateDockIndicator(b);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyAccent(accent) {
  data.accent = accent;
  document.body.dataset.accent = accent;
  $$('.swatch').forEach(s => s.classList.toggle('selected', s.dataset.accent === accent));
  saveData();
}

function applyLanguage() {
  const en = data.language === 'en';
  document.documentElement.lang = en ? 'en' : 'ar';
  document.documentElement.dir = en ? 'ltr' : 'rtl';
  $('#langBtn').textContent = en ? 'AR' : 'EN';

  const dict = {
    heroTag: ['ATLAS X+ v12 • DIRECT PDF ENGINE', 'ATLAS X+ v12 • DIRECT PDF ENGINE'],
    hello: ['أهلاً،', 'Hello,'],
    goAnalyzer: ['تحليل كتاب أو رابط', 'Analyze Book / Link'],
    goStudio: ['استوديو الدروس', 'Lesson Studio'],
    progressLabel: ['الإنجاز', 'Progress'],
    statLessons: ['الدروس المحللة', 'Lessons Analyzed'],
    statLessonsSub: ['خرائط ومراجعات', 'Maps & reviews'],
    statArchive: ['المحفوظات', 'Archive'],
    statArchiveSub: ['خرائط بعد الاختبار', 'Maps after quiz'],
    statHours: ['ساعات المذاكرة', 'Study Hours'],
    statHoursSub: ['حصص منجزة', 'Completed'],
    statRank: ['الرتبة', 'Rank'],
    statRankSub: ['سلم E ← S', 'Scale E ← S'],
    rankScale: ['سلم الرتب', 'Rank Scale'],
    analyzerTitle: ['استخراج وتحليل الكتب والروابط', 'Books & Links Extractor'],
    analyzerSub: ['يدعم PDF النصي والمصوّر وصور الصفحات؛ تتم قراءة الصور العربية تلقائيًا عبر OCR.', 'Paste a direct PDF URL from the official library. Scanned pages are processed with Arabic OCR.'],
    tabFile: ['ملف PDF', 'PDF File'],
    tabLink: ['رابط كتاب', 'Book URL'],
    tabSearch: ['بحث عن كتاب', 'Search Books'],
    dropTitle: ['اسحب ملف PDF أو صورة صفحة هنا أو اضغط لاختياره', 'Drop a PDF or page image here'],
    remove: ['إزالة', 'Remove'],
    fromPage: ['من صفحة', 'From page'],
    toPage: ['إلى صفحة', 'To page'],
    extractPdf: ['استخراج النص', 'Extract Text'],
    urlLabel: ['رابط PDF المباشر للكتاب', 'Direct PDF book URL'],
    fetchUrl: ['تحميل الكتاب وتحليله', 'Load & Analyze Book'],
    searchBtn: ['بحث', 'Search'],
    extractedHeading: ['النص المستخرج أو الملصوق', 'Extracted or Pasted Text'],
    startLessonAnalysis: ['تحليل الدرس الآن ✦', 'Analyze Lesson ✦'],
    clear: ['مسح', 'Clear'],
    studioTitle: ['استوديو الخرائط والمراجعة', 'Mind Map & Explanation Studio'],
    prevLesson: ['← الدرس السابق', '← Prev Lesson'],
    nextLesson: ['الدرس التالي →', 'Next Lesson →'],
    exportPdf: ['تنزيل الخريطة والشرح PDF', 'Export Map & Notes PDF'],
    startQuizBtn: ['اختبار', 'Quiz'],
    mindMapTitle: ['الخريطة الذهنية للدرس', 'Lesson Mind Map'],
    reviewTitle: ['ملخص وشرح مفصل للدرس', 'Detailed Lesson Summary & Notes'],
    pointsTitle: ['النقاط والمفاهيم الأساسية', 'Key Concepts & Points'],
    questionsTitle: ['أسئلة وشرح الإجابات', 'Questions & Explanations'],
    archiveTitle: ['المحفوظات (الخرائط المحفوظة بعد بدء الاختبار)', 'Archive (Maps Saved After Starting Quiz)'],
    scheduleTitle: ['جدول المذاكرة الأسبوعي', 'Weekly Study Plan'],
    scheduleSub: ['إدارة حصص المذاكرة وحساب ساعات الإنجاز.', 'Manage study sessions and completed hours.'],
    addSession: ['إضافة حصة', 'Add Session'],
    subject: ['المادة', 'Subject'],
    topic: ['الموضوع', 'Topic'],
    day: ['اليوم', 'Day'],
    time: ['الوقت', 'Time'],
    duration: ['المدة (دقيقة)', 'Duration (min)'],
    saveSession: ['إضافة للجدول', 'Add Session'],
    weeklySchedule: ['جدول الأسبوع', 'Weekly Schedule'],
    settingsTitle: ['الإعدادات والذكاء الاصطناعي', 'Settings & AI'],
    settingsSub: ['يعمل تلقائيًا بدون مفتاح أو بمفتاح Gemini / OpenRouter / Groq.', 'Works automatically keyless or with Gemini / OpenRouter / Groq key.'],
    aiHeading: ['محرك الذكاء الاصطناعي', 'AI Engine'],
    saveKey: ['تفعيل', 'Activate'],
    profileHeading: ['الملف الشخصي', 'Profile'],
    studentName: ['الاسم', 'Name'],
    schoolYear: ['الصف', 'Grade'],
    track: ['الشعبة', 'Track'],
    saveProfile: ['حفظ البيانات', 'Save'],
    backupHeading: ['البيانات', 'Backup'],
    exportData: ['تصدير (JSON)', 'Export (JSON)'],
    resetData: ['إعادة ضبط', 'Reset'],
    navDash: ['الرئيسية', 'Home'],
    navBooks: ['الكتب', 'Books'],
    navStudio: ['الدروس', 'Lessons'],
    navPlan: ['الجدول', 'Plan'],
    navSettings: ['الإعدادات', 'Settings']
  };

  $$('[data-i18n]').forEach(el => {
    const pair = dict[el.dataset.i18n];
    if (pair) el.textContent = pair[en ? 1 : 0];
  });

  renderDashboard();
  requestAnimationFrame(() => updateDockIndicator($('.dock-item.active')));
}

function renderDashboard() {
  const p = data.profile;
  $('#welcomeName').textContent = p.name;
  $('#welcomeMeta').textContent = `${p.year} — ${p.track} | خرائط ذهنية وشرح مفصل لكل درس وتصدير PDF (10–20 صفحة شرح) وأرشفة تلقائية عند الاختبار.`;

  const done = data.sessions.filter(s => s.done);
  data.hours = done.reduce((sum, s) => sum + (Number(s.duration) || 0) / 60, 0);

  const totalQ = data.lessonsQueue.length || 0;
  const pct = totalQ > 0
    ? Math.min(100, Math.round((data.archive.length / totalQ) * 100))
    : (data.currentLesson ? 40 : 0);

  $('#overallProgress').textContent = `${pct}%`;
  $('#progressRing').style.strokeDashoffset = 326.7 - (326.7 * pct / 100);
  $('#statLessons').textContent = data.analyzedLessonsCount || (data.currentLesson ? 1 : 0);
  $('#statArchive').textContent = data.archive.length;
  $('#statHours').textContent = Number(data.hours || 0).toFixed(1);

  const r = normalizeRank(data.rank);
  $('#statRank').textContent = r;
  $('#rankCurrentPill').textContent = `${data.language === 'en' ? 'Rank' : 'رتبتك'}: ${r}`;
  $$('.rank-cell').forEach(c => c.classList.toggle('active', c.dataset.rankTier === r));

  $('#recentActivity').textContent = data.currentLesson
    ? `الدرس الحالي: ${data.currentLesson.lessonTitle} (${data.sourceName || 'مصدر دراسي'})`
    : (data.archive.length ? `يوجد ${data.archive.length} خريطة في المحفوظات.` : 'جاهز للعمل. ارفع ملف PDF أو ضع رابط كتاب أو ألصق نصًا للبدء.');
}

/* Source Tabs */
function initSourceTabs() {
  $$('.seg-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.seg-tab').forEach(t => t.classList.remove('active'));
      $$('.source-pane').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      $(`#${tab.dataset.sourceTab}`).classList.add('active');
    });
  });
}

/* Normalize Google Drive / direct links */
function normalizeBookUrl(rawUrl) {
  const trimmed = rawUrl.trim();
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (driveMatch) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }
  return trimmed;
}

/* PDF Extraction + Arabic OCR fallback */
let atlasPdfJsPromise = null;
let atlasOcrScriptPromise = null;
let atlasOcrWorkerPromise = null;
function loadPdfJs(){
  if(!atlasPdfJsPromise) atlasPdfJsPromise = import('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.min.mjs').then(pdfjs=>{
    pdfjs.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/pdf.worker.min.mjs';
    return pdfjs;
  }).catch(err=>{atlasPdfJsPromise=null;throw err;});
  return atlasPdfJsPromise;
}
function updatePdfBar(pct, text) {
  $('#pdfProgressWrap').classList.remove('hidden');
  $('#pdfProgress').style.width = `${pct}%`;
  $('#pdfPercent').textContent = `${Math.round(pct)}%`;
  $('#pdfStatus').textContent = text;
}

class RangeReader {
  constructor(file, Base) {
    const transport = new Base(file.size, new Uint8Array(0));
    transport.requestDataRange = (begin, end) => {
      file.slice(begin, end).arrayBuffer().then(buf => transport.onDataRange(begin, new Uint8Array(buf)));
    };
    return transport;
  }
}

async function loadAtlasOcrWorker() {
  if (atlasOcrWorkerPromise) return atlasOcrWorkerPromise;
  atlasOcrWorkerPromise = (async () => {
    if (!window.Tesseract) {
      if (!atlasOcrScriptPromise) {
        atlasOcrScriptPromise = new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          script.async = true;
          script.onload = resolve;
          script.onerror = () => reject(new Error('تعذر تحميل محرك OCR. تحقق من الإنترنت ثم أعد المحاولة.'));
          document.head.appendChild(script);
        });
      }
      await atlasOcrScriptPromise;
    }
    if (!window.Tesseract?.createWorker) throw new Error('محرك OCR غير متاح في هذا المتصفح.');
    return window.Tesseract.createWorker('ara+eng', 1, {
      logger: info => {
        if (info.status === 'recognizing text') {
          updatePdfBar(0, `التعرف على الحروف العربية... ${Math.round((info.progress || 0) * 100)}%`);
        }
      }
    });
  })().catch(err => {
    atlasOcrWorkerPromise = null;
    throw err;
  });
  return atlasOcrWorkerPromise;
}

async function recognizePdfPage(page, worker) {
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(1.8, 2200 / Math.max(baseViewport.width, baseViewport.height));
  const viewport = page.getViewport({ scale: Math.max(1.2, scale) });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: false });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: context, viewport }).promise;
  const result = await worker.recognize(canvas);
  const text = (result.data?.text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  canvas.width = 0;
  canvas.height = 0;
  return text;
}

async function readImageSource(file) {
  updatePdfBar(5, 'جارٍ تجهيز قارئ الصور العربي...');
  const worker = await loadAtlasOcrWorker();
  updatePdfBar(35, 'جارٍ قراءة النص العربي والإنجليزي من الصورة...');
  const result = await worker.recognize(file);
  const text = (result.data?.text || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 20) throw new Error('لم نتمكن من قراءة نص واضح من الصورة. جرّب صورة أعلى دقة وإضاءة أفضل.');
  setExtractedSourceText(`[الصورة: ${file.name}]\n${text}`, file.name);
  updatePdfBar(100, 'تم استخراج النص من الصورة. راجعه قبل التحليل.');
  toast('تمت قراءة الصورة بنجاح. راجع النص ثم ابدأ التحليل.');
}

async function readPdfSource(source, label, autoAnalyze = false) {
  updatePdfBar(3, 'جارٍ تحميل محرك PDF...');
  const pdfjs = await loadPdfJs();
  const task = source instanceof File
    ? pdfjs.getDocument({ range: new RangeReader(source, pdfjs.PDFDataRangeTransport), rangeChunkSize: 1024 * 1024, disableStream: true, disableAutoFetch: true })
    : pdfjs.getDocument({ data: source });
  const pdf = await task.promise;

  const from = autoAnalyze ? 1 : Math.max(1, Math.min(pdf.numPages, Number($('#pageFrom').value) || 1));
  const requestedTo = autoAnalyze
    ? pdf.numPages
    : Math.max(from, Math.min(pdf.numPages, Number($('#pageTo').value) || Math.min(pdf.numPages, 20)));
  // Direct ministry PDF links are processed as a complete book, not just the first 20 pages.
  const to = autoAnalyze ? pdf.numPages : Math.min(requestedTo, from + 19);
  if (!autoAnalyze && to < requestedTo) toast('للحفاظ على سرعة الموبايل، تتم معالجة 20 صفحة في المرة الواحدة.'); 
  $('#pageTo').value = to;

  const parts = [];
  let ocrPages = 0;
  let worker = null;
  try {
    for (let p = from; p <= to; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      let line = tc.items.map(i => i.str || '').join(' ').replace(/\s+/g, ' ').trim();

      // OCR is applied only to pages without a usable text layer.
      if (line.length < 35) {
        if (!worker) {
          updatePdfBar(((p - from) / (to - from + 1)) * 100, 'الكتاب مصوّر؛ جارٍ تجهيز قارئ الصور العربي...');
          worker = await loadAtlasOcrWorker();
        }
        updatePdfBar(((p - from) / (to - from + 1)) * 100, `قراءة الصفحة المصوّرة ${p} من ${to}...`);
        const scannedText = await recognizePdfPage(page, worker);
        if (scannedText.length > line.length) line = scannedText;
        if (line.length) ocrPages++;
      }

      if (line) parts.push(`[صفحة ${p}]\n${line}`);
      updatePdfBar(((p - from + 1) / (to - from + 1)) * 100, `تمت معالجة الصفحة ${p} من ${to}...`);
      page.cleanup();
      if ((p - from + 1) % 2 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
  } finally {
    await pdf.destroy().catch(() => {});
  }

  const text = parts.join('\n\n').trim();
  if (text.length < 80) {
    updatePdfBar(0, 'لم نستطع استخراج نص كافٍ من الصفحات المحددة');
    throw new Error('لم نتمكن من قراءة نص كافٍ. جرّب صفحات أوضح أو ارفع نسخة بجودة أعلى.');
  }

  $('#extractedText').value = text;
  updateCharCounter();
  $('#sendToStudio').disabled = false;
  data.sourceName = label;
  data.sourceText = text;
  saveData();
  updatePdfBar(100, `اكتملت معالجة ${to - from + 1} صفحة${ocrPages ? `، وتم استخدام OCR في ${ocrPages} صفحة` : ''}.`);
  toast(ocrPages
    ? `تم استخراج النص من الكتاب المصوّر باستخدام OCR (${ocrPages} صفحة). راجع النص قبل التحليل.`
    : 'تم استخراج النص بنجاح. راجعه قبل التحليل.');
  if (autoAnalyze) startStudioWithExtractedText();
}

function startStudioWithExtractedText() {
  const txt = ($('#extractedText')?.value || '').trim();
  if (!txt) return toast('لا يوجد نص كافٍ للتحليل.');
  navigate('studio');
  beginLessonPipeline(txt);
}

function safeHttpUrl(value, baseUrl) {
  try {
    const u = new URL(value, baseUrl);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : '';
  } catch { return ''; }
}

async function fetchReadablePage(url) {
  // ATLAS accepts direct PDF URLs only. No HTML pages, search pages or text-reader proxies.
  let response;
  try {
    const proxyBase = (window.ATLAS_CONFIG && window.ATLAS_CONFIG.API_BASE || '').replace(/\/$/, '');
    const requestUrl = proxyBase ? `${proxyBase}/api/pdf?url=${encodeURIComponent(url)}` : url;
    response = await fetch(requestUrl, { method: 'GET', mode: 'cors', credentials: 'omit', redirect: 'follow' });
  } catch (err) {
    throw new Error('تعذر تحميل PDF مباشرة. فعّل Cloudflare Worker من ملف atlas-config.js لتجاوز CORS عبر وسيط مقيد بنطاقات الوزارة، أو تحقق من أن الرابط عام ومباشر.');
  }
  if (!response.ok) throw new Error(`خادم الكتاب ردّ بالحالة ${response.status}.`);
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const buffer = await response.arrayBuffer();
  const signature = new TextDecoder('ascii').decode(new Uint8Array(buffer, 0, Math.min(5, buffer.byteLength)));
  if (signature !== '%PDF-' && !contentType.includes('application/pdf')) {
    throw new Error('الرابط لم يُرجع ملف PDF مباشرًا. استخدم رابطًا ينتهي بـ .pdf ويبدأ تنزيل الكتاب مباشرة.');
  }
  if (buffer.byteLength < 1000) throw new Error('ملف PDF المستلم فارغ أو غير مكتمل.');
  return { kind: 'pdf', data: buffer, url: response.url || url };
}

function extractBookLinks(sourceText, pageUrl) {
  const found = new Map();
  let officialHost = '';
  try { officialHost = new URL(pageUrl).hostname; } catch {}
  const add = (href, title) => {
    const url = safeHttpUrl(href, pageUrl);
    if (!url) return;
    let sameOfficialHost = false;
    try { const host = new URL(url).hostname; sameOfficialHost = host === officialHost && /(^|\.)moe\.gov\.eg$/i.test(host); } catch {}
    if (!sameOfficialHost && !/\.pdf(?:$|[?#])|\/download|\/book|\/books|كتاب|pdf/i.test(url+' '+title)) return;
    if (!found.has(url)) found.set(url, {url, title:(title || 'ملف من المصدر الرسمي').trim().slice(0,140)});
  };
  // Real HTML pages: parse anchors instead of stripping tags (which loses URLs).
  if (/<(?:html|body|a|div)\b/i.test(sourceText)) {
    try {
      const doc = new DOMParser().parseFromString(sourceText, 'text/html');
      doc.querySelectorAll('a[href]').forEach(a => add(a.getAttribute('href'), a.textContent || a.getAttribute('title')));
      doc.querySelectorAll('iframe[src],embed[src],object[data]').forEach(el => add(el.getAttribute('src') || el.getAttribute('data'), el.getAttribute('title')));
    } catch {}
  }
  // Jina Reader / Markdown pages preserve links in [title](URL) form.
  const md = /\[([^\]]{1,180})\]\((https?:\/\/[^)\s]+)\)/g;
  let m;
  while ((m = md.exec(sourceText))) add(m[2], m[1]);
  // Plain URLs in scraped content.
  const urls = sourceText.match(/https?:\/\/[^\s"'<>()[\]]+/g) || [];
  urls.forEach(u => add(u.replace(/[.,;]+$/,''), 'ملف أو رابط من الصفحة'));
  return [...found.values()].slice(0,80);
}

function renderDiscoveredBooks(links, sourceUrl) {
  const box = $('#discoveredBookLinks');
  if (!box) return;
  if (!links.length) {
    box.innerHTML = `<div class="source-discovery-empty">لم أجد روابط كتب قابلة للاستخراج تلقائيًا من الصفحة. قد تكون القائمة تُحمّل بجافاسكريبت أو تتطلب جلسة دخول. افتح صفحة الوزارة، وانسخ رابط PDF المباشر أو نزّل الملف ثم ارفعه في تبويب PDF.</div>`;
    return;
  }
  box.innerHTML = `<div class="source-discovery-head"><strong>الكتب والملفات التي وجدها ATLAS</strong><span>${links.length} رابط</span></div>` +
    links.map((item,i)=>`<div class="source-book-item"><div><b>${escapeHTML(item.title || `كتاب ${i+1}`)}</b><small dir="ltr">${escapeHTML(new URL(item.url).pathname.split('/').pop() || item.url)}</small></div><button type="button" class="glass-btn-primary" data-source-book="${i}">استخراج وتحليل</button></div>`).join('');
  $$('[data-source-book]',box).forEach(button=>{
    button.addEventListener('click', async ()=>{
      const item=links[Number(button.dataset.sourceBook)];
      button.disabled=true; button.textContent='جارٍ الاستخراج...';
      try { await loadBookFromUrl(item.url,item.title); }
      catch(err){toast(`تعذر استخراج الملف: ${err.message}`);}
      finally {button.disabled=false;button.textContent='استخراج وتحليل';}
    });
  });
}

async function inspectBookSource(url) {
  // Only direct PDF links are supported in this edition.
  if (!/\.pdf(?:$|[?#])/i.test(url)) {
    throw new Error('ATLAS في هذا الإصدار يقبل روابط PDF المباشرة فقط، وليس صفحات فهرسة أو صفحات ويب.');
  }
  await loadBookFromUrl(url, decodeURIComponent(new URL(url).pathname.split('/').pop() || 'كتاب PDF'));
}

async function loadBookFromUrl(url, title) {
  updatePdfBar(4, 'جارٍ الاتصال برابط PDF المباشر...');
  const result = await fetchReadablePage(url);
  updatePdfBar(10, 'تم تحميل ملف PDF. جارٍ قراءة عدد الصفحات...');
  await readPdfSource(new Uint8Array(result.data), title || 'كتاب PDF', true);
}

function setExtractedSourceText(text,label) {
  $('#extractedText').value=text;
  updateCharCounter();
  $('#sendToStudio').disabled=!text.trim();
  data.sourceName=label;
  data.sourceText=text;
  saveData();
}

function initAnalyzer() {
  const input = $('#pdfInput');
  const drop = $('#dropzone');

  input.addEventListener('change', e => pickFile(e.target.files[0]));
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('dragover'); }));
  drop.addEventListener('drop', e => pickFile(e.dataTransfer.files[0]));

  function pickFile(file) {
    if (!file) return;
    if (file.size > MAX_PDF_BYTES) return toast('حجم الملف يتجاوز 180MB؛ قلّل حجمه أو استخدم رابط PDF مباشر.');
    if (!(file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf') || file.type.startsWith('image/'))) {
      return toast('ارفع ملف PDF أو صورة صفحة بصيغة JPG أو PNG أو WebP.');
    }
    currentFile = file;
    $('#fileName').textContent = file.name;
    $('#fileMeta').textContent = `${(file.size / 1024 / 1024).toFixed(1)} MB`;
    $('#fileRow').classList.remove('hidden');
    $('#analyzeBtn').disabled = false;
  }

  $('#removeFile').addEventListener('click', () => {
    currentFile = null;
    input.value = '';
    $('#fileRow').classList.add('hidden');
    $('#analyzeBtn').disabled = true;
  });

  $('#analyzeBtn').addEventListener('click', async () => {
    if (!currentFile) return;
    $('#analyzeBtn').disabled = true;
    try {
      if (currentFile.type.startsWith('image/')) await readImageSource(currentFile);
      else await readPdfSource(currentFile, currentFile.name);
    } catch (err) {
      toast(`تنبيه قراءة PDF: ${err.message}`);
    } finally {
      $('#analyzeBtn').disabled = false;
    }
  });

  const homeBookBtn = $('#homeAnalyzeBookBtn');
  if (homeBookBtn) homeBookBtn.addEventListener('click', () => {
    const value = ($('#homeBookUrl')?.value || '').trim();
    if (!value) return toast('الصق رابط PDF المباشر أولًا.');
    $('#bookUrlInput').value = value;
    navigate('analyzer');
    $('#fetchUrlBtn').click();
  });
  $('#homeBookUrl')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') $('#homeAnalyzeBookBtn')?.click();
  });

  $('#fetchUrlBtn').addEventListener('click', async () => {
    const rawUrl = $('#bookUrlInput').value.trim();
    if (!rawUrl) return toast('الصق رابط PDF المباشر للكتاب.');
    let targetUrl;
    try { targetUrl = normalizeBookUrl(rawUrl); new URL(targetUrl); }
    catch { return toast('الرابط غير صالح. استخدم رابط HTTPS مباشر.'); }
    if (!/\.pdf(?:$|[?#])/i.test(targetUrl)) return toast('هذه النسخة تقبل روابط PDF المباشرة فقط.');
    const host = new URL(targetUrl).hostname.toLowerCase();
    const allowed = host === 'elearnningcontent.blob.core.windows.net' || host.endsWith('.blob.core.windows.net');
    if (!allowed) return toast('استخدم رابط PDF من نطاق ملفات الوزارة Azure Blob المعتمد.');
    const btn = $('#fetchUrlBtn');
    btn.disabled = true;
    $('#discoveredBookLinks').innerHTML = '';
    updatePdfBar(8, 'جارٍ فحص صفحة المصدر واستخراج الكتب...');
    try {
      await inspectBookSource(targetUrl);
    } catch (err) {
      toast(`تعذر تحميل الكتاب: ${err.message}`);
      updatePdfBar(0, 'تعذر تحميل ملف PDF');
    } finally {
      btn.disabled = false;
    }
  });

  $('#searchBooksBtn').addEventListener('click', runBookSearch);
  $('#bookSearchInput').addEventListener('keydown', e => { if (e.key === 'Enter') runBookSearch(); });

  $('#sendToStudio').addEventListener('click', () => {
    const txt = $('#extractedText').value.trim();
    if (!txt) return toast('أدخل أو استخرج نصًا أولًا.');
    navigate('studio');
    beginLessonPipeline(txt);
  });

  $('#clearText').addEventListener('click', () => {
    $('#extractedText').value = '';
    updateCharCounter();
    $('#sendToStudio').disabled = true;
  });

  $('#extractedText').addEventListener('input', () => {
    updateCharCounter();
    $('#sendToStudio').disabled = !$('#extractedText').value.trim();
  });
}

async function runBookSearch() {
  const q = $('#bookSearchInput').value.trim();
  if (!q) return toast('اكتب اسم الكتاب أو الموضوع.');
  const box = $('#bookResults');
  box.innerHTML = '<div class="muted-note">جارٍ البحث...</div>';

  try {
    const res = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(q)}`);
    const json = await res.json();
    const items = (json.results || []).slice(0, 6);

    if (!items.length) {
      box.innerHTML = '<div class="muted-note">لا توجد نتائج مطابقة. جرّب كلمة أخرى.</div>';
      return;
    }

    box.innerHTML = items.map((b, i) => {
      const link = b.formats['text/plain; charset=utf-8'] || b.formats['text/plain'] || b.formats['text/html'];
      const author = b.authors?.[0]?.name || 'مؤلف غير محدد';
      return `<div class="search-hit">
        <div><strong>${escapeHTML(b.title)}</strong><small>${escapeHTML(author)}</small></div>
        <button type="button" class="glass-btn-primary" data-book-idx="${i}" ${link ? '' : 'disabled'}>تحميل النص</button>
      </div>`;
    }).join('');

    $$('[data-book-idx]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const b = items[Number(btn.dataset.bookIdx)];
        const link = b.formats['text/plain; charset=utf-8'] || b.formats['text/plain'] || b.formats['text/html'];
        if (!link) return;
        btn.disabled = true;
        btn.textContent = 'جارٍ التحميل...';
        try {
          const r = await fetch(`https://r.jina.ai/${link}`);
          const t = (await r.text()).trim().slice(0, 140000);
          $('#extractedText').value = t;
          updateCharCounter();
          $('#sendToStudio').disabled = false;
          data.sourceName = b.title;
          data.sourceText = t;
          saveData();
          toast(`تم تحميل «${b.title}».`);
        } catch {
          toast('تعذر تحميل نص الكتاب.');
        } finally {
          btn.disabled = false;
          btn.textContent = 'تحميل النص';
        }
      });
    });
  } catch {
    box.innerHTML = '<div class="muted-note">تعذر الاتصال بمكتبة البحث حاليًا.</div>';
  }
}

function updateCharCounter() {
  $('#charCount').textContent = `${$('#extractedText').value.length.toLocaleString()} chars`;
}

/* Split source into sequential lessons so AI analyzes ONE lesson at a time */
function segmentLessons(text) {
  const clean = String(text || '').trim();
  if (!clean) return [];

  const headingPattern = /(?:^|\n)\s*(?:الدرس\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|\d+)|الفصل\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|\d+)|الباب\s+(?:الأول|الثاني|الثالث|الرابع|الخامس|\d+)|Lesson\s+\d+|Chapter\s+\d+|Unit\s+\d+)[^\n]*/gi;
  const hits = [...clean.matchAll(headingPattern)];

  if (hits.length >= 2) {
    const lessons = [];
    for (let i = 0; i < hits.length; i++) {
      const start = hits[i].index;
      const end = i + 1 < hits.length ? hits[i + 1].index : clean.length;
      const body = clean.slice(start, end).trim();
      if (body.length > 60) {
        const title = body.split('\n')[0].replace(/^\s*\[صفحة\s*\d+\]\s*/i, '').trim().slice(0, 80);
        lessons.push({ title: title || `الدرس ${lessons.length + 1}`, text: body });
      }
    }
    if (lessons.length >= 2) return lessons;
  }

  // Fallback chunking into sequential lessons (~4000 chars each)
  const size = 4000;
  const chunks = [];
  for (let pos = 0, idx = 1; pos < clean.length; pos += size, idx++) {
    let end = Math.min(clean.length, pos + size);
    if (end < clean.length) {
      const sp = clean.lastIndexOf(' ', end);
      if (sp > pos + 1800) end = sp;
    }
    const body = clean.slice(pos, end).trim();
    if (body.length > 40) {
      chunks.push({ title: `الدرس ${idx} — ${data.sourceName || 'شرح ومراجعة'}`, text: body });
    }
  }
  return chunks.length ? chunks : [{ title: `الدرس 1 — ${data.sourceName || 'شرح ومراجعة'}`, text: clean }];
}

/* AI Caller */
function parseJsonLoose(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(cleaned); } catch {}
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (m) {
    try { return JSON.parse(m[0]); } catch {}
  }
  return null;
}

async function postOpenAIStyle(url, apiKey, models, prompt, maxTokens = 3000) {
  const errs = [];
  for (const model of models) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.25,
          max_tokens: maxTokens
        })
      });

      if (res.ok) {
        const dataJson = await res.json();
        const content = dataJson.choices?.[0]?.message?.content || '';
        if (content) return { text: content, model };
        errs.push(`${model}: رد فارغ`);
      } else {
        const eJson = await res.json().catch(() => ({}));
        errs.push(`${model} [${res.status}]: ${eJson.error?.message || res.statusText}`);
      }
    } catch (err) {
      errs.push(`${model} [Network]: ${err.message || 'خطأ شبكة'}`);
    }
  }
  throw new Error(errs.join(' | '));
}

async function callAI(key, prompt, maxTokens = 3000) {
  const k = (key || '').trim();
  const errs = [];

  if (k) {
    if (k.startsWith('gsk_')) {
      return await postOpenAIStyle('https://api.groq.com/openai/v1/chat/completions', k, GROQ_MODELS, prompt, maxTokens);
    }
    if (k.startsWith('sk-or-') || k.startsWith('sk-')) {
      return await postOpenAIStyle('https://openrouter.ai/api/v1/chat/completions', k, OPENROUTER_FREE_MODELS, prompt, maxTokens);
    }

    for (const model of GEMINI_MODELS) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(k)}`;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.25, maxOutputTokens: maxTokens }
          })
        });
        if (res.ok) {
          const j = await res.json();
          const out = j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
          if (out) return { text: out, model };
          errs.push(`${model}: رد فارغ`);
        } else {
          const e = await res.json().catch(() => ({}));
          errs.push(`${model} [${res.status}]: ${e.error?.message || res.statusText}`);
        }
      } catch (err) {
        errs.push(`${model} [Network]: ${err.message || 'خطأ شبكة'}`);
      }
    }
  }

  try {
    const free = await postOpenAIStyle('https://text.pollinations.ai/openai', '', ['openai'], prompt, maxTokens);
    return { text: free.text, model: 'Free Cloud AI' };
  } catch (freeErr) {
    errs.push(`Free Cloud: ${freeErr.message}`);
  }

  throw new Error(errs.join(' | '));
}

/* Rich Local Single-Lesson Analyzer (Always produces Mind Map + Detailed Explanation + Points + Options Quiz) */
function buildLocalLessonPack(lesson) {
  const raw = lesson.isCatalogSeed ? '' : (lesson.text || '').trim();
  const sentences = raw.split(/(?<=[.!؟?])\s+|\n+/).map(s=>s.trim()).filter(s=>s.length>24);
  const subject = lesson.subject || 'المادة';
  const title = lesson.title || 'الدرس';
  const evidence = sentences.slice(0,10);
  const points = evidence.length
    ? evidence.slice(0,8).map((line,i)=>({title:`الفكرة ${i+1}: ${line.slice(0,55)}`,detail:line}))
    : [
      {title:'الفكرة المحورية',detail:`ابدأ بتحديد المفهوم المركزي في «${title}» وربطه بما سبق دراسته في ${subject}.`},
      {title:'المصطلحات والتعريفات',detail:'استخرج المصطلحات الواردة في المصدر، واكتب لكل مصطلح تعريفاً دقيقاً ومثالاً يوضح استخدامه.'},
      {title:'العلاقات بين المفاهيم',detail:'حدّد السبب والنتيجة أو القاعدة والتطبيق أو الجزء والكل بحسب طبيعة الموضوع.'},
      {title:'التطبيق والتحقق',detail:'طبّق الفكرة على مثال جديد، ثم تحقّق من خطوات الحل أو الاستدلال.'}
    ];
  const review = evidence.length
    ? `تم إنشاء مراجعة محلية من النص المتاح فقط. لا تُعد هذه المراجعة بديلاً عن قراءة المصدر كاملاً.\n\n${evidence.map((s,i)=>`المحور ${i+1}: ${s}\n\nللفهم: أعد صياغة الفكرة بكلماتك، ثم وضّح علاقتها بعنوان الدرس، واذكر مثالاً من النص أو من تطبيقاتك.`).join('\n\n')}`
    : `لم يتوفر نص كتابي موثوق لهذا الدرس داخل التطبيق. هذه خطة تعلم منظمة وليست شرحاً رسمياً لمحتوى الكتاب.\n\n1. التمهيد: اكتب ما تعرفه مسبقاً عن «${title}» وحدد السؤال الرئيسي الذي يجيب عنه الدرس.\n\n2. بناء المفاهيم: اجمع التعريفات والقواعد والرموز أو الشخصيات أو الأحداث الأساسية بحسب طبيعة ${subject}.\n\n3. الفهم: اربط كل مفهوم بسبب أو مثال أو دليل. لا تحفظ المصطلح دون فهم علاقته ببقية الأفكار.\n\n4. التطبيق: حل مثالاً أساسياً ثم مثالاً جديداً، واشرح سبب صحة كل خطوة.\n\n5. المراجعة: لخّص الدرس في خمس جمل، وحدد النقاط التي تحتاج الرجوع إلى كتاب الوزارة للتحقق منها.`;
  const mindMap = [
    {title:'المفهوم المركزي',children:[title,`هدف الدرس في ${subject}`,'السؤال الرئيسي الذي يجيب عنه الدرس']},
    {title:'المفاهيم والمصطلحات',children:points.slice(0,3).map(p=>p.title)},
    {title:'العلاقات والتطبيقات',children:['السبب والنتيجة أو القاعدة والتطبيق','مثال محلول من المصدر','تطبيق جديد للتحقق من الفهم']},
    {title:'المراجعة والتقويم',children:['أهم التعريفات والقواعد','الأخطاء الشائعة','أسئلة استرجاع وتطبيق']}
  ];
  const questions = [
    {q:`ما أفضل نقطة بداية لفهم درس «${title}»؟`,options:['تحديد الفكرة المركزية والمصطلحات','حفظ العنوان فقط','تجاوز الأمثلة','البدء بالإجابة دون قراءة'],correct:0,a:'ابدأ بتحديد الفكرة المركزية والمصطلحات، ثم اربطها بالأمثلة والتطبيقات.'},
    {q:'ما الطريقة الأفضل للتحقق من فهم مفهوم جديد؟',options:['إعادة كتابة العنوان','تطبيقه على مثال جديد وشرح الخطوات','حفظ ترتيب الفقرات فقط','تجاهل الاستثناءات'],correct:1,a:'التطبيق على مثال جديد مع شرح الخطوات يكشف الفهم الحقيقي.'},
    {q:'كيف تتعامل مع نقطة غير واضحة في المصدر؟',options:['تخمين معناها','حذفها من المراجعة','الرجوع إلى تعريفها وسياقها ومثالها','اعتبارها غير مهمة'],correct:2,a:'ارجع إلى السياق والتعريف والأمثلة قبل اعتماد أي تفسير.'}
  ];
  return {lessonTitle:title,review,points,mindMap,questions};
}

async function analyzeLessonWithAI(lesson, key) {
  const prompt = `اشرح هذا الدرس الدراسي الواحد فقط وحلله بدقة وأعد JSON فقط دون أي كلام خارج JSON:
مطلوب:
1) ملخص وشرح مفصل ومنظم لهذا الدرس فقط يوضح الفكرة، الشرح، القواعد/العناصر، والأمثلة بأسلوب واضح يساعد على الفهم والشرح.
2) خريطة ذهنية من عدة فروع واضحة لهذا الدرس فقط.
3) نقاط رئيسية ومفاهيم أساسية.
4) 12 سؤال اختيار من متعدد متدرج الصعوبة (4 اختيارات، إجابة صحيحة، تفسير سبب الصحة، وسبب خطأ أشهر مشتت). أضف سؤالين تطبيقيين على الأقل. لا تخترع أرقام صفحات أو نصوصاً من كتاب رسمي غير موجود في المصدر.

البنية المطلوبة:
{"lessonTitle":"عنوان الدرس","review":"شرح تفصيلي ومنظم للدرس","points":[{"title":"العنوان","detail":"الشرح"}],"mindMap":[{"title":"فرع الخريطة","children":["عنصر 1","عنصر 2"]}],"questions":[{"q":"السؤال","a":"الإجابة المختصرة","explanation":"لماذا الإجابة صحيحة ولماذا المشتتات خاطئة","topic":"المفهوم المقاس","difficulty":"سهل/متوسط/متقدم","options":["اختيار 1","اختيار 2","اختيار 3","اختيار 4"],"correct":0}]}

الدرس:
${lesson.title}
النص:
${lesson.text.slice(0, 35000)}`;

  const { text: raw, model } = await callAI(key, prompt, 6500);
  const parsed = parseJsonLoose(raw);
  const fallback = buildLocalLessonPack(lesson);

  if (!parsed) {
    return {
      model,
      pack: {
        ...fallback,
        review: `${raw.slice(0, 2800)}\n\n${fallback.review}`
      }
    };
  }

  const cleanMindMap = Array.isArray(parsed.mindMap) && parsed.mindMap.length
    ? parsed.mindMap
    : fallback.mindMap;

  const cleanPoints = Array.isArray(parsed.points) && parsed.points.length
    ? parsed.points
    : fallback.points;

  const cleanQuestions = Array.isArray(parsed.questions) && parsed.questions.length
    ? parsed.questions.map(q => ({
        q: q.q || 'سؤال على الدرس',
        a: q.a || 'إجابة صحيحة',
        explanation: q.explanation || q.reason || q.a || 'راجع شرح الفكرة الأساسية في الدرس.',
        topic: q.topic || 'مفهوم الدرس',
        difficulty: q.difficulty || 'متوسط',
        options: Array.isArray(q.options) && q.options.length >= 2 ? q.options.slice(0, 4) : [q.a || 'إجابة صحيحة', 'خيار 2', 'خيار 3', 'خيار 4'],
        correct: Number.isInteger(q.correct) ? q.correct : 0
      }))
    : fallback.questions;

  return {
    model,
    pack: {
      lessonTitle: parsed.lessonTitle || lesson.title,
      review: parsed.review || fallback.review,
      points: cleanPoints,
      mindMap: cleanMindMap,
      questions: cleanQuestions
    }
  };
}

async function beginLessonPipeline(fullText) {
  const queue = segmentLessons(fullText);
  if (!queue.length) return toast('لا يوجد نص للتحليل.');
  data.lessonsQueue = queue;
  data.currentLessonIndex = 0;
  saveData();
  await runSingleLesson(0);
}

async function runSingleLesson(idx) {
  const queue = data.lessonsQueue || [];
  if (!queue.length) return;
  const safeIdx = Math.max(0, Math.min(queue.length - 1, idx));
  data.currentLessonIndex = safeIdx;
  const lesson = queue[safeIdx];

  $('#currentLessonTitle').textContent = lesson.title;
  $('#lessonCounter').textContent = `الدرس ${safeIdx + 1} / ${queue.length}`;
  $('#lessonStatusTag').textContent = `جارٍ تحليل الدرس ${safeIdx + 1} من ${queue.length}...`;
  $('#summaryContent').textContent = 'جارٍ إعداد الخريطة الذهنية والشرح المفصل والأسئلة...';
  $('#downloadLessonPdfBtn').disabled = true;
  $('#startQuiz').disabled = true;

  const key = (sessionStorage.getItem(KEY_STORAGE) || '').trim();
  let pack = null;
  let mode = 'المحلل المدمج';

  try {
    if (lesson.analysisPack) {
      pack = lesson.analysisPack;
      mode = lesson.analysisModel || 'نسخة محفوظة';
    } else {
      const out = await analyzeLessonWithAI(lesson, key);
      pack = out.pack;
      mode = out.model;
      // Cache each analyzed lesson: moving backward/forward won't spend AI calls again.
      lesson.analysisPack = pack;
      lesson.analysisModel = mode;
    }
  } catch (err) {
    toast(`تعذر تحليل الدرس بالـAI؛ تم إنشاء مراجعة محلية من النص المتاح (${err.message.slice(0, 65)})`);
    pack = buildLocalLessonPack(lesson);
    lesson.analysisPack = pack;
    lesson.analysisModel = 'مراجعة محلية من المصدر';
    mode = lesson.analysisModel;
  }

  data.currentLesson = {
    id: `${Date.now().toString(36)}_${safeIdx}`,
    lessonIndex: safeIdx,
    totalLessons: queue.length,
    sourceName: data.sourceName || 'محتوى دراسي',
    mode,
    lessonTitle: pack.lessonTitle || lesson.title,
    review: pack.review,
    points: pack.points,
    mindMap: pack.mindMap,
    questions: pack.questions,
    createdAt: new Date().toLocaleString('ar-EG')
  };

  data.analyzedLessonsCount = Math.max(data.analyzedLessonsCount || 0, safeIdx + 1);
  saveData();
  renderStudio();
}

function renderStudio() {
  const total = data.lessonsQueue.length || 0;
  const idx = data.currentLessonIndex || 0;
  $('#prevLessonBtn').disabled = total <= 1 || idx <= 0;
  $('#nextLessonBtn').disabled = total <= 1 || idx >= total - 1;

  const cl = data.currentLesson;
  if (!cl) {
    $('#lessonCounter').textContent = 'الدرس 0 / 0';
    $('#lessonStatusTag').textContent = 'بانتظار تحليل الدرس';
    $('#downloadLessonPdfBtn').disabled = true;
    $('#startQuiz').disabled = true;
    renderArchive();
    return;
  }

  $('#currentLessonTitle').textContent = cl.lessonTitle;
  $('#lessonCounter').textContent = `الدرس ${idx + 1} / ${total || 1}`;
  $('#studioSourceLabel').textContent = `${cl.sourceName} • (${cl.mode}) — درس واحد فقط`;
  $('#lessonStatusTag').textContent = `جاهز: ${cl.lessonTitle}`;
  $('#summaryContent').textContent = cl.review || '';

  $('#keyPointsContent').innerHTML = (cl.points || []).length
    ? cl.points.map(p => `<li><b>${escapeHTML(p.title)}</b> — ${escapeHTML(p.detail || '')}</li>`).join('')
    : '<li class="muted-note">لا توجد نقاط.</li>';

  renderInteractiveMindMap(cl.lessonTitle, cl.mindMap || []);

  $('#expectedQuestions').innerHTML = (cl.questions || []).length
    ? cl.questions.map((q, i) => `<div class="qa-row"><b>${i + 1}. ${escapeHTML(q.q)}</b><p>${escapeHTML(q.a)}</p></div>`).join('')
    : '<div class="muted-note">لا توجد أسئلة.</div>';

  $('#downloadLessonPdfBtn').disabled = false;
  $('#startQuiz').disabled = !(cl.questions && cl.questions.length);
  renderArchive();
}

/* Export ~10-20 Page Study & Mind Map PDF (Printable / Save as PDF) */
function exportStudyPdf(lesson) {
  if (!lesson) return toast('حلّل درسًا أولًا لتصدير PDF.');

  const branches = lesson.mindMap || [];
  const points = lesson.points || [];
  const questions = lesson.questions || [];
  const reviewParas = String(lesson.review || '').split(/\n\n+/).filter(Boolean);

  // Build rich multi-section study sheets (~12-16 structured pages when printed/saved to PDF)
  const sheets = [];

  // Sheet 1: Cover & Complete Mind Map
  sheets.push(`
    <section class="sheet">
      <div class="sheet-head">
        <span class="tag">ATLAS X+ v9 • خريطة ذهنية وشرح مفصل</span>
        <h1>${escapeHTML(lesson.lessonTitle)}</h1>
        <div class="meta">المصدر: ${escapeHTML(lesson.sourceName || '')} • ${escapeHTML(lesson.createdAt || '')}</div>
      </div>
      <h2>الخريطة الذهنية للدرس</h2>
      <div class="map-cards">
        ${branches.map(b => `
          <div class="map-card">
            <div class="map-card-title">${escapeHTML(b.title)}</div>
            <ul>${(b.children || []).map(c => `<li>${escapeHTML(c)}</li>`).join('')}</ul>
          </div>
        `).join('')}
      </div>
    </section>
  `);

  // Detailed explanation sheets (grouped into ~12 pages so full lesson explanation + examples + notes span ~10-20 pages)
  const chunksPerSheet = Math.max(1, Math.ceil(reviewParas.length / 10));
  for (let i = 0; i < reviewParas.length; i += chunksPerSheet) {
    const part = reviewParas.slice(i, i + chunksPerSheet);
    const pageNum = sheets.length + 1;
    sheets.push(`
      <section class="sheet">
        <div class="sheet-top-bar"><span>${escapeHTML(lesson.lessonTitle)}</span><span>صفحة شرح ${pageNum}</span></div>
        <h2>شرح وتفصيل — الجزء ${Math.floor(i / chunksPerSheet) + 1}</h2>
        ${part.map(para => `<p class="study-para">${escapeHTML(para)}</p>`).join('')}
      </section>
    `);
  }

  // Ensure at least 10 study pages with structured key concepts & guided teaching notes
  while (sheets.length < 10) {
    const idx = sheets.length;
    const pt = points[idx % Math.max(1, points.length)] || { title: 'مراجعة تطبيقية', detail: lesson.review || '' };
    sheets.push(`
      <section class="sheet">
        <div class="sheet-top-bar"><span>${escapeHTML(lesson.lessonTitle)}</span><span>صفحة شرح ${idx + 1}</span></div>
        <h2>توسّع وشرح تطبيقي: ${escapeHTML(pt.title)}</h2>
        <p class="study-para">${escapeHTML(pt.detail)}</p>
        <div class="note-box">
          <strong>ملحوظة للشرح والمذاكرة:</strong>
          <p>اربط هذا العنصر ببقية فروع الخريطة الذهنية للدرس، وراجع الأمثلة والأسئلة التالية للتأكد من إتقان الفكرة قبل الانتقال للدرس التالي.</p>
        </div>
      </section>
    `);
  }

  // Final Sheet: Key Points & Questions
  sheets.push(`
    <section class="sheet">
      <div class="sheet-top-bar"><span>${escapeHTML(lesson.lessonTitle)}</span><span>ملخص النقاط والأسئلة</span></div>
      <h2>أهم النقاط والمفاهيم الأساسية</h2>
      <ul class="key-list">${points.map(p => `<li><strong>${escapeHTML(p.title)}:</strong> ${escapeHTML(p.detail || '')}</li>`).join('')}</ul>
      <h2>أسئلة مراجعة وإجاباتها</h2>
      ${questions.map((q, idx) => `<div class="q-box"><strong>س${idx + 1}: ${escapeHTML(q.q)}</strong><div>الإجابة: ${escapeHTML(q.a)}</div></div>`).join('')}
    </section>
  `);

  const win = window.open('', '_blank');
  if (!win) return toast('اسمح للنوافذ المنبثقة لحفظ ملف PDF.');

  win.document.write(`<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHTML(lesson.lessonTitle)} — ATLAS X+ v9 PDF</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Cairo', sans-serif; background: #16161c; color: #16161c; margin: 0; padding: 20px; }
    .toolbar { max-width: 820px; margin: 0 auto 16px; display: flex; justify-content: space-between; align-items: center; color: #fff; }
    .print-btn { padding: 10px 18px; border-radius: 10px; border: 0; background: #c93b55; color: #fff; font-weight: 700; cursor: pointer; }
    .sheet { max-width: 820px; min-height: 1020px; margin: 0 auto 24px; background: #ffffff; padding: 36px 40px; border-radius: 12px; page-break-after: always; break-after: page; }
    .sheet:last-child { page-break-after: auto; break-after: auto; }
    .sheet-head { border-bottom: 2px solid #16161c; padding-bottom: 14px; margin-bottom: 20px; }
    .tag { font-size: 12px; font-weight: 700; color: #c93b55; }
    h1 { margin: 6px 0; font-size: 24px; }
    .meta { font-size: 12px; color: #666; }
    .sheet-top-bar { display: flex; justify-content: space-between; font-size: 11px; color: #777; border-bottom: 1px solid #e5e5ec; padding-bottom: 8px; margin-bottom: 16px; }
    h2 { font-size: 17px; margin: 14px 0 10px; border-right: 4px solid #c93b55; padding-right: 10px; }
    .map-cards { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    .map-card { border: 1px solid #dcdce6; border-radius: 10px; padding: 12px; background: #fafafa; }
    .map-card-title { font-weight: 800; font-size: 13.5px; margin-bottom: 6px; color: #c93b55; }
    ul { margin: 0; padding-right: 18px; font-size: 12.5px; line-height: 1.85; }
    .study-para { font-size: 13.5px; line-height: 2; margin: 0 0 14px; white-space: pre-wrap; }
    .note-box { margin-top: 18px; padding: 14px; border-radius: 10px; background: #f8f5f6; border: 1px solid #e8cfd5; font-size: 12.5px; }
    .q-box { margin-bottom: 12px; font-size: 12.5px; line-height: 1.8; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .sheet { margin: 0; border-radius: 0; box-shadow: none; min-height: auto; padding: 24px; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>عدد صفحات الشرح والخريطة: ${sheets.length} صفحة</span>
    <button class="print-btn" onclick="window.print()">حفظ كـ PDF / طباعة</button>
  </div>
  ${sheets.join('')}
</body>
</html>`);
  win.document.close();
  setTimeout(() => win.print(), 350);
}

/* Move current lesson map to Archive when clicking "اختبار" and start quiz */
function archiveAndStartQuiz() {
  const cl = data.currentLesson;
  if (!cl) return toast('حلّل درسًا أولًا لبدء الاختبار.');

  const exists = data.archive.some(a => a.id === cl.id);
  if (!exists) {
    data.archive.unshift({
      ...structuredClone(cl),
      archivedAt: new Date().toLocaleString('ar-EG')
    });
  }
  saveData();
  renderArchive();

  const qs = (cl.questions && cl.questions.length)
    ? cl.questions.slice(0, 12)
    : buildLocalLessonPack(cl).questions;

  quiz = {
    lessonTitle: cl.lessonTitle,
    questions: qs,
    index: 0,
    hearts: 3,
    score: 0,
    answered: false,
    mistakes: [],
    time: 25
  };

  $('#quizPanel').classList.remove('hidden');
  $('#quizPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  toast(`تم نقل خريطة «${cl.lessonTitle}» إلى المحفوظات وبدء الاختبار.`);
  showQuizQ();
}

function renderArchive() {
  const list = $('#archiveList');
  if (!list) return;
  $('#archiveBadgeCount').textContent = `${data.archive.length} محفوظات`;

  if (!data.archive.length) {
    list.innerHTML = '<div class="muted-note">لا توجد خرائط في المحفوظات بعد.</div>';
    return;
  }

  list.innerHTML = data.archive.map((item, idx) => `
    <div class="archive-item">
      <strong>${escapeHTML(item.lessonTitle)}</strong>
      <small>${escapeHTML(item.sourceName || '')} • ${escapeHTML(item.archivedAt || '')}</small>
      <div class="archive-btns">
        <button type="button" class="glass-btn-secondary" data-open-arch="${idx}">عرض الخريطة</button>
        <button type="button" class="ghost-btn" data-pdf-arch="${idx}">تنزيل PDF</button>
      </div>
    </div>
  `).join('');

  $$('[data-open-arch]').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = data.archive[Number(btn.dataset.openArch)];
      if (!item) return;
      data.currentLesson = structuredClone(item);
      saveData();
      renderStudio();
      toast(`تم عرض «${item.lessonTitle}» من المحفوظات.`);
    });
  });

  $$('[data-pdf-arch]').forEach(btn => {
    btn.addEventListener('click', () => {
      const item = data.archive[Number(btn.dataset.pdfArch)];
      exportStudyPdf(item);
    });
  });
}

function showQuizQ() {
  clearInterval(quizTimerId);
  quiz.answered = false;
  quiz.time = 25;
  const q = quiz.questions[quiz.index];

  $('#quizQuestionNo').textContent = `${quiz.index + 1} / ${quiz.questions.length}`;
  $('#quizHearts').textContent = '♥ '.repeat(quiz.hearts);
  $('#quizTimer').textContent = `${quiz.time}s`;
  $('#quizBar').style.width = `${(quiz.index / quiz.questions.length) * 100}%`;
  $('#quizQuestion').textContent = q.q;
  $('#quizFeedback').textContent = '';
  $('#nextQuestion').classList.add('hidden');

  const opts = Array.isArray(q.options) && q.options.length ? q.options : [q.a, 'اختيار 2', 'اختيار 3', 'اختيار 4'];
  $('#quizAnswers').innerHTML = opts.map((opt, i) => `<button type="button" class="ans-btn" data-opt="${i}">${escapeHTML(opt)}</button>`).join('');
  $$('.ans-btn').forEach(b => b.addEventListener('click', () => pickQuizAns(Number(b.dataset.opt))));

  quizTimerId = setInterval(() => {
    quiz.time--;
    $('#quizTimer').textContent = `${quiz.time}s`;
    if (quiz.time <= 0) pickQuizAns(-1);
  }, 1000);
}

function pickQuizAns(idx) {
  if (!quiz || quiz.answered) return;
  quiz.answered = true;
  clearInterval(quizTimerId);
  const q = quiz.questions[quiz.index];
  const correctIdx = Number.isInteger(q.correct) ? q.correct : 0;
  const ok = idx === correctIdx;
  if (ok) quiz.score++; else { quiz.hearts--; quiz.mistakes.push({question:q.q,topic:q.topic||'مفهوم الدرس'}); }

  $$('.ans-btn').forEach((b, i) => {
    b.disabled = true;
    if (i === correctIdx) b.classList.add('correct');
    else if (i === idx) b.classList.add('wrong');
  });

  $('#quizHearts').textContent = '♥ '.repeat(Math.max(0, quiz.hearts));
  const rationale = q.explanation || q.a || 'راجع شرح الدرس.';
  $('#quizFeedback').textContent = ok
    ? `إجابة صحيحة ✓ ${rationale}`
    : `ليست الإجابة الصحيحة. ${q.options?.[correctIdx] || q.a}. التوضيح: ${rationale}`;
  $('#nextQuestion').classList.remove('hidden');
}

function advanceQuiz() {
  if (quiz.index === quiz.questions.length - 1 || quiz.hearts <= 0) {
    clearInterval(quizTimerId);
    const pct = Math.round((quiz.score / quiz.questions.length) * 100);
    const earned = rankFromPct(pct);
    if (RANK_ORDER.indexOf(earned) > RANK_ORDER.indexOf(normalizeRank(data.rank))) {
      data.rank = earned;
    }
    saveData();

    $('#quizPanel').classList.add('hidden');
    $('#resultRankBadge').textContent = data.rank;
    $('#resultTitle').textContent = `نتيجة الاختبار: ${earned}`;
    $('#resultText').textContent = `أجبت عن ${quiz.score} من ${quiz.questions.length} (${pct}%) في «${quiz.lessonTitle}». رتبتك: ${data.rank}. ${quiz.mistakes.length ? 'نقاط تحتاج مراجعة: '+[...new Set(quiz.mistakes.map(m=>m.topic))].join('، ') : 'أداء ممتاز؛ لم تسجل أخطاء.'} خريطة الدرس محفوظة في المحفوظات.`;
    $('#celebration').classList.remove('hidden');
    return;
  }
  quiz.index++;
  showQuizQ();
}

/* Schedule */
function initSchedule() {
  $('#subjectSelect').innerHTML = SUBJECTS.map(s => `<option>${escapeHTML(s)}</option>`).join('');
  $('#daySelect').innerHTML = DAYS.map(d => `<option>${d}</option>`).join('');

  $('#sessionForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = $('#sessionTitle').value.trim();
    if (!title) return;
    data.sessions.push({
      id: Date.now().toString(36),
      subject: $('#subjectSelect').value,
      title,
      day: $('#daySelect').value,
      time: $('#timeSelect').value,
      duration: Number($('#durationSelect').value),
      done: false
    });
    $('#sessionTitle').value = '';
    saveData();
    renderSchedule();
    toast('تمت إضافة الحصة.');
  });

  renderSchedule();
}

function renderSchedule() {
  const list = $('#weekList');
  if (!list) return;
  $('#sessionCount').textContent = `${data.sessions.length} حصص`;
  if (!data.sessions.length) {
    list.innerHTML = '<div class="muted-note">لا توجد حصص مجدولة بعد.</div>';
    return;
  }

  list.innerHTML = DAYS.map(day => {
    const items = data.sessions.filter(s => s.day === day);
    if (!items.length) return '';
    return `<div class="day-group"><h4>${day}</h4>${items.map(s => `
      <div class="session-row ${s.done ? 'done' : ''}">
        <input type="checkbox" data-chk="${s.id}" ${s.done ? 'checked' : ''} />
        <div class="session-info">
          <div class="session-title">${escapeHTML(s.title)}</div>
          <div class="session-meta">${escapeHTML(s.subject)} • ${s.time} • ${s.duration} د</div>
        </div>
        <div class="session-del"><button type="button" data-rm="${s.id}">×</button></div>
      </div>`).join('')}</div>`;
  }).join('');

  $$('[data-chk]').forEach(el => el.addEventListener('change', () => {
    const item = data.sessions.find(x => x.id === el.dataset.chk);
    if (item) { item.done = el.checked; saveData(); renderSchedule(); }
  }));

  $$('[data-rm]').forEach(el => el.addEventListener('click', () => {
    data.sessions = data.sessions.filter(x => x.id !== el.dataset.rm);
    saveData();
    renderSchedule();
  }));
}

/* Admin Security (SHA-256), Analytics & Protected AI Vault */
const ADMIN_PASS_HASH_KEY = 'atlas_v6_1_admin_hash';
const ADMIN_DEVICE_KEY = 'atlas_v6_1_device_id';
const ADMIN_VISIT_LOG_KEY = 'atlas_v6_1_visit_log';
const DEFAULT_ADMIN_PASS = '';
let adminUnlocked = false;

const ADMIN_PASS_SALT_KEY = 'atlas_admin_pass_salt_v2';
async function deriveAdminHash(plain, saltHex) {
  if (!globalThis.crypto?.subtle) throw new Error('يلزم فتح الموقع عبر HTTPS لتفعيل حماية كلمة المرور.');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(String(plain)), 'PBKDF2', false, ['deriveBits']);
  const salt = Uint8Array.from((saltHex.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'}, key, 256);
  return [...new Uint8Array(bits)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function randomSalt() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function storeAdminPassword(plain) {
  const salt = randomSalt();
  const hash = await deriveAdminHash(plain, salt);
  localStorage.setItem(ADMIN_PASS_SALT_KEY, salt);
  localStorage.setItem(ADMIN_PASS_HASH_KEY, hash);
}
async function verifyAdminPassword(plain) {
  const salt = localStorage.getItem(ADMIN_PASS_SALT_KEY);
  const hash = localStorage.getItem(ADMIN_PASS_HASH_KEY);
  if (!salt || !hash) return false;
  const candidate = await deriveAdminHash(plain, salt);
  return candidate === hash;
}

function getOrCreateDeviceId() {
  let id = localStorage.getItem(ADMIN_DEVICE_KEY);
  if (!id) {
    id = 'DEV-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    localStorage.setItem(ADMIN_DEVICE_KEY, id);
  }
  return id;
}

function recordSiteVisit() {
  const deviceId = getOrCreateDeviceId();
  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(ADMIN_VISIT_LOG_KEY) || '[]');
    if (!Array.isArray(log)) log = [];
  } catch {
    log = [];
  }
  log.unshift({
    deviceId,
    time: new Date().toLocaleString('ar-EG'),
    path: location.pathname || '/'
  });
  localStorage.setItem(ADMIN_VISIT_LOG_KEY, JSON.stringify(log.slice(0, 40)));
}

function getVisitStats() {
  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(ADMIN_VISIT_LOG_KEY) || '[]');
    if (!Array.isArray(log)) log = [];
  } catch {
    log = [];
  }
  const uniqueDevices = new Set(log.map(entry => entry.deviceId)).size;
  return { totalVisits: log.length, uniqueDevices: Math.max(1, uniqueDevices), log };
}

function maskSecretKey(rawKey) {
  const k = String(rawKey || '').trim();
  if (!k) return 'لا يوجد مفتاح خارجي (سحابي مجاني)';
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 4)}••••••${k.slice(-4)}`;
}

function renderAdminDashboard() {
  const stats = getVisitStats();
  $('#adminVisitsTotal').textContent = stats.totalVisits;
  $('#adminUniqueDevices').textContent = stats.uniqueDevices;
  $('#adminArchivedCount').textContent = (data.archive || []).length;

  const savedKey = (sessionStorage.getItem(KEY_STORAGE) || '').trim();
  $('#adminKeyStateLabel').textContent = savedKey ? 'مفعّل' : 'مجاني';
  $('#adminKeyMaskLabel').textContent = maskSecretKey(savedKey);

  const infoItems = [
    { title: 'الإصدار والواجهة', detail: 'ATLAS v6.1 — iOS 27 Liquid Glass' },
    { title: 'الوضع الحالي للتحليل', detail: 'تحليل درس بدرس + خرائط ذهنية + تصدير PDF (10–20 صفحة شرح)' },
    { title: 'أرشفة الاختبار', detail: 'يتم نقل الخريطة تلقائيًا إلى المحفوظات عند الضغط على «اختبار»' },
    { title: 'معرّف الجهاز الحالي', detail: getOrCreateDeviceId() }
  ];
  $('#adminSiteInfoList').innerHTML = infoItems
    .map(item => `<li><b>${escapeHTML(item.title)}:</b> ${escapeHTML(item.detail)}</li>`)
    .join('');

  const logBox = $('#adminVisitLog');
  if (!stats.log.length) {
    logBox.innerHTML = '<div class="muted-note">لا توجد سجلات دخول بعد.</div>';
  } else {
    logBox.innerHTML = stats.log.slice(0, 12).map((entry, idx) => `
      <div class="qa-row">
        <b>دخول #${stats.totalVisits - idx} — جهاز ${escapeHTML(entry.deviceId)}</b>
        <p>${escapeHTML(entry.time)} • ${escapeHTML(entry.path)}</p>
      </div>
    `).join('');
  }
}

let adminIdleTimer = null;
function stopAdminIdleLock(){ if(adminIdleTimer) clearTimeout(adminIdleTimer); adminIdleTimer=null; }
function resetAdminIdleTimer(){ if(!adminUnlocked) return; stopAdminIdleLock(); adminIdleTimer=setTimeout(()=>{adminUnlocked=false;syncAdminLockUI();toast('تم قفل الأدمن تلقائيًا بعد 10 دقائق من عدم النشاط.');},10*60*1000); }
function startAdminIdleLock(){ resetAdminIdleTimer(); }

function syncAdminLockUI() {
  const hasCustomHash = !!localStorage.getItem(ADMIN_PASS_HASH_KEY);
  $('#adminFirstSetupBox').classList.toggle('hidden', hasCustomHash);
  $('#adminGateHint').textContent = hasCustomHash
    ? 'أدخل كلمة مرور الأدمن لفتح إعدادات هذا المتصفح. سيتم القفل تلقائيًا بعد 10 دقائق من عدم النشاط.'
    : `أدخل باسوورد الأدمن أو عيّن باسووردًا جديدًا خاصًا بك بالأسفل. القفل محلي داخل المتصفح وليس نظام صلاحيات على الخادم.`;

  $('#adminLockView').classList.toggle('hidden', adminUnlocked);
  $('#adminUnlockedView').classList.toggle('hidden', !adminUnlocked);
  if (adminUnlocked) {
    renderAdminDashboard();
  }
}

function openAdminPage() {
  navigate('admin');
  syncAdminLockUI();
  if (!adminUnlocked) {
    $('#adminPasswordInput').value = '';
    setTimeout(() => $('#adminPasswordInput')?.focus(), 80);
  }
}

/* Settings & Protected AI Vault */
function refreshAiBadge() {
  const hasKey = !!(sessionStorage.getItem(KEY_STORAGE) || '').trim();
  const badge = $('#geminiStatusBadge');
  if (badge) {
    badge.textContent = hasKey ? 'مفتاح AI محمي ✓' : 'سحابي مجاني جاهز ✓';
    badge.classList.add('online');
  }
  const adminChip = $('#adminAiStatusChip');
  if (adminChip) {
    adminChip.textContent = hasKey ? 'مفتاح AI محفوظ ✓' : 'الوضع السحابي المجاني ✓';
  }
  if (adminUnlocked) {
    renderAdminDashboard();
  }
}

function initAdminAndSettings() {
  if (localStorage.getItem(ADMIN_PASS_HASH_KEY) && !localStorage.getItem(ADMIN_PASS_SALT_KEY)) localStorage.removeItem(ADMIN_PASS_HASH_KEY);
  localStorage.removeItem('atlas_v6_1_ai_key'); // purge legacy persistent API key from earlier builds
  ['pointerdown','keydown','touchstart','scroll'].forEach(ev=>document.addEventListener(ev,resetAdminIdleTimer,{passive:true}));
  const savedKey = sessionStorage.getItem(KEY_STORAGE) || '';
  $('#geminiKey').value = savedKey;
  if (savedKey) toast('تم استعادة مفتاح AI لهذه الجلسة فقط.');
  refreshAiBadge();
  syncAdminLockUI();

  $('#openAdminGateBtn')?.addEventListener('click', openAdminPage);
  $('#settingsOpenAdminBtn')?.addEventListener('click', openAdminPage);

  $('#lockAdminBtn')?.addEventListener('click', () => {
    stopAdminIdleLock();
    adminUnlocked = false;
    $('#adminPasswordInput').value = '';
    syncAdminLockUI();
    toast('تم قفل صفحة الأدمن.');
  });

  $('#adminUnlockForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const typed = $('#adminPasswordInput').value || '';
    const isValid = await verifyAdminPassword(typed).catch(err => { toast(err.message); return false; });

    if (!isValid) {
      toast('باسوورد الأدمن غير صحيح!');
      return;
    }

    adminUnlocked = true;
    startAdminIdleLock();
    $('#adminPasswordInput').value = '';
    syncAdminLockUI();
    toast('مرحبًا بك في صفحة الأدمن ✓');
  });

  $('#setInitialAdminPassBtn')?.addEventListener('click', async () => {
    const newPass = ($('#newAdminPassInput').value || '').trim();
    if (newPass.length < 8) {
      return toast('اختر كلمة مرور من 8 أحرف أو أرقام على الأقل.');
    }
    await storeAdminPassword(newPass);
    $('#newAdminPassInput').value = '';
    adminUnlocked = true;
    startAdminIdleLock();
    syncAdminLockUI();
    toast('تم حفظ باسوورد الأدمن وفتح الصفحة!');
  });

  $('#changeAdminPassForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    if (!adminUnlocked) return toast('افتح صفحة الأدمن أولًا.');
    const nextPass = ($('#changeAdminPassInput').value || '').trim();
    if (nextPass.length < 8) {
      return toast('يجب أن يكون الباسوورد 8 أحرف على الأقل.');
    }
    await storeAdminPassword(nextPass);
    $('#changeAdminPassInput').value = '';
    toast('تم تحديث باسوورد الأدمن بنجاح ✓');
  });

  $('#toggleKeyVisibilityBtn')?.addEventListener('click', () => {
    if (!adminUnlocked) return;
    const inp = $('#geminiKey');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  $('#clearVisitLogBtn')?.addEventListener('click', () => {
    if (!adminUnlocked) return;
    localStorage.removeItem(ADMIN_VISIT_LOG_KEY);
    recordSiteVisit();
    renderAdminDashboard();
    toast('تم تحديث سجل الدخول.');
  });

  $('#saveGeminiKey').addEventListener('click', () => {
    if (!adminUnlocked) return toast('ادخل بباسوورد الأدمن أولًا.');
    const val = $('#geminiKey').value.trim();
    if (!val) {
      sessionStorage.removeItem(KEY_STORAGE);
      refreshAiBadge();
      return toast('تم تفعيل الوضع السحابي المجاني بدون مفتاح.');
    }
    sessionStorage.setItem(KEY_STORAGE, val);
    $('#geminiKey').type = 'password';
    refreshAiBadge();
    toast('تم حفظ المفتاح مؤقتًا لهذه الجلسة فقط.');
  });

  $('#clearGeminiKey').addEventListener('click', () => {
    if (!adminUnlocked) return toast('ادخل بباسوورد الأدمن أولًا.');
    sessionStorage.removeItem(KEY_STORAGE);
    $('#geminiKey').value = '';
    refreshAiBadge();
    toast('تمت إزالة المفتاح والعودة للوضع السحابي المجاني.');
  });

  $('#testGeminiBtn').addEventListener('click', async () => {
    if (!adminUnlocked) return toast('ادخل بباسوورد الأدمن أولًا.');
    const val = ($('#geminiKey').value || sessionStorage.getItem(KEY_STORAGE) || '').trim();
    toast('جارٍ اختبار الاتصال...');
    try {
      const { model } = await callAI(val, 'Reply with OK', 15);
      if (val) sessionStorage.setItem(KEY_STORAGE, val);
      refreshAiBadge();
      toast(`الاتصال شغال عبر ${model} ✦`);
    } catch (err) {
      toast(`تنبيه: ${err.message}`);
    }
  });

  $('#studentName').value = data.profile.name;
  $('#schoolYear').value = data.profile.year;
  $('#track').value = data.profile.track;

  $('#profileForm').addEventListener('submit', e => {
    e.preventDefault();
    data.profile = {
      name: $('#studentName').value.trim() || 'طالب ATLAS',
      year: $('#schoolYear').value,
      track: $('#track').value
    };
    saveData();
    toast('تم حفظ البيانات.');
  });

  $('#langBtn').addEventListener('click', () => {
    data.language = data.language === 'ar' ? 'en' : 'ar';
    applyLanguage();
    saveData();
  });

  $('#exportData').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'atlas-xplus-v9-backup.json';
    a.click();
  });

  $('#resetData').addEventListener('click', () => {
    if (!confirm('إعادة ضبط جميع بيانات ATLAS X+؟')) return;
    localStorage.clear();
    location.reload();
  });
}


/* Source-aware curriculum library.
   Never invent unit/lesson names when a verified book source is unavailable. */
const ATLAS_GRADES = (window.ATLAS_CURRICULUM?.grades || []).map(g => g.name);
const PREP_SUBJECTS = window.ATLAS_CURRICULUM?.grades?.find(g=>g.stage==='prep')?.subjects || [];
const SEC_SUBJECTS = window.ATLAS_CURRICULUM?.grades?.find(g=>g.stage==='secondary')?.subjects || [];
let librarySelection = {grade:ATLAS_GRADES[0] || '',subject:PREP_SUBJECTS[0] || '',term:'1'};

function initLibrary(){
  const g=$('#libGrade'),s=$('#libSubject');
  if(!g||!s)return;
  g.innerHTML=ATLAS_GRADES.map(x=>`<option>${escapeHTML(x)}</option>`).join('');
  g.value=data.profile.year && ATLAS_GRADES.includes(data.profile.year)?data.profile.year:(ATLAS_GRADES[0]||'');
  const updateSubjects=()=>{
    const gradeRecord=window.ATLAS_CURRICULUM?.grades?.find(x=>x.name===g.value);
    const list=gradeRecord?.subjects || [];
    s.innerHTML=list.map(x=>`<option>${escapeHTML(x)}</option>`).join('');
    librarySelection.grade=g.value;
    librarySelection.subject=s.value=list.includes(s.value)?s.value:(list[0]||'');
    renderLibrary();
  };
  g.addEventListener('change',updateSubjects);
  s.addEventListener('change',()=>{librarySelection.subject=s.value;renderLibrary();});
  $('#libTerm').addEventListener('change',e=>{librarySelection.term=e.target.value;renderLibrary();});
  $('#libSearch').addEventListener('input',renderLibrary);
  updateSubjects();
}
function renderLibrary(){
  const host=$('#libraryUnits');if(!host)return;
  const grade=$('#libGrade').value,subject=$('#libSubject').value,term=$('#libTerm').value;
  const query=($('#libSearch').value||'').trim().toLowerCase();
  const termLabel=term==='1'?'الفصل الدراسي الأول':'الفصل الدراسي الثاني';
  const books=(window.ATLAS_CURRICULUM?.books||[]).filter(b=>
    b.grade===grade && b.subject===subject && String(b.term)===term && b.verified===true
  );
  const visible=books.filter(b=>(`${b.title||''} ${b.edition||''}`).toLowerCase().includes(query));
  $('#libCount').textContent=`${grade} • ${subject} • ${termLabel} • ${visible.length} كتاب موثق`;
  if(!visible.length){
    host.innerHTML=`<article class="glass-panel library-source-empty">
      <div class="source-empty-icon">⌕</div>
      <span class="source-status">بانتظار مصدر رسمي موثّق</span>
      <h3>${escapeHTML(subject)} — ${escapeHTML(grade)}</h3>
      <p>لم يُدمج كتاب موثّق لهذه المادة والفصل بعد. لن نعرض وحدات أو دروساً عامة على أنها من كتاب الوزارة.</p>
      <div class="source-empty-meta">
        <span>العام المستهدف: 2026/2027</span>
        <span>${escapeHTML(termLabel)}</span>
      </div>
      <div class="official-source-links" aria-label="روابط مصادر وزارة التربية والتعليم">
        <a href="https://ellibrary.moe.gov.eg/Books/Books-Preparatory/" target="_blank" rel="noopener noreferrer">كتب المرحلة الإعدادية ↗</a>
        <a href="https://ellibrary.moe.gov.eg/Books/Books-sec/" target="_blank" rel="noopener noreferrer">كتب المرحلة الثانوية ↗</a>
        <a href="https://ellibrary.moe.gov.eg/EgyptianBaccalaureate/CoreSubjects/" target="_blank" rel="noopener noreferrer">البكالوريا المصرية — المواد الأساسية ↗</a>
        <a href="https://ellibrary.moe.gov.eg/EgyptianBaccalaureate/SpecializedSubjects/" target="_blank" rel="noopener noreferrer">البكالوريا المصرية — المواد التخصصية ↗</a>
        <a href="https://ellibrary.moe.gov.eg/EgyptianBaccalaureate/Activities/" target="_blank" rel="noopener noreferrer">البكالوريا المصرية — الأنشطة ↗</a>
      </div>
      <p class="source-rights-note">هذه روابط مباشرة للمصادر الرسمية التي زودتني بها. لم أتمكن من جلب محتوى صفحات الوزارة داخل بيئة البناء، لذلك لم أضف عناوين كتب أو دروسًا غير متحقق منها. عند توافر المصدر، سيُضاف مرجع الكتاب الرسمي مع شرح أصلي وأمثلة وخريطة وأسئلة من إعداد ATLAS.</p>
    </article>`;
    return;
  }
  host.innerHTML=visible.map(book=>`<article class="library-unit">
    <div class="library-unit-head"><div><h3>${escapeHTML(book.title)}</h3><small>${escapeHTML(book.edition||'طبعة غير محددة')} • مصدر موثق</small></div><span>✓</span></div>
    <div class="library-lessons">${(book.units||[]).map(unit=>`<section class="library-unit">
      <div class="library-unit-head"><div><h4>${escapeHTML(unit.title)}</h4><small>${(unit.lessons||[]).length} درس</small></div></div>
      <div class="library-lessons">${(unit.lessons||[]).map(lesson=>`<button class="library-lesson" data-library-lesson="${escapeHTML(lesson.id)}" data-book="${escapeHTML(book.id)}"><span><strong>${escapeHTML(lesson.title)}</strong><small>شرح • خريطة • بنك أسئلة</small></span><span class="lesson-arrow">←</span></button>`).join('')}</div>
    </section>`).join('')}</div>
  </article>`).join('');
  $$('[data-library-lesson]',host).forEach(btn=>btn.addEventListener('click',()=>{
    const book=visible.find(b=>b.id===btn.dataset.book);
    const lesson=book?.units?.flatMap(u=>u.lessons||[]).find(l=>l.id===btn.dataset.libraryLesson);
    if(lesson)openVerifiedLibraryLesson(lesson,book);
  }));
}
async function openVerifiedLibraryLesson(lesson,book){
  if(!lesson.content){
    toast('محتوى الشرح لهذا الدرس لم يُستكمل توثيقه بعد.');
    return;
  }
  const textContent=lesson.content.explanation||'';
  const sourceText=`${lesson.title}\n${book.title}\n${textContent}`;
  data.sourceName=`${book.title} • ${book.edition||''}`;
  data.sourceText=sourceText;
  data.lessonsQueue=[{title:lesson.title,text:sourceText,subject:book.subject,grade:book.grade,unit:lesson.unitTitle||'',isCatalogSeed:false}];
  data.currentLessonIndex=0;
  saveData();
  navigate('studio');
  await runSingleLesson(0);
}

/* SVG mind map with node expansion, zoom, pan, and fit-to-view. */
function renderInteractiveMindMap(rootTitle, branches){
  const host=$('#mindMap');if(!host)return;
  if(!branches.length){host.innerHTML='<div class="muted-note">لا توجد فروع خريطة لهذا الدرس.</div>';return;}
  const normalized=branches.map((b,i)=>({title:String(b.title||`فرع ${i+1}`),children:(Array.isArray(b.children)?b.children:[]).map(c=>typeof c==='string'?c:(c.title||JSON.stringify(c)))}));
  const state={scale:1,tx:0,ty:0,collapsed:new Set()};
  host.innerHTML=`<div class="mindmap-tools"><button type="button" data-mm="in">تكبير +</button><button type="button" data-mm="out">تصغير −</button><button type="button" data-mm="fit">ملاءمة</button><button type="button" data-mm="expand">فتح الفروع</button></div><svg id="atlasMindSvg" viewBox="0 0 1000 540" role="img" aria-label="خريطة ذهنية تفاعلية للدرس"><g id="atlasMindWorld"></g></svg><div class="mm-svg-hint">اضغط على أي فرع لفتح أو طيّ تفاصيله، واسحب الرسم للتحريك</div>`;
  const svg=$('#atlasMindSvg'),world=$('#atlasMindWorld');
  const draw=()=>{
    const rootX=850,rootY=270,branchX=575,leafX=250;
    const gap=500/Math.max(1,normalized.length);
    let links='',nodes='';
    normalized.forEach((b,i)=>{
      const by=gap*(i+.5)+20,expanded=!state.collapsed.has(i),children=expanded?b.children:[];
      links+=`<path class="mm-svg-link" d="M ${rootX-112} ${rootY} C 760 ${rootY}, 710 ${by}, ${branchX+112} ${by}"/>`;
      nodes+=`<g data-branch="${i}" tabindex="0" role="button" aria-label="فتح أو طي ${escapeHTML(b.title)}"><rect class="mm-svg-node branch" x="${branchX-112}" y="${by-24}" width="224" height="48" rx="14"/><text class="mm-svg-label" x="${branchX}" y="${by+5}">${escapeHTML(b.title.slice(0,28))}</text></g>`;
      if(expanded&&children.length){
        const chGap=Math.min(54,330/children.length),start=by-(children.length-1)*chGap/2;
        children.forEach((c,j)=>{
          const cy=start+j*chGap;
          links+=`<path class="mm-svg-link" d="M ${branchX-112} ${by} C 420 ${by}, 400 ${cy}, ${leafX+105} ${cy}"/>`;
          nodes+=`<g><rect class="mm-svg-node" x="${leafX-105}" y="${cy-18}" width="210" height="36" rx="11"/><text class="mm-svg-label" x="${leafX}" y="${cy+4}">${escapeHTML(String(c).slice(0,27))}</text></g>`;
        });
      }
    });
    nodes+=`<g><rect class="mm-svg-node root" x="${rootX-112}" y="${rootY-38}" width="224" height="76" rx="19"/><text class="mm-svg-label" x="${rootX}" y="${rootY-3}">${escapeHTML(rootTitle.slice(0,27))}</text><text class="mm-svg-hint" x="${rootX}" y="${rootY+18}">المفهوم الرئيسي</text></g>`;
    world.innerHTML=links+nodes;
    world.setAttribute('transform',`translate(${state.tx} ${state.ty}) translate(500 270) scale(${state.scale}) translate(-500 -270)`);
    $$('[data-branch]',world).forEach(n=>{
      const toggle=()=>{const i=Number(n.dataset.branch);state.collapsed.has(i)?state.collapsed.delete(i):state.collapsed.add(i);draw();};
      n.addEventListener('click',toggle);n.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});
    });
  };
  const setScale=v=>{state.scale=Math.max(.55,Math.min(2.2,v));draw();};
  $$('[data-mm]',host).forEach(b=>b.addEventListener('click',()=>{
    const a=b.dataset.mm;
    if(a==='in')setScale(state.scale*1.18);
    if(a==='out')setScale(state.scale/1.18);
    if(a==='fit'){state.scale=1;state.tx=0;state.ty=0;draw();}
    if(a==='expand'){state.collapsed.clear();draw();}
  }));
  let drag=null;
  svg.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,tx:state.tx,ty:state.ty};svg.setPointerCapture(e.pointerId);});
  svg.addEventListener('pointermove',e=>{if(!drag)return;state.tx=drag.tx+(e.clientX-drag.x)*1.15;state.ty=drag.ty+(e.clientY-drag.y)*1.15;world.setAttribute('transform',`translate(${state.tx} ${state.ty}) translate(500 270) scale(${state.scale}) translate(-500 -270)`);});
  svg.addEventListener('pointerup',()=>drag=null);svg.addEventListener('pointercancel',()=>drag=null);
  draw();
}

function init() {
  document.body.dataset.accent = data.accent || 'crimson';
  $$('.swatch').forEach(s => {
    s.classList.toggle('selected', s.dataset.accent === data.accent);
    s.addEventListener('click', () => applyAccent(s.dataset.accent));
  });

  $$('.dock-item').forEach(b => b.addEventListener('click', () => navigate(b.dataset.page)));
  $$('[data-go]').forEach(b => b.addEventListener('click', () => navigate(b.dataset.go)));

  $('#prevLessonBtn').addEventListener('click', () => runSingleLesson((data.currentLessonIndex || 0) - 1));
  $('#nextLessonBtn').addEventListener('click', () => runSingleLesson((data.currentLessonIndex || 0) + 1));
  $('#downloadLessonPdfBtn').addEventListener('click', () => exportStudyPdf(data.currentLesson));
  $('#startQuiz').addEventListener('click', archiveAndStartQuiz);
  $('#nextQuestion').addEventListener('click', advanceQuiz);
  $('#closeCelebration').addEventListener('click', () => $('#celebration').classList.add('hidden'));

  initLibrary();
  initSourceTabs();
  initAnalyzer();
  initSchedule();
  recordSiteVisit();
  initAdminAndSettings();
  applyLanguage();
  renderStudio();
  renderDashboard();

  window.addEventListener('resize', () => updateDockIndicator($('.dock-item.active')));
  requestAnimationFrame(() => updateDockIndicator($('.dock-item.active')));

  if (data.sourceText) {
    $('#extractedText').value = data.sourceText;
    updateCharCounter();
    $('#sendToStudio').disabled = false;
  }
}

init();


/* ATLAS X+ Interactive SVG Mind Map Engine */
const AtlasMindMapEngine = (() => {
  let scale = 1;
  let panX = 0;
  let panY = 0;
  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let collapsedIds = new Set();
  let currentNodes = [];

  function render(nodes = []) {
    currentNodes = Array.isArray(nodes) ? nodes : [];
    const container = $('#mindMap');
    if (!container) return;
    if (!currentNodes.length) {
      container.innerHTML = '<div class="muted-note">لا توجد بيانات خريطة ذهنية موثقة لهذا الدرس بعد.</div>';
      return;
    }
    const width = Math.max(680, container.clientWidth || 720);
    const height = 380;
    const cx = width / 2;
    const cy = 70;
    const spread = Math.min(260, (width - 120) / Math.max(1, currentNodes.length));

    let svgParts = [];
    svgParts.push(`<svg id="atlasSvgMap" viewBox="0 0 ${width} ${height}" width="100%" height="380" style="user-select:none;cursor:grab;display:block;">`);
    svgParts.push(`<g id="mmViewport" transform="translate(${panX}, ${panY}) scale(${scale})">`);

    const rootX = cx;
    const rootY = 46;
    svgParts.push(`<g class="mm-node" data-id="root" transform="translate(${rootX}, ${rootY})">`);
    svgParts.push(`<rect x="-90" y="-20" width="180" height="40" rx="14" fill="rgba(var(--accent-rgb),0.28)" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" />`);
    svgParts.push(`<text x="0" y="5" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">مفاهيم الدرس</text></g>`);

    currentNodes.forEach((node, idx) => {
      const nid = node.id || `node-${idx}`;
      const label = escapeHTML(node.label || node.title || `مفهوم ${idx + 1}`);
      const desc = escapeHTML(node.summary || node.description || 'لا يوجد وصف إضافي مسجل لهذه العقدة.');
      const x = 90 + idx * ((width - 180) / Math.max(1, currentNodes.length - 1 || 1));
      const y = 175 + (idx % 2) * 32;

      svgParts.push(`<line x1="${rootX}" y1="${rootY + 20}" x2="${x}" y2="${y - 20}" stroke="rgba(255,255,255,0.35)" stroke-width="1.5" />`);
      svgParts.push(`<g class="mm-node" data-id="${escapeHTML(nid)}" data-desc="${desc}" transform="translate(${x}, ${y})" style="cursor:pointer;">`);
      svgParts.push(`<rect x="-78" y="-20" width="156" height="40" rx="12" fill="rgba(20,20,30,0.82)" stroke="rgba(var(--accent-rgb),0.75)" stroke-width="1.4" />`);
      svgParts.push(`<text x="0" y="5" text-anchor="middle" fill="#f6f6fa" font-size="11.5" font-weight="600">${label.slice(0, 24)}</text></g>`);

      if (!collapsedIds.has(nid) && Array.isArray(node.children)) {
        node.children.forEach((ch, cIdx) => {
          const cLabel = escapeHTML(typeof ch === 'string' ? ch : (ch.label || ch.title || 'فرع'));
          const cyPos = y + 88 + cIdx * 34;
          svgParts.push(`<line x1="${x}" y1="${y + 20}" x2="${x}" y2="${cyPos - 14}" stroke="rgba(255,255,255,0.22)" stroke-dasharray="3,3" />`);
          svgParts.push(`<rect x="${x - 66}" y="${cyPos - 14}" width="132" height="26" rx="8" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.2)" />`);
          svgParts.push(`<text x="${x}" y="${cyPos + 3}" text-anchor="middle" fill="#d4d4e0" font-size="10.5">${cLabel.slice(0, 22)}</text>`);
        });
      }
    });

    svgParts.push(`</g></svg>`);
    container.innerHTML = svgParts.join('');
    bindEvents(container);
  }

  function applyTransform() {
    const vp = $('#mmViewport');
    if (vp) vp.setAttribute('transform', `translate(${panX}, ${panY}) scale(${scale})`);
  }

  function bindEvents(container) {
    const svg = $('#atlasSvgMap', container);
    if (!svg) return;
    svg.addEventListener('mousedown', (e) => {
      if (e.target.closest('.mm-node')) return;
      isDragging = true;
      startX = e.clientX - panX;
      startY = e.clientY - panY;
      svg.style.cursor = 'grabbing';
    });
    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      panX = e.clientX - startX;
      panY = e.clientY - startY;
      applyTransform();
    });
    window.addEventListener('mouseup', () => {
      isDragging = false;
      if (svg) svg.style.cursor = 'grab';
    });
    container.querySelectorAll('.mm-node').forEach(g => {
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = g.dataset.id;
        const desc = g.dataset.desc;
        if (id && id !== 'root') {
          if (collapsedIds.has(id)) collapsedIds.delete(id);
          else collapsedIds.add(id);
          render(currentNodes);
        }
        const insp = $('#mmNodeInspector');
        if (insp && desc) insp.textContent = `تفاصيل العقدة: ${desc}`;
      });
    });
  }

  function initControls() {
    $('#mmZoomIn')?.addEventListener('click', () => { scale = Math.min(2.4, +(scale + 0.2).toFixed(2)); applyTransform(); });
    $('#mmZoomOut')?.addEventListener('click', () => { scale = Math.max(0.5, +(scale - 0.2).toFixed(2)); applyTransform(); });
    $('#mmResetView')?.addEventListener('click', () => { scale = 1; panX = 0; panY = 0; collapsedIds.clear(); render(currentNodes); });
    $('#mmExportSvg')?.addEventListener('click', () => {
      const svg = $('#atlasSvgMap');
      if (!svg) return;
      const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'atlas-x-plus-mindmap.svg';
      a.click();
      URL.revokeObjectURL(url);
    });
    $('#mmSearchInput')?.addEventListener('input', (e) => {
      const q = (e.target.value || '').trim().toLowerCase();
      $$('#atlasSvgMap .mm-node text').forEach(t => {
        const match = q && t.textContent.toLowerCase().includes(q);
        t.setAttribute('fill', match ? '#ffd166' : '#f6f6fa');
      });
    });
  }

  return { render, initControls };
})();

document.addEventListener('DOMContentLoaded', () => {
  AtlasMindMapEngine.initControls();
});
