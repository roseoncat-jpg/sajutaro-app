/*!
 * brand.js — 내 브랜드 설정과 표지 (v2.0)
 * ---------------------------------------------------------------------------
 *  · 표시 브랜드명·상담사 닉네임·포인트 색·표지·종이 톤·본문 글씨·폰트를 한곳에서.
 *  · 표지는 기본 10종 + 내가 올린 이미지 여러 장(갤러리)을 골라 쓸 수 있고,
 *    고른 표지 위에 '내담자 이름 + 주제 리포트 + 브랜드/상담사' 글자가 자동으로 들어갑니다.
 *  · 값은 이 브라우저(localStorage)에만 저장됩니다. 서버로 보내지 않습니다.
 * ---------------------------------------------------------------------------
 */
(function (root) {
  'use strict';

  const DEFAULT = {
    // 상호명은 비워 두는 것이 기본 — 프로그램 이름이나 예시 이름을 대신 찍지 않는다 (v2.3.29)
    name: '',
    counselor: '상담사',
    point: '#e8c07d',
    cover: '#1b1420',
    paper: '#fbf7ef',
    ink: '#2a2430',
    font: 'myeongjo',
    coverId: 'hanji',      // 기본 표지 또는 내가 올린 표지 id
    coverText: '',         // 표지 글씨 색 (비우면 표지마다 맞는 색)
    covers: [],            // 내가 올린 표지 [{id, name, data}]
    coverImg: '',          // 예전 버전 호환
    greeting: '',          // 짧은 인사말 — 표지 다음 첫 쪽 (v2.3.34)
    closing: '',           // 마지막 안내문 — 리포트 끝 (v2.3.34)
    logo: '',              // 내 로고 이미지 (data URL, 최대 240×240, v2.3.34)
  };

  const FONTS = [
    { id: 'myeongjo', name: '고운명조 (추천)', stack: "'Gowun Batang','Nanum Myeongjo','Noto Serif KR','Batang','바탕',serif", note: '품격 있는 사주 분석지 기본 명조' },
    { id: 'gothic', name: '고딕 (깔끔)', stack: "'Noto Sans KR','Pretendard','Apple SD Gothic Neo','Malgun Gothic','맑은 고딕',system-ui,sans-serif", note: '읽기 편한 기본 고딕' },
    { id: 'noto', name: '본명조 (차분)', stack: "'Noto Serif KR','Nanum Myeongjo','Gowun Batang','Batang',serif", note: '차분하고 단정한 명조' },
    { id: 'nanum', name: '나눔고딕 (부드러움)', stack: "'Nanum Gothic','Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif", note: '부드럽고 둥근 고딕' },
    { id: 'jeju', name: '나눔명조 (고전)', stack: "'Nanum Myeongjo','Jeju Myeongjo','Gowun Batang','Batang',serif", note: '옛 책 같은 고전 느낌' },
    { id: 'system', name: '기기 기본', stack: "system-ui,-apple-system,'Segoe UI','Malgun Gothic',sans-serif", note: '설치된 폰트 그대로' },
  ];

  /* 기본 제공 표지 10종 — 일러스트 4종 + 고급 인쇄물 느낌의 그라데이션과 색 배합 */
  const COVERS = [
    { id: 'plum_ivory', name: '금박 매화', img: 'assets/covers/plum_ivory.webp', bg: 'radial-gradient(110% 85% at 50% 15%, #fbf5e6 0%, #f1e4c9 52%, #e2cfa8 100%)', ink: '#32261a', point: '#9a732a', dark: false, sub: '한지·금박 매화' },
    { id: 'peony_gold', name: '모란과 금빛 양', img: 'assets/covers/peony_gold.webp', bg: 'radial-gradient(110% 85% at 50% 15%, #fff3eb 0%, #f7d9c9 55%, #ebc0aa 100%)', ink: '#3c211b', point: '#b25838', dark: false, sub: '모란꽃·금박' },
    { id: 'navy_astrolabe', name: '네이비 혼천의', img: 'assets/covers/navy_astrolabe.webp', bg: 'radial-gradient(130% 100% at 50% 18%, #1d2f4f 0%, #101b33 60%, #091020 100%)', ink: '#f2d9a6', point: '#e2b768', dark: true, sub: '남색·천문도' },
    { id: 'mint_cranes', name: '연옥 민트 쌍학', img: 'assets/covers/mint_cranes.webp', bg: 'linear-gradient(180deg, #dff0ea 0%, #eef7f3 60%, #f5faf7 100%)', ink: '#1e3a34', point: '#4f7d70', dark: false, sub: '민트·금박 해' },
    { id: 'hanji', name: '한지', bg: 'radial-gradient(110% 85% at 50% 15%, #fbf5e6 0%, #f1e4c9 52%, #e2cfa8 100%)', ink: '#32261a', point: '#9a732a', dark: false, sub: '전통 한지' },
    { id: 'blackgold', name: '먹과 금', bg: 'radial-gradient(130% 100% at 50% 18%, #2e241b 0%, #191310 55%, #0d0a09 100%)', ink: '#f2d9a6', point: '#e2b768', dark: true, sub: '검정·금' },
    { id: 'watercolor', name: '로즈 살구', bg: 'radial-gradient(120% 100% at 20% 14%, #fff1ec 0%, #f7d6cb 52%, #e8b8aa 100%)', ink: '#462826', point: '#b36258', dark: false, sub: '분홍·로즈골드' },
    { id: 'white', name: '아이보리', bg: 'linear-gradient(180deg, #ffffff 0%, #fcfaf5 60%, #f3eee4 100%)', ink: '#29222e', point: '#8b7752', dark: false, sub: '단정한 여백' },
    { id: 'night', name: '밤하늘', bg: 'radial-gradient(130% 100% at 70% 18%, #352c5b 0%, #201e3e 55%, #131428 100%)', ink: '#f1eafc', point: '#cbb7f4', dark: true, sub: '남색·금별' },
    { id: 'sage', name: '비취', bg: 'linear-gradient(155deg, #f2f6ef 0%, #e0ead9 55%, #cedcc5 100%)', ink: '#2b382a', point: '#557552', dark: false, sub: '차분한 비취' },
  ];

  const TOPIC_REPORT = {
    comprehensive: { title: '사주 종합 리포트', short: '종합' },
    money: { title: '사주 재물운 리포트', short: '재물운' },
    love: { title: '사주 애정운 리포트', short: '애정운' },
    work: { title: '사주 직업운 리포트', short: '직업운' },
    health: { title: '사주 건강운 리포트', short: '건강운' },
    people: { title: '사주 대인관계운 리포트', short: '대인관계운' },
    reunion: { title: '사주 재회운 리포트', short: '재회운' },
    one: { title: '사주 고민 한 가지 리포트', short: '고민 한 가지' },
    couple: { title: '2인 궁합 리포트', short: '2인 궁합' },
  };

  function normalize(b) {
    const out = Object.assign({}, DEFAULT, b || {});
    if (!FONTS.some((f) => f.id === out.font)) out.font = 'myeongjo';
    if (!/^#[0-9a-fA-F]{6}$/.test(out.point || '')) out.point = DEFAULT.point;
    if (!/^#[0-9a-fA-F]{6}$/.test(out.cover || '')) out.cover = DEFAULT.cover;
    if (!/^#[0-9a-fA-F]{6}$/.test(out.paper || '')) out.paper = DEFAULT.paper;
    if (!/^#[0-9a-fA-F]{6}$/.test(out.ink || '')) out.ink = DEFAULT.ink;
    out.name = String(out.name || '').trim().slice(0, 24);
    out.counselor = String(out.counselor || '').trim().slice(0, 20) || DEFAULT.counselor;
    // 예전 버전: coverImg 한 장 → 갤러리 첫 표지로 옮긴다
    out.covers = Array.isArray(out.covers) ? out.covers.filter((c) => c && /^data:image\//.test(c.data || '')) : [];
    if (out.coverImg && /^data:image\//.test(out.coverImg) && !out.covers.some((c) => c.data === out.coverImg)) {
      out.covers.unshift({ id: 'c-old', name: '내 표지 1', data: out.coverImg });
    }
    out.coverImg = '';
    out.covers = out.covers.slice(0, 12);
    const ids = COVERS.map((c) => c.id).concat(out.covers.map((c) => c.id));
    if (!ids.includes(out.coverId)) out.coverId = out.covers[0] ? out.covers[0].id : 'hanji';
    out.coverText = out.coverText && /^#[0-9a-fA-F]{6}$/.test(out.coverText) ? out.coverText : '';
    out.greeting = String(out.greeting || '').trim().slice(0, 200);
    out.closing = String(out.closing || '').trim().slice(0, 200);
    out.logo = /^data:image\//.test(out.logo || '') ? out.logo : '';
    return out;
  }

  function fontOf(id) { return (FONTS.find((f) => f.id === id) || FONTS[0]).stack; }

  function cssVars(b) {
    const brand = normalize(b);
    return {
      '--brand-point': brand.point,
      '--brand-cover': brand.cover,
      '--brand-paper': brand.paper,
      '--brand-ink': brand.ink,
      '--brand-font': fontOf(brand.font),
    };
  }

  /** 브랜드 값을 앱 전체에 입힌다 */
  function apply(b, target) {
    const el = target || (typeof document !== 'undefined' ? document.documentElement : null);
    if (!el) return;
    const brand = normalize(b);
    const vars = cssVars(brand);
    Object.keys(vars).forEach((k) => el.style.setProperty(k, vars[k]));
    el.style.setProperty('--gold', brand.point);
  }

  /* ─────────────── 표지 계산 ─────────────── */
  function luminance(hex) {
    const h = String(hex || '').replace('#', '');
    if (h.length !== 6) return 0.5;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /** 지금 고른 표지의 배경·글씨 색·스크림을 계산한다 */
  function coverPlan(b) {
    const brand = normalize(b);
    const preset = COVERS.find((c) => c.id === brand.coverId) || null;
    const custom = brand.covers.find((c) => c.id === brand.coverId) || null;
    const ink = brand.coverText || (preset ? preset.ink : '#f6efdf');
    const point = preset ? preset.point : brand.point;
    const lightText = luminance(ink) > 0.55;
    const scrim = lightText
      ? 'linear-gradient(180deg, rgba(0,0,0,.32) 0%, rgba(0,0,0,.10) 36%, rgba(0,0,0,.46) 100%)'
      : 'linear-gradient(180deg, rgba(255,255,255,.22) 0%, rgba(255,255,255,.04) 36%, rgba(255,255,255,.32) 100%)';
    const bgImg = custom ? custom.data : (preset && preset.img);
    const style = bgImg
      ? `background-image:${scrim}, url('${bgImg}');background-size:cover;background-position:center;background-repeat:no-repeat;`
      : `background-image:${scrim}, ${preset ? preset.bg : 'linear-gradient(160deg,#fbf5e6,#e2cfa8)'};background-size:cover;`;
    return {
      isImage: !!bgImg, preset, custom, ink, point, lightText, scrim, style,
      shadow: lightText ? '0 2px 14px rgba(0,0,0,.55)' : '0 1px 8px rgba(255,255,255,.45)',
      panel: lightText ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.36)',
      line: lightText ? 'rgba(242,217,166,.38)' : 'rgba(138,106,42,.34)',
    };
  }

  const GAN = '甲乙丙丁戊己庚辛壬癸';
  const JI = '子丑寅卯辰巳午未申酉戌亥';
  /** 해 간지 — 2026 丙午, 2027 丁未 */
  function yearGanzhi(year) {
    if (root.Saju && root.Saju.yearGanzhi) return root.Saju.yearGanzhi(year);
    const y = Math.round(+year);
    return GAN[((y - 4) % 10 + 10) % 10] + JI[((y - 4) % 12 + 12) % 12];
  }
  /** 한자 간지의 한글 독음 — 丁未 → 정미 */
  function koHanja(text) {
    if (root.Saju && root.Saju.koHanja) return root.Saju.koHanja(text);
    const KO = '갑을병정무기경신임계';
    const JIKO = '자축인묘진사오미신유술해';
    return String(text == null ? '' : text).split('').map((c) => {
      const i = GAN.indexOf(c); if (i >= 0) return KO[i];
      const j = JI.indexOf(c); if (j >= 0) return JIKO[j];
      return c;
    }).join('');
  }

  /** 표지 위에 올리는 글자 — 신년운세면 기준 연도를 넣는다 */
  function coverText(brand, opts) {
    const b = normalize(brand);
    const o = opts || {};
    const topicKey = o.topic === 'couple' ? 'couple' : (TOPIC_REPORT[o.topic] ? o.topic : 'comprehensive');
    const t = TOPIC_REPORT[topicKey];
    const yr = o.year ? Math.round(+o.year) : 0;
    const annual = !!o.annual && yr > 0;
    const gz = annual ? (o.ganzhi || yearGanzhi(yr)) : '';
    return {
      brand: b.name,
      counselor: b.counselor,
      name: o.name ? `${o.name}님` : '내담자님',
      title: annual ? `${yr}년 ${koHanja(gz)}(${gz}) 신년운세 분석지` : t.title,
      short: annual ? `${t.short} 신년운세` : t.short,
      topicKey,
      annual,
      year: annual ? yr : 0,
      ganzhi: gz,
    };
  }

  /* ─────────────── 실시간 미리보기 ─────────────── */
  function previewHTML(brand, sample) {
    const b = normalize(brand);
    const s = Object.assign({
      name: '김하늘', birth: '양력 1985년 4월 15일 09:30 · 여성',
      topic: 'comprehensive', count: 66,
      body: '사주는 태어난 해·달·날·시를 여덟 글자로 적은 지도입니다. 많은 기운은 무기로 쓰고, 적은 기운은 생활로 채우면 됩니다.',
    }, sample || {});
    const plan = coverPlan(b);
    const txt = coverText(b, { name: s.name, topic: s.topic, annual: s.annual, year: s.year, ganzhi: s.ganzhi });
    return `<div class="bp-wrap" style="--bp-point:${plan.point};--bp-cover:${b.cover};--bp-paper:${b.paper};--bp-ink:${b.ink};--bp-font:${fontOf(b.font)};--bp-cover-ink:${plan.ink};--bp-cover-line:${plan.line};--bp-cover-panel:${plan.panel};--bp-shadow:${plan.shadow}">
      <div class="bp-cover" style="${plan.style}">
        <div class="bp-cover-frame">
          <div class="bp-cover-top"><span class="bp-brand">${escapeHtml(txt.brand)}</span><span class="bp-counselor">명리 분석서</span></div>
          <div class="bp-cover-mid">
            <div class="bp-ornament"><span></span><i>☾</i><span></span></div>
            <div class="bp-name">${escapeHtml(txt.name)}</div>
            <div class="bp-title">${escapeHtml(txt.title)}</div>
            <div class="bp-topic">${escapeHtml(txt.short)} · ${escapeHtml(String(s.count))}쪽</div>
            <div class="bp-ornament small"><span></span><i>◇</i><span></span></div>
          </div>
          <div class="bp-cover-bottom">
            <div class="bp-line">${escapeHtml(s.birth)}</div>
            <div class="bp-line small">${escapeHtml(txt.counselor === txt.brand ? txt.brand : `${txt.brand} · ${txt.counselor}`)}</div>
          </div>
        </div>
      </div>
      <div class="bp-paper" style="--bp-font:${fontOf(b.font)}">
        <div class="bp-paper-head"><span>${escapeHtml(b.name)}</span><span>제1장 원국과 오행</span></div>
        <div class="bp-h">큰 나무의 사주</div>
        <p>${escapeHtml(s.body)}</p>
        <p class="bp-dim">많은 기운은 무기로, 적은 기운은 생활로 채우세요.</p>
        <div class="bp-foot"><span>${escapeHtml(b.counselor)}</span><span>1 / ${escapeHtml(String(s.count))}</span></div>
      </div>
    </div>`;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /**
   * 고른 이미지 파일을 표지 배경으로 쓸 수 있게 줄여 dataURL 로 만든다.
   * (폰 사진 원본은 localStorage 에 다 들어가지 않으므로 줄인다)
   */
  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!file) { reject(new Error('이미지를 고르지 않았어요.')); return; }
      if (!/^image\//.test(file.type)) { reject(new Error('이미지 파일만 쓸 수 있어요. (JPG·PNG)')); return; }
      if (file.size > 15 * 1024 * 1024) { reject(new Error('이미지가 너무 커요. 15MB 이하로 골라 주세요.')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 1100, maxH = 1550;
          let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          const scale = Math.min(1, maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          cx.drawImage(img, 0, 0, w, h);
          const data = cv.toDataURL('image/jpeg', 0.8);
          URL.revokeObjectURL(url);
          resolve(data);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했어요. 다른 파일로 해 보세요.')); };
      img.src = url;
    });
  }

  /** 내 로고 이미지 — 최대 240×240으로 줄여 dataURL 로 만든다 (JPG·PNG · 15MB 이하) */
  function readLogo(file) {
    return new Promise((resolve, reject) => {
      if (!file) { reject(new Error('이미지를 고르지 않았어요.')); return; }
      if (!/^image\//.test(file.type)) { reject(new Error('이미지 파일만 쓸 수 있어요. (JPG·PNG)')); return; }
      if (file.size > 15 * 1024 * 1024) { reject(new Error('이미지가 너무 커요. 15MB 이하로 골라 주세요.')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 240, maxH = 240;
          let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          const scale = Math.min(1, maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          const data = cv.toDataURL('image/png');
          URL.revokeObjectURL(url);
          resolve({ data, width: w, height: h });
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했어요. 다른 파일로 해 보세요.')); };
      img.src = url;
    });
  }

  const Brand = {
    DEFAULT, FONTS, COVERS, TOPIC_REPORT, yearGanzhi, koHanja,
    normalize, fontOf, cssVars, apply, coverPlan, coverText, previewHTML, readImage, readLogo, luminance,
  };
  root.Brand = Brand;
  if (typeof module !== 'undefined' && module.exports) module.exports = Brand;
})(typeof window !== 'undefined' ? window : globalThis);
