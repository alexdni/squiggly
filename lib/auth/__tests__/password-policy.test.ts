import { describe, expect, it } from 'vitest';
import { passwordProblem } from '../password-policy';
import { authErrorMessage } from '../auth-messages';

describe('passwordProblem', () => {
  it('accepts a password of the minimum length', () => {
    expect(passwordProblem('abcdefgh')).toBeNull();
  });
  it('rejects a short password', () => {
    expect(passwordProblem('abcdefg')).toMatch(/at least 8/);
  });
  it('rejects more than 72 bytes, counting multi-byte characters', () => {
    expect(passwordProblem('a'.repeat(72))).toBeNull();
    expect(passwordProblem('a'.repeat(73))).toMatch(/at most 72/);
    expect(passwordProblem('é'.repeat(37))).toMatch(/at most 72/);
  });
  it('rejects a password of only spaces', () => {
    expect(passwordProblem(' '.repeat(10))).toMatch(/only spaces/);
  });
  it('rejects a confirmation that differs', () => {
    expect(passwordProblem('abcdefgh', 'abcdefgH')).toMatch(/do not match/);
    expect(passwordProblem('abcdefgh', 'abcdefgh')).toBeNull();
  });
});

describe('authErrorMessage', () => {
  it('does not reveal which of email or password was wrong', () => {
    expect(authErrorMessage({ code: 'invalid_credentials' })).toBe('Incorrect email or password.');
    expect(authErrorMessage({ message: 'Invalid login credentials' })).toBe('Incorrect email or password.');
  });
  it('maps rate limits by status when there is no known code', () => {
    expect(authErrorMessage({ status: 429 })).toMatch(/Too many attempts/);
  });
  it('never passes an unknown server message through', () => {
    expect(authErrorMessage({ code: 'user_already_exists', message: 'User already registered' })).toBe(
      'Something went wrong. Try again.'
    );
  });
});
