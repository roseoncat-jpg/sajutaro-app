/*!
 * promo.js — 홍보 글(스레드·인스타·블로그) 생성기 (v2.0)
 * ---------------------------------------------------------------------------
 *  · 예시 프롬프트 5종, 채널 4종(스레드 타래·스레드 한 줄·인스타·블로그/지식iN),
 *    생성 개수 1~5안, 글 끝 링크를 다룹니다.
 *  · AI 지침에 'AI티 금칙'을 넣고, 브랜드명·상담사 닉네임을 자연스럽게 반영합니다.
 *  · API 키가 없어도 흐름을 볼 수 있게 데모 문구를 만들 수 있습니다.
 * ---------------------------------------------------------------------------
 */
(function (root) {
  'use strict';

  const PRESETS = [
    { id: 'mu-to', label: '무토 일간 후킹', text: '오늘의 무토(戊土) 일간 하루를 후킹을 넣어서 써 줘. 큰 산 같은 사람이 오늘 어떻게 움직이면 좋은지, 짧고 세게.' },
    { id: 'love-free', label: '연애운 무료상담 유도', text: '이번 주 연애운 무료상담으로 이어지는 글을 써 줘. 상대 마음이 궁금한 사람이 댓글을 달고 싶어지게.' },
    { id: 'money', label: '재물운 상담 유도', text: '올해 돈이 새는 사람의 특징을 짚고, 재물운 상담으로 자연스럽게 이어지는 글을 써 줘.' },
    { id: 'job', label: '이직 고민 공감', text: '이직을 앞두고 밤에 잠 못 드는 사람에게 말을 거는 글. 위로를 먼저 하고, 사주로 언제 움직이면 좋은지 짧게.' },
    { id: 'daily', label: '오늘의 한 줄', text: '오늘 하루를 정리하는 짧은 사주 한 줄. 저장하고 싶은 말로.' },
  ];

  const CHANNELS = [
    {
      id: 'thread', name: '스레드 · 타래', short: '스레드(타래)',
      guide: '스레드 타래 형식으로 쓴다. 첫 글은 3~4줄로 후킹하고, 둘째 글은 이어지는 내용으로 쓴다. 두 글은 "1/2" "2/2" 표시로 나눠 쓴다.',
      demo: true,
    },
    {
      id: 'thread_single', name: '스레드 · 한 줄글', short: '스레드',
      guide: '스레드 한 줄글 형식으로 쓴다. 5~9줄, 1~2문장마다 줄을 바꾸고 마지막에 한 줄 여운을 남긴다.',
    },
    {
      id: 'insta', name: '인스타그램 · 캡션', short: '인스타',
      guide: '인스타그램 캡션 형식으로 쓴다. 첫 두 줄에서 멈추게 하고, 짧은 문단 4~6개, 마지막에 해시태그 5~8개를 붙인다.',
    },
    {
      id: 'blog', name: '블로그 · 지식iN', short: '블로그',
      guide: '블로그·지식iN 답변 형식으로 쓴다. 소제목 없이 문단으로만, 700~1,000자. 질문에 답하듯 시작하고 중간에 사주 근거를 한 번만 짚는다.',
    },
  ];

  const ANGLES = [
    { id: 1, name: '1안', style: '후킹 강한 글', guide: '첫 문장에서 바로 멈추게 하는 후킹으로 시작한다. 짧고 세게, 마지막에 여운을 남긴다.' },
    { id: 2, name: '2안', style: '공감형', guide: '읽는 사람의 마음을 먼저 알아주는 공감형으로 쓴다. "그 마음 알아요" 같은 말로 시작해 천천히 이끈다.' },
    { id: 3, name: '3안', style: '정보형', guide: '사주 지식 한 가지를 쉽게 풀어 주는 정보형으로 쓴다. 오늘 바로 써 볼 수 있는 팁 하나를 남긴다.' },
    { id: 4, name: '4안', style: '사례형', guide: '흔한 장면 하나를 예로 드는 사례형으로 쓴다. 특정인을 알아볼 수 있는 단서는 쓰지 않는다.' },
    { id: 5, name: '5안', style: '질문형', guide: '질문으로 시작해 댓글로 답하고 싶게 만드는 질문형으로 쓴다. 마지막 문장도 질문으로 맺는다.' },
  ];

  /* AI티 금칙 — 사용자가 정한 기준을 그대로 지침에 넣는다 */
  const RULES = [
    '문장 끝에 "~가깝습니다", "~가깝다"를 쓰지 않는다.',
    '"구간"이라는 말 대신 "기간"이나 "시기"를 쓴다.',
    '"오히려", "단순히"는 되도록 쓰지 않는다.',
    '1~2문장마다 줄을 바꿔 폰에서 읽기 쉽게 쓴다.',
    'AI가 쓴 티가 나는 말("~에 대해 알아보겠습니다", "~라고 할 수 있습니다", "결론적으로")을 쓰지 않는다.',
    '이모지는 문장마다 남발하지 않고, 채널에 맞게 0~3개만 쓴다.',
    '사람이 말하듯 자연스럽게 쓴다. 번역투와 보고서체를 쓰지 않는다.',
    '상담을 유도하되 겁을 주거나 단정하지 않는다. 병·사고·이별을 단정하지 않는다.',
    '특정인의 이름·닉네임·채널명·단가를 드러내지 않는다.',
  ];

  function brandName(brand) {
    return (brand && brand.name) || '운명상담실';
  }
  function counselor(brand) {
    return (brand && brand.counselor) || '상담사';
  }
  function channelOf(id) {
    return CHANNELS.find((c) => c.id === id) || CHANNELS[0];
  }

  function system(brand, channelId) {
    const ch = channelOf(channelId);
    return [
      `너는 '${brandName(brand)}'의 ${counselor(brand)}다. 사주·타로 상담을 하는 사람이 SNS에 올릴 홍보 글을 대신 써 준다.`,
      '',
      '## 글의 목적',
      '읽는 사람이 멈춰 읽고, 저장하거나 댓글을 달고, 상담으로 이어지게 한다. 광고 티가 나지 않게, 정보와 다정함으로 이끈다.',
      '',
      '## 채널 형식',
      ch.guide,
      '',
      '## 꼭 지킬 것 (AI티 금칙)',
      ...RULES.map((r, i) => `${i + 1}. ${r}`),
      '',
      '## 하지 않는 것',
      '- 상담을 강요하지 않는다. "지금 상담하세요" 대신 "궁금하면 편하게 물어보세요"로 쓴다.',
      '- 가격·할인·링크를 여러 번 반복하지 않는다. 링크는 글 끝에 한 번만.',
      '- 사주 용어를 늘어놓지 않는다. 쉬운 말로 먼저 쓰고, 필요하면 괄호로 한 번만.',
      '- 다른 사람의 글을 베끼지 않는다.',
      '',
      '## 분량',
      ch.id === 'thread' ? '두 글을 합쳐 420~650자. 첫 글 3~4줄, 둘째 글 3~5줄.' :
        ch.id === 'insta' ? '캡션 350~550자 + 해시태그.' :
        ch.id === 'blog' ? '700~1,000자, 4~6문단.' : '250~420자, 5~9줄.',
      '제목이나 설명을 따로 붙이지 말고, 올릴 글 자체만 쓴다.',
    ].join('\n');
  }

  function user({ prompt, channelId, angle, link, brand }) {
    const ch = channelOf(channelId);
    const a = ANGLES.find((x) => x.id === angle) || ANGLES[0];
    return [
      `# 쓸 글의 방향 (${a.name} · ${a.style})`,
      a.guide,
      '',
      '# 요청',
      (prompt || '').trim() || '오늘의 사주 한 줄로, 상담으로 이어지는 짧은 글',
      '',
      '# 채널',
      ch.name,
      '',
      '# 상담실',
      `${brandName(brand)} · ${counselor(brand)}`,
      '',
      '# 링크',
      (link || '').trim() ? `글 맨 끝에 이 링크를 한 번만 자연스럽게 넣는다: ${link.trim()}` : '(링크 없음 — 넣지 않는다)',
      '',
      '# 지금 날짜',
      (function () { const t = root.Saju ? root.Saju.todayKST() : { year: 2026, month: 1, day: 1 }; return `${t.year}년 ${t.month}월 ${t.day}일`; })(),
    ].join('\n');
  }

  /* ─────────────── 데모 문구 (API 키 없이 흐름 체험) ─────────────── */
  function cta(brand, link) {
    const l = (link || '').trim();
    if (l) return `\n\n궁금한 건 편하게 물어보세요.\n${l}`;
    return `\n\n궁금하면 ${brandName(brand)}에서 편하게 물어보세요.`;
  }

  function demo({ brand, prompt, channelId, count, link }) {
    const name = brandName(brand);
    const who = counselor(brand);
    const ch = channelOf(channelId);
    const bodies = {
      thread: [
        `큰 산 같은 사람이 있습니다.\n\n무토(戊土) 일간은 쉽게 흔들리지 않아요.\n그런데 그런 사람일수록 혼자 다 짊어지고 있다는 말을 못 합니다.\n\n오늘은 한 사람에게 "나 좀 힘들어"라고 말해 보세요.`,
        `"요즘 왜 이렇게 무거울까."\n\n무토는 흙의 기운이라 받쳐 주는 힘이 세요.\n받쳐 주기만 하다 보면 정작 내 몸이 먼저 무거워집니다.\n\n오늘은 내 몫을 하나 덜어 내 보세요.`,
        `흙은 물을 만나면 단단해지고, 나무를 만나면 부드러워집니다.\n\n오늘 무토 일간에게 필요한 건 더 버티는 게 아니라, 한 번 기대 보는 일이에요.\n\n${who}가 오늘 하루를 봐 드립니다.`,
      ],
      thread_single: [
        `오늘은 유난히 마음이 무거운 날입니다.\n\n무토 일간은 원래 잘 버티는 사람이에요.\n버티는 게 습관이라 힘들다는 말이 늦게 나옵니다.\n\n오늘 하나만 기억하세요.\n기대도 실력이라는 것.`,
        `"괜찮아요"를 자주 말하는 사람일수록 안이 더 뜨겁습니다.\n\n오늘은 그 한마디를 잠깐 내려놓고\n"나 지금 좀 힘들어"라고 말해 보세요.\n\n그 한마디가 하루를 바꿉니다.`,
        `사주는 미래를 정하는 책이 아닙니다.\n\n지금 내가 어디서 막혀 있는지 알려 주는 지도예요.\n막힌 곳을 알면 피해 갈 수 있고, 피해 가면 하루가 가벼워집니다.\n\n오늘 하루, 어디서 막히셨나요?`,
      ],
      insta: [
        `요즘 자꾸 무거운 마음이 드시나요?\n\n그건 게을러서가 아니라,\n혼자 너무 많이 버텨 왔기 때문일 수 있어요.\n\n무토 일간은 흙처럼 묵직하게 사람을 받쳐 줍니다.\n대신 자기 마음은 잘 꺼내지 않아요.\n\n오늘은 한 사람에게 기대 보세요.\n기대는 약함이 아니라 신뢰예요.\n\n#사주 #무토 #오늘의운세 #마음위로 #사주상담`,
      ],
      blog: [
        `요즘 마음이 무겁다는 말을 자주 듣습니다.\n\n사주에서 보면 무토(戊土) 일간은 큰 산처럼 묵직하게 사람을 받쳐 주는 사람입니다. 그런데 그런 사람일수록 자기 마음은 잘 꺼내지 않아요. 버티는 게 습관이 되어서, 힘들다는 말이 늦게 나옵니다.\n\n오늘은 한 사람에게 "나 좀 힘들어"라고 말해 보세요. 그 한마디가 하루의 무게를 절반으로 줄여 줍니다.\n\n사주는 미래를 정하는 책이 아니라, 지금 내가 어디서 막혀 있는지 알려 주는 지도입니다. 막힌 곳을 알면 피해 갈 수 있어요.\n\n궁금한 것이 있으면 ${name}에서 편하게 물어보세요.`,
      ],
    };
    const list = bodies[ch.id] || bodies.thread_single;
    const n = Math.max(1, Math.min(Number(count) || 3, 5));
    const out = [];
    for (let i = 0; i < n; i++) {
      const base = list[i % list.length];
      let text = base + cta(brand, link);
      if (ch.id === 'thread') text = splitThread(text);
      out.push({ title: `${ANGLES[i].name} · ${ANGLES[i].style}`, text, demo: true });
    }
    return out;
  }

  function splitThread(text) {
    // 타래: 앞 절반을 1/2, 뒤 절반을 2/2로 나눈다
    const parts = String(text).split('\n\n').filter((x) => x.trim());
    if (parts.length < 2) return text;
    const mid = Math.ceil(parts.length / 2);
    const a = parts.slice(0, mid).join('\n\n');
    const b = parts.slice(mid).join('\n\n');
    return `${a}\n\n1/2\n\n———\n\n${b}\n\n2/2`;
  }

  const Promo = { PRESETS, CHANNELS, ANGLES, RULES, system, user, demo, channelOf, splitThread, brandName, counselor };
  root.Promo = Promo;
  if (typeof module !== 'undefined' && module.exports) module.exports = Promo;
})(typeof window !== 'undefined' ? window : globalThis);
