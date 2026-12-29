/**
 * The "bars" screen: a clock, typing speed and one row per computer part, like health bars in a game.
 * Must draw the same picture as bars_layout.h in the board's program; test/bars-layout.test.js compares them.
 */
(function (root) {
  // 5x7 letters, only the ones the cat's screens can show
  const LETTERS = {
    A: '.###.#...##...#######...##...##...#', C: '.###.#...##....#....#....#...#.###.',
    E: '######....#....####.#....#....#####', K: '#...##..#.#.#..##...#.#..#..#.#...#',
    S: '.#####....#.....###.....#....#####.', Y: '#...##...##...#.#.#...#....#....#..',
    G: '.###.#...##....#.####...##...#.###.', M: '#...###.###.#.##.#.##...##...##...#',
    P: '####.#...##...#####.#....#....#....', R: '####.#...##...#####.#.#..#..#.#...#',
    T: '#####..#....#....#....#....#....#..', U: '#...##...##...##...##...##...#.###.',
    W: '#...##...##...##.#.##.#.###.###...#',
    // For what stands beside the clock: AVG, MIN, FIX, DAYS, BEST, TOP
    B: '####.#...##...#####.#...##...#####.', D: '####.#...##...##...##...##...#####.', F: '######....#....####.#....#....#....', I: '.###...#....#....#....#....#...###.', N: '#...###..##.#.##..###...##...##...#', O: '.###.#...##...##...##...##...#.###.', V: '#...##...##...##...##...#.#.#...#..', X: '#...##...#.#.#...#...#.#.#...##...#',
    0: '.###.#...##..###.#.###..##...#.###.', 1: '..#...##....#....#....#....#...###.',
    2: '.###.#...#....#...#...#...#...#####', 3: '#####...#...#.....#.....##...#.###.',
    4: '...#...##..#.#.#..#.#####...#....#.', 5: '######....####.....#....##...#.###.',
    6: '..##..#...#....####.#...##...#.###.', 7: '#####....#...#...#...#....#....#...',
    8: '.###.#...##...#.###.#...##...#.###.', 9: '.###.#...##...#.####....#...#..##..',
    ':': '.......#....#.........#....#.......', '%': '##..###..#...#...#...#...#..###..##',
    '-': '...............#####...............', '°': '.##..#..#..##......................'
  };
  const THEMES = {
    // Made for the screens these cats have: seen from where one sits, such a screen turns every colour with some
    // blue in it into a bright blue. What stays apart there was measured on a photo of the colour card
    // (src/color-card.js): white, pure cyan, pure green, yellow and orange without blue, and very dark blues.
    // A camera looking at a real cat from lower down showed that only pure black stays dark from there too: so
    // the wall and the empty part of a bar are black, and the line around a bar (frame) is a blue that shows on
    // black from both places. See bars_layout.h.
    dark: {
      wall: '#000000', desk: '#e07000', ink: '#000000', text: '#ffffff', label: '#5cc8ff', wpm: '#ffd000', empty: '#000000', frame: '#4a3f97',
      cool: '#00ff00', warm: '#ffd000', hot: '#ff7a6b', cpu: '#00ffff', gpu: '#ffd000', ram: '#00ff00'
    },
    // White all over like the author's screen, with the colours it uses for the numbers
    light: {
      wall: '#ffffff', desk: '#ffffff', ink: '#000000', text: '#000000', label: '#666666', wpm: '#000000', empty: '#e4e4e4', frame: '#000000',
      cool: '#008a2e', warm: '#c46a00', hot: '#d32020', cpu: '#0066cc', gpu: '#ff6600', ram: '#009900'
    }
  };
  const LEFT = 10, RIGHT = 230, BAR_X = 52, BAR_WIDTH = 126, SEGMENTS = 12;

  // Colours the user can give the wall and the desk instead of the theme's. A wall is offered only if all the
  // texts of its side (dark or light) read well on it: test/bars-layout.test.js checks every one
  const ROOM_COLORS = {
    wall: {
      '#1a1630': 'Atramentowa', '#4a3f97': 'Fioletowa', '#1f2a6b': 'Granatowa', '#12479a': 'Niebieska', '#0d5a5a': 'Morska', '#17592b': 'Zielona',
      '#7a1f3d': 'Bordowa', '#5a3a1e': 'Brązowa', '#000000': 'Czarna', '#4a4a5a': 'Szara',
      '#ffffff': 'Biała', '#fff3d6': 'Kremowa', '#d6ecff': 'Błękitna', '#ffdce8': 'Różowa', '#dcf5e3': 'Miętowa'
    },
    desk: {
      '#e07000': 'Pomarańczowe', '#ff9020': 'Jasnopomarańczowe', '#f0a868': 'Jasne drewno', '#b5763a': 'Drewno', '#6b4423': 'Ciemne drewno', '#ffffff': 'Białe', '#aab0b8': 'Szare',
      '#2a2a2e': 'Czarne', '#5fae6a': 'Zielone', '#5c8fd6': 'Niebieskie', '#f29bb5': 'Różowe', '#ffd166': 'Żółte', '#d9534f': 'Czerwone'
    }
  };
  const parts = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
  const brightness = (color) => { const [r, g, b] = parts(color); return Math.floor((r * 299 + g * 587 + b * 114) / 1000); };
  const darker = (color, percent) => `#${parts(color).map((part) => Math.floor((part * (100 - percent)) / 100).toString(16).padStart(2, '0')).join('')}`;

  /**
   * The theme with the user's own wall and desk ('' or nothing leaves the theme's). On an own wall the texts take
   * the colours that read well there, the empty part of a bar is the wall, a little darker, and the line around a
   * bar is nearly black. Same as bars::withRoom.
   */
  function withRoom(base, wall, desk) {
    let theme = base;
    if (wall) {
      const isDark = brightness(wall) < 140;
      theme = { ...(isDark ? THEMES.dark : THEMES.light), wall, empty: darker(wall, isDark ? 35 : 6), frame: isDark ? '#17131a' : '#000000', desk: base.desk };
    }
    return desk ? { ...theme, desk } : theme;
  }

  const textWidth = (text, dot) => text.length * 6 * dot - dot;

  function drawText(text, x, y, dot, color, fill) {
    [...text].forEach((character, index) => {
      const dots = LETTERS[character];
      if (!dots) return;
      for (let row = 0; row < 7; row++) {
        // Neighbouring dots are drawn as one rectangle
        for (const { 0: run, index: column } of dots.slice(row * 5, row * 5 + 5).matchAll(/#+/g)) {
          fill(x + index * 6 * dot + column * dot, y + row * dot, run.length * dot, dot, color);
        }
      }
    });
  }
  const drawTextRight = (text, right, y, dot, color, fill) => drawText(text, right - textWidth(text, dot), y, dot, color, fill);

  const heat = (theme, degrees) => (degrees <= 0 ? theme.label : degrees < 60 ? theme.cool : degrees < 75 ? theme.warm : theme.hot);

  /**
   * data: { hour, minute, showTime, hours24, wpm, showWpm, cpu, cpuTemp, gpu, gpuTemp, ram, keys, typing, top };
   * values the user switched off are null, 0 degrees means that there is no reading.
   * typing: { label, value } to show beside the clock instead of the typing speed; top: the best speed of the
   * day, shown below it. Both may be missing: then it is the speed alone, as cats with an older program show it.
   * theme: one of BARS_THEMES.
   * fill(x, y, width, height, color) is called for every rectangle, back to front.
   */
  function drawBars(data, theme, fill) {
    let timeRight = LEFT;
    if (data.showTime) {
      const minutes = String(data.minute).padStart(2, '0');
      const time = data.hours24 ? `${String(data.hour).padStart(2, '0')}:${minutes}` : `${data.hour % 12 || 12}:${minutes}`;
      drawText(time, LEFT, 8, 4, theme.text, fill);
      timeRight = LEFT + textWidth(time, 4);
      if (!data.hours24) {
        drawText(data.hour < 12 ? 'AM' : 'PM', timeRight + 6, 22, 2, theme.label, fill);
        timeRight += 6 + textWidth('AM', 2);
      }
    }
    if (data.showWpm) {
      const { label, value } = data.typing || { label: 'WPM', value: String(data.wpm) };
      const top = data.top ?? null;
      // With the best speed of the day below it, the number moves up to make room
      const y = top === null ? 11 : 5;
      drawTextRight(value, RIGHT, y, 3, theme.wpm, fill);
      const labelRight = RIGHT - textWidth(value, 3) - 10;
      // With a long time next to it there is no room for the label
      if (labelRight - textWidth(label, 2) >= timeRight + 8) drawTextRight(label, labelRight, y + 7, 2, theme.label, fill);
      if (top !== null) {
        const best = String(top);
        drawTextRight(best, RIGHT, 30, 2, theme.wpm, fill);
        const topRight = RIGHT - textWidth(best, 2) - 8;
        if (topRight - textWidth('TOP', 2) >= timeRight + 8) drawTextRight('TOP', topRight, 30, 2, theme.label, fill);
      }
    }

    const rows = [
      ['CPU', data.cpu, data.cpuTemp, theme.cpu],
      ['GPU', data.gpu, data.gpuTemp, theme.gpu],
      ['RAM', data.ram, null, theme.ram]
    ].filter(([, usage, degrees]) => usage !== null || degrees !== null);
    const count = rows.length + (data.keys !== null ? 1 : 0);
    const step = count > 3 ? 17 : 19;
    let y = !(data.showTime || data.showWpm) ? 10 : count > 3 ? 50 : 54;

    for (const [name, usage, degrees, color] of rows) {
      drawText(name, LEFT, y, 2, theme.text, fill);
      if (usage !== null) {
        fill(BAR_X, y - 1, BAR_WIDTH, 16, theme.frame);
        fill(BAR_X + 2, y + 1, BAR_WIDTH - 4, 12, theme.empty);
        const full = Math.floor((usage * SEGMENTS + 50) / 100);
        for (let i = 0; i < full && i < SEGMENTS; i++) fill(BAR_X + 4 + i * 10, y + 3, 8, 8, color);
      }
      // The bar already shows the usage, so the number is the temperature when there is one
      if (degrees !== null) drawTextRight(`${degrees > 0 ? degrees : '-'}°`, RIGHT, y, 2, heat(theme, degrees), fill);
      else drawTextRight(`${usage}%`, RIGHT, y, 2, theme.text, fill);
      y += step;
    }
    if (data.keys !== null) {
      drawText('KEYS', LEFT, y, 2, theme.text, fill);
      drawTextRight(String(data.keys), RIGHT, y, 2, theme.text, fill);
    }
  }

  /** First row of the desk in a column of the cat's 64x64 grid; above it is the wall */
  const deskRow = (column) => (column >= 61 ? 45 + Math.floor((column - 61) / 4) : column < 0 ? 29 : 30 + Math.floor(column / 4));

  /** Contrast between two colours the way accessibility guidelines count it: 1 (the same) to 21 (black on white) */
  function contrast(a, b) {
    const light = (color) => {
      const [r, g, b_] = parts(color).map((part) => { const v = part / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b_;
    };
    const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  }

  /**
   * How well the weakest of the texts reads on the wall of this theme. Below 3 some numbers are hard to make out:
   * with a wall of any colour the user likes, the window says so instead of forbidding it.
   */
  const readability = (theme) => Math.min(...['text', 'label', 'wpm', 'cool', 'warm', 'hot'].map((name) => contrast(theme[name], theme.wall)));

  const shared = { LETTERS, BARS_THEMES: THEMES, ROOM_COLORS, withRoom, contrast, readability, drawText, drawBars, deskRow };
  if (typeof module === 'object') module.exports = shared;
  else Object.assign(root, shared);
})(globalThis);
