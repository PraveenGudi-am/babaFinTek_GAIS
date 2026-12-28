function b64urlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const clean = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
  const binary = window.atob(clean + pad);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bufferToB64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials && typeof navigator.credentials.create === 'function')
  );
}

export type PasskeyCreationOptionsJSON = {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: { alg: number; type: 'public-key' }[];
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  timeout?: number;
  attestation?: AttestationConveyancePreference;
  excludeCredentials?: { id: string; type: 'public-key' }[];
};

export type PasskeyRequestOptionsJSON = {
  challenge: string;
  rpId: string;
  timeout?: number;
  userVerification?: UserVerificationRequirement;
  allowCredentials?: { id: string; type: 'public-key' }[];
};

export async function runPasskeyRegistration(options: PasskeyCreationOptionsJSON, deviceName: string) {
  if (!isWebAuthnSupported()) {
    throw new Error('Passkeys are not supported in this browser.');
  }

  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: b64urlToBytes(options.challenge),
    rp: options.rp,
    user: {
      id: b64urlToBytes(options.user.id),
      name: options.user.name,
      displayName: options.user.displayName,
    },
    pubKeyCredParams: options.pubKeyCredParams,
    authenticatorSelection: options.authenticatorSelection,
    timeout: options.timeout,
    attestation: options.attestation || 'none',
    excludeCredentials: (options.excludeCredentials || []).map((c) => ({
      id: b64urlToBytes(c.id),
      type: 'public-key',
    })),
  };

  let cred: Credential | null;
  try {
    cred = await navigator.credentials.create({ publicKey });
  } catch (err: any) {
    if (err?.name === 'NotAllowedError') {
      throw new Error('Passkey prompt was cancelled or blocked. If you are inside an embedded preview, open the live site directly to register a passkey.');
    }
    if (err?.name === 'SecurityError') {
      throw new Error('Passkeys require a standalone HTTPS page (e.g., https://babafintek.com).');
    }
    throw new Error(err?.message || 'Could not create passkey on this device.');
  }

  if (!(cred instanceof PublicKeyCredential)) {
    throw new Error('No passkey credential returned by browser.');
  }

  const response = cred.response as AuthenticatorAttestationResponse;
  const spkiBuffer = typeof response.getPublicKey === 'function' ? response.getPublicKey() : null;
  const authDataBuffer =
    typeof response.getAuthenticatorData === 'function' ? response.getAuthenticatorData() : null;
  const alg = typeof response.getPublicKeyAlgorithm === 'function' ? response.getPublicKeyAlgorithm() : -7;

  if (!spkiBuffer || !authDataBuffer) {
    throw new Error('Please use a current version of Chrome, Safari, Edge, or Firefox to register passkeys.');
  }

  return {
    id: cred.id,
    deviceName,
    response: {
      clientDataJSON: bufferToB64url(response.clientDataJSON),
      authenticatorData: bufferToB64url(authDataBuffer),
      publicKey: bufferToB64url(spkiBuffer),
      publicKeyAlgorithm: alg,
    },
  };
}

export async function runPasskeyLogin(options: PasskeyRequestOptionsJSON) {
  if (!isWebAuthnSupported()) {
    throw new Error('Passkeys are not supported in this browser.');
  }

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: b64urlToBytes(options.challenge),
    rpId: options.rpId,
    timeout: options.timeout,
    userVerification: options.userVerification || 'preferred',
    allowCredentials: (options.allowCredentials || []).map((c) => ({
      id: b64urlToBytes(c.id),
      type: 'public-key',
    })),
  };

  let cred: Credential | null;
  try {
    cred = await navigator.credentials.get({ publicKey });
  } catch (err: any) {
    if (err?.name === 'NotAllowedError') {
      throw new Error('Passkey sign-in was cancelled or blocked. Make sure you have registered a passkey on this site first.');
    }
    if (err?.name === 'SecurityError') {
      throw new Error('Passkeys require a standalone HTTPS page (e.g., https://babafintek.com).');
    }
    throw new Error(err?.message || 'Could not sign in with passkey.');
  }

  if (!(cred instanceof PublicKeyCredential)) {
    throw new Error('No passkey assertion returned by browser.');
  }

  const response = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    response: {
      clientDataJSON: bufferToB64url(response.clientDataJSON),
      authenticatorData: bufferToB64url(response.authenticatorData),
      signature: bufferToB64url(response.signature),
    },
  };
}
