import React from 'react';
import { SECTORS } from '../data/sectors';
import type { GameEngine } from '../engine/GameEngine';
import { useGameStore } from '../store/gameStore';

interface Props {
  engine: GameEngine | null;
}

export const SectorSelect: React.FC<Props> = ({ engine }) => {
  const open = useGameStore((s) => s.sectorModalOpen);
  const setOpen = useGameStore((s) => s.setSectorModalOpen);
  const currentIdx = useGameStore((s) => s.sectorIndex);
  const cleared = useGameStore((s) => s.meta.clearedSectors);

  if (!open || !engine) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6, 3, 16, 0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 30,
        padding: 16,
      }}
    >
      <div
        className="neon-panel"
        style={{
          width: 'min(640px, 100%)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, color: '#00f0ff', fontSize: 18 }}>SELECT SECTOR</h2>
          <button
            onClick={() => setOpen(false)}
            style={{
              background: 'rgba(255, 42, 133, 0.25)',
              border: '1px solid #ff2a85',
              color: '#fff',
              borderRadius: 6,
              padding: '6px 12px',
            }}
          >
            CLOSE
          </button>
        </div>

        {SECTORS.map((sec) => {
          const isCleared = cleared.includes(sec.id);
          const isCurrent = sec.index === currentIdx;
          return (
            <button
              key={sec.id}
              onClick={() => {
                engine.loadSector(sec.index);
                setOpen(false);
              }}
              style={{
                textAlign: 'left',
                padding: 12,
                borderRadius: 8,
                background: isCurrent ? 'rgba(0, 240, 255, 0.16)' : 'rgba(18, 10, 38, 0.85)',
                border: `1px solid ${isCurrent ? '#00f0ff' : sec.palette.gridLine}`,
                color: '#fff',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div>
                <strong style={{ color: sec.palette.gridLine, fontSize: 14 }}>{sec.name}</strong>
                <div style={{ fontSize: 12, color: '#a695c4' }}>{sec.subtitle}</div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 11 }}>
                <div style={{ color: '#ffd166' }}>Clear Bonus: +{sec.clearShardBonus}S</div>
                <div style={{ color: isCleared ? '#34ffd2' : '#807099' }}>
                  {isCleared ? 'CLEARED' : `DIFFICULTY ${sec.difficulty}`}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
