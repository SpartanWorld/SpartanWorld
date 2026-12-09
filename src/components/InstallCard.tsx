import { Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Картка «Встановити на телефон»: кнопка для Android/Chrome, підказка для iPhone. */
export function InstallCard() {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  return (
    <section className="card panel">
      <div className="install">
        <span className="cat-icon lg neutral">
          <Smartphone aria-hidden />
        </span>
        <div className="grow">
          <h2>Встановити на телефон</h2>
          <p className="muted small">
            {prompt
              ? 'Застосунок зʼявиться на головному екрані й працюватиме без інтернету.'
              : isIOS
                ? 'У Safari натисніть «Поділитися», потім «На екран „Додому“». Застосунок працюватиме без інтернету.'
                : 'У меню браузера оберіть «Встановити застосунок» або «Додати на головний екран». Працює без інтернету.'}
          </p>
        </div>
      </div>
      {prompt && (
        <button
          className="btn wide"
          onClick={async () => {
            await prompt.prompt();
            const { outcome } = await prompt.userChoice;
            if (outcome === 'accepted') setInstalled(true);
            setPrompt(null);
          }}
        >
          Встановити
        </button>
      )}
    </section>
  );
}
