/**
 * Налаштування Firebase для синхронізації. Ці значення не секретні: вони потрапляють у браузер,
 * а доступ до даних захищають правила Firestore (кожен бачить лише свій документ).
 * Поки поля порожні, синхронізація вимкнена і застосунок працює лише локально.
 */
export const FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
};

export const syncConfigured = (): boolean => !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
