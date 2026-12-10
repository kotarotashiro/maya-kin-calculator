/**
 * シェア画像のテーマ: 読み込み順と、ポップが無いときの警告（node:test。外部接続なし）
 * - stage-sharecard-pop.js が themes.js より先に読まれても pop が登録される
 * - pop のファイルが無い（登録されない）ときは、タロットに戻りつつ console.warn を1回だけ出す
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
function world(files) {
    const warns = [];
    const sb = { console: { warn: (...a) => warns.push(a.join(' ')), log() {}, error() {} } };
    sb.globalThis = sb;
    vm.createContext(sb);
    files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/stage/' + f), 'utf8'), sb, { filename: f }));
    return { sb, warns };
}

test('o1) 読み込み順が逆（pop → themes）でも pop が登録される。警告は出ない', () => {
    const { sb, warns } = world(['stage-sharecard-pop.js', 'stage-sharecard-themes.js']);
    const pop = sb.StageShareThemes.get('pop');
    assert.equal(pop.id, 'pop');
    assert.notEqual(pop, sb.StageShareThemes.get('tarot'));
    assert.equal(sb.StageShareThemes.ids().join(','), 'chrono,tarot,wamodern,pop,fever');
    assert.equal(warns.length, 0);
    assert.equal(sb.StageShareThemesPending.length, 0, '取り込んだら空にする');
});

test('o2) 通常の順（themes → pop）でも登録される。2回 register しても上書きされない', () => {
    const { sb, warns } = world(['stage-sharecard-themes.js', 'stage-sharecard-pop.js']);
    const pop = sb.StageShareThemes.get('pop');
    assert.equal(pop.id, 'pop');
    sb.StageShareThemes.register('pop', { id: 'hijack' });
    assert.equal(sb.StageShareThemes.get('pop'), pop);
    assert.equal(warns.length, 0);
});

test('o3) pop のファイルが無いと、タロットに戻り console.warn を1回だけ出す。未知の id では警告しない', () => {
    const { sb, warns } = world(['stage-sharecard-themes.js']);
    const T = sb.StageShareThemes;
    assert.equal(T.get('nope'), T.get('tarot'));
    assert.equal(warns.length, 0, '未知の id は警告しない');
    assert.equal(T.get('pop'), T.get('tarot'));
    assert.equal(T.get('pop'), T.get('tarot'));
    assert.equal(warns.length, 1, '警告は1回だけ');
    assert.match(warns[0], /pop/);
});
