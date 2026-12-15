// node tests/mcp-search-readable.cjs <Chrome 或 Chromium 可执行文件路径>
// 仅运行单页中的卡片、Markdown 与图片展示代码；不启动应用，不接入 MCP 或用户数据。
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { execFile } = require('node:child_process');
const { createServer } = require('node:http');
const { promisify } = require('node:util');
const assert = require('node:assert/strict');

const source = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
function section(from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  assert(start >= 0 && end > start, '无法提取卡片代码：' + from);
  return source.slice(start, end);
}

function checkCards() {
  const host = document.querySelector('#cv-msgs');
  const query = JSON.stringify({ query: '示例' });
  const url = 'https://example.org/a';
  const name = 'mcp.parallel.web_search';
  const code = 'const text = "' + 'a'.repeat(160) + '";';
  const text = '**文档**\n\n~~~js\n' + code + '\n~~~\n\n' + '长卡正文。\n\n'.repeat(75);
  const response = JSON.stringify({ results: [
    { title: '文档', url, excerpts: [text] },
    { title: '无有效来源', url: 'about:blank' }
  ] });
  const image = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  const result = { ok: true, response, images: [image] };
  const before = JSON.stringify(result);
  let passed = 0;
  function check(value, label) {
    if (!value) throw Error(label);
    passed++;
  }
  function card(tool, data) {
    return host.appendChild(wsOpCard({ type: 'tool', name: tool, args: query }, data));
  }
  const visible = el => el && el.getClientRects().length > 0;
  const main = card(name, result);
  const other = card('mcp.exa.web_search_exa', { ok: true, response: 'Title: Exa\nURL: ' + url + '\nText: 正文' });
  const find = selector => main.querySelector(selector);
  const imageRow = find('.ws-op-imgs');
  check(imageRow && !visible(imageRow) && !visible(find('details')), '搜索卡默认收起，图片不应外露');
  main.click();
  other.click();
  const [first, second] = main.querySelectorAll('details');
  check(first.open && !second.open && visible(imageRow), '首条默认展开，图片可见');
  check(find('.ws-sr-q').textContent.includes('示例') && first.querySelector('a').href === url, '查询词及原始来源');
  check(other.querySelector('.ws-sr-title').textContent === 'Exa' &&
    [main, other].every(c => c.querySelector('.ws-sr-idx').textContent === '1.'), 'Exa 文本回传与逐卡编号');
  second.querySelector('summary').click();
  check(second.open && first.open && !second.querySelector('a'), '独立展开，非 HTTP(S) 来源不可点击');
  const pre = find('pre');
  check(find('strong') && pre.textContent === code && pre.scrollWidth > pre.clientWidth &&
    host.scrollWidth === host.clientWidth, 'Markdown 与长代码横向滚动');

  host.scrollTop = 400;
  const offset = host.scrollTop;
  const input = document.querySelector('textarea');
  input.focus({ preventScroll: true });
  const bar = document.querySelector('.ws-sr-dock');
  check(offset > 0 && visible(bar) && bar.textContent.includes(name) &&
    bar.getBoundingClientRect().bottom < input.getBoundingClientRect().top, '聚焦输入框时长卡操作栏可用');
  const button = action => bar.querySelector('[data-ws-dv="' + action + '"]');
  const event = new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' });
  check(!button('raw').dispatchEvent(event), '触控操作不转移输入焦点');
  button('raw').click();
  check(visible(find('.ws-sr-raw')) && find('.ws-sr-raw').textContent === response + '\n\n参数：' + query &&
    visible(other.querySelector('details')), '原始回传与参数完整，另一张卡不受影响');
  find('.ws-sr-tab').click();
  check(Math.abs(host.scrollTop - offset) < 2 && second.open && JSON.stringify(result) === before, '返回原阅读位置，展开状态与保存数据不变');
  button('col').click();
  check(!visible(first) && visible(other.querySelector('details')), '操作栏仅收起当前卡');

  for (const [tool, data] of [[name, { ...result, response: '未知格式' }], [name, { ...result, ok: false }],
    [name, { ...result, running: true }], ['mcp.other.lookup', result]]) {
    const fallback = card(tool, data);
    check(!fallback.querySelector('.ws-sr-wrap') && visible(fallback.querySelector('.ws-op-imgs')),
      tool + ' 未识别、未成功或非搜索卡仍应显示图片');
    fallback.click();
    check(visible(fallback.querySelector('.ws-op-detail')), '通用工具卡仍可核对详情');
  }
  const cut = card(name, { ok: true, response: _ibCut(JSON.stringify({ results: [
    { title: '长文', url, text: '字'.repeat(13000) }
  ] }), 12000) });
  cut.click();
  check(visible(cut.querySelector('.ws-sr-cut')), '保存上限截断提示');
  return passed;
}

const html = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
<style>${section('.ws-op-card{', '.ws-op-detail-actions{')}
*{box-sizing:border-box}body{margin:0}.cv-head{height:40px}#cv-msgs{height:360px;overflow:auto;width:390px}
</style><body class="on-conv"><main id="conv"><div class="cv-head"></div>
<div id="cv-msgs"></div><div class="cv-input"><textarea></textarea></div></main>
<output id="result"></output><script>
const output = document.querySelector('output');
window.onerror = message => { output.textContent = 'FAIL: ' + message };
console.error = window.onerror;
</script><script>
${section('function _hasCJK(', 'function mdSoften(')}
${section('function esc(s){if(s==null)', '\n')}
${section('const WS_META=', 'function wsFileCard(')}
</script>
${section('<script id="ib-mcpimg-pack">', '</script>')}</script>
<script>if (!output.textContent) {
  const count = (${checkCards.toString()})();
  if (!output.textContent) output.textContent = 'PASS: ' + count;
}</script>`;

async function run() {
  const chrome = process.argv[2];
  assert(chrome, '请在命令末尾指定 Chrome 或 Chromium 路径');
  const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:" });
    response.end(html);
  });
  const profile = fs.mkdtempSync(path.join(tmpdir(), 'mcp-card-'));
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const { stdout } = await promisify(execFile)(chrome, [
      '--headless', '--disable-background-networking', '--no-first-run', '--disable-sync',
      '--user-data-dir=' + profile, '--dump-dom', 'http://127.0.0.1:' + server.address().port
    ], { windowsHide: true, timeout: 30000 });
    const result = stdout.match(/<output id="result">([^<]*)<\/output>/)?.[1];
    assert.match(result || '测试页面未完成', /^PASS: \d+$/);
    console.log(result);
  } finally {
    server.close();
    if (path.dirname(profile) === path.resolve(tmpdir()) && !fs.lstatSync(profile).isSymbolicLink())
      fs.rmSync(profile, { recursive: true, maxRetries: 3 });
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
