// URL Codec Module - Reversible cipher for path segments
const KEY = 0x6B; // Obfuscation key

export function encodePath(targetUrl) {
  try {
    const jsonStr = JSON.stringify({ u: targetUrl, t: Date.now() });
    const utf8Bytes = new TextEncoder().encode(jsonStr);
    const xorBytes = new Uint8Array(utf8Bytes.length);
    for (let i = 0; i < utf8Bytes.length; i++) {
      xorBytes[i] = utf8Bytes[i] ^ (KEY + (i % 7));
    }
    let binary = '';
    const len = xorBytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(xorBytes[i]);
    }
    return btoa(binary)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  } catch (e) {
    console.error('Encoding error', e);
    return '';
  }
}

export function decodePath(encodedStr) {
  try {
    let base64 = encodedStr.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) {
      base64 += '=';
    }
    const binary = atob(base64);
    const xorBytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      xorBytes[i] = binary.charCodeAt(i) ^ (KEY + (i % 7));
    }
    const decodedStr = new TextDecoder().decode(xorBytes);
    const data = JSON.parse(decodedStr);
    return data.u;
  } catch (e) {
    console.error('Decoding error', e);
    return null;
  }
}
