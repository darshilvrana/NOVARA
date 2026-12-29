const PARAGRAPHS = [
  "The gate did not open so much as it exhaled, a long breath of cold air that smelled of iron filings and something sweeter underneath — old paper, maybe, or the ash of a fire nobody had lit in a hundred years.",
  "She counted the steps out of habit, the way her master had taught her before he stopped teaching her anything at all. Forty-one to the landing. Forty-one, always, no matter which direction the stairwell decided to grow.",
  "\"You're going to ask me why,\" he said, not turning around. \"Everyone asks me why. I'd rather you asked me how much time we have instead.\"",
  "The market was louder than it had any right to be for an hour before dawn, vendors already shouting over each other about the price of salt, of thread, of the kind of information that didn't have a stall but changed hands anyway.",
  "There was a rule about not naming the thing in the lower district, and she had broken it exactly once, and exactly once was apparently all it took, because it had never stopped answering since.",
  "He turned the coin over between his fingers — not out of nerves, though it looked like nerves, but because the weight of it told him something the mint mark couldn't: this one was real, and the last three hadn't been.",
  "The letter had been sitting unopened for six days. It wasn't fear that kept it sealed. It was the certainty that whatever was inside would make the next decision for her, and she was not yet ready to stop making her own.",
  "Somewhere below the third ring, a bell that hadn't rung since the founding began to ring, and every person old enough to remember what it meant stopped what they were doing at exactly the same moment.",
  "\"Power isn't the problem,\" the old woman said, setting down her cup with more care than the conversation seemed to warrant. \"The problem is that you still think you'll recognize the moment you have enough of it.\"",
  "The city's lower levels ran on a light that was almost, but not quite, the color of daylight — close enough that people forgot, close enough that when the real sun came back through the smog once a decade, half the district wept without knowing why.",
  "He had rehearsed the apology for three days and delivered none of it, because she opened the door already laughing, already past whatever version of this argument she'd been having with him in her head, and he understood, not for the first time, that he was always a few moves behind her.",
  "The ledger didn't lie, which was the whole problem with ledgers. It simply reported what had happened, indifferent to what any of them had wanted to happen instead.",
  "There was a particular kind of silence that followed a name being spoken aloud after years of being spoken only in whispers, and the tavern went still in exactly that way, glasses halfway to mouths, a game of cards forgotten mid-hand.",
  "\"I'm not asking you to trust me,\" she said. \"I'm asking you to do the math. Trust is slower than arithmetic, and we don't have time for either, but arithmetic at least gives you an answer.\"",
  "By the time the second moon cleared the ridge, the caravan had already lost two wagons, one guide, and any illusion that the pass was going to be the easy part of the journey.",
];

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function chapterParagraphs(novelSeed: number, chapterNumber: number): string[] {
  const seed = novelSeed * 1000 + chapterNumber;
  const shuffled = seededShuffle(PARAGRAPHS, seed);
  const count = 9 + (chapterNumber % 5);
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(shuffled[i % shuffled.length]);
  return out;
}
