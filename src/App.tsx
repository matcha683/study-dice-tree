import { useEffect, useRef, useState } from 'react';
import { mountEngine, markReminderGuideSeen } from './legacy/engine';
import { REMINDER_GUIDE_EVENT, type ReminderGuideDetail } from './native/reminders';
import ReminderGuideModal from './components/ReminderGuideModal';

export default function App() {
  const engineRoot = useRef<HTMLDivElement>(null);
  const [guide, setGuide] = useState<ReminderGuideDetail | null>(null);

  useEffect(() => {
    if (engineRoot.current) mountEngine(engineRoot.current);
    const onGuide = (e: Event) => setGuide((e as CustomEvent<ReminderGuideDetail>).detail ?? {});
    window.addEventListener(REMINDER_GUIDE_EVENT, onGuide);
    return () => window.removeEventListener(REMINDER_GUIDE_EVENT, onGuide);
  }, []);

  return (
    <>
      {/* The original page (all tabs) is rendered here by the engine; React never touches its children. */}
      <div ref={engineRoot} />
      {guide && (
        <ReminderGuideModal
          pendingText={guide.text}
          onRead={markReminderGuideSeen}
          onClose={() => setGuide(null)}
        />
      )}
    </>
  );
}
