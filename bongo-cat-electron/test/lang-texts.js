// Finds the Polish texts written in the app's code: the fixed texts of the window (index.html) and the texts in the
// scripts of the window and of the app's main part. Used by test/lang.test.js to see that each has its English.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SCRIPTS = ['renderer/app.js', 'renderer/outfit-editor.js', 'renderer/bars-layout.js', 'renderer/extra-outfits.js', 'renderer/pet-colors.js', 'renderer/cat-screen.js',
    'main.js', 'src/outfit-store.js'];
// Words that only Polish texts of this app have (short ones that English shares, like "do", are left out)
const WORDS = new Set(['kot', 'kota', 'kocie', 'kotem', 'kotu', 'jest', 'nie', 'się', 'przez', 'dla', 'oraz', 'albo', 'żeby', 'programu', 'wgraj', 'strój', 'stroju', 'zwierzak', 'jasny', 'ciemny', 'rozmiar',
    'nazwa', 'godzina', 'procesor', 'tempo', 'pisanie', 'pisania', 'ekran', 'ekranu', 'kolor', 'ustawienia', 'dzień', 'dni', 'dziś', 'rekord', 'czas', 'klawisze', 'smoczek', 'pirat', 'detektyw', 'rycerz', 'wiking',
    'kucharz', 'okulary', 'syjamski', 'ognisty', 'lodowy', 'fioletowy', 'zielony', 'podstawowy', 'wszystkie', 'aplikacja', 'gotowe', 'teraz', 'jak', 'bez', 'na', 'po', 'za', 'seria', 'karty', 'zamknij', 'popraw',
    'dodaj', 'drewno', 'szare', 'czarne', 'zielone', 'niebieskie', 'czerwone', 'morska', 'bordowa', 'czarna', 'szara', 'kremowa', 'granatowa', 'niebieska', 'zielona', 'fioletowa', 'atramentowa', 'samo', 'ma']);
const looksPolish = (text) => /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(text) || text.toLowerCase().split(/[^a-ząćęłńóśźż]+/).some((word) => WORDS.has(word));
// Not texts for the user: what is written to the log, what the code compares with, markup
const notShown = (text) => /^[a-z0-9_.:#\[\]=" -]*$/.test(text) || /say\(/.test(text) || /^[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż ·,]/.test(text) || /<[a-z]/.test(text) || /^[A-Z][a-z]+ [a-z ]+(error|failed|initialized|mode)\b/.test(text) || /^(Failed|Error|Could not|Cannot|Missing|Updating|Connecting|Settings|The colour)\b/.test(text);

const AS_READ = {
    'jak w motywie (': ['jak w motywie (jasnym)', 'jak w motywie (ciemnym)'],
    'Nie widzę klawiatury, więc kot nie stuka.': ['Nie widzę klawiatury, więc kot nie stuka. Uruchom aplikację jako administrator.', 'Nie widzę klawiatury, więc kot nie stuka. Uruchom aplikację jako administrator. (EPERM)']
};

function polishTexts() {
    const out = [];
    const add = (file, text, sample = text) => { if (text.trim() && !out.some((one) => one.text === text)) out.push({ file, text, sample }); };
    const page = fs.readFileSync(path.join(ROOT, 'renderer/index.html'), 'utf8');
    const body = page.slice(page.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '');
    for (const [, text] of body.matchAll(/>([^<>]+)</g)) if (looksPolish(text)) add('renderer/index.html', text.replace(/\s+/g, ' ').trim());
    for (const [, , text] of body.matchAll(/(aria-label|title|placeholder|alt)="([^"]+)"/g)) if (looksPolish(text)) add('renderer/index.html', text);
    for (const file of SCRIPTS) {
        const code = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([;{}),\s])\/\/[^\n]*/g, '$1');
        for (const found of code.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"((?:[^"\\\n]|\\.)*)"/g)) {
            const text = (found[1] ?? found[2] ?? found[3] ?? '').replace(/\\n/g, '\n').replace(/\\'/g, "'");
            if (!looksPolish(text) || notShown(text)) continue;
            // A text with a piece that is there or not ("${ready ? ' and more' : ''}") is tried both ways; the note that
            // nothing changed on the cat is put in as it reads; what else changes is tried with a stand-in (a port)
            // Two texts whose changing piece is itself a choice of texts: tried as they really read
            const asRead = Object.entries(AS_READ).find(([start]) => text.startsWith(start));
            if (asRead) { asRead[1].forEach((sample, index) => add(file, `${text} (${index + 1})`, sample)); continue; }
            const optional = /\$\{[^{}]*\? [`']([^`']*)[`'] : ''\}/g;
            const filled = (sample) => sample.replace(/\$\{UPDATE_UNCHANGED\}/g, ' Na kocie nic się nie zmieniło.').replace(/\$\{[^}]*\}/g, 'COM4');
            if (optional.test(text)) {
                add(file, text + ' (with)', filled(text.replace(optional, (_all, piece) => piece.replace(/\$\{[^}]*\}/g, 'COM4'))));
                add(file, text + ' (without)', filled(text.replace(optional, '')));
            } else add(file, text, filled(text));
        }
    }
    return out;
}

module.exports = { polishTexts, looksPolish };
