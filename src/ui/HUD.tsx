import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { GameEngine } from '../engine/GameEngine';
import type { ResonancePowerId } from '../sim/ResonanceSystem';
import { useGameStore } from '../store/gameStore';

interface Props {
  engine: GameEngine | null;
}

export const HUD: React.FC<Props> = ({ engine }) => {
  const s = useGameStore(
    useShallow((st) => ({
      sectorName: st.sectorName,
      waveNumber: st.waveNumber,
      totalWaves: st.totalWaves,
      hp: st.hp,
      maxHp: st.maxHp,
      credits: st.credits,
      shards: st.meta.shards,
      activeSlotsUnlocked: st.meta.activeSlotsUnlocked,
      passiveSlotsUnlocked: st.meta.passiveSlotsUnlocked,
      resonance: st.resonance,
      resonanceZone: st.resonanceZone,
      resonanceCooldown: st.resonanceCooldown,
      waveActive: st.waveActive,
      sectorOutcome: st.sectorOutcome,
      intermissionTimer: st.intermissionTimer,
      paused: st.paused,
      gameSpeed: st.gameSpeed,
      muted: st.muted,
      retroFx: st.retroFx,
      alertText: st.alertText,
      bossActiveName: st.bossActiveName,
      setSectorModalOpen: st.setSectorModalOpen,
      setMetaModalOpen: st.setMetaModalOpen,
      setGuideModalOpen: st.setGuideModalOpen,
    }))
  );

  const zoneLabel =
    s.resonanceZone === 'dark'
      ? 'ECLIPSE [DARK]'
      : s.resonanceZone === 'light'
      ? 'SOLAR [LIGHT]'
      : 'EQUILIBRIUM';
  const zoneColor =
    s.resonanceZone === 'dark'
      ? '#ff2a85'
      : s.resonanceZone === 'light'
      ? '#ffd166'
      : '#00f0ff';

  const triggerRes = (power: ResonancePowerId) => engine?.triggerResonancePower(power);
  const isDark = s.resonanceZone === 'dark';
  const isLight = s.resonanceZone === 'light';

  return (
    <div
      style={{
        position: 'fixed',
        top: 12,
        left: 12,
        right: 12,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
        gap: 10,
        alignItems: 'start',
        pointerEvents: 'none',
        zIndex: 10,
      }}
    >
      {/* Left Column: Sector, Wave, HP, Credits, Shards */}
      <div
        className="neon-panel"
        style={{
          pointerEvents: 'auto',
          justifySelf: 'start',
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '6px 10px',
          flexWrap: 'nowrap',
        }}
      >
        <button
          onClick={() => s.setSectorModalOpen(true)}
          title="Select Sector"
          style={{
            background: 'rgba(0, 240, 255, 0.12)',
            border: '1px solid rgba(0, 240, 255, 0.4)',
            color: '#00f0ff',
            borderRadius: 6,
            padding: '4px 8px',
            fontWeight: 700,
            fontSize: 11,
            whiteSpace: 'nowrap',
          }}
        >
          {s.sectorName}
        </button>

        <div style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
          <span style={{ color: '#a695c4' }}>W </span>
          <strong style={{ color: '#fff' }}>
            {s.waveNumber}/{s.totalWaves}
          </strong>
        </div>

        <div style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
          <span style={{ color: '#a695c4' }}>HP </span>
          <strong style={{ color: s.hp <= 6 ? '#ff2a85' : '#34ffd2' }}>
            {s.hp}/{s.maxHp}
          </strong>
        </div>

        <div style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
          <span style={{ color: '#a695c4' }}>CR </span>
          <strong style={{ color: '#ffd166' }}>{s.credits}</strong>
        </div>

        <div style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
          <span style={{ color: '#a695c4' }}>SH </span>
          <strong style={{ color: '#ff4ecd' }}>{s.shards}</strong>
        </div>
      </div>

      {/* Center Column: Fixed-width Light/Dark Resonance Bar (never scoots!) */}
      <div
        className="neon-panel"
        style={{
          pointerEvents: 'auto',
          justifySelf: 'center',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 9px',
          width: 376,
          maxWidth: '92vw',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, whiteSpace: 'nowrap', gap: 3 }}>
            <span style={{ color: '#ff2a85' }}>DARK&lt;30</span>
            <strong style={{ color: zoneColor }}>
              {zoneLabel} ({s.resonance}%)
            </strong>
            <span style={{ color: '#ffd166' }}>LIGHT&gt;70</span>
          </div>
          <div
            style={{
              height: 8,
              borderRadius: 4,
              background:
                'linear-gradient(90deg, #ff006e 0%, #7209b7 30%, #00f0ff 50%, #ffd166 100%)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: -2,
                bottom: -2,
                left: `calc(${s.resonance}% - 3px)`,
                width: 6,
                background: '#fff',
                boxShadow: '0 0 8px #fff',
              }}
            />
          </div>
          <div style={{ fontSize: 9.5, color: '#c4b5fd', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            Spend → Dark &nbsp;|&nbsp; Save → Light
          </div>
        </div>

        {/* Fixed-size Resonance power slot so panel width stays rock-solid */}
        <div style={{ display: 'flex', gap: 5, width: 132, flexShrink: 0, justifyContent: 'flex-end' }}>
          {isDark ? (
            <>
              <button
                onClick={() => triggerRes('blackout_surge')}
                disabled={s.resonanceCooldown > 0}
                title="Vaporize pooled fluid & stun cluster (Dark <30%)"
                style={{
                  flex: 1,
                  background: 'rgba(255, 0, 110, 0.28)',
                  border: '1px solid #ff2a85',
                  color: '#fff',
                  borderRadius: 6,
                  padding: '4px 6px',
                  fontSize: 11,
                }}
              >
                {s.resonanceCooldown > 0 ? `${s.resonanceCooldown.toFixed(0)}s` : 'Blackout'}
              </button>
              <button
                onClick={() => triggerRes('corrupted_overclock')}
                disabled={s.resonanceCooldown > 0}
                title="+80% Tower Speed for 7s (Dark <30%)"
                style={{
                  flex: 1,
                  background: 'rgba(168, 85, 247, 0.28)',
                  border: '1px solid #a855f7',
                  color: '#fff',
                  borderRadius: 6,
                  padding: '4px 6px',
                  fontSize: 11,
                }}
              >
                Overclk
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => triggerRes('solar_flare')}
                disabled={!isLight || s.resonanceCooldown > 0}
                title="Orbital beam & reveal cloaked bosses (Light >70%)"
                style={{
                  flex: 1,
                  background: isLight ? 'rgba(255, 209, 102, 0.24)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${isLight ? '#ffd166' : 'rgba(255,255,255,0.16)'}`,
                  color: isLight ? '#ffd166' : '#7b6c99',
                  borderRadius: 6,
                  padding: '4px 6px',
                  fontSize: 11,
                }}
              >
                {s.resonanceCooldown > 0 ? `${s.resonanceCooldown.toFixed(0)}s` : 'Solar'}
              </button>
              <button
                onClick={() => triggerRes('hardlight_restoration')}
                disabled={!isLight || s.resonanceCooldown > 0}
                title="Repair eroded walls & cleanse EMP (Light >70%)"
                style={{
                  flex: 1,
                  background: isLight ? 'rgba(52, 255, 210, 0.2)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${isLight ? '#34ffd2' : 'rgba(255,255,255,0.16)'}`,
                  color: isLight ? '#34ffd2' : '#7b6c99',
                  borderRadius: 6,
                  padding: '4px 6px',
                  fontSize: 11,
                }}
              >
                Restore
              </button>
            </>
          )}
        </div>
      </div>

      {/* Right Column: Fixed-width Wave Launch, Meta, Guide, Pause, Speed, Mute */}
      <div
        className="neon-panel"
        style={{
          pointerEvents: 'auto',
          justifySelf: 'end',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '5px 7px',
          flexWrap: 'nowrap',
        }}
      >
        <button
          onClick={() => engine?.startNextWave()}
          disabled={s.waveActive || s.sectorOutcome !== 'playing'}
          style={{
            minWidth: 108,
            background:
              !s.waveActive && s.sectorOutcome === 'playing'
                ? 'linear-gradient(135deg, #ff2a85, #7209b7)'
                : 'rgba(255,255,255,0.05)',
            border: `1px solid ${
              !s.waveActive && s.sectorOutcome === 'playing'
                ? '#ff8cc2'
                : 'rgba(255,255,255,0.16)'
            }`,
            color: !s.waveActive && s.sectorOutcome === 'playing' ? '#fff' : '#8b7ca8',
            borderRadius: 6,
            padding: '5px 7px',
            fontWeight: 700,
            fontSize: 11,
            whiteSpace: 'nowrap',
          }}
        >
          {s.waveActive
            ? `WAVE ${s.waveNumber} LIVE`
            : s.waveNumber === 0
            ? 'LAUNCH WAVE 1'
            : `NEXT (${Math.ceil(s.intermissionTimer)}s)`}
        </button>

        <button
          onClick={() => s.setMetaModalOpen(true)}
          title="Meta Workshop: Slots, Blueprints & Evolutions"
          style={{
            background: 'rgba(255, 78, 205, 0.18)',
            border: '1px solid #ff4ecd',
            color: '#ffb3ea',
            borderRadius: 6,
            padding: '5px 7px',
            fontWeight: 700,
            fontSize: 11,
            whiteSpace: 'nowrap',
          }}
        >
          META {s.activeSlotsUnlocked}A/{s.passiveSlotsUnlocked}P
        </button>

        <button
          onClick={() => s.setGuideModalOpen(true)}
          title="How to Play & Mechanics Guide"
          style={{
            background: 'rgba(52, 255, 210, 0.16)',
            border: '1px solid #34ffd2',
            color: '#34ffd2',
            borderRadius: 6,
            padding: '5px 7px',
            fontWeight: 700,
            fontSize: 11,
            whiteSpace: 'nowrap',
          }}
        >
          ? GUIDE
        </button>

        <button
          onClick={() => engine?.togglePause()}
          title="Spacebar to Pause/Unpause"
          style={{
            width: 64,
            background: s.paused ? 'rgba(255, 42, 133, 0.35)' : 'rgba(0, 240, 255, 0.14)',
            border: `1px solid ${s.paused ? '#ff2a85' : '#00f0ff'}`,
            color: '#fff',
            borderRadius: 6,
            padding: '5px 4px',
            fontSize: 11,
            fontWeight: 700,
          }}
        >
          {s.paused ? 'RESUME' : 'PAUSE'}
        </button>

        <button
          onClick={() => engine?.toggleSpeed()}
          title="Toggle 1X / 2X Speed [F]"
          style={{
            width: 34,
            background: s.gameSpeed === 2 ? 'rgba(255, 209, 102, 0.25)' : 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.22)',
            color: '#fff',
            borderRadius: 6,
            padding: '5px 2px',
            fontSize: 11,
          }}
        >
          {s.gameSpeed}X
        </button>

        <button
          onClick={() => engine?.toggleRetroFx()}
          title="Film grain, scanlines & VHS effects"
          style={{
            width: 34,
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.22)',
            color: s.retroFx ? '#ffd166' : '#a695c4',
            borderRadius: 6,
            padding: '5px 2px',
            fontSize: 11,
          }}
        >
          FX
        </button>

        <button
          onClick={() => engine?.toggleMute()}
          title="Mute / Unmute Audio"
          style={{
            width: 50,
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.22)',
            color: s.muted ? '#ff2a85' : '#34ffd2',
            borderRadius: 6,
            padding: '5px 4px',
            fontSize: 11,
          }}
        >
          {s.muted ? 'MUTE' : 'AUDIO'}
        </button>
      </div>

      {/* Full-width second row: Alerts / Boss Banner (never pushes top panels) */}
      {(s.alertText || s.bossActiveName) && (
        <div
          style={{
            gridColumn: '1 / -1',
            display: 'flex',
            justifyContent: 'center',
            gap: 10,
            pointerEvents: 'none',
          }}
        >
          {s.bossActiveName && (
            <div
              className="neon-panel"
              style={{
                padding: '6px 14px',
                borderColor: '#ff2a85',
                color: '#ffd166',
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              BOSS: {s.bossActiveName}
            </div>
          )}
          {s.alertText && (
            <div
              className="neon-panel"
              style={{
                padding: '6px 14px',
                color: '#00f0ff',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {s.alertText}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
