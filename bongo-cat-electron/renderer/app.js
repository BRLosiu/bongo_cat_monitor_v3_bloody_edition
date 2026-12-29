/**
 * The app window. Every change is applied and saved right away.
 */
const api = window.electronAPI;
const $ = (id) => document.getElementById(id);

const STATS = {
  cpu: { name: 'Procesor', short: 'CPU', unit: '%', read: (stats) => stats.cpu?.usage },
  cpu_temp: { name: 'Temp. procesora', unit: '°C', read: (stats) => stats.cpu?.temperature },
  memory: { name: 'Pamięć', short: 'RAM', unit: '%', read: (stats) => stats.memory?.usage },
  gpu: { name: 'Karta graficzna', unit: '%', read: (stats) => stats.gpu?.usage },
  gpu_temp: { name: 'Temp. karty', unit: '°C', read: (stats) => stats.gpu?.temperature }
};

const PRESETS = {
  Podstawowy: ['cpu', 'memory'],
  'Do gier': ['cpu', 'cpu_temp', 'gpu', 'gpu_temp'],
  Wszystkie: Object.keys(STATS),
  Żadne: []
};

const OUTFITS = {
  '': 'Bez stroju',
  basebal_hat: 'Czapka z daszkiem',
  wizard: 'Kapelusz czarownicy',
  wizard2: 'Kapelusz czarodzieja',
  gentelman: 'Dżentelmen',
  katana: 'Katana',
  band: 'Czerwona opaska',
  berserk: 'Berserk',
  kratos: 'Kratos',
  luffy: 'Luffy',
  mario_hat: 'Czapka Mario',
  naruto_headband: 'Opaska Naruto',
  ...EXTRA_OUTFITS
};
const FURS = { stock: 'Biały', siamese: 'Syjamski', cyber: 'Cyber', demon: 'Demon' };
// Who sits on the cat's screen. A pet has its own shape, so the cat's furs and outfits are not for it
const PETS = { '': 'Kot', smoczek: 'Smoczek', los: 'Łoś' };
const PETS_SINCE = 8; // The first program of the cat that knows pets
const PET_COLORS_SINCE = 9; // The first one that knows a pet's colour versions
const TYPING_SINCE = 10; // The first one that shows another number about typing beside the clock, and cheers for a record
const ROOM_SINCE = 11; // The first one that knows own colours of the wall and the desk
const SPARKS_SINCE = 13; // The first one that really draws the sparks of fast typing
const BIG_PET_SPARKS_SINCE = 15; // The first one that gives a pet the cat's own, larger sparks
// What the cat can show beside the clock; under it always the best speed of the day
const TYPING_ON_CAT = {
  wpm: 'Tempo w tej chwili (WPM)',
  average: 'Średnie tempo dziś (AVG)',
  keys: 'Klawisze dziś (KEYS)',
  minutes: 'Minuty pisania dziś (MIN)',
  corrections: 'Poprawki dziś (FIX)',
  streak: 'Seria dni (DAYS)',
  best: 'Rekord wszech czasów (BEST)'
};

// The firmware's own defaults, shown until something is changed
const DEFAULTS = { screenStyle: 'dark', wallColor: '', deskColor: '', showWpm: true, typingOnCat: 'wpm', showTime: true, timeFormat: '24', sleepTimeout: 5, brightness: 100, autoDimTimeout: 5 };

const settings = { ...DEFAULTS, selectedStats: [] };
let appearance = { skin: 'stock', element: '', pet: '', petColor: '', rememberOnStartup: true };
let connection = { connected: false, port: null };
let catUpdate = { available: false, level: null, name: '', running: false }; // The program for the cat that the app brought
let typing = null; // The typing statistics as the app's main part last sent them
let colorCardShown = false; // The cat shows the card of colour patches instead of its outfit
let knownPort = '';
let stats = {};
let wpm = 0;
let platform = '';
let ownOutfits = [];
const catScreen = new CatScreen($('screen'));

// ---------- Settings ----------

let saveTimer = null;

function changeSettings(changes) {
  Object.assign(settings, changes);
  showOldCat();
  showRoomColors();
  render();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveSettings, 200);
}

async function saveSettings() {
  const result = await api.applyEnhancedSettings(settings);
  if (!result.success) showNotice(`Nie udało się zapisać ustawień: ${result.error}`);
}

async function loadSettings() {
  const saved = await api.getSettings();
  Object.assign(settings, saved.display, { selectedStats: saved.activeStats });
  knownPort = saved.lastUsedPort;

  // Older versions kept the chosen stats only in this window
  const old = JSON.parse(localStorage.getItem('enhancedStatsConfig') || 'null');
  if (!saved.display.selectedStats && Array.isArray(old) && old.length > 0) {
    changeSettings({ selectedStats: old.filter((stat) => STATS[stat]) });
  }

  appearance = await api.getAppearance();
  setOwnOutfits(await api.getOutfits());
}

// ---------- What the window shows ----------

function formatTime(date = new Date()) {
  const minutes = String(date.getMinutes()).padStart(2, '0');
  if (settings.timeFormat === '24') return `${String(date.getHours()).padStart(2, '0')}:${minutes}`;
  return `${date.getHours() % 12 || 12}:${minutes} ${date.getHours() < 12 ? 'AM' : 'PM'}`;
}

function render() {
  const time = formatTime();
  const isShown = { wpm: settings.showWpm, time: settings.showTime };
  $('value-wpm').textContent = wpm;
  $('value-time').textContent = time;
  for (const [key, { unit, read }] of Object.entries(STATS)) {
    const value = read(stats);
    isShown[key] = settings.selectedStats.includes(key);
    $(`value-${key}`).textContent = typeof value === 'number' ? `${Math.round(value).toLocaleString(LANG.locale)}${unit}` : '–';
  }
  for (const [key, shown] of Object.entries(isShown)) $(`show-${key}`).checked = shown;

  setSlider('brightness', settings.brightness, `${settings.brightness}%`);
  setSlider('sleepTimeout', settings.sleepTimeout, `${settings.sleepTimeout} min`);
  $('timeFormat').value = settings.timeFormat;
  if (document.activeElement !== $('autoDimTimeout')) $('autoDimTimeout').value = settings.autoDimTimeout;
  $('dimNote').textContent = settings.autoDimTimeout === 0 ? 'Teraz wyłączone. Wpisz liczbę minut, żeby włączyć.' : 'Wpisz 0, żeby wyłączyć.';

  document.querySelectorAll('[name="screenStyle"]').forEach((input) => { input.checked = input.value === settings.screenStyle; });
  const now = new Date();
  const chosen = (key) => (settings.selectedStats.includes(key) ? Math.round(STATS[key].read(stats) || 0) : null);
  catScreen.update({
    awake: connection.connected === true,
    theme: settings.screenStyle,
    wall: settings.wallColor,
    desk: settings.deskColor,
    roomKnown: !(connection.connected === true && connection.firmware < ROOM_SINCE),
    sparksKnown: !(connection.connected === true && connection.firmware < SPARKS_SINCE),
    petSparksBig: !(connection.connected === true && connection.firmware < BIG_PET_SPARKS_SINCE),
    bars: {
      hour: now.getHours(), minute: now.getMinutes(), showTime: settings.showTime, hours24: settings.timeFormat === '24',
      wpm, showWpm: settings.showWpm, cpu: chosen('cpu'), cpuTemp: chosen('cpu_temp'), gpu: chosen('gpu'),
      gpuTemp: chosen('gpu_temp'), ram: chosen('memory'), keys: null,
      ...typingBesideClock()
    },
    sleepMinutes: settings.sleepTimeout,
    // The colour card stands in for the outfit, on the plain cat
    outfit: colorCardShown ? 'color-card' : appearance.element,
    fur: appearance.skin,
    pet: colorCardShown ? '' : appearance.pet || '',
    petsKnown: !(connection.connected === true && connection.firmware < PETS_SINCE),
    petColor: appearance.petColor || '',
    petColorsKnown: !(connection.connected === true && connection.firmware < PET_COLORS_SINCE),
    isOld: connection.firmware === 1,
    pawsOverOutfit: !(connection.connected === true && connection.firmware < 7),
    content: {
      wpm: settings.showWpm ? `WPM: ${wpm}` : null,
      time: settings.showTime ? time : null,
      stats: ['cpu', 'memory'].map((key) => `${STATS[key].short}:${Math.round(STATS[key].read(stats) || 0)}%`)
    }
  });
}

function setSlider(id, value, label) {
  const slider = $(id);
  slider.value = value;
  slider.style.setProperty('--filled', `${((value - slider.min) / (slider.max - slider.min)) * 100}%`);
  $(`${id}Value`).textContent = label;
}

function showNotice(text, canRetry = false) {
  $('notice').hidden = !text;
  $('noticeText').textContent = text || '';
  $('noticeRetry').hidden = !canRetry;
}

/** The largest size at which every dot of the cat's screen covers whole pixels of the monitor */
function fitDevice() {
  const room = Math.min(window.innerHeight - 220, 760);
  const roomBeside = window.innerWidth - 96 - 56 - 54 - 540;
  const scale = Math.min(room / 320, roomBeside / 240) * window.devicePixelRatio;
  const size = Math.max(1, Math.floor(scale * 2) / 2) / window.devicePixelRatio;
  $('screen').style.width = `${240 * size}px`;
  $('screen').style.height = `${320 * size}px`;
  document.querySelector('.window').classList.toggle('tall', window.innerHeight > 1040);
}

// ---------- Connection ----------

let wasDisconnectedByHand = false;
let failedPort = null;

/** Connected to (by hand), but it told nothing about itself: no program that runs, or not a cat at all */
const isSilent = ({ connected, firmware }) => connected === true && !(firmware > 0);

function showConnection(status) {
  connection = status;
  const { connected, port } = status;
  const button = $('connect');
  $('device').classList.toggle('off', connected !== true);
  $('port').hidden = connected !== false;
  button.disabled = connected === 'connecting';
  button.classList.toggle('main', connected === false);

  if (connected === true) {
    knownPort = port;
    failedPort = null;
    wasDisconnectedByHand = false;
    // Connecting by hand goes through also when the board says nothing: its program may have been cut off in the
    // middle of writing. That is not a cat with an older program, and writing the program again is what it needs
    $('connectionTitle').textContent = isSilent(status) ? 'Kot nie odpowiada' : 'Kot jest podłączony';
    $('connectionNote').textContent = `Port ${port}`;
    button.textContent = 'Rozłącz';
  } else if (connected === 'connecting') {
    $('connectionTitle').textContent = 'Budzę kota…';
    $('connectionNote').textContent = `Łączę się przez ${port}`;
    button.textContent = 'Połącz';
  } else {
    $('connectionTitle').textContent = 'Kot jest odłączony';
    button.textContent = 'Połącz';
    refreshPorts();
  }
  showOldCat();
  showColorCardButton();
  render();
}

function explainDisconnected(ports) {
  if (failedPort) return `${failedPort} nie odpowiada. Sprawdź kabel i czy inny program nie używa tego portu.`;
  if (wasDisconnectedByHand) return 'Kliknij Połącz, kiedy zechcesz wrócić.';
  if (knownPort && !ports.some(({ path }) => path === knownPort)) return 'Podłącz kabel, a połączę się bez klikania.';
  return ports.length > 0 ? 'Wybierz port kota z listy.' : 'Podłącz kota kablem USB.';
}

async function refreshPorts() {
  const ports = await api.getSerialPorts();
  if (connection.connected !== false) return;

  const select = $('port');
  const list = JSON.stringify(ports.map(({ path }) => path));
  if (select.dataset.list !== list) {
    const likely = ports.filter((port) => port.isESP32Likely);
    const best = [select.value, knownPort, likely.length === 1 ? likely[0].path : ''];
    select.dataset.list = list;
    select.replaceChildren(
      new Option(ports.length > 0 ? 'Wybierz port' : 'Brak portów', ''),
      ...ports.map(({ path, manufacturer }) => new Option(manufacturer === 'Unknown' ? path : `${path} (${manufacturer})`, path)));
    select.value = best.find((path) => path && ports.some((port) => port.path === path)) || '';
  }
  $('connect').disabled = !select.value;
  $('connectionNote').textContent = explainDisconnected(ports);
}

async function toggleConnection() {
  if (connection.connected === true) {
    wasDisconnectedByHand = true;
    await api.disconnect();
    return;
  }
  const port = $('port').value;
  failedPort = null;
  try {
    await api.connect(port);
  } catch (error) {
    console.error('Connection failed:', error);
    failedPort = port;
    refreshPorts();
  }
}

/** Tells which of the things chosen in the window this cat cannot show yet */
function showOldCat() {
  const { connected, firmware } = connection;
  const unknown = [
    firmware < 4 && settings.screenStyle === 'light' && 'jasnego ekranu',
    firmware < ROOM_SINCE && (settings.wallColor || settings.deskColor) && 'własnych kolorów ściany i biurka',
    firmware < TYPING_SINCE && settings.showWpm && settings.typingOnCat !== 'wpm' && 'statystyk pisania obok zegara (pokazuje samo tempo)',
    firmware < PETS_SINCE && appearance.pet && 'zwierzaków (pokazuje kota)',
    firmware >= PETS_SINCE && firmware < PET_COLORS_SINCE && shownPetColor() && 'kolorów zwierzaka (pokazuje go w zwykłych kolorach)'
  ].filter(Boolean);
  const silent = isSilent(connection);
  const missing = connected !== true ? null
    : silent ? (catUpdate.available
      ? 'Port jest otwarty, ale kot milczy: nie ma działającego programu, na przykład po przerwanym wgrywaniu. Wgraj program jeszcze raz, to bezpieczne i można powtarzać do skutku.'
      : 'Port jest otwarty, ale kot milczy. Sprawdź, czy to port kota, i odłącz oraz podłącz kabel.')
    : firmware === 1 ? 'Pokazuje tylko procesor, pamięć, tempo pisania i godzinę. Futra, stroje i temperatury zobaczysz na nim po wgraniu nowego programu.'
      : firmware < 3 ? 'Pasków i własnych strojów na nim nie widać. Pojawią się po wgraniu nowego programu.'
        : unknown.length > 0 ? `Nie zna jeszcze: ${unknown.join(', ')}. Zobaczysz to na nim po wgraniu nowego programu.`
          : null;
  // The app brought a newer program: the cat can get it here, also when nothing chosen is missing on it
  const canUpdate = catUpdate.available && connected === true && (silent || (firmware > 0 && firmware < catUpdate.level));
  $('oldCatTitle').textContent = silent ? 'Ten kot nie odpowiada.' : 'Ten kot ma starszy program.';
  $('updateCat').textContent = silent ? 'Wgraj program' : 'Zaktualizuj kota';
  $('oldCat').hidden = missing === null && !canUpdate;
  $('oldCatNote').textContent = missing || (canUpdate ? 'Aplikacja ma dla niego nowszy, z poprawkami i nowościami.' : '');
  $('updateCat').hidden = !canUpdate;
  showCatProgram();
}

// ---------- The colour card ----------

function showColorCardButton() {
  const canShow = connection.connected === true && connection.firmware >= 3;
  if (!canShow) colorCardShown = false;
  $('colorCard').disabled = !canShow;
  $('colorCard').textContent = colorCardShown ? 'Schowaj planszę' : 'Pokaż planszę';
}

async function toggleColorCard() {
  $('colorCard').disabled = true;
  const result = await api.showColorCard(!colorCardShown);
  if (result.success) colorCardShown = result.shown;
  showColorCardButton();
  render();
}

// ---------- The colours of the wall and the desk ----------

/** A row of colours to choose from: first "as the theme has it", then the colours on offer */
function buildSwatches(key, colors) {
  const which = key === 'wallColor' ? 'wall' : 'desk';
  $(key).append(...Object.entries({ '': 'Jak w motywie', ...colors }).map(([color, name]) => {
    const label = document.createElement('label');
    label.title = name;
    label.innerHTML = `<input type="radio" name="${key}" value="${color}" aria-label="${name}">`;
    if (color) label.style.background = color;
    else label.className = 'theme';
    label.dataset.which = which;
    label.querySelector('input').addEventListener('change', () => changeSettings({ [key]: color }));
    return label;
  }));
  // Last: any colour at all, from the system's own colour window. It follows the mouse there, so the preview
  // and the cat change while the colour is still being looked for
  const own = document.createElement('label');
  own.className = 'own';
  own.title = 'Własny kolor';
  own.innerHTML = `<input type="color" id="${key}Own" aria-label="Własny kolor ${which === 'wall' ? 'ściany' : 'biurka'}">`;
  own.querySelector('input').addEventListener('input', ({ target }) => changeSettings({ [key]: target.value.toLowerCase() }));
  $(key).append(own);
}

function showRoomColors() {
  for (const [key, which] of [['wallColor', 'wall'], ['deskColor', 'desk']]) {
    document.querySelectorAll(`[name="${key}"]`).forEach((input) => { input.checked = input.value === settings[key]; });
    const isOwn = Boolean(settings[key]) && !ROOM_COLORS[which][settings[key]];
    let note = settings[key] ? ROOM_COLORS[which][settings[key]] || `własny ${settings[key]}` : `jak w motywie (${settings.screenStyle === 'light' ? 'jasnym' : 'ciemnym'})`;
    // Any wall is allowed; when some of the numbers would be hard to read on it, the user is told
    if (which === 'wall' && readability(withRoom(BARS_THEMES[settings.screenStyle] || BARS_THEMES.dark, settings.wallColor, '')) < 3) note += ' · część napisów będzie słabo widoczna';
    $(`${key}Note`).textContent = note;
    const own = $(key).querySelector('.own');
    if (own) {
      own.classList.toggle('chosen', isOwn);
      own.style.background = isOwn ? settings[key] : '';
      // The colour window opens on the colour that is on now
      const shown = withRoom(BARS_THEMES[settings.screenStyle] || BARS_THEMES.dark, settings.wallColor, settings.deskColor)[which];
      if (document.activeElement !== own.querySelector('input')) own.querySelector('input').value = shown;
    }
    // The first circle shows what the two themes have
    const theme = $(key).querySelector('.theme');
    if (!theme) continue; // Not built yet
    theme.style.setProperty('--from', BARS_THEMES.dark[which]);
    theme.style.setProperty('--to', BARS_THEMES.light[which]);
  }
}

// ---------- Typing statistics ----------

/** What the preview shows beside the clock, as this cat would: one with an older program knows only the speed */
function typingBesideClock() {
  const isKnown = !(connection.connected === true && connection.firmware < TYPING_SINCE);
  if (!isKnown || !typing?.onCat) return {};
  const { label, value, top } = typing.onCat;
  return { typing: { label, value: label === 'WPM' ? String(wpm) : value }, top };
}

const wholeNumber = (number) => Math.round(number).toLocaleString(LANG.locale);
const typingTime = (minutes) => (minutes >= 60 ? `${Math.floor(minutes / 60)} godz. ${minutes % 60} min` : `${minutes} min`);
const daysInPolish = (count) => (count === 1 ? 'dzień' : 'dni');

function dayName(day, index, count) {
  if (index === count - 1) return 'Dziś';
  if (index === count - 2) return 'Wczoraj';
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString(LANG.locale, { weekday: 'short', day: 'numeric', month: 'numeric' });
}

function showTyping() {
  if (!typing || !$('typing').open) return;
  const { today, best, streak, history } = typing;
  const bestDay = best.day ? new Date(...best.day.split('-').map((part, index) => Number(part) - (index === 1 ? 1 : 0))).toLocaleDateString(LANG.locale, { day: 'numeric', month: 'long' }) : '';
  const numbers = [
    ['Średnie tempo dziś', today.average ? wholeNumber(today.average) : '–', 'słów na minutę, bez przerw'],
    ['Rekord dziś', today.best ? wholeNumber(today.best) : '–', best.wpm ? `najlepszy w ogóle: ${wholeNumber(best.wpm)} (${bestDay})` : 'tempo utrzymane przez pół minuty'],
    ['Napisane dziś', wholeNumber(today.keys), `klawiszy, czyli około ${wholeNumber(today.words)} słów`],
    ['Czas pisania dziś', typingTime(today.minutes), 'samo stukanie, bez przerw'],
    ['Poprawki dziś', today.keys ? `${today.correctionShare}%` : '–', 'udział Backspace i Delete'],
    ['Seria', `${streak} ${daysInPolish(streak)}`, 'z rzędu z co najmniej minutą pisania']
  ];
  $('typingNumbers').replaceChildren(...numbers.map(([name, value, note]) => {
    const tile = document.createElement('div');
    tile.className = 'number';
    tile.append(Object.assign(document.createElement('span'), { textContent: name }), Object.assign(document.createElement('b'), { textContent: value }),
      Object.assign(document.createElement('small'), { textContent: note }));
    return tile;
  }));

  // Newest day first. One measure for the bars (keys), the other numbers beside them in the same row
  const most = Math.max(1, ...history.map(({ keys }) => keys));
  $('typingDays').replaceChildren(...history.map(({ day, keys, average, best: dayBest, minutes }, index) => {
    const row = document.createElement('tr');
    row.classList.toggle('today', index === history.length - 1);
    const cell = (text, className = '') => Object.assign(document.createElement('td'), { textContent: text, className });
    const keysCell = document.createElement('td');
    const inner = Object.assign(document.createElement('div'), { className: 'keys' });
    if (keys > 0) {
      const bar = Object.assign(document.createElement('span'), { className: 'bar' });
      bar.style.width = `${Math.max(2, Math.round((keys / most) * 180))}px`;
      inner.append(bar);
    }
    inner.append(Object.assign(document.createElement('span'), { textContent: keys > 0 ? wholeNumber(keys) : 'bez pisania', className: keys > 0 ? '' : 'empty' }));
    keysCell.append(inner);
    row.append(cell(dayName(day, index, history.length)), keysCell, cell(average ? wholeNumber(average) : '–'), cell(dayBest ? wholeNumber(dayBest) : '–'), cell(keys > 0 ? typingTime(minutes) : '–'));
    return row;
  }).reverse());

  if (document.activeElement !== $('typingOnCat')) $('typingOnCat').value = settings.typingOnCat;
  const isOld = connection.connected === true && connection.firmware < TYPING_SINCE;
  $('typingOnCatNote').textContent = isOld
    ? 'Ten kot pokazuje tylko tempo w tej chwili. Resztę zobaczysz po aktualizacji jego programu.'
    : 'Pod spodem kot pokazuje rekord dnia (TOP), a gdy go pobijesz, cieszy się i podskakuje.';
}

async function openTyping() {
  if ($('typing').open) return;
  $('typing').showModal();
  typing = await api.getTypingLog();
  showTyping();
}

// ---------- A new program for the cat ----------

const UPDATE_STAGES = {
  connecting: ['Łączę się z kotem…', () => 2],
  boot: ['Kot nie wszedł sam w tryb wgrywania.', () => 2],
  connected: ['Kot jest gotowy do wgrywania.', () => 5],
  backup: ['Robię kopię programu, który kot ma teraz…', (part) => 5 + 30 * part],
  write: ['Wgrywam nowy program…', (part) => 35 + 60 * part],
  verify: ['Sprawdzam, czy wszystko się zgadza…', () => 97]
};
const UPDATE_UNCHANGED = ' Na kocie nic się nie zmieniło.';
const UPDATE_FAILURES = {
  busy: `Port kota jest zajęty przez inny program albo kabel jest odłączony.${UPDATE_UNCHANGED}`,
  silent: `Kot nie wszedł w tryb wgrywania.${UPDATE_UNCHANGED} Spróbuj ponownie i przytrzymaj BOOT, gdy aplikacja o to poprosi.`,
  chip: `To urządzenie nie wygląda na kota.${UPDATE_UNCHANGED}`,
  small: `Ten kot ma za mało pamięci na nowy program.${UPDATE_UNCHANGED}`,
  layout: `Ten kot ma fabryczny podział pamięci, w którym nowy program się nie mieści.${UPDATE_UNCHANGED}`,
  file: `Plik z programem kota jest uszkodzony. Zainstaluj aplikację jeszcze raz.${UPDATE_UNCHANGED}`,
  read: `Nie udało się odczytać pamięci kota.${UPDATE_UNCHANGED}`,
  write: 'Wgrywanie zostało przerwane albo program nie zapisał się poprawnie. Kot może teraz nie działać. Wgraj program jeszcze raz: to bezpieczne i można powtarzać do skutku.',
  missing: `Ta wersja aplikacji nie ma programu dla kota.${UPDATE_UNCHANGED}`,
  running: 'Wgrywanie już trwa.'
};
let updatePort = ''; // The port the open dialog writes to

/** In "Więcej ustawień": which program the cat has, and a way to write the app's one, also onto a cat that does not start */
function showCatProgram() {
  const { connected, firmware } = connection;
  const { available, level, name } = catUpdate;
  $('catProgramHeading').hidden = !available;
  $('catProgramOption').hidden = !available;
  if (!available) return;
  // Also while the app keeps trying to wake a cat that does not start: that is when writing the program is needed
  const port = connection.port || $('port').value;
  const isOlder = connected === true && firmware > 0 && firmware < level;
  const isNewer = connected === true && firmware > level;
  $('catProgramNote').textContent = connected !== true
    ? (port ? `Kot jest odłączony. Jeśli się nie uruchamia, wgranie programu przez ${port} może go naprawić.` : 'Podłącz kota kablem, żeby wgrać mu program.')
    : isSilent(connection) ? 'Kot nie odpowiada. Wgranie programu może go naprawić.'
    : isOlder ? `Starszy niż program ${name}, który ma ta aplikacja.`
      : isNewer ? 'Nowszy niż ten, który ma ta aplikacja. Zainstaluj nowszą aplikację.'
        : `Aktualny (${name}).`;
  $('reinstallCat').textContent = isSilent(connection) ? 'Wgraj program' : isOlder ? 'Zaktualizuj kota' : 'Wgraj ponownie';
  $('reinstallCat').disabled = !port || isNewer;
}

function openCatUpdate() {
  if ($('catUpdate').open || !catUpdate.available) return;
  updatePort = connection.port || $('port').value;
  if (!updatePort) return;
  if ($('more').open) $('more').close();
  showUpdateStep('ask');
  $('catUpdate').showModal();
}

/** The dialog's four faces: asking, working, done, failed */
function showUpdateStep(step, reason) {
  const dialog = $('catUpdate');
  const working = step === 'working';
  dialog.toggleAttribute('data-locked', working);
  $('catUpdateBoot').hidden = true;
  $('catUpdateProgress').hidden = step === 'ask' || step === 'failed';
  $('catUpdateStart').hidden = working || step === 'done';
  $('catUpdateCancel').hidden = working;
  $('catUpdateStart').textContent = step === 'failed' ? 'Spróbuj ponownie' : 'Wgraj program';
  showPrepareQuestion(false);
  $('catUpdateCancel').textContent = step === 'ask' ? 'Nie teraz' : 'Zamknij';
  if (step === 'ask') {
    $('catUpdateText').textContent = `Aplikacja wgra do kota program ${catUpdate.name} przez ${updatePort}. Potrwa to kilka minut. Najpierw zrobi kopię programu, który kot ma teraz. W tym czasie nie odłączaj kabla i nie zamykaj aplikacji.`;
  } else if (working) {
    showUpdateProgress({ stage: 'connecting' });
  } else if (step === 'done') {
    setUpdateBar(100);
    $('catUpdateText').textContent = 'Gotowe. Kot ma nowy program i za chwilę sam połączy się z aplikacją.';
  } else {
    $('catUpdateText').textContent = UPDATE_FAILURES[reason] || `Nie udało się wgrać programu.${reason === 'unknown' ? ' Jeśli kot się nie uruchamia, wgraj program jeszcze raz.' : ''}`;
  }
}

function setUpdateBar(percent) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  $('catUpdateBar').value = value;
  $('catUpdatePercent').textContent = `${value}%`;
}

/**
 * A cat with the factory division of its memory: the program does not fit until the memory is divided anew.
 * The flasher holds its connection to the cat and waits for the answer, so the dialog stays as it is and only asks.
 */
function showPrepareQuestion(asking) {
  $('catUpdateNo').hidden = !asking;
  $('catUpdateYes').hidden = !asking;
  if (!asking) return;
  $('catUpdateBoot').hidden = true;
  $('catUpdateProgress').hidden = true;
  $('catUpdateText').textContent = 'Ten kot ma jeszcze fabryczny podział pamięci, w którym nowy program się nie mieści. Aplikacja może go przygotować: zrobi kopię całej pamięci kota, wgra nowy podział i część startową, a potem program. Potrwa to kilka minut dłużej. Na razie na kocie nic się nie zmieniło.';
}

function answerPrepareQuestion(yes) {
  showPrepareQuestion(false);
  $('catUpdateProgress').hidden = false;
  $('catUpdateText').textContent = yes ? 'Przygotowuję kota…' : 'Zostawiam kota bez zmian…';
  api.answerCatUpdate(yes);
}

function showUpdateProgress({ stage, done, total }) {
  if (!$('catUpdate').hasAttribute('data-locked')) return;
  if (stage === 'ask-prepare') {
    showPrepareQuestion(true);
    return;
  }
  if (stage === 'stay') { // Somebody tried to quit the app
    $('catUpdateText').textContent = 'Aplikacja nie zamknie się, dopóki wgrywanie trwa. Kot zostałby bez programu.';
    return;
  }
  const [text, percent] = UPDATE_STAGES[stage] || [];
  if (!text) return;
  $('catUpdateText').textContent = text;
  $('catUpdateBoot').hidden = stage !== 'boot';
  setUpdateBar(percent(total ? done / total : 0));
}

async function runCatUpdate() {
  showUpdateStep('working');
  let result;
  try {
    result = await api.startCatUpdate(updatePort);
  } catch (error) {
    console.error('Updating the cat failed:', error);
    result = { success: false, reason: 'unknown' };
  }
  showUpdateStep(result.success ? 'done' : 'failed', result.reason);
}

// ---------- Fur and outfit ----------

/** The colour version the chosen pet is shown in: '' for its own colours, and for a pet or a version that does not exist */
function shownPetColor() {
  const { pet, petColor } = appearance;
  return Object.hasOwn(PET_COLORS, pet) && Object.hasOwn(PET_COLORS[pet], petColor) ? petColor : '';
}

async function changeAppearance(changes) {
  colorCardShown = false; // The cat shows what was chosen now
  appearance = { ...appearance, ...changes };
  showAppearance();
  render();
  await api.saveAppearance(appearance); // First, because sending a picture to the cat takes a while
  if (connection.connected === true) await api.applyAppearance(appearance); // Without a cat it is put on after connecting
}

function showAppearance() {
  const { element, skin, rememberOnStartup } = appearance;
  const pet = PETS[appearance.pet] ? appearance.pet : '';
  document.querySelectorAll('[name="pet"]').forEach((input) => { input.checked = input.value === pet; });
  // Furs and outfits belong to the cat
  $('furs').hidden = pet !== '';
  // A pet with colour versions gets them where the cat has its furs
  const hasColors = Object.hasOwn(PET_COLORS, pet);
  $('petColors').hidden = !hasColors;
  document.querySelectorAll('[name="petColor"]').forEach((input) => { input.checked = input.value === shownPetColor(); });
  $('outfitSection').hidden = pet !== '';
  $('petNote').hidden = pet === '';
  $('petNote').textContent = pet === '' ? '' : `${PETS[pet]} ma własny wygląd${hasColors ? ' i własne kolory' : ''}. Futra i stroje są tylko dla kota; Twój wybór dla kota czeka, aż do niego wrócisz.`;
  const own = ownOutfits.find(({ id }) => `custom:${id}` === element);
  document.querySelectorAll('[name="outfit"]').forEach((input) => { input.checked = input.value === element; });
  document.querySelectorAll('[name="fur"]').forEach((input) => { input.checked = input.value === skin; });
  spritesReady.then(drawTiles);
  showOldCat();
  $('outfitName').textContent = own ? own.name : OUTFITS[element] || '';
  $('rememberOutfit').checked = rememberOnStartup;
  document.querySelector('[name="outfit"]:checked')?.parentElement.scrollIntoView({ block: 'nearest' });
}

// ---------- Building the page ----------

function buildRows() {
  const rows = [['wpm', 'Tempo pisania'], ['time', 'Godzina'], ...Object.entries(STATS).map(([key, { name }]) => [key, name])];
  $('rows').append(...rows.map(([key, name]) => {
    const row = document.createElement('label');
    row.className = 'row';
    row.innerHTML = `<span>${name}</span><b id="value-${key}">–</b><input type="checkbox" role="switch" class="switch" id="show-${key}">`;
    row.querySelector('input').addEventListener('change', ({ target }) => {
      if (key === 'wpm') changeSettings({ showWpm: target.checked });
      else if (key === 'time') changeSettings({ showTime: target.checked });
      else changeSettings({
        // Always in the order of the list, so the cat's screen matches it
        selectedStats: Object.keys(STATS).filter((stat) => (stat === key ? target.checked : settings.selectedStats.includes(stat)))
      });
    });
    return row;
  }));
}

function buildTile(group, value, name, onChoose) {
  const tile = document.createElement('label');
  tile.className = 'tile';
  tile.title = name;
  tile.innerHTML = `<input type="radio" name="${group}" value="${value}" aria-label="${name}"><canvas width="128" height="78"></canvas>`;
  tile.querySelector('input').addEventListener('change', onChoose);
  return tile;
}

function buildTiles() {
  $('pet').append(...Object.entries(PETS).map(([pet, name]) => {
    const label = document.createElement('label');
    label.innerHTML = `<input type="radio" name="pet" value="${pet}">${name}`;
    label.querySelector('input').addEventListener('change', () => changeAppearance({ pet }));
    return label;
  }));

  $('furs').append(...Object.entries(FURS).map(([skin, name]) => {
    const tile = buildTile('fur', skin, name, () => changeAppearance({ skin }));
    const caption = document.createElement('span');
    caption.textContent = name;
    tile.append(caption);
    return tile;
  }));

  // Colour versions of a pet, its own colours first. Their canvas is twice as fine as a fur's, see drawTiles
  $('petColors').append(...Object.entries(PET_COLORS).flatMap(([pet, colors]) => Object.entries({ '': PET_OWN_COLOR[pet], ...colors }).map(([petColor, name]) => {
    const tile = buildTile('petColor', petColor, name, () => changeAppearance({ petColor }));
    Object.assign(tile.querySelector('canvas'), { width: 256, height: 156 });
    tile.dataset.pet = pet;
    const caption = document.createElement('span');
    caption.textContent = name;
    tile.append(caption);
    return tile;
  })));

  const add = document.createElement('button');
  add.type = 'button';
  add.id = 'addOutfit';
  add.className = 'tile add';
  add.textContent = 'Dodaj własny';
  add.addEventListener('click', () => $('outfitFile').click());
  // Adding an own one comes second, so that it is in sight without scrolling
  const [none, ...others] = Object.entries(OUTFITS).map(([element, name]) => buildTile('outfit', element, name, () => changeAppearance({ element })));
  $('outfits').append(none, add, ...others);
}

// ---------- The user's own outfits ----------

const outfitEditor = new OutfitEditor($('outfitEditor'), {
  getFur: () => appearance.skin,
  onSave: async (outfit) => {
    const result = await api.saveOutfit(outfit);
    if (!result.success) return `Nie udało się zapisać: ${result.error}.`;
    setOwnOutfits(await api.getOutfits());
    await changeAppearance({ element: `custom:${result.outfit.id}` });
    return null;
  },
  onRemove: async (id) => {
    if (appearance.element === `custom:${id}`) await changeAppearance({ element: '' });
    await api.removeOutfit(id);
    setOwnOutfits(await api.getOutfits());
    showAppearance();
  }
});

function setOwnOutfits(outfits) {
  ownOutfits = outfits;
  document.querySelectorAll('.tile.own').forEach((tile) => tile.remove());
  $('addOutfit').after(...outfits.map((outfit) => {
    const element = `custom:${outfit.id}`;
    SPRITES[element] = outfitToCanvas(outfit);
    const tile = buildTile('outfit', element, '', () => changeAppearance({ element }));
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'edit';
    edit.textContent = '✎';
    edit.title = 'Popraw albo usuń';
    edit.setAttribute('aria-label', `Popraw albo usuń strój ${outfit.name}`);
    edit.addEventListener('click', (event) => {
      event.preventDefault(); // Not a choice of this outfit
      outfitEditor.openSaved(outfit);
    });
    tile.title = outfit.name; // The name comes from the user, so it never goes into HTML
    tile.querySelector('input').setAttribute('aria-label', outfit.name);
    tile.classList.add('own');
    tile.append(edit);
    return tile;
  }));
}

async function openOutfitFile({ target }) {
  const [file] = target.files;
  target.value = ''; // So that the same file can be picked again
  if (!file) return;
  try {
    await outfitEditor.openFile(file);
    showNotice('');
  } catch (error) {
    console.error('Cannot open the picture:', error);
    showNotice(error instanceof DOMException ? `${file.name} nie jest obrazkiem, który umiem otworzyć. Użyj PNG, GIF, WebP albo JPG.` : error.message);
  }
}

/** Only the cat, without the keyboard, from the top of the tallest hat down to the paws */
function drawTiles() {
  document.querySelectorAll('.tile input').forEach(({ name, value, nextElementSibling: canvas, parentElement: tile }) => {
    const context = canvas.getContext('2d');
    const [fur, outfit] = name === 'fur' ? [value, null] : [appearance.skin, value];
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (name === 'petColor') {
      // The pet sitting, three canvas dots for each of its own, moved so that it is in the middle
      const look = petLook(tile.dataset.pet, value);
      context.imageSmoothingEnabled = false;
      for (const part of ['standardbody1', 'stock_face', 'twopawsup']) context.drawImage(SPRITES[`${look}_${part}`], 2, -38, PET.width * 3, PET.height * 3);
      return;
    }
    drawSprites(context, 8, -2 - (name === 'fur' ? 8 : 0), 2, ['standardbody1', 'stock_face', 'twopawsup', outfit], fur);
  });
}

function buildDialogs() {
  buildSwatches('wallColor', ROOM_COLORS.wall);
  buildSwatches('deskColor', ROOM_COLORS.desk);
  $('presets').append(...Object.entries(PRESETS).map(([name, selectedStats]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.addEventListener('click', () => changeSettings({ selectedStats }));
    return button;
  }));

  document.querySelectorAll('dialog').forEach((dialog) => {
    // A dialog that is in the middle of something (writing the cat's program) stays until that is over
    const isLocked = () => dialog.hasAttribute('data-locked');
    dialog.addEventListener('cancel', (event) => { if (isLocked()) event.preventDefault(); });
    dialog.querySelector('[data-close]').addEventListener('click', () => { if (!isLocked()) dialog.close(); });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog || isLocked()) return;
      const box = dialog.getBoundingClientRect();
      const isInside = event.clientX > box.left && event.clientX < box.right && event.clientY > box.top && event.clientY < box.bottom;
      if (!isInside) dialog.close();
    });
  });
}

async function openMore() {
  if ($('more').open) return;
  $('reset').textContent = 'Przywróć domyślne';
  $('more').showModal();
  showSensors();
  showCatProgram();
  showRoomColors();
  showColorCardButton();
  $('autostartOption').hidden = platform !== 'win32';
  if (platform === 'win32') $('autostart').checked = await api.getAutostart();
}

// What the last try to install the processor driver ended with, shown for a while in place of the sensors' state
const driverTry = { running: false, note: '', until: 0 };

async function showSensors() {
  const { cpu, gpu, needsDriver, canInstallDriver } = await api.getSensorStatus();
  if (cpu || Date.now() > driverTry.until) driverTry.note = '';
  $('sensors').textContent = driverTry.running ? 'Instaluję sterownik…' : driverTry.note ? driverTry.note
    : cpu && gpu ? 'Działają'
    : cpu ? 'Procesor działa, karty nie widać'
    : canInstallDriver ? 'Procesor: brakuje sterownika PawnIO'
    : needsDriver ? 'Procesor: zainstaluj sterownik PawnIO (pawnio.eu) albo uruchom HWiNFO'
    : gpu ? 'Karta działa, procesora nie widać' : 'Brak odczytu, próbuję dalej';
  $('installDriver').hidden = !(canInstallDriver && !driverTry.running && !driverTry.note);
}

/** Runs the official installer of the PawnIO driver that came with the app; the click is the user's consent */
async function installDriver() {
  if (driverTry.running) return;
  driverTry.running = true;
  showSensors();
  let result;
  try { result = await api.installProcessorDriver(); } catch (error) { result = { ok: false, reason: 'failed', code: '?' }; }
  driverTry.running = false;
  driverTry.until = Date.now() + (result.ok && !result.restart ? 20000 : 60000);
  driverTry.note = result.ok ? (result.restart ? 'Sterownik zainstalowany. Uruchom komputer ponownie' : 'Sterownik zainstalowany, czekam na odczyt')
    : result.reason === 'rights' ? 'Do instalacji sterownika uruchom aplikację jako administrator'
    : result.reason === 'missing' ? 'Procesor: zainstaluj sterownik PawnIO (pawnio.eu) albo uruchom HWiNFO'
    : `Nie udało się zainstalować sterownika (kod ${result.code}): pobierz go ze strony pawnio.eu`;
  showSensors();
}

function listenToControls() {
  $('connect').addEventListener('click', toggleConnection);
  $('installDriver').addEventListener('click', installDriver);
  $('port').addEventListener('change', () => { $('connect').disabled = !$('port').value; });
  for (const id of ['brightness', 'sleepTimeout']) {
    $(id).addEventListener('input', ({ target }) => changeSettings({ [id]: Number(target.value) }));
  }
  $('timeFormat').addEventListener('change', ({ target }) => changeSettings({ timeFormat: target.value }));
  $('autoDimTimeout').addEventListener('change', ({ target }) => {
    const minutes = Math.min(240, Math.max(0, Math.round(Number(target.value) || 0)));
    target.value = minutes;
    changeSettings({ autoDimTimeout: minutes });
  });
  $('rememberOutfit').addEventListener('change', ({ target }) => changeAppearance({ rememberOnStartup: target.checked }));
  // The language: the choice is saved and the window is loaded anew, so that every text is written again
  $('language').value = LANG.choice;
  $('language').addEventListener('change', async ({ target }) => {
    await api.setLanguage(target.value);
    location.reload();
  });
  $('autostart').addEventListener('change', async ({ target }) => {
    target.disabled = true;
    target.checked = await api.setAutostart(target.checked);
    target.disabled = false;
  });
  $('reset').addEventListener('click', ({ target }) => {
    if (target.dataset.sure) {
      delete target.dataset.sure;
      target.textContent = 'Przywrócone';
      changeSettings({ ...DEFAULTS, selectedStats: [...PRESETS.Wszystkie] }); // The chosen bars are settings of the cat's screen too
    } else {
      target.dataset.sure = 'yes';
      target.textContent = 'Kliknij jeszcze raz';
    }
  });
  $('openMore').addEventListener('click', openMore);
  $('outfitFile').addEventListener('change', openOutfitFile);
  $('screenStyle').addEventListener('change', ({ target }) => changeSettings({ screenStyle: target.value }));
  $('noticeRetry').addEventListener('click', () => api.retryKeyboardMonitoring().catch(console.error));
  window.addEventListener('resize', fitDevice);
}

// ---------- Keyboard access ----------

function showKeyboardAccess({ state, reason, platform: system, error }) {
  if (['ready', 'unknown', 'retrying'].includes(state)) return showNotice('');
  if (reason === 'listener-failed') {
    // The listening inside the app could not start: its file is gone or the system refused
    return showNotice('Nie słyszę klawiatury, więc kot nie stuka: nie udało się uruchomić nasłuchu klawiszy. Kliknij „Sprawdź ponownie”. Jeśli to nie pomoże, zainstaluj aplikację ponownie: plik nasłuchu mógł usunąć antywirus, bo programy czytające klawisze bierze za szpiegów; ta aplikacja tylko liczy naciśnięcia.', true);
  }
  if (state === 'helper-missing' || reason === 'helper-missing') {
    return showNotice('Brakuje programu pomocniczego do klawiatury. Zainstaluj aplikację ponownie.');
  }
  if (system === 'darwin') {
    return showNotice('Zezwól aplikacji na dostęp w Ustawieniach systemowych: Monitorowanie wejścia i Dostępność.', true);
  }
  return showNotice(`Nie widzę klawiatury, więc kot nie stuka. Uruchom aplikację jako administrator.${error ? ` (${error})` : ''}`, true);
}

function listenToApp() {
  api.onConnectionChange((_, status) => showConnection(status));
  api.onEnhancedStats((_, latest) => {
    stats = latest;
    render();
  });
  api.onTypingStats((_, latest) => {
    wpm = Math.max(0, Math.round(latest.wpm || 0));
    render();
  });
  api.onCatAnimation((_, { tap, cheer, ...mood }) => {
    if (tap) catScreen.tap(tap);
    // A cat with an older program does not cheer, so its picture does not either
    else if (cheer) { if (!(connection.connected === true && connection.firmware < TYPING_SINCE)) catScreen.cheer(); }
    else catScreen.update(mood);
  });
  api.onTypingLog((_, latest) => {
    typing = latest;
    showTyping();
    render();
  });
  $('openTyping').addEventListener('click', openTyping);
  $('colorCard').addEventListener('click', toggleColorCard);
  $('typingOnCat').append(...Object.entries(TYPING_ON_CAT).map(([value, name]) => Object.assign(document.createElement('option'), { value, textContent: name })));
  $('typingOnCat').addEventListener('change', async ({ target }) => {
    changeSettings({ typingOnCat: target.value });
    await saveSettings(); // At once, so that the preview and the cat follow without waiting
    typing = await api.getTypingLog();
    showTyping();
    render();
  });
  api.onShowSettings(openMore);
  api.onCatUpdateState((_, state) => showUpdateProgress(state));
  $('updateCat').addEventListener('click', openCatUpdate);
  $('reinstallCat').addEventListener('click', openCatUpdate);
  $('catUpdateStart').addEventListener('click', runCatUpdate);
  $('catUpdateCancel').addEventListener('click', () => $('catUpdate').close());
  $('catUpdateYes').addEventListener('click', () => answerPrepareQuestion(true));
  $('catUpdateNo').addEventListener('click', () => answerPrepareQuestion(false));
  $('port').addEventListener('change', showCatProgram);
  api.onKeyboardPermissionRequired((_, status) => showKeyboardAccess(status));
  api.onKeyboardFallback((_, { reason, platform: system }) => showKeyboardAccess({ state: 'error', reason, platform: system }));
}

async function start() {
  platform = await api.getPlatform();
  catUpdate = await api.getCatUpdate();
  typing = await api.getTypingLog();
  const card = await api.getColorCard();
  SPRITES['color-card'] = outfitToCanvas(card);
  colorCardShown = card.shown;
  $('colorCardOption').hidden = !card.offered; // A measuring tool: only when the app was started for it
  document.body.classList.add(platform);
  buildRows();
  buildTiles();
  buildDialogs();
  fitDevice();
  await loadSettings();
  // A window opened from the tray starts with the numbers the app already has, not with dashes and zeros
  try {
    stats = (await api.getSystemStats()) || {};
    const typing = await api.getTypingStats();
    wpm = Math.max(0, Math.round(typing.wpm || 0));
  } catch (error) {
    console.error('Could not read the current numbers:', error);
  }
  listenToControls();
  listenToApp();
  showAppearance();
  showConnection(await api.getConnectionStatus());
  showKeyboardAccess(await api.getKeyboardPermissionStatus());

  setInterval(() => {
    if (document.hidden) return;
    render(); // The clock
    if ($('more').open) showSensors();
  }, 1000);
  setInterval(() => {
    if (!document.hidden && connection.connected === false) refreshPorts();
  }, 3000);
  // Back in sight, the window must show the present state at once and not wait for the next tick of the clock.
  // The second drawing, one frame later, is what makes the browser put a fresh picture on the screen
  const refresh = () => {
    if (document.hidden) return;
    render();
    requestAnimationFrame(render);
  };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
  if ((await api.windowReady()).openSettings) openMore();
}

start();
