// index.html must embed exactly the same rule engine as rules/echo-rules.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'); const path = require('path');
const grab = s => { const a = s.indexOf('/* ECHO-RULES:BEGIN */'), b = s.indexOf('/* ECHO-RULES:END */'); assert.ok(a >= 0 && b > a, 'markers present'); return s.slice(a, b); };
test('index.html inline copy matches rules/echo-rules.js', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'rules', 'echo-rules.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.equal(grab(html), grab(src));
});
