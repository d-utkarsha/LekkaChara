function toBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): ArrayBuffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out.buffer as ArrayBuffer;
}

export function isBiometricSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials?.create) &&
    Boolean(navigator.credentials?.get)
  );
}

export async function registerDeviceBiometric(displayName: string): Promise<string> {
  if (!isBiometricSupported()) {
    throw new Error('Biometric unlock is not supported in this browser.');
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: challenge.buffer as ArrayBuffer,
      rp: { name: 'LekkaChara' },
      user: {
        id: userId.buffer as ArrayBuffer,
        name: displayName || 'LekkaChara User',
        displayName: displayName || 'LekkaChara User',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },
        { alg: -257, type: 'public-key' },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'preferred',
      },
      timeout: 45_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error('Biometric setup cancelled.');
  }
  return toBase64Url(cred.rawId);
}

export async function verifyDeviceBiometric(credentialId: string): Promise<boolean> {
  if (!isBiometricSupported() || !credentialId) return false;
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: challenge.buffer as ArrayBuffer,
      allowCredentials: [
        {
          id: fromBase64Url(credentialId),
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'preferred',
      timeout: 45_000,
    },
  });
  return Boolean(assertion);
}
