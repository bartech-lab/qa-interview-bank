// Own rules for Playwright tests, as a local plugin for Oxlint (jsPlugins). Each rule has a name of its own, so that an
// exception for one of them does not silence the others on the same line, as it would with no-restricted-syntax.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const TEXT = ':matches(Literal:not([regex]),TemplateLiteral)';
const rule = (message, ...selectors) => ({
  meta: { schema: [] },
  create: (context) => Object.fromEntries(selectors.map((s) => [s, (node) => context.report({ node, message })])),
});
const walk = (node, visit) => {
  if (!node || typeof node.type !== 'string') return;
  if (visit(node) === false) return;
  for (const key of Object.keys(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') continue;
    const v = node[key];
    if (Array.isArray(v)) v.forEach((x) => x && walk(x, visit));
    else if (v && typeof v === 'object') walk(v, visit);
  }
};
const isFn = (n) => /^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration)$/.test(n.type);
const above = (node, test) => { for (let n = node.parent; n; n = n.parent) if (test(n)) return n; return null; };
const called = (n) => n.type === 'CallExpression' && (n.callee.type === 'MemberExpression' ? n.callee.property.name : n.callee.name);
// `page: async ({ page }, use) => ...` inside extend({ ... })
const inFixture = (node) => above(node, (n) => isFn(n) && n.params.some((p) => p.type === 'Identifier' && /^use/.test(p.name)));

const chain = (call) => { // expect(X).not.toBeVisible() -> { target: X, not, matcher }
  const m = call.callee;
  if (m?.type !== 'MemberExpression') return null;
  let o = m.object, not = false;
  if (o.type === 'MemberExpression' && o.property.name === 'not') { not = true; o = o.object; }
  if (o.type !== 'CallExpression') return null;
  const e = o.callee;
  const plain = e.type === 'Identifier' && e.name === 'expect', soft = e.type === 'MemberExpression' && e.object.name === 'expect' && e.property.name === 'soft';
  return plain || soft ? { target: o.arguments[0], not, matcher: m.property.name, args: call.arguments } : null;
};

const rules = {
  // Only getByRole: in getByLabel and getByText an exact text often finds nothing (a label around its field holds the field's
  // own text too).
  // Not for rows: their name is the text of all cells, and tests name them by the first one.
  'exact-text': rule('This name also matches longer names and ignores case, so a new button can match too. Add { exact: true }.',
    `CallExpression[callee.property.name='getByRole']:not([arguments.0.value='row']) > ObjectExpression:has(Property[key.name='name'] > ${TEXT}):not(:has(Property[key.name='exact']))`),
  'no-test-id': rule('getByTestId does not see what the user sees. Use a role, a label or a text.', "CallExpression[callee.property.name='getByTestId']"),
  'no-to-pass': rule('toPass() repeats everything inside and hides why it failed. Wait for the one thing that changes, with a web-first assertion or expect.poll.', "CallExpression[callee.property.name='toPass']"),
  'no-late-wait': rule('The wait starts after the action, so the response can be over already. Start it before the action: const answer = page.waitForResponse(...); await action; await answer.',
    "ExpressionStatement > AwaitExpression > CallExpression[callee.property.name=/^waitFor(Response|Request|Event)$/]"),
  'no-throw-in-poll': rule('A throw inside expect.poll ends the waiting at once. Return a value instead.', "CallExpression[callee.object.name='expect'][callee.property.name='poll'] ThrowStatement"),
  'foreach-async': rule('Nobody waits for the async function in forEach. Use for...of with await, or Promise.all with map.',
    "CallExpression[callee.property.name='forEach'] > :matches(ArrowFunctionExpression,FunctionExpression)[async=true]"),
  // Allowed beside failOnFlakyTests: then a test that passes only on the retry still fails the run.
  'no-global-retries': rule('Retries for all tests hide tests that fail now and then. Use 0, or set failOnFlakyTests beside it, so that such a test still fails the run.',
    "ExportDefaultDeclaration ObjectExpression:not(:has(> Property[key.name='failOnFlakyTests'])) > Property[key.name='retries']:not([value.value=0])"),

  'context-in-fixture': {
    meta: { schema: [] },
    create: (context) => ({
      CallExpression(node) {
        const name = node.callee.type === 'MemberExpression' ? node.callee.property.name : '';
        const object = node.callee.type === 'MemberExpression' ? node.callee.object : null;
        const browserish = object && ((object.type === 'Identifier' && /browser$/i.test(object.name)) || called(object) === 'browser');
        const opens = (/^new(Context|Page)$/.test(name) && browserish) || (/^launch(PersistentContext)?$/.test(name) && object?.type === 'Identifier');
        if (opens && !inFixture(node)) context.report({ node, message: 'This browser or context stays open when the test fails before close(). Open it in a fixture that closes it.' });
      },
    }),
  },
  'stale-disable-comment': {
    meta: { schema: [] },
    create: (context) => ({
      Program() {
        for (const c of context.sourceCode.getAllComments()) if (/^\s*(eslint|biome|tslint|prettier)-(disable|ignore|enable)/.test(c.value)) context.report({ loc: c.loc, message: 'This comment is for a linter that does not run here. Delete it.' });
      },
    }),
  },
  'tautological-expect': {
    meta: { schema: [] },
    create: (context) => {
      const text = (n) => context.sourceCode.getText(n);
      const constant = (n) => n && (n.type === 'Literal' || (n.type === 'UnaryExpression' && n.argument.type === 'Literal') || (n.type === 'TemplateLiteral' && !n.expressions.length));
      return {
        CallExpression(node) {
          const c = chain(node);
          if (!c || !c.target) return;
          const [t, a] = [c.target, c.args[0]];
          const last = t.type === 'AwaitExpression' ? t.argument : t;
          const isCount = called(last) === 'count' || (last.type === 'MemberExpression' && last.property.name === 'length');
          if (a && !c.not && /^to(Be|Equal|StrictEqual)$/.test(c.matcher) && text(t) === text(a)) context.report({ node, message: 'This check compares a value with itself and can never fail. Compare it with what the test expects.' });
          else if (constant(t) && !c.not && c.matcher === 'toBeTruthy') context.report({ node, message: 'This check looks at a fixed value and can never fail. Check something that comes from the page.' });
          else if (isCount && !c.not && c.matcher === 'toBeGreaterThanOrEqual' && a?.value === 0) context.report({ node, message: 'A count or a length is never below 0, so this check can never fail. Write the number that you expect.' });
        },
      };
    },
  },
  // An if in a test is fine when the test's own data decides. When the page decides, the check inside can quietly never run.
  'page-decides': {
    meta: { schema: [] },
    create: (context) => {
      const STATE = /^(isVisible|isHidden|isEnabled|isDisabled|isChecked|isEditable|count|textContent|innerText|inputValue|getAttribute|allTextContents|allInnerTexts|boundingBox)$/;
      const has = (root, test) => { let hit = false; if (root) walk(root, (n) => { if (test(n)) hit = true; return !hit; }); return hit; };
      const checks = (root) => has(root, (n) => n.type === 'CallExpression' && !!chain(n));
      return {
        IfStatement(node) {
          if (!has(node.test, (n) => n.type === 'AwaitExpression' && STATE.test(called(n.argument) ?? ''))) return;
          if (checks(node.consequent) !== checks(node.alternate)) context.report({ node, message: 'What the page shows at this moment decides whether the check runs, so it can quietly never run. Say in the test what must be there, and check that every time.' });
        },
      };
    },
  },
  // Only where a page object or a helper checks: an expect() in a function outside a test.
  'no-expect-in-helper': {
    meta: { schema: [{ type: 'object' }] },
    create: (context) => {
      const mode = context.options[0]?.only ?? 'all';
      return {
        CallExpression(node) {
          const e = node.callee;
          if (!((e.type === 'Identifier' && e.name === 'expect') || (e.type === 'MemberExpression' && e.object.name === 'expect'))) return;
          if (mode === 'class' && !above(node, (n) => /^Class(Declaration|Expression)$/.test(n.type))) return;
          if (inFixture(node)) return;
          context.report({ node, message: 'This check stands in a helper. Return the locator or the value, and check it in the test.' });
        },
      };
    },
  },
  // page.clock.install() lets the time run on, so a slow computer adds real time to what runFor() or fastForward() adds.
  // Reads the imported helper files too: the pause may stand there.
  'clock-paused': {
    meta: { schema: [] },
    create: (context) => {
      const text = (n) => context.sourceCode.getText(n);
      const clock = (n, re) => n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && re.test(n.callee.property.name) && /clock$/.test(text(n.callee.object));
      const PAUSES = /\b(pauseAt|setFixedTime)\(/;
      const pausing = new Set();
      const learn = (code) => { // names of functions in that file whose body pauses the clock
        for (const part of code.split(/\n(?=(?:export )?(?:async )?(?:function|const) )/)) {
          const name = /^(?:export )?(?:async )?(?:function|const) (\w+)/.exec(part)?.[1];
          if (name && PAUSES.test(part)) pausing.add(name);
        }
      };
      return {
        ImportDeclaration(node) {
          if (!node.source.value.startsWith('.')) return;
          const base = path.resolve(path.dirname(context.filename), node.source.value);
          const file = [base, base + '.ts', base.replace(/\.js$/, '.ts')].find((f) => /\.ts$/.test(f) && existsSync(f));
          if (file) learn(readFileSync(file, 'utf8'));
        },
        'Program:exit'(program) {
          learn(context.sourceCode.text);
          walk(program, (n) => {
            if (clock(n, /^pauseAt$/) && /Date\.now\(\) ?\+ ?\d{1,3}\b(?!_|\d)/.test(text(n))) context.report({ node: n, message: 'The page has often passed this moment before the pause arrives, and then pauseAt() fails. Pause a minute ahead.' });
            if (!clock(n, /^install$/)) return;
            const scope = above(n, isFn) || program;
            let paused = false, moves = false;
            const time = n.arguments[0]?.properties?.find((p) => p.key?.name === 'time')?.value;
            walk(scope, (m) => {
              if (m.type !== 'CallExpression') return true;
              if (clock(m, /^(pauseAt|setFixedTime)$/) || pausing.has(called(m))) paused = true;
              if (clock(m, /^(runFor|fastForward)$/)) moves = true; // only in the test itself: a helper that runs a whole minute on takes no harm from extra time
              if (time && clock(m, /^pauseAt$/) && text(m.arguments[0]) === text(time)) context.report({ node: m, message: 'The clock has already passed its start time when the pause arrives, and then pauseAt() fails. Pause a little later, such as start + 200 ms.' });
              return true;
            });
            if (moves && !paused) context.report({ node: n, message: 'The fake clock runs on after install(), so a slow computer adds real time to runFor(). Pause it once the page is there: page.clock.pauseAt().' });
          });
        },
      };
    },
  },
};
export default { meta: { name: 'own' }, rules };
