/*!
 * saju.js — 사주(四柱) 만세력 계산 엔진  v1.0
 * ---------------------------------------------------------------------------
 * 서버 없이 브라우저에서 도는 사주 계산기입니다.
 *  · 양력 ↔ 음력 변환 (1900~2099)
 *  · 24절기(태양 황경) 계산으로 연주·월주 정하기 — 입춘·절입 기준
 *  · 일주·시주, 십성, 12운성, 지장간, 오행 개수
 *  · 대운(10년)·세운(해)·월운(달), 신살, 공망, 원국 안의 합·충
 *  · 두 사람 궁합(일간·일지·띠·오행 보완)
 *
 * 계산 기준은 국내 만세력 프로그램과 같은 방식입니다.
 *   - 절입 시각은 태양의 겉보기 황경(視黃經)을 뉴턴법으로 풀어 구합니다.
 *   - 월주는 입춘(황경 315°)부터 30°씩 끊어 정합니다.
 *   - 일주는 1992-10-24(癸酉)를 기준점으로 60갑자를 셉니다.
 *   - 한국 표준시(KST, UTC+9)로 계산합니다. 1960·1987·1988년 서머타임을 반영합니다.
 *
 * 음력 월 정보 표는 공개된 만세력 자료를 따랐습니다.
 * (달력 표·계산 기준 참고: ssaju.mjs, Copyright (c) 2026 Jin, MIT License)
 * 이 파일 자체의 저작권은 상품 구매자에게 함께 넘어갑니다. 자유롭게 고쳐 쓰세요.
 * ---------------------------------------------------------------------------
 */
(function (root) {
  'use strict';

  /* ────────────────────────── 기본 글자표 ────────────────────────── */
  const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const STEMS_KO = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
  const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  const BRANCHES_KO = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
  const ANIMALS = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];
  const ELEMENTS = ['목', '화', '토', '금', '수'];

  const STEM_ELEMENT = { 甲: '목', 乙: '목', 丙: '화', 丁: '화', 戊: '토', 己: '토', 庚: '금', 辛: '금', 壬: '수', 癸: '수' };
  const BRANCH_ELEMENT = { 子: '수', 丑: '토', 寅: '목', 卯: '목', 辰: '토', 巳: '화', 午: '화', 未: '토', 申: '금', 酉: '금', 戌: '토', 亥: '수' };
  const STEM_YY = { 甲: '양', 乙: '음', 丙: '양', 丁: '음', 戊: '양', 己: '음', 庚: '양', 辛: '음', 壬: '양', 癸: '음' };
  const BRANCH_YY = { 子: '양', 丑: '음', 寅: '양', 卯: '음', 辰: '양', 巳: '음', 午: '양', 未: '음', 申: '양', 酉: '음', 戌: '양', 亥: '음' };

  // 지장간(地藏干) — 여기·중기·정기
  const HIDDEN = {
    子: { 여기: null, 중기: null, 정기: '癸' },
    丑: { 여기: '癸', 중기: '辛', 정기: '己' },
    寅: { 여기: '戊', 중기: '丙', 정기: '甲' },
    卯: { 여기: null, 중기: null, 정기: '乙' },
    辰: { 여기: '乙', 중기: '癸', 정기: '戊' },
    巳: { 여기: '戊', 중기: '庚', 정기: '丙' },
    午: { 여기: null, 중기: '己', 정기: '丁' },
    未: { 여기: '丁', 중기: '乙', 정기: '己' },
    申: { 여기: '戊', 중기: '壬', 정기: '庚' },
    酉: { 여기: null, 중기: null, 정기: '辛' },
    戌: { 여기: '辛', 중기: '丁', 정기: '戊' },
    亥: { 여기: null, 중기: '甲', 정기: '壬' },
  };

  // 12운성
  const STAGES12 = ['장생', '목욕', '관대', '건록', '제왕', '쇠', '병', '사', '묘', '절', '태', '양'];
  const POSHWA_START = { 甲: '亥', 乙: '午', 丙: '寅', 丁: '酉', 戊: '寅', 己: '酉', 庚: '巳', 辛: '子', 壬: '申', 癸: '卯' };
  // 지장간 정기 기준 12신살
  const SAL12 = ['화개살', '겁살', '재살', '천살', '지살', '년살', '월살', '망신살', '장성살', '반안살', '역마살', '육해살'];
  const SAL12_GROUPS = [
    { branches: ['申', '子', '辰'], start: '辰' },
    { branches: ['寅', '午', '戌'], start: '戌' },
    { branches: ['亥', '卯', '未'], start: '未' },
    { branches: ['巳', '酉', '丑'], start: '丑' },
  ];
  const CHEONEUL = { 甲: ['丑', '未'], 戊: ['丑', '未'], 庚: ['丑', '未'], 乙: ['子', '申'], 己: ['子', '申'], 丙: ['亥', '酉'], 丁: ['亥', '酉'], 壬: ['卯', '巳'], 癸: ['卯', '巳'], 辛: ['寅', '午'] };
  const YANGIN = { 甲: '卯', 乙: '寅', 丙: '午', 丁: '巳', 戊: '午', 己: '巳', 庚: '酉', 辛: '申', 壬: '子', 癸: '亥' };
  const DOHWA = { 寅: '卯', 午: '卯', 戌: '卯', 申: '酉', 子: '酉', 辰: '酉', 巳: '午', 酉: '午', 丑: '午', 亥: '子', 卯: '子', 未: '子' };
  const YEOKMA = { 寅: '申', 申: '寅', 巳: '亥', 亥: '巳', 子: '午', 午: '子', 卯: '酉', 酉: '卯', 辰: '戌', 戌: '辰', 丑: '未', 未: '丑' };

  const PAIRS_HAP = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];
  const PAIRS_CHUNG = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
  const PAIRS_HYEONG = [['子', '卯'], ['寅', '巳'], ['巳', '申'], ['申', '寅'], ['丑', '戌'], ['戌', '未'], ['未', '丑']];
  const PAIRS_PA = [['子', '酉'], ['丑', '辰'], ['寅', '亥'], ['卯', '午'], ['巳', '申'], ['未', '戌']];
  const PAIRS_HAE = [['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌']];
  const PAIRS_WONJIN = [['子', '未'], ['丑', '午'], ['寅', '酉'], ['卯', '申'], ['辰', '亥'], ['巳', '戌']];
  const TRIPLES = [
    { branches: ['申', '子', '辰'], name: '수국' },
    { branches: ['寅', '午', '戌'], name: '화국' },
    { branches: ['巳', '酉', '丑'], name: '금국' },
    { branches: ['亥', '卯', '未'], name: '목국' },
  ];
  const STEM_HAP_PAIRS = [['甲', '己'], ['乙', '庚'], ['丙', '辛'], ['丁', '壬'], ['戊', '癸']];
  // 천간충은 네 쌍뿐이다 — 甲庚·乙辛·丙壬·丁癸 (戊·己는 충이 없다)
  const STEM_CHUNG_PAIRS = [['甲', '庚'], ['乙', '辛'], ['丙', '壬'], ['丁', '癸']];

  /* ────────────────────────── 도구 함수 ────────────────────────── */
  const mod = (n, m) => ((n % m) + m) % m;
  const RAD = Math.PI / 180;
  const MS_DAY = 86400000;
  const pad2 = (n) => String(n).padStart(2, '0');

  // 한국 표준시 → UTC 밀리초 (서머타임 반영)
  const KST_DST = [
    { start: [1960, 5, 1, 0, 0], end: [1960, 9, 13, 0, 0] }, // 1960년 서머타임
    { start: [1987, 5, 10, 2, 0], end: [1987, 10, 11, 3, 0] },
    { start: [1988, 5, 8, 2, 0], end: [1988, 10, 9, 3, 0] },
  ];
  function stamp(y, m, d, hh, mm) { return Date.UTC(y, m - 1, d, hh, mm); }
  function kstOffsetMinutes(y, m, d, hh, mm) {
    const t = Date.UTC(y, m - 1, d, hh, mm);
    for (const r of KST_DST) {
      if (t >= stamp(...r.start) && t < stamp(...r.end)) return 600; // 60분 앞당김
    }
    return 540;
  }
  // KST 벽시계 → UTC 밀리초
  function kstToUtc(y, m, d, hh, mm) {
    return Date.UTC(y, m - 1, d, hh, mm) - kstOffsetMinutes(y, m, d, hh, mm) * 60000;
  }
  // UTC 밀리초 → KST 벽시계
  function utcToKst(ms) {
    const d = new Date(ms + 9 * 3600000);
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  }
  /** 지금(한국 시각) — {year, month, day} */
  function todayKST(now) {
    const t = utcToKst(now == null ? Date.now() : new Date(now).getTime());
    return { year: t.year, month: t.month, day: t.day };
  }

  /* ────────────────────────── 계산 기준 옵션 (v2.3.33) ────────────────────────── */
  // 자시 기준 — yaja: 야자시·조자시(기본, 23:00~00:59는 그 날 일주 그대로) / jung: 정자시(23:30부터 다음 날 일주)
  // 시간 보정 — offsetMin 은 출생 시각(KST)에 더하는 분(음수 = 그만큼 뺀다).
  //   0 = 보정 안 함(기본), -30 = 대한민국 공통(동경 127.5°), 나머지는 도시의 경도(동경 135°와의 차이 × 4분)로 뺀 분.
  const JASI_MODES = [
    { key: 'yaja', label: '야자시·조자시 (기본)', short: '야자시·조자시' },
    { key: 'jung', label: '정자시 (23:30~ 다음날)', short: '정자시' },
  ];
  const TIME_ADJUST_GROUP = '지역별로 더 정밀하게 (다른 만세력과 2~3분 다를 수 있어요)';
  const TIME_ADJUST = [
    { key: 'none', label: '보정 안 함 (KST 그대로 · 기본)', short: '보정 안 함', offsetMin: 0 },
    { key: 'kr30', label: '대한민국 공통 (-30분)', short: '대한민국 공통', offsetMin: -30 },
    { key: 'seoul', label: '서울 (-32분)', short: '서울', offsetMin: -32 },
    { key: 'incheon', label: '인천 (-33분)', short: '인천', offsetMin: -33 },
    { key: 'suwon', label: '수원·경기 (-32분)', short: '수원·경기', offsetMin: -32 },
    { key: 'chuncheon', label: '춘천 (-31분)', short: '춘천', offsetMin: -31 },
    { key: 'gangneung', label: '강릉 (-24분)', short: '강릉', offsetMin: -24 },
    { key: 'wonju', label: '원주(강원) (-28분)', short: '원주(강원)', offsetMin: -28 },
    { key: 'daejeon', label: '대전 (-30분)', short: '대전', offsetMin: -30 },
    { key: 'cheongju', label: '청주 (-30분)', short: '청주', offsetMin: -30 },
    { key: 'cheonan', label: '천안(충남) (-31분)', short: '천안(충남)', offsetMin: -31 },
    { key: 'jeonju', label: '전주 (-31분)', short: '전주', offsetMin: -31 },
    { key: 'gwangju', label: '광주 (-32분)', short: '광주', offsetMin: -32 },
    { key: 'mokpo', label: '목포 (-34분)', short: '목포', offsetMin: -34 },
    { key: 'yeosu', label: '여수 (-29분)', short: '여수', offsetMin: -29 },
    { key: 'suncheon', label: '순천(전남) (-30분)', short: '순천(전남)', offsetMin: -30 },
    { key: 'daegu', label: '대구 (-26분)', short: '대구', offsetMin: -26 },
    { key: 'andong', label: '안동 (-25분)', short: '안동', offsetMin: -25 },
    { key: 'pohang', label: '포항 (-23분)', short: '포항', offsetMin: -23 },
    { key: 'ulsan', label: '울산 (-23분)', short: '울산', offsetMin: -23 },
    { key: 'busan', label: '부산 (-24분)', short: '부산', offsetMin: -24 },
    { key: 'changwon', label: '창원 (-25분)', short: '창원', offsetMin: -25 },
    { key: 'jeju', label: '제주 (-34분)', short: '제주', offsetMin: -34 },
  ];
  const DEFAULT_CALC = { jasiMode: 'yaja', timeAdjust: 'none' };
  function timeAdjustInfo(key) {
    return TIME_ADJUST.find((x) => x.key === key) || TIME_ADJUST[0];
  }
  /** 자시 기준·시간 보정 값을 안전한 기본값과 함께 돌려준다 (저장값이 없거나 모르는 값이면 기본값) */
  function normalizeCalcOptions(opt) {
    const o = opt || {};
    return {
      jasiMode: o.jasiMode === 'jung' ? 'jung' : 'yaja',
      timeAdjust: TIME_ADJUST.some((x) => x.key === o.timeAdjust) ? o.timeAdjust : 'none',
    };
  }
  /** 리포트·명식표 아래에 작게 적는 한 줄 — 계산 기준: 야자시·조자시 · 부산(-24분 보정) · 서머타임 자동 반영 */
  function calcBasisText(src) {
    const c = (src && src.r && src.r.calc) ? src.r.calc : (src && src.calc) ? src.calc : Object.assign({}, normalizeCalcOptions(src || {}), { applied: undefined });
    const jasi = c.jasiMode === 'jung' ? '정자시' : '야자시·조자시';
    const key = c.timeAdjust || 'none';
    let adj = '보정 안 함(KST 그대로)';
    if (key !== 'none') {
      const info = timeAdjustInfo(key);
      adj = key === 'kr30' ? '대한민국 공통(-30분 보정)' : `${info.short}(${info.offsetMin}분 보정)`;
    }
    let text = `계산 기준: ${jasi} · ${adj} · 서머타임 자동 반영`;
    if (key !== 'none' && c.applied === false) {
      text += c.hourUnknown ? ' · 시간 모름은 보정 미적용' : (c.timeMode === 'sijin' ? ' · 시진 선택은 보정 미적용' : '');
    }
    return text;
  }

  /* ────────────────────────── 음력 ↔ 양력 ────────────────────────── */
  // 1900~2100 음력 월 정보(비트): 윤달·월 크기
  const LUNAR_INFO = [
    19416, 19168, 42352, 21717, 53856, 55632, 91476, 22176, 39632, 21970, 19168, 42422,
    42192, 53840, 119381, 46400, 54944, 44450, 38320, 84343, 18800, 42160, 46261, 27216,
    27968, 109396, 11104, 38256, 21234, 18800, 25958, 54432, 59984, 28309, 23248, 11104,
    100067, 37600, 116951, 51536, 54432, 120998, 46416, 22176, 107956, 9680, 37584, 53938,
    43344, 46423, 27808, 46416, 86869, 19872, 42416, 83315, 21168, 43432, 59728, 27296,
    44710, 43856, 19296, 43748, 42352, 21088, 62051, 55632, 23383, 22176, 38608, 19925,
    19152, 42192, 54484, 53840, 54616, 46400, 46752, 103846, 38320, 18864, 43380, 42160,
    45690, 27216, 27968, 44870, 43872, 38256, 19189, 18800, 25776, 29859, 59984, 27480,
    21952, 43872, 38613, 37600, 51552, 55636, 54432, 55888, 30034, 22176, 43959, 9680,
    37584, 51893, 43344, 46240, 47780, 44368, 21977, 19360, 42416, 86390, 21168, 43312,
    31060, 27296, 44368, 23378, 19296, 42726, 42208, 53856, 60005, 54576, 23200, 30371,
    38608, 19195, 19152, 42192, 118966, 53840, 54560, 56645, 46496, 22224, 21938, 18864,
    42359, 42160, 43600, 111189, 27936, 44448, 84835, 37744, 18936, 18800, 25776, 92326,
    59984, 27424, 108228, 43744, 41696, 53987, 51552, 54615, 54432, 55888, 23893, 22176,
    42704, 21972, 21200, 43448, 43344, 46240, 46758, 44368, 21920, 43940, 42416, 21168,
    45683, 26928, 29495, 27296, 44368, 84821, 19296, 42352, 21732, 53600, 59752, 54560,
    55968, 92838, 22224, 19168, 43476, 41680, 53584, 62034, 54560,
  ];

  function leapMonth(y) { return LUNAR_INFO[y - 1900] & 0xf; }
  function leapDays(y) { return leapMonth(y) ? (LUNAR_INFO[y - 1900] & 0x10000 ? 30 : 29) : 0; }
  function monthDays(y, m) { return LUNAR_INFO[y - 1900] & (0x10000 >> m) ? 30 : 29; }
  function lunarYearDays(y) {
    let sum = 348;
    for (let i = 0x8000; i > 0x8; i >>= 1) sum += LUNAR_INFO[y - 1900] & i ? 1 : 0;
    return sum + leapDays(y);
  }
  function validDate(y, m, d) {
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() + 1 === m && t.getUTCDate() === d;
  }
  /** 그 음력 해의 달 목록(윤달 포함, 순서대로) */
  function lunarMonths(y) {
    const leap = leapMonth(y);
    const out = [];
    for (let m = 1; m <= 12; m++) {
      out.push({ month: m, leap: false, days: monthDays(y, m) });
      if (leap === m) out.push({ month: m, leap: true, days: leapDays(y) });
    }
    return out;
  }

  /** 양력 → 음력. isLeapMonth 로 윤달인지 알려 준다. */
  function solarToLunar(y, m, d) {
    if (y < 1900 || y > 2099) throw new Error('음력 변환은 1900년부터 2099년까지만 됩니다');
    if (!validDate(y, m, d)) throw new Error('없는 날짜입니다');
    const base = Date.UTC(1900, 0, 31);
    const startMs = Date.UTC(y, m - 1, d);
    if (startMs < base) throw new Error('음력 변환은 1900년 1월 31일부터 됩니다');
    let offset = Math.floor((Date.UTC(y, m - 1, d) - base) / MS_DAY);
    let ly = 1900;
    while (ly < 2099) {
      const n = lunarYearDays(ly);
      if (offset < n) break;
      offset -= n;
      ly++;
    }
    for (const mm of lunarMonths(ly)) {
      if (offset < mm.days) return { year: ly, month: mm.month, day: offset + 1, isLeapMonth: mm.leap };
      offset -= mm.days;
    }
    // 해를 넘긴 마지막 하루 보정
    return { year: ly + 1, month: 1, day: offset + 1, isLeapMonth: false };
  }

  /** 음력 → 양력. */
  function lunarToSolar(y, m, d, isLeap) {
    if (y < 1900 || y > 2099) throw new Error('음력 변환은 1900년부터 2099년까지만 됩니다');
    if (!Number.isInteger(m) || m < 1 || m > 12) throw new Error('음력 달은 1~12입니다');
    if (!Number.isInteger(d) || d < 1 || d > 30) throw new Error('음력 날은 1~30입니다');
    const months = lunarMonths(y);
    const target = months.find((x) => x.month === m && x.leap === !!isLeap);
    const leap = leapMonth(y);
    if (!target) throw new Error(isLeap ? `${y}년 윤${m}월은 없습니다 (이 해 윤달: ${leap ? leap + '월' : '없음'})` : `${y}년 ${m}월을 찾지 못했습니다`);
    if (d > target.days) throw new Error(`${y}년 ${isLeap ? '윤' : ''}${m}월은 ${target.days}일까지입니다`);
    let offset = 0;
    for (let i = 1900; i < y; i++) offset += lunarYearDays(i);
    for (const x of months) {
      if (x === target) break;
      offset += x.days;
    }
    offset += d - 1;
    const t = new Date(Date.UTC(1900, 0, 31) + offset * MS_DAY);
    return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
  }

  /* ────────────────────────── 24절기 ────────────────────────── */
  // 월주를 끊는 12절(節)의 태양 황경. 315°=입춘, 285°=소한
  const TERM_LONGITUDES = [315, 345, 15, 45, 75, 105, 135, 165, 195, 225, 255, 285];
  const TERM_NAMES = { 315: '입춘', 345: '경칩', 15: '청명', 45: '입하', 75: '망종', 105: '소서', 135: '입추', 165: '백로', 195: '한로', 225: '입동', 255: '대설', 285: '소한' };
  const TERM_GUESS_DOY = { 315: 35.85, 345: 65.5, 15: 95, 45: 125.5, 75: 156, 105: 187, 135: 219, 165: 251, 195: 283, 225: 315, 255: 340, 285: 5 };

  function sunLongitude(ms) {
    const jd = ms / MS_DAY + 2440587.5;
    const T = (jd - 2451545) / 36525;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T - 0.00000048 * T * T * T) * RAD;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) +
      (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
    const omega = 125.04 - 1934.136 * T;
    return mod(L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD), 360);
  }
  function normalize180(x) { let v = mod(x, 360); return v > 180 ? v - 360 : v; }

  const termCache = new Map();
  /** 그 해의 절입 시각(UTC ms). longitude 는 태양 황경(도). */
  function termInstant(year, longitude) {
    const key = year + ':' + longitude;
    if (termCache.has(key)) return termCache.get(key);
    let ms = Date.UTC(year, 0, 1) + (TERM_GUESS_DOY[longitude] ?? 35) * MS_DAY;
    for (let i = 0; i < 12; i++) {
      const diff = normalize180(longitude - sunLongitude(ms));
      if (Math.abs(diff) < 1e-6) break;
      ms += (diff / 360) * 365.2422 * MS_DAY;
    }
    ms = Math.round(ms / 60000) * 60000; // 분 단위로 다듬기
    termCache.set(key, ms);
    return ms;
  }
  /** 그 해 12절을 시간 순서로 */
  function termsOfYear(year) {
    return TERM_LONGITUDES
      .map((lon) => ({ lon, name: TERM_NAMES[lon], ms: termInstant(year, lon) }))
      .sort((a, b) => a.ms - b.ms);
  }

  /* ────────────────────────── 사주 네 기둥 ────────────────────────── */
  /**
   * 연·월·일·시 기둥을 60갑자 글자로 구한다 (KST 기준).
   * calc = { jasiMode: 'yaja'|'jung', offsetMin: 0|-30|..., applyAdjust?: boolean }
   *   offsetMin 이 있으면 출생 시각에서 그만큼(음수) 빼서 시주·절입 시각·정자시 경계에 함께 반영한다.
   */
  function fourPillars(y, m, d, hour, minute, calc) {
    const c = calc || {};
    const jasiMode = c.jasiMode === 'jung' ? 'jung' : 'yaja';
    const off = Number(c.offsetMin) || 0;
    const applyAdjust = off !== 0 && c.applyAdjust !== false;
    let ay = y, am = m, ad = d, ah = hour, amin = minute;
    if (applyAdjust) {
      const t = new Date(Date.UTC(y, m - 1, d, hour, minute) + off * 60000);
      ay = t.getUTCFullYear(); am = t.getUTCMonth() + 1; ad = t.getUTCDate(); ah = t.getUTCHours(); amin = t.getUTCMinutes();
    }
    const utc = kstToUtc(ay, am, ad, ah, amin);
    // 연주: 입춘 전이면 지난해
    const ipchun = termInstant(ay, 315);
    const pillarYear = utc < ipchun ? ay - 1 : ay;
    // 월주: 태양 황경이 입춘(315°)에서 얼마나 지났는지로 정한다
    const monthIdx = Math.floor(mod(sunLongitude(utc) - 315, 360) / 30);
    const yStem = mod(pillarYear - 4, 10);
    const yBranch = mod(pillarYear - 4, 12);
    // 甲己년 丙作首: 인월 천간 = 연간*2 + 2
    const monthStem = mod((yStem % 5) * 2 + 2 + monthIdx, 10);
    const monthBranch = mod(2 + monthIdx, 12); // 인월(2)부터
    // 일주: 1992-10-24(癸酉) 기준 60갑자
    let days = Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(1992, 9, 24)) / MS_DAY);
    // 정자시 — 23:30 이후(보정 후 시각 기준)는 다음 날 일주로 본다. 시주 천간도 바뀐 일간을 따른다.
    const dayShift = jasiMode === 'jung' && (ah * 60 + amin) >= 23 * 60 + 30 ? 1 : 0;
    days += dayShift;
    const dayIdx = mod(9 + days, 60);
    const dStem = dayIdx % 10;
    const dBranch = dayIdx % 12;
    // 시주: 23시~00시59분은 자시. 자시 천간 = 일간*2
    const hh = ah === 23 ? 0 : ah;
    const hBranch = mod(Math.floor((60 * hh + amin + 60) / 120), 12);
    const hStem = mod((dStem % 5) * 2 + hBranch, 10);
    return {
      year: { stem: STEMS[yStem], branch: BRANCHES[yBranch] },
      month: { stem: STEMS[monthStem], branch: BRANCHES[monthBranch] },
      day: { stem: STEMS[dStem], branch: BRANCHES[dBranch] },
      hour: { stem: STEMS[hStem], branch: BRANCHES[hBranch] },
      utc,
      pillarYear,
      monthIdx,
      jasiMode,
      offsetMin: applyAdjust ? off : 0,
      applied: applyAdjust,
      dayShift,
      effective: { year: ay, month: am, day: ad, hour: ah, minute: amin },
    };
  }

  /** 일간과 다른 천간의 십성 */
  function tenGod(dayStem, otherStem) {
    const GEN = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' };
    const CTRL = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' };
    const dEl = STEM_ELEMENT[dayStem], oEl = STEM_ELEMENT[otherStem];
    const same = STEM_YY[dayStem] === STEM_YY[otherStem];
    if (oEl === dEl) return same ? '비견' : '겁재';
    if (GEN[dEl] === oEl) return same ? '식신' : '상관';
    if (CTRL[dEl] === oEl) return same ? '편재' : '정재';
    if (CTRL[oEl] === dEl) return same ? '편관' : '정관';
    return same ? '편인' : '정인';
  }

  /** 지지의 12운성 (봉법) */
  function stage12(dayStem, branch) {
    const s = BRANCHES.indexOf(POSHWA_START[dayStem]);
    const b = BRANCHES.indexOf(branch);
    if (s < 0 || b < 0) return '';
    const idx = STEM_YY[dayStem] === '양' ? mod(b - s, 12) : mod(s - b, 12);
    return STAGES12[idx];
  }

  function pillarDetail(dayStem, stem, branch, isDay) {
    return {
      stem,
      branch,
      stemKo: STEMS_KO[STEMS.indexOf(stem)],
      branchKo: BRANCHES_KO[BRANCHES.indexOf(branch)],
      element: { stem: STEM_ELEMENT[stem], branch: BRANCH_ELEMENT[branch] },
      yinYang: { stem: STEM_YY[stem], branch: BRANCH_YY[branch] },
      hidden: { ...HIDDEN[branch] },
      tenGod: {
        stem: isDay ? '(일간)' : tenGod(dayStem, stem),
        branch: tenGod(dayStem, HIDDEN[branch].정기),
      },
      stage: stage12(dayStem, branch),
    };
  }

  /* ────────────────────────── 원국 관계 ────────────────────────── */
  function pairKey(a, b) { return [a, b].sort().join(''); }
  function has(pairs, a, b) { return pairs.some((p) => pairKey(p[0], p[1]) === pairKey(a, b)); }

  function branchRelations(branches) {
    const out = { 육합: [], 충: [], 형: [], 파: [], 해: [], 원진: [], 삼합: [], 방합: [] };
    for (let i = 0; i < branches.length; i++) {
      for (let j = i + 1; j < branches.length; j++) {
        const a = branches[i], b = branches[j];
        const label = `${a}${b}`;
        if (has(PAIRS_HAP, a, b)) out.육합.push(label);
        if (has(PAIRS_CHUNG, a, b)) out.충.push(label);
        if (has(PAIRS_HYEONG, a, b)) out.형.push(label);
        if (has(PAIRS_PA, a, b)) out.파.push(label);
        if (has(PAIRS_HAE, a, b)) out.해.push(label);
        if (has(PAIRS_WONJIN, a, b)) out.원진.push(label);
      }
    }
    for (const t of TRIPLES) {
      const hit = t.branches.filter((b) => branches.includes(b));
      if (hit.length === 3) out.삼합.push(`${hit.join('')} ${t.name}`);
    }
    const bang = [['寅', '卯', '辰', '동방목국'], ['巳', '午', '未', '남방화국'], ['申', '酉', '戌', '서방금국'], ['亥', '子', '丑', '북방수국']];
    for (const [a, b, c, name] of bang) {
      const hit = [a, b, c].filter((x) => branches.includes(x));
      if (hit.length === 3) out.방합.push(`${hit.join('')} ${name}`);
    }
    return out;
  }

  function stemRelations(stems) {
    const out = { 합: [], 충: [] };
    for (let i = 0; i < stems.length; i++) {
      for (let j = i + 1; j < stems.length; j++) {
        if (has(STEM_HAP_PAIRS, stems[i], stems[j])) out.합.push(`${stems[i]}${stems[j]}`);
        if (has(STEM_CHUNG_PAIRS, stems[i], stems[j])) out.충.push(`${stems[i]}${stems[j]}`);
      }
    }
    return out;
  }

  function twelveSal(yearBranch, branch) {
    const g = SAL12_GROUPS.find((x) => x.branches.includes(yearBranch));
    if (!g) return '';
    return SAL12[mod(BRANCHES.indexOf(branch) - BRANCHES.indexOf(g.start), 12)] || '';
  }

  function specialSals(dayStem, dayBranch, branch) {
    const out = [];
    if ((CHEONEUL[dayStem] || []).includes(branch)) out.push('천을귀인');
    if (YEOKMA[dayBranch] === branch) out.push('역마');
    if (DOHWA[dayBranch] === branch) out.push('도화');
    return out;
  }

  /* ────────────────────────── 대운·세운·월운 ────────────────────────── */
  function allTermsAround(year) {
    const list = [];
    for (let y = year - 1; y <= year + 2; y++) list.push(...termsOfYear(y));
    return list.sort((a, b) => a.ms - b.ms);
  }

  function computeDaeun(o) {
    const forward = (o.yearStemIdx % 2 === 0) === (o.gender === '남');
    const terms = allTermsAround(o.birthParts.year);
    let target = null;
    if (forward) target = terms.find((t) => t.ms > o.birthMs);
    else { for (const t of terms) if (t.ms <= o.birthMs) target = t; }
    const diffDays = target ? Math.abs(target.ms - o.birthMs) / MS_DAY : 0;
    let startAge = Math.round(diffDays / 3);
    if (startAge < 1) startAge = 1;
    if (startAge > 10) startAge = 10;
    const list = [];
    for (let n = 0; n < 10; n++) {
      const k = forward ? n + 1 : -(n + 1);
      const sIdx = mod(o.monthStemIdx + k, 10);
      const bIdx = mod(o.monthBranchIdx + k, 12);
      const stem = STEMS[sIdx], branch = BRANCHES[bIdx];
      const startAgeN = startAge + 10 * n;
      list.push({
        startAge: startAgeN,
        endAge: startAgeN + 9,
        startYear: o.birthYear + startAgeN,
        ganzhi: stem + branch,
        stem, branch,
        stemTenGod: tenGod(o.dayStem, stem),
        branchTenGod: tenGod(o.dayStem, HIDDEN[branch].정기),
        stage12: stage12(o.dayStem, branch),
      });
    }
    const current = list.find((x) => o.currentAge >= x.startAge && o.currentAge <= x.endAge) || null;
    return { forward, startAge, startAgePrecise: Math.round((diffDays / 3) * 100) / 100, list, current, term: target };
  }

  /** 해 간지 — 2026 丙午, 2027 丁未 (입춘 기준 세운과 같은 계산) */
  function yearGanzhi(year) {
    const y = Math.round(+year);
    return STEMS[mod(y - 4, 10)] + BRANCHES[mod(y - 4, 12)];
  }

  /** 천간·지지 한자의 한글 독음 — 丙午 → 병오 */
  const HANJA_KO = {
    甲: '갑', 乙: '을', 丙: '병', 丁: '정', 戊: '무', 己: '기', 庚: '경', 辛: '신', 壬: '임', 癸: '계',
    子: '자', 丑: '축', 寅: '인', 卯: '묘', 辰: '진', 巳: '사', 午: '오', 未: '미', 申: '신', 酉: '유', 戌: '술', 亥: '해',
  };
  function koHanja(text) {
    return String(text == null ? '' : text).split('').map((ch) => HANJA_KO[ch] || ch).join('');
  }

  function computeSeyun(dayStem, currentYear, span) {
    const out = [];
    const half = Math.floor((span || 10) / 2);
    for (let i = 0; i < (span || 10); i++) {
      const y = currentYear - half + i;
      const sIdx = mod(y - 4, 10);
      const bIdx = mod(y - 4, 12);
      const stem = STEMS[sIdx], branch = BRANCHES[bIdx];
      out.push({
        year: y,
        ganzhi: stem + branch,
        stem, branch,
        tenGodStem: tenGod(dayStem, stem),
        tenGodBranch: tenGod(dayStem, HIDDEN[branch].정기),
        stage12: stage12(dayStem, branch),
      });
    }
    return out;
  }

  function computeWolun(dayStem, currentYear) {
    const firstStem = mod((mod(currentYear - 4, 10) % 5) * 2 + 2, 10);
    const out = [];
    for (let i = 0; i < 12; i++) {
      const sIdx = mod(firstStem + i, 10);
      const bIdx = mod(2 + i, 12);
      const stem = STEMS[sIdx], branch = BRANCHES[bIdx];
      out.push({
        index: i + 1,
        ganzhi: stem + branch,
        stem, branch,
        tenGodStem: tenGod(dayStem, stem),
        tenGodBranch: tenGod(dayStem, HIDDEN[branch].정기),
        stage12: stage12(dayStem, branch),
      });
    }
    return out;
  }

  /* ────────────────────────── 강약·격국(참고값) ────────────────────────── */
  function dayStrength(dayStem, monthBranch, counts) {
    const el = STEM_ELEMENT[dayStem];
    const GEN = { 목: '수', 화: '목', 토: '화', 금: '토', 수: '금' };
    const CTRL = { 목: '금', 화: '수', 토: '목', 금: '화', 수: '토' };
    let score = 50;
    if (BRANCH_ELEMENT[monthBranch] === el) score += 20;
    score += 10 * (counts[el] || 0);
    score += 8 * (counts[GEN[el]] || 0);
    score -= 8 * (counts[CTRL[el]] || 0);
    const st = stage12(dayStem, monthBranch);
    if (st === '건록' || st === '제왕') score += 15;
    if (st === '사' || st === '절' || st === '묘') score -= 15;
    const strength = score >= 70 ? 'strong' : score <= 30 ? 'weak' : 'neutral';
    return { strength, score };
  }

  function geukguk(monthTenGod, score) {
    if (score >= 85) return '종왕격';
    if (score <= 15) return '종약격';
    if (['정관', '편관'].includes(monthTenGod)) return '관격';
    if (['정재', '편재'].includes(monthTenGod)) return '재격';
    if (['정인', '편인'].includes(monthTenGod)) return '인수격';
    if (['식신', '상관'].includes(monthTenGod)) return '식상격';
    if (['비견', '겁재'].includes(monthTenGod)) return '비겁격';
    return '복합격';
  }

  const YONGSIN = {
    甲: { strong: ['庚', '丁', '癸'], weak: ['癸', '丙', '己'] },
    乙: { strong: ['辛', '丙', '戊'], weak: ['癸', '丙', '己'] },
    丙: { strong: ['壬', '己', '庚'], weak: ['甲', '庚', '壬'] },
    丁: { strong: ['癸', '庚', '甲'], weak: ['甲', '庚', '壬'] },
    戊: { strong: ['甲', '癸', '丙'], weak: ['丙', '癸', '甲'] },
    己: { strong: ['甲', '癸', '丙'], weak: ['丙', '癸', '甲'] },
    庚: { strong: ['丁', '甲', '壬'], weak: ['己', '丙', '癸'] },
    辛: { strong: ['壬', '甲', '己'], weak: ['戊', '壬', '丙'] },
    壬: { strong: ['戊', '丙', '甲'], weak: ['庚', '乙', '丁'] },
    癸: { strong: ['戊', '丙', '辛'], weak: ['庚', '甲', '丁'] },
  };
  function yongsinOf(dayStem, strength, gg) {
    const t = YONGSIN[dayStem];
    if (!t) return [];
    if (gg === '종왕격') return t.weak;
    if (gg === '종약격') return t.strong;
    return strength === 'strong' ? t.weak : t.strong;
  }

  /* ────────────────────────── 사주 전체 계산 ────────────────────────── */
  /**
   * 사주를 계산한다.
   * @param {object} opt {year, month, day, hour, minute, hourUnknown, gender, calendar, leap, now}
   */
  function compute(opt) {
    const gender = opt.gender === '남' ? '남' : '여';
    const calendar = opt.calendar === 'lunar' ? 'lunar' : 'solar';
    const hourUnknown = !!opt.hourUnknown;
    let y = +opt.year, m = +opt.month, d = +opt.day;
    if (!Number.isInteger(y) || y < 1900 || y > 2099) throw new Error('출생 연도는 1900~2099년 사이로 넣어 주세요');
    if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(d) || d < 1 || d > 31) throw new Error('생년월일을 확인해 주세요');

    let solar;
    if (calendar === 'lunar') solar = lunarToSolar(y, m, d, !!opt.leap);
    else {
      if (!validDate(y, m, d)) throw new Error('없는 날짜입니다');
      solar = { year: y, month: m, day: d };
    }
    const hour = hourUnknown ? 12 : Math.min(23, Math.max(0, Math.round(+opt.hour || 0)));
    const minute = hourUnknown ? 0 : Math.min(59, Math.max(0, Math.round(+opt.minute || 0)));

    // v2.3.33 — 자시 기준·시간 보정. 시간 모름이나 12시진 선택(대표 정시)은 보정하지 않는다.
    const calcOpt = normalizeCalcOptions(opt);
    const timeMode = opt.timeMode === 'sijin' ? 'sijin' : 'clock';
    const adjInfo = timeAdjustInfo(calcOpt.timeAdjust);
    const applyAdjust = !hourUnknown && timeMode !== 'sijin' && adjInfo.offsetMin !== 0;
    const fp = fourPillars(solar.year, solar.month, solar.day, hour, minute, {
      jasiMode: calcOpt.jasiMode,
      offsetMin: adjInfo.offsetMin,
      applyAdjust,
    });
    const dayStem = fp.day.stem;
    const dayBranch = fp.day.branch;

    const keys = hourUnknown ? ['year', 'month', 'day'] : ['year', 'month', 'day', 'hour'];
    const pillars = {};
    const pillarDetails = {};
    for (const k of ['year', 'month', 'day', 'hour']) {
      if (k === 'hour' && hourUnknown) { pillars.hour = null; pillarDetails.hour = null; continue; }
      pillars[k] = fp[k].stem + fp[k].branch;
      pillarDetails[k] = pillarDetail(dayStem, fp[k].stem, fp[k].branch, k === 'day');
    }

    const fiveElements = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    for (const k of keys) {
      fiveElements[pillarDetails[k].element.stem]++;
      fiveElements[pillarDetails[k].element.branch]++;
    }

    const branches = keys.map((k) => pillarDetails[k].branch);
    const stems = keys.map((k) => pillarDetails[k].stem);
    const relations = branchRelations(branches);

    // 십성: 천간·지지(정기)
    const tenGods = {};
    const stages = {};
    const sals = {};
    for (const k of keys) {
      tenGods[k] = { stem: pillarDetails[k].tenGod.stem, branch: pillarDetails[k].tenGod.branch };
      stages[k] = pillarDetails[k].stage;
      sals[k] = {
        sal12: twelveSal(fp.year.branch, pillarDetails[k].branch),
        special: specialSals(dayStem, dayBranch, pillarDetails[k].branch),
      };
    }

    // 공망
    const t = mod(BRANCHES.indexOf(dayBranch) - STEMS.indexOf(dayStem), 12);
    const gongmang = [BRANCHES[mod(t + 10, 12)], BRANCHES[mod(t + 11, 12)]];

    const today = todayKST(opt.now);
    // 기준 연도(targetYear)를 주면 그 해의 세운·월운·대운을 계산한다 — 신년운세 분석지용
    const hasTarget = opt.targetYear !== undefined && opt.targetYear !== null && opt.targetYear !== '';
    // 기본 기준 연도(baseYear, v2.3.36) — 신년운세가 아닌 일반 분석지도 이 해를 기준으로 세운·월운·대운·5년 흐름을 계산한다
    const hasBase = !hasTarget && opt.baseYear !== undefined && opt.baseYear !== null && opt.baseYear !== '';
    const baseYear = hasBase ? Math.round(+opt.baseYear) : today.year;
    const targetYear = hasTarget ? Math.round(+opt.targetYear) : baseYear;
    if ((hasTarget || hasBase) && (!Number.isInteger(targetYear) || targetYear < 1900 || targetYear > 2100)) {
      throw new Error('기준 연도는 1900~2100년 사이로 골라 주세요');
    }
    const annual = !!hasTarget;
    // 만 나이 — 기준 연도(없으면 오늘)의 같은 달·날 기준
    let age = targetYear - solar.year;
    if (!(today.month > solar.month || (today.month === solar.month && today.day >= solar.day))) age--;

    const strengthInfo = dayStrength(dayStem, fp.month.branch, fiveElements);
    const gg = geukguk(tenGod(dayStem, fp.month.stem), strengthInfo.score);
    const daeun = computeDaeun({
      yearStemIdx: STEMS.indexOf(fp.year.stem),
      monthStemIdx: STEMS.indexOf(fp.month.stem),
      monthBranchIdx: BRANCHES.indexOf(fp.month.branch),
      gender,
      birthMs: fp.utc,
      birthYear: solar.year,
      birthParts: solar,
      dayStem,
      currentAge: age,
    });
    const seyun = computeSeyun(dayStem, targetYear, 10);
    const wolun = computeWolun(dayStem, targetYear);
    const wolunPrev = computeWolun(dayStem, targetYear - 1);
    const wolunNext = computeWolun(dayStem, targetYear + 1);

    return {
      input: {
        year: y, month: m, day: d, hour, minute, hourUnknown, gender, calendar, leap: !!opt.leap,
        jasiMode: calcOpt.jasiMode, timeAdjust: calcOpt.timeAdjust, timeMode,
      },
      // 계산 기준 — 리포트·명식표에 한 줄로 적는다
      calc: {
        jasiMode: calcOpt.jasiMode,
        timeAdjust: calcOpt.timeAdjust,
        offsetMin: applyAdjust ? adjInfo.offsetMin : 0,
        applied: applyAdjust,
        timeMode,
        hourUnknown,
        dayShift: fp.dayShift,
        effective: fp.effective,
      },
      solar,
      lunar: (() => {
        if (calendar === 'lunar') return { year: y, month: m, day: d, isLeapMonth: !!opt.leap };
        try { return solarToLunar(solar.year, solar.month, solar.day); } catch (e) { return null; }
      })(),
      pillars,
      pillarDetails,
      keys,
      dayStem,
      dayBranch,
      fiveElements,
      tenGods,
      stages,
      sals,
      gongmang,
      stemRelations: stemRelations(stems),
      branchRelations: relations,
      currentAge: age,
      currentYear: targetYear,
      annual,
      yearGanzhi: yearGanzhi(targetYear),
      today,
      daeun,
      seyun,
      wolun,
      wolunPrev,
      wolunNext,
      advanced: {
        dayStrength: strengthInfo,
        geukguk: gg,
        yongsin: yongsinOf(dayStem, strengthInfo.strength, gg),
      },
      // 계산에 쓴 절입 정보 (화면 안내용)
      termYear: fp.pillarYear,
      monthIndex: fp.monthIdx,
    };
  }

  /* ────────────────────────── 풀이용 분석 묶음 ────────────────────────── */
  const DAY_MASTER = {
    甲: { el: '목', pic: '🌲', name: '큰 나무', easy: '하늘 높이 곧게 자라는 큰 나무 같은 사람이에요. 정직하고 앞장서는 걸 좋아해요. 대신 고집이 세서 잘 안 굽혀요.' },
    乙: { el: '목', pic: '🌿', name: '꽃과 덩굴', easy: '바람이 불면 살짝 휘었다가 다시 일어나는 풀꽃 같은 사람이에요. 부드럽고 어디서든 잘 적응해요. 가끔 남 눈치를 많이 봐요.' },
    丙: { el: '화', pic: '☀️', name: '해님', easy: '온 세상을 비추는 해님 같은 사람이에요. 밝고 솔직해서 주변을 환하게 만들어요. 대신 마음이 급하고 금방 식기도 해요.' },
    丁: { el: '화', pic: '🕯️', name: '촛불', easy: '어두운 방을 따뜻하게 밝히는 촛불 같은 사람이에요. 섬세하고 남을 잘 챙겨요. 속으로 걱정을 오래 품기도 해요.' },
    戊: { el: '토', pic: '🏔️', name: '큰 산', easy: '움직이지 않는 큰 산 같은 사람이에요. 믿음직하고 묵직해서 다들 기대요. 대신 마음을 잘 안 보여 주고 변화를 싫어해요.' },
    己: { el: '토', pic: '🌾', name: '논밭', easy: '씨앗을 받아 키워 주는 밭 같은 사람이에요. 꼼꼼하고 남을 잘 돌봐요. 걱정이 많고 손해를 보기도 해요.' },
    庚: { el: '금', pic: '🪨', name: '바위와 쇠', easy: '단단한 바위나 쇠 같은 사람이에요. 의리 있고 결단력이 있어요. 말이 너무 직설적이라 상처를 줄 때가 있어요.' },
    辛: { el: '금', pic: '💎', name: '보석', easy: '반짝이는 보석 같은 사람이에요. 깔끔하고 감각이 좋아요. 자존심이 강하고 상처를 잘 받아요.' },
    壬: { el: '수', pic: '🌊', name: '큰 바다', easy: '넓고 깊은 바다 같은 사람이에요. 생각이 크고 아는 게 많아요. 가끔 속을 알 수 없고 한곳에 머물기 싫어해요.' },
    癸: { el: '수', pic: '🌧️', name: '빗물', easy: '땅을 촉촉하게 적시는 빗물 같은 사람이에요. 상상력이 풍부하고 마음이 여려요. 걱정이 많고 기분이 자주 바뀌어요.' },
  };
  const EL_INFO = {
    목: { name: '나무', emoji: '🌳', color: '초록색', act: '산책하기, 식물 키우기, 새로운 것 배우기', word: '자라고 뻗어 나가는 힘' },
    화: { name: '불', emoji: '🔥', color: '빨간색', act: '햇볕 쬐기, 신나게 웃기, 내 생각 말하기', word: '밝고 뜨거운 표현의 힘' },
    토: { name: '흙', emoji: '⛰️', color: '노란색', act: '규칙적으로 밥 먹고 자기, 정리정돈', word: '든든하게 받쳐 주는 힘' },
    금: { name: '쇠', emoji: '⚔️', color: '흰색', act: '약속 지키기, 계획표 만들기, 필요 없는 것 버리기', word: '딱 자르고 정하는 힘' },
    수: { name: '물', emoji: '💧', color: '검정·파란색', act: '물 많이 마시기, 푹 쉬기, 책 읽기', word: '깊이 생각하고 흘러가는 힘' },
  };
  const TEN_GOD_EASY = {
    비견: { tag: '내 편·독립', easy: '나와 비슷한 사람이 곁에 모이고, 내 힘으로 해 보려는 마음이 커지는 기운이에요. 함께하면 든든하지만 내 몫을 나눌 일도 생겨요.' },
    겁재: { tag: '경쟁·나눔', easy: '비슷한 사람과 겨루거나 내 것을 나눠야 하는 일이 생기기 쉬운 기운이에요. 돈을 빌려주거나 함께 돈을 섞는 일은 한 번 더 따져 봐요.' },
    식신: { tag: '솜씨·여유', easy: '내가 잘하는 것을 차분히 만들어 내놓는 기운이에요. 꾸준히 손을 움직이면 결과가 눈에 보여요.' },
    상관: { tag: '말·표현', easy: '하고 싶은 말과 새로운 생각이 많아지는 기운이에요. 재치가 빛나는 대신, 말이 날카로워지지 않게 한 박자 쉬어요.' },
    편재: { tag: '큰 움직임·기회', easy: '여기저기 움직이며 기회를 잡는 기운이에요. 돈과 일이 크게 들고 나니 계획 없는 지출을 조심해요.' },
    정재: { tag: '꾸준한 결실', easy: '한 만큼 차곡차곡 쌓이는 기운이에요. 작은 것을 꾸준히 챙길수록 좋아요.' },
    편관: { tag: '도전·압박', easy: '갑자기 어려운 숙제가 주어지는 기운이에요. 버겁지만 넘기면 한 단계 단단해져요. 몸과 잠을 챙겨요.' },
    정관: { tag: '책임·신뢰', easy: '맡은 일과 약속이 늘고, 잘 지키면 믿음을 얻는 기운이에요. 정해진 순서를 지킬수록 일이 매끄러워요.' },
    편인: { tag: '생각·궁리', easy: '혼자 깊이 생각하고 새 방법을 궁리하는 기운이에요. 생각이 많아지기 쉬우니 정리하고 쉬는 시간이 필요해요.' },
    정인: { tag: '도움·배움', easy: '나를 받쳐 주는 사람이나 배울 거리가 들어오는 기운이에요. 문서·공부·준비하는 일에 힘이 실려요.' },
  };
  const STAGE_EASY = {
    장생: '새싹이 막 돋는 때처럼, 새로 시작하는 힘이 있어요',
    목욕: '씻고 새 옷을 입듯 마음이 들뜨고 바뀌기 쉬운 때예요',
    관대: '옷을 갖춰 입고 나서는 때처럼, 자신감이 붙어요',
    건록: '자기 힘으로 우뚝 서는 때처럼, 힘이 꽉 차 있어요',
    제왕: '해가 가장 높이 뜬 때처럼, 힘이 가장 세요. 넘치지 않게 조절이 필요해요',
    쇠: '한낮이 지나 해가 기우는 때처럼, 무리하기보다 다듬는 게 좋아요',
    병: '힘이 조금 빠지는 때라, 쉬어 가며 몸을 챙겨야 해요',
    사: '움직임이 멈추는 때처럼, 크게 벌이기보다 정리하는 게 좋아요',
    묘: '창고에 넣어 두는 때처럼, 모으고 간직하는 힘이 있어요',
    절: '끊고 새로 이어 붙이는 때라, 끝낼 것은 끝내기 좋아요',
    태: '씨앗이 생기는 때처럼, 아직 작지만 새 계획이 싹터요',
    양: '엄마 품에서 자라는 때처럼, 서두르지 않고 키우는 게 좋아요',
  };

  /** 계산 결과에 이름·오행 분포·빈 오행 등 풀이용 값을 붙인다 */
  function analyze(opt) {
    const r = compute(opt);
    const input = Object.assign({}, opt);
    delete input.targetYear; delete input.baseYear; delete input.now;
    const keys = r.keys;
    const counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    for (const k of keys) {
      counts[r.pillarDetails[k].element.stem]++;
      counts[r.pillarDetails[k].element.branch]++;
    }
    const dm = DAY_MASTER[r.dayStem];
    const max = Math.max(...ELEMENTS.map((e) => counts[e]));
    const min = Math.min(...ELEMENTS.map((e) => counts[e]));
    const strong = ELEMENTS.filter((e) => counts[e] === max);
    const missing = ELEMENTS.filter((e) => counts[e] === 0);
    const seyun = r.seyun.find((s) => s.year === r.currentYear) || null;
    const nextSeyun = r.seyun.find((s) => s.year === r.currentYear + 1) || null;
    return {
      input,
      name: (opt.name || '').trim(),
      r,
      keys,
      counts,
      total: keys.length * 2,
      dm,
      strong,
      weak: ELEMENTS.filter((e) => counts[e] === min),
      missing,
      strength: r.advanced.dayStrength.strength,
      seyun,
      nextSeyun,
      year: r.currentYear,
      yearBranch: r.pillarDetails.year.branch,
      animal: ANIMALS[BRANCHES.indexOf(r.pillarDetails.year.branch)],
      // 오늘부터 12달 (양력 달 기준) — 기준 연도(신년운세)면 그 해 1~12월
      // v2.3.36 — 일반 분석지라도 기본 기준 연도(baseYear)가 오늘 해와 다르면 그 해 1~12월로 적는다
      months: (r.annual || r.currentYear !== r.today.year) ? yearMonths(r, r.currentYear) : upcomingMonths(r, 12),
    };
  }

  /** 기준 연도(신년운세)의 1월~12월 월운 — 양력 달 기준, 1월은 전년도 12번째 달(축월) */
  function yearMonths(r, year) {
    const out = [];
    const y = year == null ? r.currentYear : Math.round(+year);
    const cur = y === r.currentYear ? r.wolun : computeWolun(r.dayStem, y);
    const prev = (y === r.currentYear && r.wolunPrev) ? r.wolunPrev : computeWolun(r.dayStem, y - 1);
    for (let m = 1; m <= 12; m++) {
      const w = m === 1 ? prev.find((x) => x.index === 12) : cur.find((x) => x.index === m - 1);
      if (w) {
        out.push({
          year: y, month: m, label: `${y}년 ${m}월`,
          ganzhi: w.ganzhi, stem: w.stem, branch: w.branch,
          stemTenGod: w.tenGodStem, branchTenGod: w.tenGodBranch, stage12: w.stage12,
          now: r.today.year === y && r.today.month === m,
        });
      }
    }
    return out;
  }

  /**
   * 오늘부터 앞으로 n달의 월운. 사주의 달은 절기로 시작해서 양력 달보다 한 달쯤 앞선다.
   * (인월 = 양력 2월초, 자월 = 양력 12월, 축월 = 다음해 1월)
   */
  function upcomingMonths(r, n) {
    const out = [];
    let y = r.today.year, m = r.today.month;
    for (let i = 0; i < n; i++) {
      const list = (m === 1 ? y - 1 : y) === r.currentYear ? r.wolun : (m === 1 ? y - 1 : y) === r.currentYear + 1 ? r.wolunNext : null;
      const idx = m === 1 ? 12 : m - 1;
      const w = list ? list.find((x) => x.index === idx) : null;
      if (w) out.push({ year: y, month: m, label: `${y}년 ${m}월`, ganzhi: w.ganzhi, stem: w.stem, branch: w.branch, stemTenGod: w.tenGodStem, branchTenGod: w.tenGodBranch, stage12: w.stage12, now: i === 0 });
      m++;
      if (m > 12) { m = 1; y++; }
    }
    return out;
  }

  /* ────────────────────────── 월운 신호(안정·대비 지수) ────────────────────────── */
  // 십신이 달의 결을 어떻게 만드는지 — 안정 쪽 가감점
  const MONTH_STANCE_TEN = {
    정재: 9, 정관: 9, 정인: 8, 식신: 8, 편재: 3, 편인: 4, 비견: 2, 겁재: -5, 상관: -3, 편관: -7,
  };
  // 대비(준비·조심) 쪽 가감점
  const MONTH_ALERT_TEN = {
    편관: 11, 겁재: 9, 상관: 8, 편재: 5, 편인: 3, 비견: 2, 정관: 5, 정재: 3, 식신: 2, 정인: 1,
  };
  // 운성 — 힘이 차오르는 때인지 빠지는 때인지
  const MONTH_STANCE_STAGE = { 장생: 5, 목욕: 1, 관대: 4, 건록: 6, 제왕: 5, 쇠: -3, 병: -4, 사: -5, 묘: -2, 절: -5, 태: 1, 양: 2 };
  const MONTH_TAG_TEN = {
    비견: '자기기준', 겁재: '경쟁', 식신: '실행', 상관: '표현', 편재: '확장',
    정재: '돈정리', 편관: '몸챙김', 정관: '약속', 편인: '정리', 정인: '배움',
  };
  const MONTH_TAG_REL = { 충: '변화', 원진: '오해', 형: '조율', 파: '재정비', 해: '거리두기', 육합: '인연', 삼합: '함께', 방합: '한뜻' };

  /**
   * 한 달의 안정 지수·대비 지수·해시태그를 규칙으로 계산한다 (같은 사주·같은 달이면 늘 같은 값).
   * @param {object} m upcomingMonths 의 한 달
   * @param {object} ctx {yongsin:[천간], natalBranches:[지지], strong:[오행]}
   * @returns {{stance:number, alert:number, tags:string[], level:string, factors:{good:string[],care:string[]}}}
   */
  function monthSignal(m, ctx) {
    const c = ctx || {};
    const yongEls = (c.yongsin || []).map((s) => STEM_ELEMENT[s]).filter(Boolean);
    const natal = (c.natalBranches || []).filter(Boolean);
    const strongEls = c.strong || [];
    const stemEl = STEM_ELEMENT[m.stem] || '';
    const brEl = BRANCH_ELEMENT[m.branch] || '';

    let stance = 50;
    let alert = 42;
    const good = [];
    const care = [];

    // ① 십신 — 겉(천간)과 속(지지)을 함께 본다
    const sStem = MONTH_STANCE_TEN[m.stemTenGod] || 0;
    const sBranch = MONTH_STANCE_TEN[m.branchTenGod] || 0;
    stance += sStem * 0.9 + sBranch * 0.7;
    alert += (MONTH_ALERT_TEN[m.stemTenGod] || 0) * 0.9 + (MONTH_ALERT_TEN[m.branchTenGod] || 0) * 0.6;
    if (sStem > 0) good.push(`${m.stemTenGod} 흐름`);
    if (sStem < 0) care.push(`${m.stemTenGod} 기운`);

    // ② 용희신 — 나에게 반가운 오행이 들어오는 달
    if (yongEls.includes(stemEl)) { stance += 9; alert -= 7; good.push(`${stemEl}(용신)`); }
    if (yongEls.includes(brEl)) { stance += 6; alert -= 5; good.push(`${brEl}(용신)`); }
    if (yongEls.length && !yongEls.includes(stemEl) && !yongEls.includes(brEl)) { stance -= 2; }

    // ③ 합·충 — 원국 지지와의 관계
    let relTag = '';
    for (const b of natal) {
      if (has(PAIRS_HAP, m.branch, b)) { stance += 5; alert -= 3; relTag = relTag || '육합'; }
      if (has(PAIRS_CHUNG, m.branch, b)) { stance -= 9; alert += 10; relTag = '충'; }
      else if (has(PAIRS_WONJIN, m.branch, b)) { stance -= 5; alert += 6; relTag = relTag || '원진'; }
      else if (has(PAIRS_HYEONG, m.branch, b)) { stance -= 4; alert += 5; relTag = relTag || '형'; }
      else if (has(PAIRS_PA, m.branch, b)) { stance -= 3; alert += 4; relTag = relTag || '파'; }
      else if (has(PAIRS_HAE, m.branch, b)) { stance -= 2; alert += 3; relTag = relTag || '해'; }
    }
    for (const t of TRIPLES) {
      if (t.branches.includes(m.branch) && t.branches.filter((b) => natal.includes(b) || b === m.branch).length === 3) {
        stance += 4; relTag = relTag || '삼합';
      }
    }
    if (relTag === '충') care.push('원국과 충');
    else if (['원진', '형', '파', '해'].includes(relTag)) care.push(`원국과 ${relTag}`);

    // ④ 운성
    stance += MONTH_STANCE_STAGE[m.stage12] || 0;
    if (['사', '절', '병'].includes(m.stage12)) care.push(`${m.stage12}의 때`);

    // ⑤ 이미 넘치는 기운이 또 들어오는 달은 대비가 필요하다
    if (strongEls.includes(stemEl) && strongEls.includes(brEl)) { stance -= 4; alert += 5; care.push('강한 기운 겹침'); }
    else if (strongEls.includes(brEl)) { alert += 2; }

    const clamp = (n) => Math.max(5, Math.min(97, Math.round(n)));
    const s = clamp(50 + (stance - 50) * 1.25);
    const al = clamp(42 + (alert - 42) * 1.2);
    const level = s >= 70 ? '순항' : s >= 58 ? '균형' : s >= 46 ? '천천히' : '정리';

    const tags = [];
    const push = (t) => { if (t && tags.length < 3 && !tags.includes(t)) tags.push(t); };
    push(MONTH_TAG_TEN[m.stemTenGod]);
    push(MONTH_TAG_TEN[m.branchTenGod]);
    push(relTag ? MONTH_TAG_REL[relTag] : '');
    push(level);
    if (tags.length < 2) push('균형');

    return { stance: s, alert: al, tags, level, factors: { good: [...new Set(good)], care: [...new Set(care)] } };
  }

  /* ────────────────────────── 두 사람 궁합 ────────────────────────── */
  const SHENG = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' };
  const KE = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' };

  function branchRel(a, b) {
    if (a === b) return { kind: 'same', score: 4, hard: '같은 지지', easy: '같은 동물끼리라 생각하는 방식이 닮았어요.' };
    if (has(PAIRS_HAP, a, b)) return { kind: 'hap', score: 12, hard: '육합', easy: '자석처럼 서로 끌어당기는 짝이에요. 함께 있으면 마음이 편해요.' };
    if (TRIPLES.some((t) => t.branches.includes(a) && t.branches.includes(b))) return { kind: 'samhap', score: 9, hard: '삼합', easy: '같은 팀 유니폼을 입은 친구 같아요. 목표가 같으면 힘이 세져요.' };
    if (has(PAIRS_CHUNG, a, b)) return { kind: 'chung', score: -10, hard: '충', easy: '서로 반대 방향으로 달리는 기차 같아요. 부딪히기 쉬우니 한 템포 쉬고 말해요.' };
    if (has(PAIRS_WONJIN, a, b)) return { kind: 'wonjin', score: -6, hard: '원진', easy: '괜히 서운한 일이 자주 생기는 사이예요. 오해가 생기면 그날 바로 풀어요.' };
    return { kind: 'none', score: 0, hard: '특별한 관계 없음', easy: '특별히 끌리지도 부딪히지도 않는 무난한 사이예요.' };
  }

  function elementRel(a, b, nameA, nameB) {
    if (a === b) return { score: 6, hard: `비화(같은 ${a} 오행)`, easy: `둘 다 ${EL_INFO[a].name}라서 서로 마음을 잘 알아요. 대신 같은 걸 고집하면 양보가 어려워요.` };
    if (SHENG[a] === b) return { score: 10, hard: `${a}생${b} (${nameA} → ${nameB} 도움)`, easy: `${nameA}님이 ${nameB}님을 챙기고 도와주는 사이예요.` };
    if (SHENG[b] === a) return { score: 10, hard: `${b}생${a} (${nameB} → ${nameA} 도움)`, easy: `${nameB}님이 ${nameA}님을 챙기고 도와주는 사이예요.` };
    if (KE[a] === b) return { score: -4, hard: `${a}극${b} (${nameA} → ${nameB} 누름)`, easy: `${nameA}님이 이끌고 잔소리하는 쪽이에요. 말을 조금 부드럽게 하면 좋은 선생님 같은 사이가 돼요.` };
    return { score: -4, hard: `${b}극${a} (${nameB} → ${nameA} 누름)`, easy: `${nameB}님이 이끌고 잔소리하는 쪽이에요. 말을 조금 부드럽게 하면 좋은 선생님 같은 사이가 돼요.` };
  }

  /** 두 사람(또는 여러 사람)의 궁합을 규칙으로 계산한다. relation: love | family | business | personal */
  function pairReading(a, b, relation) {
    const nA = a.name || '첫 번째 분';
    const nB = b.name || '두 번째 분';
    const eRel = elementRel(a.dm.el, b.dm.el, nA, nB);
    const dRel = branchRel(a.r.dayBranch, b.r.dayBranch);
    const yRel = branchRel(a.yearBranch, b.yearBranch);
    const stemHap = has(STEM_HAP_PAIRS, a.r.dayStem, b.r.dayStem);
    const fillAB = a.missing.filter((e) => b.counts[e] >= 2);
    const fillBA = b.missing.filter((e) => a.counts[e] >= 2);
    let score = 60 + eRel.score + dRel.score + Math.round(yRel.score / 2) + (stemHap ? 10 : 0) + (fillAB.length + fillBA.length) * 4;
    score = Math.max(35, Math.min(98, score));
    const items = [
      {
        title: '일간(중심 성향)',
        hard: `일간 ${a.r.dayStem}·${b.r.dayStem} → ${eRel.hard}${stemHap ? ', 천간합' : ''}`,
        easy: eRel.easy + (stemHap ? ' 게다가 두 분의 중심 글자가 합이라 처음부터 묘하게 끌리는 인연이에요.' : ''),
      },
      { title: '일지(마음 깊은 곳)', hard: `일지 ${a.r.dayBranch}·${b.r.dayBranch} → ${dRel.hard}`, easy: dRel.easy },
      { title: `띠 (${a.animal}띠 × ${b.animal}띠)`, hard: `연지 ${a.yearBranch}·${b.yearBranch} → ${yRel.hard}`, easy: yRel.easy },
    ];
    if (fillAB.length || fillBA.length) {
      const parts = [];
      if (fillAB.length) parts.push(`${nA}님에게 없는 ${fillAB.map((e) => EL_INFO[e].name).join('·')}의 힘을 ${nB}님이 채워 줘요`);
      if (fillBA.length) parts.push(`${nB}님에게 없는 ${fillBA.map((e) => EL_INFO[e].name).join('·')}의 힘을 ${nA}님이 채워 줘요`);
      items.push({
        title: '오행 보완',
        hard: `오행 보완: ${[fillAB.length ? `${fillAB.join('')}→${nA}` : '', fillBA.length ? `${fillBA.join('')}→${nB}` : ''].filter(Boolean).join(' / ')}`,
        easy: parts.join('. ') + '. 퍼즐 조각처럼 빈 곳을 메워 주는 짝이에요.',
      });
    }
    const bump = dRel.kind === 'chung' || dRel.kind === 'wonjin';
    if (relation === 'business') {
      items.push({ title: '함께 일할 때', hard: `신강약 ${a.strength}/${b.strength}`, easy: bump ? '생각이 부딪히기 쉬우니 돈 문제와 약속은 꼭 글로 남겨 두세요.' : '믿음이 잘 쌓이는 사이예요. 그래도 돈 문제는 처음부터 투명하게 나눠요.' });
    } else if (relation === 'family') {
      items.push({ title: '가족으로서', hard: `종합 ${score}점`, easy: bump ? '사랑하는 만큼 자주 부딪힐 수 있어요. 화가 날 땐 10초 세고, 잠들기 전에 꼭 화해해요.' : '서로 기대며 힘이 되는 사이예요. 같이 밥 먹는 시간을 일부러 만들면 더 좋아져요.' });
    } else if (relation === 'love') {
      items.push({ title: '연인으로서', hard: `종합 ${score}점`, easy: bump ? "다툴 때는 '너 때문에' 대신 '나는 이렇게 느꼈어'로 말해 보세요. 싸움이 반으로 줄어요." : '둘이 있을 때 편안한 사이예요. 그 편안함을 당연하게 여기지 말고 고맙다는 말을 자주 해 주세요.' });
    }
    return { score, grade: gradeOf(score), items, nA, nB };
  }

  function gradeOf(s) {
    if (s >= 85) return { label: '찰떡궁합', emoji: '💖', easy: '떡과 꿀처럼 잘 어울려요!' };
    if (s >= 72) return { label: '좋은 궁합', emoji: '😊', easy: '서로 도우며 잘 지낼 수 있어요.' };
    if (s >= 60) return { label: '노력하면 좋은 궁합', emoji: '🌱', easy: '조금씩 맞춰 가면 점점 좋아져요.' };
    return { label: '연습이 필요한 궁합', emoji: '🧭', easy: "다른 점이 많아요. 서로의 '사용 설명서'를 알아 두면 훨씬 편해져요." };
  }

  /* ────────────────────────── AI에게 보내는 사주 자료 ────────────────────────── */
  const KIND_LABEL = {
    personal: '개인 사주·운세',
    counsel: '개인 고민 상담',
    career: '이직 · 직업운 상담',
    money: '재물 · 금전운 상담',
    reunion: '재회 상담',
    annual: '신년운세 (연도별 운세)',
    love: '애정 궁합 (연인·부부)',
    family: '가족 궁합',
    business: '사업 파트너 궁합',
  };

  function personBrief(a) {
    const p = a.input;
    const r = a.r;
    const pd = r.pillarDetails;
    const label = { year: '연', month: '월', day: '일', hour: '시' };
    const kind = p.calendar === 'lunar' ? `음력${p.leap ? ' 윤달' : ''}` : '양력';
    const birth = `${kind} ${r.solar.year}.${pad2(r.solar.month)}.${pad2(r.solar.day)} ${p.hourUnknown ? '태어난 시간 모름' : `${pad2(p.hour)}:${pad2(p.minute)}`}`;
    const daeun = r.daeun.current;
    const lines = [];
    lines.push(`### ${a.name || '이름 없음'} (${p.gender}, ${birth}, 만 ${r.currentAge}세)`);
    lines.push(`- 사주: ${a.keys.map((k) => `${label[k]} ${r.pillars[k]}(${pd[k].stemKo}${pd[k].branchKo})`).join(' · ')}${p.hourUnknown ? ' — 시주는 없음(시간 모름)' : ''}`);
    lines.push(`- 일간: ${r.dayStem}(${pd.day.stemKo}) ${a.dm.el} — ${a.dm.name}`);
    lines.push(`- 오행 개수(${a.total}글자): ${ELEMENTS.map((e) => `${e}${a.counts[e]}`).join(' ')}${a.missing.length ? ` (없는 오행: ${a.missing.join('·')})` : ' (다섯 오행 모두 있음)'}`);
    lines.push(`- 십성: ${a.keys.map((k) => `${label[k]} ${r.tenGods[k].stem}/${r.tenGods[k].branch}`).join(' · ')}`);
    lines.push(`- 12운성: ${a.keys.map((k) => `${label[k]} ${r.stages[k]}`).join(' · ')}`);
    lines.push(`- ${r.annual ? `${r.currentYear}년 기준 대운` : '현재 대운'}: ${daeun ? `${daeun.startAge}~${daeun.endAge}세 ${daeun.ganzhi} (${daeun.stemTenGod}/${daeun.branchTenGod}, ${daeun.stage12})` : '계산 범위 밖'}`);
    lines.push('');
    lines.push('#### 흐름');
    lines.push(`- 세운: ${r.seyun.filter((s) => Math.abs(s.year - r.currentYear) <= 2).map((s) => `${s.year} ${s.ganzhi}(${s.tenGodStem}/${s.tenGodBranch})${s.year === r.currentYear ? (r.annual ? ' ★기준 연도' : ' ★올해') : ''}`).join(' · ')}`);
    lines.push(`- ${r.annual ? `${r.currentYear}년 1~12월 월운(양력)` : '앞으로 12달 월운(양력)'}: ${a.months.map((m) => `${m.label} ${m.ganzhi}(${m.stemTenGod}/${m.branchTenGod}, ${m.stage12})`).join(' · ')}`);
    lines.push('');
    lines.push('#### 참고값 (계산기 추정 — 단정하지 말고 "~로 보여요" 정도로만)');
    lines.push(`- 신강약: ${a.strength} (${r.advanced.dayStrength.score}점) / 격국: ${r.advanced.geukguk} / 용신 후보: ${r.advanced.yongsin.join(', ') || '-'}`);
    const rel = r.branchRelations;
    const relTxt = ['육합', '삼합', '방합', '충', '형', '파', '해', '원진']
      .filter((k) => rel[k] && rel[k].length)
      .map((k) => `${k} ${rel[k].join(', ')}`)
      .join(' / ') || '특이한 합·충 없음';
    lines.push(`- 원국 안의 지지 관계: ${relTxt}`);
    if (r.stemRelations.합.length || r.stemRelations.충.length) lines.push(`- 천간 관계: ${[...r.stemRelations.합.map((s) => s + ' 합'), ...r.stemRelations.충.map((s) => s + ' 충')].join(', ')}`);
    lines.push(`- 공망: ${r.gongmang.join(', ')}`);
    return lines.join('\n');
  }

  /* ────────────────────────── 더 맞춤 2칸 (v2.3.34) ──────────────────────────
     결혼·연애 상태와 지금 하는 일 — 고르면 그 상황에 어긋나는 말(기혼자에게 새 연애운,
     자영업자에게 이직 권하기 등)이 나오지 않게 분기한다. '선택 안 함'이면 기존과 같다. */
  const PROFILE_MARITAL = [
    { key: 'none', label: '선택 안 함' },
    { key: 'single', label: '미혼·연애 안 함' },
    { key: 'dating', label: '연애 중' },
    { key: 'married', label: '기혼·결혼 생활 중' },
    { key: 'divorced', label: '이혼' },
    { key: 'widowed', label: '사별' },
  ];
  const PROFILE_JOB = [
    { key: 'none', label: '선택 안 함' },
    { key: 'employee', label: '직장인' },
    { key: 'selfemp', label: '자영업·프리랜서' },
    { key: 'homemaker', label: '주부·살림' },
    { key: 'student', label: '학생' },
    { key: 'jobseeker', label: '구직 중·쉬는 중' },
    { key: 'retired', label: '은퇴' },
  ];
  function normalizeProfile(p) {
    const o = p || {};
    const m = PROFILE_MARITAL.some((x) => x.key === o.marital) ? o.marital : 'none';
    const j = PROFILE_JOB.some((x) => x.key === o.job) ? o.job : 'none';
    return { marital: m, job: j };
  }
  function profileLabel(p) {
    const n = normalizeProfile(p);
    const m = PROFILE_MARITAL.find((x) => x.key === n.marital);
    const j = PROFILE_JOB.find((x) => x.key === n.job);
    return { marital: n.marital === 'none' ? '' : (m ? m.label : ''), job: n.job === 'none' ? '' : (j ? j.label : '') };
  }
  /** 고른 값이 있을 때만 AI 자료에 한 줄로 넣는다 (어긋나는 표현 금지 안내 포함) */
  function profileBrief(p) {
    const l = profileLabel(p);
    const lines = [];
    if (l.marital) {
      const ban = l.marital === '기혼·결혼 생활 중' ? '새 연애운·새 인연 만나기·결혼 권하기 같은 표현은 쓰지 않는다'
        : l.marital === '연애 중' ? '결혼을 이미 한 사람처럼 말하지 않는다. 지금 관계를 깊게／오래 가게 하는 쪽으로 말한다'
        : l.marital === '미혼·연애 안 함' ? '배우자가 있다는 전제로 말하지 않는다'
        : l.marital === '이혼' ? '이미 결혼을 한 사람처럼 새 결혼을 권하지 않는다. 다시 인연을 열 때의 기준으로 말한다'
        : '이미 배우자와 사별한 사람이다. 새 인연을 권하더라도 마음을 먼저 다독이며 조심스럽게 말한다';
      lines.push(`- 결혼·연애 상태: ${l.marital} — ${ban}.`);
    }
    if (l.job) {
      const ban = l.job === '자영업·프리랜서' ? '이직·회사 옮기기 권유는 쓰지 않는다. 사업·일터를 넓히거나 방향을 바꾸는 쪽으로 말한다'
        : l.job === '직장인' ? '지금 회사에 다니는 사람이다. 이직·승진·자리 이동을 함께 다룬다'
        : l.job === '주부·살림' ? '이직·직장을 전제로 말하지 않는다. 살림·가정 안의 일이나 다시 일을 시작할 때의 기준으로 말한다'
        : l.job === '학생' ? '이직·직장을 전제로 말하지 않는다. 진로·공부·첫 일자리 기준으로 말한다'
        : l.job === '구직 중·쉬는 중' ? '이직보다 새 자리를 찾는 중이다. 구직·면접·쉬어 가는 시간으로 말한다'
        : '은퇴한 사람이다. 이직·취업 권유는 쓰지 않는다. 은퇴 후 활동·나눔·여유의 기준으로 말한다';
      lines.push(`- 지금 하는 일: ${l.job} — ${ban}.`);
    }
    return lines.join('\n');
  }

  /** 여러 사람의 사주 자료 + 궁합 근거를 하나의 글로 (profile: 더 맞춤 2칸 — 선택) */
  function buildBrief(people, kind, profile) {
    const parts = [];
    parts.push(`# 상담 종류: ${KIND_LABEL[kind] || '사주 상담'}`);
    parts.push(`오늘 날짜: ${people[0].r.today.year}년 ${people[0].r.today.month}월 ${people[0].r.today.day}일 (이미 지난 달은 권하지 말 것)`);
    if (people[0].r.annual) {
      const ay = people[0].r.currentYear, agz = people[0].r.yearGanzhi;
      parts.push(`기준 연도: ${ay}년 ${koHanja(agz)}(${agz}) — 이 해의 세운과 1~12월 월운, 그해에 서 있는 대운으로 풀이하는 신년운세다. '올해'는 ${ay}년을 뜻한다.`);
    }
    const pb = profileBrief(profile);
    if (pb) { parts.push('# 내담자 상황 (내담자가 직접 고른 값 — 어긋나는 표현 금지)'); parts.push(pb); }
    parts.push('');
    parts.push('# 사주 자료');
    for (const a of people) parts.push(personBrief(a) + '\n');
    if (people.length > 1) {
      const lines = [];
      for (let i = 0; i < people.length; i++) {
        for (let j = i + 1; j < people.length; j++) {
          const p = pairReading(people[i], people[j], kind === 'family' ? 'family' : kind === 'business' ? 'business' : 'love');
          lines.push(`- ${p.nA} & ${p.nB}: 규칙 점수 ${p.score}점 — ${p.items.map((x) => x.hard).join(' | ')}`);
        }
      }
      parts.push('## 규칙으로 계산한 궁합 참고');
      parts.push(lines.join('\n'));
    }
    return parts.join('\n');
  }

  /* ────────────────────────── AI 없이 보는 기본 풀이 ────────────────────────── */
  function basicReading(a) {
    const n = a.name || '이분';
    const r = a.r;
    const sy = a.seyun;
    const out = [];
    out.push({
      title: `${a.dm.pic} ${n}님은 '${a.dm.name}' 같은 사람`,
      body: a.dm.easy,
    });
    const strongTxt = a.strong.map((e) => `${EL_INFO[e].name}(${EL_INFO[e].word})`).join(', ');
    let elTxt = `사람 마음속에는 나무·불·흙·쇠·물 다섯 가지 힘이 있어요. ${n}님은 ${strongTxt}, 이 기운이 가장 많아요.`;
    if (a.missing.length) elTxt += ` 그런데 ${a.missing.map((e) => EL_INFO[e].name).join(', ')}의 힘은 거의 없어요. 없는 힘은 생활 습관으로 채울 수 있어요: ${a.missing.map((e) => `${EL_INFO[e].emoji} ${EL_INFO[e].act}`).join(' / ')}. 행운의 색은 ${a.missing.map((e) => EL_INFO[e].color).join(', ')}이에요.`;
    else elTxt += ' 다섯 가지 힘이 모두 있어서 골고루 균형 잡힌 편이에요.';
    out.push({ title: '🎨 내 안의 다섯 가지 힘', body: elTxt });
    if (sy) {
      const g = TEN_GOD_EASY[sy.tenGodStem], b = TEN_GOD_EASY[sy.tenGodBranch];
      let t = `${r.currentYear}년은 겉으로 '${g.tag}' — ${g.easy}`;
      if (b && b.tag !== g.tag) t += ` 속으로는 '${b.tag}' — ${b.easy}`;
      t += ` 기운의 세기는 ${STAGE_EASY[sy.stage12] || sy.stage12}입니다.`;
      out.push({ title: r.annual ? `📅 ${r.currentYear}년 ${r.yearGanzhi}` : `📅 ${r.currentYear}년 올해`, body: t });
    }
    if (r.daeun.current) {
      const d = r.daeun.current;
      out.push({
        title: `🛤️ 10년 큰 흐름 (${d.startAge}~${d.endAge}세)`,
        body: `${d.ganzhi} 대운이에요. 겉으로 '${TEN_GOD_EASY[d.stemTenGod]?.tag || '-'}', 속으로 '${TEN_GOD_EASY[d.branchTenGod]?.tag || '-'}'의 10년이고, ${STAGE_EASY[d.stage12] || d.stage12}.`,
      });
    }
    const good = a.months.filter((m) => ['정관', '정인', '정재', '식신'].includes(m.stemTenGod)).slice(0, 4);
    if (good.length) out.push({ title: r.annual ? `🗓️ ${r.currentYear}년에 힘을 내기 좋은 달` : '🗓️ 앞으로 힘을 내기 좋은 달', body: `${good.map((m) => m.label).join(', ')}이 비교적 순하게 흘러가는 달이에요. 중요한 결정이나 시작은 이때 해 보세요.` });
    const habit = a.missing.length ? a.missing : a.strong;
    out.push({
      title: '✅ 오늘부터 할 수 있는 작은 숙제',
      body: `① ${EL_INFO[habit[0]].act.split(',')[0].trim()} ② 고민을 종이에 한 줄로 적어 보기 ③ 믿을 수 있는 사람 한 명에게 이야기하기.`,
    });
    return out;
  }

  /* ────────────────────────── 생년월일·시간 숫자 입력 파싱 ────────────────────────── */
  // 달력 피커(과거 연도를 거슬러 넘겨야 하는 것) 대신 숫자만 치게 하고,
  // 여기서 한 가지 형식으로 정리한다. 19850415 / 1985-04-15 / 1985.4.5 → 1985-04-15
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  /**
   * @param {string} text 내담자가 친 글자
   * @param {{calendar?: 'solar'|'lunar'}} opt 음력이면 그 달의 날수 대신 1~30으로만 본다
   * @returns {{ok: true, year: number, month: number, day: number, normalized: string, calendar: string}
   *          | {ok: false, error: string}}
   */
  function parseBirthDate(text, opt) {
    const calendar = opt && opt.calendar === 'lunar' ? 'lunar' : 'solar';
    const raw = String(text == null ? '' : text).trim();
    if (!raw) return { ok: false, error: '생년월일을 넣어 주세요.' };

    const digits = raw.replace(/[^0-9]/g, '');
    if (!digits) return { ok: false, error: '생년월일을 숫자로 넣어 주세요. 예: 19850415' };

    let y, m, d;
    const parts = raw.split(/[^0-9]+/).filter((s) => s !== '');
    if (digits.length === 8 && (parts.length === 1 || parts.length === 3)) {
      y = Number(digits.slice(0, 4));
      m = Number(digits.slice(4, 6));
      d = Number(digits.slice(6, 8));
    } else if (parts.length === 3) {
      y = Number(parts[0]); m = Number(parts[1]); d = Number(parts[2]);
    } else {
      return { ok: false, error: '생년월일을 8자리 숫자로 넣어 주세요. 예: 19850415' };
    }

    if (!Number.isInteger(y) || y < 1900 || y > 2099) {
      return { ok: false, error: `연도는 1900~2099년 사이로 넣어 주세요. (넣으신 값: ${raw})` };
    }
    if (!Number.isInteger(m) || m < 1 || m > 12) {
      return { ok: false, error: `달은 1~12 사이로 넣어 주세요. (넣으신 값: ${raw})` };
    }
    const last = calendar === 'lunar' ? 30 : daysInMonth(y, m);
    if (!Number.isInteger(d) || d < 1 || d > last) {
      return {
        ok: false,
        error: calendar === 'lunar'
          ? `${y}년 음력 ${m}월은 1~30일 사이로 넣어 주세요. (넣으신 값: ${raw})`
          : `${y}년 ${m}월은 ${last}일까지예요. (넣으신 값: ${raw})`,
      };
    }
    return { ok: true, year: y, month: m, day: d, normalized: `${y}-${pad2(m)}-${pad2(d)}`, calendar };
  }

  /**
   * 태어난 시간 파싱. 빈 칸은 '시간 모름'으로 본다.
   * 0930 · 930 · 09:30 · 9 · 2145 → {ok:true, hour, minute, normalized:'09:30'}
   * @returns {{ok: true, unknown: boolean, hour: number, minute: number, normalized: string} | {ok: false, error: string}}
   */
  function parseBirthTime(text) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw) return { ok: true, unknown: true, hour: 12, minute: 0, normalized: '' };

    const digits = raw.replace(/[^0-9]/g, '');
    if (!digits) return { ok: false, error: '태어난 시간을 숫자로 넣어 주세요. 예: 0930' };
    if (digits.length > 4) return { ok: false, error: '시간은 숫자 4자리까지 넣을 수 있어요. 예: 0930' };

    let h, m;
    if (/[:.]/.test(raw)) {
      const p = raw.split(/[:.]/);
      h = Number((p[0] || '').replace(/[^0-9]/g, ''));
      m = Number((p[1] || '0').replace(/[^0-9]/g, '') || 0);
    } else if (digits.length === 4) {
      h = Number(digits.slice(0, 2));
      m = Number(digits.slice(2, 4));
    } else if (digits.length === 3) {
      h = Number(digits.slice(0, 1));
      m = Number(digits.slice(1, 3));
    } else {
      h = Number(digits);
      m = 0;
    }

    if (!Number.isInteger(h) || h < 0 || h > 23) {
      return { ok: false, error: '시간은 0시~23시 사이로 넣어 주세요. 예: 0930 (오전 9시 30분)' };
    }
    if (!Number.isInteger(m) || m < 0 || m > 59) {
      return { ok: false, error: '분은 0분~59분 사이로 넣어 주세요. 예: 0930' };
    }
    return { ok: true, unknown: false, hour: h, minute: m, normalized: `${pad2(h)}:${pad2(m)}` };
  }

  /* ────────────────────────── 12시진 ────────────────────────── */
  /**
   * 12시진 — 두 시간씩 묶은 옛 시간 단위.
   * 대표 시각은 그 시진의 한가운데(짝수 정시)로 잡아 시주(時柱)가 어긋나지 않게 한다.
   *  · 묘시 05:00~06:59 → 06:00 (卯)
   *  · 자시 23:00~00:59 → 00:00 (子) — 날짜는 넣은 그대로 두고 조자시로 본다
   */
  const SIJIN = [
    { key: '자', branch: '子', name: '자시', range: '23:00~00:59', hour: 0, minute: 0, night: true },
    { key: '축', branch: '丑', name: '축시', range: '01:00~02:59', hour: 2, minute: 0 },
    { key: '인', branch: '寅', name: '인시', range: '03:00~04:59', hour: 4, minute: 0 },
    { key: '묘', branch: '卯', name: '묘시', range: '05:00~06:59', hour: 6, minute: 0 },
    { key: '진', branch: '辰', name: '진시', range: '07:00~08:59', hour: 8, minute: 0 },
    { key: '사', branch: '巳', name: '사시', range: '09:00~10:59', hour: 10, minute: 0 },
    { key: '오', branch: '午', name: '오시', range: '11:00~12:59', hour: 12, minute: 0 },
    { key: '미', branch: '未', name: '미시', range: '13:00~14:59', hour: 14, minute: 0 },
    { key: '신', branch: '申', name: '신시', range: '15:00~16:59', hour: 16, minute: 0 },
    { key: '유', branch: '酉', name: '유시', range: '17:00~18:59', hour: 18, minute: 0 },
    { key: '술', branch: '戌', name: '술시', range: '19:00~20:59', hour: 20, minute: 0 },
    { key: '해', branch: '亥', name: '해시', range: '21:00~22:59', hour: 22, minute: 0 },
  ];

  /**
   * 시진 이름(자·축·묘시·子 …)을 대표 시각으로 바꾼다.
   * @returns {{ok:true, key, branch, name, range, hour, minute, normalized} | {ok:false, error}}
   */
  function parseSiJin(key) {
    const s = String(key == null ? '' : key).trim();
    if (!s) return { ok: false, error: '시진을 골라 주세요.' };
    const hit = SIJIN.find((x) => x.key === s || x.branch === s || x.name === s || x.name === s.replace(/시$/, '') + '시');
    if (!hit) return { ok: false, error: '없는 시진이에요. 자·축·인·묘·진·사·오·미·신·유·술·해 가운데 하나를 골라 주세요.' };
    return {
      ok: true, key: hit.key, branch: hit.branch, name: hit.name, range: hit.range,
      hour: hit.hour, minute: hit.minute,
      normalized: `${pad2(hit.hour)}:${pad2(hit.minute)}`,
    };
  }

  /** 입력 칸에 치는 동안 자동으로 1985-04-15 모양으로 만들어 준다 (숫자만 남기고 다듬기) */
  function formatBirthDateInput(text) {
    const digits = String(text == null ? '' : text).replace(/[^0-9]/g, '').slice(0, 8);
    if (digits.length <= 4) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
  }

  /* ────────────────────────── 내보내기 ────────────────────────── */
  const Saju = {
    STEMS, STEMS_KO, BRANCHES, BRANCHES_KO, ANIMALS, ELEMENTS,
    EL_INFO, DAY_MASTER, TEN_GOD_EASY, STAGE_EASY, KIND_LABEL,
    solarToLunar, lunarToSolar, termsOfYear, termInstant, sunLongitude, todayKST,
    fourPillars, tenGod, stage12, compute, analyze, yearGanzhi, koHanja,
    upcomingMonths, yearMonths, pairReading, buildBrief, personBrief, basicReading,
    parseBirthDate, parseBirthTime, formatBirthDateInput,
    SIJIN, parseSiJin, monthSignal,
    TIME_ADJUST, TIME_ADJUST_GROUP, JASI_MODES, DEFAULT_CALC,
    timeAdjustInfo, normalizeCalcOptions, calcBasisText,
    branchRel, PROFILE_MARITAL, PROFILE_JOB, normalizeProfile, profileLabel, profileBrief,
  };

  root.Saju = Saju;
  if (typeof module !== 'undefined' && module.exports) module.exports = Saju;
})(typeof window !== 'undefined' ? window : globalThis);
