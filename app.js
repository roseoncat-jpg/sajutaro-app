/*!
 * app.js — 사주·타로 상담실 화면과 동작   v1.0
 * ---------------------------------------------------------------------------
 *  · 이용권 코드로 잠금 풀기 (해시 검증, 등급별)
 *  · 설정(상호·제공자·API 키·모델·글자 크기)을 이 브라우저에만 저장
 *  · 사주 / 타로 / 통합 세 가지 상담, 추가 질문, 기록·백업
 *  · OpenAI · Anthropic · Gemini 를 브라우저에서 직접 호출(서버 없음)
 * ---------------------------------------------------------------------------
 */
(function () {
  'use strict';

  /* ────────────────────────── 작은 도구들 ────────────────────────── */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const pad2 = (n) => String(n).padStart(2, '0');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ────────────────────────── 저장소 ────────────────────────── */
  const K = {
    unlocked: 'sjt.unlocked',
    settings: 'sjt.settings',
    keys: 'sjt.keys',
    history: 'sjt.history',
    promoPrompts: 'sjt.promoprompts',
    landing: 'sjt.landing',
    histFold: 'sjt.histfold',
  };
  const store = {
    // 파일 뷰어·사생활 보호 모드에서는 localStorage 자체가 막혀 있을 수 있다.
    // 그때도 화면이 멈추지 않도록 모든 접근을 감싸고, 저장이 안 된다는 것만 알려 준다.
    available: (() => {
      try {
        const k = 'sjt.probe';
        localStorage.setItem(k, '1');
        localStorage.removeItem(k);
        return true;
      } catch (e) { return false; }
    })(),
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); store.lastError = null; return true; }
      catch (e) { store.lastError = e; console.warn('저장 실패', e); return false; }
    },
    del(key) { try { localStorage.removeItem(key); } catch (e) {} },
    lastError: null,
  };

  /** 마지막 저장 실패가 용량 초과(QuotaExceededError)였는지 */
  function quotaHit() {
    const e = store.lastError;
    if (!e) return false;
    return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014 || /quota|exceeded/i.test(String(e.message || ''));
  }

  const state = {
    mode: 'saju',
    settings: Object.assign({ shop: '', provider: 'openai', model: {}, font: 1, answerMode: 'chat' }, store.get(K.settings, {})),
    keys: Object.assign({ openai: '', anthropic: '', gemini: '' }, store.get(K.keys, {})),
    unlocked: store.get(K.unlocked, null),
    saju: null,
    tarot: null,
    mixed: null,
    report: null,
    stream: null,
    recordId: null,
    reportRecordId: null,
    promoRecordId: null,
    landingRecordId: null,
  };
  // 이전 버전 설정과 섞여도 안전하게
  if (!state.settings.model || typeof state.settings.model !== 'object') state.settings.model = {};
  // 브랜드(상호·상담사·색·폰트·표지) — 예전 '상호'만 있던 설정도 그대로 살린다
  state.settings.brand = window.Brand
    ? window.Brand.normalize(Object.assign({ name: state.settings.shop || '' }, state.settings.brand || {}))
    : (state.settings.brand || {});
  if (state.settings.answerMode !== 'phone' && state.settings.answerMode !== 'chat') state.settings.answerMode = 'chat';
  // 사주 계산 기준(자시 기준 · 태어난 지역/시간 보정) — 저장값이 없으면 기본값(야자시·보정 안 함) (v2.3.33)
  state.settings.calc = window.Saju
    ? window.Saju.normalizeCalcOptions(state.settings.calc || {})
    : (state.settings.calc || { jasiMode: 'yaja', timeAdjust: 'none' });
  // 더 맞춤 2칸(결혼·연애 상태 · 지금 하는 일) — 고르면 그 상황에 어긋나는 문장이 나오지 않게 분기한다 (v2.3.34)
  state.settings.profile = window.Saju
    ? window.Saju.normalizeProfile(state.settings.profile || {})
    : (state.settings.profile || { marital: 'none', job: 'none' });

  /* 2026-12-13 기준 세 회사 최신 모델 — 값은 API에 보내는 이름 그대로다.
     옆의 말은 API 요금 등급이다. 고를 때 차이가 바로 보이도록 드롭다운 라벨에도 붙인다. */
  const MODEL_CHOICES = {
    openai: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-5.6-sol'],
    anthropic: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2'],
    gemini: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'],
  };
  const MODEL_NOTE = {
    'gpt-6-luna': '저렴·빠름',
    'gpt-6.2-sol': '균형·고품질 · 요금 중간',
    'gpt-6.3-astra': '최고성능 · 요금 높음',
    'gpt-5.6-sol': '이전 세대 · 요금 중간',
    'claude-haiku-5-5': '저렴·빠름',
    'claude-sonnet-5-5': '기본·균형 · 요금 중간',
    'claude-opus-5-5': '고성능 · 요금 높음',
    'claude-fable-5-2': '최고성능 · 요금 가장 높음',
    'gemini-3.5-flash-lite': '가장 저렴·빠름',
    'gemini-3.8-flash': '빠름·실속 · 요금 낮음~중간',
    'gemini-4-hydrogen': '기본·4세대 균형 · 요금 중간',
    'gemini-4-neon': '고성능 · 요금 높음',
    'gemini-4-carbon': '최고성능 · 요금 가장 높음',
  };
  const PROVIDER_LABEL = { openai: 'OpenAI', anthropic: 'Anthropic', gemini: 'Gemini' };
  const PROVIDER_KEY_HINT = { openai: 'sk-…', anthropic: 'sk-ant-…', gemini: 'AQ.… 또는 AIza…' };
  // Gemini 4세대(생각·추론 모델)는 본문을 쓰기 전에 생각 토큰을 먼저 쓴다.
  // 출력 한도를 작게 주면 생각만 하다 끝나서 text 가 비어 돌아온다(2026-12-13 실제).
  // 그래서 Gemini 로 보낼 때는 늘 이만큼은 열어 둔다. 한도는 '최대'라서 다 쓰지 않으면 요금도 그만큼만 나간다.
  const GEMINI_MIN_OUTPUT = 8192;   // 연결 확인·실제 상담 모두 이 아래로 내려가지 않는다
  const MODEL_DEFAULT = { openai: 'gpt-6-luna', anthropic: 'claude-sonnet-5-5', gemini: 'gemini-4-hydrogen' };

  /** 드롭다운에 보이는 이름 — 모델 이름 뒤에 요금 등급을 붙인다 */
  function modelLabel(model) {
    const note = MODEL_NOTE[model];
    return note ? `${model} — ${note}` : model;
  }

  function currentModel() {
    const p = state.settings.provider;
    return (state.settings.model[p] || '').trim() || MODEL_DEFAULT[p] || '';
  }
  function currentKey() { return (state.keys[state.settings.provider] || '').trim(); }
  function hasKey() { return !!currentKey(); }

  function saveSettings() {
    const okSettings = store.set(K.settings, state.settings);
    const okKeys = store.set(K.keys, state.keys);
    applySettings();
    return okSettings && okKeys;
  }

  function applySettings() {
    const brand = window.Brand ? window.Brand.normalize(state.settings.brand) : null;
    if (brand) {
      state.settings.brand = brand;
      state.settings.shop = brand.name;
      window.Brand.apply(brand);
    }
    // 상호를 비워 두면 위쪽 이름은 감추고, 프로그램/예시 이름을 대신 찍지 않는다 (v2.3.29)
    const shopName = (brand ? brand.name : state.settings.shop) || '';
    $('#shopName').textContent = shopName;
    $('#shopName').hidden = !shopName;
    document.documentElement.style.setProperty('--font-scale', String(state.settings.font || 1));
    $('#keyBanner').hidden = hasKey();
    document.title = shopName ? `${shopName} · 사주·타로 분석지` : '사주·타로 분석지';
    syncAskModeUI();
  }

  /* 답변 방식: chat(채팅에 붙여 넣기) / phone(전화로 말하듯) */
  function askMode() { return state.settings.answerMode === 'phone' ? 'phone' : 'chat'; }
  function setAskMode(mode) {
    state.settings.answerMode = mode === 'phone' ? 'phone' : 'chat';
    store.set(K.settings, state.settings);
    syncAskModeUI();
  }
  function syncAskModeUI() {
    const now = askMode();
    $$('.ask-mode-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ask === now)));
  }

  /* ────────────────────────── SHA-256 (코드 검증) ────────────────────────── */
  const sha256 = (() => {
    // 브라우저 crypto.subtle 을 먼저 쓰고, 없으면(구형·file://) 직접 계산한다.
    const K256 = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    function fallback(msg) {
      const bytes = new TextEncoder().encode(msg);
      const l = bytes.length;
      const withPad = new Uint8Array((((l + 9) >> 6) + 1) << 6);
      withPad.set(bytes);
      withPad[l] = 0x80;
      const bitLen = l * 8;
      const dv = new DataView(withPad.buffer);
      dv.setUint32(withPad.length - 4, bitLen >>> 0, false);
      dv.setUint32(withPad.length - 8, Math.floor(bitLen / 4294967296), false);
      const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
      const w = new Uint32Array(64);
      const rotr = (x, n) => (x >>> n) | (x << (32 - n));
      for (let off = 0; off < withPad.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
        for (let i = 16; i < 64; i++) {
          const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
          const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let i = 0; i < 64; i++) {
          const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
          const ch = (e & f) ^ (~e & g);
          const t1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
          const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
          const maj = (a & b) ^ (a & c) ^ (b & c);
          const t2 = (S0 + maj) >>> 0;
          h = g; g = f; f = e; e = (d + t1) >>> 0;
          d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
        H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
      }
      return H.map((x) => x.toString(16).padStart(8, '0')).join('');
    }
    return async function (text) {
      const c = window.crypto;
      if (c && c.subtle && c.subtle.digest) {
        try {
          const buf = await c.subtle.digest('SHA-256', new TextEncoder().encode(text));
          return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
        } catch (e) { /* 아래 직접 계산으로 */ }
      }
      return fallback(text);
    };
  })();

  /* ────────────────────────── 이용권 코드 ────────────────────────── */
  // ⚠️ 아래 목록은 generate_codes.py 가 채웁니다. 손으로 고치지 마세요.
  //    { h: 'sha256 해시', t: 'all' | 'saju' | 'tarot' }  (t: 열리는 모드)
  // ACCESS_CODES:START
  const CODE_TABLE = [
    { h: '12fe08367364782e586c34e9cc26fccac3e204c66c577cb16647d5fc077757e8', t: 'all' }, // 2026-12-11 · 사주·타로·통합 전부 · demo (README 안내용)
  ];
// ACCESS_CODES:END

  const TIER_LABEL = { all: '전체', saju: '사주', tarot: '타로' };

  function normCode(code) {
    return String(code || '').toUpperCase().replace(/\s+/g, '').trim();
  }

  async function checkCode(code) {
    const norm = normCode(code);
    if (!norm) return null;
    const h = await sha256(norm);
    const hit = CODE_TABLE.find((c) => c.h === h);
    if (!hit) return null;
    return { tier: hit.t || 'all', hash: h.slice(0, 10) };
  }

  /* 등급별로 열리는 화면 — all 만 분석지·브랜드 설정·홍보 글·랜딩페이지까지 열린다 */
  const TIER_FEATURES = {
    all: ['saju', 'tarot', 'mixed', 'report', 'brand', 'promo', 'landing'],
    saju: ['saju'],
    tarot: ['tarot'],
  };
  function tierFeatures(tier) { return TIER_FEATURES[tier] || TIER_FEATURES.all; }
  function canUse(feature) {
    const tier = state.unlocked && state.unlocked.tier ? state.unlocked.tier : 'all';
    return tierFeatures(tier).includes(feature);
  }

  function applyTier(tier) {
    const allow = tierFeatures(tier);
    $$('.mode-tab').forEach((t) => { t.hidden = !allow.includes(t.dataset.mode); });
    $$('.tab-btn').forEach((t) => {
      const m = t.dataset.mode;
      t.hidden = m !== 'history' && !allow.includes(m);
    });
    if (!allow.includes(state.mode)) setMode(allow[0]);
  }

  /* ────────────────────────── 화면 전환 ────────────────────────── */
  function setMode(mode) {
    state.mode = mode;
    $$('.view').forEach((v) => { v.hidden = v.id !== 'view-' + mode; });
    $$('.mode-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
    $$('.tab-btn').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
    if (mode === 'history') renderHistory();
    if (mode === 'brand') syncBrandForm();
    if (mode === 'report') initReportView();
    if (mode === 'promo') initPromoView();
    if (mode === 'landing') initLandingView();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** ↑ 맨 위로 — 결과 맨 아래에서 바로 위쪽 메뉴로 돌아간다 (v2.3.31) */
  function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); }

  function showResult(viewId) {
    const v = $('#view-' + viewId);
    if (v) v.classList.add('showing-result');
  }
  function hideResult(viewId) {
    const v = $('#view-' + viewId);
    if (v) v.classList.remove('showing-result');
  }

  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2600);
  }

  function showOverlay(msg) {
    $('#overlayMsg').textContent = msg || '풀이를 쓰고 있어요…';
    $('#overlay').hidden = false;
  }
  function hideOverlay() { $('#overlay').hidden = true; }

  /* ────────────────────────── 사주 계산 기준 옵션 (v2.3.33) ──────────────────────────
     자시 기준(야자시·조자시 / 정자시)과 태어난 지역·시간 보정(없음 / 대한민국 공통 -30분 / 도시별).
     한 번 고르면 localStorage(설정)에 저장되고, 사주 보기·통합·분석지 입력칸이 같은 값을 쓴다. */
  function calcSettings() {
    return window.Saju.normalizeCalcOptions(state.settings.calc || {});
  }
  function calcOptionsHTML() {
    const S = window.Saju;
    const base = S.TIME_ADJUST.filter((x) => x.key === 'none' || x.key === 'kr30');
    const cities = S.TIME_ADJUST.filter((x) => x.key !== 'none' && x.key !== 'kr30');
    const opt = (x) => `<option value="${esc(x.key)}">${esc(x.label)}</option>`;
    return `<div class="calc-opts" role="group" aria-label="사주 계산 기준">
      <div class="calc-opt">
        <label class="calc-opt-label" for="__ID__jasi">자시 기준</label>
        <select class="calc-jasi" id="__ID__jasi" aria-label="자시 기준">
          ${S.JASI_MODES.map((x) => `<option value="${esc(x.key)}">${esc(x.label)}</option>`).join('')}
        </select>
      </div>
      <div class="calc-opt calc-opt-wide">
        <label class="calc-opt-label" for="__ID__adj">태어난 지역 / 시간 보정</label>
        <select class="calc-adj" id="__ID__adj" aria-label="태어난 지역 / 시간 보정">
          ${base.map(opt).join('')}
          <optgroup label="${esc(S.TIME_ADJUST_GROUP)}">
            ${cities.map(opt).join('')}
          </optgroup>
        </select>
      </div>
      <p class="hint calc-opt-hint">23시대에 태어났다면 자시 기준을 골라 보세요(정자시는 23:30부터 다음 날 일주). 태어난 곳이 서울·부산 등이면 지역 보정을 고릅니다. 시진 선택·시간 모름은 보정하지 않아요.</p>
      <p class="calc-status" aria-live="polite"></p>
    </div>`;
  }
  function renderCalcOptions() {
    $$('.calc-opts-slot').forEach((slot) => {
      slot.innerHTML = calcOptionsHTML().replace(/__ID__/g, 'calc-' + (slot.dataset.calcSlot || 'x') + '-');
    });
    syncCalcOptionsUI();
  }
  /** 모든 입력칸의 선택 상자와 지금 기준 문구를 현재 설정에 맞춘다 */
  function syncCalcOptionsUI() {
    const c = calcSettings();
    $$('.calc-jasi').forEach((s) => { s.value = c.jasiMode; });
    $$('.calc-adj').forEach((s) => { s.value = c.timeAdjust; });
    const text = window.Saju.calcBasisText({ jasiMode: c.jasiMode, timeAdjust: c.timeAdjust });
    $$('.calc-status').forEach((p) => { p.textContent = text; });
  }
  function setCalcOption(patch) {
    state.settings.calc = window.Saju.normalizeCalcOptions(Object.assign({}, calcSettings(), patch));
    if (store.set(K.settings, state.settings)) toast('계산 기준을 바꿨어요. 다시 풀이하면 새 기준으로 계산해요.');
    syncCalcOptionsUI();
  }
  /** 사람 입력칸이 12시진 선택 모드인가 */
  function isSiJinMode(node) {
    const btn = $('.p-time-mode[data-tmode="sijin"]', node);
    const sel = $('.p-sijin', node);
    return !!(btn && btn.getAttribute('aria-pressed') === 'true' && sel && sel.value);
  }

  /* ────────────────────────── 사람 입력 폼 ────────────────────────── */
  const PERSON_LABELS = ['나', '상대', '가족 1', '가족 2'];

  /* 태어난 시간 — 시각(0930)으로 넣거나 12시진 가운데 고른다 */
  function siJinOptionsHTML() {
    const S = window.Saju;
    return (S.SIJIN || []).map((x) => `<option value="${x.key}">${x.name} (${x.range})</option>`).join('');
  }
  function siJinNoteText(value) {
    const S = window.Saju;
    const t = value ? S.parseSiJin(value) : null;
    if (t && t.ok) return `${t.name}(${t.range}) → ${t.normalized}으로 계산해요. 절입일(절기가 바뀌는 날)에 태어났다면 시각을 직접 넣는 편이 정확합니다.`;
    return '시진은 두 시간 단위예요. 고르면 그 시진의 가운데 시각으로 계산합니다. 자시(23:00~00:59)는 자정을 넘긴 0시대도 시주를 자시로 보고, 날짜는 넣은 그대로 두고 계산해요(조자시).';
  }
  function setTimeMode(person, mode) {
    if (!person) return;
    const wantSiJin = mode === 'sijin';
    $$('.p-time-mode', person).forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.tmode === 'sijin') === wantSiJin)));
    const input = $('.p-time', person);
    const sel = $('.p-sijin', person);
    const note = $('.p-sijin-note', person);
    if (input) input.hidden = wantSiJin;
    if (sel) sel.hidden = !wantSiJin;
    if (note) {
      note.hidden = !wantSiJin;
      if (wantSiJin) note.textContent = siJinNoteText(sel ? sel.value : '');
    }
  }

  function personHTML(idx, label) {
    return `
    <div class="person" data-idx="${idx}">
      <div class="person-head">
        <strong>${esc(label)}</strong>
        <button type="button" class="person-del" data-del="${idx}" ${idx === 0 ? 'hidden' : ''}>지우기</button>
      </div>
      <div class="person-grid">
        <div class="field full">
          <label>이름 <span class="opt">(비워도 돼요)</span></label>
          <input class="p-name" type="text" maxlength="20" placeholder="예) 김하늘" />
        </div>
        <div class="field">
          <label>성별</label>
          <select class="p-gender"><option value="여">여성</option><option value="남">남성</option></select>
        </div>
        <div class="field">
          <label>역법</label>
          <div class="inline">
            <select class="p-cal"><option value="solar">양력</option><option value="lunar">음력</option></select>
            <label class="check"><input class="p-leap" type="checkbox" />윤달</label>
          </div>
        </div>
        <div class="field full">
          <label>생년월일</label>
          <input class="p-date" type="text" inputmode="numeric" pattern="[0-9\\-]*" autocomplete="off" spellcheck="false"
                 maxlength="10" placeholder="예: 19850415 또는 1985-04-15" aria-label="생년월일 (숫자 8자리, 예: 19850415)" />
          <p class="field-msg p-date-msg" hidden></p>
        </div>
        <div class="field full p-time-field">
          <label>태어난 시간</label>
          <div class="p-time-modes" role="group" aria-label="태어난 시간 넣는 방법">
            <button type="button" class="p-time-mode" data-tmode="clock" aria-pressed="true">시각 입력</button>
            <button type="button" class="p-time-mode" data-tmode="sijin" aria-pressed="false">시진 선택</button>
          </div>
          <div class="p-time-line">
            <input class="p-time" type="text" inputmode="numeric" pattern="[0-9:]*" autocomplete="off" spellcheck="false"
                   maxlength="5" placeholder="예: 0930 또는 09:30" aria-label="태어난 시간 (숫자 4자리, 예: 0930)" />
            <select class="p-sijin" hidden aria-label="12시진 가운데 고르기">
              <option value="">시진을 고르세요</option>
              ${siJinOptionsHTML()}
            </select>
            <label class="check p-nohour-wrap"><input class="p-nohour" type="checkbox" />시간 모름</label>
          </div>
          <p class="field-msg p-time-msg" hidden></p>
          <p class="p-sijin-note" hidden></p>
        </div>
      </div>
    </div>`;
  }

  function initPeople(container, count) {
    container.innerHTML = '';
    for (let i = 0; i < count; i++) container.insertAdjacentHTML('beforeend', personHTML(i, PERSON_LABELS[i] || `사람 ${i + 1}`));
    renumber(container);
  }
  function renumber(container) {
    $$('.person', container).forEach((p, i) => {
      p.dataset.idx = String(i);
      const strong = $('.person-head strong', p);
      if (strong) strong.textContent = PERSON_LABELS[i] || `사람 ${i + 1}`;
      const del = $('.person-del', p);
      if (del) { del.dataset.del = String(i); del.hidden = i === 0; }
    });
  }
  function peopleIn(container) { return $$('.person', container); }

  /* 사람 입력칸: 숫자로 바로 치고, 칸 아래에 한국어로 안내한다 */
  function setFieldMsg(node, which, msg) {
    const box = $('.p-' + which + '-msg', node);
    const input = $('.p-' + which, node);
    if (box) { box.hidden = !msg; box.textContent = msg || ''; }
    if (input) input.classList.toggle('invalid', !!msg);
  }
  function personCalendar(node) { return $('.p-cal', node).value === 'lunar' ? 'lunar' : 'solar'; }

  /** 치는 도중 자동으로 하이픈을 넣어도 되는 값인가 (숫자와, 우리가 넣은 자리의 '-'만) */
  function looksAutoShapeable(value) {
    const s = String(value == null ? '' : value);
    if (/[^0-9-]/.test(s)) return false;           // 1985.4.5 처럼 다른 글자가 있으면 그대로 둔다
    const pos = [];
    let n = 0;
    for (const ch of s) {
      if (ch >= '0' && ch <= '9') n++;
      else if (ch === '-') pos.push(n);
    }
    if (!pos.length) return true;
    // 하이픈은 연도 뒤(4)와 달 뒤(6)에만, 한 번씩
    return pos.length <= 2 && pos[0] === 4 && (pos.length === 1 || pos[1] === 6);
  }

  function readPerson(node) {
    const name = $('.p-name', node).value.trim();
    const dateRaw = $('.p-date', node).value;
    const timeRaw = $('.p-time', node).value;
    const nohour = $('.p-nohour', node).checked;
    const S = window.Saju;

    const d = S.parseBirthDate(dateRaw, { calendar: personCalendar(node) });
    if (!d.ok) { setFieldMsg(node, 'date', d.error); return { error: d.error, field: 'date' }; }
    setFieldMsg(node, 'date', '');
    $('.p-date', node).value = d.normalized;

    const unknown = nohour || !String(timeRaw).trim();
    let hour = 12, minute = 0;
    if (!unknown) {
      const t = S.parseBirthTime(timeRaw);
      if (!t.ok) { setFieldMsg(node, 'time', t.error); return { error: t.error, field: 'time' }; }
      hour = t.hour; minute = t.minute;
      $('.p-time', node).value = t.normalized;
    }
    setFieldMsg(node, 'time', '');

    const c = calcSettings();
    return {
      name,
      year: d.year, month: d.month, day: d.day,
      hour, minute,
      hourUnknown: unknown,
      gender: $('.p-gender', node).value,
      calendar: d.calendar,
      leap: $('.p-leap', node).checked,
      jasiMode: c.jasiMode,
      timeAdjust: c.timeAdjust,
      timeMode: isSiJinMode(node) ? 'sijin' : 'clock',
    };
  }

  function fillPerson(node, p) {
    $('.p-name', node).value = p.name || '';
    $('.p-gender', node).value = p.gender || '여';
    $('.p-cal', node).value = p.calendar || 'solar';
    $('.p-leap', node).checked = !!p.leap;
    $('.p-date', node).value = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
    $('.p-time', node).value = p.hourUnknown ? '' : `${pad2(p.hour)}:${pad2(p.minute)}`;
    $('.p-nohour', node).checked = !!p.hourUnknown;
    const t = $('.p-time', node);
    if (t) t.disabled = !!p.hourUnknown;
    const sel = $('.p-sijin', node);
    if (sel) { sel.value = ''; sel.disabled = !!p.hourUnknown; }
    setTimeMode(node, 'clock');
    setFieldMsg(node, 'date', '');
    setFieldMsg(node, 'time', '');
  }

  /* ────────────────────────── 만세력 화면 ────────────────────────── */
  const EL_CLASS = { 목: 'el-목', 화: 'el-화', 토: 'el-토', 금: 'el-금', 수: 'el-수' };

  function chartHTML(a) {
    const S = window.Saju;
    const r = a.r;
    const birthKind = r.input.calendar === 'lunar' ? '음력' : '양력';
    const lunar = r.lunar ? (r.input.calendar === 'lunar' ? '' : ` · 음력 ${r.lunar.month}.${pad2(r.lunar.day)}${r.lunar.isLeapMonth ? '(윤)' : ''}`) : '';
    const birth = `${birthKind} ${r.solar.year}.${pad2(r.solar.month)}.${pad2(r.solar.day)}${r.input.hourUnknown ? ' · 시간 모름' : ` ${pad2(r.input.hour)}:${pad2(r.input.minute)}`}${lunar}`;
    const cols = [
      { k: 'hour', label: '시주' },
      { k: 'day', label: '일주' },
      { k: 'month', label: '월주' },
      { k: 'year', label: '연주' },
    ];
    const pillars = cols.map(({ k, label }) => {
      if (!r.pillars[k]) {
        return `<div class="pillar empty"><div class="p-name">${label}</div><div class="p-stem">·</div><div class="p-branch">·</div><div class="p-ko">시간 모름</div></div>`;
      }
      const d = r.pillarDetails[k];
      const tg = r.tenGods[k] || {};
      return `<div class="pillar">
        <div class="p-name">${label}</div>
        <div class="p-stem ${EL_CLASS[d.element.stem]}">${d.stem}</div>
        <div class="p-branch ${EL_CLASS[d.element.branch]}">${d.branch}</div>
        <div class="p-ko">${d.stemKo}${d.branchKo} · ${d.element.stem}${d.element.branch}</div>
        <div class="p-ko">${esc(tg.stem || '')}${tg.branch ? ' / ' + esc(tg.branch) : ''}</div>
      </div>`;
    }).join('');

    const bars = S.ELEMENTS.map((e) => {
      const n = a.counts[e];
      const pct = a.total ? Math.round((n / a.total) * 100) : 0;
      return `<div class="bar-row"><span>${S.EL_INFO[e].emoji} ${S.EL_INFO[e].name}</span><span class="bar-track"><span class="bar-fill" style="width:${Math.max(pct, 3)}%"></span></span><span>${n}</span></div>`;
    }).join('');

    const seyunTxt = a.seyun ? `${a.seyun.year} ${a.seyun.ganzhi}(${a.seyun.tenGodStem})` : '-';
    const daeunTxt = r.daeun.current ? `${r.daeun.current.startAge}~${r.daeun.current.endAge}세 ${r.daeun.current.ganzhi}` : '-';
    const annualGz = r.annual && window.Saju.koHanja ? `${window.Saju.koHanja(r.yearGanzhi)}(${r.yearGanzhi})` : '';
    const yearChip = r.annual
      ? `신년운세 ${r.currentYear}년 ${annualGz}${a.seyun ? ` 세운 ${esc(a.seyun.tenGodStem)}` : ''}`
      : `올해 ${esc(seyunTxt)}`;
    const chips = [
      `일간 <b>${r.dayStem}(${r.pillarDetails.day.stemKo}) ${a.dm.el}</b>`,
      `대운 ${esc(daeunTxt)}`,
      yearChip,
      `신강약 ${a.strength === 'strong' ? '강' : a.strength === 'weak' ? '약' : '중화'}`,
      `격국 ${esc(r.advanced.geukguk)}`,
    ].map((c) => `<span class="chip">${c}</span>`).join('');

    const months = (a.months || []).slice(0, 4).map((m, i) => `
      <div class="flow-item ${(r.annual ? m.now : i === 0) ? 'now' : ''}"><span>${m.year}.${pad2(m.month)}</span><b>${m.ganzhi}</b><span>${esc(m.stemTenGod)}</span></div>`).join('');
    const basis = window.Saju.calcBasisText ? window.Saju.calcBasisText(a) : '';

    return `
      <div class="chart-title">만세력 · ${esc(a.name || '이름 없음')} · ${birth} · 만 ${r.currentAge}세${r.annual ? ` · ${r.currentYear}년 ${annualGz} 신년운세 기준` : ''}</div>
      <div class="pillar-grid">${pillars}</div>
      <div class="chart-meta">${chips}</div>
      <div class="bars" data-el="목">${bars}</div>
      <div class="flow-list">${months}</div>
      ${basis ? `<div class="calc-basis">${esc(basis)}</div>` : ''}`;
  }

  function pairHTML(pairs, analyses) {
    if (!pairs.length) return '';
    const p = pairs[0];
    const items = p.items.map((x) => `<li>${esc(x.easy)}</li>`).join('');
    const basis = (window.Saju.calcBasisText ? Array.from(new Set((analyses || []).map((a) => window.Saju.calcBasisText(a)))).filter(Boolean) : []).join(' · ');
    return `<div class="pair-box">
      <div><span class="pair-score">${p.score}점</span> · ${esc(p.grade.label)} <span class="opt">(규칙으로 본 참고 점수)</span></div>
      <div class="hint">${esc(p.nA)} · ${esc(p.nB)}</div>
      <ul>${items}</ul>
      ${basis ? `<div class="calc-basis">${esc(basis)}</div>` : ''}
    </div>`;
  }

  /* ────────────────────────── 마크다운(가벼운) ────────────────────────── */
  function inline(t) {
    return t
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<i>$2</i>');
  }
  function renderMD(text) {
    const lines = esc(text).split('\n');
    let html = '', list = null;
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      const m = line.match(/^\s*(?:(\d+)[.)]|[-*•])\s+(.*)$/);
      if (m) {
        const tag = m[1] ? 'ol' : 'ul';
        if (list !== tag) { if (list) html += `</${list}>`; html += `<${tag}>`; list = tag; }
        html += `<li>${inline(m[2])}</li>`;
        continue;
      }
      if (list) { html += `</${list}>`; list = null; }
      if (/^#{1,4}\s/.test(line)) html += `<h2>${inline(line.replace(/^#+\s*/, ''))}</h2>`;
      else if (line.trim()) html += `<p>${inline(line)}</p>`;
    }
    return html + (list ? `</${list}>` : '');
  }

  /* ────────────────────────── AI 호출 (브라우저 직접) ────────────────────────── */
  // 폰 파일 뷰어(content://)나 PC에서 파일로 열면 브라우저 보안 때문에 AI 연결이 막힌다.
  function isLocalFile() {
    try { return !/^https?:$/.test(String(location.protocol)); } catch (e) { return false; }
  }
  function localFileHint() {
    return isLocalFile()
      ? ' 로컬 파일로 열면 보안상 AI 연결이 막힐 수 있어요. 웹 주소(https://)로 올려서 열어 주세요.'
      : '';
  }

  function apiError(status, body, model) {
    let detail = '';
    try {
      const j = typeof body === 'string' ? JSON.parse(body) : body;
      detail = (j && j.error && (j.error.message || j.error)) || (j && j.message) || '';
      if (typeof detail !== 'string') detail = JSON.stringify(detail);
    } catch (e) { detail = typeof body === 'string' ? body.slice(0, 200) : ''; }
    if (status === 401 || status === 403) return `API 키가 맞지 않거나 권한이 없어요. 설정에서 키를 다시 확인해 주세요. (${status})`;
    if (status === 404) return `모델 이름을 찾지 못했어요. 설정의 모델을 다른 이름으로 바꿔 보세요. 지금 모델: ${model} (404)`;
    if (status === 429) return '사용 한도(요금·무료 할당량)에 걸렸어요. 잠시 뒤에 다시 하거나 결제 정보를 확인해 주세요. (429)';
    if (status === 400 && detail) return `요청을 받아들이지 못했어요: ${detail}`;
    if (status >= 500) return `AI 쪽 서버에 문제가 생겼어요. 잠시 뒤 다시 해 보세요. (${status})`;
    return `답을 받지 못했어요 (${status})${detail ? ': ' + detail.slice(0, 160) : ''}`;
  }

  function sseLines(buffer) {
    // 'data: {...}' 덩어리를 빈 줄 경계로 잘라 준다.
    // Gemini 는 줄바꿈을 \r\n 으로 보낸다 — '\n\n' 만 찾으면 이벤트를 하나도 자르지 못해 답이 통째로 빈다.
    // (2026-12-14 "답이 비어 있어요" — \r\n\r\n 응답에서 0개가 잘리던 문제)
    buffer = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const out = [];
    let idx;
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      out.push(chunk);
    }
    return [out, buffer];
  }

  /**
   * 스트리밍으로 답을 받는다.
   * onDelta(text) 로 조각조각 넘겨 준다.
   */
  async function streamAnswer({ system, user, maxTokens, onDelta, signal }) {
    const provider = state.settings.provider;
    const key = currentKey();
    const model = currentModel();
    if (!key) throw new Error('API 키가 없어요. 설정에서 키를 먼저 넣어 주세요.');

    let url, headers, body;
    const tokens = maxTokens || 2600;
    const geminiTokens = Math.max(tokens, GEMINI_MIN_OUTPUT);
    if (provider === 'openai') {
      url = 'https://api.openai.com/v1/chat/completions';
      headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };
      body = {
        model,
        stream: true,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      };
      if (/^(o\d|gpt-(5|6))/i.test(model)) body.max_completion_tokens = Math.max(tokens, 4000);
      else body.max_tokens = tokens;
    } else if (provider === 'anthropic') {
      url = 'https://api.anthropic.com/v1/messages';
      headers = {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      };
      body = { model, max_tokens: tokens, system, messages: [{ role: 'user', content: user }], stream: true };
    } else {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
      headers = { 'Content-Type': 'application/json' };
      body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: geminiTokens },
      };
    }

    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw new Error('AI 서버에 연결하지 못했어요. 인터넷과 와이파이 차단을 먼저 확인해 주세요.' + localFileHint());
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(apiError(res.status, text, model));
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let got = '';
    let thought = 0;        // 생각(추론) 조각만 온 양 — 답이 비었을 때 원인을 알려 주려고 센다
    let finish = '';
    /* 이벤트 한 덩어리('data: ...' 줄 묶음)를 해석한다 — 스트리밍 중이든, 끝난 뒤 남은 조각이든 같은 규칙 */
    const takeEvent = (ev) => {
      for (const line of ev.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        let j;
        try { j = JSON.parse(data); } catch (e) { continue; }
        let piece = '';
        if (provider === 'openai') {
          piece = (j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content) || '';
          if (j.choices && j.choices[0] && j.choices[0].finish_reason === 'length') got += '\n\n(분량이 길어 끝까지 쓰지 못했어요. "이어서"라고 물어보세요.)';
        } else if (provider === 'anthropic') {
          if (j.type === 'content_block_delta' && j.delta) piece = j.delta.text || '';
          if (j.type === 'error' && j.error) throw new Error('AI 오류: ' + (j.error.message || '알 수 없는 오류'));
        } else {
          const cand = j.candidates && j.candidates[0];
          if (cand && cand.finishReason) finish = String(cand.finishReason);
          if (j.promptFeedback && j.promptFeedback.blockReason) {
            throw new Error('이 내용은 AI 쪽 안전 기준에 걸려 답을 만들지 못했어요. 질문을 조금 바꿔 다시 해 주세요.');
          }
          if (cand && cand.content && cand.content.parts) {
            // 4세대 모델은 { thought: true, text } 조각(생각)과 답 조각이 섞여 온다.
            // 생각 조각은 답이 아니므로 버린다 — 화면에 속마음이 섞여 나오면 안 된다.
            piece = '';
            for (const p of cand.content.parts) {
              if (!p || typeof p.text !== 'string' || !p.text) continue;
              if (p.thought === true) { thought += p.text.length; continue; }
              piece += p.text;
            }
          }
          if (j.error) throw new Error('AI 오류: ' + (j.error.message || '알 수 없는 오류'));
        }
        if (piece) { got += piece; onDelta(piece, got); }
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let events;
      [events, buf] = sseLines(buf);
      for (const ev of events) takeEvent(ev);
    }
    buf += dec.decode();          // 글자 경계에 걸려 남은 바이트까지
    if (buf.trim()) {             // 마지막 이벤트가 빈 줄 없이 끝났을 때 — 이걸 빼먹으면 답이 통째로 빈다
      const [last] = sseLines(buf + '\n\n');
      for (const ev of last) takeEvent(ev);
    }
    if (!got.trim()) {
      if (thought) {
        throw new Error('모델이 생각(추론)만 하고 답을 쓰지 못했어요. 잠시 뒤 다시 하거나 설정에서 다른 모델을 골라 보세요.');
      }
      if (finish === 'MAX_TOKENS') {
        throw new Error('답을 쓰기 전에 분량 한도에 걸렸어요. 다시 해 보거나 다른 모델을 골라 주세요.');
      }
      throw new Error('답이 비어 있어요. 모델 이름과 키를 확인하고 다시 해 보세요.');
    }
    // AI가 새어 낸 금칙어(구간·오히려·단순히·~에 가깝다 등)를 마지막에 한 번 다듬는다.
    // 지침(prompts.js)이 먼저 막고, 이건 새어 나온 것을 거두는 그물이다.
    return (window.Prompts && window.Prompts.naturalize) ? window.Prompts.naturalize(got) : got;
  }

  /* ────────────────────────── 사주 상담 ────────────────────────── */
  function collectPeople(container) {
    const nodes = peopleIn(container);
    const list = [];
    for (const node of nodes) {
      const p = readPerson(node);
      if (p.error) return { error: p.error };
      list.push(p);
    }
    if (!list.length) return { error: '생년월일을 넣어 주세요.' };
    return { people: list };
  }

  function needsPair(kind) { return kind === 'love' || kind === 'family' || kind === 'business'; }
  // 재회 상담은 내 사주 한 명으로도 풀리고, 상대 생년월일을 알면 한 명 더 넣어 함께 본다.
  function canAddPerson(kind) { return needsPair(kind) || kind === 'reunion'; }
  function minPeople(kind) { return needsPair(kind) ? 2 : 1; }
  function maxPeople(kind) { return kind === 'family' ? 4 : 2; }

  /** 이 사람 칸에 뭐라도 적어 두었는가 — 1명 메뉴로 돌아올 때 빈 칸만 정리하려고 쓴다 */
  function personHasData(node) {
    if (!node) return false;
    const val = (sel) => { const el = $(sel, node); return el ? String(el.value == null ? '' : el.value).trim() : ''; };
    if (val('.p-name') || val('.p-date') || val('.p-time')) return true;
    const sijin = $('.p-sijin', node);
    if (sijin && sijin.value) return true;
    const nohour = $('.p-nohour', node);
    return !!(nohour && nohour.checked);
  }

  function addHintText(kind) {
    if (kind === 'family') return '가족 궁합은 4명까지 볼 수 있어요.';
    if (kind === 'reunion') return '상대 생년월일을 알면 + 사람 더 넣기로 함께 볼 수 있어요.';
    return '두 사람까지 볼 수 있어요.';
  }

  function syncAddButtons(container, addWrap, kind) {
    const n = peopleIn(container).length;
    const max = maxPeople(kind);
    if (addWrap) addWrap.hidden = !canAddPerson(kind);
    const btn = $('button', addWrap || document.createElement('div'));
    if (btn) btn.disabled = n >= max;
    const hint = addWrap ? $('.hint', addWrap) : null;
    if (hint) hint.textContent = addHintText(kind);
  }

  function addPerson(container, addWrap, kind) {
    const max = maxPeople(kind);
    if (peopleIn(container).length >= max) { toast('사람은 ' + max + '명까지 넣을 수 있어요.'); return; }
    container.insertAdjacentHTML('beforeend', personHTML(peopleIn(container).length, PERSON_LABELS[peopleIn(container).length]));
    renumber(container);
    syncAddButtons(container, addWrap, kind);
  }

  function ensurePeopleCount(container, addWrap, kind) {
    const want = minPeople(kind);
    const cur = peopleIn(container).length;
    if (cur < want) {
      for (let i = cur; i < want; i++) addPerson(container, addWrap, kind);
    } else if (cur > want) {
      // 1명 메뉴로 돌아오면 비어 있는 여분 칸은 정리한다.
      // 생년월일·이름 같은 것을 적어 둔 칸은 지우지 않는다(적어 둔 것을 날리지 않기).
      const nodes = peopleIn(container);
      for (let i = nodes.length - 1; i >= want; i--) {
        if (personHasData(nodes[i])) continue;
        nodes[i].remove();
      }
      renumber(container);
    }
    syncAddButtons(container, addWrap, kind);
  }

  function analyzePeople(list, opts) {
    const S = window.Saju;
    const targetYear = opts && opts.targetYear ? Number(opts.targetYear) : null;
    const baseYear = opts && !targetYear && opts.baseYear ? Number(opts.baseYear) : null;
    return list.map((p) => {
      if (targetYear) return S.analyze(Object.assign({}, p, { targetYear }));
      if (baseYear) return S.analyze(Object.assign({}, p, { baseYear }));
      return S.analyze(p);
    });
  }

  /** 오늘(KST) 연도 — 기준 연도 고르기의 기본값 */
  function kstYear() {
    return window.Saju.todayKST().year;
  }
  function reportYearGanzhi(y) {
    return window.Saju.yearGanzhi ? window.Saju.yearGanzhi(y) : '';
  }
  /** 한자 간지에 한글 독음을 함께 — 정미(丁未) */
  function reportGanzhiDual(gz) {
    const ko = window.Saju.koHanja ? window.Saju.koHanja(gz) : gz;
    return ko === gz ? gz : `${ko}(${gz})`;
  }

  /* ───────────── 사주 보기 신년운세 기준 연도 (v2.3.27 · v2.3.28 라벨 정리) ───────────── */
  /** 신년운세 기본 기준 연도 — 2027년 이상(Math.max(2027, cur)). 12월에도 1월 오픈 때도 2027년 정미(丁未) */
  function defaultAnnualYear() {
    return Math.max(2027, kstYear());
  }
  /** 분석지 기본 기준 연도 (v2.3.36) — 일반 분석지의 기준 연도 기본값도 2027년 정미(丁未)부터 */
  function defaultReportYear() {
    return Math.max(2027, kstYear());
  }
  /** #sajuAnnualYear — 2027년부터 2099년까지, 연도·간지만 표시 (v2.3.37 — 지난 연도 제외 · v2.3.28 — (올해)·(내년) 꼬리표 제거) */
  function initSajuAnnualYearControl() {
    const sel = $('#sajuAnnualYear');
    if (!sel) return;
    const cur = kstYear();
    const years = [];
    const startYear = Math.max(2027, cur);              // v2.3.37 — 지난 연도(2025·2026년)는 빼고 2027년부터 2099년까지
    for (let y = startYear; y <= 2099; y++) years.push(y);
    sel.innerHTML = years.map((y) => `<option value="${y}">${y}년 ${reportGanzhiDual(reportYearGanzhi(y))}</option>`).join('');
    sel.value = String(defaultAnnualYear());
    syncSajuKindUI();
  }

  /** 상담 종류가 신년운세일 때만 기준 연도 칸을 보여 준다 */
  function syncSajuKindUI() {
    const kindSel = $('#sajuKind');
    if (!kindSel) return;
    const isAnnual = kindSel.value === 'annual';
    const field = $('#sajuAnnualYearField');
    if (field) field.hidden = !isAnnual;
    const hint = $('#sajuAnnualYearHint');
    const sel = $('#sajuAnnualYear');
    if (hint && sel && isAnnual) {
      const y = Number(sel.value);
      if (Number.isInteger(y) && y > 0) {
        hint.textContent = `${y}년 ${reportGanzhiDual(reportYearGanzhi(y))}의 세운과 1~12월 월운, 그해에 서 있는 대운으로 신년운세를 풉니다.`;
      }
    }
  }

  /** 신년운세 기준 연도 — 고른 해가 없으면 기본 신년운세 연도(2027년 이상) */
  function sajuAnnualTargetYear() {
    const sel = $('#sajuAnnualYear');
    const y = sel ? Number(sel.value) : NaN;
    return Number.isInteger(y) && y >= 1900 && y <= 2099 ? y : defaultAnnualYear();
  }

  async function runSaju(chartOnly) {
    const kindSel = $('#sajuKind');
    const kind = kindSel.value;
    const isAnnual = kind === 'annual';
    const targetYear = isAnnual ? sajuAnnualTargetYear() : null;
    const got = collectPeople($('#sajuPeople'));
    if (got.error) { toast(got.error); return; }
    let people;
    try {
      people = analyzePeople(got.people, isAnnual ? { targetYear } : null);
    } catch (e) { toast(e.message || '생년월일을 확인해 주세요.'); return; }

    const concern = $('#sajuConcern').value.trim();
    const brief = window.Saju.buildBrief(people, kind);
    const pairs = people.length > 1 ? [window.Saju.pairReading(people[0], people[1], kind === 'family' ? 'family' : kind === 'business' ? 'business' : 'love')] : [];

    state.saju = { kind, targetYear: isAnnual ? targetYear : null, people: got.people, analyses: people, brief, concern, answer: '', followups: [], pairs: pairs[0] || null };
    state.recordId = null;
    markSaved('saju', false);

    // 화면 먼저
    const names = people.map((p) => p.name || '내담자').join(' · ');
    $('#sajuEmpty').hidden = true;
    $('#sajuBody').hidden = false;
    $('#sajuTitle').textContent = isAnnual ? `${names} ${targetYear}년 신년운세` : `${names} 사주 풀이`;
    $('#sajuChartBox').innerHTML = people.map(chartHTML).join('<hr class="soft" />');
    $('#sajuPairBox').hidden = !pairs.length;
    $('#sajuPairBox').innerHTML = pairHTML(pairs, people);
    $('#sajuAnswer').innerHTML = '<p class="note">풀이를 준비하고 있어요…</p>';
    $('#sajuFollowForm').hidden = true;
    $('#sajuFollowLog').innerHTML = '';
    updateFollowHint('saju', null);
    showResult('saju');
    if (window.innerWidth < 981) $('#view-saju').scrollIntoView({ behavior: 'smooth', block: 'start' });

    if (chartOnly) {
      $('#sajuAnswer').innerHTML = '<p class="note">만세력만 먼저 봤어요. 아래 <b>풀이 시작</b>을 누르면 상담문을 써 드려요.</p>';
      return;
    }

    if (!hasKey()) {
      renderBasicSaju(state.saju);
      await saveRecord('saju');
      return;
    }
    await generateSajuAnswer(state.saju);
    await saveRecord('saju');
  }

  function renderBasicSaju(st) {
    const box = $('#sajuAnswer');
    const S = window.Saju;
    const sections = S.basicReading(st.analyses[0]);
    // 기본 풀이도 하나의 풀이 결과다 — 기록에 저장하고 새 고객 입력 때 자동 저장되게 answer 에 과는다
    st.answer = sections.map((s) => `## ${s.title}\n${s.body}`).join('\n\n') +
      (st.pairs ? `\n\n## 💞 궁합 참고\n${st.pairs.items.map((x) => x.easy).join(' ')}` : '');
    const head = `<div class="basic-note">아직 <b>API 키</b>를 넣지 않아서, 만세력으로 바로 만드는 <b>기본 풀이</b>를 보여 드려요. AI 깊은 풀이는 <button class="link" id="basicOpenSet">설정</button>에서 키를 넣으면 나옵니다.</div>`;
    box.innerHTML = head + sections.map((s) => `<h2>${esc(s.title)}</h2><p>${esc(s.body)}</p>`).join('') +
      (st.pairs ? `<h2>💞 궁합 참고</h2><p>${esc(st.pairs.items.map((x) => x.easy).join(' '))}</p>` : '');
    const b = $('#basicOpenSet');
    if (b) b.addEventListener('click', openSettings);
    $('#sajuSave').disabled = false;
    // 키가 없어도 추가 질문 칸은 미리 보여 준다 (누르면 키 안내가 뜬다)
    showFollowup('saju');
  }

  async function generateSajuAnswer(st) {
    const ans = $('#sajuAnswer');
    ans.innerHTML = '';
    if (window.innerWidth < 981) ans.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const ctl = new AbortController();
    state.stream = ctl;
    showOverlay('사주를 풀고 있어요…');
    let live = '';
    try {
      const system = window.Prompts.sajuSystem(st.kind, askMode(), state.settings.brand, st.people.length);
      const user = window.Prompts.sajuUser({ brief: st.brief, concern: st.concern, kind: st.kind, targetYear: st.targetYear || null });
      live = await streamAnswer({
        system, user, maxTokens: 8192, signal: ctl.signal,
        onDelta: (piece, all) => { ans.innerHTML = renderMD(all) + '<span class="caret"></span>'; },
      });
      st.answer = live;
      ans.innerHTML = renderMD(live);
      showFollowup('saju');
    } catch (e) {
      if (e.name === 'AbortError') {
        st.answer = live;
        ans.innerHTML = renderMD(live) + '<p class="note">멈췄어요. 위 [다시 풀이]로 이어서 새로 쓸 수 있어요.</p>';
      } else {
        ans.innerHTML = `<p class="err">⚠️ ${esc(e.message)}</p><p class="note">키와 모델을 확인한 뒤 다시 해 보세요.</p>`;
        const btn = el('button', 'btn ghost small', '다시 풀이');
        btn.type = 'button';
        btn.addEventListener('click', () => generateSajuAnswer(st));
        ans.appendChild(btn);
        appendSettingsLink(ans);
      }
    } finally {
      state.stream = null;
      hideOverlay();
      $('#sajuSave').disabled = false;
    }
  }

  function appendSettingsLink(box) {
    const p = el('p', 'note');
    p.innerHTML = 'AI 연결이 계속 안 되면 <button class="link" id="errOpenSet">설정</button>에서 키·모델을 확인해 주세요.';
    box.appendChild(p);
    const b = $('#errOpenSet', box);
    if (b) b.addEventListener('click', openSettings);
  }

  function showFollowup(mode) {
    const form = followEl(mode, 'FollowForm');
    if (form) form.hidden = false;
    updateFollowHint(mode, mode === 'saju' ? state.saju : mode === 'tarot' ? state.tarot : state.mixed);
  }

  /* ────────────────────────── 타로 ────────────────────────── */
  function spreadOf(id) { return window.Tarot.SPREADS[id]; }

  function startTarotShuffle(mode) {
    const spreadId = mode === 'tarot' ? $('#tarotSpread').value : $('#mixedSpread').value;
    const spread = spreadOf(spreadId);
    const story = mode === 'tarot' ? $('#tarotStory').value.trim() : $('#mixedConcern').value.trim();
    const question = mode === 'tarot' ? $('#tarotQ').value.trim() : '';
    let pathOpts = null;
    if (spreadId === 'path' || spreadId === 'choice') {
      const a = $('#tarotPathA').value.trim(), b = $('#tarotPathB').value.trim();
      if (!a || !b) { toast('두 선택지를 적어 주세요.'); return; }
      pathOpts = { a, b };
    }

    let people = null;
    if (mode === 'mixed') {
      const got = collectPeople($('#mixedPeople'));
      if (got.error) { toast(got.error); return; }
      try { people = analyzePeople(got.people); } catch (e) { toast(e.message); return; }
    }

    const drawn = window.Tarot.draw(spread.cards);
    const shuffled = window.Tarot.shuffle(window.Tarot.CARDS); // 화면에 깔 카드(78장)

    const st = { mode, spread, spreadId, story, question, pathOpts, people, drawn, picked: [], deck: shuffled, answer: '', followups: [] };
    if (mode === 'mixed') st.kind = $('#mixedKind').value;
    st.spreadView = spreadWithOptions(st);
    if (mode === 'tarot') state.tarot = st; else state.mixed = st;
    state.recordId = null;
    markSaved(mode, false);

    if (mode === 'tarot') {
      $('#tarotEmpty').hidden = true;
      $('#tarotBody').hidden = false;
      $('#tarotTitle').textContent = st.spreadView.name;
      $('#tarotPicked').innerHTML = '';
      $('#tarotAnswer').innerHTML = '';
      $('#tarotFollowForm').hidden = true;
      $('#tarotFollowLog').innerHTML = '';
      updateFollowHint('tarot', null);
      renderCardStage(st, $('#tarotStage'));
      showResult('tarot');
    } else {
      $('#mixedEmpty').hidden = true;
      $('#mixedBody').hidden = false;
      $('#mixedTitle').textContent = '사주 + 타로 통합 풀이';
      $('#mixedPicked').innerHTML = '';
      $('#mixedAnswer').innerHTML = '';
      $('#mixedChartBox').innerHTML = people.map(chartHTML).join('<hr class="soft" />');
      $('#mixedFollowForm').hidden = true;
      $('#mixedFollowLog').innerHTML = '';
      updateFollowHint('mixed', null);
      renderCardStage(st, $('#mixedStage'));
      showResult('mixed');
    }
    if (window.innerWidth < 981) (mode === 'tarot' ? $('#view-tarot') : $('#view-mixed')).scrollIntoView({ behavior: 'smooth' });
  }

  function renderCardStage(st, box) {
    const n = st.spread.cards;
    box.innerHTML = '';
    const hint = el('p', 'stage-hint', `카드 ${n}장을 차례로 골라 주세요. (${st.picked.length}/${n})`);
    box.appendChild(hint);
    const grid = el('div', 'card-grid');
    // 78장 전체를 화면에 펼쳐 원하는 카드를 직접 고를 수 있게 한다
    st.deck.forEach((card, i) => {
      const b = el('button', 'card-back');
      b.type = 'button';
      b.setAttribute('aria-label', `카드 ${i + 1}`);
      b.addEventListener('click', () => pickCard(st, i, b, box));
      grid.appendChild(b);
    });
    box.appendChild(grid);
  }

  function pickCard(st, idx, btn, box) {
    const max = st.spread.cards;
    if (st.picked.length >= max) return;
    const card = st.deck[idx];
    st.picked.push(card);
    st.drawn[st.picked.length - 1] = { card, reversed: st.drawn[st.picked.length - 1] ? st.drawn[st.picked.length - 1].reversed : false };
    btn.disabled = true;
    btn.classList.add('picked');
    const hint = $('.stage-hint', box);
    if (hint) hint.textContent = `카드 ${max}장을 차례로 골라 주세요. (${st.picked.length}/${max})`;
    renderPicked(st);
    if (st.picked.length === max) {
      if (hint) hint.textContent = '카드를 모두 골랐어요. 풀이를 시작할게요.';
      setTimeout(() => {
        box.innerHTML = '';
        const picked = st.mode === 'tarot' ? $('#tarotPicked') : $('#mixedPicked');
        picked.scrollIntoView({ behavior: 'smooth', block: 'start' });
        beginTarotReading(st);
      }, 420);
    }
  }

  // 카드 앞면 그림 — 1910년 라이더-웨이트-스미스(Pamela-A) 스캔. 저작권 만료(퍼블릭 도메인).
  // 한 파일 미리보기에서는 build.py 가 window.__TAROT_CARD_IMAGES__ 에 data: 로 넣어 준다.
  function cardImage(card) {
    const map = window.__TAROT_CARD_IMAGES__;
    return (map && map[card.id]) || ('assets/tarot/' + card.id + '.webp');
  }

  function renderPicked(st) {
    const box = st.mode === 'tarot' ? $('#tarotPicked') : $('#mixedPicked');
    box.innerHTML = st.picked.map((card, i) => {
      const d = st.drawn[i];
      const v = window.Tarot.view(d);
      const pos = (st.spreadView || st.spread).positions[i];
      return `<div class="card-face ${v.reversed ? 'rev' : ''}">
        <div class="cf-pos"><span class="cf-pos-name">${esc(pos.name)}</span>${v.reversed ? '<span class="cf-rev">역</span>' : ''}</div>
        <img class="cf-img" src="${cardImage(card)}" alt="${esc(card.name)}${v.reversed ? ' 역방향' : ''}" loading="lazy" decoding="async">
        <div class="cf-name">${esc(card.name)}</div>
        <div class="cf-key">${esc(v.keywords.split(',').slice(0, 2).join(' · '))}</div>
      </div>`;
    }).join('');
  }

  async function beginTarotReading(st) {
    const isTarot = st.mode === 'tarot';
    const ans = isTarot ? $('#tarotAnswer') : $('#mixedAnswer');
    const S = window.Tarot;

    // 카드 뽑은 순서대로 방향을 다시 정해 준다 (화면에 보이는 그대로)
    st.drawn = st.picked.map((card, i) => ({ card, reversed: (st.drawn[i] || {}).reversed || false }));

    // 자료 만들기
    const view = st.spreadView || st.spread;
    const cardsText = view.positions.map((pos, i) => {
      const d = st.drawn[i];
      const m = S.meaning(d.card, d.reversed, pos.field);
      return `- ${pos.name}: ${d.card.name}${d.reversed ? ' (역방향)' : ''} — ${m}`;
    }).join('\n');

    if (!hasKey()) {
      // 키가 없으면 카드 뜻을 그대로 보여 준다
      ans.innerHTML = `<div class="basic-note">API 키를 넣으면 AI가 이 카드들로 상담문을 써 줍니다. 지금은 카드 뜻만 보여 드려요.</div>` +
        view.positions.map((pos, i) => {
          const d = st.drawn[i];
          return `<div class="card-basic"><h3>${esc(pos.name)} — ${esc(d.card.name)}${d.reversed ? ' (역방향)' : ''}</h3>
            <p><b>${esc(S.keywords(d.card, d.reversed))}</b></p>
            <p>${esc(S.meaning(d.card, d.reversed, pos.field))}</p>
            <p class="hint">${esc(S.meaning(d.card, d.reversed, 'advice'))}</p></div>`;
        }).join('');
      appendSettingsLink(ans);
      // 키가 없어도 추가 질문 칸은 미리 보여 준다 (누르면 키 안내가 뜬다)
      showFollowup(st.mode);
      return;
    }

    showOverlay(isTarot ? '카드를 읽고 있어요…' : '사주와 카드를 함께 보고 있어요…');
    ans.innerHTML = '';
    const ctl = new AbortController();
    state.stream = ctl;
    let live = '';
    try {
      let system, user;
      const deepCards = !!(view && view.cards >= 7); // 켈틱 10장·양자택일 7장은 정밀 지침
      if (isTarot) {
        system = window.Prompts.tarotSystem(askMode(), state.settings.brand, view);
        user = window.Prompts.tarotUser({
          spread: view, drawn: st.drawn, story: st.story, question: st.question,
        });
      } else {
        st.brief = window.Saju.buildBrief(st.people, st.kind || 'counsel');
        system = window.Prompts.mixedSystem(st.kind || 'counsel', askMode(), state.settings.brand, st.people.length);
        user = window.Prompts.mixedUser({
          brief: st.brief, concern: st.story, kind: st.kind || 'counsel', spread: view, drawn: st.drawn, story: st.story, question: '',
        });
      }
      st.userPrompt = user;
      live = await streamAnswer({
        system, user,
        // 카드가 많으면 지침도 답도 길어서 잘리지 않게 넉넉히 준다
        maxTokens: 8192,
        signal: ctl.signal,
        onDelta: (p, all) => { ans.innerHTML = renderMD(all) + '<span class="caret"></span>'; },
      });
      st.answer = live;
      ans.innerHTML = renderMD(live);
      showFollowup(st.mode);
    } catch (e) {
      if (e.name === 'AbortError') {
        st.answer = live;
        ans.innerHTML = renderMD(live) + '<p class="note">멈췄어요.</p>';
      } else {
        ans.innerHTML = `<p class="err">⚠️ ${esc(e.message)}</p>`;
        const btn = el('button', 'btn ghost small', '다시 풀이');
        btn.type = 'button';
        btn.addEventListener('click', () => beginTarotReading(st));
        ans.appendChild(btn);
        appendSettingsLink(ans);
      }
    } finally {
      state.stream = null;
      hideOverlay();
      if (st.answer) await saveRecord(st.mode);
    }
  }

  /* ────────────────────────── 추가 질문 ──────────────────────────
     몇 번이든 이어서 물을 수 있다. 1회 제한을 두지 않는다.
     ① 답은 지금까지의 문답 '아래'에 쌓이고, 입력창은 늘 그 아래에 있다
     ② 첫 답이 나온 뒤에도 입력창·보내기 버튼은 그대로 살아 있다
     ③ 긴 답이 화면 밖으로 자라면, 내담자가 아래를 보고 있을 때만 따라 내려간다 */
  function followEl(mode, what) {
    const id = mode === 'saju' ? 'saju' : mode === 'tarot' ? 'tarot' : 'mixed';
    return $('#' + id + what);
  }
  function updateFollowHint(mode, st) {
    const hint = followEl(mode, 'FollowHint');
    if (!hint) return;
    const n = ((st && st.followups) || []).filter((f) => f && f.q).length;
    if (!hasKey()) {
      hint.textContent = n
        ? `지금까지 ${n}개 물었어요 · API 키를 넣으면 몇 번이든 이어서 물어보실 수 있어요`
        : 'API 키를 넣으면 몇 번이든 이어서 물어보실 수 있어요';
      return;
    }
    hint.textContent = n
      ? `지금까지 ${n}개 물었어요 · 몇 번이든 이어서 물어보실 수 있어요`
      : '몇 번이든 이어서 물어보실 수 있어요';
  }
  function setFollowBusy(mode, busy) {
    const btn = followEl(mode, 'FollowSend');
    if (!btn) return;
    btn.disabled = !!busy;
    btn.textContent = busy ? '쓰는 중…' : '보내기';
    btn.setAttribute('aria-busy', busy ? 'true' : 'false');
  }
  function nearBottom() {
    return window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 200;
  }
  function scrollToEnd() {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'auto' });
  }

  async function askFollowup(mode, question) {
    const st = mode === 'saju' ? state.saju : mode === 'tarot' ? state.tarot : state.mixed;
    // 키가 없으면 기본 풀이만 있어도 '먼저 풀이를 받아 주세요'보다 키 안내가 먼저다
    if (!hasKey()) {
      const inp = followEl(mode, 'Follow');
      if (inp && !inp.value) inp.value = question;  // 설정을 다녀와도 적은 질문이 남게
      toast('추가 질문은 API 키를 넣어야 쓸 수 있어요.');
      openSettings();
      return;
    }
    if (!st || !st.answer) { toast('먼저 풀이를 받아 주세요.'); return; }

    const form = followEl(mode, 'FollowForm');
    if (form) form.hidden = false;
    const log = followEl(mode, 'FollowLog');
    const stick = nearBottom();
    const item = el('div', 'fu-item fresh');
    item.innerHTML = `<div class="fu-q">Q. ${esc(question)}</div><div class="fu-a"><p class="note">답을 쓰고 있어요…</p></div>`;
    log.appendChild(item);
    if (stick) scrollToEnd(); else item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    const brief = mode === 'saju' ? st.brief : st.userPrompt || st.brief;
    const ctl = new AbortController();
    state.stream = ctl;
    setFollowBusy(mode, true);
    try {
      const system = window.Prompts.followupSystem(mode === 'tarot' ? 'tarot' : 'saju', askMode(), state.settings.brand);
      const user = window.Prompts.followupUser({
        brief, firstAnswer: st.answer, history: st.followups, question, mode,
      });
      const answer = await streamAnswer({
        system, user, maxTokens: 8192, signal: ctl.signal,
        onDelta: (p, all) => {
          $('.fu-a', item).innerHTML = renderMD(all) + '<span class="caret"></span>';
          if (stick && nearBottom()) scrollToEnd();
        },
      });
      st.followups.push({ q: question, a: answer });
      $('.fu-a', item).innerHTML = renderMD(answer);
      item.classList.remove('fresh');
      await saveRecord(mode);
      if (stick) scrollToEnd();
    } catch (e) {
      if (e.name === 'AbortError') { $('.fu-a', item).innerHTML = '<p class="note">멈췄어요. 다시 보내 주세요.</p>'; }
      else $('.fu-a', item).innerHTML = `<p class="err">⚠️ ${esc(e.message)}</p>`;
    } finally {
      state.stream = null;
      // 어떤 경우에도 보내기 버튼은 다시 살아 있어야 한다 (다음 질문을 이어서 묻는다)
      setFollowBusy(mode, false);
      updateFollowHint(mode, st);
    }
  }

  /* ────────────────────────── 기록 ──────────────────────────
     상담 3종(사주·타로·통합)에 더해 분석지·홍보 글·랜딩페이지도 같은 기록에 남긴다.
     상담 3종의 저장 모양은 예전 그대로라 v2.3.13 이하에서 저장한 기록도 그대로 열린다. */
  const RECORD_MODES = ['saju', 'tarot', 'mixed', 'report', 'promo', 'landing'];
  const MODE_BADGE = {
    saju: '🌗 사주', tarot: '🎴 타로', mixed: '✨ 사주+타로',
    report: '📜 분석지', promo: '📣 홍보 글', landing: '🌐 랜딩',
  };
  const HIST_MAX = 60;                              // 기록은 60건까지
  const HIST_CHARS_MAX = 3200000;                  // localStorage(약 5MB)를 다른 키와 나눠 쓴다
  let lastRecordSaveOk = true;                     // 마지막 기록 저장이 실제로 되었는지 (용량 초과 안내용)

  function records() {
    const list = store.get(K.history, []);
    return Array.isArray(list) ? list.filter((r) => r && typeof r === 'object') : [];
  }

  function describeRecord(rec) {
    if (!rec) return '';
    if (rec.mode === 'report') {
      const t = topicMeta(rec.topic);
      const who = (rec.people || []).map((p) => p.name || '내담자').join(' · ');
      const kindName = rec.annual && rec.year ? `${rec.year}년 신년운세` : t.name;
      return [kindName, who].filter(Boolean).join(' · ') || '분석지';
    }
    if (rec.mode === 'promo') {
      const ch = window.Promo ? window.Promo.channelOf(rec.channel) : null;
      return [ch ? ch.short : '홍보 글', rec.toneName || ''].filter(Boolean).join(' · ');
    }
    if (rec.mode === 'landing') {
      const c = window.Landing ? window.Landing.contactOf(rec.contact) : null;
      return [rec.brandName || '', c ? c.name : ''].filter(Boolean).join(' · ') || '랜딩페이지';
    }
    if (rec.mode === 'tarot') return rec.spreadName || '타로 풀이';
    if (rec.kind === 'annual') return rec.targetYear ? `${rec.targetYear}년 신년운세` : '신년운세';
    return { counsel: '고민 상담', career: '이직·직업운', money: '재물·금전운', reunion: '재회 상담', personal: '개인 사주', annual: '신년운세', love: '애정 궁합', family: '가족 궁합', business: '사업 파트너' }[rec.kind] || '사주 풀이';
  }

  function recordTitle(rec) {
    if (rec.mode === 'report') {
      const t = topicMeta(rec.topic);
      const who = (rec.people || []).map((p) => p.name || '내담자').join(' · ');
      return `${who || '내담자'} — ${rec.annual && rec.year ? `${rec.year}년 신년운세` : t.name} 분석지`;
    }
    if (rec.mode === 'promo') {
      const ch = window.Promo ? window.Promo.channelOf(rec.channel) : null;
      const ask = String(rec.prompt || '').replace(/\s+/g, ' ').trim();
      const head = `${ch ? ch.short : '홍보 글'} · ${(rec.items || []).length || 0}안`;
      return ask ? `${head} · ${ask.slice(0, 24)}${ask.length > 24 ? '…' : ''}` : head;
    }
    if (rec.mode === 'landing') {
      const line = String(rec.headline || '').replace(/\s+/g, ' ').trim();
      const head = `${rec.brandName || '내 상담실'} 랜딩페이지`;
      return line ? `${head} · ${line.slice(0, 24)}${line.length > 24 ? '…' : ''}` : head;
    }
    if (rec.mode === 'tarot') {
      const story = (rec.concern || '').replace(/\s+/g, ' ').trim();
      const spread = rec.spreadName || '타로 풀이';
      if (story) return `${spread} · ${story.slice(0, 26)}${story.length > 26 ? '…' : ''}`;
      return `${spread} · 카드 ${(rec.cards || []).length}장`;
    }
    const names = (rec.people || []).map((p) => p.name || '내담자').join(' · ');
    return `${names} — ${describeRecord(rec)}`;
  }

  /** 목록에 두 줄로 보이는 미리보기 — 모드마다 보여 줄 글이 다르다 */
  function recordPreview(rec) {
    const clean = (s) => String(s || '').replace(/[#*]/g, ' ').replace(/\s+/g, ' ').trim();
    if (rec.mode === 'promo') {
      const first = (rec.items || [])[0];
      return clean(first ? first.text : '') || clean(rec.summary) || '홍보 글';
    }
    if (rec.mode === 'report') {
      const ai = Object.keys(rec.ai || {}).map((k) => rec.ai[k] && rec.ai[k].text).filter(Boolean);
      const head = clean(rec.summary);
      const body = clean(ai.join(' '));
      return [head, body].filter(Boolean).join(' — ').slice(0, 160) || '분석지';
    }
    if (rec.mode === 'landing') {
      return clean([rec.headline, rec.sub].filter(Boolean).join(' ')) || clean(rec.summary) || '랜딩페이지';
    }
    return clean(rec.answer).slice(0, 160);
  }

  /** 검색에 걸리는 글 — 만들 때 쓴 요청·본문까지 함께 본다 */
  function recordSearchText(rec) {
    const extra = rec.mode === 'promo' ? (rec.items || []).map((x) => x.text).join(' ') :
      rec.mode === 'report' ? Object.keys(rec.ai || {}).map((k) => rec.ai[k] && rec.ai[k].text).join(' ') :
      rec.mode === 'landing' ? [rec.headline, rec.sub, rec.summary].join(' ') : '';
    return [recordTitle(rec), rec.concern, rec.answer, rec.summary, extra, rec.prompt].filter(Boolean).join(' ').toLowerCase();
  }

  function estimateChars(v) {
    try { return JSON.stringify(v === undefined ? null : v).length; } catch (e) { return Infinity; }
  }

  /** 기록을 저장한다 — 개수·용량을 넘으면 오래된 것을 남기고, 정말 안 되면 사용자에게 알린다 */
  function persistRecords(list) {
    while (list.length > HIST_MAX) list.pop();
    let guard = 0;
    while (list.length > 1 && estimateChars(list) > HIST_CHARS_MAX && guard++ < HIST_MAX) list.pop();
    if (store.set(K.history, list)) { lastRecordSaveOk = true; return true; }
    // 한도에 닿았을 때 — 절반을 정리하고 한 번 더 (예전과 같은 안전장치)
    list.splice(Math.max(1, Math.floor(list.length / 2)));
    const ok = store.set(K.history, list);
    lastRecordSaveOk = ok;
    if (ok) toast('기록이 많아 오래된 것을 정리했어요.');
    else toast(quotaHit()
      ? '저장 공간이 꽉 찼어요. 필요 없는 옛 기록을 지우거나 [⬇ 백업 내보내기]로 파일을 받아 두신 뒤 지워 주세요.'
      : '기록을 저장하지 못했어요. 잠시 뒤 한 번 더 해 주세요.', 6200);
    return ok;
  }

  async function saveRecord(mode) {
    const st = mode === 'saju' ? state.saju : mode === 'tarot' ? state.tarot : state.mixed;
    if (!st || !st.answer) return;
    const list = records();
    let rec = state.recordId ? list.find((r) => r.id === state.recordId && r.mode === mode) : null;
    const now = new Date();
    const payload = {
      id: rec ? rec.id : uid(),
      at: rec ? rec.at : now.toISOString(),
      updated: now.toISOString(),
      mode,
      kind: st.kind || 'counsel',
      targetYear: st.targetYear || null,       // 사주 보기 신년운세의 기준 연도
      people: (st.people || st.analyses || []).map((p) => (p.input ? p.input : p)),
      concern: st.concern || st.story || '',
      answer: st.answer,
      followups: st.followups || [],
      brief: st.brief || '',
      userPrompt: st.userPrompt || '',
      spreadName: st.spread ? st.spread.name : '',
      cards: (st.drawn || []).map((d, i) => ({ name: d.card.name, reversed: d.reversed, position: st.spread ? st.spread.positions[i].name : '' })),
    };
    if (rec) Object.assign(rec, payload);
    else { list.unshift(payload); rec = payload; }
    state.recordId = rec.id;
    if (persistRecords(list) && lastRecordSaveOk) markSaved(mode, true);
  }

  /** 같은 내용이면 새로 쌓지 않고 그 기록만 새로 고친다 (용량·중복 방지) */
  function upsertRecord(payload) {
    const list = records();
    const prev = list.find((r) => r.mode === payload.mode && r.fp && r.fp === payload.fp);
    const now = new Date().toISOString();
    let rec;
    if (prev) {
      rec = Object.assign(prev, payload, { id: prev.id, at: prev.at, updated: now });
      list.splice(list.indexOf(prev), 1);
      list.unshift(rec);
    } else {
      rec = Object.assign({ id: uid(), at: now, updated: now }, payload);
      list.unshift(rec);
    }
    persistRecords(list);
    return rec;
  }

  /** 기록을 종류별로 묶어 보여 준다 — 목록이 길어져도 접어 둘 수 있게 */
  const HIST_GROUPS = [
    { id: 'counsel', title: '사주·타로 상담', icon: '🌗', modes: ['saju', 'tarot', 'mixed'], note: '풀이·추가 질문' },
    { id: 'report', title: '68쪽 분석지', icon: '📜', modes: ['report'], note: '명식·AI 해석' },
    { id: 'promo', title: '홍보 글·랜딩페이지', icon: '📣', modes: ['promo', 'landing'], note: '본문·페이지 구성' },
  ];

  function foldedGroups() {
    const v = store.get(K.histFold, {});
    return v && typeof v === 'object' ? v : {};
  }
  function setGroupFold(id, folded) {
    const v = foldedGroups();
    v[id] = !!folded;
    store.set(K.histFold, v);
  }

  function renderHistory() {
    const box = $('#histList');
    const q = ($('#histSearch').value || '').trim().toLowerCase();
    const all = records();
    const list = all.filter((r) => (!q ? true : recordSearchText(r).includes(q)));
    if (!list.length) {
      box.innerHTML = `<p class="empty-sub" style="text-align:center;padding:24px 0">${q
        ? '찾는 기록이 없어요. 다른 말로 한 번 더 찾아보세요.'
        : '아직 저장된 기록이 없어요. 상담 풀이·분석지·홍보 글·랜딩페이지를 만들면 자동으로 저장돼요.'}</p>`;
    } else {
      const fold = foldedGroups();
      const itemHTML = (r) => {
        const d = new Date(r.at);
        const when = `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        const mode = RECORD_MODES.includes(r.mode) ? r.mode : 'saju';
        return `<div class="hist-item" data-id="${r.id}" data-mode="${esc(mode)}">
          <div class="hist-top"><span class="chip mode-badge mb-${esc(mode)}">${esc(MODE_BADGE[mode] || '상담')}</span><span>${when}</span><span class="chip">${esc(describeRecord(r))}</span>
            <button class="hist-del" data-del="${r.id}" title="지우기">✕</button></div>
          <div class="hist-title">${esc(recordTitle(r))}</div>
          <div class="hist-preview">${esc(recordPreview(r))}</div>
        </div>`;
      };
      // 검색 중에는 찾은 것이 바로 보이도록 모두 펼친다
      box.innerHTML = HIST_GROUPS.map((g) => {
        const items = list.filter((r) => g.modes.includes(RECORD_MODES.includes(r.mode) ? r.mode : 'saju'));
        if (!items.length) return '';
        const isFolded = !q && !!fold[g.id];
        return `<section class="hist-group" data-group="${g.id}">
          <button type="button" class="hist-group-head" data-group-toggle="${g.id}" aria-expanded="${!isFolded}">
            <span class="hg-ico" aria-hidden="true">${g.icon}</span>
            <span class="hg-title">${esc(g.title)}</span>
            <span class="hg-note">${esc(g.note)}</span>
            <span class="hg-count">${items.length}</span>
            <span class="hg-caret" aria-hidden="true">▾</span>
          </button>
          <div class="hist-group-body" id="histGroup-${g.id}"${isFolded ? ' hidden' : ''}>
            ${items.map(itemHTML).join('')}
          </div>
        </section>`;
      }).join('');
    }
    const total = all.length;
    const kb = Math.max(1, Math.round(estimateChars(all) / 1024));
    $('#histNote').textContent = q
      ? `${list.length}건을 찾았어요. (이 기기에 ${total}건 저장)`
      : `이 기기에 ${total}건(약 ${kb}KB)이 저장돼 있어요. 기록은 최대 ${HIST_MAX}건까지 보관하고, 브라우저 저장 공간이 차면 오래된 것부터 정리해요. 오래 두고 볼 기록은 [⬇ 백업 내보내기]로 파일로 받아 두세요.`;
  }

  function openRecord(id) {
    const rec = records().find((r) => r.id === id);
    if (!rec) return;
    const mode = RECORD_MODES.includes(rec.mode) ? rec.mode : 'saju';
    if (!canUse(mode)) { toast('이 기록은 지금 이용권에서 열 수 없어요.'); return; }
    // 상담 3종만 recordId 를 공유한다 — 분석지·홍보 글·랜딩 기록을 열어 둔 채 상담을 저장해도 덮어쓰지 않게
    state.recordId = (mode === 'saju' || mode === 'tarot' || mode === 'mixed') ? rec.id : null;
    if (mode === 'report') { openReportRecord(rec); return; }
    if (mode === 'promo') { openPromoRecord(rec); return; }
    if (mode === 'landing') { openLandingRecord(rec); return; }
    if (mode === 'saju') {
      setMode('saju');
      $('#sajuKind').value = rec.kind || 'counsel';
      const annualRec = rec.kind === 'annual';
      const recYear = annualRec ? (Number(rec.targetYear) || (kstYear() + 1)) : null;
      if ($('#sajuAnnualYear') && annualRec) {
        if (!Array.from($('#sajuAnnualYear').options).some((o) => Number(o.value) === recYear)) {
          $('#sajuAnnualYear').insertAdjacentHTML('beforeend', `<option value="${recYear}">${recYear}년 ${reportGanzhiDual(reportYearGanzhi(recYear))}</option>`);
        }
        $('#sajuAnnualYear').value = String(recYear);
      }
      syncSajuKindUI();
      initPeople($('#sajuPeople'), Math.max(1, (rec.people || []).length));
      peopleIn($('#sajuPeople')).forEach((n, i) => fillPerson(n, rec.people[i]));
      syncAddButtons($('#sajuPeople'), $('#sajuAddWrap'), $('#sajuKind').value);
      $('#sajuConcern').value = rec.concern || '';
      try {
        const analyses = analyzePeople(rec.people, annualRec ? { targetYear: recYear } : null);
        state.saju = { kind: rec.kind, targetYear: recYear, people: rec.people, analyses, brief: rec.brief, concern: rec.concern, answer: rec.answer, followups: rec.followups || [], pairs: null };
        $('#sajuEmpty').hidden = true;
        $('#sajuBody').hidden = false;
        const recNames = analyses.map((p) => p.name || '내담자').join(' · ');
        $('#sajuTitle').textContent = annualRec ? `${recNames} ${recYear}년 신년운세` : `${recNames} 사주 풀이`;
        $('#sajuChartBox').innerHTML = analyses.map(chartHTML).join('<hr class="soft" />');
        $('#sajuPairBox').hidden = true;
        $('#sajuAnswer').innerHTML = renderMD(rec.answer);
        $('#sajuFollowForm').hidden = false;
        renderFollowLog('saju', rec.followups || []);
        showResult('saju');
      } catch (e) { toast('기록을 여는 중 문제가 생겼어요: ' + e.message); }
    } else if (rec.mode === 'tarot') {
      setMode('tarot');
      $('#tarotStory').value = rec.concern || '';
      const spread = Object.values(window.Tarot.SPREADS).find((s) => s.name === rec.spreadName) || window.Tarot.SPREADS.three;
      $('#tarotSpread').value = spread.id;
      const drawn = (rec.cards || []).map((c) => ({ card: window.Tarot.CARDS.find((x) => x.name === c.name) || window.Tarot.CARDS[0], reversed: c.reversed }));
      state.tarot = { mode: 'tarot', spread, spreadId: spread.id, story: rec.concern, question: '', pathOpts: null, people: null, drawn, picked: drawn.map((d) => d.card), deck: [], answer: rec.answer, followups: rec.followups || [], userPrompt: rec.userPrompt };
      state.tarot.spreadView = spreadWithOptions(state.tarot);
      $('#tarotEmpty').hidden = true;
      $('#tarotBody').hidden = false;
      $('#tarotTitle').textContent = spread.name;
      $('#tarotStage').innerHTML = '';
      renderPicked(state.tarot);
      $('#tarotAnswer').innerHTML = renderMD(rec.answer);
      $('#tarotFollowForm').hidden = false;
      renderFollowLog('tarot', rec.followups || []);
      showResult('tarot');
    } else {
      setMode('mixed');
      $('#mixedKind').value = rec.kind || 'counsel';
      initPeople($('#mixedPeople'), Math.max(1, (rec.people || []).length));
      peopleIn($('#mixedPeople')).forEach((n, i) => fillPerson(n, rec.people[i]));
      syncAddButtons($('#mixedPeople'), $('#mixedAddWrap'), $('#mixedKind').value);
      $('#mixedConcern').value = rec.concern || '';
      const spread = Object.values(window.Tarot.SPREADS).find((s) => s.name === rec.spreadName) || window.Tarot.SPREADS.three;
      $('#mixedSpread').value = spread.id;
      const drawn = (rec.cards || []).map((c) => ({ card: window.Tarot.CARDS.find((x) => x.name === c.name) || window.Tarot.CARDS[0], reversed: c.reversed }));
      state.mixed = { mode: 'mixed', spread, spreadId: spread.id, story: rec.concern, question: '', people: null, drawn, picked: drawn.map((d) => d.card), answer: rec.answer, followups: rec.followups || [], brief: rec.brief, userPrompt: rec.userPrompt };
      state.mixed.spreadView = spreadWithOptions(state.mixed);
      $('#mixedEmpty').hidden = true;
      $('#mixedBody').hidden = false;
      $('#mixedTitle').textContent = '사주 + 타로 통합 풀이';
      $('#mixedStage').innerHTML = '';
      renderPicked(state.mixed);
      $('#mixedChartBox').innerHTML = (rec.people || []).length ? analyzePeople(rec.people).map(chartHTML).join('<hr class="soft" />') : '';
      $('#mixedAnswer').innerHTML = renderMD(rec.answer);
      $('#mixedFollowForm').hidden = false;
      renderFollowLog('mixed', rec.followups || []);
      showResult('mixed');
    }
  }

  /* ── 기록에서 분석지·홍보 글·랜딩페이지 다시 열기 ──
     분석지·랜딩은 저장된 값에서 다시 만들고(같은 결과), AI가 더한 해석·홍보 글 본문은
     저장해 둔 글을 그대로 되살린다. 다시 열 때 API를 부르지 않는다. */
  function openReportRecord(rec) {
    setMode('report');
    const people = rec.people || [];
    if (!people.length) { toast('이 분석지 기록에는 생년월일이 없어요.'); return; }
    try {
      const who = people.length > 1 ? 2 : 1;
      reportState.who = who;
      $$('#reportWho .seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.who) === who)));
      initPeople($('#reportPeople'), who);
      peopleIn($('#reportPeople')).forEach((n, i) => fillPerson(n, people[i]));
      $('#reportConcern').value = rec.concern || '';
      setReportTopic(rec.topic || 'comprehensive');
      const annual = !!rec.annual && !!rec.year;
      reportState.kind = annual ? 'annual' : 'general';
      const recYear = Number(rec.year);
      reportState.year = (Number.isInteger(recYear) && recYear >= 1900 && recYear <= 2099) ? recYear : defaultReportYear();
      reportState.scope = rec.scope === 'book' ? 'book' : 'basic';
      if (rec.profile) { state.settings.profile = window.Saju.normalizeProfile(rec.profile); store.set(K.settings, state.settings); syncProfileUI(); }
      syncReportYearUI();
      syncReportScopeUI();
      const analyses = analyzePeople(people, annual ? { targetYear: reportState.year } : { baseYear: reportState.year });
      reportState.data = { analyses, topic: rec.topic || 'comprehensive', concern: rec.concern || '', annual, year: reportState.year, scope: reportScope(), profile: profileSettings() };
      reportState.sampleName = (people[0] && people[0].name) || '내담자';
      reportState.aiTexts = {};
      // 기록에 함께 담긴 ‘손본 본문’도 되살린다 (쪽 번호가 같으면 그대로 얹힌다)
      reportState.edits = (rec.edits && typeof rec.edits === 'object') ? Object.assign({}, rec.edits) : {};
      reportState.touched = new Set(Object.keys(reportState.edits).map(Number));
      for (const ch of REPORT_AI_CHAPTERS) {
        const saved = rec.ai && rec.ai[ch.key];
        if (saved && saved.text) reportState.aiTexts[ch.key] = saved.text;
      }
      renderReport();
      const n = restoreReportAI(reportState.aiTexts);
      reportState.aiDone = n > 0;
      $('#reportAIProgress').textContent = n
        ? `✨ AI 해석 ${n}/${REPORT_AI_CHAPTERS.length}장을 기록에서 되살렸어요${rec.count && rec.count !== reportState.rep.count ? ` (기록 당시 ${rec.count}쪽)` : ''} · 총 ${reportState.rep.count}쪽`
        : `기록에서 분석지를 열었어요 · 총 ${reportState.rep.count}쪽`;
      state.reportRecordId = rec.id;
      showResult('report');
      toast(reportState.touched.size
        ? `기록에서 분석지를 열었어요. 손본 본문 ${reportState.touched.size}쪽도 함께 살렸어요.`
        : '기록에서 분석지를 열었어요. 바로 복사·PDF 저장하실 수 있어요.');
    } catch (e) {
      toast('기록을 여는 중 문제가 생겼어요: ' + (e.message || '생년월일을 확인해 주세요.'));
    }
  }

  function openPromoRecord(rec) {
    setMode('promo');
    const items = (rec.items || []).filter((x) => x && x.text);
    if (!items.length) { toast('이 홍보 글 기록에는 본문이 없어요.'); return; }
    $('#promoPrompt').value = rec.prompt || '';
    $('#promoLink').value = rec.link || '';
    $('#promoChannel').value = (window.Promo.channelOf(rec.channel) || {}).id || 'thread';
    syncPromoChannel();                       // 채널에 맞는 기본 말투로 먼저 맞춘 뒤
    setPromoTone(rec.tone || window.Promo.defaultTone($('#promoChannel').value));
    setPromoCount(items.length);
    const ch = window.Promo.channelOf(rec.channel || 'thread');
    const toneLabel = window.Promo.toneName(promoState.tone);
    renderPromoCards(items.map((x) => ({ title: x.title || '', text: x.text, demo: !!x.demo })),
      `기록에서 되살렸어요(${ch.name} · ${toneLabel}). 그대로 복사해 쓰세요. 다시 만들지 않아도 됩니다.`);
    state.promoRecordId = rec.id;
    toast('기록에서 홍보 글을 열었어요. 바로 복사하실 수 있어요.');
  }

  function openLandingRecord(rec) {
    setMode('landing');
    const cur = window.Landing.normalize(store.get(K.landing, null) || {}, landingBrand());
    const spec = Object.assign({}, rec.spec || {});
    // 대표 사진(data:image)은 기록에 담지 않는다 — 이 기기에 저장된 사진을 그대로 이어 쓴다
    spec.heroImg = rec.heroMine ? (cur.heroImg || '') : '';
    if (!spec.headline && rec.headline) spec.headline = rec.headline;
    if (!spec.sub && rec.sub) spec.sub = rec.sub;
    if (!spec.link && rec.link) spec.link = rec.link;
    if (!Array.isArray(spec.products) && Array.isArray(rec.products) && rec.products.length) spec.products = rec.products;
    if (typeof spec.showNav !== 'boolean' && typeof rec.showNav === 'boolean') spec.showNav = rec.showNav;
    if (!Array.isArray(spec.navItems) && Array.isArray(rec.navItems) && rec.navItems.length) spec.navItems = rec.navItems;
    landingState.spec = window.Landing.normalize(spec, landingBrand());
    store.set(K.landing, landingState.spec);
    syncLandingForm();
    paintLandingPreview();
    state.landingRecordId = rec.id;
    toast('기록에서 랜딩페이지를 열었어요. 미리보기를 보고 HTML로 저장하세요.');
  }

  function renderFollowLog(mode, list) {
    const box = followEl(mode, 'FollowLog');
    box.innerHTML = (list || []).map((f) => `<div class="fu-item"><div class="fu-q">Q. ${esc(f.q)}</div><div class="fu-a">${renderMD(f.a)}</div></div>`).join('');
    updateFollowHint(mode, { followups: list });
  }

  function exportJSON() {
    const data = {
      app: 'sajutaro-pwa',
      version: 1,
      exportedAt: new Date().toISOString(),
      shop: state.settings.shop,
      records: records(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    download(blob, `상담기록_${todayStr()}.json`);
    toast('기록 파일을 내려받았어요. (API 키는 들어 있지 않아요)');
  }

  function exportRecordTXT(rec) {
    const lines = [];
    lines.push(`[${state.settings.shop || '상담실'}] ${describeRecord(rec)}`);
    lines.push(new Date(rec.at).toLocaleString('ko-KR'));
    if (rec.people && rec.people.length) {
      lines.push('');
      lines.push('· 내담자 정보');
      rec.people.forEach((p) => lines.push(`  - ${p.name || '이름 없음'} (${p.gender}, ${p.calendar === 'lunar' ? '음력' : '양력'} ${p.year}.${p.month}.${p.day}${p.hourUnknown ? ' 시간 모름' : ` ${pad2(p.hour)}:${pad2(p.minute)}`})`));
    }
    if (rec.concern) { lines.push(''); lines.push('· 고민'); lines.push(rec.concern); }
    if (rec.cards && rec.cards.length) {
      lines.push(''); lines.push('· 카드');
      rec.cards.forEach((c) => lines.push(`  - ${c.position}: ${c.name}${c.reversed ? ' (역방향)' : ''}`));
    }
    lines.push(''); lines.push('· 풀이'); lines.push(rec.answer || '');
    (rec.followups || []).forEach((f) => { lines.push(''); lines.push('Q. ' + f.q); lines.push(f.a); });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    download(blob, `상담_${todayStr()}.txt`);
  }

  /** 오늘 날짜(한국 기준) — 파일 이름에 쓴다 */
  function todayStr() {
    const t = window.Saju.todayKST();
    return `${t.year}-${pad2(t.month)}-${pad2(t.day)}`;
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function importJSON(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const incoming = Array.isArray(data) ? data : data.records;
      if (!Array.isArray(incoming)) throw new Error('기록 파일 형식이 아니에요.');
      const list = records();
      let added = 0;
      for (const r of incoming) {
        // 상담 3종은 풀이(answer), 분석지·홍보 글·랜딩은 자기 모양으로 들어 있다
        if (!r || typeof r !== 'object' || !r.mode) continue;
        if (r.mode !== 'report' && r.mode !== 'promo' && r.mode !== 'landing' && !r.answer) continue;
        if (list.some((x) => x.id === r.id)) continue;
        list.push(r); added++;
      }
      list.sort((a, b) => String(b.at).localeCompare(String(a.at)));
      list.splice(HIST_MAX);
      persistRecords(list);
      renderHistory();
      toast(`${added}건을 가져왔어요.`);
    } catch (e) {
      toast('가져오지 못했어요: ' + e.message);
    }
  }

  /* ────────────────────────── 설정 화면 ────────────────────────── */
  function openSettings() {
    $('#setShop').value = (state.settings.brand ? state.settings.brand.name : state.settings.shop) || '';
    $('#setFont').value = String(state.settings.font || 1);
    $('#setProvider').value = state.settings.provider || 'openai';
    syncProviderUI();
    $('#setTestMsg').textContent = '';
    if (typeof $('#dlgSettings').showModal === 'function') $('#dlgSettings').showModal();
    else $('#dlgSettings').setAttribute('open', '');
  }

  function syncProviderUI() {
    const p = $('#setProvider').value;
    const key = state.keys[p] || '';
    $('#setKey').value = key;
    $('#setKey').placeholder = PROVIDER_KEY_HINT[p] || '';
    $('#setKeyHint').textContent = '';
    $('#setKeyState').textContent = key ? `저장된 ${PROVIDER_LABEL[p]} 키: ${maskKey(key)} · 바꾸려면 새로 넣어 주세요.` : `아직 ${PROVIDER_LABEL[p]} 키가 없어요.`;
    const sel = $('#setModel');
    const defaults = MODEL_CHOICES[p] || [];
    sel.innerHTML = defaults.map((m) => `<option value="${esc(m)}">${esc(modelLabel(m))}</option>`).join('');
    const cur = state.settings.model[p] || MODEL_DEFAULT[p];
    if (cur && !defaults.includes(cur)) sel.insertAdjacentHTML('beforeend', `<option value="${esc(cur)}">${esc(modelLabel(cur))} (직접 넣음)</option>`);
    sel.value = cur;
    $('#setModelCustom').value = defaults.includes(cur) ? '' : cur;
    $('#setModelCustom').placeholder = `직접 넣기 (기본 ${MODEL_DEFAULT[p]})`;
  }

  function maskKey(k) {
    if (!k) return '';
    if (k.length <= 10) return k.slice(0, 2) + '••••';
    return k.slice(0, 6) + '••••' + k.slice(-4);
  }

  async function testConnection() {
    const msg = $('#setTestMsg');
    const provider = $('#setProvider').value;
    const key = $('#setKey').value.trim() || state.keys[provider] || '';
    const model = ($('#setModelCustom').value.trim() || $('#setModel').value || MODEL_DEFAULT[provider]);
    if (!key) { msg.textContent = '키를 먼저 넣어 주세요.'; return; }
    msg.textContent = '확인 중…';
    try {
      const prevSettings = { ...state.settings };
      const prevKeys = { ...state.keys };
      state.settings.provider = provider;
      state.keys[provider] = key;
      state.settings.model = { ...state.settings.model, [provider]: model };
      let reply = '';
      await streamAnswer({
        system: '너는 연결 확인용 도우미다. 다른 말 없이 "연결됐어요"라고만 답한다.',
        user: '연결 확인',
        // 예전 40은 Gemini 4세대에서 생각 토큰으로 다 쓰여 답이 비었다. 넉넉히 준다(최소 2048).
        maxTokens: 2048,
        onDelta: (p, all) => { reply = all; },
      });
      msg.textContent = `✅ 연결됐어요 (${PROVIDER_LABEL[provider]} · ${model})`;
      state.settings = prevSettings;
      state.keys = prevKeys;
    } catch (e) {
      msg.textContent = '⚠️ ' + e.message;
    }
  }

  function saveSettingsFromDialog() {
    state.settings.shop = $('#setShop').value.trim();
    state.settings.brand = window.Brand.normalize(Object.assign({}, state.settings.brand, { name: state.settings.shop }));
    state.settings.font = Number($('#setFont').value) || 1;
    const p = $('#setProvider').value;
    state.settings.provider = p;
    const key = $('#setKey').value.trim();
    if (key) state.keys[p] = key;
    const custom = $('#setModelCustom').value.trim();
    state.settings.model = { ...state.settings.model, [p]: custom || $('#setModel').value || MODEL_DEFAULT[p] };
    saveSettings();
    toast('설정을 저장했어요.');
    $('#dlgSettings').close();
  }

  /* ────────────────────────── 분석지 (60~80쪽) ────────────────────────── */
  const reportState = {
    who: 1, rep: null, data: null, aiBusy: false, aiDone: false, aiTexts: {},
    editing: false,          // [✏️ 본문 수정] 이 켜져 있는지
    edits: {},               // { 쪽번호: 고친 .rpt-body HTML } — 인쇄·HTML 저장·기록에 그대로 쓴다
    touched: new Set(),      // 손댄 쪽 번호 (고치지 않은 쪽은 원문 그대로 둔다)
    kind: 'general',         // 'general' 종합 분석지 / 'annual' 신년운세 분석지
    year: null,              // 기준 연도 (신년운세면 그 해의 세운·1~12월 월운·대운)
    scope: 'basic',          // 'basic' 기본(68쪽) / 'book' 책처럼(90쪽) — v2.3.34
  };
  // 7번째 'annual' 은 주제 이름이자 [신년운세] — 고르면 reportState.kind = 'annual', 나머지 6개 주제는 'general' (v2.3.28)
  // v2.3.34 — 'reunion'(재회) 주제 카드와 'one'(고민 한 가지 — 짧은 단품 리포트) 추가
  const TOPIC_IDS = ['comprehensive', 'money', 'love', 'reunion', 'work', 'health', 'people', 'annual', 'one'];
  const ANNUAL_TOPIC = { name: '신년운세', icon: '🎍', sub: '기준 연도의 세운과 1~12월 월운으로 보는 한 해 운세', ex: '2027년에는 어떤 해인가요?' };
  const ONE_TOPIC = { name: '고민 한 가지', icon: '❓', sub: '질문 하나만 담은 짧은 단품 리포트', ex: '딱 하나만 물어볼게요' };

  function topicMeta(id) {
    if (id === 'annual') return ANNUAL_TOPIC;
    if (id === 'one') return ONE_TOPIC;
    const T = window.ReportText ? window.ReportText.TOPIC : null;
    return (T && T[id]) || { name: '종합', icon: '🌌', sub: '', ex: '' };
  }

  /** 일반 분석지에는 '신년운세' 주제가 남을 수 없다 — 주제를 종합으로 돌린다 */
  function normalizeReportTopic() {
    if (reportState.kind !== 'general') return;
    const sel = $('#reportTopic');
    if (sel && sel.value === 'annual') {
      sel.value = 'comprehensive';
      renderReportTopics();
    }
  }

  function renderReportTopics() {
    const box = $('#reportTopics');
    if (!box) return;
    const cur = $('#reportTopic').value || 'comprehensive';
    box.innerHTML = TOPIC_IDS.map((id) => {
      const t = topicMeta(id);
      return `<button type="button" class="topic-btn" role="radio" data-topic="${id}" aria-checked="${id === cur}">
        <b>${esc(t.icon)} ${esc(t.name)}</b><span>${esc(t.sub || '')}</span>${t.ex ? `<em class="topic-ex">${esc(t.ex)}</em>` : ''}</button>`;
    }).join('');
  }

  function setReportTopic(id) {
    if (!TOPIC_IDS.includes(id)) id = 'comprehensive';
    const cur = kstYear();
    $('#reportTopic').value = id;
    // v2.3.28 — 분석지 유형 버튼을 없애고 주제 하나가 유형까지 정한다: 신년운세 = annual, 나머지 6개 = general
    if (id === 'annual') {
      reportState.kind = 'annual';
      if (!reportState.year || reportState.year === cur) reportState.year = defaultAnnualYear();
    } else {
      reportState.kind = 'general';
      reportState.year = defaultReportYear();
    }
    renderReportTopics();
    syncReportYearUI();
    syncReportScopeUI();
    renderBrandPreview();
    if (reportState.data && !reportState.aiBusy) {
      reportState.data.topic = id;
      reportState.edits = {};          // 주제를 바꾸면 쪽 내용이 달라진다 — 손본 본문은 원문으로 돌린다
      reportState.touched = new Set();
      const wantAnnual = reportState.kind === 'annual';
      const wantYear = reportState.year;
      if (!!reportState.data.annual !== wantAnnual || reportState.data.year !== wantYear) applyReportKindToBuilt();
      else renderReport();
    }
  }

  /* ───────────── 분량 선택 · 더 맞춤 2칸 (v2.3.34) ───────────── */
  function reportScope() { return reportState.scope === 'book' ? 'book' : 'basic'; }
  function setReportScope(scope) {
    reportState.scope = scope === 'book' ? 'book' : 'basic';
    syncReportScopeUI();
    if (reportState.data && !reportState.aiBusy) {
      reportState.data.scope = reportScope();
      reportState.edits = {};
      reportState.touched = new Set();
      renderReport();
      saveReportRecord();
    }
  }
  function syncReportScopeUI() {
    const sel = $('#reportTopic') ? $('#reportTopic').value : 'comprehensive';
    const isOne = sel === 'one';
    $$('#reportScope .seg-btn').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.scope === reportScope()));
      b.disabled = isOne;
    });
    const hint = $('#reportScopeHint');
    if (hint) hint.textContent = isOne
      ? '고민 한 가지는 질문 중심의 짧은 단품 리포트라서 분량 선택 없이 약 10~15쪽으로 만듭니다.'
      : '기본은 지금 68쪽 그대로, 책처럼은 향후 5년 흐름·시간대 지도·선택 타이밍·12개월 플래너·상담 메모가 더해진 90쪽입니다.';
    const field = $('#reportScopeField');
    if (field) field.classList.toggle('is-muted', isOne);
  }
  function profileSettings() { return window.Saju.normalizeProfile(state.settings.profile || {}); }
  function syncProfileUI() {
    const p = profileSettings();
    $$('.profile-marital').forEach((s) => { s.value = p.marital; });
    $$('.profile-job').forEach((s) => { s.value = p.job; });
  }
  function setProfileOption(kind, value) {
    const next = profileSettings();
    next[kind === 'job' ? 'job' : 'marital'] = value;
    state.settings.profile = window.Saju.normalizeProfile(next);
    store.set(K.settings, state.settings);
    syncProfileUI();
  }
  /** 새 고객을 받을 때 — 더 맞춤 2칸만 '선택 안 함'으로 되돌린다 (설정·기록·브랜드는 그대로) */
  function resetProfile() {
    state.settings.profile = window.Saju.normalizeProfile({});
    store.set(K.settings, state.settings);
    syncProfileUI();
  }

  /* 표지 갤러리 — 기본 10종 + 내가 올린 표지. 분석지 화면과 브랜드 화면이 같은 목록을 본다 */
  function coverItems() {
    const b = window.Brand.normalize(state.settings.brand);
    const base = window.Brand.COVERS.map((c) => ({ id: c.id, name: c.name, bg: c.bg, img: c.img || '', builtin: true }));
    const mine = (b.covers || []).map((c) => ({ id: c.id, name: c.name, img: c.data }));
    return base.concat(mine);
  }

  function renderCoverGalleries() {
    const b = window.Brand.normalize(state.settings.brand);
    const items = coverItems();
    const html = items.map((c) => `<div class="cover-item" role="button" tabindex="0" data-cover="${esc(c.id)}"
        aria-pressed="${b.coverId === c.id}" title="${esc(c.name)}">
        <span class="ci-bg" style="${c.img ? `background-image:url('${c.img}')` : `background-image:${c.bg}`}"></span>
        <span class="ci-name">${esc(c.name)}</span>
        ${c.builtin ? '' : '<button type="button" class="ci-del" data-del-cover="' + esc(c.id) + '" title="이 표지 지우기" aria-label="이 표지 지우기">✕</button>'}
      </div>`).join('');
    ['#reportCovers', '#brandCovers'].forEach((sel) => {
      const box = $(sel);
      if (!box) return;
      const add = sel === '#brandCovers'
        ? `<div class="cover-item add" role="button" tabindex="0" data-add-cover="1"><span>＋<br />표지 추가</span></div>`
        : '';
      box.innerHTML = html + add;
    });
    const cnt = $('#brandCoverCount');
    if (cnt) cnt.textContent = `기본 표지 ${window.Brand.COVERS.length}종 · 내가 올린 표지 ${(b.covers || []).length}장 · 지금 고른 표지: ${(items.find((c) => c.id === b.coverId) || {}).name || '한지'}`;
  }

  function selectCover(id) {
    state.settings.brand = window.Brand.normalize(Object.assign({}, state.settings.brand, { coverId: id }));
    saveSettings();
    renderCoverGalleries();
    syncCoverTextField(state.settings.brand);
    renderBrandPreview();
    if (reportState.rep && !reportState.aiBusy) renderReport();
    toast('표지를 바꿨어요.');
  }

  async function deleteCover(id) {
    const b = window.Brand.normalize(state.settings.brand);
    if (!confirm('이 표지를 지울까요? 올린 이미지가 이 기기에서 지워집니다.')) return;
    const covers = b.covers.filter((c) => c.id !== id);
    const coverId = b.coverId === id ? (covers[0] ? covers[0].id : 'hanji') : b.coverId;
    state.settings.brand = window.Brand.normalize(Object.assign({}, b, { covers, coverId }));
    saveSettings();
    renderCoverGalleries();
    renderBrandPreview();
    if (reportState.rep && !reportState.aiBusy) renderReport();
    toast('표지를 지웠어요.');
  }

  async function addCoverFile(file) {
    try {
      const data = await window.Brand.readImage(file);
      const b = window.Brand.normalize(state.settings.brand);
      const id = 'c-' + Date.now().toString(36);
      const covers = b.covers.concat([{ id, name: `내 표지 ${b.covers.length + 1}`, data }]);
      const prev = state.settings.brand;
      const next = window.Brand.normalize(Object.assign({}, b, { covers, coverId: id }));
      state.settings.brand = next;
      if (!saveSettings()) {
        state.settings.brand = prev;
        saveSettings();
        throw new Error('저장 공간이 부족해요. 표지를 몇 장 지운 뒤 다시 해 주세요.');
      }
      renderCoverGalleries();
      syncCoverTextField(state.settings.brand);
      renderBrandPreview();
      if (reportState.rep && !reportState.aiBusy) renderReport();
      toast('표지를 추가했어요.');
      const msg = $('#brandCoverMsg');
      if (msg) msg.textContent = `내 표지 ${covers.length}장을 이 기기에 저장했어요. 분석지 화면에서 골라 쓰세요.`;
    } catch (e) {
      const msg = $('#brandCoverMsg');
      if (msg) msg.textContent = '⚠️ ' + (e.message || '표지를 넣지 못했어요.');
      toast(e.message || '표지를 넣지 못했어요.');
    }
  }

  /* ───────────── 브랜드 화면 ───────────── */
  function syncBrandForm() {
    const b = window.Brand.normalize(state.settings.brand);
    if (!$('#brandName')) return;
    $('#brandName').value = b.name;
    $('#brandCounselor').value = b.counselor;
    const setColor = (id, v) => { const i = $(id); if (i) i.value = v; const h = $(id + 'Hex'); if (h) h.value = v; };
    setColor('#brandPoint', b.point);
    setColor('#brandCover', b.cover);
    setColor('#brandPaper', b.paper);
    setColor('#brandInk', b.ink);
    syncCoverTextField(b);
    const sel = $('#brandFont');
    sel.innerHTML = window.Brand.FONTS.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
    sel.value = b.font;
    const note = $('#brandFontNote');
    if (note) note.textContent = (window.Brand.FONTS.find((f) => f.id === b.font) || {}).note || '';
    const g = $('#brandGreeting');
    if (g) g.value = b.greeting || '';
    const cl = $('#brandClosing');
    if (cl) cl.value = b.closing || '';
    syncBrandLogoUI(b);
    renderCoverGalleries();
    renderBrandPreview();
  }

  /** 표지 글씨 색 — 비우면 표지마다 맞는 색(자동). 입력칸에는 자동값을 '보여'만 준다. */
  function syncCoverTextField(b) {
    const plan = window.Brand.coverPlan(b);
    const col = $('#brandCoverText');
    const hex = $('#brandCoverTextHex');
    if (!col || !hex) return;
    col.value = b.coverText || plan.ink;
    hex.value = b.coverText || '';
    hex.placeholder = `자동 (${plan.ink})`;
  }

  function brandFromForm() {
    const b = window.Brand.normalize(state.settings.brand);
    const get = (id) => ($(id) ? $(id).value.trim() : '');
    const color = (id, fallback) => (/^#[0-9a-fA-F]{6}$/.test(get(id)) ? get(id).toLowerCase() : fallback);
    return window.Brand.normalize(Object.assign({}, b, {
      name: get('#brandName'),
      counselor: get('#brandCounselor') || b.counselor,
      point: color('#brandPoint', b.point),
      cover: color('#brandCover', b.cover),
      paper: color('#brandPaper', b.paper),
      ink: color('#brandInk', b.ink),
      coverText: /^#[0-9a-fA-F]{6}$/.test(get('#brandCoverTextHex')) ? get('#brandCoverTextHex').toLowerCase() : '',
      font: $('#brandFont') ? $('#brandFont').value : b.font,
      greeting: get('#brandGreeting'),
      closing: get('#brandClosing'),
      logo: b.logo || '',
    }));
  }

  function renderBrandPreview(brand) {
    const box = $('#brandPreview');
    if (!box || !window.Brand) return;
    const b = brand || brandFromForm();
    const topic = reportState.who === 2 ? 'couple' : ($('#reportTopic') ? $('#reportTopic').value : 'comprehensive');
    const name = reportState.sampleName || '김하늘';
    const annual = reportState.kind === 'annual';
    const year = annual ? reportState.year : 0;
    const topicSel = topic === 'one' ? 'comprehensive' : (topic === 'reunion' ? 'love' : topic);
    const count = reportState.rep ? reportState.rep.count : (topic === 'one' ? 12 : (reportState.scope === 'book' ? 90 : 68));
    box.innerHTML = window.Brand.previewHTML(b, { topic: topicSel, name, count, annual, year, ganzhi: annual ? reportYearGanzhi(year) : '', annualTitle: topic === 'one' ? '고민 한 가지 리포트' : (topic === 'reunion' ? '사주 재회운 리포트' : '') });
  }

  function saveBrandForm() {
    const next = brandFromForm();
    state.settings.brand = next;
    state.settings.shop = next.name;
    saveSettings();
    syncBrandForm();
    if (reportState.rep && !reportState.aiBusy) renderReport();
    toast('브랜드 설정을 저장했어요.');
  }

  /* ───────────── 브랜드 자세히 설정 — 인사말 · 마지막 안내 · 로고 · 내 스타일 백업 (v2.3.34) ───────────── */
  const GREETING_EXAMPLES = [
    '만나서 반갑습니다. 오늘 읽으시는 이 글이 마음에 작은 온기가 되길 바랍니다.',
    '천천히 읽어 보세요. 서두르지 않아도 괜찮습니다.',
    '안녕하세요! 어렵게 느껴졌던 사주, 오늘은 쉽고 편하게 풀어 드릴게요.',
    '태어난 여덟 글자를 바탕으로 꼭 필요한 내용만 담았습니다.',
    '읽고 바로 쓸 수 있는 것만 골라 담았습니다. 한 가지부터 해 보세요.',
    '당신의 결은 이미 충분히 좋습니다. 이 글이 그 힘을 꺼내는 데 도움이 되길 바랍니다.',
  ];
  const CLOSING_EXAMPLES = [
    '오늘도 수고 많으셨어요. 따뜻한 하루 보내시길 바랍니다.',
    '마음에 담아 둘 문장 하나를 골라 두세요. 한 달 뒤에 다시 펼쳐 보시길 권합니다.',
    '궁금한 점이 있으면 언제든 편하게 물어보세요. 다음에 또 뵙겠습니다!',
    '이상으로 분석을 마칩니다. 궁금한 점은 편하게 문의해 주세요.',
    '오늘은 한 가지만 해 보세요. 그 하나가 한 달을 바꿉니다.',
    '당신의 속도로 충분합니다. 응원합니다!',
  ];
  function applyBrandChip(kind, i) {
    const arr = kind === 'closing' ? CLOSING_EXAMPLES : GREETING_EXAMPLES;
    const box = $(kind === 'closing' ? '#brandClosing' : '#brandGreeting');
    if (!box || !arr[i]) return;
    box.value = arr[i];
    box.focus();
  }
  function syncBrandLogoUI(b) {
    const img = $('#brandLogoPreview');
    if (img) {
      if (b && b.logo) { img.src = b.logo; img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }
    }
  }
  async function addBrandLogo(file) {
    try {
      const r = await window.Brand.readLogo(file);
      const next = window.Brand.normalize(Object.assign({}, state.settings.brand, { logo: r.data }));
      state.settings.brand = next;
      saveSettings();
      syncBrandLogoUI(next);
      const msg = $('#brandLogoMsg');
      if (msg) msg.textContent = `내 로고를 넣었어요 (${r.width}×${r.height}으로 자동 축소 · 최대 240×240). [저장]을 누르면 분석지에 들어갑니다.`;
      if (reportState.rep && !reportState.aiBusy) renderReport();
      toast('내 로고 이미지를 넣었어요.');
    } catch (e) {
      const msg = $('#brandLogoMsg');
      if (msg) msg.textContent = '⚠️ ' + (e.message || '로고를 넣지 못했어요.');
      toast(e.message || '로고를 넣지 못했어요.');
    }
  }
  function clearBrandLogo() {
    const next = window.Brand.normalize(Object.assign({}, state.settings.brand, { logo: '' }));
    state.settings.brand = next;
    saveSettings();
    syncBrandLogoUI(next);
    if (reportState.rep && !reportState.aiBusy) renderReport();
    toast('로고를 지웠어요.');
  }
  /** 내 스타일 백업에 들어가는 항목 — 상호·상담사·글꼴·표지·로고·인사말·마지막 안내문만 (고객 정보·기록·API 키 없음) */
  const STYLE_KEYS = ['name', 'counselor', 'point', 'cover', 'paper', 'ink', 'font', 'coverId', 'coverText', 'covers', 'greeting', 'closing', 'logo'];
  function styleBackupPayload() {
    const b = window.Brand.normalize(state.settings.brand);
    const out = {};
    STYLE_KEYS.forEach((k) => { out[k] = b[k]; });
    return { app: 'sajutaro', type: 'style-backup', v: 1, exportedAt: new Date().toISOString(), brand: out };
  }
  function exportBrandStyle() {
    download(new Blob([JSON.stringify(styleBackupPayload(), null, 2)], { type: 'application/json;charset=utf-8' }), `내스타일_백업_${todayStr()}.json`);
    toast('내 스타일을 JSON 파일로 백업했어요. 고객 정보는 들어가지 않아요.');
  }
  async function importBrandStyle(file) {
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const src = (data && data.brand) ? data.brand : data;
      if (!src || typeof src !== 'object') throw new Error('백업 파일을 읽지 못했어요.');
      const patch = {};
      STYLE_KEYS.forEach((k) => { if (src[k] !== undefined) patch[k] = src[k]; });
      const next = window.Brand.normalize(Object.assign({}, state.settings.brand, patch));
      state.settings.brand = next;
      state.settings.shop = next.name;
      saveSettings();
      syncBrandForm();
      if (reportState.rep && !reportState.aiBusy) renderReport();
      const msg = $('#brandStyleMsg');
      if (msg) msg.textContent = '내 스타일을 불러왔어요. 상호·상담사·글꼴·표지·로고·인사말만 바뀌고 고객 정보·기록·API 키는 그대로예요.';
      toast('내 스타일을 불러왔어요.');
    } catch (e) {
      toast('내 스타일을 불러오지 못했어요: ' + (e.message || e));
    }
  }

  /* ───────────── 분석지 만들기 ───────────── */
  function initReportView() {
    if (!$('#reportPeople')) return;
    if (!peopleIn($('#reportPeople')).length) initPeople($('#reportPeople'), reportState.who);
    renderReportTopics();
    initReportYearControl();
    renderCoverGalleries();
    syncReportScopeUI();
  }

  /* ───────────── 기준 연도 (v2.3.26 신년운세 · v2.3.28 라벨 정리 · v2.3.37 2027~2099년 고정) ───────────── */
  function initReportYearControl() {
    const sel = $('#reportYear');
    if (!sel) return;
    const cur = kstYear();
    if (!reportState.year) reportState.year = reportState.kind === 'annual' ? defaultAnnualYear() : defaultReportYear();
    const years = [];
    const startYear = Math.max(2027, cur);                      // v2.3.37 — 지난 연도(2025·2026년)는 빼고 2027년부터 2099년까지
    for (let y = startYear; y <= 2099; y++) years.push(y);
    sel.innerHTML = years.map((y) => `<option value="${y}">${y}년 ${reportGanzhiDual(reportYearGanzhi(y))}</option>`).join('');
    syncReportYearUI();
  }

  function syncReportYearUI() {
    const cur = kstYear();
    if (!reportState.year) reportState.year = reportState.kind === 'annual' ? defaultAnnualYear() : defaultReportYear();
    const sel = $('#reportYear');
    if (sel) {
      if (!Array.from(sel.options).some((o) => Number(o.value) === reportState.year)) {
        sel.insertAdjacentHTML('beforeend', `<option value="${reportState.year}">${reportState.year}년 ${reportGanzhiDual(reportYearGanzhi(reportState.year))}</option>`);
      }
      sel.value = String(reportState.year);
      sel.setAttribute('aria-label', reportState.kind === 'annual' ? '신년운세 기준 연도' : '기준 연도');
    }
    const lbl = $('#reportYearLabel');
    if (lbl) lbl.textContent = reportState.kind === 'annual' ? '신년운세 기준 연도' : '기준 연도';
    const hint = $('#reportYearHint');
    if (hint) {
      const y = reportState.year, gz = reportGanzhiDual(reportYearGanzhi(y));
      hint.textContent = reportState.kind === 'annual'
        ? `${y}년 ${gz}의 세운과 1~12월 월운, 그해에 서 있는 대운으로 「${y}년 ${gz} 신년운세 분석지」를 씁니다.`
        : `${y}년 ${gz} 기준으로 세운·월운과 향후 5년 흐름을 씁니다. 신년운세는 주제에서 [신년운세]를 고르거나 기준 연도를 다른 해로 바꾸면 됩니다.`;
    }
  }

  /** 분석지 유형을 바꾼다 — 신년운세는 2027년 이상(Math.max(2027, cur))을 기본으로 잡는다 (v2.3.28: 주제 하나가 유형을 정한다) */
  function setReportKind(kind) {
    reportState.kind = kind === 'annual' ? 'annual' : 'general';
    const cur = kstYear();
    if (reportState.kind === 'annual' && (!reportState.year || reportState.year === cur)) reportState.year = defaultAnnualYear();
    if (reportState.kind === 'general' && reportState.year !== defaultReportYear()) reportState.year = defaultReportYear();
    normalizeReportTopic();
    syncReportYearUI();
    renderBrandPreview();
    if (reportState.data && !reportState.aiBusy) applyReportKindToBuilt();
  }

  /** 기준 연도를 바꿔준다 — 기본 기준 연도(2027년)가 아닌 해를 고르면 그 해의 신년운세로 바꾼다 (v2.3.36) */
  function setReportYear(year) {
    const y = Number(year);
    if (!Number.isInteger(y) || y < 1900 || y > 2099) return;
    reportState.year = y;
    if (y !== defaultReportYear()) reportState.kind = 'annual';
    else if (reportState.kind === 'annual') reportState.kind = 'general';
    normalizeReportTopic();
    syncReportYearUI();
    renderBrandPreview();
    if (reportState.data && !reportState.aiBusy) applyReportKindToBuilt();
  }

  /** 이미 만든 분석지가 있는데 유형·연도를 바꾸면, 같은 생년월일로 다시 계산해 그린다 */
  function applyReportKindToBuilt() {
    if (!reportState.data) return;
    const inputs = reportState.data.analyses.map((a) => a.input || (a.r && a.r.input) || {});
    if (!inputs.length) return;
    const annual = reportState.kind === 'annual';
    const year = reportState.year;
    const topicSel = $('#reportTopic');
    const topic = topicSel && TOPIC_IDS.includes(topicSel.value) ? topicSel.value : (reportState.data.topic || 'comprehensive');
    let analyses;
    try { analyses = analyzePeople(inputs, annual ? { targetYear: year } : { baseYear: year }); } catch (e) { toast(e.message || '생년월일을 확인해 주세요.'); return; }
    reportState.data = Object.assign({}, reportState.data, { analyses, topic, annual, year });
    reportState.edits = {};
    reportState.touched = new Set();
    renderReport();
    saveReportRecord();
  }

  function setReportWho(who) {
    reportState.who = who === 2 ? 2 : 1;
    $$('#reportWho .seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.who) === reportState.who)));
    ensureReportPeople();
    renderBrandPreview();
  }

  function ensureReportPeople() {
    const box = $('#reportPeople');
    const cur = peopleIn(box).length;
    const want = reportState.who === 2 ? 2 : 1;
    if (cur < want) for (let i = cur; i < want; i++) box.insertAdjacentHTML('beforeend', personHTML(i, PERSON_LABELS[i]));
    while (peopleIn(box).length > want) peopleIn(box)[peopleIn(box).length - 1].remove();
    renumber(box);
  }

  function buildReportNow() {
    const got = collectPeople($('#reportPeople'));
    if (got.error) { toast(got.error); return; }
    const annual = reportState.kind === 'annual';
    const picked = Number($('#reportYear') ? $('#reportYear').value : reportState.year);
    const year = (Number.isInteger(picked) && picked >= 1900 && picked <= 2099) ? picked : reportState.year;
    let analyses;
    try { analyses = analyzePeople(got.people, annual ? { targetYear: year } : { baseYear: year }); } catch (e) { toast(e.message || '생년월일을 확인해 주세요.'); return; }
    reportState.data = {
      analyses,
      topic: $('#reportTopic').value || 'comprehensive',
      concern: $('#reportConcern').value.trim(),
      annual,
      year,
      scope: reportScope(),
      profile: profileSettings(),
    };
    reportState.aiDone = false;
    reportState.aiTexts = {};
    reportState.edits = {};            // 새로 만든 분석지는 원문에서 시작한다
    reportState.touched = new Set();
    const first = (got.people[0] && got.people[0].name) || '내담자';
    reportState.sampleName = first;
    renderReport();
    showResult('report');
    saveReportRecord();      // 만든 즉시 기록에 남긴다 (닫아도 다시 열 수 있게)
    if (window.innerWidth < 981) $('#view-report').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderReport() {
    if (!reportState.data) return;
    const brand = window.Brand.normalize(state.settings.brand);
    const rep = window.Report.buildReport(reportState.data.analyses, {
      topic: reportState.data.topic, concern: reportState.data.concern, brand,
      annual: !!reportState.data.annual, year: reportState.data.year,
      scope: reportState.data.scope || 'basic',
      profile: reportState.data.profile || profileSettings(),
    });
    reportState.rep = rep;
    $('#reportEmpty').hidden = true;
    $('#reportBody').hidden = false;
    const scopeTag = rep.topic === 'one' ? ' · 고민 한 가지' : (rep.scope === 'book' ? ' · 책처럼' : ' · 기본');
    $('#reportCount').textContent = `총 ${rep.count}쪽${scopeTag} · ${brand.name}${rep.meta.annual ? ` · ${rep.meta.year}년 ${reportGanzhiDual(rep.meta.yearGanzhi)} 신년운세` : ''}`;
    if (Object.keys(reportState.edits).length) applyReportEdits(rep);
    const box = $('#reportPages');
    box.style.cssText = '';
    window.Report.render(box, rep);
    if (reportState.editing) setReportEditing(true);   // 다시 그려도 수정 모드는 그대로
    const over = window.Report.overflowPages(box);
    if (over.length) console.warn('분석지 쪽 넘침', over);
  }

  /* 분석지(60~80쪽) → 인쇄 창 없이 진짜 .pdf 파일로 바로 내려받는다 (v2.3.29)
     쪽(.rpt-page)마다 html2canvas 로 잡아 A4 한 장씩 jsPDF 에 담는다. 진행률은 화면 가운데에 크게. */
  async function saveReportPDF() {
    if (!reportState.rep) { toast('먼저 분석지를 만들어 주세요.'); return; }
    if (pdfBusy) return;
    const btn = $('#reportPrint');
    const oldLabel = btn ? btn.textContent : '';
    pdfBusy = true;
    try {
      syncReportEdits();               // 고친 본문을 먼저 모델에 올린다
      window.Report.fit($('#reportPages'));
      markReportOverflow();
      const pages = $$('#reportPages .rpt-page');
      if (!pages.length) throw new Error('저장할 쪽이 없어요.');
      const who = (reportState.data.analyses[0] && reportState.data.analyses[0].name) || '내담자';
      const year = reportState.data.year || kstYear();
      const filename = `분석지_${pdfSafeName(who)}_${year}.pdf`;
      if (btn) { btn.disabled = true; btn.textContent = '📄 PDF 저장 중…'; }
      document.body.classList.add('rpt-pdf-capturing');
      pdfProgress(true, `📄 PDF 저장 중… 1/${pages.length}쪽`, 0);
      await ensurePdfLibs();
      await waitFontsReady();
      await pdfSleep(80);
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      for (let i = 0; i < pages.length; i++) {
        pdfProgress(true, `📄 PDF 저장 중… ${i + 1}/${pages.length}쪽`, i / pages.length);
        await pdfSleep(0);
        const canvas = await pdfCapture(pages[i], 1.5);
        const img = canvas.toDataURL('image/jpeg', 0.9);
        if (i > 0) pdf.addPage([210, 297], 'portrait');
        pdf.addImage(img, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
        canvas.width = 0; canvas.height = 0;   // 메모리 바로 비우기
      }
      pdfProgress(true, `📄 PDF 저장 중… ${pages.length}/${pages.length}쪽 · 파일을 만드는 중`, 1);
      await pdfSleep(30);
      pdf.save(filename);
      toast(`📄 ${filename} 을(를) 저장했어요 (${pages.length}쪽). 다운로드 폴더를 확인해 주세요.`);
    } catch (e) {
      console.error(e);
      toast('PDF를 만들지 못했어요: ' + (e.message || e));
    } finally {
      document.body.classList.remove('rpt-pdf-capturing');
      pdfProgress(false);
      if (btn) { btn.disabled = false; btn.textContent = oldLabel || '📄 PDF 파일 저장'; }
      pdfBusy = false;
    }
  }

  function saveReportHTML() {
    if (!reportState.rep) { toast('먼저 분석지를 만들어 주세요.'); return; }
    syncReportEdits();
    window.Report.fit($('#reportPages'));
    markReportOverflow();
    const brand = window.Brand.normalize(state.settings.brand);
    const html = window.Report.exportHTML(reportState.rep, brand);
    const name = (reportState.data.analyses[0].name || '내담자').replace(/[\\/:*?"<>|]/g, '') || '내담자';
    download(new Blob([html], { type: 'text/html;charset=utf-8' }), `${brand.name}_${name}_분석지_${todayStr()}.html`);
    toast('분석지 HTML 파일을 내려받았어요. 브라우저로 열어 인쇄하면 PDF가 됩니다.');
  }

  /* ───────────── 분석지 본문 직접 수정 (v2.3.15) ─────────────
     · [✏️ 본문 수정] 을 누르면 문단·소제목·콜아웃 글이 contentEditable 로 열린다
     · 원국표·대운표(table)·도움/오행 SVG·AI 해석 칸은 건드리지 않는다 (표와 그림이 깨지지 않게)
     · 고친 쪽은 reportState.edits 에 남겨 인쇄·HTML 저장·기록 저장에 그대로 쓴다 */
  const RPT_EDIT_SEL = 'p, h2, h3, h4, .rpt-box-t';
  const RPT_EDIT_LOCK = 'table, svg, .rpt-ai-slot, .rpt-cover, .rpt-head, .rpt-foot, .rpt-toc';
  let reportEditTimer = null;

  /** 고칠 수 있는 글상자만 — 표·그래프·표지·머리글·바닥글·AI 칸은 잠근다 */
  function reportEditTargets() {
    const box = $('#reportPages');
    if (!box) return [];
    return $$(RPT_EDIT_SEL, box).filter((n) => !n.closest(RPT_EDIT_LOCK));
  }

  function reportPageNoOf(node) {
    const pg = node && node.closest ? node.closest('.rpt-page') : null;
    if (!pg || pg.classList.contains('rpt-cover')) return 0;
    return Number(pg.dataset.page) || 0;
  }

  /** 수정 모드 켜기/끄기 */
  function setReportEditing(on) {
    if (!reportState.rep) on = false;
    reportState.editing = !!on;
    const btn = $('#reportEdit');
    const bar = $('#reportEditBar');
    if (btn) {
      btn.setAttribute('aria-pressed', String(reportState.editing));
      btn.classList.toggle('on', reportState.editing);
      btn.textContent = reportState.editing ? '✅ 수정 중 (누르면 완료)' : '✏️ 본문 수정';
    }
    if (bar) bar.hidden = !reportState.editing;
    const box = $('#reportPages');
    if (!box) return;
    box.classList.toggle('rpt-editing', reportState.editing);
    reportEditTargets().forEach((n) => {
      if (reportState.editing) {
        n.setAttribute('contenteditable', 'true');
        n.setAttribute('spellcheck', 'false');
        n.classList.add('rpt-editable');
      } else {
        n.removeAttribute('contenteditable');
        n.removeAttribute('spellcheck');
        n.classList.remove('rpt-editable');
      }
    });
    if (reportState.editing) {
      window.Report.fit(box);        // 수정 모드에서 쪽을 크게 보여 주면 넘침이 달라진다 — 다시 맞춘다
      markReportOverflow();
      if (window.innerWidth < 981 && $('#reportEditBar')) $('#reportEditBar').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      syncReportEdits();
      window.Report.fit(box);
      markReportOverflow();
      if (reportState.touched.size) {
        saveReportRecord();            // 고친 본문을 기록에도 남긴다 (조용히)
        toast('수정한 본문을 분석지에 담았어요. 인쇄·PDF 저장하면 고친 그대로 나갑니다.');
      }
    }
  }

  /** 화면의 .rpt-body 를 저장용 HTML 로 — 수정 표시(속성·클래스)와 AI 칸은 걷어낸다 */
  function cleanReportBody(node) {
    const clone = node.cloneNode(true);
    $$('.rpt-ai-slot', clone).forEach((s) => s.remove());
    $$('[contenteditable], .rpt-editable', clone).forEach((n) => {
      n.removeAttribute('contenteditable');
      n.removeAttribute('spellcheck');
      n.classList.remove('rpt-editable');
      if (!n.getAttribute('class')) n.removeAttribute('class');
    });
    return clone.innerHTML;
  }

  /** 화면에서 고친 본문을 분석지 모델(report.pages[].body)로 옮긴다 */
  function syncReportEdits() {
    const rep = reportState.rep;
    const box = $('#reportPages');
    if (!rep || !box || !reportState.touched.size) return 0;
    let n = 0;
    $$('.rpt-page:not(.rpt-cover)', box).forEach((pgEl) => {
      const no = Number(pgEl.dataset.page) || 0;
      const pg = rep.pages[no - 1];
      const body = $('.rpt-body', pgEl);
      if (!no || !pg || pg.kind === 'cover' || !body || !reportState.touched.has(no)) return;
      const html = cleanReportBody(body);
      pg.body = html;
      reportState.edits[no] = html;
      n++;
    });
    return n;
  }

  /** 기록에서 되살린 수정본을 새로 만든 분석지에 다시 얹는다 */
  function applyReportEdits(rep) {
    let n = 0;
    Object.keys(reportState.edits || {}).forEach((k) => {
      const pg = rep.pages[Number(k) - 1];
      if (!pg || pg.kind === 'cover') return;
      pg.body = reportState.edits[k];
      n++;
    });
    return n;
  }

  /** 글이 한 쪽을 넘친 쪽을 표시하고 안내 줄에 수를 적는다 */
  function markReportOverflow() {
    const box = $('#reportPages');
    if (!box) return 0;
    const pages = $$('.rpt-page', box);
    const over = window.Report.overflowPages(box)
      .map((o) => o.no)
      .filter((no) => pages[no - 1] && !pages[no - 1].classList.contains('rpt-cover'));
    pages.forEach((el, i) => el.classList.toggle('rpt-over', over.includes(i + 1)));
    const warn = $('#reportEditWarn');
    if (warn) {
      warn.hidden = !over.length;
      warn.textContent = over.length ? `⚠ ${over.length}쪽이 넘쳐요 — 문장을 조금 줄여 주세요` : '';
    }
    return over.length;
  }

  /** 고친 뒤 살짝 기다렸다가 쪽 맞춤·넘침 표시를 다시 한다 (타이핑할 때마다 무거워지지 않게) */
  function scheduleReportRefit() {
    clearTimeout(reportEditTimer);
    reportEditTimer = setTimeout(() => {
      if (!reportState.editing) return;
      syncReportEdits();
      window.Report.fit($('#reportPages'));
      markReportOverflow();
    }, 280);
  }

  function onReportEditInput(e) {
    if (!reportState.editing) return;
    const no = reportPageNoOf(e.target);
    if (!no) return;
    reportState.touched.add(no);
    scheduleReportRefit();
  }

  /** 붙여넣기는 글자만 — 다른 사이트 서식이 분석지 디자인을 덮지 않게 */
  function onReportEditPaste(e) {
    if (!reportState.editing) return;
    const t = e.target;
    if (!t || !t.getAttribute || t.getAttribute('contenteditable') !== 'true') return;
    const data = e.clipboardData || window.clipboardData;
    const text = data ? data.getData('text/plain') : '';
    e.preventDefault();
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    const no = reportPageNoOf(t);
    if (no) reportState.touched.add(no);
    syncReportEdits();
    scheduleReportRefit();
  }

  /** 수정을 처음 상태로 되돌린다 (기록에 남은 수정본은 그대로 둔다) */
  function revertReportEdits() {
    reportState.edits = {};
    reportState.touched = new Set();
    const wasEditing = reportState.editing;
    renderReport();
    if (wasEditing) setReportEditing(true);
    saveReportRecord();
    toast('수정한 본문을 처음 분석지로 되돌렸어요.');
  }

  const REPORT_AI_CHAPTERS = [
    { key: 'personality', label: '성격과 기질', page: '성격과 기질 — 겉의 나, 속의 나' },
    { key: 'money', label: '재물과 사업', page: '재물과 사업 — 돈이 들어오는 길' },
    { key: 'work', label: '직업과 적성', page: '직업과 적성 — 잘하는 일, 오래 하는 일' },
    { key: 'love', label: '애정과 결혼', page: '애정과 결혼 — 가까운 사람에게 다정한가' },
    { key: 'health', label: '건강과 생활', page: '건강과 생활 — 몸이 보내는 신호' },
    { key: 'people', label: '대인관계', page: '대인관계 — 누가 나를 돕고 누가 나를 지치게 하는가' },
  ];

  /* ───────────── 분석지 기록 (명식·주제·AI 해석까지) ───────────── */
  /** 기록 지문 — 같은 명식·주제·고민·유형·분량이면 같은 기록으로 보고 새로 고친다 */
  function reportFingerprint(people, topic, concern, annual, year, scope) {
    const key = (x) => [x.name, x.year, x.month, x.day, x.hour, x.minute, x.gender, x.calendar, x.hourUnknown ? '?' : '', x.leap ? 'l' : ''].join('.');
    return [people.map(key).join('|'), topic, String(concern || '').trim(), annual ? `annual-${year}` : `general-${year}`, scope === 'book' ? 'book' : 'basic'].join('::');
  }

  /** 지금 분석지를 기록에 남긴다 — 같은 명식·주제·고민이면 그 기록만 새로 고친다 */
  function saveReportRecord(opts) {
    if (!reportState.data || !reportState.rep) return null;
    syncReportEdits();                 // 손으로 고친 본문도 기록에 함께 담는다
    const analyses = reportState.data.analyses || [];
    const people = analyses.map((a) => a.input || (a.r && a.r.input) || {});
    if (!people.length) return null;
    const topic = reportState.data.topic || 'comprehensive';
    const t = topicMeta(topic);
    const annual = !!reportState.data.annual;
    const baseYear = reportState.data.year || analyses[0].year || kstYear();
    const kindName = annual ? `${baseYear}년 신년운세` : t.name;
    const ai = {};
    for (const ch of REPORT_AI_CHAPTERS) {
      const text = reportState.aiTexts[ch.key];
      if (text) ai[ch.key] = { label: ch.label, text };
    }
    const aiCount = Object.keys(ai).length;
    const names = people.map((p) => p.name || '내담자').join(' · ');
    const payload = {
      mode: 'report',
      fp: reportFingerprint(people, topic, reportState.data.concern, annual, baseYear, reportState.data.scope), 
      topic,
      topicName: t.name,
      annual,
      year: baseYear,
      scope: reportState.data.scope === 'book' ? 'book' : 'basic',
      profile: reportState.data.profile || profileSettings(),
      subTopic: reportState.rep.subTopic || null,
      who: people.length > 1 ? 2 : 1,
      people,
      concern: reportState.data.concern || '',
      pillars: analyses.map((a) => `${a.name || '내담자'} ${window.Report.pillarsLine(a)}`).join(' / '),
      count: reportState.rep.count,
      ai,
      aiCount,
      edits: Object.keys(reportState.edits).length ? Object.assign({}, reportState.edits) : undefined,
      editCount: Object.keys(reportState.edits).length,
      summary: `${names} · ${kindName} 분석지 · ${reportState.rep.count}쪽${aiCount ? ` · AI 해석 ${aiCount}장` : ''}${Object.keys(reportState.edits).length ? ` · 손본 본문 ${Object.keys(reportState.edits).length}쪽` : ''}`,
    };
    const rec = upsertRecord(payload);
    state.reportRecordId = rec ? rec.id : null;
    if (rec) markSaved('report', lastRecordSaveOk);
    if (opts && opts.toast && lastRecordSaveOk) toast(`분석지를 기록에 저장했어요 — ${payload.summary}`);
    return rec;
  }

  /** 기록에서 연 분석지에 AI 해석을 그대로 다시 붙인다 (API를 부르지 않는다) */
  function restoreReportAI(texts) {
    const box = $('#reportPages');
    if (!box) return 0;
    let n = 0;
    for (const ch of REPORT_AI_CHAPTERS) {
      const text = texts && texts[ch.key];
      if (!text) continue;
      const slot = $(`.rpt-ai-slot[data-ai="${ch.key}"]`, box);
      if (!slot) continue;
      slot.innerHTML = `<div class="rpt-ai-t">✍️ AI가 더한 해석 — ${esc(ch.label)}</div>` + renderMD(text);
      n++;
    }
    if (n) window.Report.fit(box);
    return n;
  }


  async function deepenReport() {
    if (!reportState.rep) { toast('먼저 분석지를 만들어 주세요.'); return; }
    if (reportState.aiBusy) { toast('지금 AI가 쓰고 있어요. 조금 기다려 주세요.'); return; }
    if (!hasKey()) {
      toast('AI로 깊이 쓰려면 설정에서 API 키를 먼저 넣어 주세요.');
      openSettings();
      return;
    }
    const brand = window.Brand.normalize(state.settings.brand);
    const a = reportState.data.analyses[0];
    const brief = window.Saju.buildBrief([a], 'personal');
    const progress = $('#reportAIProgress');
    reportState.aiBusy = true;
    $('#reportAI').disabled = true;
    let done = 0, failed = 0;
    try {
      for (const ch of REPORT_AI_CHAPTERS) {
        progress.textContent = `✨ AI 해석 ${done + 1}/${REPORT_AI_CHAPTERS.length} — ${ch.label} 쓰는 중…`;
        const slot = $(`.rpt-ai-slot[data-ai="${ch.key}"]`);
        const ctl = new AbortController();
        state.stream = ctl;
        let live = '';
        try {
          const { system, user } = window.Prompts.reportChapter({
            brand, chapter: ch.label, brief, concern: reportState.data.concern,
          });
          live = await streamAnswer({
            system, user, maxTokens: 8192, signal: ctl.signal,
            onDelta: (piece, all) => {
              if (slot) slot.innerHTML = `<div class="rpt-ai-t">✍️ AI가 더한 해석 — ${esc(ch.label)}</div>` + renderMD(all) + '<span class="caret"></span>';
            },
          });
          if (slot) slot.innerHTML = `<div class="rpt-ai-t">✍️ AI가 더한 해석 — ${esc(ch.label)}</div>` + renderMD(live);
          reportState.aiTexts[ch.key] = live;
          window.Report.fit($('#reportPages'));
          done++;
        } catch (e) {
          failed++;
          if (slot) slot.innerHTML = `<div class="rpt-ai-t">✍️ AI 해석</div><p class="rpt-dim">이 장은 AI 해석을 넣지 못했어요 (${esc(e.message || '연결 실패')}). 기본 해석만으로 충분합니다.</p>`;
        } finally {
          state.stream = null;
        }
      }
      reportState.aiDone = true;
      progress.textContent = `✨ AI 해석 ${done}/${REPORT_AI_CHAPTERS.length}장을 더했어요${failed ? ` (${failed}장 실패)` : ''} · 총 ${reportState.rep.count}쪽`;
      saveReportRecord();    // AI 깊은 풀이가 끝나면 통째로 기록에 남긴다 (다시 쓰면 API 요금이 또 나간다)
      toast('AI 해석을 분석지에 더했어요. 기록에도 저장했어요.');
    } finally {
      reportState.aiBusy = false;
      $('#reportAI').disabled = false;
    }
  }

  /* 분석지 → AI 상담 채팅으로 그대로 이어가기 */
  function reportToChat() {
    if (!reportState.data) { toast('먼저 분석지를 만들어 주세요.'); return; }
    const people = reportState.data.analyses.map((x) => x.input);
    setMode('saju');
    $('#sajuKind').value = 'counsel';
    syncSajuKindUI();
    initPeople($('#sajuPeople'), people.length);
    peopleIn($('#sajuPeople')).forEach((n, i) => fillPerson(n, people[i]));
    $('#sajuConcern').value = reportState.data.concern || '';
    toast('방금 만든 사주로 상담을 이어갑니다.');
    runSaju();
  }


  /* ────────────────────────── 홍보 글 (스레드·인스타·블로그) ────────────────────────── */
  const promoState = { count: 3, tone: 'banmal', list: [], busy: false };

  function initPromoView() {
    if (!$('#promoExamples')) return;
    $('#promoExamples').innerHTML = window.Promo.PRESETS.map((p) =>
      `<button type="button" class="promo-example" data-preset="${esc(p.id)}">${esc(p.label)}</button>`).join('');
    renderPromoPresets();
    syncPromoChannel();
  }

  /* 채널을 바꾸면 그 채널에 어울리는 말투로 맞춰 둔다 (사용자가 다시 바꿀 수 있다) */
  function syncPromoChannel() {
    const ch = window.Promo.channelOf($('#promoChannel').value);
    const hint = $('#promoChannelHint');
    if (hint) hint.textContent = ch.guide;
    const toneHint = $('#promoToneHint');
    if (toneHint) toneHint.textContent = ch.toneHint || '';
    setPromoTone(window.Promo.defaultTone(ch.id));
  }

  function setPromoTone(tone) {
    promoState.tone = window.Promo.resolveTone(tone, $('#promoChannel').value);
    $$('#promoTone .seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tone === promoState.tone)));
  }

  function setPromoCount(n) {
    promoState.count = Math.max(1, Math.min(5, Number(n) || 3));
    $$('#promoCount .seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.count) === promoState.count)));
  }

  function savedPrompts() { return store.get(K.promoPrompts, []); }

  function renderPromoPresets() {
    const sel = $('#promoPresetList');
    if (!sel) return;
    const list = savedPrompts();
    sel.innerHTML = list.length
      ? list.map((p) => `<option value="${esc(p.id)}">${esc((p.text || '').replace(/\s+/g, ' ').slice(0, 30))}</option>`).join('')
      : '<option value="">저장한 프롬프트 없음</option>';
    const msg = $('#promoPresetMsg');
    if (msg) msg.textContent = list.length ? `저장한 프롬프트 ${list.length}개 · 이 기기에만 남아요.` : '저장한 프롬프트는 이 기기에만 남아요.';
  }

  function savePromoPrompt() {
    const text = ($('#promoPrompt').value || '').trim();
    if (!text) { toast('저장할 프롬프트를 먼저 적어 주세요.'); return; }
    const list = savedPrompts().filter((p) => p.text !== text);
    list.unshift({ id: uid(), text, at: new Date().toISOString() });
    if (!store.set(K.promoPrompts, list.slice(0, 30))) { toast('저장 공간이 부족해요. 오래된 프롬프트를 지워 주세요.'); return; }
    renderPromoPresets();
    toast('프롬프트를 저장했어요.');
  }

  function loadPromoPrompt() {
    const id = $('#promoPresetList').value;
    const hit = savedPrompts().find((p) => p.id === id);
    if (!hit) { toast('불러올 프롬프트를 골라 주세요.'); return; }
    $('#promoPrompt').value = hit.text;
    toast('프롬프트를 불러왔어요.');
  }

  function deletePromoPrompt() {
    const id = $('#promoPresetList').value;
    if (!id) { toast('지울 프롬프트를 골라 주세요.'); return; }
    if (!confirm('이 프롬프트를 지울까요?')) return;
    store.set(K.promoPrompts, savedPrompts().filter((p) => p.id !== id));
    renderPromoPresets();
    toast('프롬프트를 지웠어요.');
  }

  function promoCard(item, i) {
    return `<article class="promo-card" data-i="${i}">
      <div class="pc-head">
        <b>${esc(item.title || `${i + 1}안`)}</b>
        <span class="pc-tools">
          <button type="button" class="btn ghost small" data-copy="${i}">📋 복사</button>
        </span>
      </div>
      <pre class="pc-text">${esc(item.text || '')}</pre>
    </article>`;
  }

  function renderPromoCards(items, note) {
    promoState.list = items;
    $('#promoEmpty').hidden = true;
    $('#promoBody').hidden = false;
    $('#promoTitle').textContent = `홍보 글 ${items.length}안`;
    $('#promoNote').textContent = note || '';
    $('#promoResults').innerHTML = items.map(promoCard).join('');
    showResult('promo');
    if (window.innerWidth < 981) $('#view-promo').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function generatePromo() {
    if (promoState.busy) { toast('지금 쓰고 있어요. 조금 기다려 주세요.'); return; }
    const prompt = ($('#promoPrompt').value || '').trim();
    if (!prompt) { toast('어떤 글인지 먼저 적어 주세요.'); $('#promoPrompt').focus(); return; }
    const count = promoState.count;
    const channelId = $('#promoChannel').value;
    const link = ($('#promoLink').value || '').trim();
    const brand = window.Brand.normalize(state.settings.brand);
    const ch = window.Promo.channelOf(channelId);
    const tone = window.Promo.resolveTone(promoState.tone, channelId);
    const toneLabel = window.Promo.toneName(tone);

    if (!hasKey()) {
      const items = window.Promo.demo({ brand, prompt, channelId, count, link, tone });
      renderPromoCards(items, `데모 문구예요(${toneLabel}). 설정에서 AI 키를 넣으면 내 프롬프트에 맞춰 새로 씁니다. (${ch.name} · ${toneLabel})`);
      savePromoRecord();       // 쓴 글이든 데모든 복사할 본문이면 기록에 남긴다
      return;
    }

    promoState.busy = true;
    $('#promoGo').disabled = true;
    const items = window.Promo.ANGLES.slice(0, count).map((a) => ({ title: `${a.name} · ${a.style}`, text: '' }));
    renderPromoCards(items, `${ch.name} · ${toneLabel} · ${items.length}안을 쓰고 있어요…`);
    let okCount = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        const angle = window.Promo.ANGLES[i].id;
        const card = $(`#promoResults .promo-card[data-i="${i}"] .pc-text`);
        if (card) card.textContent = '쓰고 있어요…';
        $('#promoNote').textContent = `${ch.name} · ${toneLabel} · ${i + 1}/${items.length}안 쓰는 중…`;
        const ctl = new AbortController();
        state.stream = ctl;
        try {
          const text = await streamAnswer({
            system: window.Promo.system(brand, channelId, tone),
            user: window.Promo.user({ prompt, channelId, angle, link, brand, tone }),
            maxTokens: 8192, signal: ctl.signal,
            onDelta: (piece, all) => { if (card) card.textContent = all; },
          });
          items[i].text = String(text).trim();
          if (card) card.textContent = items[i].text;
          okCount++;
        } catch (e) {
          items[i].text = `(이 안은 쓰지 못했어요: ${e.message || '연결 실패'})`;
          if (card) card.textContent = items[i].text;
        } finally {
          state.stream = null;
        }
        promoState.list = items;
      }
      $('#promoNote').textContent = `${ch.name} · ${toneLabel} · ${okCount}/${items.length}안을 썼어요. 마음에 드는 안을 복사해 쓰세요.`;
      savePromoRecord();       // 만든 글은 기록에 남긴다 (나중에 다시 열어 바로 복사)
      toast('홍보 글을 만들었어요. 기록에도 저장했어요.');
    } finally {
      promoState.busy = false;
      $('#promoGo').disabled = false;
    }
  }

  function copyPromoAll() {
    const text = promoState.list.filter((x) => x.text).map((x, i) => `[${x.title || `${i + 1}안`}]\n${x.text}`).join('\n\n———\n\n');
    if (!text) { toast('복사할 글이 없어요.'); return; }
    copyText(text, '홍보 글 전체를 복사했어요.');
  }

  /* ───────────── 홍보 글 기록 (채널·주제·말투·본문) ───────────── */
  function promoFingerprint(p) {
    return [p.channel, p.tone, String(p.prompt || '').trim(), String(p.link || '').trim(),
      (p.items || []).map((x) => `${x.title || ''}~${x.text || ''}`).join('|')].join('::');
  }

  function savePromoRecord(opts) {
    const items = (promoState.list || []).filter((x) => x && x.text);
    if (!items.length) return null;
    const channelId = $('#promoChannel') ? $('#promoChannel').value : 'thread';
    const ch = window.Promo.channelOf(channelId);
    const tone = window.Promo.resolveTone(promoState.tone, channelId);
    const prompt = ($('#promoPrompt') ? $('#promoPrompt').value : '').trim();
    const link = ($('#promoLink') ? $('#promoLink').value : '').trim();
    const payload = {
      mode: 'promo',
      fp: promoFingerprint({ channel: ch.id, tone, prompt, link, items }),
      channel: ch.id,
      channelName: ch.name,
      tone,
      toneName: window.Promo.toneName(tone),
      prompt,
      link,
      items: items.map((x) => ({ title: x.title || '', text: x.text, demo: !!x.demo })),
      summary: `${ch.short} · ${window.Promo.toneName(tone)} · ${items.length}안`,
    };
    const rec = upsertRecord(payload);
    state.promoRecordId = rec ? rec.id : null;
    if (opts && opts.toast && lastRecordSaveOk) toast(`홍보 글을 기록에 저장했어요 — ${payload.summary}`);
    return rec;
  }

  /* ────────────────────────── 랜딩페이지 (고객 접수용 1장) ────────────────────────── */
  const landingState = { spec: null, device: 'phone', saveTimer: null, paintTimer: null, quotaWarned: false };

  function landingBrand() { return window.Brand.normalize(state.settings.brand); }

  function landingSpec() {
    if (!landingState.spec) {
      const stored = store.get(K.landing, null);
      landingState.spec = window.Landing.normalize(stored || {}, landingBrand());
    }
    return landingState.spec;
  }

  function saveLandingSpec() {
    if (!store.set(K.landing, landingState.spec) && !landingState.quotaWarned) {
      landingState.quotaWarned = true;
      toast('저장 공간이 부족해요. 대표 사진을 지우거나 후기·상품 글을 짧게 줄여 주세요.', 5200);
    }
  }

  /** 입력이 끝나기를 조금 기다렸다가 저장·미리보기 (글자마다 다시 그리지 않는다) */
  function onLandingChange() {
    clearTimeout(landingState.saveTimer);
    landingState.saveTimer = setTimeout(saveLandingSpec, 500);
    clearTimeout(landingState.paintTimer);
    landingState.paintTimer = setTimeout(paintLandingPreview, 160);
  }

  function initLandingView() {
    if (!$('#landingHeadline')) return;
    landingSpec();
    syncLandingForm();
    paintLandingPreview();
  }

  function syncLandingForm() {
    const s = landingSpec();
    $('#landingHeadline').value = s.headline;
    $('#landingSub').value = s.sub;
    $('#landingAccount').value = s.account;
    $('#landingLink').value = s.link;
    $('#landingShowNav').checked = s.showNav;
    $('#landingShowStrengths').checked = s.showStrengths;
    $('#landingShowReviews').checked = s.showReviews;
    $('#landingNavWrap').hidden = !s.showNav;
    $('#landingStrengthsWrap').hidden = !s.showStrengths;
    $('#landingReviewsWrap').hidden = !s.showReviews;
    renderLandingHeroes();
    renderLandingFonts();
    renderLandingProducts();
    renderLandingNav();
    renderLandingStrengths();
    renderLandingReviews();
    syncLandingContact();
  }

  function renderLandingHeroes() {
    const s = landingSpec();
    const box = $('#landingHeroes');
    if (!box) return;
    const items = window.Landing.HEROES.map((h) => `<div class="lp-hero" role="button" tabindex="0" data-hero="${esc(h.id)}"
        aria-pressed="${!s.heroImg && s.heroId === h.id}" title="${esc(h.name)}">
        <span class="lh-bg" style="background-image:url('${h.src}'),${h.bg}"></span><span class="lh-name">${esc(h.name)}</span>
      </div>`);
    if (s.heroImg) {
      items.push(`<div class="lp-hero" role="button" tabindex="0" data-hero="mine" aria-pressed="true" title="내 사진">
        <span class="lh-bg" style="background-image:url('${s.heroImg}')"></span><span class="lh-name">내 사진</span>
        <button type="button" class="lh-del" data-hero-del="1" title="내 사진 지우기" aria-label="내 사진 지우기">✕</button>
      </div>`);
    }
    box.innerHTML = items.join('');
    const msg = $('#landingHeroMsg');
    if (msg) {
      msg.textContent = s.heroImg
        ? '내 사진을 대표 이미지로 쓰고 있어요. 내보내는 파일 안에도 함께 들어갑니다. (이 기기에만 저장)'
        : '그림을 눌러 고르세요. 내보내는 파일 안에 그림이 함께 들어갑니다.';
    }
  }

  function renderLandingFonts() {
    const s = landingSpec();
    const box = $('#landingFonts');
    if (!box) return;
    const cur = window.Landing.fontOf(s.fontId);
    box.innerHTML = window.Landing.FONTS.map((f) => `<button type="button" class="lp-font" role="radio"
        data-font="${esc(f.id)}" aria-checked="${f.id === cur.id}" title="${esc(f.name)} · ${esc(f.tag)}">
        <b style="font-family:${f.stack}">${esc(f.name)}</b><span>${esc(f.tag)}</span>
      </button>`).join('');
    const sample = $('#landingFontSample');
    if (sample) {
      sample.style.fontFamily = cur.stack;
      sample.textContent = s.headline || window.Landing.DEFAULTS.headline;
    }
  }

  function renderLandingProducts() {
    const s = landingSpec();
    const box = $('#landingProducts');
    if (!box) return;
    box.innerHTML = s.products.map((p, i) => `<div class="lp-prod" data-i="${i}">
        <div class="lp-prod-head"><b>상품 ${i + 1}</b><span class="lp-price-preview">${esc(window.Landing.fmtPrice(p.price))}</span></div>
        <input class="lp-pname" data-k="name" type="text" maxlength="30" value="${esc(p.name)}" placeholder="상품 이름" aria-label="상품 ${i + 1} 이름" />
        <textarea class="lp-pdesc" data-k="desc" rows="2" maxlength="90" placeholder="설명" aria-label="상품 ${i + 1} 설명">${esc(p.desc)}</textarea>
        <input class="lp-pprice" data-k="price" type="text" inputmode="numeric" value="${p.price ? p.price : ''}" placeholder="가격 (숫자만, 예: 39000)" aria-label="상품 ${i + 1} 가격" />
      </div>`).join('');
    const add = $('#landingAddProduct');
    const del = $('#landingDelProduct');
    if (add) add.disabled = s.products.length >= window.Landing.MAX_PRODUCTS;
    if (del) del.disabled = s.products.length <= window.Landing.MIN_PRODUCTS;
    const msg = $('#landingProductMsg');
    if (msg) {
      msg.textContent = s.products.length >= window.Landing.MAX_PRODUCTS
        ? '상품 3개까지 넣을 수 있어요. 지금은 가득 찼어요.'
        : '상품은 2~3개까지 넣을 수 있어요.';
    }
  }

  function renderLandingStrengths() {
    const s = landingSpec();
    const box = $('#landingStrengths');
    if (!box) return;
    box.innerHTML = s.strengths.map((x, i) => `<div class="lp-line" data-i="${i}">
        <input class="lp-st" data-k="title" type="text" maxlength="20" value="${esc(x.title)}" placeholder="강점 ${i + 1} 제목" aria-label="강점 ${i + 1} 제목" />
        <input class="lp-sd" data-k="desc" type="text" maxlength="70" value="${esc(x.desc)}" placeholder="한 줄 설명" aria-label="강점 ${i + 1} 설명" />
      </div>`).join('');
  }

  function renderLandingReviews() {
    const s = landingSpec();
    const box = $('#landingReviews');
    if (!box) return;
    box.innerHTML = s.reviews.map((x, i) => `<div class="lp-line lp-rev" data-i="${i}">
        <input class="lp-rw" data-k="who" type="text" maxlength="26" value="${esc(x.who)}" placeholder="예) 30대 여성 · 재물운 상담" aria-label="후기 ${i + 1} 쓴 사람" />
        <textarea class="lp-rt" data-k="text" rows="2" maxlength="160" placeholder="실제로 받은 후기를 적어 주세요" aria-label="후기 ${i + 1} 내용">${esc(x.text)}</textarea>
      </div>`).join('');
  }

  function renderLandingNav() {
    const s = landingSpec();
    const box = $('#landingNavItems');
    if (!box) return;
    box.innerHTML = s.navItems.map((x, i) => `<div class="lp-line lp-navrow" data-i="${i}">
        <input class="lp-nvn" data-k="name" type="text" maxlength="20" value="${esc(x.name)}" placeholder="메뉴 이름 (예: 상담 후기)" aria-label="메뉴 ${i + 1} 이름" />
        <input class="lp-nvl" data-k="link" type="text" maxlength="300" value="${esc(x.link)}" placeholder="연결 주소 (예: #reviews 또는 https://...)" spellcheck="false" aria-label="메뉴 ${i + 1} 연결 주소" />
      </div>`).join('');
    const add = $('#landingAddNav');
    const del = $('#landingDelNav');
    const msg = $('#landingNavMsg');
    if (add) add.disabled = s.navItems.length >= window.Landing.MAX_NAV;
    if (del) del.disabled = s.navItems.length <= window.Landing.MIN_NAV;
    if (msg) {
      msg.textContent = s.navItems.length >= window.Landing.MAX_NAV
        ? '메뉴 5개까지 넣을 수 있어요. 지금은 가득 찼어요.'
        : '메뉴는 1~5개까지 넣을 수 있어요.';
    }
  }

  function syncLandingContact() {
    const s = landingSpec();
    const c = window.Landing.contactOf(s.contact);
    $$('#landingContact .seg-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.contact === s.contact)));
    const label = $('#landingLinkLabel');
    const input = $('#landingLink');
    const hint = $('#landingLinkHint');
    if (label) label.textContent = c.name + ' 주소';
    if (input) input.placeholder = c.placeholder;
    if (hint) hint.textContent = c.hint + ' 버튼 글자는 「' + c.cta + '」로 나갑니다.';
  }

  function setLandingContact(id) {
    landingSpec().contact = window.Landing.contactOf(id).id;
    syncLandingContact();
    onLandingChange();
  }

  function setLandingFont(id) {
    landingSpec().fontId = window.Landing.fontOf(id).id;
    renderLandingFonts();
    onLandingChange();
  }

  function setLandingHero(id) {
    const s = landingSpec();
    if (id === 'mine') { if (!s.heroImg) return; }
    else { s.heroId = window.Landing.heroOf(id).id; s.heroImg = ''; }
    renderLandingHeroes();
    onLandingChange();
  }

  function clearLandingHero() {
    const s = landingSpec();
    if (!s.heroImg) { toast('이미 기본 이미지를 쓰고 있어요.'); return; }
    s.heroImg = '';
    renderLandingHeroes();
    onLandingChange();
    toast('내 사진을 뺐어요. 기본 이미지로 돌아갑니다.');
  }

  async function addLandingHero(file) {
    const msg = $('#landingHeroMsg');
    try {
      const data = await window.Landing.readImage(file);
      const s = landingSpec();
      const prev = s.heroImg;
      s.heroImg = data;
      if (!store.set(K.landing, s)) {
        s.heroImg = prev;
        throw new Error('저장 공간이 부족해요. 다른 사진으로 하거나 후기·상품 글을 줄여 보세요.');
      }
      renderLandingHeroes();
      paintLandingPreview();
      toast('대표 사진을 넣었어요.');
    } catch (e) {
      if (msg) msg.textContent = '⚠️ ' + (e.message || '사진을 넣지 못했어요.');
      toast(e.message || '사진을 넣지 못했어요.');
    }
  }

  function landingHTMLNow(opts) {
    return window.Landing.buildHTML(landingSpec(), landingBrand(), opts);
  }

  /** 대표 그림을 파일 안에 넣을 수 있는 data: 주소로 (미리보기·내보내기·새 창이 같은 그림을 쓴다) */
  function landingHeroAssets() {
    const s = landingSpec();
    if (s.heroImg) return Promise.resolve({});
    return window.Landing.heroDataURL(s.heroId)
      .then((data) => (data ? { [s.heroId]: data } : {}));
  }

  /**
   * 미리보기 iframe(srcdoc) 안에서는 #... 링크를 그냥 누르면 부모 앱 주소(index.html#...)로
   * 넘어가 미리보기가 깨진다. 같은 페이지 안에서 부드럽게 그 칸으로 스크롤되도록 직접 잡는다.
   * (내보낸 landing.html 파일은 브라우저가 그대로 처리하므로 이 손질이 필요 없다)
   */
  function wireLandingPreviewAnchors(f) {
    try {
      const d = f.contentDocument;
      if (!d || d.__lpAnchors) return;
      d.__lpAnchors = true;
      d.addEventListener('click', (e) => {
        const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
        if (!a) return;
        const id = decodeURIComponent(a.getAttribute('href').slice(1));
        const target = id ? d.getElementById(id) : null;
        e.preventDefault();
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        else if (!id) f.contentWindow.scrollTo({ top: 0, behavior: 'smooth' });
      });
    } catch (e) { /* 미리보기 문서를 건드릴 수 없는 환경이면 그냥 지나간다 */ }
  }

  /** 미리보기 — 내보낼 파일과 같은 HTML 을 그대로 iframe 에 넣는다 */
  function paintLandingPreview() {
    const f = $('#landingFrame');
    if (!f) return;
    const html = landingHTMLNow({ relative: true });
    let y = 0;
    try { y = f.contentWindow.scrollY || 0; } catch (e) { /* 아직 문서가 없을 때 */ }
    f.addEventListener('load', () => {
      wireLandingPreviewAnchors(f);
      if (y) { try { f.contentWindow.scrollTo(0, y); } catch (e) {} }
    }, { once: true });
    f.srcdoc = html;
    const sum = window.Landing.summary(landingSpec(), landingBrand());
    const note = $('#landingPreviewNote');
    if (note) {
      note.textContent = sum.hasLink
        ? `신청 버튼을 누르면 ${sum.contact} 으로 갑니다. (${sum.cta}) · ${sum.hero} · ${sum.font} · 상품 ${sum.products}개`
        : `아직 신청 링크가 없어요. 아래 주소 칸에 ${sum.contact} 주소를 넣어야 버튼이 일합니다.`;
    }
  }

  function exportLanding() {
    const s = landingSpec();
    if (!window.Landing.normLink(s.link)) {
      toast('신청 링크를 먼저 넣어 주세요. 링크가 없으면 페이지의 신청 버튼이 아무 데도 가지 않아요.', 5200);
      $('#landingLink').focus();
      return;
    }
    const msg = $('#landingSaveMsg');
    if (msg) msg.textContent = '대표 그림을 파일 안에 넣고 있어요…';
    landingHeroAssets().then((assets) => {
      const html = window.Landing.buildHTML(s, landingBrand(), { assets });
      download(new Blob([html], { type: 'text/html;charset=utf-8' }), 'landing.html');
      saveLandingRecord();     // 내보낼 만큼 완성된 페이지는 기록에 남긴다
      if (msg) msg.textContent = `landing.html 을 내려받았어요 (${Math.max(1, Math.round(html.length / 1024))}KB). 위 1단계 안내대로 넷리파이에 올리면 주소가 생깁니다.`;
      toast('landing.html 을 내려받았어요. 안내 박스의 1단계를 따라 해 보세요.', 5200);
    }).catch((e) => {
      if (msg) msg.textContent = '';
      toast((e && e.message ? e.message : '대표 그림을 넣지 못했어요') + ' 인터넷이 되는 곳에서 한 번 더 눌러 주세요.', 5200);
    });
  }

  /* ───────────── 랜딩페이지 기록 (상호·구성·문구) ─────────────
     대표 사진(data:image)은 기록마다 담으면 용량이 금방 차므로, 지금 쓰는 사진(sjt.landing)을 이어 쓴다. */
  function landingFingerprint(s) {
    return [s.heroImg ? 'mine' : s.heroId, s.fontId, s.headline, s.sub, s.contact, s.link,
      (s.products || []).map((p) => `${p.name}~${p.price}`).join('|'),
      (s.strengths || []).map((x) => `${x.title}~${x.desc}`).join('|'),
      (s.reviews || []).map((x) => x.text).join('|'),
      s.showStrengths ? '1' : '0', s.showReviews ? '1' : '0',
      s.showNav ? '1' : '0', (s.navItems || []).map((x) => `${x.name}~${x.link}`).join('|'), s.account].join('::');
  }

  function saveLandingRecord(opts) {
    if (!$('#landingHeadline')) return null;
    const s = landingSpec();
    const spec = JSON.parse(JSON.stringify(s));
    spec.heroImg = '';                                   // 사진은 한 벌만 저장한다
    const brand = landingBrand();
    const c = window.Landing.contactOf(s.contact);
    const payload = {
      mode: 'landing',
      fp: landingFingerprint(s),
      brandName: brand.name,
      contact: s.contact,
      heroId: s.heroId,
      heroMine: !!s.heroImg,
      headline: s.headline,
      fontId: s.fontId,
      sub: s.sub,
      link: s.link,
      products: (s.products || []).map((p) => ({ name: p.name, price: p.price })),
      showNav: s.showNav === true,
      navItems: (s.navItems || []).map((x) => ({ name: x.name, link: x.link })),
      spec,
      summary: `${brand.name} 랜딩페이지 · 상품 ${(s.products || []).length}개 · ${c.name}`,
    };
    const rec = upsertRecord(payload);
    state.landingRecordId = rec ? rec.id : null;
    if (opts && opts.toast && lastRecordSaveOk) toast('랜딩페이지를 기록에 저장했어요. 기록에서 다시 열면 그대로 복원됩니다.');
    return rec;
  }

  function openLandingWindow() {    /* 창은 누른 그 순간 열어 두고(팝업 차단 방지), 그림을 넣은 뒤에 그 창으로 보낸다 */
    const w = window.open('', '_blank');
    if (!w) {
      toast('새 창이 막혔어요. 브라우저의 팝업 차단을 풀고 다시 눌러 주세요.');
      return;
    }
    landingHeroAssets().then((assets) => {
      const html = landingHTMLNow({ assets });
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      try { w.location.href = url; } catch (e) { w.close(); toast('새 창을 열지 못했어요.'); return; }
      saveLandingRecord();     // 새 창에서 확인한 구성도 기록에 남긴다
      toast('새 창에서 랜딩페이지를 열었어요.');
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    }).catch(() => {
      try { w.close(); } catch (e) { /* 이미 닫힌 창 */ }
      toast('대표 그림을 넣지 못했어요. 인터넷이 되는 곳에서 한 번 더 눌러 주세요.', 5200);
    });
  }

  /* ────────────────────────── 타로 배열 고르기 (4종 확장) ────────────────────────── */
  const SPREAD_ORDER = ['one', 'three', 'love', 'reunion', 'inner', 'money', 'career', 'monthly', 'path', 'choice', 'celtic'];

  function spreadOfId(id) { return window.Tarot.SPREADS[id] || window.Tarot.SPREADS.three; }

  function renderSpreadPicker() {
    const box = $('#tarotSpreads');
    if (!box) return;
    const cur = $('#tarotSpread').value || 'three';
    box.innerHTML = SPREAD_ORDER.map((id) => {
      const s = spreadOfId(id);
      return `<button type="button" class="spread-btn" role="radio" data-spread="${id}" aria-checked="${id === cur}">
        <b>${esc(s.name)}</b><span>${s.cards}장</span></button>`;
    }).join('');
    syncSpreadUI();
  }

  function syncSpreadUI() {
    const id = $('#tarotSpread').value || 'three';
    const s = spreadOfId(id);
    $$('#tarotSpreads .spread-btn').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.spread === id)));
    const box = $('#tarotSpreadPositions');
    if (box) {
      const opts = { a: ($('#tarotPathA') && $('#tarotPathA').value.trim()) || 'A', b: ($('#tarotPathB') && $('#tarotPathB').value.trim()) || 'B' };
      box.innerHTML = s.positions.map((pos, i) => `<div class="sp-pos"><i>${i + 1}번째</i><span>${esc(spreadPosName(pos, id, opts))}</span></div>`).join('');
    }
    const hint = $('#tarotSpreadHint');
    if (hint) hint.textContent = s.desc;
    const wrap = $('#tarotPathWrap');
    if (wrap) {
      const need = id === 'path' || id === 'choice';
      wrap.hidden = !need;
      if (need) {
        const a = $('#tarotPathA'), b = $('#tarotPathB');
        a.previousElementSibling.textContent = id === 'choice' ? '양자택일 — 첫째 선택지' : '갈림길 — 첫째 선택지';
        b.previousElementSibling.textContent = id === 'choice' ? '양자택일 — 둘째 선택지' : '갈림길 — 둘째 선택지';
        a.placeholder = id === 'choice' ? '예) 지금 회사를 그만두기' : '예) 지금 회사에 남기';
        b.placeholder = id === 'choice' ? '예) 새 일을 시작하기' : '예) 이직하기';
      }
    }
  }

  function spreadPosName(pos, id, opts) {
    let name = pos.name;
    if (id === 'choice') {
      if (opts) {
        name = name.replace('{A}', opts.a).replace('{B}', opts.b);
      } else {
        name = name.replace('{A}', 'A').replace('{B}', 'B');
      }
    }
    return name;
  }

  /** 선택지 이름({A}·{B})을 넣은 배열 (화면·프롬프트 공용) */
  function spreadWithOptions(st) {
    const id = st.spread.id;
    if (!st.pathOpts) return st.spread;
    const positions = st.spread.positions.map((p) => {
      const q = Object.assign({}, p);
      q.name = spreadPosName(p, id, st.pathOpts);
      if (id === 'choice') {
        q.how = String(p.how).replace('{A}', st.pathOpts.a).replace('{B}', st.pathOpts.b);
      }
      return q;
    });
    return Object.assign({}, st.spread, { positions });
  }

  /* ────────────────────────── 이벤트 연결 ────────────────────────── */
  function bind() {
    // ↑ 맨 위로 — 하단 PDF 바 옆 보조 버튼 (v2.3.31)
    $$('.pdf-top-btn').forEach((b) => b.addEventListener('click', scrollToTop));

    // 잠금
    $('#gateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = $('#gateMsg');
      const code = $('#gateCode').value;
      msg.textContent = '확인하고 있어요…';
      msg.className = 'gate-msg';
      const hit = await checkCode(code);
      if (!hit) {
        msg.textContent = '코드가 맞지 않아요. 다시 확인해 주세요.';
        return;
      }
      state.unlocked = { tier: hit.tier, h: hit.hash, at: new Date().toISOString() };
      store.set(K.unlocked, state.unlocked);
      msg.textContent = '확인됐어요. 들어갑니다.';
      msg.className = 'gate-msg ok';
      setTimeout(() => enterApp(), 260);
    });

    // 모드 이동
    $$('.mode-tab').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));
    $$('.tab-btn').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.mode)));

    // 답변 방식(채팅용/전화용) — 세 화면이 같은 설정을 함께 본다
    $$('.ask-mode-btn').forEach((b) => b.addEventListener('click', () => setAskMode(b.dataset.ask)));

    // 설정
    $('#btnSettings').addEventListener('click', openSettings);
    $('#keyBannerBtn').addEventListener('click', openSettings);
    $('#setClose').addEventListener('click', () => $('#dlgSettings').close());
    $('#setSave').addEventListener('click', saveSettingsFromDialog);
    $('#setProvider').addEventListener('change', syncProviderUI);
    $('#setModel').addEventListener('change', () => { $('#setModelCustom').value = ''; });
    $('#setTest').addEventListener('click', testConnection);
    $('#setModelRefresh').addEventListener('click', refreshModelList);

    // 기록
    $('#btnHistory').addEventListener('click', () => setMode('history'));
    $('#histSearch').addEventListener('input', renderHistory);
    $('#histExport').addEventListener('click', exportJSON);
    $('#histImport').addEventListener('click', () => $('#histFile').click());
    $('#histFile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importJSON(f);
      e.target.value = '';
    });
    $('#histList').addEventListener('click', (e) => {
      const head = e.target.closest('[data-group-toggle]');
      if (head) {
        // 종류별 접기/펼치기 — 고른 상태는 이 기기에 기억해 둔다
        const id = head.dataset.groupToggle;
        const open = head.getAttribute('aria-expanded') !== 'true';
        head.setAttribute('aria-expanded', String(open));
        const body = $('#histGroup-' + id);
        if (body) body.hidden = !open;
        setGroupFold(id, !open);
        head.closest('.hist-group').classList.toggle('folded', !open);
        return;
      }
      const del = e.target.closest('.hist-del');
      if (del) {
        e.stopPropagation();
        const id = del.dataset.del;
        if (!confirm('이 상담 기록을 지울까요? 되돌릴 수 없어요.')) return;
        const list = records().filter((r) => r.id !== id);
        store.set(K.history, list);
        if (state.recordId === id) state.recordId = null;
        if (state.reportRecordId === id) state.reportRecordId = null;
        if (state.promoRecordId === id) state.promoRecordId = null;
        if (state.landingRecordId === id) state.landingRecordId = null;
        renderHistory();
        toast('지웠어요.');
        return;
      }
      const item = e.target.closest('.hist-item');
      if (item) openRecord(item.dataset.id);
    });

    // 사주
    $('#sajuKind').addEventListener('change', () => {
      ensurePeopleCount($('#sajuPeople'), $('#sajuAddWrap'), $('#sajuKind').value);
      syncSajuKindUI();
    });
    if ($('#sajuAnnualYear')) $('#sajuAnnualYear').addEventListener('change', syncSajuKindUI);
    $('#sajuAddPerson').addEventListener('click', () => addPerson($('#sajuPeople'), $('#sajuAddWrap'), $('#sajuKind').value));
    $('#sajuGo').addEventListener('click', () => runSaju());
    $('#sajuChart').addEventListener('click', () => runSaju(true));
    $('#sajuBack').addEventListener('click', () => hideResult('saju'));
    $('#sajuCopy').addEventListener('click', () => copyAnswer('saju'));
    $('#sajuCopyAll').addEventListener('click', () => copyAnswer('saju'));
    $('#sajuPdf').addEventListener('click', printSajuResult);
    $('#sajuFollowForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#sajuFollow').value.trim();
      if (!v) return;
      $('#sajuFollow').value = '';
      askFollowup('saju', v);
    });

    // 타로
    $('#tarotSpread').addEventListener('change', syncSpreadUI);
    $('#tarotSpreads').addEventListener('click', (e) => {
      const b = e.target.closest('.spread-btn');
      if (!b) return;
      $('#tarotSpread').value = b.dataset.spread;
      syncSpreadUI();
    });
    $('#tarotSpreads').addEventListener('keydown', (e) => {
      const b = e.target.closest('.spread-btn');
      if (!b || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      $('#tarotSpread').value = b.dataset.spread;
      syncSpreadUI();
    });
    ['#tarotPathA', '#tarotPathB'].forEach((sel) => {
      const inp = $(sel);
      if (inp) inp.addEventListener('input', () => syncSpreadUI());
    });
    $('#tarotShuffle').addEventListener('click', () => startTarotShuffle('tarot'));
    $('#tarotReset').addEventListener('click', () => resetTarotView('tarot'));
    $('#tarotBack').addEventListener('click', () => hideResult('tarot'));
    $('#tarotCopy').addEventListener('click', () => copyAnswer('tarot'));
    $('#tarotCopyAll').addEventListener('click', () => copyAnswer('tarot'));
    $('#tarotPdf').addEventListener('click', () => printTarotResult('tarot'));
    $('#tarotFollowForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#tarotFollow').value.trim();
      if (!v) return;
      $('#tarotFollow').value = '';
      askFollowup('tarot', v);
    });

    // 통합
    $('#mixedKind').addEventListener('change', () => ensurePeopleCount($('#mixedPeople'), $('#mixedAddWrap'), $('#mixedKind').value));
    $('#mixedAddPerson').addEventListener('click', () => addPerson($('#mixedPeople'), $('#mixedAddWrap'), $('#mixedKind').value));
    $('#mixedShuffle').addEventListener('click', () => startTarotShuffle('mixed'));
    $('#mixedReset').addEventListener('click', () => resetTarotView('mixed'));
    $('#mixedBack').addEventListener('click', () => hideResult('mixed'));
    $('#mixedCopy').addEventListener('click', () => copyAnswer('mixed'));
    $('#mixedCopyAll').addEventListener('click', () => copyAnswer('mixed'));
    $('#mixedPdf').addEventListener('click', () => printTarotResult('mixed'));
    initTimer();
    $('#mixedFollowForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#mixedFollow').value.trim();
      if (!v) return;
      $('#mixedFollow').value = '';
      askFollowup('mixed', v);
    });

    // ── 브랜드 설정 ──
    if ($('#brandName')) {
      ['#brandName', '#brandCounselor'].forEach((sel) => $(sel).addEventListener('input', () => renderBrandPreview()));
      const pairs = [['#brandPoint', '#brandPointHex'], ['#brandCover', '#brandCoverHex'], ['#brandPaper', '#brandPaperHex'], ['#brandInk', '#brandInkHex'], ['#brandCoverText', '#brandCoverTextHex']];
      pairs.forEach(([colorSel, hexSel]) => {
        const c = $(colorSel), h = $(hexSel);
        if (!c || !h) return;
        c.addEventListener('input', () => { h.value = c.value; renderBrandPreview(); });
        h.addEventListener('input', () => {
          if (/^#[0-9a-fA-F]{6}$/.test(h.value)) { c.value = h.value; renderBrandPreview(); }
        });
      });
      $('#brandFont').addEventListener('change', () => {
        const b = brandFromForm();
        const note = $('#brandFontNote');
        if (note) note.textContent = (window.Brand.FONTS.find((f) => f.id === b.font) || {}).note || '';
        renderBrandPreview();
      });
      $('#brandCoverTextAuto').addEventListener('click', () => {
        $('#brandCoverTextHex').value = '';
        const plan = window.Brand.coverPlan(window.Brand.normalize(Object.assign({}, brandFromForm(), { coverText: '' })));
        $('#brandCoverText').value = plan.ink;
        renderBrandPreview();
      });
      $('#brandCoverPick').addEventListener('click', () => $('#brandCoverFile').click());
      $('#brandCoverFile').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) addCoverFile(f);
        e.target.value = '';
      });
      $('#brandCoverClear').addEventListener('click', () => selectCover('hanji'));
      // v2.3.34 — 인사말·마지막 안내 예시 칩, 내 로고, 내 스타일 백업/불러오기
      $$('.chip-btn[data-chip]').forEach((b) => b.addEventListener('click', () => applyBrandChip(b.dataset.chip, Number(b.dataset.i))));
      if ($('#brandLogoPick')) {
        $('#brandLogoPick').addEventListener('click', () => $('#brandLogoFile').click());
        $('#brandLogoFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) addBrandLogo(f); e.target.value = ''; });
        $('#brandLogoClear').addEventListener('click', clearBrandLogo);
        $('#brandStyleExport').addEventListener('click', exportBrandStyle);
        $('#brandStyleImport').addEventListener('click', () => $('#brandStyleFile').click());
        $('#brandStyleFile').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) importBrandStyle(f); e.target.value = ''; });
      }
      $('#brandSave').addEventListener('click', saveBrandForm);
      $('#brandReset').addEventListener('click', () => {
        if (!confirm('브랜드 설정을 기본값으로 되돌릴까요? 올린 표지는 지워지지 않습니다.')) return;
        const covers = window.Brand.normalize(state.settings.brand).covers;
        state.settings.brand = window.Brand.normalize(Object.assign({}, window.Brand.DEFAULT, { covers }));
        saveSettings();
        syncBrandForm();
        if (reportState.rep && !reportState.aiBusy) renderReport();
        toast('기본값으로 되돌렸어요.');
      });
      // 표지 갤러리 (분석지·브랜드 두 곳 모두)
      ['#brandCovers', '#reportCovers'].forEach((sel) => {
        const box = $(sel);
        if (!box) return;
        box.addEventListener('click', (e) => {
          const del = e.target.closest('[data-del-cover]');
          if (del) { e.stopPropagation(); deleteCover(del.dataset.delCover); return; }
          if (e.target.closest('[data-add-cover]')) { setMode('brand'); $('#brandCoverFile').click(); return; }
          const item = e.target.closest('[data-cover]');
          if (item) selectCover(item.dataset.cover);
        });
        box.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          const item = e.target.closest('[data-cover], [data-add-cover]');
          if (!item) return;
          e.preventDefault();
          if (item.dataset.addCover) { setMode('brand'); $('#brandCoverFile').click(); }
          else selectCover(item.dataset.cover);
        });
      });
    }

    // ── 홍보 글 ──
    if ($('#promoGo')) {
      $('#promoExamples').addEventListener('click', (e) => {
        const b = e.target.closest('[data-preset]');
        if (!b) return;
        const p = window.Promo.PRESETS.find((x) => x.id === b.dataset.preset);
        if (p) { $('#promoPrompt').value = p.text; $('#promoPrompt').focus(); }
      });
      $$('#promoCount .seg-btn').forEach((b) => b.addEventListener('click', () => setPromoCount(b.dataset.count)));
      $$('#promoTone .seg-btn').forEach((b) => b.addEventListener('click', () => setPromoTone(b.dataset.tone)));
      $('#promoChannel').addEventListener('change', syncPromoChannel);
      $('#promoSavePrompt').addEventListener('click', savePromoPrompt);
      $('#promoPresetLoad').addEventListener('click', loadPromoPrompt);
      $('#promoPresetDel').addEventListener('click', deletePromoPrompt);
      $('#promoGo').addEventListener('click', generatePromo);
      $('#promoReset').addEventListener('click', () => {
        promoState.list = [];
        state.promoRecordId = null;
        $('#promoBody').hidden = true;
        $('#promoEmpty').hidden = false;
        $('#promoResults').innerHTML = '';
        hideResult('promo');
      });
      $('#promoBack').addEventListener('click', () => hideResult('promo'));
      $('#promoCopyAll').addEventListener('click', copyPromoAll);
      $('#promoSaveRec').addEventListener('click', () => {
        const rec = savePromoRecord({ toast: true });
        if (!rec) toast('먼저 홍보 글을 만들어 주세요.');
      });
      $('#promoResults').addEventListener('click', (e) => {
        const b = e.target.closest('[data-copy]');
        if (!b) return;
        const item = promoState.list[Number(b.dataset.copy)];
        if (!item || !item.text) { toast('복사할 글이 없어요.'); return; }
        copyText(item.text, '이 안을 복사했어요.');
      });
    }

    // ── 랜딩페이지 ──
    if ($('#landingHeadline')) {
      $('#landingHeadline').addEventListener('input', () => { landingSpec().headline = $('#landingHeadline').value; renderLandingFonts(); onLandingChange(); });
      $('#landingSub').addEventListener('input', () => { landingSpec().sub = $('#landingSub').value; onLandingChange(); });
      $('#landingLink').addEventListener('input', () => { landingSpec().link = $('#landingLink').value.trim(); onLandingChange(); });
      $('#landingAccount').addEventListener('input', () => { landingSpec().account = $('#landingAccount').value; onLandingChange(); });

      $('#landingProducts').addEventListener('input', (e) => {
        const row = e.target.closest('.lp-prod');
        if (!row) return;
        const i = Number(row.dataset.i);
        const k = e.target.dataset.k;
        const s = landingSpec();
        if (!s.products[i] || !k) return;
        if (k === 'price') {
          s.products[i].price = window.Landing.priceOf(e.target.value);
          const pv = row.querySelector('.lp-price-preview');
          if (pv) pv.textContent = window.Landing.fmtPrice(s.products[i].price);
        } else {
          s.products[i][k] = e.target.value;
        }
        onLandingChange();
      });
      $('#landingAddProduct').addEventListener('click', () => {
        const s = landingSpec();
        if (s.products.length >= window.Landing.MAX_PRODUCTS) { toast('상품은 3개까지 넣을 수 있어요.'); return; }
        s.products.push({ name: '추가 상담', desc: '', price: 0 });
        renderLandingProducts();
        onLandingChange();
      });
      $('#landingDelProduct').addEventListener('click', () => {
        const s = landingSpec();
        if (s.products.length <= window.Landing.MIN_PRODUCTS) { toast('상품은 2개 이상 있어야 해요.'); return; }
        s.products.pop();
        renderLandingProducts();
        onLandingChange();
      });

      $('#landingShowNav').addEventListener('change', (e) => {
        landingSpec().showNav = e.target.checked;
        $('#landingNavWrap').hidden = !e.target.checked;
        onLandingChange();
      });
      $('#landingNavItems').addEventListener('input', (e) => {
        const row = e.target.closest('.lp-line');
        if (!row) return;
        const i = Number(row.dataset.i);
        const k = e.target.dataset.k;
        const s = landingSpec();
        if (!s.navItems[i] || !k) return;
        s.navItems[i][k] = e.target.value;
        onLandingChange();
      });
      $('#landingAddNav').addEventListener('click', () => {
        const s = landingSpec();
        if (s.navItems.length >= window.Landing.MAX_NAV) { toast('메뉴는 5개까지 넣을 수 있어요.'); return; }
        s.navItems.push({ name: '', link: '' });
        renderLandingNav();
        onLandingChange();
      });
      $('#landingDelNav').addEventListener('click', () => {
        const s = landingSpec();
        if (s.navItems.length <= window.Landing.MIN_NAV) { toast('메뉴는 1개 이상 있어야 해요.'); return; }
        s.navItems.pop();
        renderLandingNav();
        onLandingChange();
      });
      $('#landingShowStrengths').addEventListener('change', (e) => {
        landingSpec().showStrengths = e.target.checked;
        $('#landingStrengthsWrap').hidden = !e.target.checked;
        onLandingChange();
      });
      $('#landingShowReviews').addEventListener('change', (e) => {
        landingSpec().showReviews = e.target.checked;
        $('#landingReviewsWrap').hidden = !e.target.checked;
        onLandingChange();
      });

      $('#landingStrengths').addEventListener('input', (e) => {
        const row = e.target.closest('.lp-line');
        if (!row) return;
        const i = Number(row.dataset.i);
        const k = e.target.dataset.k;
        const s = landingSpec();
        if (!s.strengths[i] || !k) return;
        s.strengths[i][k] = e.target.value;
        onLandingChange();
      });
      $('#landingReviews').addEventListener('input', (e) => {
        const row = e.target.closest('.lp-line');
        if (!row) return;
        const i = Number(row.dataset.i);
        const k = e.target.dataset.k;
        const s = landingSpec();
        if (!s.reviews[i] || !k) return;
        s.reviews[i][k] = e.target.value;
        onLandingChange();
      });

      $('#landingContact').addEventListener('click', (e) => {
        const b = e.target.closest('[data-contact]');
        if (b) setLandingContact(b.dataset.contact);
      });

      $('#landingFonts').addEventListener('click', (e) => {
        const b = e.target.closest('[data-font]');
        if (b) setLandingFont(b.dataset.font);
      });

      $('#landingHeroes').addEventListener('click', (e) => {
        const del = e.target.closest('[data-hero-del]');
        if (del) { e.stopPropagation(); clearLandingHero(); return; }
        const item = e.target.closest('[data-hero]');
        if (item) setLandingHero(item.dataset.hero);
      });
      $('#landingHeroes').addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const item = e.target.closest('[data-hero]');
        if (!item) return;
        e.preventDefault();
        setLandingHero(item.dataset.hero);
      });
      $('#landingHeroPick').addEventListener('click', () => $('#landingHeroFile').click());
      $('#landingHeroFile').addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) addLandingHero(f);
        e.target.value = '';
      });
      $('#landingHeroClear').addEventListener('click', clearLandingHero);

      $('#landingDevice').addEventListener('click', (e) => {
        const b = e.target.closest('[data-device]');
        if (!b) return;
        landingState.device = b.dataset.device === 'desk' ? 'desk' : 'phone';
        $$('#landingDevice .seg-btn').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.device === landingState.device)));
        const wrap = $('#landingFrameWrap');
        if (wrap) wrap.className = 'lp-frame-wrap ' + landingState.device;
      });

      $('#landingExport').addEventListener('click', exportLanding);
      $('#landingSaveRec').addEventListener('click', () => saveLandingRecord({ toast: true }));
      $('#landingOpen').addEventListener('click', openLandingWindow);
      $('#landingJump').addEventListener('click', () => {
        const p = $('#landingPreviewPanel');
        if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    // ── 분석지 ──
    if ($('#reportGo')) {
      $$('#reportWho .seg-btn').forEach((b) => b.addEventListener('click', () => setReportWho(Number(b.dataset.who))));
      $('#reportTopics').addEventListener('click', (e) => {
        const b = e.target.closest('.topic-btn');
        if (b) setReportTopic(b.dataset.topic);
      });
      $('#reportTopics').addEventListener('keydown', (e) => {
        const b = e.target.closest('.topic-btn');
        if (!b || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        setReportTopic(b.dataset.topic);
      });
      $('#reportTopic').addEventListener('change', () => setReportTopic($('#reportTopic').value));
      // v2.3.28 — 중복이던 분석지 유형 버튼은 없앴다. 유형은 위 주제 하나가 정한다.
      if ($('#reportYear')) {
        $('#reportYear').addEventListener('change', () => setReportYear($('#reportYear').value));
      }
      $('#reportGo').addEventListener('click', buildReportNow);
      $('#reportBack').addEventListener('click', () => hideResult('report'));
      $('#reportReset').addEventListener('click', () => {
        reportState.data = null;
        reportState.rep = null;
        reportState.aiDone = false;
        reportState.aiTexts = {};
        reportState.edits = {};
        reportState.touched = new Set();
        setReportEditing(false);
        state.reportRecordId = null;
        $('#reportBody').hidden = true;
        $('#reportEmpty').hidden = false;
        $('#reportPages').innerHTML = '';
        $('#reportAIProgress').textContent = '';
        hideResult('report');
        initPeople($('#reportPeople'), reportState.who);
      });
      $('#reportEdit').addEventListener('click', () => setReportEditing(!reportState.editing));
      $('#reportEditUndo').addEventListener('click', revertReportEdits);
      $('#reportPages').addEventListener('input', onReportEditInput);
      $('#reportPages').addEventListener('paste', onReportEditPaste);
      $('#reportPrint').addEventListener('click', saveReportPDF);
      $('#reportSaveHTML').addEventListener('click', saveReportHTML);
      $('#reportAI').addEventListener('click', deepenReport);
      $('#reportChat').addEventListener('click', reportToChat);
    }

    // 사람 삭제 (위임)
    document.addEventListener('click', (e) => {
      const del = e.target.closest('.person-del');
      if (!del) return;
      const person = del.closest('.person');
      const box = person.parentElement;
      const kind = box.id === 'sajuPeople' ? $('#sajuKind').value : box.id === 'mixedPeople' ? $('#mixedKind').value : '';
      const keep = kind ? minPeople(kind) : 1;
      if (peopleIn(box).length <= keep) {
        toast(kind && needsPair(kind) ? '이 상담은 두 사람이 필요해요.' : '사람은 한 명은 있어야 해요.');
        return;
      }
      person.remove();
      renumber(box);
      const wrap = box.id === 'sajuPeople' ? $('#sajuAddWrap') : box.id === 'mixedPeople' ? $('#mixedAddWrap') : null;
      syncAddButtons(box, wrap, kind);
    });

    // 사주 계산 기준(자시 기준 · 태어난 지역/시간 보정) — 바꿀 때마다 설정에 저장하고 모든 칸을 맞춘다
    document.addEventListener('change', (e) => {
      const t = e.target;
      if (!t.classList) return;
      if (t.classList.contains('calc-jasi')) setCalcOption({ jasiMode: t.value });
      else if (t.classList.contains('calc-adj')) setCalcOption({ timeAdjust: t.value });
    });

    // 분량 선택 · 더 맞춤 2칸 · 새 고객 입력 (v2.3.34)
    if ($('#reportScope')) $$('#reportScope .seg-btn').forEach((b) => b.addEventListener('click', () => { if (!b.disabled) setReportScope(b.dataset.scope); }));
    $$('.new-client-btn').forEach((b) => b.addEventListener('click', () => newClient(b.dataset.newClient)));
    document.addEventListener('change', (e) => {
      const t = e.target;
      if (!t.classList) return;
      if (t.classList.contains('profile-marital')) setProfileOption('marital', t.value);
      else if (t.classList.contains('profile-job')) setProfileOption('job', t.value);
    });
    // 기록에 저장 버튼 — 상단·하단 모두 같은 동작 (이미 저장됐으면 누적하지 않고 그 기록만 새로 고침)
    document.addEventListener('click', (e) => {
      const b = e.target.closest ? e.target.closest('.save-rec-btn') : null;
      if (!b) return;
      const mode = b.dataset.saveMode;
      if (mode === 'report') {
        const rec = saveReportRecord({ toast: true });
        if (!rec) toast('먼저 분석지를 만들어 주세요.');
        return;
      }
      saveRecord(mode).then(() => { if (lastRecordSaveOk) toast('기록에 저장했어요.'); });
    });

    // 시간 모름 체크 시 시간 칸·시진 고르기 모두 잠근다
    document.addEventListener('change', (e) => {
      if (!e.target.classList || !e.target.classList.contains('p-nohour')) return;
      const person = e.target.closest('.person');
      const t = $('.p-time', person);
      const sel = $('.p-sijin', person);
      if (t) { t.disabled = e.target.checked; if (e.target.checked) t.value = ''; }
      if (sel) { sel.disabled = e.target.checked; if (e.target.checked) sel.value = ''; }
      if (!e.target.checked) {
        const note = $('.p-sijin-note', person);
        if (note && !note.hidden) note.textContent = siJinNoteText(sel ? sel.value : '');
      }
      setFieldMsg(person, 'time', '');
    });

    // 태어난 시간 넣는 방법: 시각 입력 ↔ 시진 선택
    document.addEventListener('click', (e) => {
      const btn = e.target.closest ? e.target.closest('.p-time-mode') : null;
      if (!btn) return;
      const person = btn.closest('.person');
      const nohourBox = person ? $('.p-nohour', person) : null;
      if (!person || (nohourBox && nohourBox.checked)) return;
      setTimeMode(person, btn.dataset.tmode);
    });

    // 시진을 고르면 그 시진의 대표 시각을 시간 칸에 넣는다 (만세력이 그대로 계산)
    document.addEventListener('change', (e) => {
      const sel = e.target;
      if (!sel.classList || !sel.classList.contains('p-sijin')) return;
      const person = sel.closest('.person');
      if (!person) return;
      const input = $('.p-time', person);
      if (sel.value) {
        const r = window.Saju.parseSiJin(sel.value);
        if (r.ok && input) { input.value = r.normalized; setFieldMsg(person, 'time', ''); }
      } else if (input) {
        input.value = '';
      }
      const note = $('.p-sijin-note', person);
      if (note) note.textContent = siJinNoteText(sel.value);
    });

    // 숫자로 치는 생년월일: 치는 동안 1985-04-15 모양으로 만들고, 8자리가 차면 바로 확인한다
    document.addEventListener('input', (e) => {
      const t = e.target;
      if (!t.classList) return;
      const person = t.closest ? t.closest('.person') : null;
      if (!person) return;
      const S = window.Saju;
      if (t.classList.contains('p-date')) {
        // 숫자만 친 경우(또는 우리가 하이픈을 넣은 모양)에만 자동으로 다듬는다.
        // 1985-4-5 처럼 내담자가 직접 나눠 쓴 값은 건드리지 않고, 칸을 나갈 때 정리한다.
        let shaped = t.value;
        if (looksAutoShapeable(t.value)) {
          const before = String(t.value).slice(0, t.selectionStart == null ? 0 : t.selectionStart).replace(/[^0-9]/g, '').length;
          shaped = S.formatBirthDateInput(t.value);
          if (shaped !== t.value) {
            t.value = shaped;
            // 커서를 같은 자리에 두기 (숫자 개수 기준)
            let idx = 0, seen = 0;
            while (idx < shaped.length && seen < before) { if (/[0-9]/.test(shaped[idx])) seen++; idx++; }
            try { t.setSelectionRange(idx, idx); } catch (err) { /* 커서 이동이 막히면 그냥 둔다 */ }
          }
        }
        const digits = String(t.value).replace(/[^0-9]/g, '');
        if (digits.length === 8) {
          const d = S.parseBirthDate(t.value, { calendar: personCalendar(person) });
          setFieldMsg(person, 'date', d.ok ? '' : d.error);
        } else {
          setFieldMsg(person, 'date', '');
        }
        return;
      }
      if (t.classList.contains('p-time')) setFieldMsg(person, 'time', '');
    });

    // 칸을 떠나면 모양을 정리하고, 틀린 값은 그 자리에서 한국어로 알려 준다
    document.addEventListener('focusout', (e) => {
      const t = e.target;
      if (!t.classList || !t.closest) return;
      const person = t.closest('.person');
      if (!person) return;
      const S = window.Saju;
      if (t.classList.contains('p-date')) {
        const d = S.parseBirthDate(t.value, { calendar: personCalendar(person) });
        if (d.ok) { t.value = d.normalized; setFieldMsg(person, 'date', ''); }
        else if (String(t.value).trim()) setFieldMsg(person, 'date', d.error);
        return;
      }
      if (t.classList.contains('p-time')) {
        const r = S.parseBirthTime(t.value);
        if (r.ok) { t.value = r.normalized; setFieldMsg(person, 'time', ''); }
        else if (String(t.value).trim()) setFieldMsg(person, 'time', r.error);
      }
    });

    // 멈추기
    $('#overlayStop').addEventListener('click', () => { if (state.stream) state.stream.abort(); hideOverlay(); });

    // 자동 복사가 막혔을 때 뜨는 창
    $('#copyFallbackClose').addEventListener('click', () => { const d = $('#dlgCopy'); if (d.close) d.close(); else d.removeAttribute('open'); });
    $('#copyFallbackSelect').addEventListener('click', () => {
      const ta = $('#copyFallbackText');
      ta.focus();
      ta.select();
      try { ta.setSelectionRange(0, ta.value.length); } catch (e) {}
    });
  }

  function resetTarotView(mode) {
    if (mode === 'tarot') {
      state.tarot = null;
      $('#tarotEmpty').hidden = false;
      $('#tarotBody').hidden = true;
      $('#tarotStage').innerHTML = '';
      $('#tarotPicked').innerHTML = '';
      $('#tarotAnswer').innerHTML = '';
    } else {
      state.mixed = null;
      $('#mixedEmpty').hidden = false;
      $('#mixedBody').hidden = true;
      $('#mixedStage').innerHTML = '';
      $('#mixedPicked').innerHTML = '';
      $('#mixedAnswer').innerHTML = '';
    }
    state.recordId = null;
    markSaved(mode, false);
  }

  /* ────────────────────────── 새 고객 입력 · 기록에 저장 표시 (v2.3.34) ──────────────────────────
     [새 고객 입력]을 누르면 —
       ① 아직 기록에 저장되지 않은 풀이 결과가 있으면 먼저 기록에 자동 저장(같은 내용이면 새로 쌓지 않음)
       ② 이름·생년월일·출생시간·양/음력·성별·고민·더 맞춤 2칸·이전 결과 카드/표시만 비운다
       ③ 자시 기준/시간 보정·브랜드/표지/로고/인사말·API 키·저장된 기록은 절대 건드리지 않는다 */
  function markSaved(mode, saved) {
    $$('.save-rec-btn[data-save-mode="' + mode + '"]').forEach((b) => {
      b.textContent = saved ? '✅ 저장됨' : '💾 기록에 저장';
      b.classList.toggle('is-saved', !!saved);
      b.setAttribute('aria-pressed', String(!!saved));
    });
  }

  /** 새 고객 입력 — 모드별 입력칸과 결과 화면만 비운다 */
  async function newClient(mode) {
    let auto = false;
    if (mode === 'saju' && state.saju && state.saju.answer) {
      await saveRecord('saju');
      auto = lastRecordSaveOk;
    } else if (mode === 'mixed' && state.mixed && state.mixed.answer) {
      await saveRecord('mixed');
      auto = lastRecordSaveOk;
    } else if (mode === 'report' && reportState.rep) {
      const rec = saveReportRecord();
      auto = !!rec && lastRecordSaveOk;
    }
    let focusBox = null;
    if (mode === 'saju') {
      const kind = $('#sajuKind') ? $('#sajuKind').value : 'counsel';
      initPeople($('#sajuPeople'), Math.max(1, minPeople(kind)));
      if ($('#sajuConcern')) $('#sajuConcern').value = '';
      state.saju = null;
      state.recordId = null;
      $('#sajuChartBox').innerHTML = '';
      $('#sajuPairBox').innerHTML = '';
      $('#sajuPairBox').hidden = true;
      $('#sajuAnswer').innerHTML = '';
      $('#sajuFollowLog').innerHTML = '';
      $('#sajuFollowForm').hidden = true;
      $('#sajuTitle').textContent = '사주 풀이';
      $('#sajuBody').hidden = true;
      $('#sajuEmpty').hidden = false;
      hideResult('saju');
      markSaved('saju', false);
      focusBox = $('#sajuPeople');
    } else if (mode === 'mixed') {
      const kind = $('#mixedKind') ? $('#mixedKind').value : 'counsel';
      initPeople($('#mixedPeople'), Math.max(1, minPeople(kind)));
      if ($('#mixedConcern')) $('#mixedConcern').value = '';
      state.mixed = null;
      state.recordId = null;
      $('#mixedStage').innerHTML = '';
      $('#mixedPicked').innerHTML = '';
      $('#mixedChartBox').innerHTML = '';
      $('#mixedAnswer').innerHTML = '';
      $('#mixedFollowLog').innerHTML = '';
      $('#mixedFollowForm').hidden = true;
      $('#mixedBody').hidden = true;
      $('#mixedEmpty').hidden = false;
      hideResult('mixed');
      markSaved('mixed', false);
      focusBox = $('#mixedPeople');
    } else if (mode === 'report') {
      reportState.data = null;
      reportState.rep = null;
      reportState.aiDone = false;
      reportState.aiTexts = {};
      reportState.edits = {};
      reportState.touched = new Set();
      reportState.sampleName = '';
      setReportEditing(false);
      state.reportRecordId = null;
      if ($('#reportConcern')) $('#reportConcern').value = '';
      if ($('#reportPeople')) initPeople($('#reportPeople'), reportState.who);
      $('#reportBody').hidden = true;
      $('#reportEmpty').hidden = false;
      $('#reportPages').innerHTML = '';
      $('#reportAIProgress').textContent = '';
      hideResult('report');
      markSaved('report', false);
      focusBox = $('#reportPeople');
    }
    resetProfile();
    if (focusBox) { const first = $('.p-name', focusBox); if (first) first.focus(); }
    toast(auto ? '이전 상담을 기록에 자동 저장했어요. 새 고객 입력을 비웠어요.' : '새 고객 입력을 비웠어요.');
  }

  /* ────────────────────────── 복사 ──────────────────────────
     상단 [복사]와 풀이 아래 [풀이 전체 복사]가 같은 글을 복사한다.
     ① 첫 풀이 + ② 추가 문답 + ( AI 답이 아직 없으면 화면에 뜬 만세력·카드 뜻까지 ) */
  const COPY_SKIP_LINE = /^(설정|다시 풀이|복사|전체 선택|닫기|📋.*|AI 연결이 계속 안 되면.*|API 키를 넣으면 AI가.*|아직 API 키를 넣지 않아서.*)$/;

  function liveText(node) {
    if (!node) return '';
    const raw = typeof node.innerText === 'string' ? node.innerText : (node.textContent || '');
    return raw
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/g, ''))
      .filter((line) => !COPY_SKIP_LINE.test(line.trim()))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function followupText(st) {
    return ((st && st.followups) || [])
      .filter((f) => f && f.q && f.a)
      .map((f) => `Q. ${f.q}\n${String(f.a).trim()}`)
      .join('\n\n');
  }

  /* 사주명식 한눈 요약 — AI 풀이를 복사할 때 맨 위에 함께 붙는다.
     내담자에게 그대로 보내도 되는 글자만 쓴다 (계산 근거·참고값은 넣지 않는다). */
  function chartText(people) {
    const label = { year: '연주', month: '월주', day: '일주', hour: '시주' };
    const out = [];
    for (const a of (people || [])) {
      if (!a || !a.r) continue;
      const r = a.r;
      const input = a.input || r.input || {};
      const kind = input.calendar === 'lunar' ? `음력${input.leap ? ' 윤달' : ''}` : '양력';
      const birth = `${kind} ${r.solar.year}.${pad2(r.solar.month)}.${pad2(r.solar.day)}${input.hourUnknown ? ' · 시간 모름' : ` ${pad2(input.hour)}:${pad2(input.minute)}`}`;
      out.push(`[사주 명식] ${a.name || '내담자'} · ${birth} · 만 ${r.currentAge}세`);
      const pillars = a.keys.map((k) => {
        const d = r.pillarDetails[k];
        return `${label[k]} ${d.stem}${d.branch}(${d.stemKo}${d.branchKo})`;
      });
      if (input.hourUnknown) pillars.push('시주 없음(시간 모름)');
      out.push(pillars.join(' · '));
      out.push(`일간 ${r.dayStem}(${r.pillarDetails.day.stemKo}) ${a.dm.el} · 오행 ${window.Saju.ELEMENTS.map((e) => `${e} ${a.counts[e]}`).join(' · ')} (${a.missing.length ? `없는 오행: ${a.missing.join('·')}` : '다섯 오행 모두 있음'})`);
      const d = r.daeun && r.daeun.current;
      out.push(`현재 대운 ${d ? `${d.startAge}~${d.endAge}세 ${d.ganzhi}(${d.stemTenGod}/${d.branchTenGod}, ${d.stage12})` : '계산 범위 밖'}`);
      const se = [];
      if (a.seyun) se.push(`${a.seyun.year}년 ${a.seyun.ganzhi}(${a.seyun.tenGodStem}/${a.seyun.tenGodBranch})`);
      if (a.nextSeyun) se.push(`${a.nextSeyun.year}년 ${a.nextSeyun.ganzhi}(${a.nextSeyun.tenGodStem}/${a.nextSeyun.tenGodBranch})`);
      if (se.length) out.push(`세운 ${se.join(' · ')}`);
      const months = (a.months || []).map((m) => `${m.year}.${pad2(m.month)} ${m.ganzhi}`).join(' / ');
      if (months) out.push(`앞으로 12달 월운 ${months}`);
      if (window.Saju.calcBasisText) out.push(window.Saju.calcBasisText(a));
      out.push('');
    }
    return out.join('\n').trim();
  }

  function answerCopyText(mode) {
    const st = mode === 'saju' ? state.saju : mode === 'tarot' ? state.tarot : state.mixed;
    if (!st) return '';
    const pieces = [];
    if (st.answer && String(st.answer).trim()) {
      // 사주 단독은 풀이만 보내면 근거가 사라진다 — 맨 위에 명식 요약을 함께 붙인다
      if (mode === 'saju' && st.analyses && st.analyses.length) {
        const chart = chartText(st.analyses);
        if (chart) pieces.push(chart);
      }
      pieces.push(String(st.answer).trim());
    } else {
      // AI 답이 아직 없을 때: 화면에 실제로 떠 있는 만세력·카드·기본 풀이 글을 모은다
      if (mode === 'saju') {
        const chart = liveText($('#sajuChartBox'));
        if (chart) pieces.push(chart);
        if (!$('#sajuPairBox').hidden) {
          const pair = liveText($('#sajuPairBox'));
          if (pair) pieces.push(pair);
        }
      } else {
        const picked = liveText($(mode === 'tarot' ? '#tarotPicked' : '#mixedPicked'));
        if (picked) pieces.push(picked);
        if (mode === 'mixed') {
          const chart = liveText($('#mixedChartBox'));
          if (chart) pieces.push(chart);
        }
      }
      const body = liveText($(mode === 'saju' ? '#sajuAnswer' : mode === 'tarot' ? '#tarotAnswer' : '#mixedAnswer'));
      if (body) pieces.push(body);
    }
    const fu = followupText(st);
    if (fu) pieces.push(fu);
    return pieces.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  async function copyAnswer(mode) {
    const text = answerCopyText(mode);
    if (!text) { toast('복사할 풀이가 아직 없어요.'); return; }
    await copyText(text, '풀이를 복사했어요.');
  }

  async function copyText(text, okMsg) {
    // 1) 표준 클립보드 (https 화면에서 주로 동작)
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        toast(okMsg || '복사했어요.');
        return;
      }
    } catch (e) { /* 권한이 막히면 다음 방법으로 */ }
    // 2) 예전 방식 (execCommand) — 앱 안 웹뷰에서 가끔 이쪽만 열린다
    try {
      const ta = el('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) {}
      const done = document.execCommand && document.execCommand('copy');
      ta.remove();
      if (done) { toast(okMsg || '복사했어요.'); return; }
    } catch (e) { /* 아래 수동 창으로 */ }
    // 3) 둘 다 막힌 앱 안 웹뷰·구형 폰: 길게 눌러 복사하는 창
    openCopyFallback(text);
  }

  function openCopyFallback(text) {
    const dlg = $('#dlgCopy');
    const ta = $('#copyFallbackText');
    if (!dlg || !ta) { toast('복사하지 못했어요. 풀이를 길게 눌러 선택해 주세요.'); return; }
    ta.value = text;
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
    else dlg.setAttribute('open', '');
    setTimeout(() => {
      try { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); } catch (e) {}
    }, 60);
  }

  async function refreshModelList() {
    const p = $('#setProvider').value;
    const key = $('#setKey').value.trim() || state.keys[p] || '';
    const box = $('#setTestMsg');
    if (!key) { box.textContent = '키를 먼저 넣어 주세요.'; return; }
    box.textContent = '모델 목록을 받아오는 중…';
    try {
      let url, headers;
      if (p === 'openai') { url = 'https://api.openai.com/v1/models'; headers = { Authorization: 'Bearer ' + key }; }
      else if (p === 'anthropic') { url = 'https://api.anthropic.com/v1/models?limit=40'; headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }; }
      else { url = 'https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(key); headers = {}; }
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(apiError(res.status, await res.text(), ''));
      const j = await res.json();
      const ids = (j.data || j.models || []).map((m) => m.id || (m.name || '').replace(/^models\//, '')).filter(Boolean);
      if (!ids.length) throw new Error('목록이 비어 있어요.');
      const sel = $('#setModel');
      const cur = state.settings.model[p] || MODEL_DEFAULT[p];
      sel.innerHTML = ids.map((m) => `<option value="${esc(m)}">${esc(modelLabel(m))}</option>`).join('');
      if (ids.includes(cur)) sel.value = cur;
      box.textContent = `모델 ${ids.length}개를 받아왔어요.`;
    } catch (e) {
      box.textContent = '⚠️ ' + (e && e.message ? e.message : '목록을 받지 못했어요.') + localFileHint();
    }
  }

  /* ────────────────────────── 시작 ────────────────────────── */
  function enterApp() {
    $('#gate').hidden = true;
    $('#app').hidden = false;
    applySettings();
    applyTier(state.unlocked.tier);
    setMode(state.mode || 'saju');
    if (state.storageBlocked) toast('이 화면에서는 저장이 막혀 있어 보여요. 새로 열면 설정·기록이 사라질 수 있어요.', 5200);
  }

  function init() {
    // ?mode=tarot 처럼 바로 열 수 있게 (홈 화면 바로가기)
    const want = new URLSearchParams(location.search).get('mode');
    if (want && ['saju', 'tarot', 'mixed', 'history', 'landing'].includes(want)) state.mode = want;
    initPeople($('#sajuPeople'), 1);
    initPeople($('#mixedPeople'), 1);
    renderCalcOptions();
    syncProfileUI();
    initSajuAnnualYearControl();
    initReportView();
    renderSpreadPicker();
    syncBrandForm();
    initPromoView();
    initLandingView();
    setPromoCount(3);
    $('#sajuAddWrap').hidden = true;
    $('#mixedAddWrap').hidden = true;
    bind();
    applySettings();

    // 저장이 막힌 화면(파일 뷰어·사생활 보호 모드)에서도 멈추지 않고, 그 사실만 알린다
    if (!store.available) {
      const warn = $('#storageWarn');
      if (warn) warn.hidden = false;
      state.storageBlocked = true;
    }

    if (state.unlocked && state.unlocked.tier) {
      enterApp();
    } else {
      $('#gate').hidden = false;
      setTimeout(() => $('#gateCode').focus(), 300);
    }

    // 서비스 워커(오프라인 셸) 등록
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW 등록 실패', e));
      });
    }

    // 앱 설치 안내
    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      if ($('#installBtn')) return;
      const b = el('button', 'icon-btn', '📲');
      b.id = 'installBtn';
      b.title = '홈 화면에 추가';
      b.setAttribute('aria-label', '홈 화면에 추가');
      b.appendChild(el('span', 'icon-label', '설치'));
      b.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        b.remove();
      });
      $('.top-actions').appendChild(b);
    });
  }

  /* ────────────────────────── 📄 PDF 바로 저장 (html2canvas + jsPDF) ──────────────────────────
     인쇄 창(window.print)을 열지 않고 진짜 .pdf 파일을 바로 내려받는다 (v2.3.29).
       · 쪽 단위 지면(분석지 .rpt-page) → 쪽마다 A4 한 장 (saveReportPDF)
       · 상담 요약 종이(#tarotPrintSheet) → 이어 그린 캔버스를 A4 높이마다 나눠 담는다(빈 줄에서 자른다)
     라이브러리는 vendor/ 에 동봉되어 있어 인터넷이 없어도 동작한다. */
  let pdfBusy = false;
  let pdfLibsLoading = null;

  const PDF_LIBS = { h2c: 'vendor/html2canvas.min.js', jspdf: 'vendor/jspdf.umd.min.js' };

  function pdfSleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  function pdfSafeName(s) {
    return String(s == null ? '' : s).replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || '내담자';
  }

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('PDF 라이브러리를 불러오지 못했어요.'));
      document.head.appendChild(s);
    });
  }

  /** html2canvas · jsPDF 를 처음 쓸 때 한 번 불러와 두고 계속 쓴다(동봉 파일에서). */
  function ensurePdfLibs() {
    if (window.html2canvas && window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
    if (!pdfLibsLoading) {
      pdfLibsLoading = (async () => {
        if (!window.html2canvas) await loadScriptOnce(PDF_LIBS.h2c);
        if (!(window.jspdf && window.jspdf.jsPDF)) await loadScriptOnce(PDF_LIBS.jspdf);
        if (!window.html2canvas || !window.jspdf || !window.jspdf.jsPDF) throw new Error('PDF 라이브러리를 읽지 못했어요.');
      })().catch((e) => { pdfLibsLoading = null; throw e; });
    }
    return pdfLibsLoading;
  }

  function waitFontsReady() {
    return new Promise((resolve) => {
      try {
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => resolve()).catch(() => resolve());
        else resolve();
      } catch (e) { resolve(); }
    });
  }

  /** 화면 가운데 진행률 창 — show=false 면 닫는다 */
  function pdfProgress(show, text, ratio) {
    const box = $('#pdfProgress');
    if (!box) return;
    box.hidden = !show;
    const t = $('#pdfProgressText');
    if (text && t) t.textContent = text;
    const fill = $('#pdfProgressFill');
    if (fill) fill.style.width = ratio == null ? '0%' : `${Math.max(0, Math.min(100, Math.round(ratio * 100)))}%`;
  }

  function pdfCapture(el, scale) {
    return window.html2canvas(el, {
      scale: scale || 1.5, useCORS: true, backgroundColor: '#ffffff', logging: false,
      ignoreElements: (n) => !!(n && (n.id === 'pdfProgress' || n.id === 'toast')),
    });
  }

  /** 화면에 지금 떠 있는 풀이(키 없이 나온 기본 풀이 포함)를 PDF 본문 HTML 로 — 안내 문구·버튼은 뺀다 */
  function liveAnswerHTML(sel) {
    const src = $(sel);
    if (!src) return '';
    const clone = src.cloneNode(true);
    $$('.basic-note, .note, .err, .caret, .link, button', clone).forEach((n) => n.remove());
    return clone.innerHTML.trim();
  }

  /** 상호 · 상담사를 " · "로 잇는다 — 비워 둔 것은 빼고 프로그램 이름을 대신 찍지 않는다 */
  function sheetBrandLine(b) {
    return [String(b.name || '').trim(), String(b.counselor || '').trim()].filter(Boolean).join(' · ');
  }

  /** 길게 이어진 종이(#tarotPrintSheet)를 통째로 그려 A4 높이마다 잘라 .pdf 로 저장한다. */
  async function saveLongSheetPdf(sheet, filename) {
    const margin = { top: 16, bottom: 16, left: 15, right: 15 };   // @page tarotpage 와 같다
    const contentW = 210 - margin.left - margin.right;            // 180mm
    const contentH = 297 - margin.top - margin.bottom;            // 265mm
    const scale = 2;
    // 쪽수 어림(진행률 표시용): 180mm 폭 종이를 265mm 높이마다 자른다
    const est = Math.max(1, Math.ceil((sheet.scrollHeight || 1123) / (contentH * 96 / 25.4)));
    pdfProgress(true, `📄 PDF 저장 중… 1/${est}쪽`, 0);
    await ensurePdfLibs();
    await waitFontsReady();
    await pdfSleep(60);
    const canvas = await pdfCapture(sheet, scale);
    const pxPerMm = canvas.width / contentW;
    const pagePx = Math.floor(contentH * pxPerMm);

    // 이어 그린 캔버스에서 빈 줄(흰색에 가까운 가로 줄)을 찾아 자른다 — 글자 줄이 반으로 잘리지 않게
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const blankRow = (y) => {
      let row;
      try { row = ctx.getImageData(0, y, canvas.width, 1).data; } catch (e) { return false; }
      for (let x = 0; x < row.length; x += 32) {
        if (row[x] < 250 || row[x + 1] < 250 || row[x + 2] < 250) return false;
      }
      return true;
    };
    // v2.3.32: 맨 끝의 빈 여백은 쪽으로 세지 않는다 — 캔버스가 A4 높이(min-height)만큼 늘어나
    //   끝에 빈 백지 쪽이 하나 더 붙던 문제. 마지막으로 글자가 있는 줄까지만 자른다.
    let contentBottom = canvas.height;
    while (contentBottom > 1 && blankRow(contentBottom - 1)) contentBottom--;
    const cuts = [0];
    let y = 0;
    while (y < contentBottom) {
      let end = Math.min(contentBottom, y + pagePx);
      if (end < contentBottom) {
        const floor = Math.max(y + Math.floor(pagePx * 0.55), end - Math.floor(pagePx * 0.12));
        for (let probe = end; probe >= floor; probe--) { if (blankRow(probe)) { end = probe; break; } }
      }
      cuts.push(end);
      y = end;
    }
    const total = Math.max(1, cuts.length - 1);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    let added = 0;
    for (let i = 0; i < total; i++) {
      pdfProgress(true, `📄 PDF 저장 중… ${i + 1}/${total}쪽`, i / total);
      await pdfSleep(0);
      const top = cuts[i], bottom = cuts[i + 1];
      const hPx = bottom - top;
      if (hPx <= 0) continue;
      const piece = document.createElement('canvas');
      piece.width = canvas.width;
      piece.height = hPx;
      const pctx = piece.getContext('2d');
      pctx.fillStyle = '#ffffff';
      pctx.fillRect(0, 0, piece.width, piece.height);
      pctx.drawImage(canvas, 0, top, canvas.width, hPx, 0, 0, canvas.width, hPx);
      const img = piece.toDataURL('image/jpeg', 0.92);
      if (added > 0) pdf.addPage([210, 297], 'portrait');
      pdf.addImage(img, 'JPEG', margin.left, margin.top, contentW, hPx / pxPerMm, undefined, 'FAST');
      added++;
      piece.width = 0; piece.height = 0;
    }
    canvas.width = 0; canvas.height = 0;
    pdfProgress(true, '📄 PDF 파일을 저장하고 있어요…', 1);
    await pdfSleep(30);
    pdf.save(filename);
    return { pages: added || total, filename };
  }

  /** 상담 요약 종이를 채워 .pdf 로 저장 — 버튼 잠금·진행률·오류 안내를 한 곳에서 한다 */
  async function saveSheetAsPdf(buildHtml, filename, btn) {
    if (pdfBusy) return;
    const sheet = $('#tarotPrintSheet');
    if (!sheet) return;
    pdfBusy = true;
    const oldLabel = btn ? btn.textContent : '';
    const oldAria = sheet.getAttribute('aria-hidden');
    try {
      sheet.innerHTML = buildHtml();
      sheet.setAttribute('aria-hidden', 'false');
      if (btn) { btn.disabled = true; btn.textContent = '📄 PDF 저장 중…'; }
      document.body.classList.add('pdf-capturing');
      await pdfSleep(40);
      const r = await saveLongSheetPdf(sheet, filename);
      toast(`📄 ${r.filename} 을(를) 저장했어요 (${r.pages}쪽). 다운로드 폴더를 확인해 주세요.`);
    } catch (e) {
      console.error(e);
      toast('PDF를 만들지 못했어요: ' + (e.message || e));
    } finally {
      document.body.classList.remove('pdf-capturing');
      pdfProgress(false);
      sheet.setAttribute('aria-hidden', oldAria == null ? 'true' : oldAria);
      if (btn) { btn.disabled = false; btn.textContent = oldLabel || '📄 PDF 파일 저장'; }
      pdfBusy = false;
    }
  }

  /** 타로 / 통합 결과 → 📄 PDF 파일 저장 */
  function printTarotResult(mode) {
    const st = mode === 'tarot' ? state.tarot : state.mixed;
    if (!st) { toast('먼저 풀이를 완성해 주세요.'); return; }
    const bodyHtml = (st.answer || '').trim() ? renderMD(st.answer) : liveAnswerHTML(mode === 'tarot' ? '#tarotAnswer' : '#mixedAnswer');
    if (!bodyHtml) { toast('먼저 풀이를 완성해 주세요.'); return; }
    const btn = $(mode === 'tarot' ? '#tarotPdf' : '#mixedPdf');
    const filename = `${mode === 'tarot' ? '타로상담' : '사주타로상담'}_${todayStr()}.pdf`;
    saveSheetAsPdf(() => {
      const b = window.Brand.normalize(state.settings.brand);
      const brandLine = sheetBrandLine(b);
      const view = st.spreadView || st.spread;
      const title = (view && view.name) || '타로 상담 리포트';
      const cardsHtml = (st.drawn || []).map((d, i) => {
        const pos = (view && view.positions && view.positions[i]) ? view.positions[i].name : `${i + 1}번`;
        return `<div class="tps-card${d.reversed ? ' rev' : ''}">
          <img src="${esc(cardImage(d.card))}" alt="${esc(d.card.name)}" />
          <div class="tps-card-pos">${esc(pos)}</div>
          <div class="tps-card-name">${esc(d.card.name)}${d.reversed ? ' (역)' : ''}</div>
        </div>`;
      }).join('');
      const storyHtml = (st.story || st.question)
        ? `<div class="tps-story">${st.story ? `<div><b>사연:</b> ${esc(st.story)}</div>` : ''}${st.question ? `<div><b>질문:</b> ${esc(st.question)}</div>` : ''}</div>`
        : '';
      const followHtml = (st.followups || []).length
        ? `<div class="tps-follow"><h2>추가 질문과 답</h2>${st.followups.map((f) => `<div class="tps-follow-q">Q. ${esc(f.q)}</div><div class="tps-body">${renderMD(f.a || '')}</div>`).join('')}</div>`
        : '';
      const today = new Date().toLocaleDateString('ko-KR');
      // 통합 상담 PDF — 사주 계산 기준도 명식 대신 한 줄로 적는다 (v2.3.33)
      const basis = (mode === 'mixed' && (st.people || []).length && window.Saju.calcBasisText)
        ? Array.from(new Set(st.people.map((p) => window.Saju.calcBasisText({
          jasiMode: p.jasiMode, timeAdjust: p.timeAdjust, timeMode: p.timeMode, hourUnknown: p.hourUnknown,
          applied: (p.timeMode === 'sijin' || p.hourUnknown) ? false : undefined,
        })))).join(' · ')
        : '';
      return `
        <div class="tps-head">
          <div>
            ${brandLine ? `<div class="tps-brand">${esc(brandLine)}</div>` : ''}
            <h1 class="tps-title">${esc(title)}</h1>
          </div>
          <div class="tps-meta">${esc(today)}</div>
        </div>
        ${storyHtml}
        ${basis ? `<div class="tps-basis">${esc(basis)}</div>` : ''}
        ${cardsHtml ? `<div class="tps-cards">${cardsHtml}</div>` : ''}
        <div class="tps-body">${bodyHtml}</div>
        ${followHtml}
        <div class="tps-foot">${brandLine ? esc(brandLine) + ' · ' : ''}이 풀이는 마음을 돌아보는 참고용이에요.</div>`;
    }, filename, btn);
  }

  /** 사주 상담 결과 → 📄 PDF 파일 저장 (명식 요약 + 풀이 + 추가 질문) */
  function printSajuResult() {
    const st = state.saju;
    const bodyHtml = st ? ((st.answer || '').trim() ? renderMD(st.answer) : liveAnswerHTML('#sajuAnswer')) : '';
    if (!st || !bodyHtml) { toast('먼저 풀이를 받아 주세요.'); return; }
    const btn = $('#sajuPdf');
    const who = pdfSafeName((st.analyses && st.analyses[0] && st.analyses[0].name) || (st.people && st.people[0] && st.people[0].name) || '사주');
    const filename = `사주상담_${who}_${todayStr()}.pdf`;
    saveSheetAsPdf(() => {
      const b = window.Brand.normalize(state.settings.brand);
      const brandLine = sheetBrandLine(b);
      const title = ($('#sajuTitle') && $('#sajuTitle').textContent.trim()) || '사주 풀이';
      const chart = chartText(st.analyses || []);
      const followHtml = (st.followups || []).length
        ? `<div class="tps-follow"><h2>추가 질문과 답</h2>${st.followups.map((f, i) => `<div class="tps-follow-q">Q${i + 1}. ${esc(f.q)}</div><div class="tps-body">${renderMD(f.a || '')}</div>`).join('')}</div>`
        : '';
      const today = new Date().toLocaleDateString('ko-KR');
      return `
        <div class="tps-head">
          <div>
            ${brandLine ? `<div class="tps-brand">${esc(brandLine)}</div>` : ''}
            <h1 class="tps-title">${esc(title)}</h1>
          </div>
          <div class="tps-meta">${esc(today)}</div>
        </div>
        ${st.concern ? `<div class="tps-story"><div><b>고민:</b> ${esc(st.concern)}</div></div>` : ''}
        ${chart ? `<h2>사주 명식</h2><div class="tps-chart">${esc(chart)}</div>` : ''}
        <div class="tps-body">${bodyHtml}</div>
        ${followHtml}
        <div class="tps-foot">${brandLine ? esc(brandLine) + ' · ' : ''}이 풀이는 마음을 돌아보는 참고용이에요.</div>`;
    }, filename, btn);
  }

  /* ────────────────────────── 상담 타이머 ────────────────────────── */
  function initTimer() {
    const btn = $('#btnTimer');
    const pop = $('#timerPop');
    const disp = $('#timerDisplay');
    const clock = $('#timerClock');
    const stateText = $('#timerStateText');
    const inp = $('#timerMinInput');
    const toggleBtn = $('#timerToggle');
    if (!btn || !pop) return;

    let totalSec = 10 * 60;
    let leftSec = totalSec;
    let iv = null;

    function fmt(sec) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    function beep() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        [0, 0.28, 0.56].forEach((offset) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 880;
          g.gain.setValueAtTime(0.12, ctx.currentTime + offset);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.22);
          osc.connect(g); g.connect(ctx.destination);
          osc.start(ctx.currentTime + offset);
          osc.stop(ctx.currentTime + offset + 0.23);
        });
      } catch (_) {}
    }

    function paint() {
      const t = fmt(leftSec);
      if (disp) disp.textContent = t;
      if (clock) clock.textContent = t;
      btn.classList.toggle('running', !!iv);
      btn.classList.toggle('done', !iv && leftSec === 0);
      if (stateText) stateText.textContent = iv ? '진행 중' : (leftSec === 0 ? '시간 종료' : '대기 중');
      if (toggleBtn) toggleBtn.textContent = iv ? '⏸ 일시정지' : '▶ 시작';
    }

    function stop() {
      if (iv) { clearInterval(iv); iv = null; }
      paint();
    }

    function setMinutes(min) {
      const m = Math.max(1, Math.min(180, Math.round(Number(min) || 10)));
      stop();
      totalSec = m * 60;
      leftSec = totalSec;
      if (inp) inp.value = String(m);
      paint();
    }

    btn.addEventListener('click', () => {
      const open = pop.hidden;
      pop.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
    const closeBtn = $('#timerClose');
    if (closeBtn) closeBtn.addEventListener('click', () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); });

    $$('.timer-preset', pop).forEach((p) => {
      p.addEventListener('click', () => setMinutes(p.dataset.min));
    });
    const minusBtn = $('#timerMinus');
    const plusBtn = $('#timerPlus');
    if (minusBtn) minusBtn.addEventListener('click', () => setMinutes((Number(inp.value) || 10) - 1));
    if (plusBtn) plusBtn.addEventListener('click', () => setMinutes((Number(inp.value) || 10) + 1));
    if (inp) inp.addEventListener('change', () => setMinutes(inp.value));

    if (toggleBtn) toggleBtn.addEventListener('click', () => {
      if (iv) { stop(); return; }
      if (leftSec <= 0) leftSec = totalSec;
      iv = setInterval(() => {
        if (leftSec > 0) leftSec--;
        paint();
        if (leftSec === 0) {
          stop();
          beep();
          toast('⏱️ 설정한 상담 시간이 끝났어요!');
        }
      }, 1000);
      paint();
    });

    const resetBtn = $('#timerReset');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      stop();
      leftSec = totalSec;
      paint();
    });

    paint();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
