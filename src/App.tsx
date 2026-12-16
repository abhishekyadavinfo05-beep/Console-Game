import { useState } from 'react';
import { BigScreenView } from './views/BigScreenView';
import { ControllerView } from './views/ControllerView';

function detectInitialMode(): { mode: 'screen' | 'controller'; roomCode: string } {
  if (typeof window === 'undefined') {
    return { mode: 'screen', roomCode: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const roomParam = (params.get('room') || '').replace(/\D/g, '').slice(0, 6);
  const modeParam = params.get('mode');

  if (roomParam || modeParam === 'controller') {
    return { mode: 'controller', roomCode: roomParam };
  }

  // If opened directly on a phone / narrow touch viewport, default to Controller mode
  const isTouchPhone =
    window.innerWidth < 768 &&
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
    return (
      <ControllerView
        initialRoomCode={prefillRoom}
        onSwitchToBigScreen={() => setMode('screen')}
      />
    );
  }

  return (
    <BigScreenView
      onSwitchToController={(roomCode) => {
        if (roomCode) setPrefillRoom(roomCode);
        setMode('controller');
      }}
    />
  );
}
