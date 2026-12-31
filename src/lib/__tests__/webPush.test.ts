import { describe, expect, it } from 'vitest';
import {
  isBackgroundPushSupported,
  urlBase64ToUint8Array,
  VAPID_PUBLIC_KEY,
} from '../webPush';

describe('webPush helpers', () => {
  it('decodes VAPID_PUBLIC_KEY into an uncompressed 65-byte P-256 public key', () => {
    const bytes = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(0x04);
  });

  it('handles unpadded base64url strings properly', () => {
    const bytes = urlBase64ToUint8Array('SGVsbG8');
    expect(Array.from(bytes)).toEqual([72, 101, 108, 108, 111]);
  });

  it('returns false safely for push support checks outside browser DOM', () => {
    expect(isBackgroundPushSupported()).toBe(false);
  });
});
