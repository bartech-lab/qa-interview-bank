// On a phone, a quiz or exam answer with a wide table or a long unbroken word must not make the page scroll sideways.
// Found by CI on 2026-11-29: the timed exam's phone test drew a random question; these six overflowed (q0189's table is 485 px
// wide, q1018's title holds a long URL). The scan of every bank question that found them is in the commit message.
import { test, expect } from './fixtures';

const WIDE = ['q0189', 'q0190', 'q0206', 'q0245', 'q0358', 'q1018'];
test('a revealed quiz answer never makes a 390 px page scroll sideways @narrow', { tag: '@narrow' }, async ({ bank }) => {
  const wider: string[] = [];
  for (const id of WIDE) {
    // startQuiz, reveal and byId are top-level names of the page's classic script, reachable by name, not as window properties
    const w = await bank.evaluate(i => { window.eval(`startQuiz([byId[${JSON.stringify(i)}]]); reveal();`);
      return document.documentElement.scrollWidth - window.innerWidth; }, id);
    if (w > 0) wider.push(`${id} +${w}px`);
  }
  expect(wider).toEqual([]);
});
