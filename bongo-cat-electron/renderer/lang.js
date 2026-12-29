// The app's second language. The app is written in Polish: every text in the window and in the menu by the clock is
// a Polish one in the code. For English each text is looked up here just before it is shown: whole texts first, then
// texts with something changing in them ({0}, {1}: a port, a number, a name), then sentence by sentence.
// The window (index.html) loads this before its other scripts; the app's main part loads it with require().
// test/lang.test.js checks that every Polish text of the code has its English here.
(function (root, factory) {
  const made = factory();
  if (typeof module === 'object' && module.exports) module.exports = made;
  else root.LANG = made;
})(typeof self !== 'undefined' ? self : this, () => {
  const EN = {
    // ----- The connection
    'Kot jest odłączony': 'The cat is disconnected',
    'Kot jest odłączony.': 'The cat is disconnected.',
    'Kot jest podłączony': 'The cat is connected',
    'Kot nie odpowiada': 'The cat does not answer',
    'Kot nie odpowiada.': 'The cat does not answer.',
    'Budzę kota…': 'Waking the cat…',
    'Połącz': 'Connect',
    'Rozłącz': 'Disconnect',
    'Kliknij Połącz, kiedy zechcesz wrócić.': 'Click Connect when you want to come back.',
    'Podłącz kabel, a połączę się bez klikania.': 'Plug in the cable and I will connect without a click.',
    'Wybierz port kota z listy.': "Choose the cat's port from the list.",
    'Podłącz kota kablem USB.': 'Connect the cat with a USB cable.',
    'Wybierz port': 'Choose a port',
    'Brak portów': 'No ports',
    'Port kota': "The cat's port",

    // ----- A cat with an older program, or a silent one
    'Ten kot ma starszy program.': 'This cat has an older program.',
    'Ten kot nie odpowiada.': 'This cat does not answer.',
    'Zaktualizuj kota': 'Update the cat',
    'Wgraj program': 'Upload the program',
    'Wgraj ponownie': 'Upload again',
    'Pokazuje tylko procesor, pamięć, tempo pisania i godzinę.': 'It shows only the processor, memory, typing speed and time.',
    'Futra, stroje i temperatury zobaczysz na nim po wgraniu nowego programu.': 'You will see furs, outfits and temperatures on it after uploading the new program.',
    'Pasków i własnych strojów na nim nie widać.': 'Bars and own outfits do not show on it.',
    'Pojawią się po wgraniu nowego programu.': 'They will appear after uploading the new program.',
    'Aplikacja ma dla niego nowszy, z poprawkami i nowościami.': 'The app has a newer one for it, with fixes and new features.',
    'Port jest otwarty, ale kot milczy: nie ma działającego programu, na przykład po przerwanym wgrywaniu.': 'The port is open but the cat is silent: it has no working program, for example after an interrupted upload.',
    'Wgraj program jeszcze raz, to bezpieczne i można powtarzać do skutku.': 'Upload the program again; it is safe and can be repeated until it succeeds.',
    'Port jest otwarty, ale kot milczy.': 'The port is open but the cat is silent.',
    'Sprawdź, czy to port kota, i odłącz oraz podłącz kabel.': "Check that this is the cat's port, then unplug the cable and plug it in again.",
    'jasnego ekranu': 'the light screen',
    'własnych kolorów ściany i biurka': 'own colours of the wall and the desk',
    'statystyk pisania obok zegara (pokazuje samo tempo)': 'typing statistics next to the clock (it shows the speed only)',
    'zwierzaków (pokazuje kota)': 'pets (it shows the cat)',
    'kolorów zwierzaka (pokazuje go w zwykłych kolorach)': "the pet's colours (it shows the pet in its usual colours)",

    // ----- What stands on the cat's screen
    'Podgląd ekranu kota': "Preview of the cat's screen",
    'Na ekranie kota': "On the cat's screen",
    'Wygląd ekranu kota': "Look of the cat's screen",
    'Ciemny': 'Dark',
    'Jasny': 'Light',
    'Procesor': 'Processor',
    'Temp. procesora': 'Processor temp.',
    'Pamięć': 'Memory',
    'Karta graficzna': 'Graphics card',
    'Temp. karty': 'Card temp.',
    'Tempo pisania': 'Typing speed',
    'Godzina': 'Time',
    'Jasność ekranu': 'Screen brightness',
    'Kot zasypia po': 'The cat falls asleep after',
    'Statystyki pisania': 'Typing statistics',
    'Więcej ustawień': 'More settings',
    'Sprawdź ponownie': 'Check again',

    // ----- Animals, furs, outfits
    'Zwierzak': 'Animal',
    'Zwierzak na ekranie': 'Animal on the screen',
    'Kolor zwierzaka': "The pet's colour",
    'Kot': 'Cat',
    'Smoczek': 'Little dragon',
    'Łoś': 'Moose',
    'Biały': 'White',
    'Syjamski': 'Siamese',
    'Zielony': 'Green',
    'Ognisty': 'Fiery',
    'Lodowy': 'Icy',
    'Fioletowy': 'Violet',
    'Złoty': 'Golden',
    'Futra i stroje są tylko dla kota; Twój wybór dla kota czeka, aż do niego wrócisz.': 'Furs and outfits are only for the cat; your choice for the cat waits until you return to it.',
    'Strój': 'Outfit',
    'Bez stroju': 'No outfit',
    'Dodaj własny': 'Add your own',
    'Czapka z daszkiem': 'Baseball cap',
    'Kapelusz czarownicy': "Witch's hat",
    'Kapelusz czarodzieja': "Wizard's hat",
    'Dżentelmen': 'Gentleman',
    'Czerwona opaska': 'Red headband',
    'Czapka Mario': 'Mario cap',
    'Opaska Naruto': 'Naruto headband',
    'Pirat': 'Pirate',
    'Detektyw': 'Detective',
    'Poszukiwacz przygód': 'Adventurer',
    'Rycerz': 'Knight',
    'Wędrowiec': 'Wanderer',
    'Wiking': 'Viking',
    'Strażak': 'Firefighter',
    'Kucharz': 'Chef',
    'Król': 'King',
    'Króliczek': 'Bunny',
    'Okulary': 'Glasses',
    'Własny strój': 'Own outfit',
    'Popraw albo usuń': 'Edit or delete',
    'Dopasuj strój': 'Fit the outfit',
    'Przeciągnij strój myszką albo przesuń go strzałkami.': 'Drag the outfit with the mouse or move it with the arrow keys.',
    'Kot w nowym stroju. Strzałki przesuwają strój.': 'The cat in the new outfit. The arrow keys move the outfit.',
    'Rozmiar': 'Size',
    'Nazwa': 'Name',
    'Usuń strój': 'Delete the outfit',
    'Zapisz i załóż': 'Save and put on',
    'Ten obrazek jest pusty.': 'This picture is empty.',
    'Na kocie nic nie widać.': 'Nothing shows on the cat.',
    'Przesuń obrazek.': 'Move the picture.',
    'Użyj PNG, GIF, WebP albo JPG.': 'Use PNG, GIF, WebP or JPG.',
    'Obrazek ma zły rozmiar': 'The picture has the wrong size',

    // ----- More settings
    'Ekran kota': "The cat's screen",
    'Gotowe zestawy statystyk': 'Ready sets of statistics',
    'Podstawowy': 'Basic',
    'Do gier': 'For games',
    'Wszystkie': 'All',
    'Żadne': 'None',
    'Kolor ściany': 'Wall colour',
    'Kolor biurka': 'Desk colour',
    'Jak w motywie': 'As in the theme',
    'jak w motywie (ciemnym)': 'as in the theme (dark)',
    'jak w motywie (jasnym)': 'as in the theme (light)',
    '· część napisów będzie słabo widoczna': '· some texts will be hard to see',
    'Własny kolor': 'Own colour',
    'Własny kolor ściany': 'Own wall colour',
    'Własny kolor biurka': 'Own desk colour',
    'Atramentowa': 'Ink blue',
    'Fioletowa': 'Violet',
    'Granatowa': 'Navy',
    'Niebieska': 'Blue',
    'Morska': 'Teal',
    'Zielona': 'Green',
    'Bordowa': 'Burgundy',
    'Brązowa': 'Brown',
    'Czarna': 'Black',
    'Szara': 'Grey',
    'Biała': 'White',
    'Kremowa': 'Cream',
    'Błękitna': 'Sky blue',
    'Różowa': 'Pink',
    'Miętowa': 'Mint',
    'Pomarańczowe': 'Orange',
    'Jasnopomarańczowe': 'Light orange',
    'Jasne drewno': 'Light wood',
    'Drewno': 'Wood',
    'Ciemne drewno': 'Dark wood',
    'Białe': 'White',
    'Szare': 'Grey',
    'Czarne': 'Black',
    'Zielone': 'Green',
    'Niebieskie': 'Blue',
    'Różowe': 'Pink',
    'Żółte': 'Yellow',
    'Czerwone': 'Red',
    'Plansza kolorów': 'Colour card',
    'Kratki z kolorami do sfotografowania na kocie.': 'Colour patches to photograph on the cat.',
    'Pokaż planszę': 'Show the card',
    'Schowaj planszę': 'Hide the card',
    'Format godziny': 'Time format',
    'Przyciemnij ekran, gdy nie piszesz': 'Dim the screen when you are not typing',
    'Teraz wyłączone.': 'Off now.',
    'Wpisz liczbę minut, żeby włączyć.': 'Enter a number of minutes to turn it on.',
    'Wpisz 0, żeby wyłączyć.': 'Enter 0 to turn it off.',
    'Wygląd kota': "The cat's look",
    'Zakładaj wybrane futro i strój po każdym podłączeniu': 'Put on the chosen fur and outfit every time the cat connects',
    'Program kota': "The cat's program",
    'Program na kocie': 'Program on the cat',
    'Wgranie programu może go naprawić.': 'Uploading the program may repair it.',
    'Podłącz kota kablem, żeby wgrać mu program.': 'Connect the cat with a cable to upload its program.',
    'Nowszy niż ten, który ma ta aplikacja.': 'Newer than the one this app has.',
    'Zainstaluj nowszą aplikację.': 'Install a newer app.',
    'Aplikacja': 'App',
    'Język': 'Language',
    'Jak w systemie': 'As in the system',
    'Uruchamiaj razem z Windowsem': 'Start with Windows',
    'Aplikacja startuje schowana przy zegarze.': 'The app starts hidden next to the clock.',
    'Czujniki temperatury': 'Temperature sensors',
    'Działają': 'Working',
    'Procesor działa, karty nie widać': 'The processor works, the card is not seen',
    'Karta działa, procesora nie widać': 'The card works, the processor is not seen',
    'Procesor: zainstaluj sterownik PawnIO (pawnio.eu) albo uruchom HWiNFO': 'Processor: install the PawnIO driver (pawnio.eu) or run HWiNFO',
    'Procesor: brakuje sterownika PawnIO': 'Processor: the PawnIO driver is missing',
    'Zainstaluj sterownik': 'Install the driver',
    'Instaluję sterownik…': 'Installing the driver…',
    'Sterownik zainstalowany, czekam na odczyt': 'Driver installed, waiting for a reading',
    'Sterownik zainstalowany. Uruchom komputer ponownie': 'Driver installed. Restart the computer',
    'Do instalacji sterownika uruchom aplikację jako administrator': 'To install the driver, run the app as administrator',
    'Brak odczytu, próbuję dalej': 'No reading, still trying',
    'Ustawienia ekranu kota': "Settings of the cat's screen",
    'Przywróć domyślne': 'Restore defaults',
    'Przywrócone': 'Restored',
    'Kliknij jeszcze raz': 'Click once more',
    'Zamknij': 'Close',

    // ----- Typing statistics
    'Pisanie': 'Typing',
    'Aplikacja liczy tylko naciśnięcia i czas.': 'The app counts only key presses and time.',
    'Nie zapisuje, co piszesz.': 'It does not record what you type.',
    'Ostatnie 7 dni': 'Last 7 days',
    'Dzień': 'Day',
    'Dziś': 'Today',
    'Wczoraj': 'Yesterday',
    'Klawisze': 'Keys',
    'Średnio': 'Average',
    'Rekord': 'Best',
    'Czas': 'Time',
    'Obok zegara': 'Next to the clock',
    'Tempo w tej chwili (WPM)': 'Speed right now (WPM)',
    'Średnie tempo dziś (AVG)': "Today's average speed (AVG)",
    'Klawisze dziś (KEYS)': 'Keys today (KEYS)',
    'Minuty pisania dziś (MIN)': 'Minutes of typing today (MIN)',
    'Poprawki dziś (FIX)': 'Corrections today (FIX)',
    'Seria dni (DAYS)': 'Days in a row (DAYS)',
    'Rekord wszech czasów (BEST)': 'All-time best (BEST)',
    'Średnie tempo dziś': "Today's average speed",
    'słów na minutę, bez przerw': 'words per minute, breaks not counted',
    'Rekord dziś': "Today's best",
    'tempo utrzymane przez pół minuty': 'a speed kept up for half a minute',
    'Napisane dziś': 'Typed today',
    'Czas pisania dziś': 'Typing time today',
    'Poprawki dziś': 'Corrections today',
    'udział Backspace i Delete': 'the share of Backspace and Delete',
    'Seria': 'Streak',
    'dzień': 'day',
    'dni': 'days',
    'samo stukanie, bez przerw': 'tapping only, breaks not counted',
    'bez pisania': 'no typing',
    'z rzędu z co najmniej minutą pisania': 'in a row with at least a minute of typing',
    'Ten kot pokazuje tylko tempo w tej chwili.': 'This cat shows only the speed right now.',
    'Resztę zobaczysz po aktualizacji jego programu.': 'You will see the rest after updating its program.',
    'Pod spodem kot pokazuje rekord dnia (TOP), a gdy go pobijesz, cieszy się i podskakuje.': "Below it the cat shows the day's best (TOP), and when you beat it, the cat cheers and hops.",

    // ----- A new program for the cat
    'Nowy program dla kota': 'A new program for the cat',
    'Postęp wgrywania': 'Upload progress',
    'Potrwa to kilka minut.': 'It will take a few minutes.',
    'Najpierw zrobi kopię programu, który kot ma teraz.': 'First it makes a copy of the program the cat has now.',
    'W tym czasie nie odłączaj kabla i nie zamykaj aplikacji.': 'Meanwhile do not unplug the cable and do not close the app.',
    'Nie teraz': 'Not now',
    'Spróbuj ponownie': 'Try again',
    'Przygotuj kota i wgraj': 'Prepare the cat and upload',
    'Łączę się z kotem…': 'Connecting to the cat…',
    'Kot nie wszedł sam w tryb wgrywania.': 'The cat did not enter upload mode by itself.',
    'Przytrzymaj na kocie przycisk': 'On the cat, hold the button',
    ', krótko naciśnij': ', briefly press',
    'i puść BOOT. Ekran kota zgaśnie i tak ma być. Aplikacja czeka na to do trzech minut.': "and release BOOT. The cat's screen will go dark, as it should. The app waits for this for up to three minutes.",
    'Kot jest gotowy do wgrywania.': 'The cat is ready for the upload.',
    'Robię kopię programu, który kot ma teraz…': 'Making a copy of the program the cat has now…',
    'Wgrywam nowy program…': 'Uploading the new program…',
    'Sprawdzam, czy wszystko się zgadza…': 'Checking that everything matches…',
    'Przygotowuję kota…': 'Preparing the cat…',
    'Zostawiam kota bez zmian…': 'Leaving the cat unchanged…',
    'Gotowe.': 'Done.',
    'Kot ma nowy program i za chwilę sam połączy się z aplikacją.': 'The cat has the new program and will connect to the app by itself in a moment.',
    'Nie udało się wgrać programu.': 'Could not upload the program.',
    'Jeśli kot się nie uruchamia, wgraj program jeszcze raz.': 'If the cat does not start, upload the program again.',
    'Na kocie nic się nie zmieniło.': 'Nothing has changed on the cat.',
    'Port kota jest zajęty przez inny program albo kabel jest odłączony.': "The cat's port is in use by another program or the cable is unplugged.",
    'Kot nie wszedł w tryb wgrywania.': 'The cat did not enter upload mode.',
    'Spróbuj ponownie i przytrzymaj BOOT, gdy aplikacja o to poprosi.': 'Try again and hold BOOT when the app asks for it.',
    'To urządzenie nie wygląda na kota.': 'This device does not look like a cat.',
    'Ten kot ma za mało pamięci na nowy program.': 'This cat has too little memory for the new program.',
    'Ten kot ma fabryczny podział pamięci, w którym nowy program się nie mieści.': 'This cat has the factory memory layout, in which the new program does not fit.',
    'Plik z programem kota jest uszkodzony.': "The file with the cat's program is damaged.",
    'Zainstaluj aplikację jeszcze raz.': 'Install the app again.',
    'Nie udało się odczytać pamięci kota.': "Could not read the cat's memory.",
    'Wgrywanie zostało przerwane albo program nie zapisał się poprawnie.': 'The upload was interrupted or the program was not written correctly.',
    'Kot może teraz nie działać.': 'The cat may not work now.',
    'Wgraj program jeszcze raz: to bezpieczne i można powtarzać do skutku.': 'Upload the program again: it is safe and can be repeated until it succeeds.',
    'Wgrywanie już trwa.': 'An upload is already running.',
    'Ta wersja aplikacji nie ma programu dla kota.': 'This version of the app has no program for the cat.',
    'Ten kot ma jeszcze fabryczny podział pamięci, w którym nowy program się nie mieści.': 'This cat still has the factory memory layout, in which the new program does not fit.',
    'Aplikacja może go przygotować: zrobi kopię całej pamięci kota, wgra nowy podział i część startową, a potem program.': "The app can prepare it: it copies the cat's whole memory, uploads the new layout and the start-up part, and then the program.",
    'Potrwa to kilka minut dłużej.': 'It will take a few minutes longer.',
    'Na razie na kocie nic się nie zmieniło.': 'So far nothing has changed on the cat.',
    'Aplikacja nie zamknie się, dopóki wgrywanie trwa.': 'The app will not close while the upload is running.',
    'Kot zostałby bez programu.': 'The cat would be left without a program.',

    // ----- The keyboard
    'Brakuje programu pomocniczego do klawiatury.': 'The helper program for the keyboard is missing.',
    'Zainstaluj aplikację ponownie.': 'Install the app again.',
    'Zezwól aplikacji na dostęp w Ustawieniach systemowych: Monitorowanie wejścia i Dostępność.': 'Allow the app access in System Settings: Input Monitoring and Accessibility.',
    'Nie widzę klawiatury, więc kot nie stuka.': 'I cannot see the keyboard, so the cat does not tap.',
    'Uruchom aplikację jako administrator.': 'Run the app as administrator.',
    'Nie słyszę klawiatury, więc kot nie stuka: nie udało się uruchomić nasłuchu klawiszy.': 'I cannot hear the keyboard, so the cat does not tap: listening to the keys could not start.',
    'Kliknij „Sprawdź ponownie”.': 'Click "Check again".',
    'Jeśli to nie pomoże, zainstaluj aplikację ponownie: plik nasłuchu mógł usunąć antywirus, bo programy czytające klawisze bierze za szpiegów; ta aplikacja tylko liczy naciśnięcia.': 'If that does not help, install the app again: an antivirus may have removed the listening file, as it takes programs that read keys for spies; this app only counts key presses.',

    // ----- The menu by the clock and the app's own messages
    'Pokaż Bongo Cat': 'Show Bongo Cat',
    'Ustawienia': 'Settings',
    'Zakończ Bongo Cat': 'Quit Bongo Cat',
    'Nie udało się zmienić uruchamiania razem z Windowsem.': 'Could not change starting with Windows.'
  };

  // Texts with something changing in them. {0}, {1}… stand for the changing parts, which are translated too when
  // they are texts of their own (a name from the list above, or several of them with commas between)
  const PATTERNS = [
    ['Port {0}', 'Port {0}', '\\S+'],
    ['Nie udało się zainstalować sterownika (kod {0}): pobierz go ze strony pawnio.eu', 'The driver could not be installed (code {0}): download it from pawnio.eu', '\\S+'],
    ['Łączę się przez {0}', 'Connecting through {0}', '\\S+'],
    ['{0} nie odpowiada.', '{0} does not answer.', '\\S+'],
    ['Sprawdź kabel i czy inny program nie używa tego portu.', 'Check the cable and whether another program is using this port.'],
    ['Nie udało się zapisać ustawień: {0}', 'Could not save the settings: {0}'],
    ['Nie udało się zapisać: {0}.', 'Could not save: {0}.'],
    ['Nie zna jeszcze: {0}. Zobaczysz to na nim po wgraniu nowego programu.', 'It does not know yet: {0}. You will see it on the cat after uploading the new program.'],
    ['własny {0}', 'own {0}'],
    ['{0} · część napisów będzie słabo widoczna', '{0} · some texts will be hard to see'],
    ['najlepszy w ogóle: {0} ({1})', 'all-time best: {0} ({1})'],
    ['klawiszy, czyli około {0} słów', 'keys, which is about {0} words'],
    ['{0} godz. {1} min', '{0} h {1} min'],
    ['{0} dzień', '{0} day'],
    ['{0} dni', '{0} days'],
    ['Jeśli się nie uruchamia, wgranie programu przez {0} może go naprawić.', 'If it does not start, uploading the program through {0} may repair it.'],
    ['Starszy niż program {0}, który ma ta aplikacja.', 'Older than program {0}, which this app has.'],
    ['Aktualny ({0}).', 'Up to date ({0}).'],
    ['Aplikacja wgra do kota program {0} przez {1}.', 'The app will upload program {0} to the cat through {1}.'],
    ['{0} ma własny wygląd i własne kolory.', '{0} has its own look and its own colours.'],
    ['{0} ma własny wygląd.', '{0} has its own look.'],
    ['Popraw albo usuń strój {0}', 'Edit or delete the outfit {0}'],
    ['{0} nie jest obrazkiem, który umiem otworzyć.', '{0} is not a picture I can open.'],
    ['Zmieści się najwyżej {0} własnych strojów', 'At most {0} own outfits fit'],
    ['Uruchom aplikację jako administrator. ({0})', 'Run the app as administrator. ({0})']
  ];

  const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const SENTENCES = /(?<=[.!?…])\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ])/;
  // The third entry of a pattern says what its changing parts look like (a port has no spaces); otherwise anything
  const COMPILED = PATTERNS.map(([polish, english, changing = '.+?']) => ({
    polish,
    english,
    test: new RegExp(`^${escaped(polish).replace(/\\\{\d\\\}/g, `(${changing})`)}$`, 's'),
    order: [...polish.matchAll(/\{(\d)\}/g)].map((match) => Number(match[1])),
    sentences: polish.split(SENTENCES).length
  }));

  /** One text without a break in it: the English for it, or null when there is none */
  function whole(text) {
    if (Object.prototype.hasOwnProperty.call(EN, text)) return EN[text];
    // A pattern of one sentence is not tried on a text of two: its changing part would swallow the second one
    const sentences = text.split(SENTENCES).length;
    for (const { test, english, order, sentences: needed } of COMPILED) {
      if (needed !== sentences) continue;
      const found = test.exec(text);
      if (!found) continue;
      return english.replace(/\{(\d)\}/g, (_all, digit) => part(found[order.indexOf(Number(digit)) + 1]));
    }
    return null;
  }

  /** A changing part: a text of its own, a list of such with commas, or something that needs no translating */
  function part(text) {
    const direct = whole(text);
    if (direct !== null) return direct;
    return text.includes(', ') ? text.split(', ').map((item) => whole(item) ?? item).join(', ') : text;
  }

  /** The English for a Polish text of the app; a text that is not known comes back as it is */
  function english(text) {
    const inner = String(text).trim();
    if (!inner) return text;
    let out = whole(inner);
    if (out === null) {
      const sentences = inner.split(SENTENCES);
      if (sentences.length > 1) {
        const translated = sentences.map((sentence) => whole(sentence));
        if (translated.some((sentence) => sentence !== null)) out = translated.map((sentence, index) => sentence ?? sentences[index]).join(' ');
      }
    }
    if (out === null) return text;
    const [, before, after] = /^(\s*)[\s\S]*?(\s*)$/.exec(String(text));
    return before + out + after;
  }

  /** For the app's main part: a function that gives a text in the language */
  const translator = (language) => (language === 'en' ? english : (text) => text);

  const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'];

  /**
   * Keeps a page in English: every text and every label of the page is replaced when it appears and whenever the
   * app, which goes on writing Polish, changes it. The app never reads its texts back from the page.
   */
  function keepInEnglish(document) {
    const written = new WeakMap(); // text node -> what was put there last, so that our own change is not taken for a new text
    const text = (node) => {
      if (node.parentElement && /^(SCRIPT|STYLE)$/.test(node.parentElement.tagName)) return;
      if (written.get(node) === node.data) return;
      const out = english(node.data);
      written.set(node, out);
      if (out !== node.data) node.data = out;
    };
    const attributes = (element) => {
      for (const name of ATTRIBUTES) {
        const value = element.getAttribute(name);
        if (!value) continue;
        const out = english(value);
        if (out !== value) element.setAttribute(name, out);
      }
    };
    const all = (rootNode) => {
      if (rootNode.nodeType === 3) return text(rootNode);
      if (rootNode.nodeType !== 1) return undefined;
      attributes(rootNode);
      const walker = document.createTreeWalker(rootNode, 5); // elements and texts
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === 3) text(node);
        else attributes(node);
      }
      return undefined;
    };
    all(document.documentElement);
    new MutationObserver((changes) => {
      for (const change of changes) {
        if (change.type === 'characterData') text(change.target);
        else if (change.type === 'attributes') attributes(change.target);
        else change.addedNodes.forEach(all);
      }
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
    document.documentElement.lang = 'en';
  }

  // In the window: the language the app's main part chose (the user's choice, or the system's language)
  const chosen = typeof window !== 'undefined' && window.electronAPI && window.electronAPI.language ? window.electronAPI.language : null;
  const language = chosen && chosen.language === 'en' ? 'en' : 'pl';
  // At once, with what of the page is there already; what comes later is caught as it comes
  if (typeof document !== 'undefined' && language === 'en') keepInEnglish(document);

  return {
    EN,
    PATTERNS,
    english,
    translator,
    language,
    /** What the user chose: 'auto', 'pl' or 'en' */
    choice: chosen ? chosen.choice : 'auto',
    /** For dates and numbers */
    locale: language === 'en' ? 'en-GB' : 'pl-PL',
    t: translator(language)
  };
});
