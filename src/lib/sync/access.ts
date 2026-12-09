/**
 * Хто може користуватися застосунком. Тут лише SHA-256 від адрес Google-акаунтів (у нижньому регістрі),
 * щоб самі адреси не лежали в публічному репозиторії. Справжній захист даних — правила Firestore
 * (firestore.rules), де перевіряються ті самі хеші; ця перевірка лише ховає інтерфейс від чужих.
 */
export const ALLOWED_EMAIL_SHA256 = [
  'c7fb7d923ad6e5fabbf61b6c6643d78bc73612ee74a9264eeb79d5414376fe42',
  '3f55b9dfcff5831569e570062764a10df101dcba329912e02c7bedbcb0d8eb99',
];

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function isAllowedEmail(email: string | null | undefined, verified = true): Promise<boolean> {
  if (!email || !verified) return false;
  return ALLOWED_EMAIL_SHA256.includes(await sha256Hex(email.trim().toLowerCase()));
}
