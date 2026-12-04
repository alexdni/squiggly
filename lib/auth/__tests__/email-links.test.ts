import { describe, expect, it } from 'vitest';
import { confirmUrl, emailLinkType, isTokenHash } from '../email-links';

describe('email links', () => {
  it('accepts only the two link types the app sends', () => {
    expect(emailLinkType('email')).toBe('email');
    expect(emailLinkType('recovery')).toBe('recovery');
    for (const other of ['signup', 'magiclink', 'invite', 'email_change', '', null, undefined]) {
      expect(emailLinkType(other)).toBeNull();
    }
  });

  it('recognises a token hash, with or without the PKCE prefix', () => {
    const hex = 'd925681409fc91aa97c4b622db2949cf389baca561299aea1fd10540';
    expect(isTokenHash(hex)).toBe(true);
    expect(isTokenHash(`pkce_${hex}`)).toBe(true);
    expect(isTokenHash('')).toBe(false);
    expect(isTokenHash(null)).toBe(false);
    expect(isTokenHash(`${hex}&type=recovery`)).toBe(false);
    expect(isTokenHash('<script>')).toBe(false);
  });

  it('builds a return address with no query string, so the template can append one', () => {
    expect(confirmUrl('https://example.test')).toBe('https://example.test/auth/confirm');
    expect(confirmUrl('https://example.test')).not.toContain('?');
  });
});
