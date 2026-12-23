/*!
 * landing.js — 고객 접수용 랜딩페이지 만들기 (v2.2)
 * ---------------------------------------------------------------------------
 *  · 사주집 스타일 1장짜리 신청 페이지를 만든다. 대표 이미지 · 제목 · 소개 ·
 *    상품(2~3개) · 강점 · 후기 · 신청 링크 · 입금 계좌를 고칠 수 있다.
 *  · [신청] 버튼은 카카오톡 오픈채팅 / 네이버·구글 폼 / 크몽·엑스퍼트·페이앱 중
 *    고른 링크로만 보낸다. 결제 기능은 앱에 넣지 않는다.
 *  · 내보내는 파일은 바깥 CSS·JS·이미지를 쓰지 않는 HTML 한 장이다.
 *    (이미지는 data: 로, 스타일은 <style> 로 안에 들어간다)
 *  · 값은 이 브라우저(localStorage)에만 저장된다. 서버로 보내지 않는다.
 * ---------------------------------------------------------------------------
 */
(function (root) {
  'use strict';

  /*
   * 대표 이미지 5종 — 고화질 동양풍·타로 일러스트 (assets/landing/*.webp)
   *  · src: 실제 그림. 앱 화면에서는 이 주소로 바로 그리고, 내보내는 landing.html
   *    안에는 data: 로 바꿔 넣는다 (heroDataURL).
   *  · bg: 그림이 아직 안 떴을 때 깔리는 같은 분위기의 그라데이션.
   */
  const HEROES = [
    {
      id: 'peony', name: '모란 비취', dark: false, ink: '#2b1b18',
      src: 'assets/landing/peony.webp',
      bg: 'radial-gradient(130% 100% at 50% 20%, #fff7ea 0%, #f8e3d6 55%, #edd0c0 100%)',
    },
    {
      id: 'hanok', name: '아침 한옥', dark: false, ink: '#2b1b18',
      src: 'assets/landing/hanok.webp',
      bg: 'radial-gradient(130% 100% at 50% 16%, #fffaf2 0%, #fbe6dc 55%, #f3d3c6 100%)',
    },
    {
      id: 'tarot', name: '금박 타로', dark: true, ink: '#f6efff',
      src: 'assets/landing/tarot.webp',
      bg: 'radial-gradient(130% 100% at 50% 10%, #4a3060 0%, #2c2044 54%, #150f22 100%)',
    },
    {
      id: 'plum', name: '매화 서재', dark: false, ink: '#2b1b18',
      src: 'assets/landing/plum.webp',
      bg: 'radial-gradient(130% 100% at 50% 16%, #fffaf0 0%, #f7e7cf 55%, #e8d0ad 100%)',
    },
    {
      id: 'moon', name: '황금 초승달', dark: false, ink: '#2b1b18',
      src: 'assets/landing/moon.webp',
      bg: 'radial-gradient(130% 100% at 50% 12%, #f6fafe 0%, #e6eff8 55%, #d3e0ef 100%)',
    },
  ];

  /* 한 파일 미리보기(build.py)는 그림 파일을 함께 둘 수 없어, 그림을 data: 로 넣어 준다 */
  if (root.__LANDING_HERO_ASSETS__ && typeof root.__LANDING_HERO_ASSETS__ === 'object') {
    HEROES.forEach((h) => {
      const data = root.__LANDING_HERO_ASSETS__[h.id];
      if (/^data:image\//.test(data || '')) h.src = data;
    });
  }

  /* 신청 버튼이 향하는 곳 — 링크만 받고 결제·접수는 고른 서비스에서 한다 */
  const CONTACTS = [
    {
      id: 'kakao', name: '카카오톡 오픈채팅', short: '오픈채팅',
      cta: '카카오톡으로 신청하기',
      note: '오픈채팅방에서 인사 한 줄 남겨 주시면 순서대로 안내드립니다.',
      hint: '카카오톡 오픈채팅방 주소를 넣어 주세요.',
      placeholder: 'https://open.kakao.com/o/abcd1234',
      step: '오픈채팅방에 들어와 인사 한 줄을 남깁니다.',
      stepNote: '어떤 상담을 원하시는지 한 줄 적어 주시면 바로 안내드립니다.',
    },
    {
      id: 'form', name: '네이버 폼 · 구글 폼', short: '신청서',
      cta: '신청서 작성하기',
      note: '이름·생년월일·궁금한 점을 적어 주시면 확인하고 연락드립니다.',
      hint: '네이버 폼이나 구글 폼 주소를 넣어 주세요.',
      placeholder: 'https://forms.gle/abcd1234',
      step: '신청서에 이름·생년월일·궁금한 점을 적습니다.',
      stepNote: '입금자명과 연락처를 함께 적어 주세요.',
    },
    {
      id: 'pay', name: '크몽 · 네이버 엑스퍼트 · 페이앱', short: '결제',
      cta: '신청하고 결제하기',
      note: '결제가 확인되면 바로 시작합니다. 상품을 골라 주세요.',
      hint: '크몽·네이버 엑스퍼트·페이앱 상품 주소를 넣어 주세요.',
      placeholder: 'https://kmong.com/gig/123456',
      step: '상품을 고르고 결제합니다.',
      stepNote: '결제가 끝나면 주문서에 적힌 연락처로 안내드립니다.',
    },
  ];

  /*
   * 글자체 4종 — 고운바탕을 기본으로, 책 같은 명조와 깔끔한 고딕까지.
   *  · stack: 내보내는 파일의 font-family. 앞 글자체가 없으면 다음 글자체로 넘어간다.
   *  · tag: 고르는 화면에 함께 보이는 짧은 설명.
   *  · 넷 다 Google Fonts 에 있어, 내보내는 파일 <head> 에 한 번에 걸어 둔다 (FONT_LINK).
   */
  const FONTS = [
    {
      id: 'gowun', name: '고운바탕', tag: '기본 · 감성 명조',
      stack: "'Gowun Batang', 'Nanum Myeongjo', 'Noto Serif KR', 'Batang', serif",
    },
    {
      id: 'nanum', name: '나눔명조', tag: '정갈한 명조',
      stack: "'Nanum Myeongjo', 'Gowun Batang', 'Batang', serif",
    },
    {
      id: 'noto', name: '본명조', tag: '묵직한 책자',
      stack: "'Noto Serif KR', 'Gowun Batang', 'Batang', serif",
    },
    {
      id: 'gothic', name: '깔끔한 고딕', tag: '산뜻한 안내문',
      stack: "'Noto Sans KR', 'Pretendard', 'Malgun Gothic', sans-serif",
    },
  ];

  /* 내보내는 파일 <head> 에 넣는 글꼴 주소 — 네 글자체를 한 번에 받아 둔다 */
  const FONT_LINK = 'https://fonts.googleapis.com/css2?'
    + 'family=Gowun+Batang:wght@400;700'
    + '&family=Nanum+Myeongjo:wght@400;700;800'
    + '&family=Noto+Sans+KR:wght@400;500;700'
    + '&family=Noto+Serif+KR:wght@400;600;700'
    + '&display=swap';

  const MAX_PRODUCTS = 3;
  const MIN_PRODUCTS = 2;
  const MAX_NAV = 5;
  const MIN_NAV = 1;

  /*
   * 상단 메뉴바 — 체크를 켜면 바로 쓸 수 있는 기본 메뉴 3개.
   *  · 연결 주소에 #... 를 적으면 같은 페이지 안의 칸으로, https://... 를 적으면 바깥으로 간다.
   *  · 기본 메뉴에는 개인 실명·상호를 넣지 않는다.
   */
  const DEFAULT_NAV = [
    { name: '상담 상품', link: '#products' },
    { name: '강점 소개', link: '#strengths' },
    { name: '상담 신청', link: '#apply' },
  ];

  const DEFAULTS = {
    headline: '막힌 곳을 알면, 하루가 가벼워집니다',
    sub: '사주와 타로로 지금의 흐름을 짚고,\n오늘 바로 해 볼 일을 함께 찾습니다.',
    heroId: 'hanok',
    heroImg: '',
    fontId: 'gowun',
    products: [
      { name: '종합 사주 리포트', desc: '성격·재물·직업·애정·건강을 여덟 글자로 한 번에. 분석지 한 권으로 정리해 보내 드립니다.', price: 39000 },
      { name: '1:1 심층 상담', desc: '전화나 카카오톡으로 고민 하나를 끝까지 짚고 갑니다.', price: 59000 },
      { name: '궁합 리포트', desc: '두 사람의 여덟 글자를 나란히 놓고 어디서 부딪히고 어디서 맞는지 봅니다.', price: 49000 },
    ],
    strengths: [
      { title: '쉬운 말로', desc: '한자 용어는 한 번만 쓰고, 바로 생활의 말로 옮겨 드립니다.' },
      { title: '지금 할 일까지', desc: '올해 흐름을 짚은 뒤 이번 달에 해 볼 한 가지를 정해 드립니다.' },
      { title: '비밀은 지킵니다', desc: '상담 내용과 생년월일은 밖으로 나가지 않습니다.' },
    ],
    showStrengths: true,
    reviews: [
      { who: '30대 여성 · 재물운 상담', text: '돈이 새는 이유를 사람마다 다르게 짚어 주셔서 놀랐어요. 다음 달에 뭘 해야 하는지까지 정리해 주셔서 바로 해 봤습니다.' },
      { who: '40대 남성 · 이직 상담', text: '회사를 옮길 시기를 두고 고민이 많았는데, 언제 움직이면 덜 흔들리는지 차분하게 알려 주셨어요.' },
      { who: '20대 여성 · 궁합 상담', text: '좋다 나쁘다로 끝내지 않고, 서로 어디서 부딪히는지 말해 주셔서 마음이 편해졌습니다.' },
    ],
    showReviews: false,
    showNav: false,
    navItems: DEFAULT_NAV,
    contact: 'kakao',
    link: '',
    account: '',
  };

  /* ─────────────── 값 다듬기 ─────────────── */
  function brandInfo(brand) {
    const b = brand || {};
    return {
      name: String(b.name || '').trim().slice(0, 24),
      counselor: String(b.counselor || '상담사').trim().slice(0, 20) || '상담사',
      point: /^#[0-9a-fA-F]{6}$/.test(b.point || '') ? b.point : '#c9a25f',
    };
  }

  function clip(s, n) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n').trim().slice(0, n); }

  function priceOf(v) {
    const n = Number(String(v == null ? '' : v).replace(/[^0-9]/g, ''));
    return n > 0 ? n : 0;
  }

  function fmtPrice(v) {
    const n = priceOf(v);
    return n ? n.toLocaleString('ko-KR') + '원' : '가격 문의';
  }

  function heroOf(id) {
    return HEROES.find((h) => h.id === id) || HEROES[0];
  }

  function fontOf(id) {
    return FONTS.find((f) => f.id === id) || FONTS[0];
  }

  function contactOf(id) {
    return CONTACTS.find((c) => c.id === id) || CONTACTS[0];
  }

  /**
   * 상단 메뉴 연결 주소를 살핀다.
   *  · #...   → 같은 페이지 앵커 (새 창 아님)
   *  · http(s)://... → 바깥 주소 (새 창·noopener noreferrer)
   *  · 그 밖의 스킴(javascript: · data: 등)이나 빈 칸 · 공백 섞인 주소는 버린다.
   */
  function navHref(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return null;
    if (s.charAt(0) === '#') {
      return /^#[^\s"'<>]*$/.test(s) ? { href: s, blank: false } : null;
    }
    if (/^https?:\/\//i.test(s)) {
      return /\s/.test(s) ? null : { href: s, blank: true };
    }
    return null;
  }

  /** 페이지에 실제로 그릴 메뉴 — 켜져 있고, 이름·주소가 모두 쓸 수 있는 것만 (최대 5개) */
  function navList(spec) {
    const s = spec || {};
    if (s.showNav !== true) return [];
    const out = [];
    (Array.isArray(s.navItems) ? s.navItems : []).forEach((x) => {
      const name = clip(x && x.name, 20);
      const href = navHref(x && x.link);
      if (!name || !href) return;
      out.push({ name, href: href.href, blank: href.blank });
    });
    return out.slice(0, MAX_NAV);
  }

  /** 주소에 http 가 없으면 https 를 붙인다. http/https/mailto/tel 만 통과. */
  function normLink(v) {
    let s = String(v == null ? '' : v).trim();
    if (!s) return '';
    if (/^(mailto:|tel:)/i.test(s)) return s;
    if (/^\/\//.test(s)) s = 'https:' + s;
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
    return /\s/.test(s) ? '' : s;
  }

  function normalize(spec, brand) {
    const src = spec || {};
    const d = DEFAULTS;
    const fresh = !spec || typeof spec !== 'object' || Object.keys(spec).length === 0;
    const heroImg = /^data:image\//.test(src.heroImg || '') ? src.heroImg : '';
    const products = (Array.isArray(src.products) ? src.products : d.products).slice(0, MAX_PRODUCTS).map((p, i) => ({
      name: clip(p && p.name, 30) || d.products[i % d.products.length].name,
      desc: clip(p && p.desc, 90),
      price: priceOf(p && p.price),
    }));
    while (products.length < MIN_PRODUCTS) products.push(Object.assign({}, d.products[products.length % d.products.length]));
    const strengths = (Array.isArray(src.strengths) ? src.strengths : d.strengths).slice(0, 3).map((x, i) => ({
      title: clip(x && x.title, 20) || '',
      desc: clip(x && x.desc, 70) || '',
    }));
    while (strengths.length < 3) strengths.push(Object.assign({}, d.strengths[strengths.length]));
    const reviews = (Array.isArray(src.reviews) ? src.reviews : d.reviews).slice(0, 3).map((x) => ({
      who: clip(x && x.who, 26) || '',
      text: clip(x && x.text, 160) || '',
    }));
    while (reviews.length < 3) reviews.push(Object.assign({}, d.reviews[reviews.length]));
    const navItems = (Array.isArray(src.navItems) ? src.navItems : d.navItems).slice(0, MAX_NAV).map((x) => ({
      name: clip(x && x.name, 20),
      link: clip(x && x.link, 300),
    }));
    while (navItems.length < MIN_NAV) navItems.push(Object.assign({}, d.navItems[navItems.length % d.navItems.length]));
    return {
      headline: clip(src.headline, 44) || d.headline,
      sub: clip(src.sub, 130) || (fresh ? d.sub : ''),
      heroId: heroImg ? (src.heroId || d.heroId) : heroOf(src.heroId).id,
      heroImg,
      fontId: fontOf(src.fontId).id,
      products,
      strengths,
      showStrengths: src.showStrengths !== false,
      reviews,
      showReviews: src.showReviews === true,
      showNav: src.showNav === true,
      navItems,
      contact: CONTACTS.some((c) => c.id === src.contact) ? src.contact : d.contact,
      link: clip(src.link, 300),
      account: clip(src.account, 60),
      brandName: brandInfo(brand).name,
    };
  }

  /* ─────────────── 대표 이미지 계산 ─────────────── */
  function heroPlan(s, options) {
    const o = options || {};
    if (s.heroImg) {
      return {
        img: s.heroImg, preset: null, dark: true, ink: '#fdf8ef',
        style: "background-image:linear-gradient(180deg,rgba(17,12,21,.50) 0%,rgba(17,12,21,.72) 100%),url('" + s.heroImg + "');background-size:cover;background-position:center;background-repeat:no-repeat;",
      };
    }
    const p = heroOf(s.heroId);
    const img = (o.assets && o.assets[p.id]) || (o.relative === true ? p.src : '');
    if (img) {
      if (p.dark === false) {
        return {
          img, preset: p, dark: false, ink: p.ink,
          style: "background-image:radial-gradient(130% 80% at 50% 46%,rgba(255,250,244,.38) 0%,rgba(255,248,240,.18) 72%),linear-gradient(180deg,rgba(255,252,247,.26) 0%,rgba(255,248,240,.34) 50%,rgba(252,240,232,.48) 100%),url('" + img + "');background-size:cover;background-position:center;background-repeat:no-repeat;",
        };
      }
      return {
        img, preset: p, dark: true, ink: p.ink,
        style: "background-image:radial-gradient(130% 80% at 50% 46%,rgba(8,6,14,.62) 0%,rgba(8,6,14,.18) 72%),linear-gradient(180deg,rgba(10,8,16,.34) 0%,rgba(10,8,16,.46) 46%,rgba(10,8,16,.74) 100%),url('" + img + "');background-size:cover;background-position:center;background-repeat:no-repeat;",
      };
    }
    return {
      img: '', preset: p, dark: p.dark, ink: p.ink,
      style: 'background-image:' + p.bg + ';background-size:cover;background-position:center;',
    };
  }

  function luminance(hex) {
    const h = String(hex || '').replace('#', '');
    if (h.length !== 6) return 0.5;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ─────────────── 스타일 (파일 안에 그대로 들어감) ─────────────── */
  function css(accent, btnInk, stack, withNav) {
    const font = stack || FONTS[0].stack;
    const navCss = withNav ? [
      /* 상단 메뉴바 — 맨 위에 붙어 따라오고, 좁은 화면에서는 알약처럼 줄바꿈된다 */
      'html{scroll-padding-top:64px}',
      '.lp-nav{position:sticky;top:0;z-index:20;background:rgba(253,250,244,.94);border-bottom:1px solid var(--line);',
      '-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}',
      '.lp-nav-inner{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:4px 4px;padding:8px 12px}',
      '.lp-nav a{display:inline-block;padding:7px 13px;border-radius:999px;font-family:var(--font);font-size:14px;',
      'line-height:1.35;font-weight:700;color:var(--ink);text-decoration:none;letter-spacing:-.01em;',
      'border:1px solid transparent;white-space:nowrap}',
      '.lp-nav a:hover,.lp-nav a:focus-visible{background:#f3ebdc;border-color:var(--line)}',
      '@media(min-width:640px){.lp-nav-inner{gap:6px 6px;padding:10px 20px}.lp-nav a{font-size:15px;padding:8px 16px}}',
    ] : [];
    return [
      ':root{--ink:#241d24;--sub:#5f545c;--line:#e7dccd;--paper:#fdfaf4;--card:#fff;--accent:' + accent + ';--btn-ink:' + btnInk + ';--font:' + font + ';}',
      '*{box-sizing:border-box}',
      'html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}',
      ...navCss,
      'body{margin:0;background:var(--paper);color:var(--ink);line-height:1.72;',
      'font-family:var(--font);',
      'font-size:16px;word-break:keep-all;overflow-wrap:anywhere}',
      /* 고른 글자체가 제목·카드·버튼까지 그대로 이어지게 한 번 더 못박는다 */
      '.hero h1,.hero .eyebrow,.hero .lede,.btn-cta,.sec h2,.pname,.pprice,.card b,blockquote p,.steps b,.acct span,footer b{font-family:var(--font);}',
      'a{color:inherit}',
      '.wrap{width:100%;max-width:760px;margin:0 auto;padding:0 20px}',
      /* 대표 이미지 */
      '.hero{position:relative;display:flex;align-items:center;justify-content:center;text-align:center;',
      'min-height:clamp(460px,78vh,720px);padding:56px 20px 64px}',
      '.hero-in{max-width:620px;margin:0 auto}',
      '.eyebrow{margin:0 0 14px;font-size:13px;letter-spacing:.14em;opacity:.9}',
      '.hero h1{margin:0 0 16px;font-size:clamp(26px,7.2vw,42px);line-height:1.34;font-weight:800;letter-spacing:-.02em}',
      '.lede{margin:0 0 26px;font-size:clamp(15px,3.9vw,18px);line-height:1.78;white-space:pre-line;opacity:.94}',
      '.btn-cta{display:inline-block;min-height:56px;padding:16px 30px;border-radius:999px;',
      'background:var(--accent);color:var(--btn-ink);font-weight:800;font-size:17px;text-decoration:none;',
      'box-shadow:0 10px 24px rgba(0,0,0,.18)}',
      '.btn-cta:hover{filter:brightness(1.04)}',
      '.cta-note{margin:14px 0 0;font-size:13px;line-height:1.6;opacity:.82}',
      /* 본문 공통 */
      '.sec{padding:52px 0}',
      '.sec.alt{background:#f7f1e6}',
      '.sec h2{margin:0 0 18px;font-size:clamp(20px,5vw,26px);line-height:1.4;font-weight:800;letter-spacing:-.01em}',
      '.sec h2 small{display:block;margin-top:6px;font-size:13px;font-weight:600;color:var(--sub);letter-spacing:0}',
      /* 상품 */
      '.plist{list-style:none;margin:0;padding:0;display:grid;gap:12px}',
      '.pcard{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px 18px 16px;',
      'box-shadow:0 2px 10px rgba(58,40,20,.04)}',
      '.pname{font-size:17px;font-weight:800;margin-bottom:6px}',
      '.pdesc{margin:0 0 14px;font-size:14.5px;line-height:1.7;color:var(--sub)}',
      '.prow{display:flex;align-items:center;justify-content:space-between;gap:12px;',
      'border-top:1px dashed var(--line);padding-top:12px}',
      '.pprice{font-size:18px;font-weight:800;letter-spacing:-.01em}',
      '.plink{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 18px;',
      'border-radius:999px;background:var(--accent);color:var(--btn-ink);font-size:14.5px;font-weight:800;text-decoration:none}',
      /* 강점 */
      '.grid3{display:grid;gap:12px}',
      '.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 16px 14px}',
      '.card b{display:block;font-size:16px;margin-bottom:6px}',
      '.card p{margin:0;font-size:14.5px;line-height:1.72;color:var(--sub)}',
      /* 후기 */
      '.quotes{display:grid;gap:12px}',
      'blockquote{margin:0;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px}',
      'blockquote p{margin:0 0 8px;font-size:14.5px;line-height:1.78}',
      'blockquote cite{font-style:normal;font-size:12.5px;color:var(--sub);letter-spacing:.02em}',
      /* 신청 순서 */
      '.steps{list-style:none;margin:0;padding:0;counter-reset:st;display:grid;gap:14px}',
      '.steps li{position:relative;padding-left:44px;counter-increment:st}',
      '.steps li::before{content:counter(st);position:absolute;left:0;top:0;width:30px;height:30px;border-radius:50%;',
      'background:var(--accent);color:var(--btn-ink);font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center}',
      '.steps b{display:block;font-size:15.5px;margin-bottom:2px}',
      '.steps p{margin:0;font-size:14px;line-height:1.7;color:var(--sub)}',
      '.acct{margin-top:18px;background:#fff;border:1px dashed var(--accent);border-radius:14px;padding:14px 16px;font-size:14.5px}',
      '.acct b{display:block;font-size:12.5px;letter-spacing:.06em;color:var(--sub);margin-bottom:4px}',
      '.acct span{font-weight:800;letter-spacing:.01em}',
      /* 마지막 신청 */
      '.end{text-align:center;background:#f7f1e6}',
      '.end p{margin:0 0 22px;color:var(--sub);font-size:15px;line-height:1.75}',
      '.end .btn-cta{margin-top:2px}',
      /* 아래 */
      'footer{padding:26px 0 40px;border-top:1px solid var(--line);background:#fff}',
      'footer .wrap{text-align:center}',
      'footer p{margin:0;font-size:13px;line-height:1.9;color:var(--sub)}',
      'footer b{color:var(--ink);font-size:14px}',
      'footer .mini{font-size:11.5px;opacity:.8;margin-top:6px}',
      '@media(min-width:640px){',
      'body{font-size:17px}',
      '.hero{padding:80px 24px}',
      '.grid3{grid-template-columns:repeat(3,1fr)}',
      '.plist,.quotes{gap:14px}',
      '.sec{padding:64px 0}',
      '}',
    ].join('\n');
  }

  /* ─────────────── 랜딩페이지 HTML 만들기 ─────────────── */
  function buildHTML(spec, brand, opts) {
    const s = normalize(spec, brand);
    const b = brandInfo(brand);
    const plan = heroPlan(s, opts);
    const c = contactOf(s.contact);
    const link = normLink(s.link);
    const href = link || '#apply';
    const accent = b.point;
    const btnInk = luminance(accent) > 0.62 ? '#241d24' : '#ffffff';
    const font = fontOf(s.fontId);
    const o = opts || {};
    const title = ((b.name ? b.name + ' · ' : '') + s.headline).slice(0, 70);
    // '상담사'는 닉네임을 정하지 않은 기본값 — 이름 뒤 조사가 어색해지지 않게 나눈다
    const who = b.counselor === '상담사' ? '상담사가' : esc(b.counselor) + ' 님이';
    const navItems = navList(s);
    const navHTML = navItems.length ? (
      '<header class="lp-nav"><nav class="wrap lp-nav-inner" aria-label="페이지 메뉴">'
      + navItems.map((n) => '<a href="' + esc(n.href) + '"'
        + (n.blank ? ' target="_blank" rel="noopener noreferrer"' : '')
        + '>' + esc(n.name) + '</a>').join('')
      + '</nav></header>'
    ) : '';

    const productHTML = s.products.map((p) => [
      '<li class="pcard">',
      '<div class="pname">' + esc(p.name) + '</div>',
      p.desc ? '<p class="pdesc">' + esc(p.desc) + '</p>' : '',
      '<div class="prow"><span class="pprice">' + esc(fmtPrice(p.price)) + '</span>',
      '<a class="plink" href="' + esc(href) + '" target="_blank" rel="noopener">신청</a></div>',
      '</li>',
    ].join('')).join('\n');

    const strengthHTML = s.strengths.filter((x) => x.title || x.desc).map((x) => [
      '<div class="card"><b>' + esc(x.title) + '</b>',
      x.desc ? '<p>' + esc(x.desc) + '</p>' : '',
      '</div>',
    ].join('')).join('\n');

    const reviewHTML = s.reviews.filter((x) => x.text).map((x) => [
      '<blockquote><p>' + esc(x.text) + '</p>',
      x.who ? '<cite>' + esc(x.who) + '</cite>' : '',
      '</blockquote>',
    ].join('')).join('\n');

    const sections = [];
    sections.push('<section class="sec" id="products"><div class="wrap">'
      + '<h2>상담 안내</h2>'
      + '<ul class="plist">\n' + productHTML + '\n</ul>'
      + '</div></section>');

    if (s.showStrengths && strengthHTML) {
      sections.push('<section class="sec alt" id="strengths"><div class="wrap">'
        + '<h2>이렇게 봐 드립니다</h2>'
        + '<div class="grid3">\n' + strengthHTML + '\n</div>'
        + '</div></section>');
    }
    if (s.showReviews && reviewHTML) {
      sections.push('<section class="sec" id="reviews"><div class="wrap">'
        + '<h2>상담 후기</h2>'
        + '<div class="quotes">\n' + reviewHTML + '\n</div>'
        + '</div></section>');
    }

    sections.push('<section class="sec alt" id="apply"><div class="wrap">'
      + '<h2>신청은 이렇게</h2>'
      + '<ol class="steps">'
      + '<li><b>' + esc(c.step) + '</b><p>' + esc(c.stepNote || c.note) + '</p></li>'
      + '<li><b>이름과 생년월일을 알려 주시면 확인합니다.</b><p>입금이나 결제가 확인되면 순서를 안내드립니다.</p></li>'
      + '<li><b>분석지를 받습니다.</b><p>PDF로 정리해 카카오톡이나 메일로 보내 드립니다.</p></li>'
      + '</ol>'
      + (s.account ? '<div class="acct"><b>입금 계좌</b><span>' + esc(s.account) + '</span></div>' : '')
      + '</div></section>');

    sections.push('<section class="sec end"><div class="wrap">'
      + '<h2>궁금한 건 편하게 물어보세요</h2>'
      + '<p>' + who + ' 직접 봅니다. 한 번에 몰아서 하지 않고, 물어보실 때마다 차근차근 답해 드립니다.</p>'
      + '<a class="btn-cta" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(c.cta) + '</a>'
      + '</div></section>');

    const out = [
      '<!DOCTYPE html>',
      '<html lang="ko">',
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<title>' + esc(title) + '</title>',
      '<meta name="description" content="' + esc((s.sub || (b.name ? b.name + ' 사주·타로 상담' : '사주·타로 상담')).replace(/\n/g, ' ')) + '">',
      '<meta name="theme-color" content="#fdfaf4">',
      /* 고른 글자체를 받아 오는 주소 — 인터넷이 없으면 아래 대체 글자체로 보인다 */
      '<link rel="preconnect" href="https://fonts.googleapis.com">',
      '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
      '<link rel="stylesheet" href="' + FONT_LINK + '">',
      '<style>\n' + css(accent, btnInk, font.stack, !!navHTML) + '\n</style>',
      '</head>',
      '<body>',
    ];
    if (navHTML) out.push(navHTML);
    out.push(
      '<header class="hero" style="' + plan.style + 'color:' + plan.ink + '">',
      '<div class="hero-in">',
      b.name ? '<p class="eyebrow">' + esc(b.name) + '</p>' : '',
      '<h1>' + esc(s.headline) + '</h1>',
      (s.sub ? '<p class="lede">' + esc(s.sub) + '</p>' : ''),
      '<a class="btn-cta" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(c.cta) + '</a>',
      '<p class="cta-note">' + esc(c.note) + '</p>',
      '</div>',
      '</header>',
      '<main>',
      sections.join('\n'),
      '</main>',
      '<footer><div class="wrap">',
      '<p>' + [esc(b.name), esc(b.counselor)].filter(Boolean).join(' · ') + '</p>',
      '<p>' + esc(c.name) + '로 신청받습니다.</p>',
      link ? '<p class="mini">' + esc(link.replace(/^https?:\/\//i, '')) + '</p>' : '',
      '<p class="mini">' + (b.name ? esc(b.name) + ' — ' : '') + '사주 · 타로 상담</p>',
      '</div></footer>',
      '</body>',
      '</html>',
    );
    return out.join('\n');
  }

  /* ─────────────── 미리보기용 요약 ─────────────── */
  function summary(spec, brand) {
    const s = normalize(spec, brand);
    const c = contactOf(s.contact);
    return {
      headline: s.headline,
      products: s.products.length,
      contact: c.name,
      cta: c.cta,
      link: normLink(s.link),
      hasLink: !!normLink(s.link),
      hero: s.heroImg ? '내 사진' : heroOf(s.heroId).name,
      font: fontOf(s.fontId).name,
      showNav: s.showNav === true,
      nav: navList(s).length,
    };
  }

  /**
   * 고른 이미지 파일을 대표 이미지로 쓸 수 있게 줄여 dataURL 로 만든다.
   * (폰 사진 원본은 localStorage 에도 저장 파일에도 너무 크다)
   */
  function readImage(file) {
    return new Promise((resolve, reject) => {
      if (!file) { reject(new Error('이미지를 고르지 않았어요.')); return; }
      if (!/^image\//.test(file.type || '')) { reject(new Error('이미지 파일만 쓸 수 있어요. (JPG·PNG)')); return; }
      if (file.size > 15 * 1024 * 1024) { reject(new Error('이미지가 너무 커요. 15MB 이하로 골라 주세요.')); return; }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 1280, maxH = 900;
          let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          const scale = Math.min(1, maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          const data = cv.toDataURL('image/jpeg', 0.76);
          URL.revokeObjectURL(url);
          resolve(data);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했어요. 다른 파일로 해 보세요.')); };
      img.src = url;
    });
  }

  /**
   * 고른 그림을 내려받을 파일에 넣을 수 있게 data: 주소로 바꾼다.
   * (한 번 바꾼 것은 기억해 두고 다시 읽지 않는다 — 미리보기·내보내기·새 창에서 같이 씀)
   */
  const assetCache = {};

  function heroDataURL(id) {
    const p = heroOf(id);
    const src = p && p.src;
    if (!src) return Promise.resolve('');
    if (/^data:image\//.test(src)) return Promise.resolve(src);
    if (assetCache[src]) return Promise.resolve(assetCache[src]);
    if (typeof fetch !== 'function' || typeof FileReader !== 'function') return Promise.resolve('');
    return fetch(src, { cache: 'force-cache' })
      .then((r) => {
        if (!r || !r.ok) throw new Error('그림을 불러오지 못했어요.');
        return r.blob();
      })
      .then((blob) => new Promise((resolve, reject) => {
        /* 서버가 webp 를 octet-stream 으로 보내 주는 곳도 있어, 그림 종류는 주소로 정한다 */
        const mime = /^image\//.test(blob.type || '') ? blob.type : (/\.webp$/i.test(src) ? 'image/webp' : 'image/jpeg');
        const fr = new FileReader();
        fr.onload = () => {
          const s = String(fr.result || '');
          const at = s.indexOf('base64,');
          resolve(at > 0 ? 'data:' + mime + ';base64,' + s.slice(at + 7) : '');
        };
        fr.onerror = () => reject(new Error('그림을 파일로 바꾸지 못했어요.'));
        fr.readAsDataURL(blob);
      }))
      .then((data) => {
        if (!/^data:image\//.test(data)) throw new Error('그림 형식을 읽지 못했어요.');
        assetCache[src] = data;
        return data;
      });
  }

  const Landing = {
    HEROES, CONTACTS, FONTS, FONT_LINK, DEFAULTS, MAX_PRODUCTS, MIN_PRODUCTS, MAX_NAV, MIN_NAV, DEFAULT_NAV,
    normalize, heroOf, heroPlan, fontOf, contactOf, normLink, navHref, navList, fmtPrice, priceOf, buildHTML, summary, readImage, luminance, heroDataURL,
  };
  root.Landing = Landing;
  if (typeof module !== 'undefined' && module.exports) module.exports = Landing;
})(typeof window !== 'undefined' ? window : globalThis);
