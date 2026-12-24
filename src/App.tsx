import { lazy, Suspense, useState } from 'react';
import { ControllerView } from './views/ControllerView';

// Paired phones need only their controls and transport, not the game engines.
const BigScreenView = lazy(async () => ({
  default: (await import('./views/BigScreenView')).BigScreenView,
}));

function detectInitialMode(): { mode: 'screen' | 'controller'; roomCode: string } {
  if (typeof window === 'undefined') {
    return { mode: 'screen', roomCode: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const roomParam = (params.get('room') || '').replace(/\D/g, '').slice(0, 6);
  const modeParam = params.get('mode');

  if (modeParam === 'screen') return {mode:'screen',roomCode:''};
  if (roomParam || modeParam === 'controller') {
    return { mode: 'controller', roomCode: roomParam };
  }

  // If opened directly on a phone / narrow touch viewport, default to Controller mode
  const isTouchPhone =
    Math.min(window.innerWidth,window.innerHeight) < 640 &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  if (isTouchPhone) {
    return { mode: 'controller', roomCode: '' };
  }

  return { mode: 'screen', roomCode: '' };
}

export default function App() {
  const initial = detectInitialMode();
  const [mode, setMode] = useState<'screen' | 'controller'>(initial.mode);
  const [prefillRoom, setPrefillRoom] = useState<string>(initial.roomCode);

  if (mode === 'controller') {
    return <ControllerView initialRoomCode={prefillRoom} onSwitchToBigScreen={() => setMode('screen')} />;
  }

  return (
    <Suspense fallback={<div className="p-6 text-white">Loading console…</div>}>
      <BigScreenView
        onSwitchToController={(roomCode) => {
          if (roomCode) setPrefillRoom(roomCode);
          setMode('controller');
        }}
      />
    </Suspense>
  );
}
