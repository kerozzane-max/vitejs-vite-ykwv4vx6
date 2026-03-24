import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';

const C = {
  bg: '#F5F7FA',
  card: '#FFFFFF',
  border: '#EAEEF4',
  text: '#2D3748',
  sub: '#8896A6',
  신관: '#DDEEFF',
  신관t: '#4A7FC1',
  본관: '#D9F5E8',
  본관t: '#2E9E68',
  별관: '#EDE8FA',
  별관t: '#7059C4',
  외래: '#FFF0DC',
  외래t: '#C47A20',
  BID: { bg: '#E6F0FF', t: '#3A6FC4' },
  QD: { bg: '#E4F8EE', t: '#28A164' },
  주3회: { bg: '#EDE8FA', t: '#6B52BF' },
  주2회: { bg: '#FFFAE0', t: '#B89400' },
  '중단/보류': { bg: '#FFE8EA', t: '#C44850' },
  ptC: '#3A6FC4',
  otC: '#28A164',
  totC: '#7059C4',
  bars: [
    '#A8C4E8',
    '#B8DFC8',
    '#C8B8F0',
    '#F0C8A8',
    '#F0D890',
    '#B8E8F8',
    '#F8D0C0',
  ],
};

const PT_PRICE = {
  N: { f: '중추신경계발달재활치료-NDT', p: 22130, x: false },
  M: { f: '매트 및 이동치료', p: 17970, x: false },
  G: { f: '보행치료 Gait Training', p: 17180, x: false },
  RG: { f: '재활기능치료-보행치료(로봇)', p: 30780, x: false },
  F: { f: '기능적전기자극치료', p: 18000, x: false },
  C: { f: '복합운동치료(1일당)', p: 8860, x: false },
  도수1: { f: '도수치료(30분)', p: 50000, x: true },
  도수2: { f: '도수치료(일반)', p: 70000, x: true },
  도수3: { f: '도수치료(심화)', p: 100000, x: true },
  도수: { f: '도수치료(기본)', p: 30000, x: true },
  페인: { f: '페인스크램블러', p: 50000, x: true },
  고압산소: { f: '고압산소치료', p: 20000, x: true },
};
const OT_PRICE = {
  S: { f: 'OT 기본치료', p: 14650 },
  A: { f: 'OT 일상생활동작훈련', p: 14630 },
  C: { f: 'OT 복합운동치료', p: 10120 },
  V: { f: 'OT 인지재활치료', p: 18520 },
  D: { f: 'OT 연하재활치료', p: 17680 },
};

const GASAN = 1.03;
const FL = { B: 'BID', Q: 'QD', 주3: '주3회', 주2: '주2회', X: '중단/보류' };
const FREQ_OPTS = ['B', 'Q', '주3', '주2', 'X'];
const PT_CODES = ['N', 'M', 'G', 'F', 'RG'];
const OT_CODES = ['S', 'C', 'A', 'D', 'V'];
const PAGE_SIZE = 50;
const STORAGE_KEY = 'rehab_v3';
const SNAP_KEY = 'rehab_snapshots';
const EMPTY_FORM = {
  ward: '',
  ins: '건강보험',
  room: '',
  name: '',
  code: '',
  diag: '',
  onset: '',
  pt: [],
  ptFreq: 'Q',
  ot: [],
  otFreq: 'Q',
  memo: '',
};
const SC = ['신관', '본관', '별관'];
const SF = ['BID', 'QD', '주3회', '중단/보류'];
const ALL_BLDS = ['전체', '신관', '본관', '별관', '외래'];
const ALL_FREQS = ['BID', 'QD', '주3회', '주2회', '중단/보류'];

function getBld(w) {
  if (w === '외래') return '외래';
  const s = w.slice(-1);
  if (s === 'C') return '신관';
  if (s === 'A') return '본관';
  if (s === 'B') return '별관';
  return w;
}
function mergeFreq(a, b, pt, ot) {
  // PT 또는 OT 중 한쪽이 없으면(중단/보류 or 처방 없음) QD로 취급
  const ptEmpty = a === 'X' || !a || pt.length === 0;
  const otEmpty = b === 'X' || !b || ot.length === 0;
  if (ptEmpty && otEmpty) return 'X';
  if (ptEmpty || otEmpty) return 'Q'; // 한쪽만 있으면 QD
  // 둘 다 있으면 낮은 빈도(더 제한적인 쪽) 선택
  const o = ['B', 'Q', '주3', '주2', 'X'],
    r = (f) => {
      const i = o.indexOf(f);
      return i < 0 ? 99 : i;
    };
  return r(a) <= r(b) ? a : b;
}
function calcCharge(pt, ot) {
  const pt_ = pt.reduce(
    (s, k) => s + (PT_PRICE[k] ? Math.round(PT_PRICE[k].p * GASAN) : 0),
    0
  );
  const ot_ = ot.reduce(
    (s, k) => s + (OT_PRICE[k] ? Math.round(OT_PRICE[k].p * GASAN) : 0),
    0
  );
  return { ptTotal: pt_, otTotal: ot_, total: pt_ + ot_ };
}
function enrich(p) {
  const m = mergeFreq(p.ptFreq, p.otFreq, p.pt, p.ot);
  return {
    ...p,
    building: getBld(p.ward),
    freqLabel: FL[m] || m,
    charge: calcCharge(p.pt, p.ot),
  };
}
const fmt = (n) => n.toLocaleString();

async function loadStorage() {
  try {
    const r = await window.storage.get(STORAGE_KEY);
    return r ? JSON.parse(r.value) : [];
  } catch {
    return [];
  }
}
async function saveStorage(data) {
  try {
    await window.storage.set(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}
async function loadSnapStorage() {
  try {
    const r = await window.storage.get(SNAP_KEY);
    return r ? JSON.parse(r.value) : [];
  } catch {
    return [];
  }
}
async function saveSnapStorage(data) {
  try {
    await window.storage.set(SNAP_KEY, JSON.stringify(data));
  } catch {}
}

const INIT_DATA = [
  {
    ward: '2C',
    ins: '건강보험',
    room: '201',
    name: '남기순',
    code: 'S0650',
    diag: '외상 경막하 출혈',
    onset: '2024-04-05',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['S', 'A'],
    otFreq: '주3',
    memo: '2024.09.24. 보호자 요청으로 QD→주3회로 변경',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '202',
    name: '이순희',
    code: 'I639',
    diag: 'Rt.hemiplegia d/t MCA inf',
    onset: '2022-12-22',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '2024.12.30부터 BID 처방 변경됨',
  },
  {
    ward: '2C',
    ins: '산재',
    room: '205',
    name: '조원제',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2022-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '207',
    name: '김분옥',
    code: 'G20',
    diag: '파킨슨',
    onset: '2021-11-24',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '207',
    name: '박춘자',
    code: 'I629',
    diag: '상세불명의 두개내출혈',
    onset: '2025-12-17',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['S', 'A', 'D'],
    otFreq: 'Q',
    memo: '보호자분 요청으로 QD 시행',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '208',
    name: '김이순',
    code: 'I610',
    diag: '대뇌반구 피질하의 뇌내출혈',
    onset: '2025-03-12',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '2026.02.24 부터 V 추가됨',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '208',
    name: '김용분',
    code: 'I609',
    diag: '상세불명의 거미막하출혈',
    onset: '20년전',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '208',
    name: '강우두',
    code: 'I639',
    diag: '뇌경색의 후유증',
    onset: '15년전',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '209',
    name: '엄선태',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '8년전',
    pt: [],
    ptFreq: 'X',
    ot: ['S'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2C',
    ins: '의료급여1종',
    room: '209',
    name: '안창근',
    code: 'I619',
    diag: '뇌출혈',
    onset: '2001-01-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2C',
    ins: '보훈보험',
    room: '209',
    name: '이종환',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-04-14',
    pt: ['N', 'N', 'M', 'M', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '의료급여1종',
    room: '209',
    name: '김범수',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '의료급여1종',
    room: '210',
    name: '김삼룡',
    code: 'I608',
    diag: 'SAH(tbi)',
    onset: '2018-11-12',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '211',
    name: '조건제',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2026-01-14',
    pt: ['N', 'N', 'M', 'M'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '211',
    name: '신형근',
    code: 'I6321',
    diag: '기저동맥 뇌경색',
    onset: '2025-11-01',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '211',
    name: '송주환',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2025-11-22',
    pt: ['N', 'N', 'M', 'M'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '211',
    name: '김덕관',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-05-17',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'D', 'D', 'V', 'V'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '의료급여1종',
    room: '211',
    name: '한영현',
    code: 'G821',
    diag: '하반신 마비',
    onset: '2018-01-01',
    pt: ['M'],
    ptFreq: 'Q',
    ot: [],
    otFreq: 'X',
    memo: 'OT 거부 미시행',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '212',
    name: '이상덕',
    code: 'G20',
    diag: '파킨슨병',
    onset: '6년전',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '212',
    name: '신도섭',
    code: 'G211',
    diag: '약물유발 파킨슨증',
    onset: '2018-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '보훈보험',
    room: '212',
    name: '김성택',
    code: 'I639',
    diag: '뇌경색증',
    onset: '2022-05-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '213',
    name: '박옥순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-11-16',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '의료급여1종',
    room: '213',
    name: '김양순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-03-14',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '213',
    name: '강옥점',
    code: 'I691',
    diag: '뇌내출혈 후유증',
    onset: '2024-05-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '215',
    name: '김학남',
    code: 'I609',
    diag: '거미막하출혈',
    onset: '2025-01-13',
    pt: ['N', 'N', 'M', 'M', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '215',
    name: '전성근',
    code: 'I691',
    diag: '뇌내출혈 후유증',
    onset: '2024-06-01',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '215',
    name: '조기순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2026-01-25',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '216',
    name: '김판국',
    code: 'G959',
    diag: 'CVA,SCI',
    onset: '1980-01-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '216',
    name: '이동시',
    code: 'I693',
    diag: '뇌경색의 후유증',
    onset: '2018-01-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '218',
    name: '이종천',
    code: 'G1221',
    diag: '근위축측삭경화증',
    onset: '2025-08-04',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2C',
    ins: '의료급여1종',
    room: '218',
    name: '이헌만',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2020-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2C',
    ins: '건강보험',
    room: '218',
    name: '신재남',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '재활 HOLD',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '301',
    name: '서영자',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2020-04-08',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '의료급여1종',
    room: '301',
    name: '이진자',
    code: 'I609',
    diag: '지주막하출혈',
    onset: '2010-01-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '301',
    name: '황순점',
    code: 'I615',
    diag: 'Rt. PCA inf.',
    onset: '2021-06-01',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '의료급여1종',
    room: '301',
    name: '김혜경',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-03-20',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '자동차보험',
    room: '302',
    name: '안상돌',
    code: 'G822',
    diag: '하반신마비',
    onset: '2024-09-29',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'Q',
    ot: [],
    otFreq: 'X',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '302',
    name: '문향자',
    code: 'I638',
    diag: 'Old CVA',
    onset: '2010-01-01',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: [],
    otFreq: 'X',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '303',
    name: '노정옥',
    code: 'I6350',
    diag: '중대뇌동맥 뇌경색증',
    onset: '2023-05-09',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '보훈-감면90',
    room: '305',
    name: '이상용',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2025-07-12',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '보훈보험',
    room: '305',
    name: '김윤환',
    code: 'I639',
    diag: '뇌경색,우측 편마비',
    onset: '13년전',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '305',
    name: '윤도식',
    code: 'I611',
    diag: '대뇌반구 피질의 뇌내출혈',
    onset: '2026-01-19',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '305',
    name: '조권제',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2023년',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '307',
    name: '김유순B',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2019-01-01',
    pt: ['N', 'N', 'G', 'G'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '307',
    name: '신월자',
    code: 'I607',
    diag: '거미막하출혈 NOS',
    onset: '2023-02-23',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '308',
    name: '전진수',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2023-10-04',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S', 'D', 'D', 'V', 'V'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '308',
    name: '박현기',
    code: 'G959',
    diag: '척수병증 NOS',
    onset: '2026-03-06',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '308',
    name: '김진도',
    code: 'I6318',
    diag: '뇌전동맥 뇌경색증',
    onset: '2024-07-01',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '309',
    name: '최규순',
    code: 'I609',
    diag: 'SAH, Lt. PCA aneurysm',
    onset: '2017-10-20',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '310',
    name: '신동명',
    code: 'I619',
    diag: 'Lt side weakness',
    onset: '2022-09-07',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '의료급여1종',
    room: '310',
    name: '엄기영',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2025-07-01',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '311',
    name: '김판도',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2026-01-06',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '자동차보험',
    room: '313',
    name: '강옥랑',
    code: 'G822',
    diag: '하지마비',
    onset: '2017-01-20',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '315',
    name: '탁봉자',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2025-07-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '320',
    name: '심미자',
    code: 'G931',
    diag: 'CO중독 후 뇌병증',
    onset: '2020-04-18',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '320',
    name: '박덕연',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2025-08-14',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '320',
    name: '손정순',
    code: 'I6340',
    diag: 'Rt.MCA infarction',
    onset: '2020-09-23',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '321',
    name: '강두분',
    code: 'G20',
    diag: '파킨슨병',
    onset: '4년전',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3C',
    ins: '건강보험',
    room: '321',
    name: '김옥남',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '501',
    name: '전순악',
    code: 'M4712',
    diag: '기타 척추증',
    onset: '2024-01-23',
    pt: ['N', 'N', 'G', 'G'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '503',
    name: '최계순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-04-16',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '의료급여1종',
    room: '505',
    name: '김현승',
    code: 'I619',
    diag: 'Lt.BG ICH',
    onset: '2019-07-23',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '506',
    name: '노영우',
    code: 'G819',
    diag: '우측 편마비',
    onset: '2023-12-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '보훈보험',
    room: '506',
    name: '강상길',
    code: 'G822',
    diag: '상세불명의 하반신마비',
    onset: '2025-08-12',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: [],
    otFreq: 'X',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '508',
    name: '서이순',
    code: 'I619',
    diag: '상세불명 뇌내출혈',
    onset: '2026-02-07',
    pt: ['N', 'N', 'G', 'G', 'RG'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '508',
    name: '박옥선',
    code: 'I619',
    diag: '상세불명 뇌내출혈',
    onset: '2006-01-01',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '508',
    name: '김외순',
    code: 'I639',
    diag: 'Lt.MCA infarction',
    onset: '2017-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '산재',
    room: '509',
    name: '이제택',
    code: 'S241',
    diag: 'T12 burst Fx.',
    onset: '2009-09-30',
    pt: [],
    ptFreq: 'X',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '509',
    name: '김태하',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-08-07',
    pt: ['N', 'N', 'G', 'G', 'F', 'F', 'RG', 'RG'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '510',
    name: '김용구',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2025-02-24',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '자동차보험',
    room: '510',
    name: '조성효',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2024-01-20',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '보훈보험',
    room: '510',
    name: '서억수',
    code: 'I663',
    diag: '대뇌정맥 혈전증',
    onset: '2021-12-27',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '보훈보험',
    room: '510',
    name: '정순억',
    code: 'S0660',
    diag: 'T-SDH,SAH',
    onset: '2023-10-14',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '보훈보험',
    room: '510',
    name: '강청일',
    code: '',
    diag: '',
    onset: '약1년전',
    pt: [],
    ptFreq: 'X',
    ot: ['D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '511',
    name: '김성자',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2024-12-02',
    pt: ['N', 'N', 'G', 'G'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '511',
    name: '구명자',
    code: 'G959',
    diag: '척수병증 NOS',
    onset: '2025-01-10',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '511',
    name: '이순옥B',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2016-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '511',
    name: '정민경',
    code: 'G20',
    diag: '파킨슨',
    onset: '',
    pt: ['N', 'G', 'RG'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '512',
    name: '조용상',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2017-07-09',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '512',
    name: '김판규',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2023-08-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'A', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '차상위2종',
    room: '512',
    name: '구경서',
    code: 'I639',
    diag: 'Old CVA',
    onset: '2007-09-01',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '512',
    name: '홍영수',
    code: 'G9388',
    diag: 'Old CVA',
    onset: '2018-03-01',
    pt: ['G'],
    ptFreq: 'Q',
    ot: [],
    otFreq: 'X',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '513',
    name: '이창식',
    code: 'I629',
    diag: 'ICH, right BG',
    onset: '2020-07-18',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '의료급여1종',
    room: '513',
    name: '김현철',
    code: 'I639',
    diag: 'ICH,IVH',
    onset: '2021-01-03',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '513',
    name: '변승수',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2015-02-20',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '5C',
    ins: '의료급여1종',
    room: '515',
    name: '전상천',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2019-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '보훈보험',
    room: '515',
    name: '서외조',
    code: 'I693',
    diag: '뇌경색증의 후유증',
    onset: '2024-05-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '520',
    name: '이병희',
    code: 'I638',
    diag: '뇌경색증',
    onset: '2024-03-11',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '520',
    name: '김인숙',
    code: 'G20',
    diag: '파킨슨병',
    onset: '3~4년전',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '520',
    name: '장점분',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '521',
    name: '하경호',
    code: 'C139',
    diag: '하인두 악성 신생물',
    onset: '2025-04-01',
    pt: [],
    ptFreq: 'X',
    ot: ['D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '보훈보험',
    room: '521',
    name: '이상래',
    code: 'S0651',
    diag: '외상성 경막하출혈(개방)',
    onset: '2023년',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '521',
    name: '김석동',
    code: 'C791',
    diag: '뇌의 악성 신생물',
    onset: '2025-01-21',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5C',
    ins: '건강보험',
    room: '521',
    name: '정현곤',
    code: 'I609',
    diag: 'SAH, IVH, ICH',
    onset: '2018-04-05',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '101A',
    name: '박흥덕',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2009-01-01',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: 'X',
    memo: '',
  },
  {
    ward: '2A',
    ins: '차상위2종',
    room: '102A',
    name: '송창석',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2015-01-24',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '102A',
    name: '김이석',
    code: 'I693',
    diag: '뇌경색증의 후유증',
    onset: '2011-12-01',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '102A',
    name: '박정민',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2022-09-08',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '102A',
    name: '신용준',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2021-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '102A',
    name: '남을현',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2010-04-03',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '103A',
    name: '조용진',
    code: 'I6342',
    diag: '후대뇌동맥 뇌경색증',
    onset: '2017-09-05',
    pt: ['N', 'G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '101A',
    name: '이종길',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2018-09-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '103A',
    name: '손현민',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2020-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '103A',
    name: '이재우',
    code: 'I639',
    diag: '상세불명의 뇌내출혈',
    onset: '2014-01-01',
    pt: ['G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '104A',
    name: '김태역',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-11-11',
    pt: ['N', 'N', 'G', 'G'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '104A',
    name: '이동훈',
    code: 'I693',
    diag: '뇌경색의 후유증',
    onset: '2016-01-01',
    pt: ['N'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여2',
    room: '104A',
    name: '제점규',
    code: 'T061',
    diag: '신경 및 척수의 손상',
    onset: '2010-11-09',
    pt: ['G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '201A',
    name: '김두순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '201A',
    name: '김일선',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2021-02-19',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '202A',
    name: '김선희',
    code: 'I609',
    diag: '상세불명의 거미막하출혈',
    onset: '2026-02-19',
    pt: ['N', 'N', 'G', 'G', 'F', 'F', 'RG', 'RG'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: 'M->G 처방변경',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '204A',
    name: '이일수',
    code: 'I609',
    diag: '상세불명의 거미막하출혈',
    onset: '2020-05-28',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '204A',
    name: '이달희',
    code: 'G825',
    diag: '사지마비 NOS',
    onset: 'Old',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '205A',
    name: '윤정희',
    code: 'I6338',
    diag: '기타대뇌동맥 뇌경색증',
    onset: '2020-11-25',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '205A',
    name: '김종곤',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2020-06-08',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '보훈보험',
    room: '206A',
    name: '지동호',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-11-26',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '206A',
    name: '정재학',
    code: 'T093',
    diag: '척수 손상',
    onset: '2024-07-01',
    pt: ['N', 'G', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '206A',
    name: '이병선',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2026-01-11',
    pt: ['N', 'M', 'F'],
    ptFreq: 'B',
    ot: ['C', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '보훈보험',
    room: '206A',
    name: '이재기',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2019-01-01',
    pt: ['N', 'G'],
    ptFreq: 'B',
    ot: ['C', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '차상위2종',
    room: '207A',
    name: '정경남',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2017-03-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '207A',
    name: '정금자',
    code: 'I693',
    diag: '뇌경색의 후유증',
    onset: '2014-04-27',
    pt: ['G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '208A',
    name: '조화제',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2022-03-15',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '보훈보험',
    room: '208A',
    name: '박지윤',
    code: 'G825',
    diag: '상세불명의 사지마비',
    onset: '2025-08-15',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '208A',
    name: '김병용',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2016-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '209A',
    name: '장석남',
    code: 'I618',
    diag: '기타 뇌내출혈',
    onset: '2020-06-01',
    pt: ['M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '209A',
    name: '황춘매',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2014-05-01',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '209A',
    name: '이정광',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2013-12-22',
    pt: ['G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '209A',
    name: '김영순A',
    code: 'I6321',
    diag: '기저동맥 뇌경색증',
    onset: '2022-02-01',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '건강보험',
    room: '210A',
    name: '정안심',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2025-06-27',
    pt: ['N', 'N', 'G', 'G', 'F', 'F', 'RG'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '210A',
    name: '최다마자',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-04-30',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2A',
    ins: '의료급여1',
    room: '210A',
    name: '최명숙',
    code: 'S0650',
    diag: '외상성경막하출혈',
    onset: '2022-01-26',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2A',
    ins: '차상위2종',
    room: '210A',
    name: '임절자',
    code: 'G467',
    diag: '기타 열공증후군',
    onset: '1995-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '301A',
    name: '박종득',
    code: 'I620',
    diag: '비외상성 경막하출혈',
    onset: '2022-07-02',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '301A',
    name: '김순자C',
    code: 'I672',
    diag: '대뇌죽상경화증',
    onset: '2014-07-06',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '302A',
    name: '홍원식',
    code: 'G819',
    diag: '상세불명의 뇌경색증',
    onset: '2025-05-21',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '302A',
    name: '송영주',
    code: 'I691',
    diag: '뇌내출혈의 후유증',
    onset: '2011-01-01',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '303A',
    name: '김선채',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2025-09-01',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3A',
    ins: '보훈보험',
    room: '304A',
    name: '김만섭',
    code: 'G255',
    diag: '기타 무도병',
    onset: '2024-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '304A',
    name: '김용준',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2020-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '산재보험',
    room: '304A',
    name: '박근조',
    code: 'I615',
    diag: '뇌실내 뇌내출혈',
    onset: '2006-01-04',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C', 'D', 'V'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '305A',
    name: '김연순A',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-05-11',
    pt: ['N', 'G', 'F'],
    ptFreq: 'Q',
    ot: ['C', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '305A',
    name: '하태숙',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2016-02-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '305A',
    name: '주현영',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2019-09-28',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '보훈보험',
    room: '306A',
    name: '허용수',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2022-10-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '306A',
    name: '윤병철',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: 'old CVA',
    pt: ['N', 'M'],
    ptFreq: '주2',
    ot: ['C', 'D'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '307A',
    name: '정병기',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2014-01-01',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '307A',
    name: '정현곤B',
    code: 'I610',
    diag: '대뇌반구 피질하의 뇌내출혈',
    onset: '2022-08-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '의료급여1',
    room: '307A',
    name: '송맹조',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2023-06-16',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '의료급여1',
    room: '307A',
    name: '박창규',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2010-06-18',
    pt: ['G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '308A',
    name: '구춘숙',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-05-01',
    pt: ['N', 'N', 'G', 'G', 'F', 'F', 'RG'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3A',
    ins: '의료급여1',
    room: '308A',
    name: '박순남B',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2025-07-20',
    pt: ['N', 'N', 'G', 'G', 'F', 'F', 'RG', 'RG'],
    ptFreq: 'Q',
    ot: ['C', 'C', 'A', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '309A',
    name: '양재관',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2020-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '309A',
    name: '김은봉',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2025-07-02',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3A',
    ins: '의료급여1',
    room: '309A',
    name: '박천행',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2002-01-01',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3A',
    ins: '건강보험',
    room: '310A',
    name: '전길자',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2011-02-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '5A',
    ins: '건강보험',
    room: '503A',
    name: '조홍래',
    code: 'S0651',
    diag: '외상성 경막하출혈(개방)',
    onset: '2025-09-01',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5A',
    ins: '건강보험',
    room: '503A',
    name: '서석훈',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-09-03',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5A',
    ins: '보훈보험',
    room: '503A',
    name: '권택현',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2021-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5A',
    ins: '건강보험',
    room: '504A',
    name: '김재득',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2025-10-18',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5A',
    ins: '건강보험',
    room: '503A',
    name: '김창열',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2016-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5A',
    ins: '건강보험',
    room: '502A',
    name: '이병희B',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-05-02',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5A',
    ins: '건강보험',
    room: '506A',
    name: '김영순B',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2024-10-13',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '5A',
    ins: '의료급여1',
    room: '507A',
    name: '임막녀',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2005-01-01',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '5A',
    ins: '의료급여1',
    room: '507A',
    name: '강경숙',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2023-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '5A',
    ins: '건강보험',
    room: '508A',
    name: '공사영',
    code: 'S0660',
    diag: '외상성 지주막하출혈',
    onset: '2025-12-02',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '1B',
    ins: '차상위2종',
    room: '101B',
    name: '조은정',
    code: 'R13',
    diag: '삼킴곤란',
    onset: '2025-04-01',
    pt: [],
    ptFreq: 'Q',
    ot: ['D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '101B',
    name: '곽양엽',
    code: 'G819',
    diag: '상세불명의 편마비',
    onset: '2025-04-01',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'Q',
    ot: ['C', 'C', 'A', 'D', 'D', 'V'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '의료급여1',
    room: '102B',
    name: '김희옥',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-02-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '차상위1종',
    room: '104B',
    name: '최영랑',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2020-05-07',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '104B',
    name: '권영순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-12-16',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '1B',
    ins: '의료급여1',
    room: '104B',
    name: '박화자',
    code: 'I610',
    diag: '대뇌반구 피질하의 뇌내출혈',
    onset: '2021-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '104B',
    name: '이말자',
    code: 'I6340',
    diag: '중대뇌동맥 뇌경색증',
    onset: '2025-09-17',
    pt: ['N', 'G', 'F', 'RG'],
    ptFreq: 'Q',
    ot: ['S', 'S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '의료급여1',
    room: '105B',
    name: '나영자',
    code: 'I610',
    diag: '대뇌반구 피질하의 뇌내출혈',
    onset: '2014-01-13',
    pt: ['G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '105B',
    name: '배조강',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-03-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '의료급여1',
    room: '106B',
    name: '강상조',
    code: 'G825',
    diag: '상세불명의 사지마비',
    onset: '2009-10-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '106B',
    name: '조현선',
    code: 'I6330',
    diag: '중대뇌동맥 뇌경색증',
    onset: '2015-06-27',
    pt: ['G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '106B',
    name: '배종근',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2021-06-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '103B',
    name: '김수자',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-08-11',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '의료급여1',
    room: '107B',
    name: '강숙자',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2017-01-01',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '109B',
    name: '심재순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: 'old CVA',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '1B',
    ins: '의료급여1',
    room: '109B',
    name: '주매화',
    code: 'I693',
    diag: '뇌경색증의 후유증',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '109B',
    name: '이순덕',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2022-05-22',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '109B',
    name: '김진경',
    code: 'G825',
    diag: '상세불명의 사지마비',
    onset: '2025-06-05',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '1B',
    ins: '의료급여1',
    room: '109B',
    name: '권삼연',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2022-04-05',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '1B',
    ins: '건강보험',
    room: '109B',
    name: '김쌍귀',
    code: 'R13',
    diag: '삼킴곤란',
    onset: '2021-10-27',
    pt: [],
    ptFreq: 'Q',
    ot: ['D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '201B',
    name: '김옥자B',
    code: 'G20',
    diag: '파킨슨증 NOS',
    onset: '2022-09-15',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '201B',
    name: '김영숙',
    code: 'I610',
    diag: '상세불명의 뇌경색증',
    onset: '2025-03-23',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '201B',
    name: '김순임A',
    code: 'I6340',
    diag: '중대뇌동맥 뇌경색증',
    onset: 'old CVA',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '201B',
    name: '조병호',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2024-04-12',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '201B',
    name: '조정희B',
    code: 'I615',
    diag: '뇌실내 뇌내출혈',
    onset: '2025-01-11',
    pt: ['N', 'N', 'M', 'M', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '203B',
    name: '조정수',
    code: 'G20',
    diag: '특발성 파킨슨병',
    onset: '2010-01-01',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '의료급여1',
    room: '203B',
    name: '강덕순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2024-06-02',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '201B',
    name: '강복식',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2026-01-23',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2B',
    ins: '보훈보험',
    room: '202B',
    name: '김태동',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '1996-01-01',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '205B',
    name: '이덕기',
    code: 'S0650',
    diag: '외상성경막하출혈',
    onset: '2023-08-20',
    pt: ['N', 'G', 'F'],
    ptFreq: '주3',
    ot: ['S', 'A', 'D', 'V'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '의료급여1',
    room: '204B',
    name: '김 환',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2020-04-24',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '자동차보험',
    room: '204B',
    name: '하석병',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2018-09-04',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '205B',
    name: '오영환',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2021-07-11',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '205B',
    name: '권오섭',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2026-02-08',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'Q',
    ot: ['C', 'C', 'A', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '의료급여1',
    room: '205B',
    name: '김영덕',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2021-01-11',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '206B',
    name: '최계학',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2022-05-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '자동차보험',
    room: '207B',
    name: '최성자',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2018-08-26',
    pt: ['M'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '207B',
    name: '이순악A',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '1999-01-01',
    pt: ['M'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '208B',
    name: '하점수',
    code: 'I6308',
    diag: '뇌전동맥 혈전증',
    onset: '2015-01-16',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '208B',
    name: '김봉자',
    code: 'G819',
    diag: '상세불명의 뇌경색증',
    onset: '2025-01-31',
    pt: ['N', 'M', 'F'],
    ptFreq: 'Q',
    ot: ['C', 'A', 'D', 'V'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '208B',
    name: '오순연',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2022-07-12',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '209B',
    name: '이안나',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2011-01-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '209B',
    name: '서숙경',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2010-01-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '209B',
    name: '김영자B',
    code: 'I679',
    diag: '상세불명의 뇌혈관질환',
    onset: '2024-09-01',
    pt: ['N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '2B',
    ins: '의료급여1',
    room: '209B',
    name: '곽미엽',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2018-07-27',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '2B',
    ins: '건강보험',
    room: '209B',
    name: '이모임',
    code: 'I638',
    diag: '기타 뇌경색증',
    onset: '2015-04-01',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '2B',
    ins: '의료급여1',
    room: '210B',
    name: '김순옥',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-11-30',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '보훈보험',
    room: '301B',
    name: '김종출',
    code: 'G20',
    diag: '파킨슨증 NOS',
    onset: '2023-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '보훈보험',
    room: '301B',
    name: '전성진',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2023-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '301B',
    name: '하동준',
    code: 'I609',
    diag: '상세불명의 거미막하출혈',
    onset: '2025-10-01',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['C', 'C', 'A', 'D', 'D'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '301B',
    name: '조용도',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2024-05-12',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '의료급여1',
    room: '302B',
    name: '한말선',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-10-16',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '302B',
    name: '김이선B',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-03-25',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '302B',
    name: '김영자',
    code: 'G20',
    diag: '파킨슨증 NOS',
    onset: '2009-01-01',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['C', 'D', 'D', 'V', 'V'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '302B',
    name: '성민자',
    code: 'I618',
    diag: '기타 뇌내출혈',
    onset: 'Old ICH',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '302B',
    name: '민유선',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2012-05-18',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '304B',
    name: '박순악A',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2015-01-01',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C', 'D', 'D'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '의료급여1',
    room: '304B',
    name: '이쌍자',
    code: 'S0650',
    diag: '외상성 경막하출혈',
    onset: '2021-09-08',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '304B',
    name: '이흥순',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2016-09-18',
    pt: ['M'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '3B',
    ins: '의료급여2',
    room: '305B',
    name: '전언수',
    code: 'I819',
    diag: '상세불명의 편마비',
    onset: '2024-04-24',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '보훈보험',
    room: '305B',
    name: '변재업',
    code: 'I679',
    diag: '상세불명의 뇌혈관질환',
    onset: '2025-06-15',
    pt: ['N', 'N', 'G', 'G'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '보훈보험',
    room: '305B',
    name: '정규현',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2023-04-05',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '보훈보험',
    room: '305B',
    name: '이운환',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2025-02-25',
    pt: ['N', 'N', 'G', 'G', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A', 'D', 'D', 'V', 'V'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '306B',
    name: '양숙명',
    code: 'I698',
    diag: '기타 뇌혈관질환 후유증',
    onset: '',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '308B',
    name: '박종임A',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2020-01-11',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '307B',
    name: '이맹균',
    code: 'S0630',
    diag: '초점성 외상성 뇌내출혈',
    onset: '2025-06-09',
    pt: ['N', 'N', 'M', 'M', 'F', 'F'],
    ptFreq: 'B',
    ot: ['S', 'S', 'A'],
    otFreq: 'B',
    memo: '',
  },
  {
    ward: '3B',
    ins: '의료급여1',
    room: '307B',
    name: '김종세',
    code: 'G934',
    diag: '상세불명의 뇌병증',
    onset: '2016-03-01',
    pt: ['N', 'G'],
    ptFreq: '주2',
    ot: ['C'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '308B',
    name: '안희자',
    code: 'G20',
    diag: '파킨슨병',
    onset: '2019-11-11',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '308B',
    name: '이월조',
    code: 'I691',
    diag: '뇌내출혈의 후유증',
    onset: '2019-10-31',
    pt: ['N', 'M'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '309B',
    name: '정판연',
    code: 'I679',
    diag: '상세불명의 뇌혈관질환',
    onset: 'Old CVA',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '309B',
    name: '박경옥',
    code: 'I619',
    diag: '상세불명의 뇌내출혈',
    onset: '2007-01-01',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '309B',
    name: '송화순',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2015-01-01',
    pt: ['M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '3B',
    ins: '건강보험',
    room: '310B',
    name: '이애리',
    code: 'I639',
    diag: '상세불명의 뇌경색증',
    onset: '2021-12-15',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '윤민숙',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G', 'F'],
    ptFreq: '주3',
    ot: [],
    otFreq: 'X',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '엄태호',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['D', 'V'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '조원제',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '이승용',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'M'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '김순이',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['C'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '정시헌',
    code: '',
    diag: '',
    onset: '',
    pt: ['N'],
    ptFreq: '주3',
    ot: ['S'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '이필호',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: '주2',
    ot: ['S'],
    otFreq: '주2',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '조문규',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: '주3',
    ot: ['S'],
    otFreq: '주3',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '박봉선',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G'],
    ptFreq: 'Q',
    ot: ['S'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '정용호',
    code: '',
    diag: '',
    onset: '',
    pt: ['N', 'G', 'F'],
    ptFreq: 'Q',
    ot: ['S', 'A'],
    otFreq: 'Q',
    memo: '',
  },
  {
    ward: '외래',
    ins: '',
    room: '',
    name: '김명열',
    code: '',
    diag: '',
    onset: '',
    pt: ['G'],
    ptFreq: '주3',
    ot: ['C'],
    otFreq: '주3',
    memo: '',
  },
];

// ── 공통 컴포넌트 ─────────────────────────────────────
const Overlay = ({ children, onClick }) => (
  <div
    onClick={onClick}
    style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.35)',
      zIndex: 300,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    {children}
  </div>
);

function FormGrid({ form, setF, addCode, removeCode }) {
  const inp = (lbl, key, ph = '') => (
    <div style={{ marginBottom: 10 }}>
      <div
        style={{ fontSize: 11, fontWeight: 600, color: C.sub, marginBottom: 3 }}
      >
        {lbl}
      </div>
      <input
        value={form[key] || ''}
        onChange={(e) => setF(key, e.target.value)}
        placeholder={ph}
        style={{
          width: '100%',
          padding: '7px 10px',
          borderRadius: 7,
          border: '1px solid ' + C.border,
          fontSize: 12,
          outline: 'none',
          boxSizing: 'border-box',
        }}
      />
    </div>
  );
  const sel = (lbl, key, opts) => (
    <div style={{ marginBottom: 10 }}>
      <div
        style={{ fontSize: 11, fontWeight: 600, color: C.sub, marginBottom: 3 }}
      >
        {lbl}
      </div>
      <select
        value={form[key]}
        onChange={(e) => setF(key, e.target.value)}
        style={{
          width: '100%',
          padding: '7px 10px',
          borderRadius: 7,
          border: '1px solid ' + C.border,
          fontSize: 12,
          outline: 'none',
        }}
      >
        {opts.map((o) => (
          <option key={o} value={o}>
            {FL[o] || o}
          </option>
        ))}
      </select>
    </div>
  );
  const codes = (lbl, type, list, map, clr) => {
    const cnt = form[type].reduce((a, c) => {
      a[c] = (a[c] || 0) + 1;
      return a;
    }, {});
    return (
      <div style={{ marginBottom: 12 }}>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: C.sub,
            marginBottom: 5,
          }}
        >
          {lbl}
        </div>
        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}
        >
          {list.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => addCode(type, c)}
              title={map[c]?.f}
              style={{
                padding: '3px 10px',
                borderRadius: 14,
                fontSize: 11,
                cursor: 'pointer',
                fontWeight: 600,
                border: '1.5px solid ' + (cnt[c] ? clr + '99' : C.border),
                background: cnt[c] ? clr + '22' : '#fafafa',
                color: C.text,
              }}
            >
              {c}
              {cnt[c] > 0 && (
                <sup style={{ fontSize: 9, color: clr, marginLeft: 1 }}>
                  ×{cnt[c]}
                </sup>
              )}
            </button>
          ))}
        </div>
        {form[type].length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {[...new Set(form[type])].map((c) => {
              const n = form[type].filter((x) => x === c).length;
              return (
                <span
                  key={c}
                  onClick={() => removeCode(type, c)}
                  style={{
                    padding: '2px 9px',
                    borderRadius: 10,
                    fontSize: 11,
                    cursor: 'pointer',
                    background: clr + '22',
                    border: '1px solid ' + clr + '55',
                    color: C.text,
                  }}
                >
                  {c}
                  {n > 1 && `×${n}`} ✕
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  };
  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0 16px',
        }}
      >
        <div>
          {inp('이름 *', 'name')}
          {inp('병동 *', 'ward', '예: 2C, 3A, 외래')}
          {inp('호실', 'room')}
          {inp('진단코드', 'code')}
        </div>
        <div>
          {inp('진단명', 'diag')}
          {inp('발병일', 'onset', '예: 2024-01-01')}
          {sel('보험 유형', 'ins', [
            '건강보험',
            '의료급여1종',
            '의료급여1',
            '의료급여2',
            '산재',
            '산재보험',
            '보훈보험',
            '보훈-감면90',
            '자동차보험',
            '차상위2종',
            '차상위1종',
            '',
          ])}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0 8px',
            }}
          >
            {sel('PT 빈도', 'ptFreq', FREQ_OPTS)}
            {sel('OT 빈도', 'otFreq', FREQ_OPTS)}
          </div>
        </div>
      </div>
      {codes('PT 처방', 'pt', PT_CODES, PT_PRICE, '#5B8FD4')}
      {codes('OT 처방', 'ot', OT_CODES, OT_PRICE, '#38A87A')}
      <div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: C.sub,
            marginBottom: 3,
          }}
        >
          메모
        </div>
        <textarea
          value={form.memo}
          onChange={(e) => setF('memo', e.target.value)}
          rows={3}
          style={{
            width: '100%',
            padding: '7px 10px',
            borderRadius: 7,
            border: '1px solid ' + C.border,
            fontSize: 12,
            outline: 'none',
            resize: 'vertical',
            boxSizing: 'border-box',
          }}
        />
      </div>
    </div>
  );
}

// ── 메인 앱 ──────────────────────────────────────────
export default function App() {
  // ── state 전체 ──
  const [patients, setPatients] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [bldFilter, setBldFilter] = useState('전체');
  const [wardFilter, setWardFilter] = useState('전체');
  const [search, setSearch] = useState('');
  const [priceOpen, setPriceOpen] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [delConfirm, setDelConfirm] = useState(null);
  const [memoModal, setMemoModal] = useState(null);
  const [drillModal, setDrillModal] = useState(null);
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState(1);
  const [listPage, setListPage] = useState(1);
  const [snapshots, setSnapshots] = useState([]);
  const [snapSaved, setSnapSaved] = useState(false);

  // ── 환자 데이터 로드 ──
  const persist = useCallback((list) => {
    saveStorage(list.map(({ building, freqLabel, charge, ...r }) => r));
  }, []);

  useEffect(() => {
    loadStorage().then((data) => {
      if (data.length > 0)
        setPatients(data.map((p, i) => enrich({ id: p.id ?? i, ...p })));
      else {
        const init = INIT_DATA.map((p, i) =>
          enrich({ id: Date.now() + i, ...p })
        );
        setPatients(init);
        persist(init);
      }
      setLoaded(true);
    });
  }, []);

  // ── 스냅샷 로드 ──
  useEffect(() => {
    loadSnapStorage().then((data) => setSnapshots(data));
  }, []);

  // ── 스냅샷 저장 ──
  const saveSnapshot = useCallback(async () => {
    const now = new Date();
    const dateStr = now
      .toLocaleDateString('ko-KR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
      .replace(/\. /g, '-')
      .replace('.', '');
    const timeStr = now.toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const data = {};
    ALL_BLDS.forEach((b) => {
      data[b] = {};
      ALL_FREQS.forEach((f) => {
        data[b][f] = patients.filter(
          (p) => (b === '전체' || p.building === b) && p.freqLabel === f
        ).length;
      });
      data[b]['합계'] = patients.filter(
        (p) => b === '전체' || p.building === b
      ).length;
    });
    const snap = { date: dateStr, time: timeStr, total: patients.length, data };
    const prev = await loadSnapStorage();
    const next = [snap, ...prev.filter((s) => s.date !== dateStr)].slice(0, 90);
    await saveSnapStorage(next);
    setSnapshots(next);
    setSnapSaved(true);
    setTimeout(() => setSnapSaved(false), 2000);
  }, [patients]);

  // ── 스냅샷 삭제 ──
  const deleteSnapshot = useCallback(async (date) => {
    const prev = await loadSnapStorage();
    const next = prev.filter((s) => s.date !== date);
    await saveSnapStorage(next);
    setSnapshots(next);
  }, []);

  // ── 병동 목록 ──
  const bldCounts = useMemo(() => {
    const r = { 신관: 0, 본관: 0, 별관: 0, 외래: 0 };
    patients.forEach((p) => {
      if (r[p.building] !== undefined) r[p.building]++;
    });
    return r;
  }, [patients]);

  const wardsByBld = useMemo(() => {
    const map = { 신관: [], 본관: [], 별관: [] };
    patients.forEach((p) => {
      if (map[p.building] && !map[p.building].includes(p.ward))
        map[p.building].push(p.ward);
    });
    Object.keys(map).forEach((b) => map[b].sort());
    return map;
  }, [patients]);

  // ── 필터링 ──
  const dashFiltered = useMemo(
    () =>
      patients.filter(
        (p) =>
          (bldFilter === '전체' || p.building === bldFilter) &&
          (search === '' ||
            [p.name, p.diag, p.room, p.ward].some((v) => v.includes(search)))
      ),
    [patients, bldFilter, search]
  );

  const filtered = useMemo(
    () =>
      patients.filter(
        (p) =>
          (bldFilter === '전체' || p.building === bldFilter) &&
          (wardFilter === '전체' || p.ward === wardFilter) &&
          (search === '' ||
            [p.name, p.diag, p.room, p.ward].some((v) => v.includes(search)))
      ),
    [patients, bldFilter, wardFilter, search]
  );

  const ptCharge = filtered.reduce((s, p) => s + p.charge.ptTotal, 0);
  const otCharge = filtered.reduce((s, p) => s + p.charge.otTotal, 0);
  const totalCharge = ptCharge + otCharge;

  // ── 집계 ──
  const gc = (b, f) =>
    dashFiltered.filter(
      (p) => (b === '전체' || p.building === b) && p.freqLabel === f
    ).length;
  const gList = (b, f) =>
    dashFiltered.filter(
      (p) =>
        (b === '전체' || p.building === b) &&
        (f === '전체' || p.freqLabel === f)
    );
  const rt = (f) => SC.reduce((s, b) => s + gc(b, f), 0);
  const ct = (b) => SF.reduce((s, f) => s + gc(b, f), 0);
  const grand = SF.reduce((s, f) => s + rt(f), 0);
  const openDrill = (title, list) => setDrillModal({ title, list });

  const rxFreq = useMemo(
    () =>
      ['N', 'G', 'M', 'F', 'RG', 'C']
        .map((k, i) => ({
          abbr: k,
          f: PT_PRICE[k]?.f || k,
          count: dashFiltered.filter((p) => p.pt.includes(k)).length,
          color: C.bars[i],
        }))
        .filter((d) => d.count > 0),
    [dashFiltered]
  );

  // ── 목록 정렬/페이지 ──
  const sortedList = useMemo(() => {
    if (!sortKey) return filtered;
    return [...filtered].sort((a, b) => {
      let av, bv;
      if (['ptTotal', 'otTotal', 'total'].includes(sortKey)) {
        av = a.charge[sortKey] || 0;
        bv = b.charge[sortKey] || 0;
        return (av - bv) * sortDir;
      }
      av = a[sortKey] || '';
      bv = b[sortKey] || '';
      return typeof av === 'number'
        ? (av - bv) * sortDir
        : av.localeCompare(bv, 'ko') * sortDir;
    });
  }, [filtered, sortKey, sortDir]);
  const totalLP = Math.max(1, Math.ceil(sortedList.length / PAGE_SIZE));
  const pagedList = sortedList.slice(
    (listPage - 1) * PAGE_SIZE,
    listPage * PAGE_SIZE
  );

  // ── CRUD ──
  const openAdd = () => {
    setForm({ ...EMPTY_FORM });
    setModal({ mode: 'add' });
  };
  const openEdit = (p) => {
    setForm({
      ward: p.ward,
      ins: p.ins,
      room: p.room,
      name: p.name,
      code: p.code,
      diag: p.diag,
      onset: p.onset,
      pt: [...p.pt],
      ptFreq: p.ptFreq,
      ot: [...p.ot],
      otFreq: p.otFreq,
      memo: p.memo || '',
    });
    setModal({ mode: 'edit', id: p.id });
  };
  const saveP = () => {
    if (!form.name || !form.ward) return;
    const next =
      modal.mode === 'add'
        ? [...patients, enrich({ id: Date.now(), ...form })]
        : patients.map((p) =>
            p.id === modal.id ? enrich({ id: p.id, ...form }) : p
          );
    setPatients(next);
    persist(next);
    setModal(null);
  };
  const delP = (id) => {
    const next = patients.filter((p) => p.id !== id);
    setPatients(next);
    persist(next);
    setDelConfirm(null);
  };
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const addCode = (t, c) => setForm((f) => ({ ...f, [t]: [...f[t], c] }));
  const removeCode = (t, c) => {
    const arr = [...form[t]];
    const i = arr.lastIndexOf(c);
    if (i >= 0) arr.splice(i, 1);
    setForm((f) => ({ ...f, [t]: arr }));
  };

  // ── 공통 스타일 ──
  const today = new Date().toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  const card = {
    background: C.card,
    borderRadius: 12,
    border: '1px solid ' + C.border,
    boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
  };
  const fbadge = (f) => ({
    display: 'inline-block',
    padding: '2px 9px',
    borderRadius: 10,
    fontSize: 10,
    fontWeight: 700,
    background: C[f]?.bg || '#eee',
    color: C[f]?.t || C.sub,
    whiteSpace: 'nowrap',
  });

  const SortTh = ({ label, col }) => (
    <th
      onClick={() => {
        if (sortKey === col) setSortDir((d) => d * -1);
        else {
          setSortKey(col);
          setSortDir(1);
        }
      }}
      style={{
        padding: '8px 10px',
        background: C.bg,
        fontWeight: 600,
        fontSize: 10,
        color: C.sub,
        cursor: 'pointer',
        userSelect: 'none',
        whiteSpace: 'nowrap',
        textAlign: 'left',
        borderBottom: '1px solid ' + C.border,
      }}
    >
      {label}
      {sortKey === col ? (sortDir === 1 ? ' ▲' : ' ▼') : ' ⇅'}
    </th>
  );
  const Th = ({ label }) => (
    <th
      style={{
        padding: '8px 10px',
        background: C.bg,
        fontWeight: 600,
        fontSize: 10,
        color: C.sub,
        textAlign: 'left',
        borderBottom: '1px solid ' + C.border,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </th>
  );

  const PatRows = ({ list, onEdit, onDel }) =>
    list.map((p, i) => {
      const otFL = FL[p.otFreq] || p.otFreq || '-';
      return (
        <tr
          key={p.id}
          onClick={() => p.memo && setMemoModal(p)}
          style={{
            background: i % 2 === 0 ? '#fff' : '#FAFBFD',
            cursor: p.memo ? 'pointer' : 'default',
            borderBottom: '1px solid #F0F2F6',
          }}
        >
          <td style={{ padding: '7px 10px' }}>
            <span
              style={{
                padding: '1px 7px',
                borderRadius: 7,
                fontSize: 10,
                fontWeight: 700,
                background: C[p.building] || '#eee',
                color: C[p.building + 't'] || C.sub,
              }}
            >
              {p.building}
            </span>
          </td>
          <td style={{ padding: '7px 10px', fontSize: 10, color: C.sub }}>
            {p.ward}
          </td>
          <td style={{ padding: '7px 10px', fontWeight: 600 }}>{p.room}</td>
          <td
            style={{
              padding: '7px 10px',
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            {p.name}
            {p.memo && (
              <span style={{ marginLeft: 3, fontSize: 9, color: '#9B7FD4' }}>
                📋
              </span>
            )}
          </td>
          <td style={{ padding: '7px 10px' }}>
            {p.ins && (
              <span
                style={{
                  padding: '1px 6px',
                  borderRadius: 6,
                  fontSize: 9,
                  fontWeight: 600,
                  background: '#EEF2FA',
                  color: C.sub,
                  whiteSpace: 'nowrap',
                }}
              >
                {p.ins}
              </span>
            )}
          </td>
          <td
            style={{
              padding: '7px 10px',
              fontSize: 10,
              color: C.sub,
              maxWidth: 130,
            }}
          >
            {p.diag}
          </td>
          <td style={{ padding: '7px 10px' }}>
            <span style={fbadge(p.freqLabel)}>{p.freqLabel}</span>
          </td>
          <td style={{ padding: '7px 10px' }}>
            <span style={fbadge(otFL)}>{otFL}</span>
          </td>
          <td style={{ padding: '7px 10px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
              {[...new Set(p.pt)].map((c) => {
                const n = p.pt.filter((x) => x === c).length;
                return (
                  <span
                    key={c}
                    title={PT_PRICE[c]?.f}
                    style={{
                      padding: '1px 5px',
                      borderRadius: 5,
                      fontSize: 9,
                      fontWeight: 700,
                      background: '#E8F0FA',
                      color: C.ptC,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {n > 1 ? `${c}×${n}` : c}
                  </span>
                );
              })}
            </div>
          </td>
          <td style={{ padding: '7px 10px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
              {[...new Set(p.ot)].map((c) => {
                const n = p.ot.filter((x) => x === c).length;
                return (
                  <span
                    key={c}
                    title={OT_PRICE[c]?.f}
                    style={{
                      padding: '1px 5px',
                      borderRadius: 5,
                      fontSize: 9,
                      fontWeight: 700,
                      background: '#E2F7EC',
                      color: C.otC,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {n > 1 ? `${c}×${n}` : c}
                  </span>
                );
              })}
            </div>
          </td>
          <td
            style={{
              padding: '7px 10px',
              textAlign: 'right',
              color: C.ptC,
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            ₩{fmt(p.charge.ptTotal)}
          </td>
          <td
            style={{
              padding: '7px 10px',
              textAlign: 'right',
              color: C.otC,
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            ₩{fmt(p.charge.otTotal)}
          </td>
          <td
            style={{
              padding: '7px 10px',
              textAlign: 'right',
              color: C.totC,
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            ₩{fmt(p.charge.total)}
          </td>
          {onEdit && (
            <td
              style={{ padding: '7px 10px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', gap: 3 }}>
                <button
                  onClick={() => onEdit(p)}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 6,
                    fontSize: 10,
                    fontWeight: 600,
                    background: '#EEF3FB',
                    border: 'none',
                    cursor: 'pointer',
                    color: C.ptC,
                  }}
                >
                  수정
                </button>
                <button
                  onClick={() => onDel(p.id)}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 6,
                    fontSize: 10,
                    fontWeight: 600,
                    background: '#FEF0F0',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#C44850',
                  }}
                >
                  삭제
                </button>
              </div>
            </td>
          )}
        </tr>
      );
    });

  const TableHead = ({ showActions }) => (
    <thead style={{ position: 'sticky', top: 0, zIndex: 10 }}>
      <tr>
        {[
          ['빌딩', 'building'],
          ['병동', 'ward'],
          ['호실', 'room'],
          ['이름', 'name'],
          ['보험', 'ins'],
          ['진단', 'diag'],
          ['PT빈도', 'freqLabel'],
          ['OT빈도', 'otFreq'],
          ['PT처방', ''],
          ['OT처방', ''],
          ['PT수가', 'ptTotal'],
          ['OT수가', 'otTotal'],
          ['합계', 'total'],
          ...(showActions ? [['', '']] : []),
        ].map(([lbl, col]) =>
          col ? (
            <SortTh key={lbl} label={lbl} col={col} />
          ) : (
            <Th key={lbl} label={lbl} />
          )
        )}
      </tr>
    </thead>
  );

  if (!loaded)
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          background: C.bg,
          color: C.sub,
        }}
      >
        데이터 불러오는 중…
      </div>
    );

  // ── 주간 기록 헬퍼 ──
  const bldColors = {
    전체: C.ptC,
    신관: C.신관t,
    본관: C.본관t,
    별관: C.별관t,
    외래: C.외래t,
  };
  function getWeekKey(dateStr) {
    const cleaned = dateStr.replace(/\./g, '-').replace(/-$/, '').trim();
    const d = new Date(cleaned);
    if (isNaN(d)) return dateStr;
    const jan1 = new Date(d.getFullYear(), 0, 1);
    const week = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
    return `${d.getFullYear()}년 ${week}주차`;
  }
  const snapGrouped = {};
  snapshots.forEach((s) => {
    const wk = getWeekKey(s.date);
    if (!snapGrouped[wk]) snapGrouped[wk] = [];
    snapGrouped[wk].push(s);
  });

  return (
    <div
      style={{
        fontFamily: "'Apple SD Gothic Neo','Noto Sans KR',sans-serif",
        background: C.bg,
        minHeight: '100vh',
        color: C.text,
        fontSize: 13,
      }}
    >
      {/* ── 헤더 ── */}
      <div
        style={{
          background: C.card,
          borderBottom: '1px solid ' + C.border,
          padding: '0 28px',
          boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 16,
            paddingBottom: 6,
          }}
        >
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 2,
              }}
            >
              <span style={{ fontSize: 18 }}>🏥</span>
              <span
                style={{
                  fontWeight: 800,
                  fontSize: 18,
                  color: C.text,
                  letterSpacing: -0.6,
                }}
              >
                재활 환자 발병대장 대시보드
              </span>
            </div>
            <div style={{ fontSize: 11, color: C.sub }}>
              신관(C) · 본관(A) · 별관(B) · 외래 &nbsp;·&nbsp; {today}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: 9,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: C.sub,
                  fontSize: 13,
                  pointerEvents: 'none',
                }}
              >
                🔍
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="이름 / 진단명 / 병실 / 병"
                style={{
                  padding: '6px 10px 6px 28px',
                  borderRadius: 18,
                  border: '1px solid ' + C.border,
                  fontSize: 12,
                  outline: 'none',
                  width: 190,
                  background: C.bg,
                  color: C.text,
                }}
              />
            </div>
            <button
              onClick={openAdd}
              style={{
                padding: '7px 16px',
                borderRadius: 18,
                background: C.ptC,
                color: '#fff',
                border: 'none',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              + 환자 추가
            </button>
          </div>
        </div>
        {/* 탭 + 병동 필터 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 4,
          }}
        >
          <div style={{ display: 'flex', gap: 2 }}>
            {[
              ['dashboard', '📊 대시보드'],
              ['list', '📋 환자목록'],
              ['history', '📅 주간 기록'],
            ].map(([key, label]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  style={{
                    padding: '8px 18px',
                    background: active ? '#EEF3FB' : 'transparent',
                    border: 'none',
                    borderRadius: '8px 8px 0 0',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: active ? 700 : 500,
                    color: active ? C.ptC : C.sub,
                    borderBottom: active
                      ? '2.5px solid ' + C.ptC
                      : '2.5px solid transparent',
                    transition: 'all 0.15s',
                  }}
                >
                  {label}
                </button>
              );
            })}
            <a
              href="https://claude.ai/public/artifacts/6d2913e7-3723-4778-a229-ee141ad2f3e7"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '8px 18px',
                borderRadius: '8px 8px 0 0',
                textDecoration: 'none',
                fontSize: 12,
                fontWeight: 500,
                color: '#0F766E',
                borderBottom: '2.5px solid transparent',
                background: 'transparent',
                gap: 5,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#E6F7F5';
                e.currentTarget.style.borderBottom = '2.5px solid #0F766E';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
                e.currentTarget.style.borderBottom = '2.5px solid transparent';
              }}
            >
              🛠 병원 도구 <span style={{ fontSize: 10, opacity: 0.6 }}>↗</span>
            </a>
          </div>
          <div style={{ display: 'flex', gap: 0 }}>
            {[
              ['전체', patients.length, '#3A6FC4'],
              ['신관', bldCounts.신관, C.신관t],
              ['본관', bldCounts.본관, C.본관t],
              ['별관', bldCounts.별관, C.별관t],
              ['외래', bldCounts.외래, C.외래t],
            ].map(([b, cnt, tc]) => {
              const active = bldFilter === b;
              return (
                <button
                  key={b}
                  onClick={() => {
                    setBldFilter(b);
                    setWardFilter('전체');
                    setListPage(1);
                  }}
                  style={{
                    padding: '8px 14px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: active ? 700 : 500,
                    color: active ? tc : C.sub,
                    borderBottom: active
                      ? '2.5px solid ' + tc
                      : '2.5px solid transparent',
                    transition: 'all 0.15s',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {b}
                  {b !== '전체' && (
                    <span style={{ fontSize: 10, opacity: 0.7, marginLeft: 3 }}>
                      ({cnt})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{ padding: '18px 28px', maxWidth: 1360, margin: '0 auto' }}>
        {/* ── 대시보드 탭 ── */}
        {activeTab === 'dashboard' && (
          <>
            {/* 요약 카드 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1.4fr 1.4fr 1.4fr',
                gap: 10,
                marginBottom: 14,
              }}
            >
              {[
                {
                  lbl: '필터 환자 수',
                  val: fmt(dashFiltered.length),
                  unit: '명',
                  accent: '#DDEEFF',
                  ta: '#3A6FC4',
                },
                {
                  lbl: '전체 환자 수',
                  val: fmt(patients.length),
                  unit: '명',
                  accent: '#D9F5E8',
                  ta: '#2E9E68',
                },
                {
                  lbl: 'PT 청구 금액',
                  val: fmt(
                    dashFiltered.reduce((s, p) => s + p.charge.ptTotal, 0)
                  ),
                  unit: '원',
                  accent: '#EDE8FA',
                  ta: '#7059C4',
                },
                {
                  lbl: 'OT 청구 금액',
                  val: fmt(
                    dashFiltered.reduce((s, p) => s + p.charge.otTotal, 0)
                  ),
                  unit: '원',
                  accent: '#FFF0DC',
                  ta: '#C47A20',
                },
                {
                  lbl: '총 청구 가능 금액',
                  val: fmt(
                    dashFiltered.reduce((s, p) => s + p.charge.total, 0)
                  ),
                  unit: '원',
                  accent: '#FFE6EC',
                  ta: '#C44464',
                },
              ].map(({ lbl, val, unit, accent, ta }) => (
                <div
                  key={lbl}
                  style={{
                    ...card,
                    padding: '14px 18px',
                    borderTop: '3px solid ' + accent,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      color: C.sub,
                      marginBottom: 6,
                      fontWeight: 500,
                    }}
                  >
                    {lbl}
                  </div>
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 800,
                      color: C.text,
                      letterSpacing: -0.5,
                      lineHeight: 1,
                    }}
                  >
                    {val}{' '}
                    <span style={{ fontSize: 13, fontWeight: 600, color: ta }}>
                      {unit}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* 스냅샷 저장 버튼 */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                marginBottom: 10,
              }}
            >
              <button
                onClick={saveSnapshot}
                style={{
                  padding: '7px 18px',
                  borderRadius: 18,
                  border: '1px solid ' + (snapSaved ? '#2E9E68' : '#C5B8F0'),
                  background: snapSaved ? '#E8F8F0' : '#F3F0FC',
                  color: snapSaved ? '#2E9E68' : '#7059C4',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                {snapSaved ? '✅ 저장됨!' : '📸 오늘 집계 저장'}
              </button>
            </div>

            {/* 집계표 + 차트 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '46fr 54fr',
                gap: 10,
                marginBottom: 10,
              }}
            >
              <div style={{ ...card, padding: '16px 20px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'baseline',
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  <span
                    style={{ fontWeight: 700, fontSize: 13, color: C.text }}
                  >
                    집계당일 환자수
                  </span>
                  <span style={{ fontSize: 11, color: C.sub }}>
                    전체 {dashFiltered.length}명
                  </span>
                </div>
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: 12,
                  }}
                >
                  <thead>
                    <tr>
                      <th
                        style={{
                          padding: '8px 10px',
                          background: '#F8FAFD',
                          fontSize: 11,
                          fontWeight: 600,
                          color: C.sub,
                          textAlign: 'center',
                          width: '28%',
                        }}
                      >
                        구분
                      </th>
                      {SC.map((b) => (
                        <th
                          key={b}
                          style={{
                            padding: '8px 10px',
                            background: '#F8FAFD',
                            fontSize: 11,
                            fontWeight: 600,
                            color: C.sub,
                            textAlign: 'center',
                          }}
                        >
                          {b}
                        </th>
                      ))}
                      <th
                        style={{
                          padding: '8px 10px',
                          background: '#F8FAFD',
                          fontSize: 11,
                          fontWeight: 600,
                          color: C.sub,
                          textAlign: 'center',
                        }}
                      >
                        합계
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {SF.map((f, fi) => (
                      <tr key={f} style={{ borderBottom: '1px solid #F2F4F8' }}>
                        <td
                          style={{
                            padding: '9px 10px',
                            textAlign: 'center',
                            background: fi % 2 === 0 ? '#fff' : '#FAFBFD',
                          }}
                        >
                          <span style={fbadge(f)}>{f}</span>
                        </td>
                        {SC.map((b) => {
                          const cnt = gc(b, f);
                          return (
                            <td
                              key={b}
                              onClick={() =>
                                cnt && openDrill(`${b} · ${f}`, gList(b, f))
                              }
                              style={{
                                padding: '9px 10px',
                                textAlign: 'center',
                                fontWeight: 600,
                                fontSize: 12,
                                background: fi % 2 === 0 ? '#fff' : '#FAFBFD',
                                cursor: cnt ? 'pointer' : 'default',
                                color: cnt ? C.ptC : C.sub,
                                transition: 'background 0.1s',
                              }}
                              onMouseEnter={(e) => {
                                if (cnt)
                                  e.currentTarget.style.background = '#EEF3FB';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.background =
                                  fi % 2 === 0 ? '#fff' : '#FAFBFD';
                              }}
                            >
                              {cnt || (
                                <span style={{ color: C.border }}>—</span>
                              )}
                            </td>
                          );
                        })}
                        <td
                          onClick={() =>
                            rt(f) && openDrill(`전체 · ${f}`, gList('전체', f))
                          }
                          style={{
                            padding: '9px 10px',
                            textAlign: 'center',
                            fontWeight: 700,
                            fontSize: 12,
                            background: fi % 2 === 0 ? '#fff' : '#FAFBFD',
                            cursor: rt(f) ? 'pointer' : 'default',
                            color: rt(f) ? C.ptC : C.sub,
                            transition: 'background 0.1s',
                          }}
                          onMouseEnter={(e) => {
                            if (rt(f))
                              e.currentTarget.style.background = '#EEF3FB';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background =
                              fi % 2 === 0 ? '#fff' : '#FAFBFD';
                          }}
                        >
                          {rt(f) || <span style={{ color: C.border }}>—</span>}
                        </td>
                      </tr>
                    ))}
                    <tr
                      style={{
                        background: '#F8FAFD',
                        borderTop: '2px solid ' + C.border,
                      }}
                    >
                      <td
                        style={{
                          padding: '9px 10px',
                          textAlign: 'center',
                          fontWeight: 700,
                          fontSize: 12,
                        }}
                      >
                        계
                      </td>
                      {SC.map((b) => {
                        const cnt = ct(b);
                        return (
                          <td
                            key={b}
                            onClick={() =>
                              cnt && openDrill(`${b} · 전체`, gList(b, '전체'))
                            }
                            style={{
                              padding: '9px 10px',
                              textAlign: 'center',
                              fontWeight: 700,
                              fontSize: 12,
                              cursor: cnt ? 'pointer' : 'default',
                              color: cnt ? C.ptC : C.sub,
                              transition: 'background 0.1s',
                            }}
                            onMouseEnter={(e) => {
                              if (cnt)
                                e.currentTarget.style.background = '#E4EDF9';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = 'transparent';
                            }}
                          >
                            {cnt || '—'}
                          </td>
                        );
                      })}
                      <td
                        onClick={() =>
                          grand && openDrill('전체 환자', gList('전체', '전체'))
                        }
                        style={{
                          padding: '9px 10px',
                          textAlign: 'center',
                          cursor: grand ? 'pointer' : 'default',
                        }}
                      >
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 14px',
                            borderRadius: 10,
                            fontSize: 12,
                            fontWeight: 800,
                            background: C.ptC,
                            color: '#fff',
                          }}
                        >
                          {grand}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div style={{ ...card, padding: '16px 20px' }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: C.text,
                    marginBottom: 12,
                  }}
                >
                  PT 처방 종류별 빈도
                </div>
                <ResponsiveContainer width="100%" height={210}>
                  <BarChart
                    data={rxFreq}
                    margin={{ top: 4, right: 16, left: -24, bottom: 4 }}
                    barCategoryGap="32%"
                    onClick={(e) => {
                      if (e?.activePayload?.[0]) {
                        const d = e.activePayload[0].payload;
                        openDrill(
                          `PT · ${d.abbr} (${d.f})`,
                          dashFiltered.filter((p) => p.pt.includes(d.abbr))
                        );
                      }
                    }}
                  >
                    <XAxis
                      dataKey="abbr"
                      tick={{ fontSize: 12, fontWeight: 600, fill: C.text }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: C.sub }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: 8,
                        border: '1px solid ' + C.border,
                        fontSize: 11,
                      }}
                      formatter={(v, n, p) => [
                        v + '명 (클릭하여 목록)',
                        p.payload.f,
                      ]}
                      cursor={{ fill: 'rgba(0,0,0,0.03)' }}
                    />
                    <Bar
                      dataKey="count"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={56}
                      style={{ cursor: 'pointer' }}
                    >
                      {rxFreq.map((d, i) => (
                        <Cell key={i} fill={d.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* 처방 단가표 */}
            <div style={{ ...card, overflow: 'hidden' }}>
              <button
                onClick={() => setPriceOpen((o) => !o)}
                style={{
                  width: '100%',
                  padding: '13px 20px',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: 13, color: C.text }}>
                  📋 처방 단가표{' '}
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 400,
                      color: C.sub,
                      marginLeft: 4,
                    }}
                  >
                    (급여 × 1.03 가산 적용)
                  </span>
                </span>
                <span
                  style={{
                    fontSize: 12,
                    color: C.sub,
                    display: 'inline-block',
                    transform: priceOpen ? 'rotate(180deg)' : 'none',
                    transition: 'transform 0.2s',
                  }}
                >
                  ▲
                </span>
              </button>
              {priceOpen && (
                <div
                  style={{
                    padding: '4px 20px 20px',
                    borderTop: '1px solid ' + C.border,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: C.sub,
                      margin: '12px 0 8px',
                    }}
                  >
                    PT 처방
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(7,1fr)',
                      gap: 8,
                      marginBottom: 14,
                    }}
                  >
                    {Object.entries(PT_PRICE).map(([code, info]) => {
                      const ins = !info.x;
                      return (
                        <div
                          key={code}
                          style={{
                            borderRadius: 10,
                            padding: '10px 12px',
                            border:
                              '1px solid ' + (ins ? '#D0DFF5' : '#F0D8E8'),
                            background: ins ? '#F5F9FF' : '#FFF5FA',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5,
                              marginBottom: 5,
                            }}
                          >
                            <span
                              style={{
                                padding: '1px 7px',
                                borderRadius: 5,
                                fontSize: 10,
                                fontWeight: 700,
                                background: ins ? '#D8E8F8' : '#F0D8E8',
                                color: ins ? '#3A6FC4' : '#B44070',
                              }}
                            >
                              {code}
                            </span>
                            <span style={{ fontSize: 10, color: C.sub }}>
                              {ins ? '보험' : '비보험'}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: 10,
                              color: C.sub,
                              marginBottom: 6,
                              lineHeight: 1.4,
                              minHeight: 28,
                            }}
                          >
                            {info.f}
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 700,
                              color: C.text,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {ins ? (
                              <>
                                {fmt(Math.round(info.p * GASAN))}원<br />
                                <span
                                  style={{
                                    fontSize: 9,
                                    fontWeight: 400,
                                    color: C.sub,
                                  }}
                                >
                                  (원가 {fmt(info.p)})
                                </span>
                              </>
                            ) : (
                              <>{fmt(info.p)}원</>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: C.sub,
                      margin: '4px 0 8px',
                    }}
                  >
                    OT 처방
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(5,1fr)',
                      gap: 8,
                    }}
                  >
                    {Object.entries(OT_PRICE).map(([code, info]) => (
                      <div
                        key={code}
                        style={{
                          borderRadius: 10,
                          padding: '10px 12px',
                          border: '1px solid #C8E8D8',
                          background: '#F4FBF7',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 5,
                            marginBottom: 5,
                          }}
                        >
                          <span
                            style={{
                              padding: '1px 7px',
                              borderRadius: 5,
                              fontSize: 10,
                              fontWeight: 700,
                              background: '#C8E8D8',
                              color: '#2A8A5A',
                            }}
                          >
                            {code}
                          </span>
                          <span style={{ fontSize: 10, color: C.sub }}>
                            보험
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: C.sub,
                            marginBottom: 6,
                            lineHeight: 1.4,
                            minHeight: 28,
                          }}
                        >
                          {info.f}
                        </div>
                        <div
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            color: C.text,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {fmt(Math.round(info.p * GASAN))}원<br />
                          <span
                            style={{
                              fontSize: 9,
                              fontWeight: 400,
                              color: C.sub,
                            }}
                          >
                            (원가 {fmt(info.p)})
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* ── 환자 목록 탭 ── */}
        {activeTab === 'list' && (
          <div>
            <div style={{ ...card, padding: '10px 16px', marginBottom: 12 }}>
              {bldFilter !== '전체' &&
                bldFilter !== '외래' &&
                (() => {
                  const wards = wardsByBld[bldFilter] || [];
                  const bldColor =
                    { 신관: C.신관t, 본관: C.본관t, 별관: C.별관t }[
                      bldFilter
                    ] || C.ptC;
                  const bldBg =
                    { 신관: C.신관, 본관: C.본관, 별관: C.별관 }[bldFilter] ||
                    '#eee';
                  return (
                    wards.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          marginBottom: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: C.sub,
                            marginRight: 2,
                          }}
                        >
                          병동
                        </span>
                        {['전체', ...wards].map((w) => {
                          const active = wardFilter === w;
                          const cnt =
                            w === '전체'
                              ? patients.filter((p) => p.building === bldFilter)
                                  .length
                              : patients.filter((p) => p.ward === w).length;
                          return (
                            <button
                              key={w}
                              onClick={() => {
                                setWardFilter(w);
                                setListPage(1);
                              }}
                              style={{
                                padding: '4px 12px',
                                borderRadius: 16,
                                fontSize: 11,
                                fontWeight: active ? 700 : 500,
                                border:
                                  '1.5px solid ' +
                                  (active ? bldColor : C.border),
                                background: active ? bldBg : C.card,
                                color: active ? bldColor : C.sub,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              {w}
                              <span style={{ fontSize: 10, opacity: 0.75 }}>
                                ({cnt})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )
                  );
                })()}
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <span style={{ fontSize: 11, color: C.sub }}>
                  <b style={{ color: C.text }}>{filtered.length}</b>명 조회
                </span>
                <div style={{ flex: 1 }} />
                <span style={{ fontSize: 11, color: C.ptC, fontWeight: 600 }}>
                  PT ₩{fmt(ptCharge)}
                </span>
                <span style={{ fontSize: 11, color: C.otC, fontWeight: 600 }}>
                  OT ₩{fmt(otCharge)}
                </span>
                <span style={{ fontSize: 11, color: C.totC, fontWeight: 700 }}>
                  합계 ₩{fmt(totalCharge)}
                </span>
              </div>
            </div>
            <div style={{ ...card, overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: 11,
                  }}
                >
                  <TableHead showActions={true} />
                  <tbody>
                    <PatRows
                      list={pagedList}
                      onEdit={openEdit}
                      onDel={setDelConfirm}
                    />
                  </tbody>
                </table>
              </div>
              {totalLP > 1 && (
                <div
                  style={{
                    padding: '10px',
                    borderTop: '1px solid ' + C.border,
                    display: 'flex',
                    gap: 4,
                    justifyContent: 'center',
                  }}
                >
                  {Array.from({ length: totalLP }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      onClick={() => setListPage(n)}
                      style={{
                        padding: '3px 9px',
                        borderRadius: 6,
                        fontSize: 11,
                        fontWeight: n === listPage ? 700 : 400,
                        border:
                          '1px solid ' + (n === listPage ? C.ptC : C.border),
                        background: n === listPage ? C.ptC : '#fff',
                        color: n === listPage ? '#fff' : C.text,
                        cursor: 'pointer',
                      }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── 주간 기록 탭 ── */}
        {activeTab === 'history' &&
          (() => {
            const SNAP_BLDS = ['신관', '본관', '별관']; // 집계표와 동일 컬럼
            const SNAP_FREQS = ['BID', 'QD', '주3회', '중단/보류']; // 집계표와 동일 행

            const DiffBadge = ({ cur, prev }) => {
              if (prev == null || prev === undefined)
                return (
                  <span style={{ fontWeight: 600, color: C.text }}>
                    {cur || '—'}
                  </span>
                );
              const d = cur - prev;
              return (
                <span>
                  <span style={{ fontWeight: 600, color: C.text }}>
                    {cur || '—'}
                  </span>
                  {d !== 0 && (
                    <span
                      style={{
                        fontSize: 9,
                        fontWeight: 700,
                        marginLeft: 2,
                        color: d > 0 ? '#C44850' : '#2E9E68',
                      }}
                    >
                      {d > 0 ? `▲+${d}` : `▼${d}`}
                    </span>
                  )}
                </span>
              );
            };

            return (
              <div
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                {snapshots.length === 0 ? (
                  <div
                    style={{
                      ...card,
                      padding: '60px',
                      textAlign: 'center',
                      color: C.sub,
                    }}
                  >
                    <div style={{ fontSize: 36, marginBottom: 12 }}>📭</div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 14,
                        marginBottom: 6,
                        color: C.text,
                      }}
                    >
                      저장된 기록이 없습니다
                    </div>
                    <div style={{ fontSize: 12 }}>
                      대시보드 탭에서{' '}
                      <b style={{ color: C.ptC }}>📸 오늘 집계 저장</b> 버튼을
                      눌러 첫 기록을 남겨보세요!
                    </div>
                  </div>
                ) : (
                  Object.keys(snapGrouped).map((wk) => (
                    <div key={wk} style={{ ...card, overflow: 'hidden' }}>
                      {/* 주차 헤더 */}
                      <div
                        style={{
                          padding: '12px 18px',
                          background: '#F8FAFD',
                          borderBottom: '1px solid ' + C.border,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: 13,
                            color: C.text,
                          }}
                        >
                          📅 {wk}
                        </span>
                        <span style={{ fontSize: 11, color: C.sub }}>
                          {snapGrouped[wk].length}일 기록
                        </span>
                      </div>
                      <div
                        style={{
                          padding: '14px 18px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 16,
                        }}
                      >
                        {snapGrouped[wk].map((snap) => {
                          const snapIdx = snapshots.findIndex(
                            (s) => s.date === snap.date
                          );
                          const prev = snapshots[snapIdx + 1] || null;
                          const totalDiff = prev
                            ? snap.total - prev.total
                            : null;

                          return (
                            <div
                              key={snap.date}
                              style={{
                                borderRadius: 10,
                                border: '1px solid ' + C.border,
                                overflow: 'hidden',
                              }}
                            >
                              {/* 날짜 헤더 */}
                              <div
                                style={{
                                  padding: '9px 14px',
                                  background: '#FAFBFD',
                                  borderBottom: '1px solid ' + C.border,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                }}
                              >
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  <span
                                    style={{
                                      fontWeight: 700,
                                      fontSize: 12,
                                      color: C.text,
                                    }}
                                  >
                                    {snap.date}
                                  </span>
                                  <span style={{ fontSize: 10, color: C.sub }}>
                                    {snap.time} 저장
                                  </span>
                                  <span
                                    style={{
                                      padding: '2px 9px',
                                      borderRadius: 8,
                                      fontSize: 10,
                                      fontWeight: 700,
                                      background: C.ptC + '18',
                                      color: C.ptC,
                                    }}
                                  >
                                    전체 {snap.total}명
                                    {totalDiff !== null && totalDiff !== 0 && (
                                      <span
                                        style={{
                                          marginLeft: 4,
                                          fontWeight: 700,
                                          color:
                                            totalDiff > 0
                                              ? '#C44850'
                                              : '#2E9E68',
                                        }}
                                      >
                                        {totalDiff > 0
                                          ? `▲+${totalDiff}`
                                          : `▼${totalDiff}`}
                                      </span>
                                    )}
                                  </span>
                                  {prev && (
                                    <span
                                      style={{ fontSize: 10, color: C.sub }}
                                    >
                                      vs {prev.date}
                                    </span>
                                  )}
                                </div>
                                <button
                                  onClick={() => deleteSnapshot(snap.date)}
                                  style={{
                                    padding: '2px 8px',
                                    borderRadius: 6,
                                    border: '1px solid #FFD0D0',
                                    background: '#FFF5F5',
                                    color: '#C44850',
                                    fontSize: 10,
                                    cursor: 'pointer',
                                    fontWeight: 600,
                                  }}
                                >
                                  삭제
                                </button>
                              </div>

                              {/* 집계표 — 세로:빈도, 가로:병동 (대시보드와 동일) */}
                              <div style={{ overflowX: 'auto' }}>
                                <table
                                  style={{
                                    width: '100%',
                                    borderCollapse: 'collapse',
                                    fontSize: 11,
                                  }}
                                >
                                  <thead>
                                    <tr>
                                      <th
                                        style={{
                                          padding: '7px 10px',
                                          background: '#F8FAFD',
                                          fontSize: 10,
                                          fontWeight: 600,
                                          color: C.sub,
                                          textAlign: 'center',
                                          width: '24%',
                                          borderBottom: '1px solid ' + C.border,
                                        }}
                                      >
                                        구분
                                      </th>
                                      {SNAP_BLDS.map((b) => (
                                        <th
                                          key={b}
                                          style={{
                                            padding: '7px 10px',
                                            background: '#F8FAFD',
                                            fontSize: 10,
                                            fontWeight: 700,
                                            color: {
                                              신관: C.신관t,
                                              본관: C.본관t,
                                              별관: C.별관t,
                                            }[b],
                                            textAlign: 'center',
                                            borderBottom:
                                              '1px solid ' + C.border,
                                          }}
                                        >
                                          {b}
                                        </th>
                                      ))}
                                      <th
                                        style={{
                                          padding: '7px 10px',
                                          background: '#F8FAFD',
                                          fontSize: 10,
                                          fontWeight: 700,
                                          color: C.ptC,
                                          textAlign: 'center',
                                          borderBottom: '1px solid ' + C.border,
                                        }}
                                      >
                                        합계
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {SNAP_FREQS.map((f, fi) => (
                                      <tr
                                        key={f}
                                        style={{
                                          borderBottom: '1px solid #F2F4F8',
                                        }}
                                      >
                                        {/* 빈도 뱃지 */}
                                        <td
                                          style={{
                                            padding: '8px 10px',
                                            textAlign: 'center',
                                            background:
                                              fi % 2 === 0 ? '#fff' : '#FAFBFD',
                                          }}
                                        >
                                          <span style={fbadge(f)}>{f}</span>
                                        </td>
                                        {/* 병동별 셀 */}
                                        {SNAP_BLDS.map((b) => {
                                          const cur = snap.data[b]?.[f] || 0;
                                          const prevVal =
                                            prev?.data[b]?.[f] ?? null;
                                          return (
                                            <td
                                              key={b}
                                              style={{
                                                padding: '8px 10px',
                                                textAlign: 'center',
                                                background:
                                                  fi % 2 === 0
                                                    ? '#fff'
                                                    : '#FAFBFD',
                                              }}
                                            >
                                              <DiffBadge
                                                cur={cur}
                                                prev={prevVal}
                                              />
                                            </td>
                                          );
                                        })}
                                        {/* 행 합계 */}
                                        {(() => {
                                          const cur = SNAP_BLDS.reduce(
                                            (s, b) =>
                                              s + (snap.data[b]?.[f] || 0),
                                            0
                                          );
                                          const prevVal = prev
                                            ? SNAP_BLDS.reduce(
                                                (s, b) =>
                                                  s + (prev.data[b]?.[f] || 0),
                                                0
                                              )
                                            : null;
                                          return (
                                            <td
                                              style={{
                                                padding: '8px 10px',
                                                textAlign: 'center',
                                                background:
                                                  fi % 2 === 0
                                                    ? '#fff'
                                                    : '#FAFBFD',
                                              }}
                                            >
                                              <DiffBadge
                                                cur={cur}
                                                prev={prevVal}
                                              />
                                            </td>
                                          );
                                        })()}
                                      </tr>
                                    ))}
                                    {/* 계 행 */}
                                    <tr
                                      style={{
                                        background: '#F8FAFD',
                                        borderTop: '2px solid ' + C.border,
                                      }}
                                    >
                                      <td
                                        style={{
                                          padding: '8px 10px',
                                          textAlign: 'center',
                                          fontWeight: 700,
                                          fontSize: 11,
                                        }}
                                      >
                                        계
                                      </td>
                                      {SNAP_BLDS.map((b) => {
                                        const cur = SNAP_FREQS.reduce(
                                          (s, f) =>
                                            s + (snap.data[b]?.[f] || 0),
                                          0
                                        );
                                        const prevVal = prev
                                          ? SNAP_FREQS.reduce(
                                              (s, f) =>
                                                s + (prev.data[b]?.[f] || 0),
                                              0
                                            )
                                          : null;
                                        return (
                                          <td
                                            key={b}
                                            style={{
                                              padding: '8px 10px',
                                              textAlign: 'center',
                                            }}
                                          >
                                            <DiffBadge
                                              cur={cur}
                                              prev={prevVal}
                                            />
                                          </td>
                                        );
                                      })}
                                      {/* 전체 총합계 */}
                                      {(() => {
                                        const cur = snap.total;
                                        const prevVal = prev
                                          ? prev.total
                                          : null;
                                        const d =
                                          prevVal != null
                                            ? cur - prevVal
                                            : null;
                                        return (
                                          <td
                                            style={{
                                              padding: '8px 10px',
                                              textAlign: 'center',
                                            }}
                                          >
                                            <span
                                              style={{
                                                display: 'inline-block',
                                                padding: '3px 12px',
                                                borderRadius: 10,
                                                fontSize: 11,
                                                fontWeight: 800,
                                                background: C.ptC,
                                                color: '#fff',
                                              }}
                                            >
                                              {cur}
                                              {d !== null && d !== 0 && (
                                                <span
                                                  style={{
                                                    fontSize: 9,
                                                    marginLeft: 3,
                                                    fontWeight: 700,
                                                    color:
                                                      d > 0
                                                        ? '#FFD0D0'
                                                        : '#B8FFD8',
                                                  }}
                                                >
                                                  {d > 0 ? `▲+${d}` : `▼${d}`}
                                                </span>
                                              )}
                                            </span>
                                          </td>
                                        );
                                      })()}
                                    </tr>
                                  </tbody>
                                </table>
                              </div>

                              {/* 하단 요약 — 빈도별 증감 */}
                              {prev &&
                                (() => {
                                  const changed = SNAP_FREQS.map((f) => {
                                    const cur = SNAP_BLDS.reduce(
                                      (s, b) => s + (snap.data[b]?.[f] || 0),
                                      0
                                    );
                                    const p = SNAP_BLDS.reduce(
                                      (s, b) => s + (prev.data[b]?.[f] || 0),
                                      0
                                    );
                                    return { f, d: cur - p };
                                  }).filter((x) => x.d !== 0);
                                  if (!changed.length)
                                    return (
                                      <div
                                        style={{
                                          padding: '7px 14px',
                                          borderTop: '1px solid ' + C.border,
                                          background: '#F0FBF5',
                                          fontSize: 11,
                                          color: '#2E9E68',
                                          fontWeight: 600,
                                        }}
                                      >
                                        ✅ 직전 기록({prev.date})과 분포가
                                        동일합니다.
                                      </div>
                                    );
                                  return (
                                    <div
                                      style={{
                                        padding: '7px 14px',
                                        borderTop: '1px solid ' + C.border,
                                        background: '#FAFBFD',
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        gap: 5,
                                        alignItems: 'center',
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontSize: 10,
                                          color: C.sub,
                                          fontWeight: 600,
                                        }}
                                      >
                                        vs {prev.date}
                                      </span>
                                      {changed.map(({ f, d }) => (
                                        <span
                                          key={f}
                                          style={{
                                            padding: '2px 9px',
                                            borderRadius: 8,
                                            fontSize: 10,
                                            fontWeight: 700,
                                            background:
                                              d > 0 ? '#FEF0F0' : '#E8F8F0',
                                            color:
                                              d > 0 ? '#C44850' : '#2E9E68',
                                          }}
                                        >
                                          {f} {d > 0 ? `▲+${d}` : `▼${d}`}
                                        </span>
                                      ))}
                                    </div>
                                  );
                                })()}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })()}
      </div>

      {/* ── 드릴다운 모달 ── */}
      {drillModal && (
        <Overlay onClick={() => setDrillModal(null)}>
          <div
            style={{
              background: C.bg,
              borderRadius: 16,
              width: '92vw',
              maxWidth: 1200,
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 8px 40px rgba(0,0,0,0.15)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: '14px 20px',
                background: C.card,
                borderBottom: '1px solid ' + C.border,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0,
              }}
            >
              <div>
                <span style={{ fontWeight: 700, fontSize: 14, color: C.text }}>
                  {drillModal.title}
                </span>
                <span style={{ marginLeft: 8, fontSize: 11, color: C.sub }}>
                  {drillModal.list.length}명
                </span>
              </div>
              <button
                onClick={() => setDrillModal(null)}
                style={{
                  padding: '5px 13px',
                  borderRadius: 8,
                  border: '1px solid ' + C.border,
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                닫기
              </button>
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 11,
                }}
              >
                <TableHead showActions={false} />
                <tbody>
                  <PatRows list={drillModal.list} onEdit={null} onDel={null} />
                </tbody>
              </table>
            </div>
            <div
              style={{
                padding: '10px 20px',
                background: C.card,
                borderTop: '1px solid ' + C.border,
                flexShrink: 0,
                display: 'flex',
                gap: 20,
                justifyContent: 'flex-end',
                fontSize: 11,
              }}
            >
              <span>
                PT{' '}
                <b style={{ color: C.ptC }}>
                  ₩
                  {fmt(
                    drillModal.list.reduce((s, p) => s + p.charge.ptTotal, 0)
                  )}
                </b>
              </span>
              <span>
                OT{' '}
                <b style={{ color: C.otC }}>
                  ₩
                  {fmt(
                    drillModal.list.reduce((s, p) => s + p.charge.otTotal, 0)
                  )}
                </b>
              </span>
              <span>
                합계{' '}
                <b style={{ color: C.totC }}>
                  ₩
                  {fmt(drillModal.list.reduce((s, p) => s + p.charge.total, 0))}
                </b>
              </span>
            </div>
          </div>
        </Overlay>
      )}

      {/* ── 메모 모달 ── */}
      {memoModal && (
        <Overlay onClick={() => setMemoModal(null)}>
          <div
            style={{
              ...card,
              padding: 24,
              maxWidth: 460,
              width: '90%',
              boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>
              📋 {memoModal.name} 메모
            </div>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                fontSize: 12,
                color: C.text,
                lineHeight: 1.75,
                background: C.bg,
                borderRadius: 8,
                padding: 12,
                maxHeight: 280,
                overflowY: 'auto',
                margin: 0,
              }}
            >
              {memoModal.memo}
            </pre>
            <div style={{ textAlign: 'right', marginTop: 14 }}>
              <button
                onClick={() => setMemoModal(null)}
                style={{
                  padding: '6px 16px',
                  borderRadius: 8,
                  border: '1px solid ' + C.border,
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                닫기
              </button>
            </div>
          </div>
        </Overlay>
      )}

      {/* ── 삭제 확인 모달 ── */}
      {delConfirm && (
        <Overlay onClick={() => setDelConfirm(null)}>
          <div
            style={{ ...card, padding: 24, maxWidth: 320, width: '90%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
              환자 삭제
            </div>
            <p
              style={{
                fontSize: 12,
                color: C.sub,
                marginBottom: 18,
                lineHeight: 1.6,
              }}
            >
              정말 삭제하시겠습니까?
              <br />이 작업은 되돌릴 수 없습니다.
            </p>
            <div
              style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}
            >
              <button
                onClick={() => setDelConfirm(null)}
                style={{
                  padding: '7px 16px',
                  borderRadius: 8,
                  border: '1px solid ' + C.border,
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                취소
              </button>
              <button
                onClick={() => delP(delConfirm)}
                style={{
                  padding: '7px 16px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#E84860',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                삭제
              </button>
            </div>
          </div>
        </Overlay>
      )}

      {/* ── 추가/수정 모달 ── */}
      {modal && (
        <Overlay onClick={() => setModal(null)}>
          <div
            style={{
              ...card,
              padding: 24,
              maxWidth: 660,
              width: '95%',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 16 }}>
              {modal.mode === 'add' ? '환자 추가' : '환자 정보 수정'}
            </div>
            <FormGrid
              form={form}
              setF={setF}
              addCode={addCode}
              removeCode={removeCode}
            />
            <div
              style={{
                display: 'flex',
                gap: 8,
                justifyContent: 'flex-end',
                marginTop: 16,
              }}
            >
              <button
                onClick={() => setModal(null)}
                style={{
                  padding: '7px 18px',
                  borderRadius: 8,
                  border: '1px solid ' + C.border,
                  background: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                취소
              </button>
              <button
                onClick={saveP}
                style={{
                  padding: '7px 18px',
                  borderRadius: 8,
                  border: 'none',
                  background: C.ptC,
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                저장
              </button>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}
