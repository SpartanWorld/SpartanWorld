# Налаштування синхронізації (Firebase)

Синхронізація зберігає дані в Firebase (Google), безкоштовного тарифу Spark вистачає з великим запасом.
Кожен користувач входить своїм Google-акаунтом і бачить лише свої дані.

1. Відкрийте https://console.firebase.google.com → **Create a project** (назва, напр. `dh-finance`; Google Analytics можна вимкнути).
2. **Build → Authentication → Get started → Sign-in method → Google → Enable → Save.**
3. **Authentication → Settings → Authorized domains → Add domain:** `spartanworld.github.io`.
4. **Build → Firestore Database → Create database** → регіон `eur3 (europe)` → **production mode**.
   Потім вкладка **Rules** → вставте вміст файлу [`firestore.rules`](../firestore.rules) → **Publish**.
5. **⚙ Project settings → General → Your apps → `</>` (Web)** → назва `dh` → **Register app**.
   Скопіюйте з показаного `firebaseConfig` чотири значення: `apiKey`, `authDomain`, `projectId`, `appId`
   і вставте їх у [`src/lib/sync/config.ts`](../src/lib/sync/config.ts).

Ці значення не секретні: доступ до даних захищають правила з кроку 4.

## Як це працює

- Дані завжди зберігаються локально, застосунок працює офлайн.
- Після кожної зміни (через 2 с), при поверненні в застосунок, при появі інтернету і раз на хвилину дані синхронізуються з хмарою.
- Якщо зміни зроблено на двох пристроях одночасно, вони зливаються: нові записи з обох пристроїв зберігаються,
  видалене лишається видаленим, при зміні того самого запису перемагає пристрій, який синхронізується пізніше.
- «Скинути все» і «Відновити з копії» перезаписують дані в хмарі.
- У хмарі зберігається один стиснутий документ `users/{uid}` (ліміт Firestore 1 МБ ≈ десятки тисяч операцій).
