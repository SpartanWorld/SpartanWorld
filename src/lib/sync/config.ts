/**
 * Налаштування Firebase для синхронізації. Ці значення не секретні: вони потрапляють у браузер,
 * а доступ до даних захищають правила Firestore (кожен бачить лише свій документ).
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCC1xh2eYu4O_2pZ2jmtcUnHbKGiM2T7Ug',
  authDomain: 'dh-finance-9427a.firebaseapp.com',
  projectId: 'dh-finance-9427a',
  appId: '1:133112159731:web:98f0eac2d8b9d90b08c686',
};

export const syncConfigured = (): boolean => !!(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
