const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { EN, PATTERNS, english, translator } = require('../renderer/lang');
const { polishTexts } = require('./lang-texts');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const POLISH = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

test('every Polish text written in the app has its English', () => {
    const texts = polishTexts();
    assert.ok(texts.length > 200, `only ${texts.length} texts found: the search for them is broken`);
    const without = texts.filter(({ sample }) => english(sample) === sample || POLISH.test(english(sample)));
    assert.deepEqual(without.map(({ file, text, sample }) => `${file}: ${text} => ${english(sample)}`), []);
});

test('the English texts are English: no Polish letters, and what changes in a text is kept', () => {
    for (const [polish, inEnglish] of Object.entries(EN)) {
        assert.ok(inEnglish.trim().length > 0, polish);
        assert.ok(!POLISH.test(inEnglish), `${polish} => ${inEnglish}`);
        // A text ends in English as it does in Polish: a full stop, an ellipsis, nothing
        if (!/\btemp\.$/i.test(inEnglish)) assert.equal(/[.…:!?]$/.exec(inEnglish)?.[0] ?? '', /[.…:!?]$/.exec(polish)?.[0] ?? '', `${polish} => ${inEnglish}`); // "temp." is a shortening
    }
    for (const [polish, inEnglish] of PATTERNS) {
        assert.ok(!POLISH.test(inEnglish), inEnglish);
        assert.deepEqual([...inEnglish.matchAll(/\{\d\}/g)].map(String).sort(), [...polish.matchAll(/\{\d\}/g)].map(String).sort(), polish);
    }
});

test('texts are put together the way the app puts them together', () => {
    assert.equal(english('Port COM4'), 'Port COM4');
    assert.equal(english('Kot jest odłączony'), 'The cat is disconnected');
    assert.equal(english('COM7 nie odpowiada. Sprawdź kabel i czy inny program nie używa tego portu.'), 'COM7 does not answer. Check the cable and whether another program is using this port.');
    // A pattern of one sentence does not swallow a text of two
    assert.equal(english('Port jest otwarty, ale kot milczy. Sprawdź, czy to port kota, i odłącz oraz podłącz kabel.'),
        "The port is open but the cat is silent. Check that this is the cat's port, then unplug the cable and plug it in again.");
    // A list inside a text
    assert.equal(english('Nie zna jeszcze: jasnego ekranu, zwierzaków (pokazuje kota). Zobaczysz to na nim po wgraniu nowego programu.'),
        'It does not know yet: the light screen, pets (it shows the cat). You will see it on the cat after uploading the new program.');
    // A name inside a text is translated too; a name that is the user's own stays
    assert.equal(english('Łoś ma własny wygląd. Futra i stroje są tylko dla kota; Twój wybór dla kota czeka, aż do niego wrócisz.'),
        'Moose has its own look. Furs and outfits are only for the cat; your choice for the cat waits until you return to it.');
    assert.equal(english('Popraw albo usuń strój Mój kapelusz'), 'Edit or delete the outfit Mój kapelusz');
    assert.equal(english('Nie udało się zapisać: Obrazek ma zły rozmiar.'), 'Could not save: The picture has the wrong size.');
    assert.equal(english('2 godz. 5 min'), '2 h 5 min');
    assert.equal(english('1 dzień'), '1 day');
    assert.equal(english('12 dni'), '12 days');
    // The space around a text is kept, and what is no text of the app comes back as it is
    assert.equal(english('\n   Strój '), '\n   Outfit ');
    for (const same of ['CPU', '14:30', '2:30 PM', 'COM4', '', '   ', 'Bongo Cat', '72']) assert.equal(english(same), same);
});

test('Polish stays Polish, and the app\'s main part and the window both take the language from one place', () => {
    assert.equal(translator('pl')('Kot jest odłączony'), 'Kot jest odłączony');
    assert.equal(translator('en')('Zakończ Bongo Cat'), 'Quit Bongo Cat');
    const main = read('main.js'), page = read('renderer/index.html'), preload = read('preload.js'), window = read('renderer/app.js');
    // The system's language unless the user chose one: Polish on a Polish system, English on every other
    assert.match(main, /return choice !== 'auto' \? choice : \(String\(app\.getLocale\(\)\)\.toLowerCase\(\)\.startsWith\('pl'\) \? 'pl' : 'en'\);/);
    for (const label of ['Pokaż Bongo Cat', 'Ustawienia', 'Uruchamiaj razem z Windowsem', 'Zakończ Bongo Cat']) assert.ok(main.includes(`label: say('${label}')`), label);
    assert.match(main, /settingsManager\.set\('language', choice\);\s+if \(tray\) updateTrayMenu\(\);/);
    assert.match(preload, /language: ipcRenderer\.sendSync\('get-language'\),/);
    // The language is known before the window's other scripts write their first text
    assert.ok(page.indexOf('<script src="lang.js">') > 0 && page.indexOf('<script src="lang.js">') < page.indexOf('<script src="bars-layout.js">'));
    assert.match(page, /<select id="language">\s+<option value="auto">Jak w systemie<\/option>\s+<option value="pl">Polski<\/option>\s+<option value="en">English<\/option>/);
    assert.match(window, /await api\.setLanguage\(target\.value\);\s+location\.reload\(\);/);
    // Dates and numbers follow the language
    assert.ok(!window.includes("'pl-PL'") && window.split('LANG.locale').length === 5);
});
