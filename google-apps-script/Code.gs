/**
 * 오픈예선 덱리스트 제출 → 구글 시트 연동 (Apps Script 웹 앱)
 *
 * 사이트(naro-decklist)가 제출이 들어올 때마다 이 웹 앱에 POST 합니다.
 *  - "덱리스트 제출" 탭: 확정 참가자 전원의 제출 현황(제출 여부·시각·횟수·전설·선발 챔피언·덱 보기 링크). 접수 ID 로 한 줄씩 갱신.
 *  - "확정접수명단" 탭의 "덱리스트" 열: 참가자별 덱 화면 링크로 맞춤.
 *  - action "tab": 관리자가 다른 탭(확정확인·확정접수명단 등)을 표째로 다시 씀("덱리스트 제출" 탭은 안 됨).
 *  - action "cells": 다른 탭의 서식·나머지 칸은 그대로 두고 지정한 칸만 씀(수식 "=..."도 됨).
 * 설치 방법은 같은 폴더의 README.md. SECRET 은 대회 설정에 입력한 웹 앱 비밀값과 같아야 합니다.
 */
const SECRET = 'PASTE_SECRET_HERE';
const SUBMIT_SHEET = '덱리스트 제출';
const ROSTER_SHEET = '확정접수명단';
const HEADERS = ['ID', '이름', 'Riot ID', '태그', '유형', '제출', '제출 시각(KST)', '제출 횟수', '전설', '선발 챔피언', '덱 보기'];

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_json' }); }
  if (body.secret !== SECRET) return json_({ ok: false, error: 'forbidden' });
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (body.action === 'tab') return json_({ ok: true, count: writeTab_(ss, body.name, body.values || [], body.opts || {}) });
    if (body.action === 'cells') return json_({ ok: true, count: writeCells_(ss, body.name, body.cells || {}) });
    const sh = submitSheet_(ss);
    if (body.action === 'replace') replaceAll_(sh, body.rows || []);
    else if (body.action === 'upsert') (body.rows || []).forEach((r) => upsert_(sh, r));
    else return json_({ ok: false, error: 'unknown_action' });
    if (body.rows && body.rows.length) linkRoster_(ss, body.rows);
    if (body.action === 'replace' || body.action === 'upsert') writeStats_(ss, body.stats || []);
    return json_({ ok: true, count: (body.rows || []).length });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** 브라우저로 웹 앱 주소를 열면 연결 확인용 메시지 */
function doGet() {
  return json_({ ok: true, app: '리프트바운드 덱리스트 시트 연동', columns: HEADERS.length, actions: ['replace', 'upsert', 'tab', 'cells'], tabOpts: ['backgrounds', 'fontColors', 'checkboxes', 'widths', 'plain'] });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function submitSheet_(ss) {
  let sh = ss.getSheetByName(SUBMIT_SHEET);
  if (!sh) sh = ss.insertSheet(SUBMIT_SHEET);
  if (sh.getLastRow() === 0 || sh.getRange(1, 1).getValue() !== 'ID') {
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#e8eef0');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** 사이트가 보내는 한 줄 → 시트 값 (덱 보기는 링크 수식) */
function values_(r) {
  return [r.no, r.name, r.riotId || '', r.tag ? '#' + r.tag : '', r.kind || '', r.submitted ? '제출' : '미제출', r.submittedAt || '', r.count || '',
    r.legend || '', r.champion || '', r.link ? '=HYPERLINK("' + r.link + '","덱 보기")' : ''];
}

/** 모든 제출 덱의 카드 이름별 총 장수를 통계 탭에 씁니다. */
function writeStats_(ss, stats) {
  const values = [['카드 이름', '총 장수']].concat(stats.map((r) => [r.name || '', Number(r.total) || 0]));
  let sh = ss.getSheetByName('카드 통계');
  if (!sh) sh = ss.insertSheet('카드 통계');
  sh.clear();
  if (sh.getFilter()) sh.getFilter().remove();
  sh.getRange(1, 1, values.length, 2).setValues(values);
  sh.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#e8eef0');
  sh.setFrozenRows(1);
  sh.getRange(1, 1, values.length, 2).createFilter();
}

/** 지금 시트의 ID → 전화번호 뒷자리 */
function replaceAll_(sh, rows) {
  sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold').setBackground('#e8eef0');
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, HEADERS.length).clearContent();
  if (!rows.length) return;
  sh.getRange(2, 1, rows.length, HEADERS.length).setValues(rows.map((r) => values_(r)));
  oneLineRows_(sh, 2, rows.length);
}

function upsert_(sh, r) {
  const last = sh.getLastRow();
  const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map((v) => String(v[0])) : [];
  const i = ids.indexOf(String(r.no));
  const row = i >= 0 ? i + 2 : last + 1;
  sh.getRange(row, 1, 1, HEADERS.length).setValues([values_(r)]);
  oneLineRows_(sh, row, 1);
}

/** 행 높이를 한 줄로 고정(덱 내용은 K열 "덱 보기" 링크로) */
function oneLineRows_(sh, row, n) {
  sh.getRange(row, 1, n, HEADERS.length).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP).setVerticalAlignment('middle');
  sh.setRowHeightsForced(row, n, 21);
}

/** 확정접수명단의 "덱리스트" 열(없으면 맨 끝에 만듦)을 참가자별 덱 화면 링크로 */
function linkRoster_(ss, rows) {
  const sh = ss.getSheetByName(ROSTER_SHEET);
  if (!sh) return;
  const lastCol = sh.getLastColumn(), last = sh.getLastRow();
  if (last < 2) return;
  const header = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  let col = header.indexOf('덱리스트') + 1;
  if (!col) { col = lastCol + 1; sh.getRange(1, col).setValue('덱리스트'); }
  const byNo = {};
  rows.forEach((r) => { if (r.link) byNo[String(r.no)] = r.link; });
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  const cells = sh.getRange(2, col, last - 1, 1);
  const current = cells.getFormulas();
  const out = ids.map((v, k) => {
    const link = byNo[String(v[0])];
    return [link ? '=HYPERLINK("' + link + '","덱 보기")' : (current[k][0] || cells.getValues()[k][0])];
  });
  cells.setValues(out);
}

/** action "tab": 탭 하나를 values(첫 줄 = 머리글)로 통째로 다시 씀. 없으면 만듦.
 *  "YYYY-MM-DD" · "YYYY-MM-DD HH:MM(:SS)" 글자는 날짜로 바꿔 넣음.
 *  opts.textCols(1부터 센 열 번호)는 글자 서식(0으로 시작하는 번호 보존), opts.formats = { 열번호: "yyyy-mm-dd" }
 *  opts.backgrounds · opts.fontColors = values 와 같은 크기의 색 표("#fff2cc" 또는 null) — 엑셀에서 칠한 색을 그대로 옮길 때
 *  opts.widths = { 열번호: 픽셀 }, opts.plain = true 면 첫 줄 머리글 꾸밈·고정·필터 없이(요약 탭용)
 *  opts.checkboxes = 체크박스로 보여 줄 칸 목록(A1 표기, 예: ["I2:J742", "L5"]) — TRUE/FALSE 값이 체크로 보임 */
function writeTab_(ss, name, values, opts) {
  if (!name || name === SUBMIT_SHEET) throw new Error('이 탭은 쓸 수 없습니다: ' + name);
  if (!values.length) throw new Error('빈 표');
  const width = Math.max.apply(null, values.map((r) => r.length));
  const rows = values.map((r) => {
    const out = r.map(cell_);
    while (out.length < width) out.push('');
    return out;
  });
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getFilter()) sh.getFilter().remove();
  sh.clear();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();   // 전에 넣은 체크박스도 지움
  // 칸 수를 표 크기에 딱 맞춤(엑셀에서 통째로 붙여넣다 1만6천 열까지 늘어난 탭은 구글 시트 1천만 칸 한도를 잡아먹음)
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  else if (sh.getMaxColumns() > width) sh.deleteColumns(width + 1, sh.getMaxColumns() - width);
  if (sh.getMaxRows() < rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length - sh.getMaxRows());
  else if (sh.getMaxRows() > rows.length + 1) sh.deleteRows(rows.length + 2, sh.getMaxRows() - rows.length - 1);
  (opts.textCols || []).forEach((c) => sh.getRange(1, c, rows.length, 1).setNumberFormat('@'));
  sh.getRange(1, 1, rows.length, width).setValues(rows);
  const all = sh.getRange(1, 1, rows.length, width);
  if (opts.backgrounds) all.setBackgrounds(grid_(opts.backgrounds, rows.length, width));
  if (opts.fontColors) all.setFontColors(grid_(opts.fontColors, rows.length, width));
  if (opts.checkboxes && opts.checkboxes.length) sh.getRangeList(opts.checkboxes).insertCheckboxes();
  Object.keys(opts.formats || {}).forEach((c) => sh.getRange(2, Number(c), Math.max(rows.length - 1, 1), 1).setNumberFormat(opts.formats[c]));
  Object.keys(opts.widths || {}).forEach((c) => sh.setColumnWidth(Number(c), opts.widths[c]));
  if (opts.plain) return rows.length;
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#e8eef0');
  sh.setFrozenRows(1);
  if (opts.freezeCols) sh.setFrozenColumns(opts.freezeCols);
  sh.getRange(1, 1, rows.length, width).createFilter();
  return rows.length - 1;
}

/** action "cells": { "N1": "=ARRAYFORMULA(...)", "P2:Q3": [[1, 2], [3, 4]] } — 지정한 칸만 씀. 탭을 지우지 않으니 사용자가 꾸민 탭에도 씀 */
function writeCells_(ss, name, cells) {
  if (!name || name === SUBMIT_SHEET) throw new Error('이 탭은 쓸 수 없습니다: ' + name);
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('탭이 없습니다: ' + name);
  const keys = Object.keys(cells);
  keys.forEach((a1) => {
    const v = cells[a1], rg = sh.getRange(a1);
    if (Array.isArray(v)) rg.setValues(v.map((r) => r.map(cell_)));
    else rg.setValue(cell_(v));
  });
  return keys.length;
}

/** 색 표를 rows×width 로 맞춤(모자라면 null = 색 없음) */
function grid_(g, h, w) {
  const out = [];
  for (let i = 0; i < h; i++) {
    const r = (g[i] || []).slice(0, w);
    while (r.length < w) r.push(null);
    out.push(r);
  }
  return out;
}

function cell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v !== 'string') return v;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(v);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : v;
}
