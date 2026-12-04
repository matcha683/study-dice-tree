import { useEffect, useRef, useState } from 'react';
import { mountEngine, markReminderGuideSeen } from './legacy/engine';
import { REMINDER_GUIDE_EVENT, type ReminderGuideDetail } from './native/reminders';
import ReminderGuideModal from './components/ReminderGuideModal';
import LevelUpOverlay, { LEVEL_UP_EVENT, type LevelUpDetail } from './components/LevelUpOverlay';
import StoryOverlay, { STORY_EVENT, type StoryDetail } from './components/StoryOverlay';
import PullBackGuideModal, { PULLBACK_GUIDE_EVENT } from './components/PullBackGuideModal';

export default function App() {
  const engineRoot = useRef<HTMLDivElement>(null);
  const [guide, setGuide] = useState<ReminderGuideDetail | null>(null);
  const [levelUp, setLevelUp] = useState<LevelUpDetail | null>(null);
  const [story, setStory] = useState<StoryDetail | null>(null);
  const [pullBack, setPullBack] = useState(false);

  useEffect(() => {
    if (engineRoot.current) mountEngine(engineRoot.current);
    const onGuide = (e: Event) => setGuide((e as CustomEvent<ReminderGuideDetail>).detail ?? {});
    const onLevelUp = (e: Event) => setLevelUp((e as CustomEvent<LevelUpDetail>).detail);
    const onStory = (e: Event) => setStory((e as CustomEvent<StoryDetail>).detail);
    const onPullBack = () => setPullBack(true);
    window.addEventListener(REMINDER_GUIDE_EVENT, onGuide);
    window.addEventListener(LEVEL_UP_EVENT, onLevelUp);
    window.addEventListener(STORY_EVENT, onStory);
    window.addEventListener(PULLBACK_GUIDE_EVENT, onPullBack);
    return () => {
      window.removeEventListener(REMINDER_GUIDE_EVENT, onGuide);
      window.removeEventListener(LEVEL_UP_EVENT, onLevelUp);
      window.removeEventListener(STORY_EVENT, onStory);
      window.removeEventListener(PULLBACK_GUIDE_EVENT, onPullBack);
    };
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
      {levelUp && <LevelUpOverlay key={levelUp.level} detail={levelUp} onClose={() => setLevelUp(null)} />}
      {story && <StoryOverlay detail={story} onClose={() => setStory(null)} />}
      {pullBack && <PullBackGuideModal onClose={() => setPullBack(false)} />}
    </>
  );
}
