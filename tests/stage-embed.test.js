/**
 * Stage Edition 2段階目: URL パラメータの安全化と、埋め込みコード生成のテスト
 * （node:test。外部パッケージ・外部接続なし）
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
global.window = global;
['js/stage/stage-params.js', 'js/stage/stage-embed.js']
    .forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }));

const P = global.StageParams;
const E = global.StageEmbed;
const q = (o) => '?' + new URLSearchParams(o).toString();

const BAD_URLS = [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', '  javascript:alert(1)', '\njavascript:alert(1)', 'java\tscript:alert(1)',
    'javascript://example.com/%0aalert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:msgbox(1)',
    'file:///etc/passwd', 'ftp://example.com/', 'mailto:a@example.com', 'tel:0120000000', 'line://ti/p/@abc',
    '//evil.example.com/', '/relative/path', 'relative', 'https:/one-slash.example.com', 'https://', 'https:///nohost',
    'https://user:pass@example.com/', 'https://user@example.com/', 'https://exa mple.com/', 'https://example.com/a b',
    'https://example.com/\u202Eexe.txt', 'https://example.com\\@evil.com', 'https://example.com/\u0000',
    'https://' + 'a'.repeat(3000) + '.com', '', '   ', null, undefined, 123, {}, ['https://example.com']
];
const GOOD_URLS = [
    ['https://lin.ee/AbCdEf', 'https://lin.ee/AbCdEf'],
    ['http://example.com', 'http://example.com/'],
    ['HTTPS://Example.COM/reserve?x=1&y=2#top', 'https://example.com/reserve?x=1&y=2#top'],
    ['  https://page.line.me/abc  ', 'https://page.line.me/abc'],
    ['https://例え.jp/予約', 'https://xn--r8jz45g.jp/%E4%BA%88%E7%B4%84']
];

test('p1) safeHttpUrl は http/https の絶対URLだけ通し、危ないURLをすべて拒否する', () => {
    BAD_URLS.forEach((u) => assert.equal(P.safeHttpUrl(u), '', 'should reject: ' + JSON.stringify(u)));
    GOOD_URLS.forEach(([u, want]) => assert.equal(P.safeHttpUrl(u), want, u));
    assert.equal(P.urlHost('https://lin.ee/x'), 'lin.ee');
    assert.equal(P.urlHost('javascript:alert(1)'), '');
});

test('p2) sanitizeText は制御文字・書字方向の制御を消し、長さを文字単位で切る', () => {
    assert.equal(P.sanitizeText('  サロン\u0000ルナ\u202E\u200B  ', 30), 'サロン ルナ');
    assert.equal(P.sanitizeText('a\r\nb\tc\u2028d', 30), 'a b c d');
    assert.equal(Array.from(P.sanitizeText('あ'.repeat(100), 30)).length, 30);
    // 絵文字（サロゲートペア）を途中で切らない
    const cut = P.sanitizeText('🌙'.repeat(40), 30);
    assert.equal(Array.from(cut).length, 30);
    assert.ok(!/[\uD800-\uDBFF]$/.test(cut), '上位サロゲートで終わらない');
    // HTML の文字は「文字として」残す（表示は textContent なので無害）。ここでは消さない。
    assert.equal(P.sanitizeText('<b>屋号</b>', 30), '<b>屋号</b>');
    [null, undefined, 1, {}, []].forEach((v) => assert.equal(P.sanitizeText(v, 30), ''));
});

test('p3) parse: テーマ・フラグ・屋号・CTA を安全に読む', () => {
    const r = P.parse(q({ theme: 'pop', lockTheme: '1', embed: 'true', brand: 'サロン・ルナ', ctaText: 'LINEで予約', ctaUrl: 'https://lin.ee/abc' }));
    assert.deepEqual(r, {
        theme: 'pop', lockTheme: true, embed: true, brand: 'サロン・ルナ',
        cta: { text: 'LINEで予約', url: 'https://lin.ee/abc', host: 'lin.ee' }
    });
    // 何も無ければ既定値
    assert.deepEqual(P.parse(''), { theme: null, lockTheme: false, embed: false, brand: '', cta: null });
    assert.deepEqual(P.parse(undefined), P.parse(''));
    // 未登録テーマ・変な値は無視
    ['TAROT ', 'Pop', 'Chrono'].forEach((t) => assert.ok(P.parse(q({ theme: t })).theme, t));
    assert.deepEqual(P.DEFAULT_THEME_IDS, ['chrono', 'tarot', 'pop'], '3テーマ。主役テーマ（星巡りの刻）が先頭');
    assert.equal(P.parse(q({ theme: 'chrono' })).theme, 'chrono');
    ['unknown', '../tarot', 'tarot<script>', '', 'constructor', '__proto__'].forEach((t) => assert.equal(P.parse(q({ theme: t })).theme, null, t));
    assert.equal(P.parse(q({ theme: 'sanmei' }), { themeIds: ['sanmei'] }).theme, 'sanmei');
    // フラグは 1 / true だけ
    ['0', 'false', 'yes', '', '11', 'on'].forEach((v) => assert.equal(P.parse(q({ lockTheme: v, embed: v })).lockTheme, false, v));
    // CTA: URL が危なければボタン自体を出さない。文言が無ければ既定文言
    BAD_URLS.filter((u) => typeof u === 'string').forEach((u) => assert.equal(P.parse(q({ ctaText: 'x', ctaUrl: u })).cta, null, u));
    assert.equal(P.parse(q({ ctaUrl: 'https://lin.ee/a' })).cta.text, P.DEFAULT_CTA_TEXT);
    assert.equal(P.parse(q({ ctaText: '\u0000\u202E ', ctaUrl: 'https://lin.ee/a' })).cta.text, P.DEFAULT_CTA_TEXT);
    // 長さ制限
    assert.equal(Array.from(P.parse(q({ brand: 'x'.repeat(500) })).brand).length, P.LIMITS.brand);
    assert.equal(Array.from(P.parse(q({ ctaText: 'y'.repeat(500), ctaUrl: 'https://a.jp' })).cta.text).length, P.LIMITS.ctaText);
    // 同じ名前が複数あるときは最初だけ
    assert.equal(P.parse('?ctaUrl=https://good.example/&ctaUrl=javascript:alert(1)').cta.url, 'https://good.example/');
    assert.equal(P.parse('?ctaUrl=javascript:alert(1)&ctaUrl=https://good.example/').cta, null);
    // URLSearchParams もそのまま受け取れる
    assert.equal(P.parse(new URLSearchParams('brand=%E5%B1%8B%E5%8F%B7')).brand, '屋号');
    // %エンコードされた javascript: も拒否
    assert.equal(P.parse('?ctaUrl=%6A%61%76%61%73%63%72%69%70%74%3Aalert(1)').cta, null);
    assert.equal(P.parse('?ctaUrl=%20javascript%3Aalert(1)').cta, null);
});

test('e1) normalizeConfig: 入力の誤りを日本語で知らせ、危ない値を落とす', () => {
    const ok = E.normalizeConfig({ brand: ' 星読みサロン ', theme: 'pop', lockTheme: true, ctaText: '予約する', ctaUrl: 'https://lin.ee/x' });
    assert.deepEqual(ok.errors, {});
    assert.deepEqual(ok.config, { brand: '星読みサロン', theme: 'pop', lockTheme: true, ctaText: '予約する', ctaUrl: 'https://lin.ee/x' });
    const bad = E.normalizeConfig({ brand: 'b'.repeat(40), theme: 'evil', ctaText: 'c'.repeat(40), ctaUrl: 'javascript:alert(1)' });
    assert.match(bad.errors.brand, /30文字/);
    assert.match(bad.errors.ctaText, /24文字/);
    assert.match(bad.errors.ctaUrl, /https:\/\//);
    assert.equal(bad.config.theme, 'chrono', '不正なテーマは主役テーマ（先頭）に戻る');
    assert.equal(E.normalizeConfig({ theme: 'evil' }, ['tarot', 'pop']).config.theme, 'tarot', '一覧を渡したときは、その先頭');
    assert.equal(bad.config.ctaUrl, '');
    assert.equal(bad.config.ctaText, '', 'URL が無ければ文言も出さない');
    assert.match(E.normalizeConfig({ ctaText: '予約' }).errors.ctaUrl, /URL/);
    assert.deepEqual(E.normalizeConfig(null).config, { brand: '', theme: 'chrono', lockTheme: false, ctaText: '', ctaUrl: '' });
});

test('e2) resolveBase: 設置先は http(s)。file: は警告つき。他は拒否', () => {
    assert.deepEqual(E.resolveBase('https://example.com/maya/stage.html?x=1#y'),
        { ok: true, url: 'https://example.com/maya/stage.html', isPublic: true, message: '' });
    const f = E.resolveBase('file:///C:/maya/stage.html');
    assert.equal(f.ok, true); assert.equal(f.isPublic, false); assert.match(f.message, /公開/);
    ['javascript:alert(1)', 'data:text/html,x', '', 'nope', null].forEach((b) => assert.equal(E.resolveBase(b).ok, false, String(b)));
    assert.match(E.resolveBase('http://example.com/stage.html').message, /https/);
});

const BASE = 'https://example.com/maya/stage.html';
const EVIL = { brand: '"><script>alert(1)</script>\'`&', theme: 'tarot', lockTheme: true, ctaText: '</script><img src=x onerror=alert(1)>', ctaUrl: 'https://lin.ee/abc?x="<>' };

test('p3b) 削除したテーマ（wamodern・fever・和モダン）を URL や設定で指定されても、エラーにせず初期テーマ（chrono）へ戻る', () => {
    ['wamodern', 'fever', 'WaModern', ' FEVER '].forEach((t) => {
        assert.equal(P.parse(q({ theme: t })).theme, null, t + ': parse は無視（null）');
        assert.equal(P.parse(q({ theme: t }), { themeIds: ['chrono', 'tarot', 'pop'] }).theme, null, t);
        assert.equal(E.normalizeConfig({ theme: t }, ['chrono', 'tarot', 'pop']).config.theme, 'chrono', t + ': 設定は先頭（chrono）');
        assert.equal(E.normalizeConfig({ theme: t }).config.theme, 'chrono', t + ': 一覧の指定なしでも chrono');
        assert.match(E.buildStageUrl(BASE, { theme: t }), /[?&]theme=chrono(&|$)/, t + ': 作る URL は chrono');
    });
    assert.ok(!P.DEFAULT_THEME_IDS.includes('wamodern') && !P.DEFAULT_THEME_IDS.includes('fever'));
});

test('e3) buildStageUrl: 往復で同じ設定に戻り、embed の有無を切り替えられる', () => {
    const line = E.buildStageUrl(BASE, EVIL, { embed: false });
    const hp = E.buildStageUrl(BASE, EVIL, { embed: true });
    assert.ok(line.startsWith(BASE + '?'));
    assert.equal(/[<>"'`\s]/.test(line), false, '生の危ない文字が URL に出ない: ' + line);
    const back = P.parse(new URL(line).search);
    assert.equal(back.theme, 'tarot');
    assert.equal(back.lockTheme, true);
    assert.equal(back.embed, false);
    assert.equal(back.brand, P.sanitizeText(EVIL.brand, 30));
    assert.equal(back.cta.url, P.safeHttpUrl(EVIL.ctaUrl));
    assert.equal(back.cta.text, P.sanitizeText(EVIL.ctaText, 24));
    assert.equal(P.parse(new URL(hp).search).embed, true);
    // 危ない ctaUrl は URL に入らない
    const noCta = E.buildStageUrl(BASE, { ctaText: 'x', ctaUrl: 'javascript:alert(1)' });
    assert.equal(/cta/i.test(noCta), false, noCta);
    assert.equal(E.buildStageUrl('javascript:alert(1)', {}), '');
    // 最小構成
    assert.equal(E.buildStageUrl(BASE, {}), BASE + '?theme=chrono');
});

test('e4) buildIframeCode: 属性は必ずエスケープされ、スクリプトは配信元と送り主を確かめる', () => {
    const code = E.buildIframeCode(BASE, EVIL, { height: 900 });
    const [iframe, script] = code.split('\n');
    assert.match(iframe, /^<iframe id="maya-kin-stage" src="https:\/\/example\.com\/maya\/stage\.html\?[^"<>]+" title="[^"<>]*"/);
    assert.equal((iframe.match(/</g) || []).length, 2, 'iframe 開始・終了タグ以外に < が無い');
    assert.equal((iframe.match(/"/g) || []).length % 2, 0);
    assert.ok(!/<script>alert/.test(code) && !/onerror=/.test(code.replace(/onerror%3D/gi, '')), '入力由来のタグが生で出ない');
    assert.match(iframe, /height:900px/);
    assert.match(iframe, /sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"/);
    assert.match(iframe, /referrerpolicy="strict-origin-when-cross-origin"/);
    assert.match(script, /^<script>\(function\(\)\{.*\}\)\(\);<\/script>$/);
    assert.equal((script.match(/<\/script>/g) || []).length, 1, 'script の終わりは1か所だけ');
    assert.match(script, /e\.origin!==o/);
    assert.match(script, /e\.source!==f\.contentWindow/);
    assert.match(script, /o="https:\/\/example\.com"/);
    // iframe の src を取り出して読み直すと、同じ設定になる
    const src = iframe.match(/src="([^"]+)"/)[1].replace(/&amp;/g, '&');
    const back = P.parse(new URL(src).search);
    assert.equal(back.embed, true);
    assert.equal(back.brand, P.sanitizeText(EVIL.brand, 30));
    // 高さは範囲に収める
    assert.match(E.buildIframeCode(BASE, {}, { height: 99999 }), /height:1600px/);
    assert.match(E.buildIframeCode(BASE, {}, { height: -5 }), /height:480px/);
    assert.match(E.buildIframeCode(BASE, {}, { height: 'abc' }), /height:820px/);
    // 自動調整なし / file: では script を付けない
    assert.equal(E.buildIframeCode(BASE, {}, { autoHeight: false }).includes('<script>'), false);
    assert.equal(E.buildIframeCode('file:///C:/x/stage.html', {}).includes('<script>'), false);
    assert.equal(E.buildIframeCode('javascript:alert(1)', {}), '');
});

test('e5) escapeHtml / jsString は脱出に使える文字を残さない', () => {
    assert.equal(E.escapeHtml('<a href="x" onclick=\'y\'>&`</a>'), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&#96;&lt;/a&gt;');
    const js = E.jsString('</script><script>alert(1)</script>\u2028&');
    assert.equal(/[<>&\u2028]/.test(js), false, js);
    assert.equal(JSON.parse(js), '</script><script>alert(1)</script>\u2028&');
});

// ---- stage.html への組み込みの静的検査 ----
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('s1) stage.html が params を controller より前に読み込み、CTA・屋号の受け皿を持つ', () => {
    const html = read('stage.html');
    const iParams = html.indexOf('js/stage/stage-params.js');
    const iCtl = html.indexOf('js/stage/stage-controller.js');
    assert.ok(iParams > 0 && iParams < iCtl, 'stage-params.js は controller より前');
    assert.match(html, /id="cta-link"[^>]*rel="noopener noreferrer"/);
    assert.match(html, /id="cta-link"[^>]*target="_blank"/);
    assert.equal(/id="cta-link"[^>]*href=/.test(html), false, 'href は検査後に JS で入れる');
    ['brand-line', 'rc-brand', 'cta-box', 'btn-share'].forEach((id) => assert.match(html, new RegExp('id="' + id + '"'), id));
});

test('s2) 屋号・CTA は textContent と safeHttpUrl 経由でだけ画面に入る', () => {
    const files = ['js/stage/stage-controller.js', 'js/stage/stage-ui.js', 'js/stage/stage-embed-ui.js'].filter((f) => fs.existsSync(path.join(ROOT, f)));
    const src = files.map(read).join('\n');
    assert.equal(/\.(innerHTML|outerHTML)\s*[+]?=|insertAdjacentHTML\s*\(|document\.write(ln)?\s*\(/.test(src), false);
    // href を設定している箇所は、すべて safeHttpUrl の結果を通す
    const hrefSets = src.match(/\.href\s*=|setAttribute\(\s*['"]href['"]/g) || [];
    assert.ok(hrefSets.length >= 1, 'CTA の href 設定がある');
    assert.match(src, /safeHttpUrl\(/);
    // パラメータを location から直接読む箇所は StageParams.parse だけ
    assert.equal((src.match(/location\.search/g) || []).length, 1);
    assert.match(src, /StageParams\.parse\(\s*root\.location\.search/);
});

test('b1) 埋め込みコード生成ツール: ファイルが揃い、500行以内で、入力を HTML として扱わない', () => {
    const files = ['embed-builder.html', 'css/builder.css', ...fs.readdirSync(path.join(ROOT, 'js/builder')).map((f) => 'js/builder/' + f)];
    files.forEach((f) => {
        const src = read(f);
        assert.ok(src.split('\n').length <= 500, f + ' が500行を超えている');
        if (/\.(js|html)$/.test(f)) assert.equal(/\.(innerHTML|outerHTML)\s*[+]?=|insertAdjacentHTML\s*\(|document\.write(ln)?\s*\(/.test(src), false, f);
    });
    const html = read('embed-builder.html');
    assert.match(html, /<meta name="robots" content="noindex">/);
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !/^(https?:|data:|#|\/\/)/.test(u));
    refs.forEach((u) => assert.ok(fs.existsSync(path.join(ROOT, u)), '見つからない: ' + u));
    assert.ok(html.indexOf('stage-params.js') < html.indexOf('stage-embed.js'), 'params → embed の順');
    assert.equal(/<script[^>]+src="https?:/.test(html), false, '外部 JS を使わない');
    // リンクの href は buildStageUrl の戻り値だけ
    const js = files.filter((f) => f.endsWith('.js')).map(read).join('\n');
    const hrefs = js.match(/\.href\s*=\s*([^;]+);/g) || [];
    hrefs.forEach((h) => assert.match(h, /new URL\(|lineUrl/, h));
    assert.match(js, /buildStageUrl\(/);
    assert.match(js, /e\.source\s*!==\s*win/, '高さ通知は自分のプレビューからだけ受け取る');
});

/** stage-embed-ui.js を、小さな偽の DOM の上で動かす */
function runEmbedUI(search, opts) {
    const els = {};
    const mkEl = (id) => {
        const attrs = {};
        return els[id] = {
            id, hidden: false, textContent: '', attrs,
            setAttribute(k, v) { attrs[k] = String(v); }, removeAttribute(k) { delete attrs[k]; },
            get href() { return attrs.href; }, set href(v) { attrs.href = String(v); },
            getBoundingClientRect: () => ({ height: 1234.2 })
        };
    };
    ['brand-line', 'rc-brand', 'theme-block', 'btn-nexttheme', 'cta-box', 'cta-link', 'cta-host', 'stage'].forEach(mkEl);
    const posted = [];
    const parent = (opts && opts.framed) ? { postMessage: (m, t) => posted.push([m, t]) } : null;
    const ctx = vm.createContext({
        URL, URLSearchParams, setTimeout,
        document: { title: 'マヤ暦KIN診断 | Stage Edition', body: { dataset: {} }, documentElement: { scrollHeight: 999 }, getElementById: (id) => els[id] || null },
        location: { search },
        addEventListener() {}, requestAnimationFrame: (fn) => fn()
    });
    ctx.parent = parent || ctx;
    ['js/stage/stage-params.js', 'js/stage/stage-embed-ui.js'].forEach((f) => vm.runInContext(read(f), ctx, { filename: f }));
    const cfg = ctx.StageEmbedUI.init(['chrono', 'tarot', 'pop']);
    return { els, ctx, cfg, posted };
}

test('s3) 偽の DOM で: 屋号は文字として入り、危ない ctaUrl ではボタンを出さない', () => {
    const evilBrand = '<img src=x onerror=alert(1)>';
    const ok = runEmbedUI(q({ brand: evilBrand, ctaText: 'LINEで予約', ctaUrl: 'https://lin.ee/abc', theme: 'pop', lockTheme: '1' }));
    assert.equal(ok.els['brand-line'].textContent, evilBrand, 'タグは解釈されず、そのままの文字');
    assert.equal(ok.els['brand-line'].hidden, false);
    assert.equal(ok.els['rc-brand'].textContent, '提供：' + evilBrand);
    assert.equal(ok.ctx.document.title, evilBrand + ' | マヤ暦KIN診断 | Stage Edition');
    assert.equal(ok.els['cta-link'].href, 'https://lin.ee/abc');
    assert.equal(ok.els['cta-link'].textContent, 'LINEで予約');
    assert.equal(ok.els['cta-host'].textContent, 'lin.ee へ移動します');
    assert.equal(ok.els['cta-box'].hidden, false);
    assert.equal(ok.els['theme-block'].hidden, true, 'テーマ固定で切替を隠す');
    assert.equal(ok.els['btn-nexttheme'].hidden, true);
    assert.equal(ok.ctx.document.body.dataset.hasCta, '1');
    assert.equal(ok.cfg.theme, 'pop');

    BAD_URLS.filter((u) => typeof u === 'string').forEach((u) => {
        const r = runEmbedUI(q({ ctaText: '押して', ctaUrl: u }));
        assert.equal(r.els['cta-box'].hidden, true, u);
        assert.equal(r.els['cta-link'].href, undefined, u);
        assert.equal(r.ctx.document.body.dataset.hasCta, '0');
    });
    const none = runEmbedUI('');
    assert.equal(none.els['brand-line'].hidden, true);
    assert.equal(none.els['rc-brand'].hidden, true);
    assert.equal(none.els['theme-block'].hidden, false);
    assert.equal(none.ctx.document.body.dataset.embed, '0');
});

test('s4) embed=1 で iframe の中なら、親へ高さ（数値だけ）を送る。iframe の外では送らない', () => {
    const framed = runEmbedUI('?embed=1&brand=x', { framed: true });
    assert.equal(framed.ctx.document.body.dataset.embed, '1');
    assert.deepEqual(framed.posted.map(([m, t]) => [m.type, m.height, Object.keys(m).length, t]), [['stage:height', 1235, 2, '*']]);
    framed.ctx.StageEmbedUI.notifyHeight();
    assert.equal(framed.posted.length, 1, '高さが変わらなければ送り直さない');
    assert.equal(runEmbedUI('?embed=1').posted.length, 0, 'iframe の外では送らない');
    assert.equal(runEmbedUI('?brand=x', { framed: true }).posted.length, 0, 'embed でなければ送らない');
});
