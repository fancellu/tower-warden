import React, { useEffect, useRef, useState } from 'react';
import { GameEngine } from './engine/GameEngine';
import { BuildDock } from './ui/BuildDock';
import { HowToPlayModal } from './ui/HowToPlayModal';
import { HUD } from './ui/HUD';
import { InspectorPanel } from './ui/InspectorPanel';
import { MetaWorkshop } from './ui/MetaWorkshop';
import { PauseOverlay } from './ui/PauseOverlay';
import { SectorSelect } from './ui/SectorSelect';

export const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);

  useEffect(() => {
    if (!mountRef.current) return;
    const eng = new GameEngine(mountRef.current);
    setEngine(eng);
    // Dev-only handle for poking at the scene from the console or a screenshot script
    if (import.meta.env.DEV) (window as unknown as { __engine?: GameEngine }).__engine = eng;
    return () => {
      eng.dispose();
      setEngine(null);
    };
  }, []);

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
      <div className="scanline-overlay" />
      <HUD engine={engine} />
      <PauseOverlay engine={engine} />
      <InspectorPanel engine={engine} />
      <BuildDock engine={engine} />
      <MetaWorkshop engine={engine} />
      <SectorSelect engine={engine} />
      <HowToPlayModal />
    </div>
  );
};

export default App;
