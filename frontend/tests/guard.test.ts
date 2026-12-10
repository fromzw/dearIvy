// The Focus guard setting (Section 4.8.7) covers every guard behaviour, on the laptop and on the paired phone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { laptopGuardActive, needsPhone, phoneFree, phoneGuardOn } from '../src/hooks/guardRules.ts'

test('the laptop guard runs only during a running focus interval with the setting on', () => {
  assert.equal(laptopGuardActive(true, 'focus', true, 'focus'), true)
  assert.equal(laptopGuardActive(true, 'lecture', true, 'focus'), true)
  assert.equal(laptopGuardActive(false, 'focus', true, 'focus'), false)
  assert.equal(laptopGuardActive(true, 'ivy', true, 'focus'), false)
  assert.equal(laptopGuardActive(true, 'focus', false, 'focus'), false)
  assert.equal(laptopGuardActive(true, 'focus', true, 'short'), false)
})

test('with the guard off no mode needs a paired phone; with it on Focus, Lecture and Review do', () => {
  for (const mode of ['focus', 'lecture', 'review', 'ivy'] as const) assert.equal(needsPhone(false, mode, false), false, mode)
  for (const mode of ['focus', 'lecture', 'review'] as const) assert.equal(needsPhone(true, mode, false), true, mode)
  assert.equal(needsPhone(true, 'ivy', false), false)
  assert.equal(needsPhone(true, 'focus', true), false)
})

test('with the guard off the phone is free to leave its timer in every mode', () => {
  for (const mode of ['focus', 'lecture', 'review', 'ivy'] as const) {
    for (const phase of ['focus', 'short', 'long']) {
      for (const running of [true, false]) assert.equal(phoneFree(false, mode, running, phase), true, `${mode} ${phase} ${running}`)
    }
  }
})

test('with the guard on the phone is held during focus, Lecture and Review, and free in breaks and Ivy mode', () => {
  assert.equal(phoneFree(true, 'focus', true, 'focus'), false)
  assert.equal(phoneFree(true, 'lecture', false, 'focus'), false)
  assert.equal(phoneFree(true, 'review', false, 'focus'), false)
  assert.equal(phoneFree(true, 'focus', true, 'short'), true)
  assert.equal(phoneFree(true, 'ivy', true, 'focus'), true)
})

test('the phone follows the laptop’s setting, and keeps the guard on when an older laptop page says nothing', () => {
  assert.equal(phoneGuardOn({ guard: false }), false)
  assert.equal(phoneGuardOn({ guard: true }), true)
  assert.equal(phoneGuardOn({}), true)
  assert.equal(phoneGuardOn(null), true)
})
