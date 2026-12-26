/*!
 * report.js — 60~80쪽 프리미엄 사주 분석지 생성기 (v2.0)
 * ---------------------------------------------------------------------------
 *  · 만세력 계산값 하나로 표지·목차·원국표·오행 도표·십신·대운·세운·월운·
 *    아홉 가지 주제·처방·맺음말까지 쪽을 만듭니다.
 *  · 서버 없이 브라우저에서 만들고, 인쇄용 CSS(@page A4)로 PDF 저장·인쇄,
 *    HTML 파일 저장까지 합니다. (80쪽을 그림으로 바꾸지 않아 폰에서도 가볍습니다)
 *  · 내 브랜드 설정(이름·상담사·색·폰트·표지 이미지)을 그대로 입습니다.
 * ---------------------------------------------------------------------------
 */
(function (root) {
  'use strict';

  const S = () => root.Saju;
  const T = () => root.ReportText;

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const pad2 = (n) => String(n).padStart(2, '0');

  const STEM_EL = { 甲: '목', 乙: '목', 丙: '화', 丁: '화', 戊: '토', 己: '토', 庚: '금', 辛: '금', 壬: '수', 癸: '수' };
  const SHENG = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' };
  const KE = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' };
  const MAKES_ME = { 목: '수', 화: '목', 토: '화', 금: '토', 수: '금' };
  const CONTROLS_ME = { 목: '금', 화: '수', 토: '목', 금: '화', 수: '토' };

  const DM_LABEL = { 甲: '갑목', 乙: '을목', 丙: '병화', 丁: '정화', 戊: '무토', 己: '기토', 庚: '경금', 辛: '신금', 壬: '임수', 癸: '계수' };

  /* ────────────────────────── 한자 병기 ──────────────────────────
     한자를 모르는 독자가 대부분이라, 분석지 글에 천간·지지 한자가 나오면
     반드시 한글 독음을 함께 적는다. 예: 丙午 → 병오(丙午) */
  const HANJA_KO = {
    甲: '갑', 乙: '을', 丙: '병', 丁: '정', 戊: '무', 己: '기', 庚: '경', 辛: '신', 壬: '임', 癸: '계',
    子: '자', 丑: '축', 寅: '인', 卯: '묘', 辰: '진', 巳: '사', 午: '오', 未: '미', 申: '신', 酉: '유', 戌: '술', 亥: '해',
  };
  const HANJA_RUN = /[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥]+/g;
  function hanjaReading(run) {
    return run.split('').map((c) => HANJA_KO[c] || c).join('');
  }
  /** 글자 사이의 한자 묶음에 한글 독음을 붙인다 — 이미 병기된 한글(한자)·한자(한글)는 그대로 둔다 */
  function annotateHanjaText(text) {
    return String(text).replace(HANJA_RUN, (m, offset, whole) => {
      const before = whole.slice(0, offset);
      const after = whole.slice(offset + m.length);
      if (/[가-힣]\s*\($/.test(before) && after.startsWith(')')) return m;
      if (/^\([가-힣\s·]+\)/.test(after)) return m;
      return `${hanjaReading(m)}(${m})`;
    });
  }
  /** HTML 본문에서 태그 밖의 글에만 한자 병기를 적용한다 */
  function annotateHanjaHTML(html) {
    if (html == null) return html;
    return String(html).split(/(<[^>]*>)/g).map((part) => (part.charAt(0) === '<' ? part : annotateHanjaText(part))).join('');
  }

  /** 받침 유무에 맞는 조사를 고른다 (나무는 / 불은) */
  function josa(word, withB, withoutB) {
    const w = String(word == null ? '' : word).trim();
    if (!w) return withoutB;
    const code = w.charCodeAt(w.length - 1);
    if (code < 0xac00 || code > 0xd7a3) return withoutB;
    return (code - 0xac00) % 28 ? withB : withoutB;
  }

  const DEFAULT_BRAND = {
    // 상호명은 비워 두는 것이 기본 — 프로그램 이름이나 예시 이름을 대신 찍지 않는다 (v2.3.29)
    name: '', counselor: '상담사', point: '#e8c07d',
    cover: '#1b1420', paper: '#fbf7ef', ink: '#2a2430', font: 'myeongjo',
    coverId: 'hanji', coverText: '', covers: [], coverImg: '',
    greeting: '', closing: '', logo: '',
  };

  /** 짧은 인사말 — 표지 다음 첫 쪽(목차 쪽) 맨 위에 (v2.3.34) */
  function greetingHTML(brand) {
    const b = brand || {};
    const g = String(b.greeting || '').trim();
    if (!g) return '';
    const who = brandLine(b);
    return `<div class="rpt-greeting"><span class="rpt-greeting-t">인사말</span><p>${esc(g).replace(/\n/g, '<br />')}</p>${who ? `<p class="rpt-greeting-sign">— ${esc(who)}</p>` : ''}</div>`;
  }

  /** 마지막 안내문과 로고 — 맨 마지막 쪽 맨 아래에 (v2.3.34) */
  function closingHTML(brand) {
    const b = brand || {};
    const c = String(b.closing || '').trim();
    const logo = b.logo || '';
    if (!c && !logo) return '';
    return `<div class="rpt-closing">${c ? `<div class="rpt-closing-t">마지막 안내</div><p>${esc(c).replace(/\n/g, '<br />')}</p>` : ''}${logo ? `<img class="rpt-closing-logo" src="${esc(logo)}" alt="로고" />` : ''}</div>`;
  }

  /** 머리말·꼬리말·표지에 찍는 "상호 · 상담사" — 비워 둔 것은 빼고 잇는다 */
  function brandLine(brand) {
    const b = brand || {};
    return [String(b.name || '').trim(), String(b.counselor || '').trim()].filter(Boolean).join(' · ');
  }
  /** "○○의 상담사" — 상호를 비워 두면 "상담사"만 */
  function withShop(brand) {
    const b = brand || {};
    const name = String(b.name || '').trim();
    const who = String(b.counselor || '').trim() || '상담사';
    return name ? `${name}의 ${who}` : who;
  }

  const FONT_STACK = {
    myeongjo: "'Gowun Batang','Nanum Myeongjo','Noto Serif KR','Batang','바탕',serif",
    gothic: "'Noto Sans KR','Pretendard','Apple SD Gothic Neo','Malgun Gothic','맑은 고딕',system-ui,sans-serif",
    noto: "'Noto Serif KR','Nanum Myeongjo','Gowun Batang','Batang',serif",
    nanum: "'Nanum Gothic','Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif",
    jeju: "'Nanum Myeongjo','Jeju Myeongjo','Gowun Batang','Batang',serif",
    system: "system-ui,-apple-system,'Segoe UI','Malgun Gothic',sans-serif",
  };

  /* ────────────────────────── 작은 조각들 ────────────────────────── */
  function chip(text, cls) { return `<span class="rpt-chip${cls ? ' ' + cls : ''}">${text}</span>`; }

  function box(title, body, tone) {
    return `<div class="rpt-box${tone ? ' ' + tone : ''}">${title ? `<div class="rpt-box-t">${esc(title)}</div>` : ''}${body}</div>`;
  }

  function lead(text) { return `<p class="rpt-lead">${text}</p>`; }
  function p(text) { return `<p>${text}</p>`; }
  function h3(text) { return `<h3 class="rpt-h3">${esc(text)}</h3>`; }
  function q(text) { return `<p class="rpt-quote">${text}</p>`; }

  function table(head, rows, cls) {
    const th = head.map((h) => `<th>${esc(h)}</th>`).join('');
    const tr = rows.map((r) => `<tr>${r.map((c) => (c && c.html ? `<td class="${c.cls || ''}">${c.html}</td>` : `<td class="${(c && c.cls) || ''}">${esc(c && c.text != null ? c.text : c)}</td>`)).join('')}</tr>`).join('');
    return `<table class="rpt-table${cls ? ' ' + cls : ''}"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
  }

  /* ────────────────────────── 원국표 ────────────────────────── */
  const PILLAR_ORDER = [
    { k: 'hour', label: '시주' },
    { k: 'day', label: '일주' },
    { k: 'month', label: '월주' },
    { k: 'year', label: '연주' },
  ];

  function pillarCells(a) {
    const r = a.r;
    return PILLAR_ORDER.map(({ k, label }) => {
      const d = r.pillarDetails[k];
      if (!d) {
        return { label, empty: true, stem: '·', branch: '·', stemKo: '시간 모름', branchKo: '', el: { stem: '', branch: '' }, tenGod: '', hidden: '', stage: '', sals: '' };
      }
      const tg = r.tenGods[k] || {};
      const sal = r.sals[k] || {};
      const hidden = Object.values(d.hidden || {}).filter(Boolean).join(' ');
      return {
        label, empty: false,
        stem: d.stem, branch: d.branch, stemKo: d.stemKo, branchKo: d.branchKo,
        el: d.element, tenGod: `${tg.stem || ''}${tg.branch ? ' / ' + tg.branch : ''}`,
        hidden, stage: d.stage, sals: [sal.sal12, ...(sal.special || [])].filter(Boolean).join(' · '),
      };
    });
  }

  function pillarTable(a) {
    const cells = pillarCells(a);
    const head = ['', ...cells.map((c) => c.label)];
    const row = (name, fn) => [name, ...cells.map((c) => ({ html: fn(c) }))];
    const elCls = (e) => 'rpt-el-' + (e || 'none');
    const rows = [
      row('천간', (c) => (c.empty ? '<span class="rpt-dim">·</span>' : `<b class="${elCls(c.el.stem)}">${esc(c.stemKo)}(${esc(c.stem)})</b>`)),
      row('지지', (c) => (c.empty ? '<span class="rpt-dim">·</span>' : `<b class="${elCls(c.el.branch)}">${esc(c.branchKo)}(${esc(c.branch)})</b>`)),
      row('오행', (c) => (c.empty ? '·' : `${esc(c.el.stem)}·${esc(c.el.branch)}`)),
      row('십성', (c) => esc(c.tenGod || '·')),
      row('지장간', (c) => esc(c.hidden || '·')),
      row('운성', (c) => esc(c.stage || '·')),
      row('신살', (c) => esc(c.sals || '·')),
    ];
    return table(head, rows, 'rpt-pillar-table');
  }

  /* ────────────────────────── 오행 막대·균형표 ────────────────────────── */
  function barsHTML(counts, total, pctMap) {
    const T_ = T();
    return `<div class="rpt-bars">${T_.ELEMENTS.map((e) => {
      const n = counts[e] || 0;
      // 비율은 도넛·균형표와 같은 값(최대잔여법, 합계 100%)을 쓴다
      const pct = pctMap && pctMap[e] != null ? pctMap[e] : (total ? Math.round((n / total) * 100) : 0);
      return `<div class="rpt-bar-row">
        <span class="rpt-bar-label">${T_.EL[e].emoji} ${T_.EL[e].name}</span>
        <span class="rpt-bar-track"><span class="rpt-bar-fill rpt-fill-${e}" style="width:${Math.max(pct, 2)}%"></span></span>
        <span class="rpt-bar-num">${n}개 · ${pct}%</span>
      </div>`;
    }).join('')}</div>`;
  }

  function balanceTable(a) {
    const T_ = T();
    const pctMap = ohaengPct(a);
    const rows = T_.ELEMENTS.map((e) => {
      const n = a.counts[e] || 0;
      const state = n === 0 ? '없음' : n >= 4 ? '아주 많음' : n >= 3 ? '많음' : n <= 1 ? '적음' : '보통';
      return [T_.EL[e].name, `${n}개`, `${pctMap[e]}%`, state, n >= 3 ? '덜어 내기' : n <= 1 ? T_.EL[e].act.split(',')[0].trim() : '그대로 두기'];
    });
    return table(['오행', '개수', '비율', '상태', '생활에서 할 일'], rows, 'rpt-balance');
  }

  /* ────────────────────────── 오행 상생·상극 도표 ────────────────────────── */
  function svgOhaeng(a) {
    const T_ = T();
    const cx = 300, cy = 208, R = 146;
    const ang = [-90, -18, 54, 126, 198];
    const pos = {};
    T_.ELEMENTS.forEach((e, i) => {
      const rad = (ang[i] * Math.PI) / 180;
      pos[e] = { x: cx + R * Math.cos(rad), y: cy + R * Math.sin(rad) };
    });
    const max = Math.max(...T_.ELEMENTS.map((e) => a.counts[e] || 0));
    const node = (e) => {
      const q = pos[e];
      const n = a.counts[e] || 0;
      const strong = n === max && n > 0;
      const none = n === 0;
      return `<g class="rpt-node${none ? ' is-none' : ''}${strong ? ' is-strong' : ''}">
        <circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="38" class="rpt-node-${e}"/>
        <text x="${q.x.toFixed(1)}" y="${(q.y + 2).toFixed(1)}" class="rpt-node-txt">${T_.EL[e].name}</text>
        <text x="${q.x.toFixed(1)}" y="${(q.y + 19).toFixed(1)}" class="rpt-node-num">${n}</text>
      </g>`;
    };
    const edge = (from, to, kind) => {
      const A = pos[from], B = pos[to];
      const dx = B.x - A.x, dy = B.y - A.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const pad = 40;
      const x1 = A.x + ux * pad, y1 = A.y + uy * pad;
      const x2 = B.x - ux * pad, y2 = B.y - uy * pad;
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"
        class="rpt-edge ${kind}" marker-end="url(#${kind === 'sheng' ? 'arrSheng' : 'arrKe'})"/>`;
    };
    const sheng = T_.ELEMENTS.map((e) => edge(e, SHENG[e], 'sheng')).join('');
    const ke = T_.ELEMENTS.map((e) => edge(e, KE[e], 'ke')).join('');
    return `<div class="rpt-diagram">
      <svg viewBox="0 0 600 420" role="img" aria-label="오행 상생 상극 도표" class="rpt-svg">
        <defs>
          <marker id="arrSheng" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" class="rpt-arr-sheng"/>
          </marker>
          <marker id="arrKe" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" class="rpt-arr-ke"/>
          </marker>
        </defs>
        <circle cx="${cx}" cy="${cy}" r="${R}" class="rpt-ring"/>
        ${sheng}${ke}
        ${T_.ELEMENTS.map(node).join('')}
        <text x="${cx}" y="${cy - 8}" class="rpt-center-txt">상생 · 상극</text>
        <text x="${cx}" y="${cy + 14}" class="rpt-center-sub">${esc(a.dm.el)} 중심</text>
      </svg>
      <div class="rpt-diagram-legend">
        <span><i class="lg-sheng"></i> 둘레 실선 — 서로 돕는 관계(상생)</span>
        <span><i class="lg-ke"></i> 가운데 점선 — 서로 누르는 관계(상극)</span>
        <span>동그라미 숫자는 이 사주에 그 기운이 몇 개 있는지예요.</span>
      </div>
    </div>`;
  }

  /* ────────────────────────── 오행 비율 도넛 차트 ────────────────────────── */
  /**
   * 오행 비율을 SVG 도넛으로 그린다. (막대·상생상극 도표와 같은 오행 색을 쓴다)
   * 비율은 반올림 오차가 없도록 최대잔여법으로 100%를 맞춘다.
   */
  /** 오행 비율(%)을 최대잔여법으로 한 벌만 구한다 — 막대·균형표·도넛이 같은 값을 쓴다 */
  function ohaengPct(a) {
    const out = {};
    for (const x of donutParts(a)) out[x.e] = x.pct;
    return out;
  }

  function donutParts(a) {
    const T_ = T();
    const total = a.total || 1;
    const raw = T_.ELEMENTS.map((e) => {
      const n = a.counts[e] || 0;
      return { e, n, exact: (n / total) * 100 };
    });
    const pct = raw.map((x) => Math.floor(x.exact));
    let rest = 100 - pct.reduce((s, v) => s + v, 0);
    const order = raw.map((x, i) => ({ i, frac: x.exact - Math.floor(x.exact) })).sort((p, q) => q.frac - p.frac || p.i - q.i);
    for (let k = 0; k < rest && order.length; k++) pct[order[k % order.length].i]++;
    return raw.map((x, i) => ({ e: x.e, n: x.n, pct: pct[i] }));
  }

  function svgDonut(a) {
    const T_ = T();
    const parts = donutParts(a);
    const cx = 160, cy = 160, r = 108, sw = 46;
    const C = 2 * Math.PI * r;
    const gap = parts.filter((x) => x.n > 0).length > 1 ? 5 : 0;
    let acc = 0;
    const arcs = parts.map((x) => {
      const len = (x.pct / 100) * C;
      const start = acc;
      acc += len;
      if (!x.n) return '';
      const dash = Math.max(len - gap, 1);
      return `<circle class="rpt-donut-seg rpt-donut-${x.e}" cx="${cx}" cy="${cy}" r="${r}"
        stroke-width="${sw}" stroke-dasharray="${dash.toFixed(2)} ${(C - dash).toFixed(2)}"
        stroke-dashoffset="${(-start).toFixed(2)}" />`;
    }).join('');
    // 조각 위 퍼센트 (8% 이상만 — 글씨가 겹치지 않게)
    let acc2 = 0;
    const labels = parts.map((x) => {
      const len = (x.pct / 100) * C;
      const mid = acc2 + len / 2;
      acc2 += len;
      if (!x.n || x.pct < 8) return '';
      const ang = (mid / C) * 2 * Math.PI - Math.PI / 2;
      const lx = cx + Math.cos(ang) * r;
      const ly = cy + Math.sin(ang) * r;
      return `<text class="rpt-donut-num" x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}">${x.pct}%</text>`;
    }).join('');
    const top = parts.slice().sort((p, q) => q.n - p.n)[0];
    return `<div class="rpt-donut-wrap">
      <svg viewBox="0 0 320 320" role="img" aria-label="오행 비율 도넛 차트" class="rpt-donut">
        <g transform="rotate(-90 ${cx} ${cy})">
          <circle class="rpt-donut-track" cx="${cx}" cy="${cy}" r="${r}" stroke-width="${sw}" />
          ${arcs}
        </g>
        ${labels}
        <text x="${cx}" y="${cy - 8}" class="rpt-donut-center">${a.total || 0}글자</text>
        <text x="${cx}" y="${cy + 14}" class="rpt-donut-sub">${esc(T_.EL[top.e].name)}이 가장 많음</text>
      </svg>
      <ul class="rpt-donut-legend">
        ${parts.map((x) => `<li>
          <span class="rpt-donut-dot rpt-fill-${x.e}"></span>
          <span class="rpt-donut-name">${esc(T_.EL[x.e].name)}</span>
          <span class="rpt-donut-val">${x.n}개 · <b>${x.pct}%</b></span>
        </li>`).join('')}
      </ul>
    </div>`;
  }

  /* ────────────────────────── 명식 요약 줄 ────────────────────────── */
  function birthLine(a) {
    const r = a.r;
    const kind = r.input.calendar === 'lunar' ? '음력' : '양력';
    const lunar = r.lunar && r.input.calendar !== 'lunar' ? ` (음력 ${r.lunar.month}월 ${r.lunar.day}일${r.lunar.isLeapMonth ? ' 윤달' : ''})` : '';
    const time = r.input.hourUnknown ? '태어난 시간 모름' : `${pad2(r.input.hour)}:${pad2(r.input.minute)}`;
    return `${kind} ${r.solar.year}년 ${r.solar.month}월 ${r.solar.day}일 ${time}${lunar} · ${r.input.gender === '남' ? '남성' : '여성'} · 만 ${r.currentAge}세`;
  }

  function pillarsLine(a) {
    return ['year', 'month', 'day', 'hour']
      .map((k) => (a.r.pillars[k] ? `${a.r.pillars[k]}` : '·'))
      .reverse()
      .join(' ');
  }

  function nameOf(a) { return (a.name || '').trim() || '이름을 밝히지 않은 내담자'; }
  function callName(a) { return (a.name || '').trim() ? (a.name || '').trim() + '님' : '내담자님'; }
  /** 계산 기준 한 줄 — 명식표 아래에 작게 적는다 (v2.3.33) */
  function calcBasisLine(a) {
    const t = root.Saju && root.Saju.calcBasisText ? root.Saju.calcBasisText(a) : '';
    return t ? `<p class="rpt-basis">${esc(t)}</p>` : '';
  }

  function strengthWord(a) {
    return a.strength === 'strong' ? '신강(힘이 센 편)' : a.strength === 'weak' ? '신약(힘이 여린 편)' : '중화(힘이 고른 편)';
  }

  function yongsinText(a) {
    const ys = (a.r.advanced.yongsin || []);
    if (!ys.length) return '아직 뚜렷하지 않아요';
    return ys.map((s) => `${s}(${T().EL[STEM_EL[s]].name})`).join(' · ');
  }

  /* ────────────────────────── 표지 · 목차 ────────────────────────── */
  function coverPage(a, opts, meta) {
    const T_ = T();
    const brand = meta.brand;
    const B = root.Brand;
    const plan = B ? B.coverPlan(brand) : { style: 'background:#1b1420;', ink: '#f6efdf', shadow: 'none', panel: 'rgba(255,255,255,.08)', line: 'rgba(255,255,255,.28)' };
    const txt = B ? B.coverText(brand, { name: nameOf(a), topic: meta.topicKey, annual: meta.annual, year: meta.year, ganzhi: meta.yearGanzhi }) : { brand: brand.name, counselor: brand.counselor, name: nameOf(a) + '님', title: meta.annual ? `${meta.year}년 ${meta.yearGanzhi} 신년운세 분석지` : '사주 종합 리포트', short: (T_.TOPIC[opts.topic] || T_.TOPIC.comprehensive).name }; 
    return {
      kind: 'cover', chapter: '표지',
      html: `<section class="rpt-page rpt-cover" data-page="1" style="${plan.style}--rpt-cover-ink:${plan.ink};--rpt-cover-point:${plan.point || brand.point};--rpt-cover-shadow:${plan.shadow};--rpt-cover-panel:${plan.panel};--rpt-cover-line:${plan.line};--rpt-font:${FONT_STACK[brand.font] || FONT_STACK.myeongjo};">
      <div class="rpt-cover-inner">
        <div class="rpt-cover-frame">
          <div class="rpt-cover-top">
            ${brand.logo ? `<img class="rpt-cover-logo" src="${esc(brand.logo)}" alt="로고" />` : ''}
            <span class="rpt-cover-brand">${esc(txt.brand)}</span>
            <span class="rpt-cover-sub">${meta.annual ? '신년운세 분석서(新年運勢分析書)' : '명리 분석서(命理分析書)'}</span>
          </div>
          <div class="rpt-cover-mid">
            <div class="rpt-cover-ornament"><span></span><i>☾</i><span></span></div>
            <p class="rpt-cover-name">${esc(txt.name)}</p>
            <h1 class="rpt-cover-title">${esc(txt.title)}</h1>
            <p class="rpt-cover-topic">${esc(txt.short)} · ${meta.count}쪽</p>
            <div class="rpt-cover-ornament small"><span></span><i>◇</i><span></span></div>
          </div>
          <div class="rpt-cover-bottom">
            <p class="rpt-cover-line">${esc(pillarsLine(a))}</p>
            <p class="rpt-cover-line small">${esc(birthLine(a))}</p>
            ${[txt.brand, txt.counselor].filter(Boolean).length ? `<p class="rpt-cover-counselor">${esc([txt.brand, txt.counselor].filter(Boolean).join(' · '))}</p>` : ''}
            <p class="rpt-cover-date">${meta.dateText}</p>
          </div>
        </div>
      </div>
    </section>`,
    };
  }

  function tocPage(chapters, meta) {
    const rows = chapters.map((c) => `<li><span class="toc-t">${esc(c.title)}${c.note ? ` ${esc(c.note)}` : ''}</span><span class="toc-d"></span><span class="toc-p">${c.page}</span></li>`).join('');
    return { kind: 'toc', chapter: '목차', body: `
        ${greetingHTML(meta.brand)}
        <h2 class="rpt-h2">목차</h2>
        <p class="rpt-lead">이 분석지는 ${meta.count}쪽입니다. 궁금한 곳부터 펼쳐 보셔도 좋아요. 다만 <b>제1장 원국과 오행</b>은 모든 이야기의 뿌리이니 한 번은 천천히 읽어 보시길 권합니다.</p>
        <ol class="rpt-toc${chapters.length >= 15 ? ' toc-dense' : ''}">${rows}</ol>
        ${box('이 분석지에 대하여', `<p>${meta.brand.name ? esc(meta.brand.name) + '의 ' : ''}${esc(meta.brand.counselor || '상담사')}가 ${esc(callName(meta.a))}의 만세력을 계산해 쓴 분석지입니다. 만세력 계산은 한국 표준시(KST)와 절입 시각을 기준으로 했어요.</p><p>신강약·격국·용신은 계산으로 얻은 참고값입니다. 결론을 밀어붙이는 근거로 쓰지 않고, 생활을 고르는 데 쓰는 지도로 읽어 주세요.</p>${calcBasisLine(meta.a)}`, 'gold')}
      ` };
  }

  function pageHead(meta, chapter) {
    return `<div class="rpt-head"><span>${esc(meta.brand.name)}</span><span>${esc(chapter || '')}</span></div>`;
  }
  function pageFoot(meta) {
    return `<div class="rpt-foot"><span>${esc(brandLine(meta.brand))}</span><span class="rpt-pg"></span></div>`;
  }

  /* ────────────────────────── 본문 쪽 만들기 ────────────────────────── */
  function page(meta, chapter, title, body, opts) {
    return {
      chapter, title, body,
      ai: (opts && opts.ai) || '',
      kind: (opts && opts.kind) || 'body',
      html: '',
    };
  }

  /* ────────────────────────── 제1장 ────────────────────────── */
  function chapter1(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제1장 원국과 오행';

    out.push(page(meta, ch, '원국표 — 여덟 글자의 배치', `
      <h2 class="rpt-h2">원국표</h2>
      ${lead(`사주는 태어난 해·달·날·시를 각각 두 글자로 적은 여덟 글자입니다. 위쪽 두 줄이 하늘의 기운(천간), 아래쪽 두 줄이 땅의 기운(지지)이에요. ${esc(callName(a))}의 원국은 <b>${esc(pillarsLine(a))}</b>입니다.`)}
      ${pillarTable(a)}
      ${calcBasisLine(a)}
      ${box('읽는 법', `<p>시주 → 일주 → 월주 → 연주 순서로 오른쪽에서 왼쪽으로 읽습니다. <b>일주</b>의 위 글자(일간)가 바로 '나'이고, 아래 글자(일지)는 마음 깊은 곳과 배우자 자리입니다. <b>월주</b>는 타고난 계절이자 사회에서 쓰는 힘이에요.</p><p>${esc(callName(a))}의 일간은 <b>${esc(a.r.dayStem)}(${esc(DM_LABEL[a.r.dayStem])})</b>, 일지는 <b>${esc(a.r.dayBranch)}</b>입니다. 이 두 글자가 이 분석지 전체의 중심입니다.</p>`)}
      ${h3('네 기둥이 하는 일')}
      ${p(`<b>연주</b>는 나고 자란 환경과 집안의 결을 봅니다. <b>월주</b>는 부모와 사회, 내가 세상에 나가 쓰는 힘입니다. <b>일주</b>는 나 자신과 마음 깊은 곳, 배우자 자리입니다. <b>시주</b>는 자녀와 후배, 그리고 마음이 향하는 곳을 봅니다.`)}
      ${p(`이 사주는 ${esc(pillarsLine(a))}로 놓여 있습니다. 네 기둥을 나란히 보면 어느 자리에 힘이 몰려 있고 어느 자리가 비었는지 보입니다. 힘이 몰린 자리는 삶에서 자주 쓰게 되는 자리이고, 빈 자리는 스스로 채워야 하는 자리입니다.`)}
      ${box('한 줄 정리', `<p><b>${esc(nameOf(a))}</b> · ${esc(birthLine(a))}<br />원국 ${esc(pillarsLine(a))} · 일간 ${esc(a.r.dayStem)}${esc(T_.EL[a.dm.el].name)} · ${esc(a.animal)}띠</p>`, 'accent')}
    `));

    out.push(page(meta, ch, '오행의 분포 — 무엇이 많고 무엇이 비었나', `
      <h2 class="rpt-h2">오행의 분포</h2>
      ${lead('여덟 글자를 나무·불·흙·쇠·물 다섯 기운으로 나눠 세어 봤습니다. 많은 기운은 타고난 무기이고, 적은 기운은 생활로 채우면 됩니다.')}
      ${barsHTML(a.counts, a.total, ohaengPct(a))}
      ${balanceTable(a)}
      ${p(`여덟 글자를 세는 기준은 천간 넷과 지지 넷, 모두 여덟 개입니다. 태어난 시간을 모르면 시주를 빼고 여섯 개로 셉니다. 그래서 시간을 모르는 사주는 분포가 조금 단순하게 보입니다.`)}
      ${p(`오행 개수는 천간과 지지의 대표 오행만 셉니다. 지지 속에 숨어 있는 지장간(중기·여기)까지 더하면 개수가 달라지므로, 이 분석지의 막대·균형표·도넛은 모두 천간·지지 여덟 글자(시간을 모르면 여섯 글자) 기준으로 통일했습니다. 비율도 세 표가 같은 값(합계 100%)을 씁니다.`)}
      ${p(`많은 기운은 이미 잘 쓰고 있는 힘이고, 적은 기운은 아직 손에 쥐지 않은 힘입니다. 많은 기운을 억지로 줄이려 애쓰기보다, 그 힘을 나눌 곳을 찾는 편이 훨씬 편합니다.`)}
      ${box('분포에서 먼저 보이는 것', `<p>${esc(callName(a))}은 <b>${a.strong.map((e) => T_.EL[e].name).join(' · ')}</b>의 기운이 가장 많고, ${a.missing.length ? `<b>${a.missing.map((e) => T_.EL[e].name).join(' · ')}</b>의 기운은 원국에 거의 없습니다.` : '다섯 기운이 모두 원국에 있습니다.'} ${a.weak.length && !a.missing.length ? `가장 적은 기운은 <b>${a.weak.map((e) => T_.EL[e].name).join(' · ')}</b>입니다.` : ''}</p><p>없는 기운은 흠이 아닙니다. 그 기운이 하는 일을 생활 습관으로 대신하면 됩니다. 이 분석지의 마지막 장(처방과 개운)에 그 방법을 정리해 두었어요.</p>`, 'accent')}
    `));

    out.push(page(meta, ch, '오행 비율 — 도넛으로 한눈에', `
      <h2 class="rpt-h2">오행 비율 한눈에</h2>
      ${lead('같은 여덟 글자를 도넛으로 돌려 놓으면 어느 기운이 얼마만큼 자리를 차지하는지 한눈에 들어옵니다. 막대그래프와 같은 값을 다른 각도에서 본 것이에요.')}
      ${svgDonut(a)}
      ${p(`도넛에서 넓은 자리를 차지한 기운이 ${esc(callName(a))}이 타고나서 자주 쓰게 되는 힘입니다. 반대로 얇은 조각은 생활에서 천천히 채워 갈 자리예요.`)}
      ${p(`이 사주는 ${donutParts(a).slice().sort((x, y) => y.n - x.n || T_.ELEMENTS.indexOf(x.e) - T_.ELEMENTS.indexOf(y.e)).map((x) => `${esc(T_.EL[x.e].name)} ${x.pct}%`).join(' · ')} 순서로 놓여 있습니다. 조각이 큰 기운부터 읽으면 이 사람이 어디서 힘을 얻고 어디서 숨이 차는지 금방 보입니다.`)}
      ${(() => {
        const parts = donutParts(a);
        const top = parts.slice().sort((x, y) => y.n - x.n)[0];
        const low = parts.slice().sort((x, y) => x.n - y.n || T_.ELEMENTS.indexOf(x.e) - T_.ELEMENTS.indexOf(y.e))[0];
        return box('이 도넛을 생활에 쓰는 법', `<p>${esc(T_.EL[top.e].name)}의 기운이 가장 많습니다. 그 힘은 ${esc(T_.EL[top.e].act)} 같은 일로 밖에 내보내면 마음이 가벼워집니다.</p><p>${esc(T_.EL[low.e].name)}의 기운은 가장 적습니다. ${esc(T_.EL[low.e].act)}처럼 작은 일부터 시작하면 그 자리가 조금씩 채워집니다.</p>`, 'accent');
      })()}
      ${box('도넛 읽는 법', `<p>동그라미는 여덟 글자 전체(또는 시간을 모르면 여섯 글자)를 뜻합니다. 조각의 넓이가 그 기운의 개수 비율이고, 조각 안의 숫자가 퍼센트예요. 가운데에는 가장 많은 기운을 적었습니다.</p><p>남은 조각이 <b>2%</b>처럼 아주 얇아도 없어진 것은 아닙니다. 원국에 한 글자라도 있으면 그 기운은 살아 있어요.</p>`, 'gold')}
    `));

    out.push(page(meta, ch, '오행 상생·상극 — 기운이 도는 길', `
      <h2 class="rpt-h2">오행이 서로 돕고 누르는 길</h2>
      ${lead('다섯 기운은 서로만 연결되어 있지 않습니다. 돕는 순서(상생)와 누르는 순서(상극)가 정해져 있고, 그 길 위에서 내 사주의 기운이 오가요.')}
      ${svgOhaeng(a)}
      ${h3('상생 — 서로 밀어 주는 길')}
      ${p('나무는 불을 피우고, 불은 흙을 만들고, 흙은 쇠를 품고, 쇠는 물을 머금고, 물은 다시 나무를 키웁니다. 이 길이 살아 있으면 한 기운을 쓰는 일이 다음 기운을 불러옵니다. 그래서 잘하는 일을 할수록 사람과 돈이 따라오는 사주가 있습니다.')}
      ${h3('상극 — 서로 다스리는 길')}
      ${p('나무는 흙을 뿌리로 붙잡고, 흙은 물을 막고, 물은 불을 끄고, 불은 쇠를 녹이고, 쇠는 나무를 벱니다. 이 길은 나쁜 것이 아니라 균형을 잡는 장치입니다. 다만 한쪽이 너무 세지면 다스리는 쪽이 지치니, 강한 기운을 나눌 곳을 미리 정해 두는 것이 좋습니다.')}
      ${box('내 사주에 대입해 보면', `<p>중심인 <b>${esc(a.dm.el)}</b>${josa(a.dm.el, '은', '는')} <b>${esc(SHENG[a.dm.el])}</b>${josa(SHENG[a.dm.el], '을', '를')} 낳아 밀어 주고, <b>${esc(KE[a.dm.el])}</b>${josa(KE[a.dm.el], '을', '를')} 눌러 정리합니다. 또 <b>${esc(MAKES_ME[a.dm.el])}</b>의 도움을 받아 자라고, <b>${esc(CONTROLS_ME[a.dm.el])}</b>의 압박을 받으며 단단해져요.</p><p>${esc(callName(a))}에게 가장 많은 <b>${esc(T_.EL[a.strong[0]].name)}</b>의 기운은 ${esc(SHENG[a.strong[0]])} 쪽으로 흘러 나갑니다. 그 기운을 쓰는 일(아래 표의 '생활에서 할 일')을 하면 막힌 곳이 풀립니다.</p>`, 'gold')}
    `));

    out.push(page(meta, ch, '많은 기운과 적은 기운', `
      <h2 class="rpt-h2">많은 기운은 무기, 적은 기운은 숙제</h2>
      ${a.strong.map((e) => `<h3 class="rpt-h3">${T_.EL[e].emoji} ${esc(T_.EL[e].name)} — ${esc(T_.EL[e].word)}</h3>${p(esc(T_.EL[e].outer))}${p(esc(T_.EL[e].excess))}`).join('')}
      ${(a.missing.length ? a.missing : a.weak).map((e) => `<h3 class="rpt-h3">${T_.EL[e].emoji} ${esc(T_.EL[e].name)} — 비어 있는 자리</h3>${p(esc(T_.EL[e].lack))}${p(`채우는 방법: ${esc(T_.EL[e].act)}. 행운의 색은 ${esc(T_.EL[e].color)}, 방향은 ${esc(T_.EL[e].dir)}입니다.`)}`).join('')}
      ${p(`기운이 많다는 것은 그만큼 자주 쓰게 된다는 뜻입니다. 많이 가진 기운은 저절로 나오지만, 그 기운이 사람에게 부담이 될 때도 있습니다. 그래서 많은 기운은 '나누는 쪽'으로, 적은 기운은 '채우는 쪽'으로 쓰는 것이 이 사주를 편하게 만듭니다.`)}
      ${box('한 줄 정리', `<p>${a.strong.length ? `가장 강한 <b>${esc(T_.EL[a.strong[0]].name)}</b>의 기운을 일과 관계에 먼저 쓰고, ` : ''}${a.missing.length ? `비어 있는 <b>${esc(a.missing.map((e) => T_.EL[e].name).join('·'))}</b>${josa(a.missing.map((e) => T_.EL[e].name).join(''), '은', '는')} 생활로 채우세요.` : '다섯 기운이 고르니 한쪽으로 치우치지 않게만 하면 됩니다.'}</p>`, 'accent')}
    `));

    out.push(page(meta, ch, `일간론 — ${DM_LABEL[a.r.dayStem]}의 사람`, `
      <h2 class="rpt-h2">${esc(T_.EL[a.dm.el].emoji)} ${esc(DM_LABEL[a.r.dayStem])} — ${esc(a.dm.name)}</h2>
      ${lead(`일간은 사주의 주인공입니다. ${esc(callName(a))}의 중심 글자는 <b>${esc(a.r.dayStem)}</b>, 곧 <b>${esc(a.dm.name)}</b>이에요.`)}
      ${h3('겉으로 보이는 모습')}${p(esc(T_.DM[a.r.dayStem].outer))}
      ${h3('속에 있는 마음')}${p(esc(T_.DM[a.r.dayStem].inner))}
      ${h3('조심할 그늘')}${p(esc(T_.DM[a.r.dayStem].shadow))}
      ${h3('사람을 대하는 방식')}
      ${p(`${esc(T_.EL[a.dm.el].outer.split('.')[0])}는 사람을 만날 때 ${esc(elSentence(a, a.dm.el))} 그래서 처음 만난 사람에게는 ${esc(a.strength === 'strong' ? '내 기준을 먼저 보이는 편' : '상대의 속도를 먼저 살피는 편')}입니다. 가까워질수록 말수가 ${esc(a.dm.el === '수' || a.dm.el === '금' ? '줄어드는' : '늘어나는')} 쪽이니, 상대가 서운해하지 않게 한마디를 더해 주세요.`)}
      ${h3('돈을 다루는 방식')}
      ${p(`이 사주는 ${esc(((tenGodCounts(a)['정재'] || 0) + (tenGodCounts(a)['편재'] || 0)) >= 2 ? '돈이 눈에 보이는 쪽' : '돈이 사람과 일을 거쳐 오는 쪽')}입니다. ${esc(T_.EL[a.dm.el].word)}을 쓰는 일에서 돈이 따라오니, 시키는 일만 하면 재물이 늦습니다.`)}
      ${box('이 사람의 무기', `<p><b>${esc(T_.DM[a.r.dayStem].gift)}</b>. 이 힘은 ${esc(T_.EL[a.dm.el].job)}에서 가장 잘 드러납니다.</p>`, 'gold')}
    `));

    out.push(page(meta, ch, '신강·신약과 용신 — 내 힘의 크기', `
      <h2 class="rpt-h2">힘의 크기와 반가운 기운</h2>
      ${lead('신강·신약은 내 힘이 센지 여린지를 보는 참고값입니다. 힘이 세면 덜어 내는 기운이, 여리면 받쳐 주는 기운이 반가워요.')}
      <div class="rpt-chips">${chip('신강약 ' + esc(strengthWord(a)))}${chip('격국 ' + esc(a.r.advanced.geukguk))}${chip('일간 ' + esc(a.r.dayStem) + '(' + esc(a.dm.el) + ')')}${chip('용신 ' + esc(yongsinText(a)))}</div>
      ${p(`계산으로 본 ${esc(callName(a))}의 힘은 <b>${esc(strengthWord(a))}</b>입니다. ${a.strength === 'strong' ? '타고난 힘이 세서 밀고 나가는 일에 강합니다. 다만 그 힘을 나눌 곳이 없으면 주변과 부딪히기 쉬워요. 그래서 결과를 내놓는 일(식상)과 나를 눌러 주는 자리(관성)가 약이 됩니다.' : a.strength === 'weak' ? '힘이 여려 혼자 오래 버티기보다 도움을 받을 때 빛납니다. 나를 받쳐 주는 사람과 배움(인성), 같은 편(비겁)이 약이에요.' : '힘이 골고루 잡혀 있어 어느 한쪽으로 치우치지 않습니다. 큰 결정을 할 때 남의 의견을 한 번 듣는 습관이 가장 큰 힘이 됩니다.'}`)}
      ${p(`격국은 <b>${esc(a.r.advanced.geukguk)}</b>으로 계산됐습니다. 격국은 사주의 '하는 일'을 보는 값이에요. 용신은 <b>${esc(yongsinText(a))}</b>입니다. 용신의 색과 방향을 생활에 두면 마음이 덜 흔들립니다.`)}
      ${p(`힘이 센 사주는 남이 시키지 않아도 먼저 나서는 사람입니다. 그 힘을 혼자 쓰면 고집이 되고, 사람에게 쓰면 리더가 됩니다. 반대로 힘이 여린 사주는 혼자 버티다 지치기 쉬우니, 도움을 청하는 것을 부끄러워하지 마세요.`)}
      ${p(`격국은 '이 사주가 세상에서 하는 일'을 보는 값입니다. ${esc(a.r.advanced.geukguk)}은 ${esc(a.r.advanced.geukguk === '관격' ? '조직과 책임을 맡는 일' : a.r.advanced.geukguk === '재격' ? '돈과 실무를 다루는 일' : a.r.advanced.geukguk === '인수격' ? '배우고 가르치는 일' : a.r.advanced.geukguk === '식상격' ? '만들어 내놓는 일' : '여러 역할을 겸하는 일')}에 어울립니다.`)}
      ${box('용신을 생활에 두는 법', `<p>${(a.r.advanced.yongsin || []).slice(0, 2).map((s) => {
        const e = STEM_EL[s];
        return `<b>${esc(s)}(${esc(T_.EL[e].name)})</b> — 색 ${esc(T_.EL[e].color)}, 방향 ${esc(T_.EL[e].dir)}, ${esc(T_.EL[e].act.split(',')[0].trim())}`;
      }).join('<br />') || '계산값이 뚜렷하지 않아 지금 가장 부족한 기운을 채우는 쪽이 좋습니다.'}</p>`, 'gold')}
    `));

    return out;
  }

  /* ────────────────────────── 제2장 ────────────────────────── */
  function tenGodCounts(a) {
    const n = {};
    for (const k of a.r.keys) {
      const tg = a.r.tenGods[k] || {};
      if (tg.stem && tg.stem !== '(일간)') n[tg.stem] = (n[tg.stem] || 0) + 1;
      if (tg.branch) n[tg.branch] = (n[tg.branch] || 0) + 1;
    }
    return n;
  }

  function chapter2(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제2장 십신·지장간·운성';
    const counts = tenGodCounts(a);
    const sorted = Object.entries(counts).sort((x, y) => y[1] - x[1]);
    const top = sorted.slice(0, 3).map(([k]) => k);
    const rows = a.r.keys.map((k) => {
      const d = a.r.pillarDetails[k];
      const tg = a.r.tenGods[k] || {};
      return [PILLAR_ORDER.find((x) => x.k === k).label, `${d.stem}${d.branch}`, tg.stem || '', tg.branch || ''];
    });

    out.push(page(meta, ch, '십신의 배치 — 무엇이 많고 무엇이 없는가', `
      <h2 class="rpt-h2">십신의 배치</h2>
      ${lead('십신은 여덟 글자가 나와 어떤 관계를 맺고 있는지를 열 가지 이름으로 부른 것입니다. 재물·일·사람·배움이 어느 자리에 있는지 보여 줘요.')}
      ${table(['자리', '간지', '천간 십신', '지지 십신'], rows, 'rpt-ten-table')}
      ${p(`십신 개수는 천간과 지지의 정기(그 자리의 주인 글자)만 셉니다. 일간(나 자신)은 십신 이름에서 빠지고, 지장간의 중기·여기는 넣지 않습니다. 그래서 네 기둥이면 천간 3 + 지지 4, 모두 <b>일곱 글자</b>의 십신을 셉니다(태어난 시간을 모르면 다섯 글자). 위 표의 천간 십신·지지 십신과 아래 개수가 같은 기준입니다.`)}
      ${box('많은 순서', `<p>${sorted.map(([k, v]) => `<b>${esc(k)}</b> ${v}개`).join(' · ')}</p><p>가장 많은 <b>${esc(top[0] || '-')}</b>의 기운이 이 사람의 기본 동력입니다. ${top[0] ? esc(T_.TEN_GOD[top[0]].one) + '이에요.' : ''}</p>`, 'accent')}
      ${h3('비어 있는 십신')}
      ${p(`${Object.keys(T_.TEN_GOD).filter((k) => !counts[k]).map((k) => `<b>${esc(k)}</b>`).join(' · ') || '모든 십신이 하나씩은 있습니다.'} ${Object.keys(T_.TEN_GOD).filter((k) => !counts[k]).length ? '이 자리들은 타고난 힘이 아니라 배워서 채우는 자리입니다. 비어 있다고 모자란 사람이 아니라, 그 자리를 의식적으로 써 보면 삶이 넓어지는 사람입니다.' : '십신이 고르게 있어 어느 한쪽으로 치우치지 않습니다. 대신 강하게 튀는 재능도 적으니, 하나를 골라 깊게 파는 쪽이 좋습니다.'}`)}
      ${p(`십신은 좋은 것과 나쁜 것이 없습니다. 재물을 뜻하는 글자도 많으면 돈 걱정이 크고, 없으면 돈을 만드는 쪽이 됩니다. 이름보다 '몇 개인지, 어느 자리에 있는지'를 보는 것이 정확합니다.`)}
    `));

    out.push(page(meta, ch, '십신으로 읽는 삶의 동력', `
      <h2 class="rpt-h2">이 사람을 움직이는 세 가지 힘</h2>
      ${top.map((k) => `<h3 class="rpt-h3">${esc(k)} — ${esc(T_.TEN_GOD[k].one)}</h3>${p(esc(T_.TEN_GOD[k].body))}${p(`생활 조언: ${esc(T_.TEN_GOD[k].habit)}`)}`).join('')}
      ${box('십신을 한마디로', `<p>${sorted.slice(0, 4).map(([k, v]) => `${esc(k)} ${v}`).join(' · ')}의 분포입니다. 많은 것은 이미 잘하는 것이고, 0개인 것은 배워서 채울 수 있는 자리예요.</p>`, 'gold')}
      ${h3('이 기운을 사람에게 쓸 때')}
      ${p(`${top[0] ? `가장 많은 ${esc(top[0])}의 기운은 나를 지키는 힘입니다. 이 힘을 사람에게 쓰면 ${esc(top[0] && TEN_GROUP[top[0]] === '비겁' ? '함께하는 힘' : TEN_GROUP[top[0]] === '식상' ? '가르치고 나누는 힘' : TEN_GROUP[top[0]] === '재성' ? '실속 있게 챙기는 힘' : TEN_GROUP[top[0]] === '관성' ? '책임지는 힘' : '받쳐 주는 힘')}이 됩니다.` : ''} 다만 그 힘만 쓰면 반대쪽이 비어 보입니다. 두 번째, 세 번째 기운을 한 번씩 꺼내 쓰는 연습이 균형을 만듭니다.`)}
      ${p(`이 사주에서 사람을 오래 남게 하는 것은 재주가 아니라 태도입니다. 잘할 때보다 힘들 때 누구를 먼저 챙기는지가 관계의 결을 정합니다.`)}
    `));

    out.push(page(meta, ch, '지장간 — 겉과 속이 다른 이유', `
      <h2 class="rpt-h2">지장간</h2>
      ${lead('지지 하나 안에는 천간 두세 개가 숨어 있습니다. 겉으로 보이는 성격과 속에 있는 마음이 다른 이유가 여기 있어요.')}
      ${table(['자리', '지지', '숨은 글자'], a.r.keys.map((k) => {
        const d = a.r.pillarDetails[k];
        return [PILLAR_ORDER.find((x) => x.k === k).label, `${d.branch}(${d.branchKo})`, Object.values(d.hidden || {}).filter(Boolean).join(' · ')];
      }), 'rpt-hidden-table')}
      ${p(`지장간은 그 자리의 '속마음'입니다. 겉으로는 <b>${esc(a.r.tenGods.day.branch)}</b>의 얼굴을 보이지만, 안에는 다른 기운이 함께 있어요. 그래서 ${esc(callName(a))}은 겉과 속이 다르다는 말을 자주 듣습니다. 그것은 위선이 아니라 깊이입니다.`)}
      ${box('읽는 법', '<p>지장간의 정기(가운데 글자)가 그 자리의 주인입니다. 중기·여기는 함께 있는 조연이에요. 조연이 많으면 그 자리의 성격이 부드러워지고, 정기가 홀로 있으면 성격이 또렷해집니다.</p>')}
      ${p(`지장간을 보면 왜 ${esc(callName(a))}이 겉으로 웃다가도 갑자기 조용해지는지 알 수 있습니다. 겉의 글자와 속의 글자가 다르면 마음이 정리되는 시간이 필요합니다. 그 시간을 억지로 메우지 마세요.`)}
      ${p(`사람을 볼 때도 지장간을 봅니다. 겉으로 보이는 말보다 그 사람이 혼자 있을 때 무엇을 하는지가 오래 갑니다.`)}
    `));

    out.push(page(meta, ch, '열두 운성 — 자리마다 다른 기운의 세기', `
      <h2 class="rpt-h2">열두 운성</h2>
      ${lead('같은 기운도 어느 자리에 있느냐에 따라 세기가 다릅니다. 새싹처럼 돋는 자리도, 창고에 들어가는 자리도 있어요.')}
      ${table(['자리', '운성', '뜻'], a.r.keys.map((k) => [PILLAR_ORDER.find((x) => x.k === k).label, a.r.stages[k] || '-', T_.STAGE[a.r.stages[k]] || '-']), 'rpt-stage-table')}
      ${p(`가장 눈에 띄는 자리는 <b>일지</b>의 <b>${esc(a.r.stages.day || '-')}</b>입니다. ${esc(T_.STAGE[a.r.stages.day] || '')} 이 자리가 ${esc(callName(a))}의 마음이 머무는 곳이에요.`)}
      ${box('활용법', '<p>운성이 강한 자리(건록·제왕·관대)는 밀고 나가도 되는 곳이고, 약한 자리(사·절·묘)는 정리하고 쉬어야 하는 곳입니다. 지금 마음이 무겁다면 어느 자리의 기운을 쓰고 있는지 살펴보세요.</p>', 'gold')}
      ${p(`운성은 '기운의 세기'입니다. 같은 십신이라도 건록에 있으면 힘이 꽉 차고, 절에 있으면 힘이 끊긴 자리입니다. 그래서 어떤 해에는 같은 일이 쉽게 풀리고, 어떤 해에는 같은 일이 자꾸 막힙니다.`)}
      ${p(`지금 이 사람의 일지는 <b>${esc(a.r.stages.day || '-')}</b>입니다. ${esc(T_.STAGE[a.r.stages.day] || '')} 이 자리가 편안해야 다른 자리의 힘도 잘 나옵니다.`)}
    `));

    const sals = [];
    for (const k of a.r.keys) {
      const s = a.r.sals[k] || {};
      if (s.sal12) sals.push([PILLAR_ORDER.find((x) => x.k === k).label, s.sal12, T_.SAL[s.sal12] || '']);
      (s.special || []).forEach((x) => sals.push([PILLAR_ORDER.find((x) => x.k === k).label, x, T_.SAL[x] || '']));
    }
    out.push(page(meta, ch, '신살과 귀인 — 삶에 반복되는 장면', `
      <h2 class="rpt-h2">신살 · 귀인 · 공망</h2>
      ${lead('신살은 나쁜 것을 붙이는 이름이 아니라, 삶에서 되풀이되는 장면에 붙인 표지입니다. 미리 알면 피할 수 있고, 쓰면 힘이 됩니다.')}
      ${sals.length ? table(['자리', '신살', '뜻'], sals, 'rpt-sal-table') : p('이 사주에는 두드러지는 신살이 적습니다. 그만큼 삶의 결이 담백하고, 스스로 만드는 장면이 많습니다.')}
      ${h3('신살을 쓰는 법')}
      ${p(`신살은 미리 알아 두면 피하는 표지이고, 모르면 되풀이되는 장면입니다. 예를 들어 역마가 있으면 움직일 때 일이 풀리는 사람이니, 한자리에만 있으려 하면 답답해집니다.`)}
      ${p(`좋은 신살만 바라는 것이 아니라, 있는 신살을 어떻게 쓸지가 중요합니다. 이 사주의 신살은 ${esc(sals.map((x) => x[1]).join(' · ') || '두드러지지 않음')}입니다.`)}
      ${box('공망', `<p>${esc(callName(a))}의 공망은 <b>${esc((a.r.gongmang || []).join(' · '))}</b>입니다. 공망은 기대한 만큼 채워지지 않는 자리예요. 욕심을 조금 내려놓으면 마음이 한결 편해지고, 그 자리에서 뜻밖의 것이 들어옵니다.</p>`, 'gold')}
    `));

    return out;
  }

  /* ────────────────────────── 제3장 ────────────────────────── */
  const REL_MEANING = {
    육합: '서로 붙어 하나가 되는 관계입니다. 사람과 일이 잘 엮이고, 반대로 엮인 것을 풀기 어려울 때도 있어요.',
    삼합: '같은 목표를 가진 사람끼리 뭉치는 힘입니다. 팀을 만들거나 함께 일할 때 크게 살아납니다.',
    방합: '같은 방향의 기운이 모인 자리입니다. 한쪽으로 힘이 쏠려 그 방면에서 강해집니다.',
    충: '서로 밀어내는 관계입니다. 변화와 이동이 생기고, 몸과 마음이 부딪히기 쉬워요. 대신 오래된 것을 끊는 힘이 됩니다.',
    형: '서로 견제하고 시험하는 관계입니다. 사람 사이의 예민한 자리이니 말을 한 번 더 다듬으세요.',
    파: '엇갈려 깨지는 관계입니다. 약속이 흔들리기 쉬우니 중요한 일은 글로 남겨 두세요.',
    해: '은근히 마음이 상하는 관계입니다. 오해가 쌓이지 않게 그날그날 풀어야 해요.',
    원진: '괜히 서운한 일이 반복되는 관계입니다. 미운 마음은 그 자리에서 내려놓는 것이 좋습니다.',
    합: '두 글자가 합쳐 다른 기운을 만듭니다. 사람과의 인연이 깊어지고 일이 엮입니다.',
  };


  /* ────────────────────────── 해석 도우미 (쪽을 채우는 살붙임) ────────────────────────── */
  const BRANCH_EL = { 子: '수', 丑: '토', 寅: '목', 卯: '목', 辰: '토', 巳: '화', 午: '화', 未: '토', 申: '금', 酉: '금', 戌: '토', 亥: '수' };
  const TEN_GROUP = {
    비견: '비겁', 겁재: '비겁', 식신: '식상', 상관: '식상', 편재: '재성', 정재: '재성',
    편관: '관성', 정관: '관성', 편인: '인성', 정인: '인성',
  };
  const GROUP_MONEY = {
    비겁: '돈이 사람을 따라 들어오지만 나가는 길도 함께 열리는 10년입니다. 함께 쓰는 돈은 처음부터 규칙을 정하고, 빌려주는 돈은 잃어도 괜찮은 만큼만 하세요.',
    식상: '내가 만든 것이 돈이 되는 10년입니다. 손으로 만들고, 쓰고, 가르치는 일이 통장을 채웁니다. 만들어 두고만 있으면 흐려지니 밖으로 꺼내세요.',
    재성: '돈이 눈에 보이게 움직이는 10년입니다. 벌이도 크지만 지출도 커지니, 들어오는 돈의 일부를 먼저 떼어 두는 순서를 지키세요.',
    관성: '돈이 책임과 함께 오는 10년입니다. 안정된 자리와 계약이 재물을 만듭니다. 무리한 투자보다 자격과 직책을 쌓는 쪽이 남습니다.',
    인성: '돈이 배움을 거쳐 오는 10년입니다. 공부와 자격에 쓴 돈이 몇 년 뒤 수입이 됩니다. 급한 벌이보다 준비에 쓰세요.',
  };
  const GROUP_PEOPLE = {
    비겁: '같은 편이 늘고 경쟁자도 늘어납니다. 내 편 세 사람을 정해 두면 나머지 관계가 가벼워집니다.',
    식상: '후배와 제자, 내가 키우는 사람이 늘어납니다. 가르치면 가르칠수록 내 이름이 커집니다.',
    재성: '나와 돈으로 연결된 사람이 늘어납니다. 일로 만난 사람이 오래 가는 인연이 됩니다.',
    관성: '나를 이끄는 윗사람, 혹은 내가 맡은 사람이 생깁니다. 예의와 약속이 관계의 전부입니다.',
    인성: '나를 받쳐 주는 스승과 조언자가 나타납니다. 도움을 청하는 것이 이 10년의 기술입니다.',
  };
  const GROUP_MISTAKE = {
    비겁: '내 몫을 나누지 않으려다 관계가 상할 수 있습니다. 처음에 나누고 시작하면 더 커집니다.',
    식상: '말이 앞서 일을 흐릴 수 있습니다. 중요한 말은 글로 남기고, 감정이 올라온 말은 한 번 지웠다 쓰세요.',
    재성: '돈이 보이면 서두르게 됩니다. 급한 제안일수록 하루 미루고, 남는 돈으로만 움직이세요.',
    관성: '책임을 혼자 떠안아 몸이 먼저 지칩니다. 무리한 약속은 하나씩 줄이고 잠을 챙기세요.',
    인성: '생각이 많아 시작이 늦어집니다. 절반만 알고 움직여도 되는 일을 하나 정하세요.',
  };
  const EL_BODY = {
    목: '몸은 눈과 목, 손끝을 많이 씁니다. 스트레칭과 산책이 이 10년의 보약입니다.',
    화: '가슴이 두근거리고 잠이 얕아지기 쉬운 10년입니다. 낮의 속도를 낮추고 따뜻한 물로 목을 적셔 주세요.',
    토: '밥 시간이 흐트러지면 몸이 먼저 신호를 보냅니다. 정해진 시간에 먹고 배를 따뜻하게 하세요.',
    금: '숨이 얕고 코와 목이 건조해지기 쉽습니다. 깊게 숨 쉬는 시간을 하루 두 번 만드세요.',
    수: '잠이 부족하면 온몸이 무거워집니다. 밤 11시 전에 눕는 것 하나가 가장 큰 보약입니다.',
  };
  const MONTH_CAUTION = {
    비견: '내 몫을 나누는 일이 생기면 서운함을 삼키지 마세요.',
    겁재: '돈을 빌려주거나 함께 모으는 이야기는 한 번 더 미루세요.',
    식신: '만들기만 하고 내놓지 않으면 기운이 흐려집니다.',
    상관: '말이 날카로워지기 쉬우니 한 박자 쉬어 말하세요.',
    편재: '지출이 커지는 달입니다. 큰 결제는 하루 미루세요.',
    정재: '약속과 정산을 정리하기 좋은 달입니다.',
    편관: '몸이 먼저 지치는 달입니다. 잠과 밥을 챙기세요.',
    정관: '계약과 약속은 글로 남기면 오래 갑니다.',
    편인: '생각이 많아지는 달입니다. 밤에 결론을 내리지 마세요.',
    정인: '배우고 정리하기 좋은 달입니다. 스승을 찾아보세요.',
  };
  const TOPIC_FAQ = {
    money: [
      ['지금 사업을 시작해도 될까요?', '이 사주는 혼자 판을 만드는 쪽보다 잘하는 것을 하나 얹는 쪽이 안전합니다. 시작한다면 본업을 유지한 채 작게 시작하고, 석 달 안에 손익을 확인할 수 있는 규모로 정하세요.'],
      ['돈이 자꾸 새는데 이유를 모르겠어요.', '비겁과 식상의 자리를 보세요. 사람과 만드는 일에 쓰는 돈이 많습니다. 세 달만 큰 지출을 적으면 어디로 새는지 눈에 보입니다.'],
    ],
    love: [
      ['그 사람 마음이 아직 있을까요?', '상대의 마음은 사주로 단정할 수 없습니다. 다만 이 사주는 확인하고 싶은 마음이 클 때 직접 묻는 쪽이 오래 갑니다. 한 번은 담담하게 물어보세요.'],
      ['결혼 시기를 알고 싶어요.', '대운과 세운이 안정되는 해가 좋습니다. 지금은 인연을 서두르기보다 내 자리를 다지는 때이니, 관계가 깊어지는 속도를 믿으세요.'],
    ],
    work: [
      ['이직을 지금 해도 될까요?', '올해의 세운이 준비에 유리한 흐름입니다. 서류와 실력을 먼저 만들고, 결정은 다음 세운이 들어올 때 해도 늦지 않습니다.'],
      ['무엇을 배우면 좋을까요?', '잘하는 일에 붙는 자격 하나를 고르세요. 이 사주는 배운 것이 곧 수입이 되는 구조입니다.'],
    ],
    health: [
      ['어디가 약한가요?', '사주로 병을 진단하지는 않습니다. 다만 적은 기운의 생활 습관이 비면 몸이 먼저 피로해집니다. 잠과 식사 시간을 먼저 정돈하세요.'],
      ['운동은 어떤 것이 좋을까요?', '무리한 운동보다 걷기와 스트레칭이 맞습니다. 일주일에 세 번, 20분이면 충분합니다.'],
    ],
    people: [
      ['사람 때문에 지쳐요.', '이 사주는 정이 많아 손절이 어렵습니다. 미움으로 끊기보다 연락의 빈도를 줄이는 쪽이 오래 편합니다.'],
      ['귀인은 어디서 만나나요?', '나를 채워 주는 기운을 가진 사람, 곧 나와 다른 결의 사람입니다. 내가 몰입하는 자리에서 만나게 됩니다.'],
    ],
    comprehensive: [
      ['올해 가장 중요한 것은 무엇인가요?', '이 분석지의 제7장과 제9장을 먼저 보세요. 지금 필요한 것은 새로 벌이는 일보다 하나를 깊게 만드는 일입니다.'],
      ['사주를 고칠 수 있나요?', '사주는 고치는 것이 아니라 쓰는 것입니다. 많은 기운은 나누고 적은 기운은 생활로 채우면 됩니다.'],
    ],
  };

  /* ────────────────────────── 더 맞춤 2칸 (v2.3.34) ──────────────────────────
     결혼·연애 상태(marital)와 지금 하는 일(job) — 고른 값이 있으면 그 상황에
     어긋나는 문장(기혼자에게 새 연애운, 자영업자에게 이직 권하기 등)을 바꿔 쓴다.
     '선택 안 함'이면 기존 문장 그대로다. */
  function normalizeProfile(p) { return root.Saju && root.Saju.normalizeProfile ? root.Saju.normalizeProfile(p) : { marital: 'none', job: 'none' }; }
  function profileOf(meta) { return normalizeProfile(meta && meta.profile); }
  function maritalOf(meta) { return profileOf(meta).marital; }
  function jobOf(meta) { return profileOf(meta).job; }

  const MARITAL_BRANCH = {
    dating: {
      loveLead: '애정은 배우자 자리(일지)와 배우자성으로 봅니다. 지금 연애 중이니 이 관계를 오래 가게 하는 쪽에서 두 사람의 결을 봅니다.',
      loveBoxTitle: '이 관계를 오래 가게 하려면',
      coupleTitle: '지금 관계를 오래 데우는 법',
      coupleCueTitle: '둘의 온도를 다시 올리는 자리',
      coupleCueText: '약속을 새로 만들고, 함께 해 본 적 없는 일을 하나 정해 해 보세요. 이 사주는 함께 움직일 때 마음이 다시 열립니다.',
      faq: [['지금 관계를 어떻게 오래 가게 하나요?', '상대를 바꾸려 하기보다 내가 느낀 것을 그날 말하세요. 이 사주는 삼킨 말이 관계를 가장 많이 해칩니다.'], ['결혼 이야기는 언제 꺼내면 좋아요?', '두 사람 모두 일정이 안정된 달에 꺼내 보세요. 결정을 재촉하기보다 함께 정리할 것을 적어 보는 것이 먼저입니다.']],
    },
    married: {
      loveLead: '애정은 배우자 자리(일지)와 배우자성으로 봅니다. 결혼 생활 안에서 두 사람이 서로를 어떻게 채우고 있는지, 어디서 지치는지를 봅니다.',
      loveBoxTitle: '배우자와 오래 가려면',
      coupleTitle: '부부 사이를 오래 데우는 법',
      coupleCueTitle: '관계를 다시 데우는 자리',
      coupleCueText: '새로운 사람을 찾기보다 부부가 함께 해 본 적 없는 일을 하나 정해 보세요. 이 사주는 함께 움직일 때 마음이 다시 열립니다.',
      faq: [['부부 사이가 자꾸 서먹해져요.', '이 사주는 챙기는 마음이 커서 서운함을 말하지 않고 쌓기 쉬워요. 그날 느낀 것을 짧게라도 말하는 쪽이 관계를 지킵니다.'], ['배우자와 돈 관리는 어떻게 나누면 좋아요?', '공동 지출과 각자 지출을 처음부터 나눠 두세요. 큰 지출은 함께 확인하는 규칙 하나만 있어도 다툼이 줄어듭니다.']],
    },
    divorced: {
      loveLead: '애정은 배우자 자리(일지)와 배우자성으로 봅니다. 한 번 관계를 정리했으니, 다시 인연을 열 때 무엇을 기준으로 삼으면 좋은지 봅니다.',
      loveBoxTitle: '다시 인연을 연다면',
      coupleTitle: '다음 인연을 오래 가게 하는 법',
      coupleCueTitle: '새 인연이 머무는 자리',
      coupleCueText: '서두르지 말고, 내가 몰입하는 일을 할 때 만나는 사람에게 마음을 열어 보세요. 이 사주는 늦게 만난 인연과 오래 가는 쪽입니다.',
      faq: [['다시 인연을 만나고 싶어요.', '서두르지 마세요. 이 사주는 내가 몰입하는 자리에서 만난 사람과 오래 갑니다. 한 사람을 천천히 보세요.'], ['지난 관계와 비교하지 않으려면요?', '비교가 떠오를 때는 그 사람의 어떤 장면이 떠올랐는지 한 줄로 적어 보세요. 지금 사람을 새 눈으로 보는 데 도움이 됩니다.']],
    },
    widowed: {
      loveLead: '애정은 배우자 자리(일지)와 배우자성으로 봅니다. 마음이 많이 지났을 시기이니, 서두르지 않고 지금의 관계를 조심스럽게 풀어 봅니다.',
      loveBoxTitle: '지금의 마음을 돌보며',
      coupleTitle: '마음을 다독이며 가까운 관계 살피기',
      coupleCueTitle: '곁의 사람이 머무는 자리',
      coupleCueText: '지금은 새 인연보다 나를 지탱해 주는 사람과의 시간이 먼저입니다. 그 시간이 마음을 다시 채웁니다.',
      faq: [['새 인연을 만나는 것이 괜찮을까요?', '서두를 필요는 없습니다. 먼저 나를 지탱해 주는 사람과 시간을 충분히 보내고, 그다음에 결정해도 늦지 않습니다.'], ['마음이 자주 가라앉아요.', '잠과 밥 시간을 먼저 정돈하고, 하루에 한 번 밖에 나가 걷는 것부터 시작하세요. 이 사주의 회복은 생활에서 옵니다.']],
    },
  };

  const JOB_BRANCH = {
    selfemp: {
      moneyBizHead: '내 사업·일터를 한다면',
      moveTitle: '일터를 넓히거나 방향을 바꾼다면',
      moveText: (a) => `지금은 ${esc(a.seyun ? a.seyun.tenGodStem : '-')}의 기운이 들어오는 해입니다. 사업·프리랜서로 일하고 있으니 '이직'보다 일터를 넓힐지, 방향을 바꿀지를 봅니다. 올해는 ${esc(a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : '')}입니다. 준비는 지금, 결정은 서두르지 마세요.`,
      workAction: (a) => ({ t: '일터를 넓히는 시기 정하기', b: `올해는 ${a.seyun ? a.seyun.tenGodStem : '-'}의 기운입니다. 새로 벌이기보다 잘되는 한 가지에 집중하고, 노는 자금은 따로 떼어 두세요.` }),
      faq: [['사업을 더 키워도 될까요?', '잘되는 한 가지에 집중하고, 노는 자금은 따로 떼어 두세요. 이 사주는 쓰는 만큼 새는 구멍도 함께 커집니다.'], ['지금 일터를 옮기는 것이 좋을까요?', '올해의 세운이 준비에 유리한 흐름입니다. 옮기더라도 본업을 유지한 채 작게 시험한 뒤에 넓히세요.']],
    },
    homemaker: {
      moneyBizHead: '돈을 직접 벌어들인다면',
      moveTitle: '다시 일을 시작한다면',
      moveText: (a) => `올해는 ${esc(a.seyun ? a.seyun.tenGodStem : '-')}의 기운이 들어오는 해입니다. 살림·가정 안의 일을 하고 있으니 '이직'보다 다시 일을 시작할 때의 준비를 봅니다. 올해는 ${esc(a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : '')}입니다. 작게 시작해 보세요.`,
      workAction: () => ({ t: '다시 일을 시작할 자리 하나 정하기', b: '작게 시작하세요. 하루 두세 시간부터 시작해 삼 개월만 해 보고 넓혀도 됩니다.' }),
      faq: [['다시 일을 시작하려면 무엇부터 해야 하나요?', '작게 시작하세요. 하루 두세 시간부터 시작해 삼 개월만 해 보고 넓혀도 됩니다.'], ['살림과 일을 어떻게 나눌까요?', '집안 일의 순서를 먼저 정하고, 내 시간을 먼저 확보하세요. 그 시간이 일의 씨앗이 됩니다.']],
    },
    student: {
      moneyBizHead: '돈을 직접 벌어들인다면',
      moveTitle: '진로를 정한다면',
      moveText: (a) => `올해는 ${esc(a.seyun ? a.seyun.tenGodStem : '-')}의 기운이 들어오는 해입니다. 학생이니 '이직'보다 전공과 진로, 첫 일자리를 봅니다. 올해는 ${esc(a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : '')}입니다. 배움에 힘을 실어 보세요.`,
      workAction: () => ({ t: '배운 것 하나를 결과물로 내놓기', b: '수업 과제나 작은 작품 하나를 밖으로 꺼내 보세요. 그 경험이 진로를 좁혀 줍니다.' }),
      faq: [['어떤 공부가 나에게 맞을까요?', '잘하는 일에 붙는 것 하나를 고르세요. 이 사주는 배운 것이 곧 결과물이 됩니다.'], ['취업 준비는 언제부터 하는 것이 좋아요?', '졸업 전에 작은 결과물 하나를 만들어 두세요. 준비는 지금부터가 좋습니다.']],
    },
    jobseeker: {
      moneyBizHead: '돈을 직접 벌어들인다면',
      moveTitle: '새 자리를 찾는다면',
      moveText: (a) => `올해는 ${esc(a.seyun ? a.seyun.tenGodStem : '-')}의 기운이 들어오는 해입니다. 지금은 새 자리를 찾는 중이니 이직보다 구직·면접·쉬어 가는 시간으로 봅니다. 올해는 ${esc(a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : '')}입니다. 조급해하지 마세요.`,
      workAction: () => ({ t: '한 달에 세 곳만 골라 지원하기', b: '무작정 넓히기보다 조건이 맞는 곳을 골라 지원하세요. 남는 시간에는 쉬지 않고 한 가지만 해 보세요.' }),
      faq: [['구직이 잘 안 돼요.', '조건이 맞는 곳을 골라 지원하세요. 넓히기보다 한 곳에 맞춰 준비하는 쪽이 이 사주에 맞습니다.'], ['쉬는 동안 무엇을 하면 좋아요?', '잠과 밥 시간을 정하고, 하루 한 가지 배움을 정해 보세요. 지금의 쉼이 다음 자리의 바탕이 됩니다.']],
    },
    retired: {
      moneyBizHead: '돈을 직접 벌어들인다면',
      moveTitle: '은퇴 뒤 할 일을 정한다면',
      moveText: (a) => `올해는 ${esc(a.seyun ? a.seyun.tenGodStem : '-')}의 기운이 들어오는 해입니다. 은퇴한 시기이니 '이직'보다 은퇴 후의 활동·나눔·여유를 봅니다. 올해는 ${esc(a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : '')}입니다. 몸에 맞는 속도로 움직이세요.`,
      workAction: () => ({ t: '좋아하는 것을 나누는 자리 하나 만들기', b: '배운 것·경험을 나누는 작은 모임이나 자원 활동을 하나 골라 보세요.' }),
      faq: [['은퇴 후에는 무엇을 하며 지내면 좋을까요?', '좋아하는 것을 나누는 자리를 하나 만들어 보세요. 이 사주는 나눌수록 기운이 도는 구조입니다.'], ['건강을 챙기려면요?', '정해진 시간에 밥을 먹고, 매일 같은 시간에 밖에 나가 걷는 것부터 시작하세요.']],
    },
  };

  /** 올해 달의 안정·대비 지수로 '움직일 달'과 '조심할 달'을 고른다 */
  function monthPicks(a) {
    const sc = (a.months || []).map((m) => ({ m, sig: monthGauge(a, m) }));
    const byStance = sc.slice().sort((p, q) => (q.sig.stance - q.sig.alert) - (p.sig.stance - p.sig.alert));
    const byAlert = sc.slice().sort((p, q) => q.sig.alert - p.sig.alert);
    const labels = (arr) => arr.map((x) => x.m.label).join(' · ');
    return { sc, byStance, byAlert, best: labels(byStance.slice(0, 3)), care: labels(byAlert.slice(0, 3)), bestList: byStance.slice(0, 3), careList: byAlert.slice(0, 3) };
  }

  /* 12개월 플래너의 체크 문구 — 십신마다 일·재물·관계에 먼저 할 일 */
  const PLAN_ACT = {
    비견: { work: '내 일을 먼저 정하고, 남의 부탁은 하루 미루어 보고 답하세요.', money: '사람과 나누는 지출을 줄이고, 내 몫을 먼저 떼어 두세요.', people: '내 편 한 사람에게 먼저 연락해 보세요.' },
    겁재: { work: '역할과 몫을 글로 나눈 뒤에 함께 움직이세요.', money: '빌려주기와 함께 투자는 이번 달에는 미루세요.', people: '경쟁보다 규칙을 먼저 정해 두세요.' },
    식신: { work: '만들어 둔 것 하나를 밖으로 꺼내 보세요.', money: '잘 만든 결과물이 돈이 되는 달입니다. 작은 판매를 시험해 보세요.', people: '사람을 대접하는 자리에서 인연이 옵니다.' },
    상관: { work: '말과 글로 이름을 알리세요. 중요한 말은 글로 남기세요.', money: '지출이 커지기 쉬우니 큰 결제는 하루 미루세요.', people: '말이 날카로워지지 않게 한 박자 쉬어 말하세요.' },
    편재: { work: '새 기회가 들어오는 달입니다. 작게 시험해 보세요.', money: '들어온 돈의 절반은 손대지 않는 통에 먼저 넣으세요.', people: '새 얼굴을 만나되 돈 이야기는 나중에 꺼내세요.' },
    정재: { work: '미뤄 둔 일을 하나 끝내세요.', money: '들어오는 돈이 쌓이는 달입니다. 고정 지출을 정리하세요.', people: '약속을 지키는 사람으로 이름을 남기세요.' },
    편관: { work: '숙제가 오는 달입니다. 하나씩 끝내고 잠을 먼저 챙기세요.', money: '예상치 못한 지출을 대비해 여유분을 남겨 두세요.', people: '감정이 올라오면 결정을 하루 미루세요.' },
    정관: { work: '계약·약속·자격에 좋은 달입니다. 문서로 남기세요.', money: '정산과 결제일을 정리하세요.', people: '윗사람과 스승에게 먼저 물어보세요.' },
    편인: { work: '혼자 깊이 정리하고 공부하세요.', money: '충동 지출을 조심하고, 계획만 세우세요.', people: '밤에 결론을 내리지 마세요. 낮에 다시 보세요.' },
    정인: { work: '배우고 도움받기 좋은 달입니다. 스승을 찾아보세요.', money: '배움과 문서에 쓰는 돈은 남습니다.', people: '도움을 청하고, 받은 도움은 꼭 알려 주세요.' },
  };

  /* 선택 타이밍 6가지 — 움직일 때/멈출 때에 고를 달의 조건 */
  const TIMING_ITEMS = [
    { key: 'job', title: '이직 · 일자리', good: ['정관', '편관', '정재', '식신'], bad: ['편관', '겁재', '상관'], tip: '서류와 실력을 먼저 만들고, 마음이 급한 날의 결정은 하루 미뤄 두세요.' },
    { key: 'start', title: '창업 · 새로 시작', good: ['식신', '편재', '정관', '정인'], bad: ['겁재', '상관', '편관'], tip: '본업이나 수입을 유지한 채 작게 시작하고, 석 달 안에 손익을 확인할 수 있는 규모로 정하세요.' },
    { key: 'move', title: '이사 · 자리 옮김', good: ['정재', '정관', '편재', '식신'], bad: ['충', '편관', '겁재'], tip: '집을 구경하는 것과 계약하는 것은 나누어 하세요. 계약서의 날짜와 금액은 두 번 확인하세요.' },
    { key: 'contract', title: '계약 · 약속', good: ['정관', '정재', '정인'], bad: ['상관', '겁재', '편관'], tip: '입으로 정한 것은 글로 남기세요. 서명 전날 하루 시간을 두고 다시 읽으세요.' },
    { key: 'spend', title: '큰 지출 · 투자', good: ['정재', '정인'], bad: ['편재', '겁재', '상관'], tip: '큰 금액은 하루 뒤에 다시 보세요. 빌려주기와 보증은 이 사주에 맞지 않습니다.' },
    { key: 'relation', title: '관계 결정 · 고백 · 선', good: ['정관', '정재', '정인', '식신'], bad: ['상관', '겁재', '원진'], tip: '마음이 급한 날의 말은 하루 미뤄 두세요. 결정은 마음이 가라앉은 날 하세요.' },
  ];

  /** 기운과 나의 관계 한 줄 */
  function elSentence(a, e) {
    const me = a.dm.el;
    if (e === me) return '나와 같은 기운이라 편하지만, 같은 것끼리 부딪히기도 합니다.';
    if (SHENG[e] === me) return '나를 낳아 주는 기운이라 배움과 도움이 됩니다.';
    if (SHENG[me] === e) return '내가 낳아 주는 기운이라 표현하고 나누는 자리가 됩니다.';
    if (KE[e] === me) return '나를 누르는 기운이라 긴장과 책임이 따릅니다.';
    return '내가 눌러 다스리는 기운이라 돈과 일이 됩니다.';
  }

  function chapter3(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제3장 합과 충';
    const br = a.r.branchRelations || {};
    const st = a.r.stemRelations || {};
    const rows = [];
    for (const [k, list] of Object.entries(br)) {
      if (list && list.length) rows.push([k, list.join(', '), REL_MEANING[k] || '']);
    }
    for (const [k, list] of Object.entries(st)) {
      if (list && list.length) rows.push(['천간 ' + k, list.join(', '), REL_MEANING[k] || '']);
    }

    out.push(page(meta, ch, '원국 안의 합과 충', `
      <h2 class="rpt-h2">글자들이 붙고 밀어내는 자리</h2>
      ${lead('여덟 글자는 따로 있지 않고 서로 붙거나 밀어냅니다. 붙는 자리는 사람과 일이 엮이는 곳이고, 밀어내는 자리는 변화가 생기는 곳이에요.')}
      ${rows.length ? table(['관계', '해당 글자', '뜻'], rows, 'rpt-rel-table') : p('이 원국에는 두드러지는 합·충이 적습니다. 글자들이 각자 제자리에 있어 삶의 결이 잔잔한 편입니다.')}
      ${box('한 줄 정리', `<p>${rows.length ? `<b>${esc(rows[0][0])}</b>이 가장 먼저 눈에 들어옵니다. ${esc(rows[0][2])}` : '합과 충이 적은 만큼 스스로 만드는 변화가 많습니다. 선택의 폭이 넓다는 뜻이에요.'}</p>`, 'accent')}
    `));

    out.push(page(meta, ch, '합과 충을 삶에 쓰는 법', `
      <h2 class="rpt-h2">붙는 힘과 밀어내는 힘</h2>
      ${rows.length ? rows.slice(0, 4).map((r) => `<h3 class="rpt-h3">${esc(r[0])} — ${esc(r[1])}</h3>${p(esc(r[2]))}${p(esc(relAdvice(r[0])))}`).join('') : `${p('합과 충이 두드러지지 않는 사주는 사람과 일이 크게 얽히지 않습니다. 대신 내가 원할 때 관계를 만들고 끊을 수 있어요. 그 자유를 어떻게 쓸지가 이 사주의 숙제입니다.')}${p('중요한 인연을 만들고 싶다면 스스로 먼저 손을 내미는 쪽이 좋습니다. 이 사주는 기다리기보다 시작할 때 사람이 모입니다.')}`}
      ${h3('합과 충이 많은 사주의 특징')}
      ${p(`합과 충이 많은 사주는 사람과 일이 크게 엮이고 크게 끊깁니다. 인연이 많고 사건도 많은 대신, 한 번 만난 사람을 오래 가져가는 힘이 있습니다.`)}
      ${p(`이 사주는 ${rows.length >= 3 ? '합과 충이 여러 자리에 있어 삶의 변화가 잦은 편입니다. 변화를 두려워하지 말고, 바뀔 때 정리할 것을 함께 정하세요.' : '합과 충이 많지 않아 삶의 결이 잔잔합니다. 대신 스스로 판을 만들어야 사람과 일이 움직입니다.'}`)}
      ${box('올해의 변화', `<p>올해 세운은 <b>${esc(a.seyun ? a.seyun.ganzhi : '-')}</b>입니다. 이 글자가 원국과 부딪히면 이동·이직·이사 같은 변화가 생기고, 붙으면 인연과 일이 엮입니다. 아래 표에서 올해의 글자가 원국 어느 자리와 만나는지 확인해 보세요.</p>`, 'gold')}
    `));

    // 올해의 합충
    const yearBranch = a.seyun ? a.seyun.branch : null;
    const hits = [];
    if (yearBranch) {
      for (const k of a.r.keys) {
        const b = a.r.pillarDetails[k].branch;
        const pair = [yearBranch, b].sort().join('');
        for (const [rel, list] of Object.entries(br)) {
          if (list && list.some((x) => x.slice(0, 2) === pair || x.includes(yearBranch + b) || x.includes(b + yearBranch))) {
            hits.push([PILLAR_ORDER.find((x) => x.k === k).label, `${yearBranch}${b}`, rel]);
          }
        }
      }
    }
    out.push(page(meta, ch, '올해 세운이 원국과 만나는 자리', `
      <h2 class="rpt-h2">${a.year}년, 어느 자리가 움직이는가</h2>
      ${lead(`올해는 <b>${esc(a.seyun ? a.seyun.ganzhi : '-')}</b>년입니다. 이 글자가 원국의 어느 자리와 만나느냐에 따라 올해의 사건이 놓입니다.`)}
      ${hits.length ? table(['원국 자리', '만나는 글자', '관계'], hits, 'rpt-year-rel') : p(`올해의 글자 <b>${esc(yearBranch || '-')}</b>는 원국의 지지와 크게 부딪히지 않습니다. 큰 변화보다 쌓는 해로 보입니다.`)}
      ${h3('올해의 세 가지 자세')}
      ${p(`① 새로 벌이기보다 하나를 끝내는 해로 쓰세요. 올해는 ${esc(a.seyun ? a.seyun.tenGodStem : '새 기운')}의 기운이라 시작보다 정리가 잘 맞습니다.`)}
      ${p(`② 몸의 신호를 먼저 보세요. 올해의 기운이 강하게 들어오는 자리는 몸도 함께 반응합니다. 잠과 밥을 먼저 챙기면 절반은 지나갑니다.`)}
      ${p(`③ 말과 약속을 조금 더 다듬으세요. 한 번의 실수가 크게 남는 해이니, 중요한 말은 글로 남기고 감정이 올라온 말은 하루 미루세요.`)}
      ${box('올해의 태도', `<p>${hits.some((h) => h[2] === '충' || h[2] === '형') ? '부딪히는 자리가 있으니 그 자리의 사람·일에서 말과 약속을 조심하세요. 대신 그 자리에서 변화가 옵니다. 미뤄 둔 결정을 올해 정리하면 다음 해가 편해집니다.' : '올해는 큰 충돌 없이 흐릅니다. 벌이기보다 하나를 깊게 만드는 해로 쓰면 좋습니다.'}</p>`, 'accent')}
    `));

    return out;
  }

  function relAdvice(kind) {
    switch (kind) {
      case '육합': return '이 자리의 사람과는 오래 이어집니다. 다만 지나치게 엮이면 끊기 어려우니 처음부터 거리를 정해 두세요.';
      case '삼합': return '함께하는 일에서 힘이 커집니다. 혼자 하기 어려운 일을 팀으로 옮겨 보세요.';
      case '충': return '이 자리에서는 이동과 변화가 생깁니다. 바꿔야 할 것을 미루지 말고, 몸과 마음의 속도를 낮춰 가며 움직이세요.';
      case '형': return '말과 예의에서 시험이 옵니다. 맞는 말도 부드럽게, 약속은 문서로 남기세요.';
      case '파': return '약속이 흔들리는 자리입니다. 돈과 일은 구두로 끝내지 말고 한 줄이라도 적어 두세요.';
      case '해': return '서운함이 쌓이기 쉬운 자리입니다. 그날의 오해는 그날 풀고, 밤에 결론을 내리지 마세요.';
      case '원진': return '설명하기 어려운 서운함이 반복됩니다. 상대를 바꾸려 하지 말고 거리를 조금 두세요.';
      case '합': return '귀인이 들어오는 자리입니다. 도움을 받으면 고맙다고 말하고, 그 인연을 오래 가져가세요.';
      default: return '이 자리의 기운을 일과 사람에 어떻게 쓸지가 관건입니다.';
    }
  }

  /* ────────────────────────── 제4장 대운 ────────────────────────── */
  function lifeStage(age) {
    if (age < 10) return '어린 시절 — 집과 가족의 영향을 크게 받는 때';
    if (age < 20) return '배움의 때 — 공부와 친구, 첫 자아가 만들어지는 때';
    if (age < 30) return '시작의 때 — 첫 직장과 첫 관계, 세상에 나가는 때';
    if (age < 40) return '자리 잡는 때 — 일과 사랑의 뿌리를 내리는 때';
    if (age < 50) return '확장의 때 — 가진 것을 키우고 책임이 커지는 때';
    if (age < 60) return '수확과 정리의 때 — 이룬 것을 지키고 다음을 준비하는 때';
    if (age < 70) return '나눔의 때 — 후배와 가족에게 건네는 때';
    return '평안의 때 — 속도보다 마음의 편안함을 먼저 챙기는 때';
  }

  function chapter4(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제4장 대운 — 10년의 흐름';
    const du = a.r.daeun;
    const tableRows = du.list.map((x) => [
      `${x.startAge}~${x.endAge}세`,
      `${x.startYear}년~`,
      { html: `<b>${esc(x.ganzhi)}</b>` },
      x.stemTenGod, x.branchTenGod, x.stage12,
    ]);

    out.push(page(meta, ch, '대운표 — 10년마다 바뀌는 큰 흐름', `
      <h2 class="rpt-h2">대운표</h2>
      ${lead(`대운은 10년마다 바뀌는 큰 계절입니다. ${esc(callName(a))}은 ${du.forward ? '순행' : '역행'}으로 대운이 흐르고, 만 나이 ${du.startAge}세부터 첫 대운이 시작됐어요.`)}
      ${table(['만 나이', '시작 연도', '간지', '천간 십성', '지지 십성', '운성'], tableRows, 'rpt-daeun-table')}
      ${p('대운표의 나이와 시작 연도는 모두 만 나이 기준입니다. 표의 시작 연도는 태어난 해에 대운 시작 나이를 더해 잡았습니다.')}
      ${p(`대운은 10년마다 바뀌는 큰 계절이라, 그 계절에 무엇을 심느냐가 다음 계절의 수확을 정합니다. 그래서 대운을 볼 때는 '무엇이 들어오는가'보다 '그때 나는 무엇을 하고 있었는가'를 함께 봅니다.`)}
      ${p(`표에서 천간은 겉으로 드러나는 일, 지지는 속으로 흐르는 마음을 뜻합니다. 두 글자가 다르면 겉과 속이 다른 10년이 됩니다.`)}
      ${box(meta.annual ? `${meta.year}년에 서 있는 자리` : '지금 서 있는 자리', `<p>${meta.annual ? `${meta.year}년의 만 나이 ${a.r.currentAge}세` : `지금 만 ${a.r.currentAge}세`}, <b>${du.current ? `${du.current.startAge}~${du.current.endAge}세 ${esc(du.current.ganzhi)} 대운` : '대운이 바뀌는 자리'}</b>에 있습니다. ${du.current ? esc(FLOW_LINE(du.current)) : '한 계절이 끝나고 다음 계절로 넘어가는 때라, 마음이 들뜨는 것이 자연스럽습니다.'}</p>`, 'accent')}
    `));

    const cur = du.current;
    out.push(page(meta, ch, meta.annual ? `${meta.year}년 대운 — 이 10년의 숙제` : '지금 대운 — 이 10년의 숙제', `
      <h2 class="rpt-h2">${cur ? `${cur.startAge}~${cur.endAge}세 · ${esc(cur.ganzhi)} 대운` : '대운이 바뀌는 시기'}</h2>
      ${lead(cur ? `${esc(callName(a))}의 ${meta.annual ? `${meta.year}년에 서 있는` : '지금'} 10년은 <b>${esc(cur.ganzhi)}</b>입니다. 겉으로는 <b>${esc(cur.stemTenGod)}</b>, 속으로는 <b>${esc(cur.branchTenGod)}</b>의 기운이 흐르고, 운성은 <b>${esc(cur.stage12)}</b>이에요.` : '지금은 10년의 문턱에 서 있습니다. 문턱에서는 새 계절이 오기 전에 마음이 먼저 들떠요.')}
      ${cur ? `${p(esc(T_.FLOW[cur.stemTenGod]))}${p(esc(T_.TEN_GOD[cur.stemTenGod].body))}${p(`이 10년의 숙제: ${esc(T_.TEN_GOD[cur.stemTenGod].habit)}`)}${p(`운성으로 보면 ${esc(T_.STAGE[cur.stage12] || '')} 이 흐름을 어떻게 쓰느냐가 이 10년의 결을 정합니다.`)}` : p('대운이 바뀌는 때는 큰 결정을 서두르지 않는 편이 좋습니다. 새 계절이 자리를 잡으면 자연스럽게 방향이 보입니다.')}
      ${cur ? `${h3('이 10년의 돈')}${p(esc(GROUP_MONEY[TEN_GROUP[cur.stemTenGod]] || ''))}${h3('이 10년의 사람')}${p(esc(GROUP_PEOPLE[TEN_GROUP[cur.branchTenGod]] || ''))}${h3('이 10년의 몸')}${p(esc(EL_BODY[BRANCH_EL[cur.branch]] || ''))}${h3('이 시기에 조심할 것')}${p(esc(GROUP_MISTAKE[TEN_GROUP[cur.stemTenGod]] || ''))}` : ''}
      ${h3('이 10년이 지나가면')}
      ${p(`대운은 딱 10년입니다. 지금 힘들어도 이 계절이 끝나면 다음 계절이 옵니다. 반대로 지금 잘 풀리고 있어도 그 흐름을 당연하게 여기지 말고 다음을 준비하세요.`)}
      ${box('이 10년에 하면 좋은 일', `<p>${esc(cur ? decadeAdvice(cur) : '올해 안에 큰 지출과 큰 약속을 한 번 더 확인하세요. 새 계절이 시작되면 움직이면 됩니다.')}</p>`, 'gold')}
    `));

    du.list.forEach((x, i) => {
      const isNow = cur && cur.startAge === x.startAge;
      out.push(page(meta, ch, `${x.startAge}~${x.endAge}세 (${x.startYear}~${x.startYear + 9}) · ${x.ganzhi}`, `
        <h2 class="rpt-h2">${x.startAge}~${x.endAge}세 · ${esc(x.ganzhi)}${isNow ? ` <span class="rpt-now">${meta.annual ? `${meta.year}년 기준` : '지금'}</span>` : ''}</h2>
        <div class="rpt-chips">${chip(esc(x.startYear) + '~' + esc(x.startYear + 9) + '년')}${chip('겉 ' + esc(x.stemTenGod))}${chip('속 ' + esc(x.branchTenGod))}${chip('운성 ' + esc(x.stage12))}</div>
        ${p(`이 10년은 <b>${esc(FLOW_LINE(x))}</b>입니다. ${esc(T_.TEN_GOD[x.stemTenGod].one)}이 바람처럼 지나가는 시기예요.`)}
        ${p(esc(T_.TEN_GOD[x.stemTenGod].body))}
        ${p(esc(T_.STAGE[x.stage12] || ''))}
        ${p(`이 시기의 걸음: ${esc(lifeStage(x.startAge))}. ${esc(lifeStageAdvice(x.startAge))}`)}
        ${h3('이 10년의 돈')}${p(esc(GROUP_MONEY[TEN_GROUP[x.stemTenGod]] || ''))}
        ${h3('이 10년의 사람')}${p(esc(GROUP_PEOPLE[TEN_GROUP[x.branchTenGod]] || ''))}
        ${h3('이 10년의 몸')}${p(esc(EL_BODY[BRANCH_EL[x.branch]] || ''))}
        ${h3('이 시기에 조심할 것')}${p(esc(GROUP_MISTAKE[TEN_GROUP[x.stemTenGod]] || ''))}
        ${box('이 10년의 한 걸음', `<p>${esc(decadeAdvice(x))}</p>`, isNow ? 'accent' : '')}
      `));
    });

    return out;
  }

  function FLOW_LINE(x) { return (T().FLOW[x.stemTenGod] || '새로운 기운') + (x.branchTenGod && x.branchTenGod !== x.stemTenGod ? ` · 속으로 ${T().FLOW[x.branchTenGod] || ''}` : ''); }

  function decadeAdvice(x) {
    const map = {
      비견: '내 힘으로 시작할 수 있는 일을 하나 정해 10년 계획으로 나눠 보세요.',
      겁재: '사람과 돈을 함께 쓰는 일은 처음부터 규칙을 정하고 시작하세요.',
      식신: '잘하는 것을 꾸준히 내놓는 10년입니다. 일주일에 한 번, 밖으로 꺼내는 습관을 들이세요.',
      상관: '말과 글, 콘텐츠로 이름을 알리는 10년입니다. 대신 말이 앞서지 않게 한 박자 쉬세요.',
      편재: '큰돈이 드나드는 시기입니다. 남는 돈으로만 움직이고, 빚은 기간을 정해 두세요.',
      정재: '자동이체와 적립처럼 쌓이는 구조를 만드는 데 가장 좋은 10년입니다.',
      편관: '숙제가 많은 10년입니다. 잠과 밥을 먼저 챙기고, 무리한 약속은 하나씩 줄이세요.',
      정관: '맡은 자리에서 신뢰를 쌓는 10년입니다. 직책·자격·계약에 좋은 시기예요.',
      편인: '혼자 깊이 파는 10년입니다. 자격증·연구·공부로 실력을 만드세요.',
      정인: '배움과 도움을 받는 10년입니다. 스승과 문서, 공부에 투자하면 남습니다.',
    };
    return map[x.stemTenGod] || '새 흐름을 살펴 천천히 움직이세요.';
  }

  function lifeStageAdvice(age) {
    if (age < 10) return '아이의 사주라면 부모의 선택이 크게 작용합니다. 아이가 잘하는 것을 더 자주 보게 해 주세요.';
    if (age < 20) return '배움에 투자하고, 친구를 가려 사귀는 연습이 필요합니다.';
    if (age < 30) return '첫 직장과 첫 인연이 이 시기에 정해지는 경우가 많습니다. 실패를 두려워하지 마세요.';
    if (age < 40) return '자리를 잡는 때입니다. 벌이기보다 하나를 깊게 만드는 것이 유리합니다.';
    if (age < 50) return '책임이 커지는 만큼 몸을 먼저 챙기세요. 가진 것을 나누면 더 커집니다.';
    if (age < 60) return '이룬 것을 지키고 다음 세대를 준비하는 때입니다. 무리한 확장은 줄이세요.';
    if (age < 70) return '후배를 세우고 가족과 시간을 쓰는 때입니다.';
    return '속도보다 마음의 편안함을 먼저 챙기세요.';
  }

  /* ────────────────────────── 제5장 세운·월운 ────────────────────────── */
  const MONTH_ADVICE = {
    비견: '내 일을 밀고 나가기 좋은 달',
    겁재: '사람과 돈을 나누는 일이 생기는 달',
    식신: '만들고 내놓기 좋은 달',
    상관: '말과 표현이 살아나는 달',
    편재: '움직이고 벌어들이기 좋은 달',
    정재: '돈을 정리하고 쌓기 좋은 달',
    편관: '숙제가 오는 달, 몸을 챙기세요',
    정관: '약속과 계약을 맺기 좋은 달',
    편인: '혼자 정리하고 공부하기 좋은 달',
    정인: '배우고 도움받기 좋은 달',
  };

  /* ── 월운 지수 게이지 · 해시태그 ── */
  /** 한 달의 안정·대비 지수를 이 사주의 값으로 계산한다 (규칙은 saju.js monthSignal) */
  function monthGauge(a, m) {
    const S_ = S();
    const ctx = {
      yongsin: (a.r.advanced && a.r.advanced.yongsin) || [],
      natalBranches: (a.r.keys || []).map((k) => a.r.pillarDetails[k].branch).filter(Boolean),
      strong: a.strong || [],
    };
    return S_.monthSignal(m, ctx);
  }

  function gaugeRow(label, value, kind) {
    const v = Math.max(0, Math.min(100, Math.round(value)));
    return `<div class="rpt-gauge">
        <span class="rpt-gauge-l">${label}</span>
        <span class="rpt-gauge-track"><span class="rpt-gauge-fill rpt-gauge-${kind}" style="width:${v}%"></span></span>
        <span class="rpt-gauge-n">${v}</span>
      </div>`;
  }

  function monthTagsHTML(sig) {
    return `<div class="rpt-month-tags">${(sig.tags || []).map((t) => `<span class="rpt-tag">#${esc(t)}</span>`).join('')}</div>`;
  }

  /** 한 달 카드 — 머리 · 지수 두 줄 · 해시태그 · 풀이 */
  function monthCard(a, m) {
    const sig = monthGauge(a, m);
    return `<div class="rpt-month-card${m.now ? ' is-now' : ''}">
      <div class="rpt-month-head">
        <b>${esc(m.label)}</b>
        <span class="rpt-month-gz">${esc(m.ganzhi)}</span>
        <span class="rpt-sub">${esc(m.stemTenGod)} · ${esc(m.stage12)}</span>
        ${m.now ? '<span class="rpt-now">이번 달</span>' : ''}
        <span class="rpt-month-level">${esc(sig.level)}</span>
      </div>
      <div class="rpt-gauges">
        ${gaugeRow('안정 지수', sig.stance, 'stance')}
        ${gaugeRow('대비 지수', sig.alert, 'alert')}
      </div>
      ${monthTagsHTML(sig)}
      <p>${esc(monthAdviceText(m))} <span class="rpt-sub">조심할 것: ${esc(MONTH_CAUTION[m.stemTenGod] || '')}</span></p>
    </div>`;
  }

  function chapter5(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제5장 세운과 월운';
    const sy = a.seyun;
    const rows = (a.r.seyun || []).map((x) => [
      `${x.year}년`,
      { html: `<b>${esc(x.ganzhi)}</b>` },
      x.tenGodStem, x.tenGodBranch, x.stage12,
      x.year === a.year ? { html: meta.annual ? `<b>${a.year}년</b>` : '<b>올해</b>' } : '',
    ]);

    out.push(page(meta, ch, `${a.year}년 세운 — ${meta.annual ? '그해의 기운' : '올해의 기운'}`, `
      <h2 class="rpt-h2">${a.year}년, ${meta.annual ? '신년운세' : '올해'}</h2>
      ${lead(`세운은 해마다 바뀌는 그해의 기운입니다. ${a.year}년은 <b>${esc(sy ? sy.ganzhi : '-')}</b>년이에요.`)}
      ${sy ? `<div class="rpt-chips">${chip((meta.annual ? `${a.year}년 ` : '올해 ') + esc(sy.ganzhi))}${chip('겉 ' + esc(sy.tenGodStem))}${chip('속 ' + esc(sy.tenGodBranch))}${chip('운성 ' + esc(sy.stage12))}${chip('만 ' + a.r.currentAge + '세')}</div>
      ${p(`올해는 겉으로 <b>${esc(T_.TEN_GOD[sy.tenGodStem].one)}</b>이 들어오는 해입니다. ${esc(T_.TEN_GOD[sy.tenGodStem].body)}`)}
      ${p(`속으로는 <b>${esc(sy.tenGodBranch)}</b>의 기운이 함께 흐릅니다. ${esc(T_.TEN_GOD[sy.tenGodBranch].one)}이 겉과 다르면, 사람이 보는 나와 내가 느끼는 내가 다를 수 있어요.`)}
      ${p(`운성으로는 <b>${esc(sy.stage12)}</b>입니다. ${esc(T_.STAGE[sy.stage12] || '')}`)}
      ${h3('올해의 돈')}${p(esc(sy ? GROUP_MONEY[TEN_GROUP[sy.tenGodStem]] : ''))}
      ${h3('올해의 사람')}${p(esc(sy ? GROUP_PEOPLE[TEN_GROUP[sy.tenGodBranch]] : ''))}
      ${h3('올해의 몸')}${p(esc(sy ? EL_BODY[BRANCH_EL[sy.branch]] : ''))}
      ${p(`세운은 그해의 날씨입니다. 날씨를 바꿀 수는 없지만 우산을 챙길 수는 있습니다. 올해의 기운을 미리 알고 준비하면 같은 일도 훨씬 가볍게 지나갑니다.`)}
      ${box('올해의 한 줄', `<p>${esc(MONTH_ADVICE[sy.tenGodStem] || '새 흐름을 살피는 해')}입니다. ${esc(T_.TEN_GOD[sy.tenGodStem].habit)}</p>`, 'accent')}` : p('올해 세운을 계산하지 못했습니다.')}
    `));

    out.push(page(meta, ch, meta.annual ? `10년 세운 지도 — ${a.year}년 전후 10년` : '10년 세운 지도 — 앞으로의 흐름', `
      <h2 class="rpt-h2">10년 세운 지도</h2>
      ${lead(meta.annual ? `대운이 큰 계절이라면 세운은 그해의 날씨입니다. ${a.year}년을 가운데 두고 앞뒤 10년의 날씨를 펼쳐 봅니다.` : '대운이 큰 계절이라면 세운은 그해의 날씨입니다. 앞으로 10년의 날씨를 미리 펼쳐 봅니다.')}
      ${table(['해', '간지', '천간 십성', '지지 십성', '운성', ''], rows, 'rpt-seyun-table')}
      ${p(`표를 볼 때는 간지보다 십성을 먼저 보세요. 같은 해라도 사람마다 들어오는 기운이 다르기 때문입니다. 재성의 해는 돈이 움직이고, 관성의 해는 책임이 늘고, 인성의 해는 배움이 들어옵니다.`)}
      ${p(`10년을 한 장에 놓고 보면 흐름이 보입니다. 좋은 해가 이어지면 그 사이에 기반을 만들고, 조심할 해가 오면 몸과 약속을 먼저 챙기세요.`)}
      ${box('좋은 해와 조심할 해', `<p>${(a.r.seyun || []).filter((x) => ['정관', '정재', '정인', '식신'].includes(x.tenGodStem)).map((x) => `${x.year}년`).join(' · ') || '두드러진 해가 없습니다.'} 은(는) 비교적 순하게 흐르는 해입니다. 큰 결정과 시작은 이 해에 두세요.</p><p>${(a.r.seyun || []).filter((x) => ['편관', '겁재', '상관'].includes(x.tenGodStem)).map((x) => `${x.year}년`).join(' · ') || ''} 은(는) 숙제가 오는 해입니다. 몸과 약속을 미리 챙겨 두세요.</p>`, 'gold')}
    `));

    const months = a.months || [];
    const monthly = meta.annual ? `${a.year}년 1~12월` : '앞으로 12달';
    out.push(page(meta, ch, `${monthly} — 월운표`, `
      <h2 class="rpt-h2">${monthly}</h2>
      ${lead(meta.annual ? `월운은 달마다 바뀌는 기운입니다. ${a.year}년 1월부터 12월까지 한 해를 달마다 적었습니다. 시기는 양력 달 기준이에요.` : '월운은 달마다 바뀌는 기운입니다. 오늘부터 12달을 순서대로 적었습니다. 시기는 양력 달 기준이에요.')}
      ${table(['달', '간지', '겉', '속', '운성', '안정', '대비'], months.map((m) => {
        const sig = monthGauge(a, m);
        return [m.label, { html: `<b>${esc(m.ganzhi)}</b>` }, m.stemTenGod, m.branchTenGod, m.stage12,
          { html: `<b>${sig.stance}</b>` }, { html: `<b>${sig.alert}</b>` }];
      }), 'rpt-month-table')}
      ${p(`월운은 절기로 바뀝니다. 그래서 양력 달과 조금 어긋나 보일 수 있어요. 표의 달은 양력 달 기준으로 묶어 적었습니다.`)}
      ${p(`달을 읽을 때는 그달의 천간(겉으로 하는 일)과 지지(속으로 느끼는 마음)를 나눠 보세요. 겉과 속이 다르면 마음이 분주한 달입니다.`)}
      ${box('안정·대비 지수는 이렇게 계산했습니다', `<p><b>안정 지수</b>는 그달의 십신이 주는 힘, 용신·희신이 들어오는지, 원국 지지와 육합·삼합이 되는지, 운성의 세기에 따라 올라가고 충·형·파·해·원진이 생기면 내려갑니다. <b>대비 지수</b>는 편관·겁재·상관처럼 미리 준비해야 하는 기운과 충·원진의 작용에 무게를 둔 값입니다.</p><p>두 지수 모두 50을 기준으로 반가운 것과 조심할 것을 더하고 빼서 5~97 사이로 맞춘 참고값입니다. 높고 낮음이 좋고 나쁨이 아니라, 그달에 무엇을 먼저 할지 고르는 기준으로 쓰세요.</p>`, 'gold')}
      ${meta.annual ? box(`${a.year}년 1월 — 한 해의 출발`, `<p>${a.year}년은 <b>${esc(sy ? sy.ganzhi : '-')}</b>년이고, 1월은 <b>${esc(months[0] ? months[0].ganzhi : '-')}</b>, ${esc(months[0] ? MONTH_ADVICE[months[0].stemTenGod] : '')}입니다. 한 해를 여는 달이라 급한 결정보다 정리와 계획에 쓰면 좋아요.</p>`, 'accent') : box('이번 달', `<p>이번 달은 <b>${esc(months[0] ? months[0].ganzhi : '-')}</b>, ${esc(months[0] ? MONTH_ADVICE[months[0].stemTenGod] : '')}입니다. 급한 결정보다 정리와 준비에 쓰면 좋아요.</p>`, 'accent')}
    `));

    for (let i = 0; i < months.length; i += 3) {
      const part = months.slice(i, i + 3);
      out.push(page(meta, ch, `12달 해석 (${i + 1}~${i + part.length}번째 달)`, `
        <h2 class="rpt-h2">${i + 1}번째 ~ ${i + part.length}번째 달</h2>
        ${lead('달마다 안정 지수와 대비 지수를 달아 무게를 보여 드렸습니다. 해시태그는 그달에 먼저 챙길 것만 두세 개로 줄였어요.')}
        ${part.map((m) => monthCard(a, m)).join('')}
        ${box('이 달들을 쓰는 법', '<p>달마다 좋고 나쁨이 있는 것이 아니라, 그 달에 무엇을 하면 편한지가 있습니다. 안정 지수가 높은 달에는 중요한 약속과 결정을, 대비 지수가 높은 달에는 확인과 정리에 시간을 쓰세요.</p>')}
      `));
    }

    const three = (a.r.seyun || []).filter((x) => x.year >= a.year && x.year <= a.year + 2);
    const threeTitle = meta.annual ? `${a.year}년부터 3년` : '앞으로 3년';
    out.push(page(meta, ch, `${threeTitle} — 무엇부터 할까`, `
      <h2 class="rpt-h2">${threeTitle}</h2>
      ${lead(meta.annual ? `${a.year}년부터 3년을 한 장에 놓고 순서를 정해 봅니다.` : '시기는 오늘부터 앞으로만 말합니다. 3년을 한 장에 놓고 순서를 정해 봅니다.')}
      ${three.map((x) => `<h3 class="rpt-h3">${x.year}년 · ${esc(x.ganzhi)} — ${esc(x.tenGodStem)}</h3>${p(`${esc(T_.FLOW[x.tenGodStem] || '')}. ${esc(MONTH_ADVICE[x.tenGodStem] || '')}입니다. ${esc(T_.TEN_GOD[x.tenGodStem].habit)}`)}`).join('')}
      ${table(['해', '간지', '겉의 기운', '이 해에 할 일'], three.map((x) => [`${x.year}년`, { html: `<b>${esc(x.ganzhi)}</b>` }, x.tenGodStem, MONTH_ADVICE[x.tenGodStem] || '']), 'rpt-3year')}
      ${box('3년의 순서', `<p>${esc(threeAdvice(three))}</p>`, 'gold')}
    `));

    return out;
  }

  function monthAdviceText(m) {
    const T_ = T();
    return `${m.label}은 ${m.ganzhi}월로, 겉으로 '${m.stemTenGod}'의 기운이 흐릅니다. ${T_.TEN_GOD[m.stemTenGod].one}이라 ${MONTH_ADVICE[m.stemTenGod]}입니다. ${T_.TEN_GOD[m.stemTenGod].habit}`;
  }

  function threeAdvice(three) {
    if (!three.length) return '세운을 계산하지 못했습니다.';
    const first = three[0];
    return `${three[0].year}년은 ${MONTH_ADVICE[three[0].tenGodStem]}이니 그 일을 먼저 끝내세요. ${three[1] ? `${three[1].year}년에는 ${MONTH_ADVICE[three[1].tenGodStem]}이니 새로 벌이기보다 ${first.year}년에 시작한 것을 이어 가세요.` : ''} ${three[2] ? `${three[2].year}년은 ${MONTH_ADVICE[three[2].tenGodStem]}입니다. 그해에 결실을 확인하면 됩니다.` : ''}`;
  }

  /* ────────────────────────── 제6장 아홉 주제 ────────────────────────── */
  function chapter6(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제6장 아홉 가지 주제';
    const counts = tenGodCounts(a);
    const c = (k) => counts[k] || 0;
    const name = callName(a);
    const strongEls = a.strong.map((e) => T_.EL[e].name).join('·');
    const marital = maritalOf(meta);
    const mb = MARITAL_BRANCH[marital] || null;
    const jobKind = jobOf(meta);
    const jb = JOB_BRANCH[jobKind] || null;

    /* 1. 성격 */
    out.push(page(meta, ch, '성격과 기질 — 겉의 나, 속의 나', `
      <h2 class="rpt-h2">1. 성격과 기질</h2>
      ${lead(`사주로 성격을 말할 때는 세 겹을 봅니다. 겉으로 드러나는 나, 속에 있는 나, 그리고 사람들 사이에서 쓰는 나예요.`)}
      ${h3('겉으로 드러나는 나')}${p(`${esc(T_.DM[a.r.dayStem].outer)}`)}
      ${h3('속에 있는 나')}${p(`${esc(T_.DM[a.r.dayStem].inner)}`)}
      ${h3('사람들 사이에서 쓰는 나')}${p(`비견·겁재가 ${c('비견') + c('겁재')}개, 식신·상관이 ${c('식신') + c('상관')}개입니다. ${c('비견') + c('겁재') >= 2 ? '사람과 어울리는 힘이 많아 여럿이 있는 자리에서 에너지가 올라갑니다. 다만 내 몫을 나누는 일이 생기면 서운함을 삼키지 마세요.' : '혼자 있는 시간이 있어야 충전되는 편입니다. 사람을 만나는 날과 혼자인 날을 번갈아 두면 마음이 편해져요.'}`)}
      ${p(`${strongEls}의 기운이 많아 ${esc(T_.EL[a.strong[0]].outer.split('.')[0])}는 말을 자주 듣습니다. 이것이 이 사람의 첫인상입니다.`)}
      ${box('성격의 한 줄', `<p>${esc(T_.DM[a.r.dayStem].gift)}이 가장 큰 무기입니다. 그늘은 ${esc(T_.DM[a.r.dayStem].shadow.split('.')[0])}는 점이에요.</p>`, 'accent')}
    `, { ai: 'personality' }));

    out.push(page(meta, ch, '성격을 다루는 법 — 그늘을 무기로', `
      <h2 class="rpt-h2">그늘을 무기로 바꾸는 연습</h2>
      ${p(`성격은 고치는 것이 아니라 쓰는 것입니다. 같은 기질도 어디에 쓰느냐에 따라 무기가 되고 짐이 됩니다.`)}
      ${h3('이 사람이 지칠 때 나오는 모습')}${p(esc(T_.DM[a.r.dayStem].shadow))}
      ${h3('지칠 때 먼저 할 일')}${p(`${esc(callName(a))}은 ${esc(T_.EL[a.dm.el].word)}이 강한 사람입니다. 지칠 때는 그 힘을 사람에게 쓰지 말고 혼자 쓰세요. ${esc(T_.EL[a.dm.el].act)}가 가장 빠른 회복법입니다.`)}
      ${h3('사람에게 쓰는 법')}${p(`가장 가까운 사람에게는 결론보다 마음을 먼저 말하세요. "그렇게 하면 안 돼" 대신 "나는 이렇게 느꼈어"로 시작하면 같은 말도 두 배로 부드럽게 들어갑니다.`)}
      ${box('오늘부터', `<p>하루에 한 번, 오늘 기분을 한 단어로 정해 보세요. 그 한 단어가 이 사주의 그늘을 밝히는 첫 등불이 됩니다.</p>`, 'gold')}
    `));

    /* 2. 재물 */
    const money = c('정재') + c('편재');
    out.push(page(meta, ch, '재물과 사업 — 돈이 들어오는 길', `
      <h2 class="rpt-h2">2. 재물과 사업</h2>
      ${lead('재물은 두 가지로 봅니다. 내가 벌어서 쌓는 힘(정재)과 크게 움직여 버는 힘(편재)이에요.')}
      <div class="rpt-chips">${chip('정재 ' + c('정재'))}${chip('편재 ' + c('편재'))}${chip('식상 ' + (c('식신') + c('상관')))}${chip('비겁 ' + (c('비견') + c('겁재')))}</div>
      ${p(`재성은 모두 <b>${money}개</b>입니다. ${money >= 3 ? '돈을 다루는 힘이 많은 편이라 벌이와 관리가 모두 되는 사주입니다. 다만 돈이 많이 들어오는 만큼 나가는 길도 넓어서, 남는 돈을 먼저 떼어 두는 습관이 관건이에요.' : money === 0 ? '재성이 원국에 없습니다. 이것은 돈이 없다는 뜻이 아니라, 돈이 저절로 굴러오는 쪽보다 내가 벌어서 만드는 쪽이라는 뜻이에요. 손으로 만든 결과물이 돈이 되는 일이 잘 맞습니다.' : '재성이 적은 편입니다. 한 번에 크게 버는 쪽보다 꾸준히 쌓는 쪽이 이 사주에 맞습니다.'}`)}
      ${p(`식상(만들어 내는 힘)이 <b>${c('식신') + c('상관')}개</b>입니다. ${c('식신') + c('상관') >= 2 ? '내가 만든 것을 팔 수 있는 사주입니다. 손재주·글·말·콘텐츠처럼 결과물이 남는 일에서 돈이 따라옵니다.' : '만들어 내는 힘이 적으니, 직접 만들기보다 잘 만든 것을 골라 파는 쪽이 편합니다.'}`)}
      ${box('재물의 한 줄', `<p>${money >= 3 ? '벌이는 좋지만 새는 구멍도 큽니다. 들어오는 돈의 절반은 손대지 않는 통에 먼저 넣으세요.' : '크게 한 번보다 작게 자주 버세요. 쌓이는 구조를 만드는 것이 이 사주의 재테크입니다.'}</p>`, 'accent')}
    `, { ai: 'money' }));

    out.push(page(meta, ch, '재물을 지키는 구조', `
      <h2 class="rpt-h2">돈이 새는 구멍과 막는 법</h2>
      ${p(`비겁(나와 비슷한 힘)이 <b>${c('비견') + c('겁재')}개</b>입니다. ${c('비견') + c('겁재') >= 2 ? '사람 때문에 돈이 나가는 자리가 생깁니다. 빌려주기, 함께 투자하기, 보증 서기는 이 사주에 가장 위험한 지출입니다. 정이 앞서도 한 번 더 미루세요.' : '사람 때문에 돈이 나가는 일은 적은 편입니다. 대신 혼자 결정할 때 지출이 커지니 큰 지출 전날 밤에 한 번 더 보세요.'}`)}
      ${h3('이 사주에 맞는 돈 관리 3단계')}
      ${p(`① 들어오는 돈의 30%는 자동이체로 먼저 떼어 둡니다. ② 남은 돈으로만 생활하고, 카드 결제일과 통장을 하나로 모읍니다. ③ 세 달에 한 번, 지출을 한 줄로 적어 봅니다. 이 세 가지가 이 사주의 재물 그릇을 키웁니다.`)}
      ${h3(jb ? esc(jb.moneyBizHead) : '사업을 한다면')}${p(`${c('편관') + c('정관') >= 2 ? '관성이 있어 조직과 계약을 다루는 힘이 있습니다. 사업보다는 직장·전문직 안에서 책임을 맡는 쪽이 안정적이에요.' : '관성이 적어 혼자 판을 만드는 쪽이 편합니다. 다만 계약서와 정산은 반드시 문서로 남기세요.'}`)}      ${h3('돈과 사람의 거리')}
      ${p(`이 사주는 사람을 통해 돈이 오는 구조입니다. 그래서 사람을 끊으면 돈도 끊깁니다. 다만 사람과 돈을 같은 통에 넣으면 관계가 상합니다. 일과 돈은 문서로, 마음은 마음대로 나눠 두세요.`)}
      ${p(`큰돈이 들어오는 해에는 지출도 함께 커집니다. 들어온 돈의 절반을 먼저 옮겨 두는 습관 하나가 이 사주의 재물을 지킵니다.`)}
      ${box('주의', '<p>점술이나 상담으로 큰돈을 만들겠다는 계획은 이 사주에 맞지 않습니다. 사람을 오래 만나 신뢰를 쌓고, 그 신뢰가 돈이 되는 구조가 가장 안전합니다.</p>', 'gold')}
    `));

    /* 3. 직업 */
    out.push(page(meta, ch, '직업과 적성 — 잘하는 일, 오래 하는 일', `
      <h2 class="rpt-h2">3. 직업과 적성</h2>
      ${lead('직업은 세 가지가 겹치는 곳에서 정해집니다. 잘하는 것(식상), 책임질 수 있는 것(관성), 배운 것(인성)이에요.')}
      <div class="rpt-chips">${chip('식상 ' + (c('식신') + c('상관')))}${chip('관성 ' + (c('편관') + c('정관')))}${chip('인성 ' + (c('편인') + c('정인')))}</div>
      ${p(`이 사주는 ${(c('식신') + c('상관')) >= (c('편관') + c('정관')) ? '만들어 내는 힘이 책임지는 힘보다 큽니다. 시키는 일을 하는 쪽보다 내가 만들어 내놓는 일에서 오래 갑니다.' : '책임지는 힘이 큽니다. 조직 안에서 자리를 맡고 지키는 일이 오래 맞습니다.'} ${esc(T_.EL[a.dm.el].job)}이 기본 적성입니다.`)}
      ${p(`인성이 <b>${c('편인') + c('정인')}개</b>입니다. ${c('편인') + c('정인') >= 2 ? '배우고 자격을 쌓는 데 힘이 있습니다. 자격증·전문 과정이 곧 연봉이 됩니다.' : '배움은 필요할 때 짧게, 실전에서 익히는 쪽이 효율적입니다.'}`)}
      ${box('일의 한 줄', `<p>${(c('식신') + c('상관')) >= 2 ? '만들어서 보여 주는 일' : '맡아서 지켜 내는 일'}이 오래 갑니다. ${esc(T_.EL[a.dm.el].job)}에서 시작해 보세요.</p>`, 'accent')}
    `, { ai: 'work' }));

    out.push(page(meta, ch, '일에서 오래 가는 법', `
      <h2 class="rpt-h2">오래 가는 일의 조건</h2>
      ${p(`직업을 고를 때 이 사주가 먼저 봐야 할 것은 '돈이 되는가'보다 '10년을 할 수 있는가'입니다. ${esc(callName(a))}은 ${esc(T_.DM[a.r.dayStem].shadow.split('.')[0])}는 점이 있어, 맞지 않는 일을 오래 하면 몸이 먼저 신호를 보냅니다.`)}
      ${h3('잘 맞는 환경')}${p(`${(c('편관') + c('정관')) >= 2 ? '규칙이 있는 조직, 책임이 분명한 자리' : '자율성이 있는 환경, 혼자 집중할 수 있는 자리'}가 편합니다. ${(c('비견') + c('겁재')) >= 2 ? '사람이 많은 곳에서 에너지가 오르지만, 내 몫이 분명해야 오래 갑니다.' : '사람을 많이 상대하는 일은 짧게, 깊이 집중하는 일은 길게 배치하세요.'}`)}
      ${h3(jb ? esc(jb.moveTitle) : '이직을 생각한다면')}${p(jb ? jb.moveText(a) : `바꾸는 시기는 세운이 움직이는 해가 좋습니다. 올해는 <b>${esc(a.seyun ? a.seyun.tenGodStem : '-')}</b>의 기운이니, ${esc(a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : '')}입니다. 이 시기에 준비하고, 결정은 서두르지 마세요.`)}
      ${p(`일이 안 풀릴 때는 능력이 아니라 자리 문제일 때가 많습니다. 같은 능력도 맞는 자리에서 두 배가 되고, 맞지 않는 자리에서 반으로 줄어듭니다. 지금 자리가 나를 쓰고 있는지, 내가 자리를 쓰고 있는지 한 번 물어보세요.`)}
      ${p(`이 사주가 오래 가는 일의 공통점은 '내가 없으면 안 되는 일'입니다. 남이 대신할 수 있는 일은 오래 해도 나의 것이 되지 않습니다.`)}
      ${box('10년 뒤의 나', `<p>이 사주는 한 우물을 파면 10년 뒤 그 우물이 재산이 됩니다. 지금 잘하는 것을 버리지 말고, 거기에 하나씩 얹으세요.</p>`, 'gold')}
    `));

    /* 4. 애정 */
    const spouse = a.r.input.gender === '남' ? (c('정재') + c('편재')) : (c('정관') + c('편관'));
    out.push(page(meta, ch, '애정과 결혼 — 가까운 사람에게 다정한가', `
      <h2 class="rpt-h2">4. 애정과 결혼</h2>
      ${lead(mb ? mb.loveLead : '애정은 배우자 자리(일지)와 배우자성(남자는 재성, 여자는 관성)으로 봅니다. 두 곳이 서로 다른 말을 할 때가 있어요.')}
      <div class="rpt-chips">${chip('일지 ' + esc(a.r.dayBranch))}${chip('배우자성 ' + spouse + '개')}${chip('도화 ' + ((a.r.sals.day && a.r.sals.day.special.includes('도화')) ? '있음' : '없음'))}</div>
      ${p(`배우자 자리인 일지는 <b>${esc(a.r.dayBranch)}(${esc(a.r.pillarDetails.day.branchKo)})</b>입니다. ${esc(branchLoveText(a.r.dayBranch))}`)}
      ${p(`배우자성은 <b>${spouse}개</b>입니다. ${spouse >= 2 ? '인연이 여러 번 스치거나, 한 사람과 오래 가더라도 관계 안에서 역할이 여러 번 바뀝니다. 서두르지 말고 오래 보는 쪽이 좋아요.' : spouse === 0 ? '배우자성이 원국에 없습니다. 인연이 늦거나, 스스로 만드는 쪽입니다. 소개와 모임보다 내 일을 하는 자리에서 자연스럽게 만나는 인연이 오래갑니다.' : '인연이 한 번에 또렷하게 오는 편입니다. 다만 그 한 사람에게 마음을 다 쓰다 보니, 상대가 지칠 수 있어요.'}`)}
      ${box('애정의 한 줄', `<p>${esc(loveAdvice(a))}</p>`, 'accent')}
    `, { ai: 'love' }));

    out.push(page(meta, ch, '인연을 오래 가게 하는 법', `
      <h2 class="rpt-h2">${mb ? esc(mb.coupleTitle) : '다정함을 오래 쓰는 법'}</h2>
      ${p(`이 사주는 ${esc(T_.DM[a.r.dayStem].gift)}이 있어, 마음이 깊어지면 상대를 아주 잘 챙깁니다. 문제는 그 챙김이 상대에게는 부담이 될 때예요.`)}
      ${h3('다툴 때')}${p('상대를 바꾸려는 말 대신, 내가 느낀 것을 말하세요. "너는 왜 항상 그래" 대신 "그때 나는 서운했어"로 시작하면 싸움이 반으로 줄어듭니다.')}
      ${h3(mb ? esc(mb.coupleCueTitle) : '인연이 오는 자리')}${p(mb ? esc(mb.coupleCueText) : `${esc(T_.EL[a.dm.el].job)}처럼 내가 몰입하는 일을 할 때 인연이 옵니다. 억지로 만남을 늘리기보다, 내가 잘하는 자리에서 자연스럽게 만나세요.`)}
      ${p(`관계에서 이 사주가 가장 조심할 것은 '말하지 않고 기다리는 것'입니다. 상대는 눈치로 알 수 없고, 나는 알려 주지 않으면 서운함이 쌓입니다. 한 문장을 더 말하는 것이 이 사주의 사랑법입니다.`)}
      ${p(mb && (marital === 'married' || marital === 'widowed') ? `지금의 관계를 남과 비교하지 마세요. 두 사람만의 속도를 지키는 쪽이 오래 갑니다.` : `인연이 늦다고 조급해하지 마세요. 이 사주는 늦게 만난 사람과 오래 가는 쪽입니다.`)}
      ${box(mb ? mb.loveBoxTitle : '결혼을 생각한다면', `<p>${esc(loveBoxText(a, marital))}</p>`, 'gold')}
    `));

    /* 5. 건강 */
    out.push(page(meta, ch, '건강과 생활 — 몸이 보내는 신호', `
      <h2 class="rpt-h2">5. 건강과 생활</h2>
      ${lead('사주로 병을 진단하지는 않습니다. 대신 어느 기운이 약해 몸의 어느 쪽이 먼저 피로해지는지, 생활로 어떻게 채우면 되는지를 봅니다.')}
      ${p(`이 사주에서 가장 많은 기운은 <b>${esc(strongEls)}</b>이고, ${a.missing.length ? `비어 있는 기운은 <b>${esc(a.missing.map((e) => T_.EL[e].name).join('·'))}</b>입니다.` : `가장 적은 기운은 <b>${esc(a.weak.map((e) => T_.EL[e].name).join('·'))}</b>입니다.`}`)}
      ${(a.missing.length ? a.missing : a.weak).map((e) => `<h3 class="rpt-h3">${T_.EL[e].emoji} ${esc(T_.EL[e].name)}의 자리</h3>${p(esc(T_.EL[e].health))}${p(`채우는 습관: ${esc(T_.EL[e].act)}`)}`).join('')}
      ${box('꼭 드리는 말씀', '<p>여기 적힌 것은 사주를 생활 습관으로 옮긴 이야기입니다. 몸에 이상이 느껴지면 병원에서 진료를 받으세요. 이 분석지는 진단이나 처방을 대신하지 않습니다.</p>', 'gold')}
    `, { ai: 'health' }));

    out.push(page(meta, ch, '생활 리듬 처방', `
      <h2 class="rpt-h2">하루의 리듬</h2>
      ${p(`사주에서 몸을 다스리는 방법은 크게 두 가지입니다. 많은 기운은 덜어 내고, 적은 기운은 채우는 것이에요.`)}
      ${h3('덜어 내는 법')}${p(`${esc(strongEls)}의 기운이 많습니다. ${esc(T_.EL[a.strong[0]].excess)}`)}
      ${h3('채우는 법')}${p(`${a.missing.length ? esc(a.missing.map((e) => T_.EL[e].act).join(' / ')) : esc(a.weak.map((e) => T_.EL[e].act).join(' / '))}을 일주일에 세 번, 10분씩 해 보세요.`)}
      ${h3('잠')}${p(`잠은 이 사주에 가장 큰 보약입니다. 특별히 밤 11시에서 새벽 1시 사이에 잠들어 있는 것이 좋아요. 그 시간에 몸이 다음 날의 기운을 채웁니다.`)}
      ${h3('몸과 마음은 붙어 있습니다')}
      ${p(`몸이 무거운 날은 마음도 가라앉습니다. 반대로 마음이 급한 날은 잠이 얕아집니다. 그래서 이 사주는 몸을 먼저 세우는 편이 마음을 다스리는 지름길입니다.`)}
      ${p(`잠들기 전 30분을 화면 없이 보내는 것, 아침에 물 한 잔을 마시는 것, 저녁에 오늘 잘한 일 하나를 적는 것. 이 세 가지가 이 사주의 기운을 가장 고르게 만듭니다.`)}
      ${box('이번 주에 하나만', '<p>가장 쉬운 것 하나를 골라 일주일만 해 보세요. 사주를 고치는 것은 큰 결심이 아니라 작은 반복입니다.</p>', 'accent')}
    `));

    /* 6. 대인 */
    const big = c('비견') + c('겁재');
    out.push(page(meta, ch, '대인관계 — 누가 나를 돕고 누가 나를 지치게 하는가', `
      <h2 class="rpt-h2">6. 대인관계</h2>
      ${lead('사람은 사주의 기운이 나를 채워 주는 쪽과, 빼앗아 가는 쪽으로 나뉩니다. 나쁜 사람이 아니라 나에게 맞는 사람이 따로 있는 것이에요.')}
      <div class="rpt-chips">${chip('비겁 ' + big)}${chip('인성 ' + (c('편인') + c('정인')))}${chip('식상 ' + (c('식신') + c('상관')))}</div>
      ${p(`비겁이 <b>${big}개</b>입니다. ${big >= 3 ? '사람이 많고 인연이 넓습니다. 다만 모두와 가까워지려 하면 정작 내 편이 누구인지 모르게 됩니다. 세 사람만 깊게 남기세요.' : big === 0 ? '혼자 있는 시간이 많은 편입니다. 사람을 먼저 찾지 않아도, 한 번 만난 인연을 오래 가는 쪽이에요.' : '가까운 사람은 몇 명이면 충분한 편입니다. 넓히기보다 깊게 가는 쪽이 맞습니다.'}`)}
      ${p(`나를 채워 주는 사람은 <b>${esc(T_.EL[MAKES_ME[a.dm.el]].name)}</b>의 기운을 가진 사람, 혹은 ${esc(T_.EL[a.dm.el].name)}${josa(T_.EL[a.dm.el].name, '을', '를')} 필요로 하는 사람입니다. 이런 사람과 일하면 에너지가 남아요.`)}
      ${h3('관계의 거리')}
      ${p(`가까운 사람에게는 다정하고 먼 사람에게는 정중한 것이 이 사주에 맞습니다. 모든 사람에게 똑같이 잘하려다 지치면, 정작 챙겨야 할 사람에게 소홀해집니다.`)}
      ${p(`한 달에 한 번, 내 편 세 사람에게 먼저 연락해 보세요. 이 사주의 복은 그 셋에서 옵니다.`)}
      ${box('사람의 한 줄', `<p>${esc(peopleAdvice(a))}</p>`, 'accent')}
    `, { ai: 'people' }));

    /* 7. 가족 */
    out.push(page(meta, ch, '가족 — 가장 가까운 사람에게', `
      <h2 class="rpt-h2">7. 가족</h2>
      ${p(`가족은 사주에서 가장 가까운 자리입니다. 부모·형제·배우자·자녀가 각각 어느 기운으로 연결되는지 보면, 왜 특정한 사람과 유독 부딪히는지 알 수 있어요.`)}
      ${p(`이 사주에서 부모 자리는 <b>${esc(a.r.tenGods.month ? a.r.tenGods.month.stem : '-')}</b>입니다.`)}
      ${p(familyText(a))}
      ${h3('가족과의 거리')}
      ${p(`이 사주는 가족에게 가장 좋은 얼굴을 보이려 애씁니다. 그 마음이 오래 쌓이면 정작 힘들 때 말하지 못합니다. 가족에게는 잘한 일보다 힘든 일을 먼저 말해 보세요.`)}
      ${h3('가족에게 쓰는 말')}${p('가족에게는 결론을 먼저 말하지 마세요. "그건 안 돼"보다 "네가 어떻게 생각하는지 먼저 들려줘"로 시작하면 같은 말도 훨씬 잘 들어갑니다.')}
      ${box('가족의 한 줄', '<p>가장 가까운 사람에게 가장 좋은 얼굴을 보이세요. 이 사주의 복은 가까운 사람에게서 옵니다.</p>', 'gold')}
    `));

    /* 8. 학업 */
    out.push(page(meta, ch, '학업과 자기계발 — 무엇을 배우면 남는가', `
      <h2 class="rpt-h2">8. 학업과 자기계발</h2>
      ${p(`배움은 인성(받아들이는 힘)과 식상(내놓는 힘)으로 봅니다. 인성이 많으면 오래 배우는 쪽, 식상이 많으면 배운 것을 바로 쓰는 쪽이 맞아요.`)}
      ${p(`이 사주는 인성 <b>${c('편인') + c('정인')}개</b>, 식상 <b>${c('식신') + c('상관')}개</b>입니다. ${(c('편인') + c('정인')) >= (c('식신') + c('상관')) ? '배운 것을 오래 품는 쪽입니다. 자격증과 전문 과정이 남습니다.' : '배운 것을 바로 써먹는 쪽입니다. 이론보다 실습이 빠릅니다.'}`)}
      ${p(`지금 배우고 싶은 것이 있다면 <b>${esc(T_.EL[a.dm.el].job)}</b>에 닿는지 확인해 보세요. 그 계열이면 배움이 오래 갑니다.`)}
      ${h3('배운 것을 남기는 방법')}
      ${p(`배운 것을 그대로 두면 사라집니다. 한 번 배운 것은 한 번 써 먹고, 한 번 설명해 보세요. 설명할 수 있으면 내 것이 됩니다.`)}
      ${p(`이 사주는 ${esc((c('편인') || 0) + (c('정인') || 0) >= 2 ? '오래 배우는 쪽이라 자격과 전문성이 남습니다. 서두르지 말고 깊게 파세요.' : '짧게 배워 바로 쓰는 쪽입니다. 실전에서 익히는 편이 효율적입니다.')}`)}
      ${box('배움의 한 줄', '<p>한 번에 여러 개를 배우면 남는 것이 없습니다. 하나를 골라 세 달만 이어 보세요. 이 사주는 그렇게 쌓인 것이 재산이 됩니다.</p>', 'accent')}
    `));

    /* 9. 자녀·후배 */
    out.push(page(meta, ch, '자녀와 후배 — 나를 이어 가는 사람들', `
      <h2 class="rpt-h2">9. 자녀와 후배</h2>
      ${p(`자녀와 후배는 식상(내가 만들어 내놓는 힘)으로 봅니다. 내가 가르치고 키우는 일이 어느 쪽으로 나가는지를 보여 줘요.`)}
      ${p(`이 사주는 식상이 <b>${c('식신') + c('상관')}개</b>입니다. ${(c('식신') + c('상관')) >= 2 ? '가르치고 키우는 힘이 많습니다. 자녀나 후배에게 내 방식을 그대로 옮기려 하면 부딪히니, 방법은 다르게 해도 목표는 같게 두세요.' : '키우는 힘이 적은 편입니다. 대신 한 사람을 오래 깊게 돕는 쪽이 맞습니다.'}`)}
      ${p(`후배를 둔다면 ${esc(T_.EL[a.dm.el].word)}을 가르쳐 주세요. 이 사주가 남에게 가장 잘 건네는 것입니다.`)}
      ${h3('가르칠 때 조심할 것')}
      ${p(`내 방식을 그대로 옮기려 하면 상대는 따라오지 않습니다. 방식을 맞추려 하지 말고 목표만 함께 두세요. 방법은 상대가 찾게 하는 편이 오래 갑니다.`)}
      ${p(`자녀·후배에게 가장 좋은 것은 조언이 아니라 '기다려 주는 시간'입니다. 이 사주는 급한 편이라 기다림이 가장 어려운 숙제입니다.`)}
      ${box('후배의 한 줄', '<p>가르치는 일이 곧 나를 크게 만드는 일입니다. 이 사주는 나눌수록 커집니다.</p>', 'gold')}
    `));

    // 주제별 '자주 하는 질문'을 대표 장에 붙여 쪽을 채운다 (더 맞춤 2칸을 고르면 그 상황에 맞는 질문으로)
    const faqKey = { personality: 'comprehensive', money: 'money', work: 'work', love: 'love', health: 'health', people: 'people' };
    const bizFaq = [['내 사업을 더 키워도 될까요?', '잘되는 한 가지에 집중하고, 노는 자금은 따로 떼어 두세요. 이 사주는 쓰는 만큼 새는 구멍도 함께 커집니다.'], ['돈이 자꾸 새는데 이유를 모르겠어요.', '사람과 만드는 일에 쓰는 돈이 많습니다. 세 달만 큰 지출을 적으면 어디로 새는지 눈에 보입니다.']];
    out.forEach((pg) => {
      const key = faqKey[pg.ai];
      let faq = TOPIC_FAQ[key];
      if (key === 'love' && mb) faq = mb.faq;
      if (key === 'work' && jb) faq = jb.faq;
      if (key === 'money' && jb && jobKind === 'selfemp') faq = bizFaq;
      if (faq) pg.body += box('자주 하는 질문', faq.map(([q, ans]) => `<p><b>Q. ${esc(q)}</b><br />${esc(ans)}</p>`).join(''), 'gold');
    });
    return out;
  }

  /** 결혼·연애 상태에 따라 달라지는 '결혼을 생각한다면' 상자 글 */
  function loveBoxText(a, marital) {
    if (marital === 'married') return '배우자와 보내는 시간을 정해 두세요. 함께 해 본 적 없는 일을 하나 정해 해 보면 대화가 새로 생깁니다. 고마운 일은 그날 바로 말하고, 서운한 일은 하루를 넘기지 마세요.';
    if (marital === 'dating') return '두 사람 모두 일정이 안정된 달에 결혼 이야기를 꺼내 보세요. 결정을 재촉하기보다 함께 정리할 것을 적어 보는 편이 오래 갑니다.';
    if (marital === 'divorced') return '다시 인연을 열 때는 첫인상보다 세 번째 만남을 보세요. 지난 관계와 비교하지 않고, 지금의 사람을 새 눈으로 보는 쪽이 오래 갑니다.';
    if (marital === 'widowed') return '새 인연은 서두르지 않아도 됩니다. 먼저 나를 지탱해 주는 사람과의 시간을 충분히 보내고, 그다음에 결정해도 늦지 않습니다.';
    return marriageAdvice(a);
  }

  function branchLoveText(b) {
    const m = {
      子: '감정이 깊고 오래 남습니다. 다만 표현이 서툴러 서운함을 삼키기 쉬워요.',
      丑: '한 번 정한 사람에게 끝까지 갑니다. 고집이 관계의 걸림돌이 될 수 있어요.',
      寅: '밝고 먼저 다가가는 편입니다. 상대가 따라오지 않으면 금방 흥이 식어요.',
      卯: '부드럽고 배려가 많습니다. 다만 속마음을 너무 감춰 상대가 헷갈려 합니다.',
      辰: '넓게 품는 사람입니다. 정작 깊은 이야기는 잘 꺼내지 않아요.',
      巳: '뜨겁고 집중하는 사랑을 합니다. 질투가 생기면 스스로를 소모해요.',
      午: '표현이 분명하고 시원합니다. 화가 나면 그 자리에서 다 쏟아냅니다.',
      未: '정이 많고 오래 봅니다. 서운함을 쌓다가 한 번에 터뜨려요.',
      申: '말과 재치로 사람을 끕니다. 가까워질수록 진심을 보여 주는 연습이 필요해요.',
      酉: '깔끔하고 기준이 분명합니다. 상대의 작은 실수를 오래 기억해요.',
      戌: '의리가 있고 믿음직합니다. 표현이 적어 상대가 사랑을 확인하고 싶어 해요.',
      亥: '다정하고 잘 맞춰 줍니다. 다만 자기 감정을 뒤로 미루다 지칩니다.',
    };
    return m[b] || '마음이 깊고 오래 가는 편입니다.';
  }

  function loveAdvice(a) {
    const spouse = a.r.input.gender === '남' ? a.counts.금 + a.counts.토 : a.counts.금 + a.counts.수;
    return spouse >= 4
      ? '인연이 겉도는 것이 아니라 안으로 깊어지는 편입니다. 겉으로 드러나는 애정보다 함께 있는 시간이 관계를 만듭니다.'
      : '사랑을 확인하고 싶은 마음이 클 때일수록 상대에게 먼저 다정하게 말해 보세요. 이 사주는 받는 것보다 주는 쪽에서 채워집니다.';
  }

  function marriageAdvice(a) {
    if (a.r.input.gender === '남') {
      return '배우자를 고를 때는 밝고 말이 통하는 사람이 좋습니다. 돈보다 대화가 남는 사람을 고르세요. 결혼 시기는 내 대운이 안정되는 해가 좋습니다.';
    }
    return '배우자를 고를 때는 내 말을 끝까지 들어 주는 사람이 좋습니다. 능력보다 마음이 편한 사람을 고르세요. 결혼은 서두르지 않아도 됩니다.';
  }

  function peopleAdvice(a) {
    const c = tenGodCounts(a);
    const big = (c['비견'] || 0) + (c['겁재'] || 0);
    if (big >= 3) return '사람은 넓게 만나되 돈과 약속은 좁게 하세요. 인연이 많을수록 내 편 세 사람을 정해 두는 것이 중요합니다.';
    if (big === 0) return '먼저 손 내미는 사람이 되세요. 이 사주는 기다리면 사람이 오지 않고, 시작하면 사람이 모입니다.';
    return '가까운 사람을 오래 보세요. 이 사주는 새 인연보다 오래된 인연에서 복이 옵니다.';
  }

  function familyText(a) {
    const m = a.r.tenGods.month ? a.r.tenGods.month.stem : '';
    const t = T().TEN_GOD[m];
    if (!t) return '부모 자리를 따로 보기 어려운 사주입니다. 가족과의 일은 정해진 것보다 지금의 태도가 더 크게 작용합니다.';
    return `부모 자리에 <b>${esc(m)}</b>의 기운이 있습니다. ${t.one}. ${t.body} 가족과의 관계에서 이 기운이 어떻게 쓰이는지 살펴보세요.`;
  }

  /* ────────────────────────── 제7장 선택 주제 ────────────────────────── */
  function chapter7(a, meta, topic) {
    const T_ = T();
    const out = [];
    const ch = `제7장 ${T_.TOPIC[topic].name} 깊이 보기`;
    const c = tenGodCounts(a);
    const pack = topicPack(a, topic, c, meta);
    pack.more = topicMore(a, topic, c, meta);

    out.push(page(meta, ch, `${T_.TOPIC[topic].name} — 이 사주의 결론`, `
      <h2 class="rpt-h2">${esc(T_.TOPIC[topic].icon)} ${esc(T_.TOPIC[topic].name)} — 결론부터</h2>
      ${lead(pack.lead)}
      ${pack.paras.map((x) => p(x)).join('')}
      ${(pack.more || []).map((x) => p(x)).join('')}
      ${box('이 주제의 한 줄', `<p>${pack.oneLine}</p>`, 'accent')}
    `));

    out.push(page(meta, ch, `${T_.TOPIC[topic].name} — 오늘부터 할 일`, `
      <h2 class="rpt-h2">오늘부터 할 수 있는 세 가지</h2>
      ${pack.actions.map((x, i) => `<h3 class="rpt-h3">${i + 1}. ${esc(x.t)}</h3>${p(esc(x.b))}`).join('')}
      ${h3('미루지 말아야 할 한 가지')}
      ${p(`이 주제에서 가장 자주 미뤄지는 것은 '기록'입니다. ${esc(callName(a))}은 머리로 정리하는 힘이 좋아서 적지 않아도 아는 것 같지만, 적어 두면 세 달 뒤에 비교할 수 있습니다. 비교가 있어야 바뀐 것을 알 수 있어요.`)}
      ${box('세 달 뒤에 확인할 것', `<p>${esc(pack.check)}</p>`, 'gold')}
    `));

    out.push(page(meta, ch, `${T_.TOPIC[topic].name} — 조심할 자리`, `
      <h2 class="rpt-h2">조심할 자리와 지킬 선</h2>
      ${pack.cautions.map((x) => p(x)).join('')}
      ${h3('다른 사람에게 물어볼 것')}
      ${p(`혼자 결정하기 어려울 때는 이 사주와 결이 다른 사람에게 물어보세요. 나와 같은 결의 사람은 같은 답을 주고, 다른 결의 사람이 빈 곳을 채워 줍니다.`)}
      ${p(`단, 결정은 내가 합니다. 조언은 재료이고 요리는 내 몫입니다.`)}
      ${h3('지금 하지 말아야 할 것')}
      ${p(`큰 지출, 보증, 갑작스러운 이별과 결혼, 밤에 내리는 결정입니다. 이 네 가지는 이 사주가 흔들릴 때 가장 먼저 나오는 선택입니다. 하루만 미뤄도 절반은 달라집니다.`)}
      ${box('한 줄 정리', `<p>${esc(pack.cautionLine)}</p>`, 'accent')}
    `));

    return out;
  }

  function topicPack(a, topic, c, meta) {
    const T_ = T();
    const money = (c['정재'] || 0) + (c['편재'] || 0);
    const food = (c['식신'] || 0) + (c['상관'] || 0);
    const big = (c['비견'] || 0) + (c['겁재'] || 0);
    const in_ = (c['편인'] || 0) + (c['정인'] || 0);
    const gwan = (c['편관'] || 0) + (c['정관'] || 0);
    const name = callName(a);
    const mb = MARITAL_BRANCH[maritalOf(meta)] || null;
    const jb = JOB_BRANCH[jobOf(meta)] || null;
    switch (topic) {
      case 'money':
        return {
          lead: `${name}의 재물은 한 번에 크게 버는 쪽보다, 쌓이는 구조를 만드는 쪽입니다. 지금 재성 ${money}개, 식상 ${food}개, 비겁 ${big}개를 함께 보면 그 이유가 보여요.`,
          paras: [
            `재성이 ${money}개입니다. ${money >= 3 ? '돈을 다루는 힘이 많아 벌이도 관리도 됩니다. 다만 나가는 길이 함께 넓어요.' : '재성이 많지 않아 저절로 굴러오는 돈보다 내가 만든 것으로 버는 돈이 맞습니다.'}`,
            `식상이 ${food}개입니다. ${food >= 2 ? '내가 만든 결과물이 돈이 되는 사주입니다. 손으로 만들고, 쓰고, 가르치는 일이 재물의 통로예요.' : '만들어 내는 힘이 적으니 잘 만든 것을 골라 파는 쪽이 효율적입니다.'}`,
            `비겁이 ${big}개입니다. ${big >= 3 ? '사람 때문에 돈이 나가는 자리가 생깁니다. 빌려주기와 함께 투자는 이 사주에 가장 위험한 지출이에요.' : '혼자 결정할 때 지출이 커지는 편입니다. 큰 지출은 하루 미루는 습관을 들이세요.'}`,
            `올해는 ${a.seyun ? a.seyun.ganzhi : '-'}년으로 ${a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : ''}입니다. 올해 안에 큰 지출보다 수입의 구조를 먼저 정리하세요.`,
          ],
          oneLine: money >= 3 ? '벌이는 이미 되고 있으니, 새는 구멍을 막는 것이 이 사주의 재물 과제입니다.' : '작게 자주 버는 구조를 만들면 이 사주의 재물 그릇이 10년에 걸쳐 커집니다.',
          actions: [
            { t: '수입의 30%를 먼저 떼어 두기', b: '월급이나 용돈이 들어오는 날, 같은 날 같은 금액을 자동이체로 옮기세요. 남은 돈으로 생활하는 순서가 이 사주에 맞습니다.' },
            { t: '지출을 한 줄로 적기', b: '세 달 동안 큰 지출만 한 줄씩 적어 보세요. 어디로 새는지 눈으로 보이면 결정이 쉬워집니다.' },
            { t: '만드는 일 하나를 돈의 통로로 정하기', b: `${esc(T_.EL[a.dm.el].job)} 가운데 하나를 골라 일주일에 한 번 결과물을 내놓으세요. 그것이 이 사주의 재물 통로입니다.` },
          ],
          check: '세 달 뒤 통장 잔액이 아니라, 남긴 금액과 지출의 습관이 바뀌었는지 보세요. 금액보다 구조가 먼저 바뀝니다.',
          cautions: [
            `비겁이 ${big}개입니다. 사람과 돈을 섞는 일은 정이 앞서도 한 번 더 미루세요. 특히 보증과 공동 투자는 피하세요.`,
            `재성이 ${money}개인 만큼 큰돈이 한 번에 들어오는 계획은 이 사주에 맞지 않습니다. 급한 제안일수록 하루 미루세요.`,
          ],
          cautionLine: '돈은 사람을 통해 오지만, 사람 때문에 나가지 않게 선을 그어 두세요.',
        };
      case 'love':
        return {
          lead: mb ? mb.loveLead : `${name}의 애정은 깊고 오래 가는 쪽입니다. 다만 마음을 표현하는 방식과 상대가 느끼는 방식이 달라, 다정함이 오해가 되는 자리가 있어요.`,
          paras: [
            `일지가 ${esc(a.r.dayBranch)}입니다. ${esc(branchLoveText(a.r.dayBranch))}`,
            `배우자성은 ${a.r.input.gender === '남' ? '재성' : '관성'} ${a.r.input.gender === '남' ? money : gwan}개입니다. ${(a.r.input.gender === '남' ? money : gwan) >= 2 ? '인연이 여러 번 스치거나 관계 안에서 역할이 자주 바뀝니다. 오래 보는 쪽이 좋아요.' : '인연이 또렷하게 한 번 오는 편입니다. 그 한 사람에게 마음을 다 쓰다 상대가 지칠 수 있어요.'}`,
            `이 사주는 ${esc(T_.DM[a.r.dayStem].gift)}이 있어, 마음이 깊어지면 상대를 아주 잘 챙깁니다. 문제는 그 챙김이 부담이 될 때예요.`,
            mb && maritalOf(meta) === 'married' ? `결혼 생활 안에서는 고마운 마음을 말로 꺼내는 쪽이 중요합니다. 서운함을 쌓기 전에 그날 짧게 말하세요.` : `올해는 ${a.seyun ? a.seyun.ganzhi : '-'}년입니다. ${a.seyun && ['정관', '정재'].includes(a.seyun.tenGodStem) ? '인연과 약속에 좋은 기운이 들어오는 해입니다. 만남을 피하지 마세요.' : '인연을 서두르기보다 내 일과 마음을 정리하는 해로 쓰면 좋습니다.'}`,
          ],
          oneLine: mb && maritalOf(meta) === 'married' ? '배우자에게 고맙다고 말하는 쪽이 이 사주의 결혼 생활을 지키는 법입니다.' : '받는 사랑을 확인하려 애쓰기보다, 먼저 다정하게 말하는 쪽이 이 사주에 맞습니다.',
          actions: [
            { t: '느낀 것을 그날 말하기', b: '서운함을 쌓지 말고 "그때 나는 이렇게 느꼈어"로 그날 말하세요. 이 사주는 삼킨 말이 관계를 가장 많이 해칩니다.' },
            { t: '함께 있는 시간을 정해 두기', b: '말보다 시간이 관계를 만듭니다. 일주일에 한 번, 화면 없이 함께 있는 시간을 정하세요.' },
            mb ? { t: mb.coupleCueTitle, b: mb.coupleCueText }
              : { t: '내 자리에서 인연 만나기', b: `${esc(T_.EL[a.dm.el].job)}처럼 몰입하는 일을 할 때 인연이 옵니다. 억지로 만남을 늘리지 마세요.` },
          ],
          check: '세 달 뒤, 같은 일로 서운했던 횟수가 줄었는지 보세요. 관계의 온도는 사건이 아니라 반복으로 바뀝니다.',
          cautions: [
            '상대의 마음을 단정하지 마세요. 확인하고 싶은 마음이 클수록 직접 묻는 쪽이 낫습니다.',
            '이 사주는 정이 많아 끊지 못하는 자리가 있습니다. 해가 되는 관계는 미련보다 거리로 정리하세요.',
          ],
          cautionLine: '사랑은 확인하는 것이 아니라 매일 조금씩 쌓는 것입니다.',
        };
      case 'reunion':
        return {
          lead: `${name}의 재회는 '다시 연락이 오는지'보다 '다시 이어졌을 때 같은 자리로 돌아가지 않는지'를 봅니다. 배우자성 ${a.r.input.gender === '남' ? money : gwan}개, 일지 ${esc(a.r.dayBranch)}, 그리고 지금의 세운·월운을 함께 봅니다.`,
          paras: [
            `재회를 볼 때 먼저 보는 것은 배우자성입니다. 이 사주는 ${a.r.input.gender === '남' ? '재성' : '관성'}이 ${a.r.input.gender === '남' ? money : gwan}개입니다. ${(a.r.input.gender === '남' ? money : gwan) >= 2 ? '인연이 여러 번 스치거나 관계 안에서 역할이 바뀌는 자리가 있습니다. 한 사람에게 마음을 다 주기 전에 오래 보는 쪽이 좋아요.' : (a.r.input.gender === '남' ? money : gwan) === 0 ? '배우자성이 원국에 겉으로 드러나 있지 않습니다. 그래도 인연이 없다는 뜻이 아니고, 내가 빛나는 자리에서 만나는 인연이 오래갑니다.' : '인연이 또렷하게 한 번 오는 편입니다. 다시 이어지기 전에 그 사람과의 자리를 한 번 더 확인해 보세요.'}`,
            `마음 깊은 자리인 일지 ${esc(a.r.dayBranch)}는 ${esc(branchLoveText(a.r.dayBranch))}`,
            `원국의 지지 관계는 ${['육합', '삼합', '방합', '충', '형', '파', '해', '원진'].filter((k) => (a.r.branchRelations || {})[k] && a.r.branchRelations[k].length).map((k) => `${k} ${a.r.branchRelations[k].join(', ')}`).join(' / ') || '두드러진 합·충이 없습니다'}. 끌어당기는 자리(합)와 부딪히는 자리(충)를 함께 보면 관계가 왜 그 자리에서 멈추는지 보입니다.`,
            `올해는 ${a.seyun ? a.seyun.ganzhi : '-'}년으로 겉으로 '${esc(a.seyun ? a.seyun.tenGodStem : '-')}' 기운이 들어옵니다. ${esc(a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : '')}입니다. 연락이 닿기 쉬운 달과 조심할 달을 아래에 적었어요.`,
          ],
          oneLine: '재회는 연락이 오는지보다, 다시 이어졌을 때 같은 자리로 돌아가지 않게 준비하는 쪽이 먼저입니다.',
          actions: [
            { t: '먼저 나를 정리하기', b: '그 사람을 기다리며 지샌 밤이 많다면, 잠과 밥 시간부터 정하세요. 내가 가라앉아야 하는 결정을 바로 할 수 있습니다.' },
            { t: '연락이 닿기 쉬운 달에 한 번만 움직이기', b: `안정 지수가 높은 달을 골라 짧게 안부를 전해 보세요. 답이 없으면 더 보내지 않습니다.` },
            { t: '다시 이어질 때 되풀이될 문제 적기', b: '헤어진 이유를 한 줄로 적어 보세요. 같은 자리로 돌아가지 않으려면 그 자리를 먼저 알아야 합니다.' },
          ],
          check: '세 달 뒤, 그 사람 생각에 쓰는 시간이 줄었는지 보세요. 줄었으면 마음이 정리되고 있다는 신호입니다.',
          cautions: [
            '상대의 마음을 사주로 단정할 수 없습니다. 재회는 연락보다 서로의 상황을 직접 확인하는 것이 먼저입니다.',
            '지금 결혼 생활 중이라면, 지금 가족을 지키는 선이 먼저입니다. 밤에 내리는 관계 결정은 하루 미뤄 두세요.',
          ],
          cautionLine: '재회하고 싶은 마음보다, 다시 만났을 때 달라질 수 있는 내가 먼저입니다.',
        };
      case 'work':
        return {
          lead: `${name}의 일은 '시키는 일'보다 '만들어 내는 일'에서 오래 갑니다. 지금 식상 ${food}개, 관성 ${gwan}개, 인성 ${in_}개가 그 답을 보여 줘요.`,
          paras: [
            `식상이 ${food}개입니다. ${food >= 2 ? '내가 만들어 내놓는 힘이 큽니다. 기획·제작·강의·콘텐츠처럼 결과물이 남는 일이 맞습니다.' : '만들어 내는 힘이 적어, 잘 만든 것을 운용하고 지키는 일이 편합니다.'}`,
            `관성이 ${gwan}개입니다. ${gwan >= 2 ? '책임과 계약을 다루는 힘이 있습니다. 조직 안에서 자리를 맡는 일이 오래 갑니다.' : '규칙이 많은 곳보다 자율성이 있는 곳이 맞습니다.'}`,
            `인성이 ${in_}개입니다. ${in_ >= 2 ? '배우고 자격을 쌓는 힘이 큽니다. 자격증과 전문 과정이 곧 연봉이 됩니다.' : '배움은 짧게, 실전에서 익히는 쪽이 효율적입니다.'}`,
            jb && jobOf(meta) === 'selfemp' ? `지금 사업·프리랜서로 일하고 있습니다. 기본 적성은 ${esc(T_.EL[a.dm.el].job)}이고, ${esc(T_.EL[a.dm.el].outer)}` : `기본 적성은 ${esc(T_.EL[a.dm.el].job)}입니다. ${esc(T_.EL[a.dm.el].outer)}`,
          ],
          oneLine: food >= 2 ? '만들어서 보여 주는 일이 이 사주의 평생 직업입니다.' : '맡아서 지켜 내는 일이 오래 갑니다.',
          actions: [
            { t: '잘하는 것 하나를 이름 붙이기', b: '내가 남보다 덜 힘들게 잘하는 일을 하나 적어 보세요. 그것이 직업의 씨앗입니다.' },
            { t: '일주일에 한 번 결과물 내놓기', b: '글·영상·상담·작품 무엇이든 좋습니다. 내놓은 것이 쌓이면 그것이 경력이 됩니다.' },
            jb ? jb.workAction(a) : { t: '이직은 세운을 보고', b: `올해는 ${a.seyun ? a.seyun.tenGodStem : '-'}의 기운입니다. 준비는 지금, 결정은 서두르지 마세요.` },
          ],
          check: '세 달 뒤, 내가 만든 결과물이 몇 개 남았는지 세어 보세요. 개수가 곧 실력입니다.',
          cautions: [
            '돈이 되는 일이라도 맞지 않으면 몸이 먼저 신호를 보냅니다. 3개월 해 보고 몸이 무거우면 방향을 바꾸세요.',
            '말이 앞서면 일이 흐려집니다. 중요한 말은 글로 남기세요.',
          ],
          cautionLine: '직업은 한 번에 정하는 것이 아니라, 잘하는 것을 하나씩 얹어 만드는 것입니다.',
        };
      case 'health':
        return {
          lead: `${name}의 몸은 ${esc(a.strong.map((e) => T_.EL[e].name).join('·'))} 쪽으로 힘이 쏠려 있고, ${a.missing.length ? esc(a.missing.map((e) => T_.EL[e].name).join('·')) : esc(a.weak.map((e) => T_.EL[e].name).join('·'))} 쪽이 비어 있습니다. 그 균형이 이 사주의 건강 과제예요.`,
          paras: [
            `${esc(T_.EL[a.strong[0]].excess)}`,
            `${a.missing.length ? esc(a.missing.map((e) => T_.EL[e].health).join(' ')) : esc(a.weak.map((e) => T_.EL[e].health).join(' '))}`,
            '사주로 병을 진단하지는 않습니다. 다만 몸이 먼저 피로해지는 쪽을 알고 있으면, 무리하는 날을 스스로 조절할 수 있어요.',
            '잠은 이 사주에 가장 큰 보약입니다. 밤 11시에서 새벽 1시 사이에 잠들어 있는 것만으로도 다음 날의 기운이 달라집니다.',
          ],
          oneLine: '많은 기운은 덜어 내고 적은 기운은 생활로 채우세요. 그것이 이 사주의 건강법입니다.',
          actions: [
            { t: '잠드는 시간을 30분 앞당기기', b: '화면을 끄는 시간을 정하고, 그 시간 이후에는 폰을 손에서 놓으세요.' },
            { t: '부족한 기운의 습관 들이기', b: `${a.missing.length ? esc(a.missing.map((e) => T_.EL[e].act).join(' / ')) : esc(a.weak.map((e) => T_.EL[e].act).join(' / '))}을 일주일에 세 번, 10분씩 하세요.` },
            { t: '몸의 신호를 적기', b: '한 달 동안 잠·식사·피로를 한 줄씩 적어 보세요. 패턴이 보이면 원인이 보입니다.' },
          ],
          check: '세 달 뒤 잠드는 시간과 아침 컨디션이 달라졌는지 보세요. 사주는 생활이 바뀌면 같이 바뀝니다.',
          cautions: [
            '이 분석지는 진단이나 처방이 아닙니다. 몸에 이상이 느껴지면 병원에서 진료를 받으세요.',
            '무리한 운동과 갑작스러운 식이 조절은 이 사주에 맞지 않습니다. 작게 오래 하세요.',
          ],
          cautionLine: '몸은 사주의 그릇입니다. 그릇이 튼튼해야 다른 기운도 담깁니다.',
        };
      case 'people':
        return {
          lead: `${name}의 사람 복은 넓이보다 깊이에 있습니다. 비겁 ${big}개, 인성 ${in_}개를 보면 누가 나를 채우고 누가 나를 지치게 하는지 보여요.`,
          paras: [
            `비겁이 ${big}개입니다. ${big >= 3 ? '사람이 많고 인연이 넓습니다. 다만 모두와 가까워지려 하면 정작 내 편이 누구인지 모르게 됩니다.' : '가까운 사람 몇 명이면 충분한 편입니다. 넓히기보다 깊게 가는 쪽이 맞습니다.'}`,
            `인성이 ${in_}개입니다. ${in_ >= 2 ? '나를 받쳐 주는 사람과 배울 거리가 들어오는 사주입니다. 윗사람과 스승의 도움이 큽니다.' : '도움을 기다리기보다 먼저 다가가는 쪽이 인연을 만듭니다.'}`,
            `나를 채워 주는 사람은 ${esc(T_.EL[MAKES_ME[a.dm.el]].name)}의 기운을 가진 사람입니다. 그런 사람과 일하면 에너지가 남아요.`,
            `올해는 ${a.seyun ? a.seyun.ganzhi : '-'}년입니다. ${a.seyun && ['비견', '겁재'].includes(a.seyun.tenGodStem) ? '사람이 많이 오가는 해입니다. 내 몫을 나누는 일이 생기면 서운함을 삼키지 마세요.' : '새 인연보다 오래된 인연을 챙기는 해로 쓰면 좋습니다.'}`,
          ],
          oneLine: '사람은 넓게 만나되 돈과 약속은 좁게 하세요. 그것이 이 사주의 사람 복을 지키는 법입니다.',
          actions: [
            { t: '내 편 세 사람 정하기', b: '이름을 세 명만 적어 보세요. 그 사람들에게 먼저 연락하세요. 이 사주의 복은 그 셋에서 옵니다.' },
            { t: '부탁을 연습하기', b: '혼자 다 하려는 마음이 이 사주의 그늘입니다. 작은 부탁 하나를 오늘 해 보세요.' },
            { t: '돈 이야기는 처음에', b: '함께 일하거나 돈이 오가는 자리에서는 시작할 때 규칙을 정하고 글로 남기세요.' },
          ],
          check: '세 달 뒤, 연락한 사람과 끊긴 사람이 누구인지 보세요. 관계는 시간이 아니라 방향으로 남습니다.',
          cautions: [
            '정 때문에 빌려주는 돈은 돌아오지 않는 경우가 많습니다. 이 사주는 특히 조심하세요.',
            '모두를 만족시키려다 정작 나를 잃지 마세요. 한 사람만 챙겨도 충분합니다.',
          ],
          cautionLine: '좋은 사람은 많이 만나는 것이 아니라, 오래 보는 것입니다.',
        };
      default:
        return {
          lead: `${name}의 사주는 ${esc(T_.DM[a.r.dayStem].gift)}을 중심으로 움직입니다. 이 장에서는 그 힘을 어디에 쓰면 좋은지 한 번에 정리합니다.`,
          paras: [
            `일간 ${esc(a.r.dayStem)}(${esc(a.dm.name)})의 사람입니다. ${esc(T_.DM[a.r.dayStem].outer)}`,
            `가장 많은 기운은 ${esc(a.strong.map((e) => T_.EL[e].name).join('·'))}, 가장 적은 기운은 ${a.missing.length ? esc(a.missing.map((e) => T_.EL[e].name).join('·')) : esc(a.weak.map((e) => T_.EL[e].name).join('·'))}입니다.`,
            `십신으로 보면 식상 ${food}, 재성 ${money}, 관성 ${gwan}, 인성 ${in_}, 비겁 ${big}입니다. ${food >= money && food >= gwan ? '만들어 내는 힘이 중심입니다.' : money >= gwan ? '쌓고 다루는 힘이 중심입니다.' : '맡고 지키는 힘이 중심입니다.'}`,
            `올해는 ${a.seyun ? a.seyun.ganzhi : '-'}년으로 ${a.seyun ? MONTH_ADVICE[a.seyun.tenGodStem] : ''}입니다.`,
          ],
          oneLine: `${esc(T_.DM[a.r.dayStem].gift)}을 오늘의 일에 쓰세요. 그것이 이 사주의 답입니다.`,
          actions: [
            { t: '잘하는 것 하나를 오늘 쓰기', b: `${esc(T_.DM[a.r.dayStem].gift)}을 쓰는 일을 하나 정해 오늘 해 보세요.` },
            { t: '부족한 기운 채우기', b: `${a.missing.length ? esc(a.missing.map((e) => T_.EL[e].act).join(' / ')) : esc(a.weak.map((e) => T_.EL[e].act).join(' / '))}` },
            { t: '한 달에 한 번 돌아보기', b: '이 분석지의 마지막 체크리스트를 한 달에 한 번 펼쳐 보세요.' },
          ],
          check: '세 달 뒤, 이 분석지에서 표시해 둔 문장이 지금도 맞는지 보세요. 맞으면 그 문장이 이 사주의 핵심입니다.',
          cautions: [
            '사주는 정해진 운명이 아니라 지금의 선택을 돕는 지도입니다.',
            '중요한 결정은 전문가와 함께 확인하세요.',
          ],
          cautionLine: '좋은 사주는 좋은 습관 위에만 피어납니다.',
        };
    }
  }

  /** 주제별로 한두 문단 더 (계산값을 이용해 그 사람만의 문장으로) */
  function topicMore(a, topic, c, meta) {
    const money = (c['정재'] || 0) + (c['편재'] || 0);
    const food = (c['식신'] || 0) + (c['상관'] || 0);
    const big = (c['비견'] || 0) + (c['겁재'] || 0);
    const in_ = (c['편인'] || 0) + (c['정인'] || 0);
    const gwan = (c['편관'] || 0) + (c['정관'] || 0);
    const base = [
      `이 사주를 한 문장으로 줄이면 '${T().DM[a.r.dayStem].gift}'입니다. 이 힘을 어디에 쓰느냐가 이 주제의 답을 바꿉니다.`,
      `지금의 대운은 ${a.r.daeun.current ? `${a.r.daeun.current.startAge}~${a.r.daeun.current.endAge}세 ${a.r.daeun.current.ganzhi}` : '바뀌는 문턱'}이고, 올해는 ${a.seyun ? a.seyun.ganzhi : '-'}년입니다. 이 두 흐름 위에서 결정하세요.`,
    ];
    const extra = {
      money: [`재성 ${money} · 식상 ${food} · 비겁 ${big}의 조합은 '만들어서 팔고, 사람과 나누는' 구조입니다. 이 구조를 바꾸려 애쓰기보다 이 구조를 정확히 쓰는 편이 돈이 됩니다.`],
      love: [`배우자성 ${a.r.input.gender === '남' ? money : gwan}개와 일지 ${a.r.dayBranch}의 조합은 '깊게 가지만 표현이 늦는' 사랑입니다. 표현을 조금 앞당기면 관계의 온도가 달라집니다.`],
      reunion: [`연락이 닿기 쉬운 달은 안정 지수가 높은 달입니다. 지금 흐름을 달마다 나눠 보고, 한 번만 움직여 보세요.`],
      work: [`식상 ${food} · 관성 ${gwan} · 인성 ${in_}의 조합은 '만들고, 맡고, 배우는' 세 가지가 겹치는 자리에서 가장 강합니다. 셋 중 둘만 있는 일은 오래 하기 어렵습니다.`],
      health: [`많은 기운 ${a.strong.map((e) => T().EL[e].name).join('·')}은 쓰면 좋지만 넘치면 몸이 먼저 반응합니다. 그 기운을 쓰는 날은 다음 날을 비워 두세요.`],
      people: [`비겁 ${big} · 인성 ${in_}의 조합은 '사람에게 배우고 사람에게 나누는' 관계입니다. 혼자 잘하는 것보다 함께 잘하는 쪽이 이 사주에 맞습니다.`],
      comprehensive: [`재성 ${money} · 식상 ${food} · 관성 ${gwan} · 인성 ${in_} · 비겁 ${big}의 분포를 보면 이 사람의 삶이 어디에 무게를 두는지 보입니다. 많은 곳이 이미 무기이고, 적은 곳이 앞으로의 숙제입니다.`],
    };
    return base.concat(extra[topic] || extra.comprehensive).slice(0, 3);
  }

  /* ────────────────────────── 제8장 궁합/인연 ────────────────────────── */
  function chapter8(a, meta, partner) {
    const T_ = T();
    const out = [];
    const name = callName(a);
    if (partner) {
      const ch = '제8장 두 사람의 궁합';
      const pair = root.Saju.pairReading(a, partner, 'love');
      out.push(page(meta, ch, '두 사람의 명식', `
        <h2 class="rpt-h2">두 사람의 명식</h2>
        ${lead(`${name}과 ${esc(callName(partner))}의 여덟 글자를 나란히 놓고 보았습니다. 궁합은 점수가 아니라 서로 무엇을 채워 주는지 보는 것입니다.`)}
        ${table(['', esc(nameOf(a)), esc(nameOf(partner))], [
          ['연주', a.r.pillars.year, partner.r.pillars.year],
          ['월주', a.r.pillars.month, partner.r.pillars.month],
          ['일주', a.r.pillars.day, partner.r.pillars.day],
          ['시주', a.r.pillars.hour || '·', partner.r.pillars.hour || '·'],
          ['일간', `${a.r.dayStem}(${a.dm.el})`, `${partner.r.dayStem}(${partner.dm.el})`],
          ['일지', a.r.dayBranch, partner.r.dayBranch],
        ], 'rpt-pair-table')}
        ${box('규칙으로 본 참고 점수', `<p><b>${pair.score}점 · ${esc(pair.grade.label)}</b> — ${esc(pair.grade.easy)} 이 점수는 만세력 글자의 관계만 계산한 참고값입니다. 두 사람의 마음과 살아온 시간은 점수에 없습니다.</p>`, 'accent')}
      `));

      out.push(page(meta, ch, '일간과 일지 — 마음이 만나는 자리', `
        <h2 class="rpt-h2">마음이 만나는 자리</h2>
        ${pair.items.map((x) => `<h3 class="rpt-h3">${esc(x.title)}</h3>${p(esc(x.easy))}${p(`<span class="rpt-sub">${esc(x.hard)}</span>`)}`).join('')}
        ${h3('두 사람이 부딪히는 자리')}
        ${p(`일간이 ${esc(a.dm.el)}과 ${esc(partner.dm.el)}로 만납니다. ${esc(elSentence(a, partner.dm.el))} 이 결이 두 사람 사이의 기본 온도입니다.`)}
        ${p(`부딪히는 자리는 나쁜 자리가 아니라 서로 다른 것을 배우는 자리입니다. 그 자리에서 이기려 하지 말고 규칙을 정하면 관계가 단단해집니다.`)}
      `));

      out.push(page(meta, ch, '서로에게 없는 것을 채우는가', `
        <h2 class="rpt-h2">서로의 빈자리</h2>
        ${p(`${name}에게 없는 기운은 ${a.missing.length ? esc(a.missing.map((e) => T_.EL[e].name).join('·')) : '없음'}이고, ${esc(callName(partner))}에게 없는 기운은 ${partner.missing.length ? esc(partner.missing.map((e) => T_.EL[e].name).join('·')) : '없음'}입니다.`)}
        ${p(`${a.missing.filter((e) => partner.counts[e] >= 2).length ? `상대가 ${esc(a.missing.filter((e) => partner.counts[e] >= 2).map((e) => T_.EL[e].name).join('·'))}의 기운을 채워 줍니다.` : '상대가 내 빈자리를 직접 채우는 구조는 아닙니다. 대신 서로 다른 기운으로 자극을 주는 사이입니다.'}`)}
        ${p(`${partner.missing.filter((e) => a.counts[e] >= 2).length ? `내가 상대의 ${esc(partner.missing.filter((e) => a.counts[e] >= 2).map((e) => T_.EL[e].name).join('·'))}를 채워 줄 수 있습니다.` : '내가 상대의 빈자리를 채우는 구조도 크지 않습니다. 서로의 다름을 인정하는 쪽이 오래 갑니다.'}`)}
      ${p(`궁합에서 중요한 것은 '얼마나 닮았는가'보다 '다른 곳을 어떻게 다루는가'입니다. 닮은 곳은 편하고, 다른 곳은 배울 곳이 됩니다.`)}
        ${box('채움의 한 줄', '<p>퍼즐처럼 딱 맞는 사이보다, 서로 다른 조각을 맞춰 가는 사이가 오래 갑니다. 맞지 않는 부분은 규칙으로 정하세요.</p>', 'gold')}
      `));

      out.push(page(meta, ch, '함께할 때의 규칙', `
        <h2 class="rpt-h2">함께할 때의 세 가지 규칙</h2>
        ${h3('1. 싸울 때의 말')}${p('상대를 바꾸려는 말 대신 내가 느낀 것을 말하세요. "너는 왜 항상" 대신 "그때 나는"으로 시작합니다.')}
        ${h3('2. 돈과 약속')}${p('이 사주는 사람과 돈이 엮이는 자리가 있습니다. 함께 쓰는 돈은 처음부터 규칙을 정하고 글로 남기세요.')}
        ${h3('3. 각자의 시간')}${p('두 사람 모두 혼자 충전하는 시간이 필요합니다. 붙어 있는 시간보다 떨어져 있는 시간을 서로 존중할 때 관계가 깊어집니다.')}
        ${h3('오래 가는 관계의 공통점')}
        ${p(`오래 가는 두 사람은 말이 많은 사이가 아니라, 말이 통하는 사이입니다. 상대가 무슨 말을 할지 미리 짐작할 수 있고, 짐작이 틀려도 물어볼 수 있는 사이입니다.`)}
        ${p(`이 관계는 ${esc(pair.score >= 72 ? '서로 돕는 힘이 있어 그 힘을 쓰면 오래 갑니다' : '부딪히는 자리가 있어 규칙이 필요합니다')}. 규칙은 감정이 아니라 약속으로 정하세요.`)}
        ${box('궁합의 한 줄', `<p>${esc(pair.score >= 72 ? '서로 돕는 힘이 있는 사이입니다. 그 힘을 당연하게 여기지 말고 고맙다고 말하세요.' : '부딪히는 자리가 있어도 규칙을 정하면 오래 갑니다. 맞는 것보다 맞춰 가는 것이 이 궁합의 답입니다.')}</p>`, 'accent')}
      `));
      return out;
    }

    const ch = '제8장 사람과 인연의 지도';
    out.push(page(meta, ch, '인연의 지도', `
      <h2 class="rpt-h2">인연은 어디서 오는가</h2>
      ${lead(`${name}의 인연은 사람을 많이 만나는 데서 오지 않습니다. 내가 몰입하는 자리에서 옵니다.`)}
      ${p(`이 사주의 배우자성은 ${a.r.input.gender === '남' ? '재성' : '관성'}입니다. ${esc(T_.EL[a.dm.el].job)}처럼 내가 잘하는 일을 할 때 그 기운이 살아나요.`)}
      ${p(`일지 ${esc(a.r.dayBranch)}는 마음 깊은 곳입니다. ${esc(branchLoveText(a.r.dayBranch))}`)}
      ${h3('인연이 늦는 이유')}
      ${p(`이 사주는 사람을 가리지 않지만, 마음을 열기까지 시간이 걸립니다. 그래서 인연이 늦어 보일 수 있어요. 늦은 인연이 더 오래 갑니다.`)}
      ${p(`만남의 자리를 넓히기보다, 내가 몰입하는 일의 자리를 넓히세요. 그 자리에서 만난 사람이 오래 남습니다.`)}
      ${h3('인연을 알아보는 신호')}
      ${p(`처음 만났는데 대화가 오래 이어지고, 헤어질 때 다음 약속이 자연스럽게 정해지는 사람입니다. 이 사주는 그런 사람에게 마음이 먼저 움직입니다.`)}
      ${box('인연의 한 줄', '<p>사람을 찾아 나서기보다, 내가 빛나는 자리에 서세요. 그 자리에 인연이 옵니다.</p>', 'accent')}
    `));

    out.push(page(meta, ch, '사람을 고르는 기준', `
      <h2 class="rpt-h2">나에게 맞는 사람</h2>
      ${p(`나를 채워 주는 기운은 <b>${esc(T_.EL[MAKES_ME[a.dm.el]].name)}</b>입니다. 그 기운을 가진 사람은 내 말을 듣고, 내 속도를 이해합니다.`)}
      ${p(`${esc(T_.EL[CONTROLS_ME[a.dm.el]].name)}의 기운이 강한 사람은 나를 긴장하게 만듭니다. 나쁜 사람이 아니라, 나를 단단하게 만드는 사람이에요. 가까이 두면 성장하지만 오래 붙어 있으면 지칩니다.`)}
      ${p(`사람을 고를 때는 첫인상보다 세 번째 만남을 보세요. 첫인상은 기운이고, 세 번째는 습관입니다. 오래 갈 사람은 습관이 맞는 사람입니다.`)}
      ${h3('가까이 두면 좋은 사람')}
      ${p(`말이 느린 사람, 약속을 지키는 사람, 내 이야기를 끝까지 듣는 사람입니다. 이런 사람은 이 사주의 급한 마음을 가라앉혀 줍니다.`)}
      ${h3('거리를 두면 좋은 사람')}
      ${p(`늘 바쁜 사람, 말이 많은 사람, 남의 이야기를 옮기는 사람입니다. 나쁜 사람이 아니라 지금의 나에게 맞지 않는 사람입니다.`)}
      ${box('고르는 기준', '<p>말이 통하는 사람, 약속을 지키는 사람, 내가 힘들 때 조용히 곁에 있어 주는 사람. 이 셋이면 충분합니다.</p>', 'gold')}
    `));

    out.push(page(meta, ch, '귀인 — 나를 돕는 사람', `
      <h2 class="rpt-h2">귀인은 누구인가</h2>
      ${p(`이 사주에 천을귀인이 ${salsHas(a, '천을귀인') ? '있습니다' : '두드러지지 않습니다'}. ${salsHas(a, '천을귀인') ? '어려울 때 나보다 나이 많거나 경험이 많은 사람이 도와줍니다. 그 도움을 거절하지 마세요.' : '귀인은 저절로 오지 않습니다. 내가 먼저 도움을 청할 때 사람이 됩니다.'}`)}
      ${p(`역마가 ${salsHas(a, '역마') ? '있습니다. 움직일 때 인연과 기회가 옵니다. 여행·출장·이사가 좋은 계기가 됩니다.' : '두드러지지 않습니다. 한자리에서 깊게 쌓는 쪽이 인연을 만듭니다.'}`)}
      ${p(`귀인은 대개 나보다 한 걸음 앞에 있는 사람입니다. 같은 자리의 동료보다 조금 앞서 간 사람이 내 길을 열어 줍니다. 그런 사람에게 먼저 물어보세요.`)}
      ${h3('귀인에게 다가가는 법')}
      ${p(`부탁은 짧게, 감사는 길게 하세요. 부탁할 때는 무엇을 얼마나 도와주면 되는지 분명히 말하고, 도움을 받은 뒤에는 결과를 알려 주세요. 결과를 알려 주는 사람에게 사람이 모입니다.`)}
      ${p(`이 사주는 도움을 받으면 반드시 갚으려는 마음이 강합니다. 그 마음은 좋지만, 너무 서두르면 관계가 거래가 됩니다. 천천히 갚아도 됩니다.`)}
      ${box('귀인을 부르는 법', '<p>도움을 받으면 반드시 고맙다고 말하고, 그 은혜를 다음 사람에게 넘기세요. 이 사주는 나눌수록 사람이 모입니다.</p>', 'accent')}
    `));

    out.push(page(meta, ch, '관계의 습관', `
      <h2 class="rpt-h2">관계를 오래 가게 하는 세 가지 습관</h2>
      ${h3('1. 먼저 연락하기')}${p('이 사주는 기다리면 사람이 오지 않습니다. 한 달에 한 번, 생각난 사람에게 먼저 안부를 전하세요.')}
      ${h3('2. 부탁 연습하기')}${p('혼자 다 하려는 마음이 관계를 멀어지게 합니다. 작은 부탁 하나가 관계를 가깝게 만듭니다.')}
      ${h3('3. 거리 두기')}${p('해가 되는 사람에게는 미움보다 거리로 답하세요. 이 사주는 정이 많아 끊지 못하는 자리가 있습니다.')}
      ${h3('4. 고맙다고 말하기')}${p('받은 것을 당연하게 여기지 마세요. 고맙다는 말 한마디가 관계를 오래 갑니다. 이 사주는 그 말을 아끼는 편이라 더 중요합니다.')}
      ${box('관계의 한 줄', '<p>좋은 관계는 많이 만나는 것이 아니라 오래 보는 것입니다.</p>', 'gold')}
    `));
    return out;
  }

  function salsHas(a, sal) {
    return a.r.keys.some((k) => (a.r.sals[k] && a.r.sals[k].special || []).includes(sal) || (a.r.sals[k] && a.r.sals[k].sal12) === sal);
  }

  /* ────────────────────────── 제9장 처방 ────────────────────────── */
  function chapter9(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제9장 처방과 개운';
    const ys = a.r.advanced.yongsin || [];
    const ysEls = ys.map((s) => STEM_EL[s]);
    const el = ysEls[0] || (a.missing[0] || a.weak[0] || a.dm.el);

    out.push(page(meta, ch, '용신을 생활에 들이는 법', `
      <h2 class="rpt-h2">용신을 생활에 들이는 법</h2>
      ${lead('개운은 큰 의식이 아니라 생활을 조금 바꾸는 것입니다. 내게 반가운 기운을 매일 조금씩 쓰면 마음이 덜 흔들립니다.')}
      ${table(['기운', '색', '방향', '숫자', '생활'], (ysEls.length ? ysEls : [el]).map((e) => [T_.EL[e].name, T_.EL[e].color, T_.EL[e].dir, T_.EL[e].num, T_.EL[e].act.split(',')[0].trim()]), 'rpt-yong-table')}
      ${p(`가장 먼저 쓸 기운은 <b>${esc(T_.EL[el].name)}</b>입니다. 옷과 소품에 ${esc(T_.EL[el].color)}을 조금 두고, ${esc(T_.EL[el].dir)} 쪽에 앉는 자리를 만들고, ${esc(T_.EL[el].act.split(',')[0].trim())}를 일상에 넣어 보세요.`)}
      ${p(`용신은 '좋은 기운'이 아니라 '지금 나에게 필요한 기운'입니다. 그래서 사람마다 다르고, 같은 사람도 시기에 따라 달라집니다. 지금 필요한 것을 생활에 조금씩 넣으면 됩니다.`)}
      ${p(`큰 의식을 치르거나 비싼 물건을 사는 것으로 개운이 되는 것은 아닙니다. 매일의 작은 선택이 쌓여 기운이 됩니다.`)}
      ${box('용신의 한 줄', `<p>${esc(T_.EL[el].word)}을 오늘의 일에 쓰세요. 그것이 이 사주에 가장 잘 맞는 개운입니다.</p>`, 'accent')}
    `));

    out.push(page(meta, ch, '하루의 루틴', `
      <h2 class="rpt-h2">하루의 루틴</h2>
      ${p(`사주는 하루의 순서를 바꾸면 가장 빨리 달라집니다. 이 사주에 맞춘 하루를 제안합니다.`)}
      ${h3('아침')}${p(`눈을 뜨면 물 한 잔, 그리고 오늘 꼭 할 일 하나만 정하세요. ${esc(T_.EL[a.dm.el].act.split(',')[0].trim())}를 10분 하면 하루의 기운이 열립니다.`)}
      ${h3('낮')}${p(`집중이 필요한 일은 오전에, 사람을 만나는 일은 오후에 두세요. ${esc(T_.EL[a.dm.el].word)}은 오전에 가장 잘 나옵니다.`)}
      ${h3('저녁')}${p('오늘 잘한 일 하나를 적고, 내일의 첫 일을 정해 두세요. 밤 11시 전에 눕는 것이 이 사주의 가장 큰 보약입니다.')}
      ${h3('잠들기 전')}${p('오늘 잘한 일 하나, 내일 첫 일 하나를 적고 불을 끄세요. 이 사주는 밤에 생각이 많아지는 편이라, 적어 두면 머리가 쉬어 갑니다.')}
      ${box('일주일에 한 번', '<p>한 시간만 혼자 조용히 지내는 시간을 정하세요. 이 사주는 혼자 있는 시간이 충전입니다.</p>', 'gold')}
    `));

    out.push(page(meta, ch, '행운의 색·방위·숫자', `
      <h2 class="rpt-h2">행운의 색 · 방위 · 숫자</h2>
      ${table(['구분', '좋은 것', '쓰는 법'], [
        ['색', (ysEls.length ? ysEls : [el]).map((e) => T_.EL[e].color).join(' · '), '옷·소품·지갑·화면 배경에 조금씩'],
        ['방위', (ysEls.length ? ysEls : [el]).map((e) => T_.EL[e].dir).join(' · '), '책상·침대 머리 방향, 여행지'],
        ['숫자', (ysEls.length ? ysEls : [el]).map((e) => T_.EL[e].num).join(' · '), '비밀번호·날짜 고르기 (재미로만)'],
      ], 'rpt-luck-table')}
      ${p('색과 방위는 마음을 가라앉히는 장치입니다. 큰 결정을 이 색과 방위에 맡기지는 마세요. 생활의 작은 리듬으로만 쓰면 충분합니다.')}
      ${p(`색과 방위는 큰 결정을 맡기는 곳이 아니라 마음을 가라앉히는 장치입니다. 이 사주는 감각이 예민한 편이라 작은 색 하나에도 기분이 달라집니다.`)}
      ${p(`방위와 숫자는 재미로만 쓰세요. 중요한 결정을 색과 숫자에 맡기면 판단이 흐려집니다. 이 분석지에서 진짜 힘은 생활 습관과 사람에 있습니다.`)}
      ${box('오늘 하나', `<p>${esc(T_.EL[el].color)} 소품 하나를 오늘 곁에 두세요. 그것으로 개운은 시작됩니다.</p>`, 'accent')}
    `));

    out.push(page(meta, ch, '사람을 고르는 개운', `
      <h2 class="rpt-h2">사람을 고르는 개운</h2>
      ${p(`개운에서 가장 큰 것은 사람입니다. 좋은 사람은 기운을 채워 주고, 힘든 사람은 기운을 빼앗아 갑니다.`)}
      ${p(`나를 채워 주는 기운은 <b>${esc(T_.EL[MAKES_ME[a.dm.el]].name)}</b>이고, 나를 눌러 단단하게 만드는 기운은 <b>${esc(T_.EL[CONTROLS_ME[a.dm.el]].name)}</b>입니다.`)}
      ${p('이 사주는 정이 많아 손절이 어렵습니다. 그래서 미움으로 끊기보다 거리로 정리하는 쪽이 맞아요. 연락의 빈도를 줄이는 것만으로도 기운이 돌아옵니다.')}
      ${p(`사람을 고르는 기준은 '만나고 나서 기운이 남는가'입니다. 만나고 나서 더 피곤하면 그 사람은 지금의 나에게 맞지 않는 사람입니다.`)}
      ${p(`반대로 만나고 나서 마음이 가벼워지는 사람이 있습니다. 그런 사람을 곁에 두세요.`)}
      ${h3('기운이 남는 사람, 빠지는 사람')}
      ${p(`만나고 나서 마음이 가벼우면 기운이 남는 사람이고, 만나고 나서 말이 줄면 기운이 빠지는 사람입니다. 머리로 판단하지 말고 몸의 반응을 믿으세요.`)}
      ${p(`이 사주는 정이 많아 빠지는 사람도 오래 만납니다. 한 달에 한 번, 내가 만난 사람을 세어 보고 기운이 남는 쪽에 시간을 더 쓰세요.`)}
      ${box('사람의 한 줄', '<p>내 편 세 사람을 정하고, 그 사람에게 먼저 잘하세요. 나머지는 거리로 충분합니다.</p>', 'gold')}
    `));

    out.push(page(meta, ch, '마음을 다독이는 말', `
      <h2 class="rpt-h2">마음을 다독이는 말</h2>
      ${p(`${esc(callName(a))}은 ${esc(T_.DM[a.r.dayStem].shadow.split('.')[0])}는 마음을 안고 삽니다. 그 마음이 나쁜 것이 아니라, 아직 쓰지 않은 힘입니다.`)}
      ${q('"지금 잘하고 있어요. 사주는 정해진 길이 아니라, 내가 걸어온 길을 비춰 주는 등불이에요."')}
      ${q('"힘들 때는 멈춰도 괜찮아요. 멈춘 자리에서 다시 시작하면 됩니다."')}
      ${p('이 분석지를 읽고 나서 마음이 무거워졌다면, 무거운 문장은 접어 두세요. 지금 필요한 문장 하나만 남기면 충분합니다.')}
      ${p(`사주를 읽는 이유는 미래를 알기 위해서가 아니라, 지금의 나를 조금 더 이해하기 위해서입니다. 이해하면 덜 다투고, 덜 다투면 마음이 편해집니다.`)}
      ${p(`지금 마음이 무겁다면 이 분석지를 다 읽지 않아도 괜찮습니다. 마음에 걸리는 문장 하나만 골라 두고, 나머지는 한 달 뒤에 펼쳐 보세요.`)}
      ${p(`사주는 나를 심판하지 않습니다. 이미 걸어온 길을 비춰 주고, 다음 한 걸음을 가볍게 만들어 줄 뿐입니다.`)}
      ${box('마지막 한마디', `<p>${esc(T_.EL[a.dm.el].word)}을 가진 사람입니다. 그 힘은 이미 당신 안에 있습니다.</p>`, 'accent')}
    `));

    return out;
  }

  /* ────────────────────────── 제10장 · 부록 ────────────────────────── */
  function chapter10(a, meta, opts) {
    const T_ = T();
    const out = [];
    const ch = '제10장 맺음말';
    out.push(page(meta, ch, '맺음말', `
      <h2 class="rpt-h2">맺음말</h2>
      ${p(`${esc(callName(a))}의 사주를 여기까지 읽었습니다. ${esc(pillarsLine(a))}의 여덟 글자가 이렇게 많은 이야기를 담고 있었어요.`)}
      ${p(`사주는 사람을 가두는 틀이 아닙니다. 타고난 기질을 알고, 지금의 흐름을 알고, 오늘의 선택을 조금 더 잘하기 위한 지도입니다. 같은 사주도 어떻게 쓰느냐에 따라 다른 삶이 됩니다.`)}
      ${p(`이 분석지에서 마음에 남는 문장 하나를 골라 적어 두세요. 그리고 한 달 뒤에 다시 펼쳐 보세요. 그때 그 문장이 여전히 맞으면, 그것이 이 사주의 핵심입니다.`)}
      ${p(`부족한 기운은 생활로 채우고, 많은 기운은 나누어 쓰세요. 그것만으로도 이 사주는 훨씬 편안해집니다.`)}
      ${q(`— ${esc(brandLine(meta.brand))}`)}
      ${p(`마음에 남는 문장이 있다면 표지를 넘겨 그 쪽에 표시해 두세요. 일 년 뒤에 펼치면 그 문장이 맞았는지 스스로 알게 됩니다. 그 확인이 다음 해의 지도가 됩니다.`)}
      ${p(`${esc(callName(a))}의 여덟 글자는 변하지 않지만, 그 글자를 쓰는 사람은 매일 달라집니다. 이 분석지가 그 변화를 돕는 작은 등불이 되면 좋겠습니다.`)}
      ${box('다시 만나고 싶다면', `<p>이 분석지는 ${meta.brand.name ? esc(meta.brand.name) + '에서 ' : ''}${esc(callName(a))}을 위해 만들었습니다. 궁금한 것이 있으면 언제든 다시 물어보세요.</p>`, 'gold')}
    `));

    out.push(page(meta, ch, '부록 · 만세력 계산 기준', `
      <h2 class="rpt-h2">부록 — 계산 기준</h2>
      ${table(['항목', '기준'], [
        ['시간대', '한국 표준시(KST, UTC+9)'],
        ['연주', '입춘 기준'],
        ['월주', '절입(태양 황경 15° 간격) 기준'],
        ['일주', '60갑자 순환'],
        ['시주', '23:00~00:59를 자시로 봄'],
        ['대운', '성별과 연간의 음양으로 순행·역행 결정, 절입까지의 날수로 시작 나이 계산'],
        ['세운·월운', meta.annual ? `${meta.year}년 1~12월 (신년운세)` : '올해와 앞으로 12달'],
      ], 'rpt-base-table')}
      ${p('절입 시각은 태양 위치를 계산해 구합니다. 몇 분의 오차가 있을 수 있어, 절입일(2월 4일, 3월 6일 등)에 태어난 경우 시간을 정확히 넣어야 합니다.')}
      ${p('신강약·격국·용신은 계산기 추정값입니다. 상담에서는 참고값으로만 다룹니다.')}
      ${box('안내', '<p>이 분석지는 상담을 돕는 참고 자료입니다. 의료·법률·투자에 관한 결정은 전문가와 함께 확인하세요.</p>')}
    `));

    return out;
  }

  function appendix(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '부록';
    out.push(page(meta, ch, '12달 체크리스트', `
      <h2 class="rpt-h2">12달 체크리스트</h2>
      ${lead('한 달에 한 번, 이 장을 펼쳐 체크해 보세요. 사주는 생활이 바뀌면 같이 바뀝니다.')}
      ${table(['달', '이 달에 할 일', '체크'], (a.months || []).map((m) => [m.label, `${m.stemTenGod} — ${MONTH_ADVICE[m.stemTenGod] || ''}`, '☐']), 'rpt-check-table')}
      ${box('한 해의 마무리', '<p>12월에 이 표를 다시 보세요. 체크가 많은 달이 내가 힘을 쓴 달입니다. 다음 해에는 그 달을 기준으로 계획을 세우면 됩니다.</p>', 'accent')}
    `));

    out.push(page(meta, ch, '이 분석지에 대하여', `
      <h2 class="rpt-h2">이 분석지에 대하여</h2>
      ${brandLine(meta.brand) ? p(esc(brandLine(meta.brand))) : ''}
      ${p(`내담자: ${esc(nameOf(a))} · ${esc(birthLine(a))}`)}
      ${p(`주제: ${esc((T_.TOPIC[meta.topic] || T_.TOPIC.comprehensive).name)} · ${meta.count || '__COUNT__'}쪽 · ${meta.dateText} 제작`)}
      ${p('이 분석지의 문장과 도표는 만세력 계산값을 바탕으로 새로 쓴 것입니다. 다른 곳의 자료나 상담 기록을 옮겨 쓰지 않았습니다.')}
      ${p('분석지의 색·글꼴·표지·상호는 구매하신 분이 자유롭게 바꿀 수 있습니다. 내담자에게 드릴 때는 상담실 이름과 상담사 이름을 먼저 바꿔 주세요.')}
      ${h3('이 분석지를 쓰는 방법')}
      ${p(`내담자에게 드릴 때는 상담실 이름과 상담사 이름을 먼저 바꾸고, 표지도 내담자에게 맞는 것을 고르세요. 같은 사주라도 표지와 이름이 다르면 전혀 다른 책이 됩니다.`)}
      ${p(`분석지 맨 아래 [PDF 파일 저장]을 누르면 인쇄 창 없이 A4 그대로 .pdf 파일로 내려받습니다. 종이로 낼 때는 양면 인쇄와 컬러 인쇄를 권합니다. 표지 색이 이 분석지의 인상을 정합니다.`)}
      ${p(`분석지의 문장은 만세력 계산값을 바탕으로 매번 새로 만들어집니다. 그래서 같은 사람이라도 주제를 바꾸면 다른 책이 나옵니다.`)}
      ${box('저작권', '<p>이 분석지와 그 서식은 구매하신 분의 것입니다. 자유롭게 고쳐 쓰세요.</p>')}
    `));
    return out;
  }

  /* ────────────────────────── 제11장 향후 5년 흐름 (v2.3.34 · 책처럼 90쪽) ────────────────────────── */
  /** 월운 문구(…좋은 달)를 해 문맥(…좋은 해)으로 옮긴다 — 제11장은 해 흐름이라 '달'이 들어가면 안 된다 (v2.3.35) */
  function monthToYearText(s) {
    return String(s || '').replace(/이번 달/g, '이 해').replace(/이 달/g, '이 해').replace(/달/g, '해');
  }
  const YEAR_ADVICE = Object.fromEntries(Object.entries(MONTH_ADVICE).map(([k, v]) => [k, monthToYearText(v)]));
  const YEAR_CAUTION = Object.fromEntries(Object.entries(MONTH_CAUTION).map(([k, v]) => [k, monthToYearText(v)]));
  const YEAR_PLAN_ACT = Object.fromEntries(Object.entries(PLAN_ACT).map(([k, v]) => [k, {
    work: monthToYearText(v.work), money: monthToYearText(v.money), people: monthToYearText(v.people),
  }]));
  /** 기준 연도부터 5년(기준 연도 ~ +4년)의 세운 목록 — 만세력 계산값 그대로 */
  function fiveYears(a, meta) {
    const sy = a.r.seyun || [];
    const base = meta.year || a.r.currentYear || (a.seyun && a.seyun.year) || new Date().getFullYear();
    const out = [];
    for (let i = 0; i < 5; i++) {
      const x = sy.find((s) => s.year === base + i);
      if (x) out.push(x);
    }
    return out;
  }

  /** 그 해 지지가 원국 지지와 만나는 자리 — 육합·충·원진 등을 한 줄로 */
  function yearMeetText(a, branch) {
    const S_ = S();
    if (!S_ || !S_.branchRel) return '원국과 두드러진 합·충 없음';
    const keys = ['year', 'month', 'day', 'hour'].filter((k) => a.r.pillars[k]);
    const label = { year: '연지', month: '월지', day: '일지', hour: '시지' };
    const out = [];
    for (const k of keys) {
      const pd = a.r.pillarDetails[k];
      const rel = S_.branchRel(branch, pd.branch);
      if (!rel || rel.kind === 'none') continue;
      out.push(`${label[k]} ${pd.branch}(${pd.branchKo}) ${rel.hard}`);
    }
    return out.length ? out.join(' · ') : '원국과 두드러진 합·충 없음';
  }

  function fiveYearAdvice(years) {
    if (!years.length) return '세운을 계산하지 못했습니다.';
    const score = { 정관: 2, 정재: 2, 정인: 2, 식신: 2, 편재: 1, 편인: 1, 비견: 0, 겁재: -1, 상관: -1, 편관: -2 };
    const sorted = years.slice().sort((p, q) => (score[q.tenGodStem] || 0) - (score[p.tenGodStem] || 0));
    const good = sorted[0], care = sorted[sorted.length - 1];
    return `${good.year}년(${good.tenGodStem})은 비교적 순하게 흐르는 해라 큰 결정과 시작을 두기 좋습니다. ${care.year}년(${care.tenGodStem})은 숙제가 오는 해라 몸과 약속을 미리 챙기세요. 나머지 해는 그 사이에서 준비와 결실을 나눠 쓰면 됩니다.`;
  }

  function chapter11(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제11장 향후 5년 흐름';
    const years = fiveYears(a, meta);
    const baseY = years.length ? years[0].year : (meta.year || a.r.currentYear);
    const endY = baseY + 4;
    const rows = years.map((x) => [
      `${x.year}년`,
      { html: `<b>${esc(x.ganzhi)}</b>` },
      `${x.tenGodStem} / ${x.tenGodBranch}`,
      x.stage12,
      yearMeetText(a, x.branch),
      YEAR_ADVICE[x.tenGodStem] || '',
    ]);
    out.push(page(meta, ch, `${baseY}~${endY}년 — 5년 한눈에`, `
      <h2 class="rpt-h2">앞으로 5년 — ${baseY}~${endY}년</h2>
      ${lead(`${esc(callName(a))}의 기준 연도 ${baseY}년부터 ${endY}년까지 다섯 해의 간지와 십신, 원국과 부딪히고 붙는 자리를 한 표에 놓았습니다.`)}
      ${table(['해', '간지', '겉 십성 / 속 십성', '운성', '원국과 만나는 자리', '이 해의 한 줄'], rows, 'rpt-five-table')}
      ${p('표의 십성은 그해 천간과 지지가 일간에게 어떤 기운으로 들어오는지를 뜻합니다. 원국과 만나는 자리는 그해 지지가 내 연·월·일·시 지지와 육합·충·원진 등으로 이어지는지 적은 것입니다.')}
      ${p('다섯 해를 나란히 놓고 보면 어느 해에 밀고 어느 해에 정리할지 순서가 보입니다. 기운이 순한 해가 이어지면 그 사이에 밑천을 쌓고, 숙제가 오는 해에는 몸과 약속을 먼저 살피세요.')}
      ${box('5년을 읽는 순서', `<p>${esc(fiveYearAdvice(years))}</p>`, 'gold')}
    `));

    years.forEach((x) => {
      const rel = yearMeetText(a, x.branch);
      const age = a.r.solar ? x.year - a.r.solar.year : '';
      out.push(page(meta, ch, `${x.year}년 — ${x.ganzhi} · ${x.tenGodStem}`, `
        <h2 class="rpt-h2">${x.year}년 · ${esc(x.ganzhi)}</h2>
        <div class="rpt-chips">${age !== '' ? chip('그해 ' + age + '세') : ''}${chip('겉 ' + esc(x.tenGodStem))}${chip('속 ' + esc(x.tenGodBranch))}${chip('운성 ' + esc(x.stage12))}</div>
        ${p(`이 해의 겉 기운은 <b>${esc(x.tenGodStem)}</b>, 속 기운은 <b>${esc(x.tenGodBranch)}</b>입니다. ${esc(YEAR_FLOW_TXT[x.tenGodStem] || '새 기운을 살피는 해입니다.')}`)}
        ${p(`속으로 흐르는 <b>${esc(x.tenGodBranch)}</b>은(는) '${esc(T_.TEN_GOD[x.tenGodBranch].one)}'의 결입니다. 겉과 속이 다르면 마음이 분주해지니, 결정은 하루를 두고 다시 보세요.`)}
        ${p(`운성은 <b>${esc(x.stage12)}</b> — ${esc(YEAR_STAGE_SHORT[x.stage12] || '기운이 바뀌는 때')}에 해당합니다.`)}
        ${h3('원국과 만나는 자리')}${p(`${esc(rel)}.`)}
        ${h3('이 해에 할 일')}${p(esc(YEAR_PLAN_ACT[x.tenGodStem].work))}
        ${h3('이 해에 조심할 것')}${p(`${esc(YEAR_CAUTION[x.tenGodStem] || '')}`)}
        ${box('이 해의 한 줄', `<p>${x.year}년 — ${esc(YEAR_PLAN_ACT[x.tenGodStem].money)}</p>`, 'accent')}
      `));
    });
    return out;
  }

  /** 5년 흐름 해별 상세 문구 — 기존 장과 겹치지 않는 새 문장 (v2.3.34) */
  const YEAR_FLOW_TXT = {
    비견: '내 힘으로 서고 내 사람과 역할을 나누는 해가 됩니다. 내 일을 먼저 정하고, 남의 부탁은 하루 미뤄 보고 답하세요.',
    겁재: '사람과 겹치며 몫을 나누는 일이 생기는 해입니다. 돈이 오가는 자리는 규칙을 먼저 글로 남기세요.',
    식신: '만들어 내는 손이 가벼워지는 해입니다. 잘하는 것 하나를 골라 꾸준히 밖으로 꺼내 보세요.',
    상관: '말과 표현이 살아나 이름이 드러나는 해입니다. 대신 말이 앞서지 않도록 한 박자 쉬어 말하세요.',
    편재: '기회가 여기저기서 들어오는 해입니다. 들어온 돈의 절반은 손대지 않는 통에 먼저 넣고 움직이세요.',
    정재: '한 만큼 쌓이는 결실의 해입니다. 매달 같은 날 같은 금액을 넣는 구조를 만드세요.',
    편관: '어려운 숙제가 주어지는 해입니다. 잠과 밥 시간을 먼저 지키고, 무리한 약속은 줄여 나가세요.',
    정관: '맡은 자리와 약속이 늘어나는 해입니다. 계약과 자격은 글로 남기면 오래 갑니다.',
    편인: '혼자 깊이 파고드는 해입니다. 자격·연구·정리에 시간을 쓰고, 밤의 결론은 하루 미루세요.',
    정인: '배움과 도움이 들어오는 해입니다. 스승과 문서를 가까이 하고, 배운 것을 바로 써 보세요.',
  };
  const YEAR_STAGE_SHORT = {
    장생: '싹이 돋는 때', 목욕: '새 옷을 갈아입는 때', 관대: '옷을 갖춰 입고 나서는 때', 건록: '제 힘으로 서는 때',
    제왕: '기운이 가장 높은 때', 쇠: '해가 기우는 때', 병: '힘을 아껴야 하는 때', 사: '정리하고 매듭짓는 때',
    묘: '모아 간직하는 때', 절: '끊고 새로 잇는 때', 태: '씨앗이 생기는 때', 양: '품 안에서 자라는 때',
  };

  /* ────────────────────────── 제12장 시간대·계절·일하는 환경 지도 ────────────────────────── */
  function yongElements(a) {
    const ys = (a.r.advanced && a.r.advanced.yongsin) || [];
    const els = ys.map((s) => STEM_EL[s]).filter(Boolean);
    return els.length ? els : [(a.missing[0] || a.weak[0] || a.dm.el)];
  }

  function chapter12(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제12장 시간대·계절·일하는 환경 지도';
    const ysEls = yongElements(a);
    const me = a.dm.el;
    const helpEl = MAKES_ME[me];
    const strongEls = a.strong || [];
    const hourLabel = (el) => (ysEls.includes(el) ? '나에게 반가운 때(용신)'
      : el === me ? '내 기운이 도는 때'
      : el === helpEl ? '나를 돕는 때'
      : strongEls.includes(el) ? '기운이 넘치는 때 — 덜어 내기'
      : el === CONTROLS_ME[me] ? '나를 조이는 때 — 무리하지 않기'
      : '무난한 때');

    const hourRows = T_.HOURS.map((h) => [h.name, h.range, `${T_.EL[h.el].name}(${h.el})`, hourLabel(h.el)]);
    const goodHours = T_.HOURS.filter((h) => ysEls.includes(h.el) || h.el === helpEl || h.el === me);
    const careHours = T_.HOURS.filter((h) => strongEls.includes(h.el) || h.el === CONTROLS_ME[me]);
    const fmtHours = (list) => (list.length ? list.map((h) => `${h.name}(${h.range})`).join(' · ') : '두드러진 시간대 없음');
    const c = tenGodCounts(a);
    const big = (c['비견'] || 0) + (c['겁재'] || 0);
    const food = (c['식신'] || 0) + (c['상관'] || 0);
    const gwan = (c['편관'] || 0) + (c['정관'] || 0);
    const styleId = big >= 2 ? 'team' : food >= 2 ? 'mix' : 'alone';
    const ws = T_.WORK_STYLE[styleId];

    out.push(page(meta, ch, '하루 시간대 지도 — 내 기운이 도는 때', `
      <h2 class="rpt-h2">하루 시간대 지도</h2>
      ${lead('하루 열두 시진을 오행으로 나누었습니다. 나에게 반가운 기운이 도는 시간대에는 중요한 일을, 넘치는 기운이 도는 시간대에는 확인과 정리를 두세요.')}
      ${table(['시진', '시간', '오행', '나에게'], hourRows, 'rpt-hour-table')}
      ${p(`가장 먼저 쓸 기운은 <b>${esc(ysEls.map((e) => T_.EL[e].name).join('·'))}</b>이고, 내 일간의 기운은 <b>${esc(T_.EL[me].name)}</b>입니다. 십신으로는 식상 ${food}개, 관성 ${gwan}개, 비겁 ${big}개입니다.`)}
      ${box('힘을 내기 좋은 시간대', `<p>${esc(fmtHours(goodHours))}</p><p>이 시간대에 집중이 필요한 일과 중요한 약속을 두세요.</p>`, 'accent')}
      ${box('쉬어 가야 할 시간대', `<p>${esc(fmtHours(careHours))}</p><p>이 시간대에는 무리한 결정과 큰 지출을 피하고, 확인과 정리에 시간을 쓰세요.</p>`, 'gold')}
    `));

    const hasIn = (els) => els.some((e) => goodHours.some((h) => h.el === e));
    const morningEls = ['목', '토'];
    const noonEls = ['화', '토'];
    const eveEls = ['금', '수'];
    out.push(page(meta, ch, '하루 세 때 — 아침·낮·저녁 사용법', `
      <h2 class="rpt-h2">아침 · 낮 · 저녁 사용법</h2>
      ${p(`같은 일도 어느 시간에 하느냐에 따라 힘이 덜 들고 더 듭니다. ${esc(callName(a))}의 하루를 세 때로 나눠 배치해 봅니다.`)}
      ${h3('아침 (05:00~09:00) — 묘시·진시')}${p(hasIn(morningEls) ? '아침에 나를 돕는 기운이 도는 사주입니다. 어려운 일과 배움, 새 계획을 아침에 먼저 두세요.' : '아침에는 몸을 깨우는 데 시간이 걸리는 편입니다. 일어나면 물 한 잔과 짧은 산책으로 시작하고, 어려운 일은 조금 이따 두세요.')}
      ${h3('낮 (09:00~15:00) — 사시·오시·미시')}${p(hasIn(noonEls) ? '낮 시간대에 힘이 가장 잘 오릅니다. 사람을 만나고, 발표하고, 결정하는 일을 이 시간에 두세요.' : '낮에는 열이 오르기 쉬우니 서두르지 마세요. 중요한 말은 한 박자 쉬어 하고, 결정은 오후 늦게 다시 보세요.')}
      ${h3('저녁·밤 (17:00~01:00) — 유시·술시·해시·자시')}${p(hasIn(eveEls) ? '저녁에 머리가 맑아지는 사주입니다. 정리·공부·글쓰기처럼 혼자 깊이 하는 일을 저녁에 두세요.' : '밤이 깊어지면 생각이 많아지는 편입니다. 잠들기 전에는 화면을 끄고, 고민은 종이에 적어 두고 자리에 드세요.')}
      ${box('하루의 배치', `<p>${esc(T_.EL[ysEls[0]].act.split(',')[0].trim())}을 좋은 시간대에 두고, 넘치는 기운(${esc(strongEls.map((e) => T_.EL[e].name).join('·') || T_.EL[me].name)}의 시간대)에는 확인과 정리만 하세요.</p>`, 'accent')}
    `));

    const seasonRows = T_.ELEMENTS.map((e) => {
      const s = T_.SEASON[e];
      return [T_.EL[e].name, s.season, s.months, s.when, s.habit];
    });
    const mate = ysEls.map((e) => `${T_.EL[e].name}의 계절(${T_.SEASON[e].season}, ${T_.SEASON[e].months})`).join(' · ');
    out.push(page(meta, ch, '사계절 리듬 — 어느 계절에 밀고 어느 계절에 쉬나', `
      <h2 class="rpt-h2">사계절 리듬</h2>
      ${lead('해마다 같은 계절이 돌아옵니다. 나에게 반가운 기운의 계절에는 밀고, 넘치는 기운의 계절에는 속도를 낮추는 것이 사주를 쓰는 방법입니다.')}
      ${table(['오행', '계절', '달', '그 계절에 하는 일', '생활 습관'], seasonRows, 'rpt-season-table')}
      ${p(`이 사주에게 힘을 주는 계절은 <b>${esc(mate)}</b>입니다. 이때 새 일을 시작하고 중요한 약속을 두세요.`)}
      ${p(`기운이 넘치는 <b>${esc(strongEls.map((e) => T_.EL[e].name).join('·') || T_.EL[me].name)}</b>의 계절에는 쉬지 않고 밀어붙이기 쉬우니, 일정의 절반만 남기고 잠과 식사 시간을 먼저 지키세요.`)}
      ${box('계절의 한 줄', `<p>계절이 바뀌는 절입 무렵에는 몸도 마음도 예민해집니다. 그 며칠은 큰 결정을 미루고 몸을 먼저 챙기세요.</p>`, 'gold')}
    `));

    const styleRows = ['alone', 'team', 'mix'].map((id) => [
      T_.WORK_STYLE[id].title, T_.WORK_STYLE[id].fit, id === styleId ? { html: '<b>나에게 맞음</b>' } : '',
    ]);
    out.push(page(meta, ch, '혼자 vs 함께 — 일하는 환경 지도', `
      <h2 class="rpt-h2">일하는 환경 지도</h2>
      ${lead('같은 능력도 어떤 환경에 두느냐에 따라 두 배가 되기도, 반으로 줄기도 합니다. 십신의 분포로 이 사주에 맞는 환경을 골라 봅니다.')}
      ${table(['환경', '어울리는 일', '나에게'], styleRows, 'rpt-style-table')}
      ${p(`비겁 ${big}개, 식상 ${food}개, 관성 ${gwan}개를 보면 이 사주는 <b>${esc(ws.title)}</b>입니다. ${esc(ws.text)}`)}
      ${p(`공간을 고를 때는 ${esc(T_.EL[ysEls[0]].dir)} 쪽에 자리를 두고 ${esc(T_.EL[ysEls[0]].color)} 소품을 하나 두세요. 책상은 벽을 등지고, 화면과 눈 사이에 창이 오지 않게 하면 집중이 오래갑니다.`)}
      ${box('일하는 자리의 한 줄', `<p>${esc(ws.fit)}이 이 사주에 맞는 자리입니다. 좋은 시간대(${esc(fmtHours(goodHours).split(' · ').slice(0, 2).join(' · '))})에 집중 일을 배치하세요.</p>`, 'accent')}
    `));

    return out;
  }

  /* ────────────────────────── 제13장 현실 선택 타이밍 가이드 ────────────────────────── */
  function timingFor(a, item, picks) {
    const sc = picks.sc;
    const goodTen = item.good.filter((k) => !['충', '원진'].includes(k));
    const badTen = item.bad.filter((k) => !['충', '원진'].includes(k));
    const wantChung = item.good.includes('충');
    const avoidChung = item.bad.includes('충');
    const avoidWon = item.bad.includes('원진');
    const cares = (x) => ((x.sig.factors && x.sig.factors.care) || []).join(' ');
    const good = sc.filter((x) => goodTen.includes(x.m.tenGodStem) || (wantChung && cares(x).includes('충')))
      .sort((p, q) => (q.sig.stance - q.sig.alert) - (p.sig.stance - p.sig.alert));
    const bad = sc.filter((x) => badTen.includes(x.m.tenGodStem) || (avoidChung && cares(x).includes('충')) || (avoidWon && cares(x).includes('원진')))
      .sort((p, q) => q.sig.alert - p.sig.alert);
    const labels = (arr, fallback) => (arr.length ? arr : fallback).slice(0, 2).map((x) => x.m.label).join(' · ');
    return { move: labels(good, picks.bestList), hold: labels(bad, picks.careList) };
  }

  function timingTitle(item, jobKind, marital) {
    if (item.key === 'job') {
      return { selfemp: '일터 확장 · 방향 전환', homemaker: '다시 일 시작', student: '진로 · 첫 일자리', jobseeker: '구직 · 새 자리', retired: '은퇴 후 활동' }[jobKind] || item.title;
    }
    if (item.key === 'start') return jobKind === 'selfemp' ? '새 사업 · 새 갈래' : item.title;
    if (item.key === 'relation') {
      if (marital === 'married') return '가족 · 부부 사이의 결정';
      if (marital === 'dating') return '관계 결정 · 고백 · 선';
    }
    return item.title;
  }

  function timingBlock(a, item, picks, jobKind, marital) {
    const t = timingFor(a, item, picks);
    return `${h3(timingTitle(item, jobKind, marital))}${p(`<b>움직일 때</b> — ${esc(t.move)}`)}${p(`<b>멈출 때</b> — ${esc(t.hold)}`)}${p(esc(item.tip))}`;
  }

  function chapter13(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제13장 현실 선택 타이밍 가이드';
    const picks = monthPicks(a);
    const year = meta.year || a.r.currentYear;
    const sy = a.seyun;
    const jobKind = jobOf(meta);
    const marital = maritalOf(meta);
    const du = a.r.daeun.current;
    const byKey = {};
    TIMING_ITEMS.forEach((it) => { byKey[it.key] = it; });
    const summaryRows = TIMING_ITEMS.map((it) => {
      const t = timingFor(a, it, picks);
      return [timingTitle(it, jobKind, marital), t.move, t.hold];
    });

    out.push(page(meta, ch, '선택의 기본 원칙 — 움직일 때와 멈출 때', `
      <h2 class="rpt-h2">선택의 기본 원칙</h2>
      ${lead('결정의 때는 마음이 아니라 달력을 보고 고릅니다. 이 장은 앞으로 12달의 안정·대비 지수와 십신을 달아 여섯 가지 현실 선택의 때를 정리한 것입니다.')}
      ${p(`${year}년은 <b>${esc(sy ? sy.ganzhi : '-')}</b>년이고, 지금은 ${du ? `<b>${du.startAge}~${du.endAge}세 ${esc(du.ganzhi)} 대운</b>` : '대운이 바뀌는 문턱'}에 있습니다.`)}
      ${table(['지수', '무엇을 보는가', '쓰는 법'], [
        ['안정 지수', '그달의 십신·용신·합이 도는지', '높으면 약속·계약·시작'],
        ['대비 지수', '편관·겁재·상관과 충·원진이 오는지', '높으면 확인·정리·보류'],
      ], 'rpt-timing-table')}
      ${p(`이 사주에서 앞으로 12달 가운데 안정 지수가 가장 높은 달은 <b>${esc(picks.best)}</b>이고, 대비 지수가 가장 높은 달은 <b>${esc(picks.care)}</b>입니다.`)}
      ${h3('세 가지 원칙')}
      ${p('① 큰 결정은 안정 지수가 높은 달에, 확인과 정리는 대비 지수가 높은 달에 두세요. ② 같은 결정을 두 번에 나눠 하세요 — 알아보는 달과 서명하는 달을 나누면 실수가 줄어듭니다. ③ 밤에 내린 결정은 하루 미뤄 다시 보세요.')}
      ${box('이 장을 쓰는 법', '<p>아래 여섯 가지 가운데 지금 고민하는 것 하나만 골라, 그 항목의 달을 달력에 표시해 두세요. 나머지는 필요할 때 펼쳐 보면 됩니다.</p>', 'gold')}
    `));

    out.push(page(meta, ch, '이직 · 창업 — 일의 갈림길', `
      <h2 class="rpt-h2">일의 갈림길</h2>
      ${lead('일을 바꾸거나 새로 시작하는 결정은 준비와 실행을 나눠 두는 편이 안전합니다.')}
      ${timingBlock(a, byKey.job, picks, jobKind, marital)}
      ${timingBlock(a, byKey.start, picks, jobKind, marital)}
      ${p('준비는 대비 지수가 높은 달에, 실행은 안정 지수가 높은 달에 두세요. 서류와 실력을 먼저 만들고, 결정은 서두르지 마세요.')}
      ${box('일의 결정 한 줄', `<p>일을 바꿀 때는 '지금이 싫은가'보다 '다음에 무엇을 할지 정해졌는가'를 먼저 보세요.</p>`, 'accent')}
    `));

    out.push(page(meta, ch, '이사 · 계약 — 자리와 약속', `
      <h2 class="rpt-h2">자리와 약속</h2>
      ${lead('집을 옮기는 일과 계약서에 이름을 쓰는 일은 나누어 보세요.')}
      ${timingBlock(a, byKey.move, picks, jobKind, marital)}
      ${timingBlock(a, byKey.contract, picks, jobKind, marital)}
      ${p('이사는 알아보는 달과 계약하는 달을 나누고, 계약서의 날짜·금액·해지 조건은 두 번 확인하세요.')}
      ${box('자리와 약속 한 줄', `<p>말로 정한 것은 글로 남기세요. 서명 전날 하루 시간을 두고 다시 읽는 것만으로도 절반의 실수가 줄어듭니다.</p>`, 'gold')}
    `));

    out.push(page(meta, ch, '큰 지출 · 관계 결정 — 돈과 마음', `
      <h2 class="rpt-h2">돈과 마음</h2>
      ${lead('돈이 크게 움직이는 달과 마음이 크게 움직이는 달은 다릅니다. 둘을 한 표에 놓고 보세요.')}
      ${timingBlock(a, byKey.spend, picks, jobKind, marital)}
      ${timingBlock(a, byKey.relation, picks, jobKind, marital)}
      ${h3('여섯 가지 선택 달력')}
      ${table(['무엇을 정할까', '움직일 달', '멈출 달'], summaryRows, 'rpt-timing-summary')}
      ${box('마지막 한 줄', `<p>${esc(callName(a))}의 재물·관계 결정은 사람과 정이 앞서는 자리에서 흔들리기 쉽습니다. 큰 지출과 큰 약속은 하루를 두고 다시 보세요.</p>`, 'accent')}
    `));

    return out;
  }

  /* ────────────────────────── 제14장 12개월 상세 실행 플래너 ────────────────────────── */
  function plannerCard(a, m) {
    const sig = monthGauge(a, m);
    const act = PLAN_ACT[m.stemTenGod] || PLAN_ACT['비견'];
    const tag = (sig.tags || []).slice(0, 3).map((t) => `#${t}`).join(' ');
    return `<div class="rpt-plan-card">
      <div class="rpt-plan-head"><b>${esc(m.label)}</b><span class="rpt-plan-gz">${esc(m.ganzhi)}</span><span class="rpt-sub">${esc(m.stemTenGod)} · ${esc(m.stage12)}</span><span class="rpt-month-level">${esc(sig.level)}</span></div>
      <p class="rpt-plan-key"><b>이달의 키워드</b> ${esc(tag)} — 안정 ${sig.stance} · 대비 ${sig.alert}</p>
      <ul class="rpt-plan-list">
        <li><span class="rpt-plan-t">일</span>☐ ${esc(act.work)}</li>
        <li><span class="rpt-plan-t">재물</span>☐ ${esc(act.money)}</li>
        <li><span class="rpt-plan-t">관계</span>☐ ${esc(act.people)}</li>
      </ul>
      <div class="rpt-plan-note"><span>이달에 바꾼 것 한 줄</span><span class="rpt-write-line"></span></div>
      <div class="rpt-plan-note"><span>다음 달에 이어 갈 것</span><span class="rpt-write-line"></span></div>
    </div>`;
  }

  function chapter14(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '제14장 12개월 상세 실행 플래너';
    const months = a.months || [];
    for (let i = 0; i < months.length; i += 2) {
      const part = months.slice(i, i + 2);
      out.push(page(meta, ch, `실행 플래너 — ${part.map((m) => `${m.month}월`).join(' · ')}`, `
        <h2 class="rpt-h2">실행 플래너 · ${part.map((m) => esc(m.label)).join(' / ')}</h2>
        ${lead('두 달씩 펼쳐 놓고, 이달에 먼저 할 일만 골라 체크하세요. 맨 아래 한 줄 기록 칸에는 그달에 바꾼 것 하나를 직접 적어 두세요.')}
        ${part.map((m) => plannerCard(a, m)).join('')}
      `));
    }
    return out;
  }

  /* ────────────────────────── 부록 확장 — 나의 상담 메모 · 핵심 Q&A 기록장 ────────────────────────── */
  function appendixExtra(a, meta) {
    const T_ = T();
    const out = [];
    const ch = '부록 · 나의 상담 메모와 Q&A 기록장';
    const line = '<span class="rpt-write-line"></span>';
    out.push(page(meta, ch, '나의 상담 메모 — 기억해 둘 것', `
      <h2 class="rpt-h2">나의 상담 메모</h2>
      ${lead('이 분석지를 읽고 나서 가슴에 남은 문장, 상담 때 물어볼 것, 나중에 확인할 것을 직접 적어 두는 자리입니다.')}
      <div class="rpt-memo">
        <div class="rpt-memo-row"><span class="rpt-memo-t">가슴에 남은 문장</span>${line}${line}</div>
        <div class="rpt-memo-row"><span class="rpt-memo-t">상담 때 물어볼 것</span>${line}${line}</div>
        <div class="rpt-memo-row"><span class="rpt-memo-t">나중에 확인할 것</span>${line}${line}</div>
        <div class="rpt-memo-row"><span class="rpt-memo-t">오늘부터 바꿀 습관 하나</span>${line}${line}</div>
        <div class="rpt-memo-row"><span class="rpt-memo-t">세 달 뒤 나에게</span>${line}${line}</div>
      </div>
      ${box('적는 방법', '<p>짧게 한 줄씩 적어도 됩니다. 다 적지 못했으면 가장 마음에 걸리는 칸 하나만 먼저 채우세요. 세 달 뒤에 펼쳐 다시 읽어 보세요.</p>', 'gold')}
    `));

    const qs = [
      '지금 나에게 가장 필요한 것은 무엇인가요?',
      '이 분석지에서 다시 읽고 싶은 문장은 어디인가요?',
      '올해 꼭 해 보고 싶은 일 하나는 무엇인가요?',
      '내가 가장 먼저 바꿀 습관은 무엇인가요?',
      '내 편 세 사람은 누구인가요?',
    ];
    out.push(page(meta, ch, '핵심 Q&A 기록장 — 다음 해에 다시 보기', `
      <h2 class="rpt-h2">핵심 Q&A 기록장</h2>
      ${lead('다음 해 같은 날 다시 펼쳐 보려고 남기는 다섯 가지 질문입니다. 답은 한 줄이면 충분합니다.')}
      <div class="rpt-qa">
        ${qs.map((q, i) => `<div class="rpt-qa-row"><div class="rpt-qa-q"><b>Q${i + 1}.</b> ${esc(q)}</div><div class="rpt-qa-a">${line}${line}</div></div>`).join('')}
      </div>
      ${box('다음 해 같은 날 다시 보기', `<p>다시 볼 날짜: ________년 ________월 ________일</p><p>그날 이 분석지와 이 기록을 함께 펼쳐, 적어 둔 답이 지금도 맞는지 확인해 보세요. 맞으면 그것이 이 사주의 핵심입니다.</p>`, 'accent')}
    `));
    return out;
  }

  /* ────────────────────────── 고민 한 가지 — 짧은 단품 리포트 (v2.3.34) ────────────────────────── */
  /** 질문 글에서 주제를 고른다 — 재회·일·돈·애정·건강·사람 순 */
  function detectConcernTopic(text) {
    const t = String(text || '');
    if (/재회|다시\s*만나|전남친|전여친|전\s*남|전\s*여|다시\s*연락|이별|헤어|연락이\s*올|연락\s*올까/.test(t)) return 'reunion';
    if (/이직|직장|일자리|취업|직업|퇴사|회사|커리어|사업|창업|일을/.test(t)) return 'work';
    if (/돈|재물|재테크|투자|월급|수입|지출|대출|빚|사업운/.test(t)) return 'money';
    if (/연애|결혼|인연|배우자|애인|썸|고백|부부/.test(t)) return 'love';
    if (/건강|몸|병원|잠|수면|피로|아프/.test(t)) return 'health';
    if (/관계|친구|가족|사람|동료|상사|부모|자녀/.test(t)) return 'people';
    return 'comprehensive';
  }

  function buildSingleReport(analyses, options) {
    const opts = Object.assign({ topic: 'one', concern: '', brand: {} }, options || {});
    if (!Array.isArray(analyses) || !analyses.length) throw new Error('사주를 먼저 계산해 주세요.');
    const a = analyses[0];
    const brand = Object.assign({}, DEFAULT_BRAND, opts.brand || {});
    const concern = String(opts.concern || '').trim();
    const sub = detectConcernTopic(concern);
    const topic = T().TOPIC[sub] ? sub : 'comprehensive';
    const annual = !!(opts.annual || (a.r && a.r.annual));
    const meta = {
      brand, topic: 'one', subTopic: topic, a, topicKey: 'one',
      dateText: todayText(), count: 0, annual, year: a.year,
      yearGanzhi: a.seyun ? a.seyun.ganzhi : '',
      profile: normalizeProfile(opts.profile), scope: 'one', concern,
    };
    const T_ = T();
    const c = tenGodCounts(a);
    const pack = topicPack(a, topic, c, meta);
    pack.more = topicMore(a, topic, c, meta);
    const name = callName(a);
    const qText = concern || '지금 가장 마음에 걸리는 한 가지';
    const subName = T_.TOPIC[topic].name;
    const ch1 = '먼저 드리는 말씀';
    const ch2 = '원국과 타고난 기질';
    const ch3 = `질문에 대한 답 — ${subName}`;
    const ch4 = '오늘부터 할 수 있는 세 가지';
    const ch5 = '지금 흐름';
    const ch6 = '조심할 자리와 지킬 선';
    const ch7 = '맺음말';
    const months = a.months || [];
    const du = a.r.daeun.current;
    const sy = a.seyun;
    const counts = T_.ELEMENTS.map((e) => `${T_.EL[e].emoji} ${T_.EL[e].name} ${a.counts[e] || 0}`).join(' · ');

    const content = [
      page(meta, ch1, '먼저 드리는 말씀', `
        <h2 class="rpt-h2">먼저 드리는 말씀</h2>
        ${p(`${esc(name)}, 만나서 반갑습니다. ${esc(withShop(meta.brand))}입니다. 이 리포트는 질문 하나에 답하기 위해 만든 짧은 분석지입니다.`)}
        ${box('남겨 주신 질문', `<p>${esc(qText)}</p>`, 'accent')}
        ${p(`질문을 ${esc(subName)} 쪽으로 읽었습니다. 제1장에서 원국과 타고난 기질을 보고, 제2장에서 질문에 대한 결론과 근거를, 제3장에서 오늘부터 할 수 있는 세 가지를, 제4장에서 지금 대운·세운과 앞으로 석 달을 다룹니다.`)}
        ${p('사주는 정답지가 아닙니다. 같은 사주도 어떤 마음으로 어떤 선택을 하느냐에 따라 전혀 다른 길이 됩니다. 이 리포트는 그 선택 앞에서 조금 더 편안해지도록 돕는 지도입니다.')}
        ${box('이 리포트의 약속', '<p>겁을 주지 않겠습니다. 병명·수익 금액·보장하는 말은 쓰지 않았습니다. 중요한 결정은 전문가와 함께 확인하시길 권합니다.</p>', 'gold')}
      `),
      page(meta, ch2, '원국표 — 여덟 글자의 배치', `
        <h2 class="rpt-h2">원국표</h2>
        ${lead(`${esc(name)}의 태어난 해·달·날·시를 여덟 글자로 적었습니다. 시주 → 일주 → 월주 → 연주 순서로 읽습니다.`)}
        ${pillarTable(a)}
        ${calcBasisLine(a)}
        ${p('<b>일주</b>의 위 글자(일간)가 바로 나이고, 아래 글자(일지)는 마음 깊은 곳입니다. <b>월주</b>는 부모와 사회, 내가 세상에 나가 쓰는 힘입니다. <b>연주</b>는 나고 자란 환경과 집안의 결을 봅니다.')}
      `),
      page(meta, ch2, '타고난 기질과 오행', `
        <h2 class="rpt-h2">타고난 기질과 오행</h2>
        ${svgDonut(a)}
        <div class="rpt-chips">${ELEMENTS_CHIPS(a)}</div>
        ${p(`일간은 <b>${esc(a.r.dayStem)}(${esc(a.dm.name)})</b>입니다. ${esc(T_.DM[a.r.dayStem].outer)}`)}
        ${p(`속으로는 ${esc(T_.DM[a.r.dayStem].inner)}`)}
        ${p(`오행은 ${esc(counts)}입니다. 가장 많은 기운은 <b>${esc(a.strong.map((e) => T_.EL[e].name).join('·'))}</b>, ${a.missing.length ? `비어 있는 기운은 <b>${esc(a.missing.map((e) => T_.EL[e].name).join('·'))}</b>` : `가장 적은 기운은 <b>${esc(a.weak.map((e) => T_.EL[e].name).join('·'))}</b>`}입니다. 강점은 ${esc(T_.DM[a.r.dayStem].gift)}이고, 그늘은 ${esc(T_.DM[a.r.dayStem].shadow.split('.')[0])}는 점이에요.`)}
      `),
      page(meta, ch3, '결론 — 질문 한 줄 답', `
        <h2 class="rpt-h2">${esc(qText)}</h2>
        ${lead(pack.lead)}
        ${box('한 줄 답', `<p>${pack.oneLine}</p>`, 'accent')}
      `),
      page(meta, ch3, '근거 — 사주에서 답을 찾은 자리', `
        <h2 class="rpt-h2">사주에서 답을 찾은 자리</h2>
        ${pack.paras.map((x) => p(x)).join('')}
        ${(pack.more || []).map((x) => p(x)).join('')}
      `),
      page(meta, ch4, '오늘부터 할 수 있는 세 가지', `
        <h2 class="rpt-h2">오늘부터 할 수 있는 세 가지</h2>
        ${pack.actions.map((x, i) => `<h3 class="rpt-h3">${i + 1}. ${esc(x.t)}</h3>${p(esc(x.b))}`).join('')}
        ${box('세 달 뒤에 확인할 것', `<p>${esc(pack.check)}</p>`, 'gold')}
      `),
      page(meta, ch5, '지금 흐름 — 대운과 세운', `
        <h2 class="rpt-h2">지금 흐름</h2>
        <div class="rpt-chips">${du ? chip(`${du.startAge}~${du.endAge}세 ` + esc(du.ganzhi) + ' 대운') : chip('대운 문턱')}${sy ? chip((meta.annual ? `${meta.year}년 ` : '올해 ') + esc(sy.ganzhi)) : ''}${sy ? chip('겉 ' + esc(sy.tenGodStem)) : ''}${sy ? chip('속 ' + esc(sy.tenGodBranch)) : ''}</div>
        ${du ? p(`지금은 <b>${du.startAge}~${du.endAge}세 ${esc(du.ganzhi)} 대운</b>입니다. ${esc(FLOW_LINE(du))}. ${esc(T_.TEN_GOD[du.stemTenGod].one)}이 10년의 바탕에 깔려 있습니다.`) : p('지금은 큰 흐름이 바뀌는 문턱에 있습니다. 서두르지 말고 다음 계절을 준비하세요.')}
        ${sy ? p(`${meta.annual ? `${meta.year}년은` : '올해는'} <b>${esc(sy.ganzhi)}</b>년으로 겉으로 '${esc(sy.tenGodStem)}', 속으로 '${esc(sy.tenGodBranch)}'의 기운이 들어옵니다. ${esc(T_.TEN_GOD[sy.tenGodStem].one)}이 들어오는 해입니다. ${esc(T_.TEN_GOD[sy.tenGodStem].habit)}`) : ''}
        ${sy ? p(`운성은 <b>${esc(sy.stage12)}</b>입니다. ${esc(T_.STAGE[sy.stage12] || '')}`) : ''}
      `),
      page(meta, ch5, '앞으로 석 달 — 월운', `
        <h2 class="rpt-h2">앞으로 석 달</h2>
        ${lead('질문에 답할 때 가장 가까운 때 세 달을 월운으로 적었습니다. 안정 지수가 높은 달에 움직이고, 대비 지수가 높은 달에는 확인하세요.')}
        ${months.slice(0, 3).map((m) => monthCard(a, m)).join('')}
      `),
      page(meta, ch6, '조심할 자리와 지킬 선', `
        <h2 class="rpt-h2">조심할 자리와 지킬 선</h2>
        ${pack.cautions.map((x) => p(x)).join('')}
        ${h3('지금 하지 말아야 할 것')}
        ${p('큰 지출, 보증, 갑작스러운 이별과 결혼, 밤에 내리는 결정입니다. 이 네 가지는 이 사주가 흔들릴 때 가장 먼저 나오는 선택입니다. 하루만 미뤄도 절반은 달라집니다.')}
        ${box('한 줄 정리', `<p>${esc(pack.cautionLine)}</p>`, 'accent')}
      `),
      page(meta, ch7, '맺음말', `
        <h2 class="rpt-h2">맺음말</h2>
        ${p(`${esc(name)}의 질문 하나에 여기까지 답했습니다. ${esc(pillarsLine(a))}의 여덟 글자가 이 질문에 이렇게 답하고 있습니다.`)}
        ${p('사주는 사람을 가두는 틀이 아닙니다. 타고난 기질을 알고, 지금의 흐름을 알고, 오늘의 선택을 조금 더 잘하기 위한 지도입니다.')}
        ${p('이 리포트에서 마음에 남는 문장 하나를 골라 적어 두세요. 그리고 한 달 뒤에 다시 펼쳐 보세요. 그때 그 문장이 여전히 맞으면, 그것이 이 사주의 핵심입니다.')}
        ${q(`— ${esc(brandLine(meta.brand))}`)}
        ${box('이 리포트에 대하여', `<p>내담자: ${esc(nameOf(a))} · ${esc(birthLine(a))}</p><p>주제: ${esc(subName)} (고민 한 가지) · ${meta.count || '__COUNT__'}쪽 · ${meta.dateText} 제작</p><p>이 리포트의 문장은 만세력 계산값을 바탕으로 새로 쓴 것입니다. 다른 곳의 자료나 상담 기록을 옮겨 쓰지 않았습니다.</p>`, 'gold')}
      `),
    ];

    if (annual) {
      const y = a.year;
      const fix = (s) => String(s).replace(/올해는/g, `${y}년은`).replace(/올해와/g, `${y}년과`).replace(/올해/g, `${y}년`);
      for (const pg of content) {
        if (pg.title) pg.title = fix(pg.title);
        if (pg.body) pg.body = fix(pg.body);
      }
    }

    const count = content.length + 2;
    meta.count = count;
    for (const pg of content) {
      if (pg.body && pg.body.includes('__COUNT__')) pg.body = pg.body.split('__COUNT__').join(String(count));
    }
    content.forEach((pg, i) => { pg.no = i + 3; });
    const last = content[content.length - 1];
    if (last) last.body += closingHTML(brand);

    const chapters = [];
    for (const pg of content) {
      const prev = chapters[chapters.length - 1];
      if (!prev || prev.title !== pg.chapter) chapters.push({ title: pg.chapter, page: pg.no });
    }
    const pages = [coverPage(a, opts, meta), tocPage(chapters, meta), ...content];
    pages.forEach((pg, i) => { pg.no = i + 1; });
    for (const pg of pages) {
      if (pg.html) pg.html = annotateHanjaHTML(pg.html);
      if (pg.body) pg.body = annotateHanjaHTML(pg.body);
      if (pg.title) pg.title = annotateHanjaText(pg.title);
    }
    return {
      meta, pages, chapters,
      count: pages.length,
      topic: 'one', subTopic: topic,
      annual,
      analyses, partner: null,
      title: `${nameOf(a)} 고민 한 가지 리포트`,
    };
  }

  function ELEMENTS_CHIPS(a) {
    const T_ = T();
    return T_.ELEMENTS.map((e) => chip(`${T_.EL[e].emoji} ${T_.EL[e].name} ${a.counts[e] || 0}`)).join('');
  }


  /* ────────────────────────── 조립 ────────────────────────── */
  function buildReport(analyses, options) {
    const opts = Object.assign({ topic: 'comprehensive', concern: '', brand: {} }, options || {});
    if (!Array.isArray(analyses) || !analyses.length) throw new Error('사주를 먼저 계산해 주세요.');
    // 고민 한 가지 — 짧은 단품 리포트 (v2.3.34)
    if (opts.topic === 'one') return buildSingleReport(analyses, options);
    const a = analyses[0];
    const partner = analyses[1] || null;
    const brand = Object.assign({}, DEFAULT_BRAND, opts.brand || {});
    const topic = T().TOPIC[opts.topic] ? opts.topic : 'comprehensive';
    const scope = opts.scope === 'book' ? 'book' : 'basic';
    const annual = !!(opts.annual || (a.r && a.r.annual));
    const meta = {
      brand, topic, a,
      topicKey: partner ? 'couple' : topic,
      dateText: todayText(),
      count: 0,
      annual,
      year: a.year,
      yearGanzhi: a.seyun ? a.seyun.ganzhi : '',
      scope,
      profile: normalizeProfile(opts.profile),
      concern: opts.concern || '',
    };

    const content = [
      introPage(a, meta, opts),
      ...chapter1(a, meta),
      ...chapter2(a, meta),
      ...chapter3(a, meta),
      ...chapter4(a, meta),
      ...chapter5(a, meta),
      ...chapter6(a, meta),
      ...chapter7(a, meta, topic),
      ...chapter8(a, meta, partner),
      ...chapter9(a, meta),
      ...chapter10(a, meta, opts),
      ...(scope === 'book' ? [
        ...chapter11(a, meta),
        ...chapter12(a, meta),
        ...chapter13(a, meta),
        ...chapter14(a, meta),
      ] : []),
      ...appendix(a, meta),
      ...(scope === 'book' ? appendixExtra(a, meta) : []),
    ];

    // 신년운세 분석지 — 본문의 '올해'를 그 기준 연도로 풀어 쓴다
    if (annual) {
      const y = a.year;
      const fix = (s) => String(s).replace(/올해는/g, `${y}년은`).replace(/올해와/g, `${y}년과`).replace(/올해/g, `${y}년`);
      for (const pg of content) {
        if (pg.title) pg.title = fix(pg.title);
        if (pg.body) pg.body = fix(pg.body);
      }
    }

    const count = content.length + 2; // 표지 + 목차
    meta.count = count;
    // 표지·목차를 만들기 전에 본문을 먼저 쓰기 때문에, 쪽수를 뒤에 적어 넣는다
    for (const pg of content) {
      if (pg.body && pg.body.includes('__COUNT__')) pg.body = pg.body.split('__COUNT__').join(String(count));
    }
    // 마지막 안내문과 로고 — 맨 마지막 쪽 맨 아래에 (v2.3.34)
    const lastPage = content[content.length - 1];
    if (lastPage) lastPage.body += closingHTML(brand);

    content.forEach((pg, i) => { pg.no = i + 3; });

    // 목차: 장이 시작하는 쪽
    const chapters = [];
    for (const pg of content) {
      const last = chapters[chapters.length - 1];
      if (!last || last.title !== pg.chapter) chapters.push({ title: pg.chapter, page: pg.no });
    }
    // v2.3.36 — 목차의 제11장 줄에 5년 범위를 함께 적는다 (기준 연도 ~ +4년)
    const fiveCh = chapters.find((c) => c.title === '제11장 향후 5년 흐름');
    if (fiveCh) fiveCh.note = `(${a.year}~${a.year + 4}년)`;

    const pages = [coverPage(a, opts, meta), tocPage(chapters, meta), ...content];
    pages.forEach((pg, i) => { pg.no = i + 1; });
    // 한자 병기 — 표지·본문·표·박스의 모든 천간·지지 한자에 한글 독음을 함께 적는다
    for (const pg of pages) {
      if (pg.html) pg.html = annotateHanjaHTML(pg.html);
      if (pg.body) pg.body = annotateHanjaHTML(pg.body);
      if (pg.title) pg.title = annotateHanjaText(pg.title);
    }

    return {
      meta, pages, chapters,
      count: pages.length,
      topic, scope,
      annual,
      analyses, partner,
      title: annual ? `${nameOf(a)} ${a.year}년 신년운세 분석지` : `${nameOf(a)} 사주 분석지`,
    };
  }

  function introPage(a, meta, opts) {
    const T_ = T();
    const ch = '먼저 드리는 말씀';
    return page(meta, ch, '먼저 드리는 말씀', `
      <h2 class="rpt-h2">먼저 드리는 말씀</h2>
      ${p(`${esc(callName(a))}, 만나서 반갑습니다. ${esc(withShop(meta.brand))}입니다.`)}
      ${p(`이 분석지는 ${esc(nameOf(a))}의 여덟 글자를 하나하나 풀어, 성격과 재물·일·사랑·건강·사람까지 ${meta.count || '__COUNT__'}쪽에 담았습니다.`)}
      ${meta.annual ? p(`${esc(callName(a))}의 <b>${meta.year}년 ${esc(meta.yearGanzhi)} 신년운세</b>를 중심으로 쓴 분석지입니다. 제4장에서 ${meta.year}년에 서 있는 대운을, 제5장에서 ${meta.year}년 세운과 1월부터 12월까지의 월운을 다룹니다.`) : ''}
      ${p('사주를 본다고 해서 삶이 정해지는 것은 아닙니다. 같은 사주도 어떤 마음으로 어떤 선택을 하느냐에 따라 전혀 다른 길이 됩니다. 이 분석지는 그 선택 앞에서 조금 더 편안해지도록 돕는 지도입니다.')}
      ${p('읽으실 때는 두 가지만 기억해 주세요. 첫째, 마음에 걸리는 문장이 있으면 그 문장부터 천천히 읽어 보세요. 둘째, 좋은 말만 골라 믿기보다 조심할 자리도 함께 보세요. 그 둘이 같이 있을 때 이 분석지가 쓸모가 있습니다.')}
      ${opts.concern ? box('남겨 주신 고민', `<p>${esc(opts.concern)}</p><p>이 고민은 제7장에서 따로 깊이 다뤘습니다.</p>`, 'accent') : ''}
      ${p(`만세력은 태어난 해·달·날·시의 하늘과 땅 기운을 여덟 글자로 적은 것입니다. 그 글자들이 서로 돕고 누르는 관계를 읽으면, 이 사람이 어디서 힘을 얻고 어디서 막히는지 보입니다.`)}
      ${p(`다만 사주는 정답지가 아닙니다. 같은 사주를 가진 사람도 다른 삶을 삽니다. 이 분석지는 '당신은 이렇다'고 정하는 대신, '이런 결이니 이렇게 써 보시라'고 제안하는 책입니다.`)}
      ${box('이 분석지의 약속', '<p>겁을 주지 않겠습니다. 병명·수익 금액·보장하는 말은 쓰지 않았습니다. 중요한 결정은 전문가와 함께 확인하시길 권합니다.</p>', 'gold')}
    `);
  }

  function todayText() {
    try {
      const t = root.Saju.todayKST();
      return `${t.year}년 ${t.month}월 ${t.day}일`;
    } catch (e) {
      const d = new Date();
      return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
    }
  }

  /* ────────────────────────── 화면에 그리기 ────────────────────────── */
  function reportCSS(brand) {
    const b = Object.assign({}, DEFAULT_BRAND, brand || {});
    return `--rpt-point:${b.point};--rpt-cover:${b.cover};--rpt-paper:${b.paper};--rpt-ink:${b.ink};--rpt-font:${FONT_STACK[b.font] || FONT_STACK.myeongjo};`;
  }

  function renderHTML(report) {
    const meta = report.meta;
    const pages = report.pages.map((pg) => {
      if (pg.kind === 'cover') return pg.html;
      return `<section class="rpt-page" data-page="${pg.no}">
        ${pageHead(meta, pg.chapter)}
        <div class="rpt-body">${pg.body}${pg.ai ? `<div class="rpt-ai-slot" data-ai="${pg.ai}"></div>` : ''}</div>
        ${pageFoot(meta)}
      </section>`;
    }).join('\n');
    return pages;
  }

  /** 미리보기 영역에 분석지를 그린다. */
  function render(container, report) {
    if (!container) return;
    container.style.cssText += reportCSS(report.meta.brand);
    container.innerHTML = renderHTML(report);
    // 쪽 번호
    Array.from(container.querySelectorAll('.rpt-page')).forEach((el, i) => {
      const pg = el.querySelector('.rpt-pg');
      if (pg) pg.textContent = `${i + 1} / ${report.count}`;
    });
    fit(container);
  }

  /** 내용이 A4 한 쪽을 넘치면 글자를 조금 줄여 맞춘다 (인쇄에서 잘리지 않게) */
  function fit(container) {
    if (!container) return;
    const pages = Array.from(container.querySelectorAll('.rpt-page'));
    pages.forEach((pg) => {
      pg.classList.remove('tight', 'tighter');
      const body = pg.querySelector('.rpt-body');
      if (!body) return;
      // 두 단계까지 줄여 본다
      for (const cls of ['tight', 'tighter']) {
        const over = body.scrollHeight > body.clientHeight + 3;
        if (!over) break;
        pg.classList.add(cls);
      }
    });
    return overflowPages(container).length;
  }

  /** 쪽별 넘침 여부를 돌려준다 (점검용) */
  function overflowPages(container) {
    return Array.from(container.querySelectorAll('.rpt-page'))
      .map((pg, i) => {
        const body = pg.querySelector('.rpt-body');
        const over = body ? body.scrollHeight > body.clientHeight + 3 : pg.scrollHeight > pg.clientHeight + 3;
        return { no: i + 1, over };
      })
      .filter((x) => x.over);
  }

  /** 저장용 HTML 파일 한 개 — 지금 화면의 스타일을 그대로 담는다 */
  function collectCSS() {
    if (root.ReportStyle) return root.ReportStyle;
    if (typeof document === 'undefined' || !document.styleSheets) return '';
    const out = [];
    try {
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          for (const rule of Array.from(sheet.cssRules)) out.push(rule.cssText);
        } catch (e) { /* 다른 곳의 스타일은 건너뛴다 */ }
      }
    } catch (e) { /* 스타일을 읽지 못하면 기본만 */ }
    return out.join('\n');
  }

  /** 저장용 HTML 파일 한 개 */
  function exportHTML(report, brand) {
    const b = Object.assign({}, DEFAULT_BRAND, brand || report.meta.brand);
    const css = collectCSS();
    return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<title>${esc(report.title || `${nameOf(report.meta.a)} 사주 분석지`)}${b.name ? ' · ' + esc(b.name) : ''}</title>
<style>
${css}
</style>
</head>
<body class="rpt-export">
<main class="rpt-pages" style="${reportCSS(b)}">
${renderHTML(report)}
</main>
</body>
</html>`;
  }

  const Report = {
    DEFAULT_BRAND, FONT_STACK, buildReport, buildSingleReport, render, renderHTML, exportHTML, fit, overflowPages, reportCSS,
    nameOf, birthLine, pillarsLine, todayText, chapterList: (r) => r.chapters,
    monthGauge, donutParts, svgDonut, calcBasisLine,
    detectConcernTopic, greetingHTML, closingHTML, fiveYears, monthPicks, timingFor, normalizeProfile,
  };
  root.Report = Report;
  if (typeof module !== 'undefined' && module.exports) module.exports = Report;
})(typeof window !== 'undefined' ? window : globalThis);
