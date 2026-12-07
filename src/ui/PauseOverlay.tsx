import React from 'react';
import { SECTORS } from '../data/sectors';
import type { GameEngine } from '../engine/GameEngine';
import { useGameStore } from '../store/gameStore';

interface Props {
  engine: GameEngine | null;
}

export const PauseOverlay: React.FC<Props> = ({ engine }) => {
  const paused = useGameStore((s) => s.paused);
  const outcome = useGameStore((s) => s.sectorOutcome);
  const sectorIndex = useGameStore((s) => s.sectorIndex);
  const rewards = useGameStore((s) => s.sectorRewards);

  if (outcome !== 'playing') {
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(6, 3, 16, 0.72)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 25,
        }}
      >
        <div
          className="neon-panel"
          style={{
            padding: 24,
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            minWidth: 300,
          }}
        >
          <h2
            style={{
              margin: 0,
              color: outcome === 'victory' ? '#34ffd2' : '#ff2a85',
            }}
          >
            {outcome === 'victory' ? 'SECTOR SECURED' : 'CORE BREACHED'}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#a695c4' }}>
            {outcome === 'victory'
              ? 'Neon Shards awarded! Upgrade or pivot in Meta Workshop before the next sector.'
              : 'Earn Shards from cleared waves, refine your Meta loadout, and redeploy.'}
          </p>
          {outcome === 'victory' && rewards && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr auto',
                gap: '4px 18px',
                fontSize: 13,
                textAlign: 'left',
                padding: '8px 12px',
                borderRadius: 6,
                background: 'rgba(255, 78, 205, 0.08)',
                border: '1px solid rgba(255, 78, 205, 0.3)',
              }}
            >
              <span style={{ color: '#a695c4' }}>Sector clear bonus</span>
              <strong style={{ color: '#ff4ecd' }}>+{rewards.clearBonus} SH</strong>
              <span style={{ color: '#a695c4' }}>
                Credit salvage <span style={{ color: '#ffd166' }}>({rewards.salvageCredits} CR)</span>
              </span>
              <strong style={{ color: '#ff4ecd' }}>+{rewards.salvageShards} SH</strong>
              <span style={{ color: '#7b6c99', fontSize: 11, gridColumn: '1 / -1' }}>
                Salvage = unspent credits + tower resale value
              </span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button
              onClick={() => engine?.loadSector(sectorIndex)}
              style={{
                background: 'rgba(0, 240, 255, 0.2)',
                border: '1px solid #00f0ff',
                color: '#fff',
                borderRadius: 6,
                padding: '8px 14px',
              }}
            >
              RETRY SECTOR
            </button>
            {outcome === 'victory' && sectorIndex < SECTORS.length - 1 && (
              <button
                onClick={() => engine?.loadSector(sectorIndex + 1)}
                style={{
                  background: 'linear-gradient(135deg, #ff2a85, #7209b7)',
                  border: '1px solid #ff8cc2',
                  color: '#fff',
                  borderRadius: 6,
                  padding: '8px 14px',
                }}
              >
                NEXT SECTOR
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!paused) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 112,
        left: '50%',
        transform: 'translateX(-50%)',
        pointerEvents: 'none',
        zIndex: 15,
      }}
    >
      <div
        className="neon-panel"
        style={{
          padding: '6px 16px',
          borderColor: '#ff2a85',
          color: '#ffd166',
          fontSize: 12,
          fontWeight: 700,
          whiteSpace: 'nowrap',
        }}
      >
        PAUSED [SPACE] — TACTICAL PLANNING ACTIVE (BUILD, INSPECT, ROTATE CAMERA)
      </div>
    </div>
  );
};
