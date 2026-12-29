/**
 * What typing leaves behind: for every day the number of keys, how many of them were corrections,
 * how long the typing took and the best speed that was kept up. Only counts and times are kept,
 * never which keys were pressed.
 */

const PAUSE_MS = 5000;          // A longer gap between two keys is a break, not typing
const WINDOW_MS = 30000;        // A speed counts for a record when it is kept up this long...
const WINDOW_FILLED_MS = 25000; // ...with keys spread over at least this much of it
const KEYS_PER_WORD = 5;        // The usual measure: five keys make a word
const MIN_AVERAGE_MS = 10000;   // An average of a few seconds of typing says nothing
const DAY_COUNTS_MS = 60000;    // A day belongs to a streak once there was a minute of typing
const DAYS_KEPT = 400;

/** What the cat can show beside the clock: one of these and, next to it, the best speed of the day */
const ON_CAT = ['wpm', 'average', 'keys', 'minutes', 'corrections', 'streak', 'best'];
const CAT_LABELS = { wpm: 'WPM', average: 'AVG', keys: 'KEYS', minutes: 'MIN', corrections: 'FIX', streak: 'DAYS', best: 'BEST' };

const dayOf = (time) => {
    const date = new Date(time);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const dayBefore = (day, count = 1) => {
    const [year, month, date] = day.split('-').map(Number);
    return dayOf(new Date(year, month - 1, date - count, 12).getTime());
};
const emptyDay = () => ({ keys: 0, corrections: 0, activeMs: 0, best: 0 });
const whole = (value) => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
const isDay = (day) => /^\d{4}-\d{2}-\d{2}$/.test(day);

function normalizeOnCat(choice) {
    return ON_CAT.includes(choice) ? choice : 'wpm';
}

class TypingLog {
    /**
     * @param {object} options
     * @param {{ days?: object, best?: { wpm: number, day: string } }} [options.saved] what save() gave earlier
     * @param {(data: object) => void} [options.save] called with everything that has to survive a restart
     * @param {(record: { wpm: number, day: string }) => void} [options.onRecord] the day's best speed was beaten
     */
    constructor({ saved = {}, save = () => {}, onRecord = () => {} } = {}) {
        this.save = save;
        this.onRecord = onRecord;
        this.days = {};
        for (const [day, numbers] of Object.entries(saved?.days || {})) {
            if (!isDay(day) || typeof numbers !== 'object' || numbers === null) continue;
            this.days[day] = { keys: whole(numbers.keys), corrections: Math.min(whole(numbers.corrections), whole(numbers.keys)), activeMs: whole(numbers.activeMs), best: whole(numbers.best) };
        }
        const best = saved?.best;
        this.best = best && whole(best.wpm) > 0 && isDay(best.day) ? { wpm: whole(best.wpm), day: best.day } : { wpm: 0, day: '' };
        this.recent = [];       // Times of the last keys, for the speed that is kept up
        this.lastPress = 0;
        // A run is typing without a break. What counts as beating the record is the record as it stood when the
        // run began: the first run of a day only sets it, and a run that beats it is cheered once, not at every key
        this.run = { day: '', bestBefore: 0, cheered: false };
        this.isDirty = false;
    }

    /** A key was pressed. isCorrection: it took something back (Backspace, Delete) */
    press(time, isCorrection = false) {
        const day = dayOf(time);
        const today = this.days[day] || (this.days[day] = emptyDay());
        today.keys++;
        if (isCorrection) today.corrections++;
        const gap = time - this.lastPress;
        if (this.lastPress && gap > 0 && gap <= PAUSE_MS && dayOf(this.lastPress) === day) today.activeMs += gap;
        // A break empties the window: speed kept up means kept up without stopping
        if (gap > PAUSE_MS || gap < 0 || this.run.day !== day) {
            this.recent = [];
            this.run = { day, bestBefore: today.best, cheered: false };
        }
        this.lastPress = time;
        this.recent.push(time);
        while (this.recent[0] < time - WINDOW_MS) this.recent.shift();
        this.isDirty = true;

        const speed = this.keptUp(time);
        if (speed > today.best) {
            today.best = speed;
            if (speed > this.best.wpm) this.best = { wpm: speed, day };
            if (this.run.bestBefore > 0 && !this.run.cheered) {
                this.run.cheered = true;
                this.onRecord({ wpm: speed, day });
            }
        }
    }

    /** Words a minute over the last half minute, or 0 while that half minute is not yet full of typing */
    keptUp(time) {
        if (this.recent.length < 2 || time - this.recent[0] < WINDOW_FILLED_MS) return 0;
        return Math.round((this.recent.length / KEYS_PER_WORD) / ((time - this.recent[0]) / 60000));
    }

    numbersOf(day) {
        const { keys, corrections, activeMs, best } = this.days[day] || emptyDay();
        return {
            day, keys, corrections, activeMs, best,
            words: Math.floor(keys / KEYS_PER_WORD),
            minutes: Math.floor(activeMs / 60000),
            // Speed while typing: breaks do not count against it
            average: activeMs >= MIN_AVERAGE_MS ? Math.round((keys / KEYS_PER_WORD) / (activeMs / 60000)) : 0,
            correctionShare: keys > 0 ? Math.round((corrections / keys) * 100) : 0
        };
    }

    /** Days in a row with typing, up to today; a today without typing yet does not break yesterday's streak */
    streak(time) {
        const counts = (day) => (this.days[day]?.activeMs || 0) >= DAY_COUNTS_MS;
        let day = dayOf(time);
        if (!counts(day)) day = dayBefore(day);
        let length = 0;
        while (counts(day)) {
            length++;
            day = dayBefore(day);
        }
        return length;
    }

    /** The last days, oldest first, today last; days without typing are there with zeros */
    history(time, count = 7) {
        const today = dayOf(time);
        return Array.from({ length: count }, (_, index) => this.numbersOf(dayBefore(today, count - 1 - index)));
    }

    /** Everything the window shows */
    summary(time, count = 7) {
        return { today: this.numbersOf(dayOf(time)), best: { ...this.best }, streak: this.streak(time), history: this.history(time, count) };
    }

    /**
     * What the cat shows beside the clock.
     * @param {string} choice one of ON_CAT
     * @param {number} wpm the speed of this moment
     * @returns {{ label: string, value: string, top: number }} top is the best speed of the day
     */
    forCat(choice, wpm, time) {
        const today = this.numbersOf(dayOf(time));
        const short = (number) => (number >= 10000 ? `${Math.floor(number / 1000)}K` : String(number));
        const kind = normalizeOnCat(choice);
        const value = {
            wpm: () => String(Math.max(0, Math.round(wpm || 0))),
            average: () => String(today.average),
            keys: () => short(today.keys),
            minutes: () => short(today.minutes),
            corrections: () => `${today.correctionShare}%`,
            streak: () => String(this.streak(time)),
            best: () => String(this.best.wpm)
        }[kind]();
        return { label: CAT_LABELS[kind], value, top: today.best };
    }

    /** Writes what changed; old days fall out so that the file does not grow for ever */
    flush() {
        if (!this.isDirty) return;
        const kept = Object.keys(this.days).sort().slice(-DAYS_KEPT);
        this.days = Object.fromEntries(kept.map((day) => [day, this.days[day]]));
        this.isDirty = false;
        this.save({ days: this.days, best: this.best });
    }
}

module.exports = { TypingLog, ON_CAT, CAT_LABELS, normalizeOnCat, dayOf };
