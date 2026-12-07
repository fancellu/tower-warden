import { ECONOMY } from '../data/economy';
import React from 'react';
import { useGameStore } from '../store/gameStore';

export const HowToPlayModal: React.FC = () => {
  const open = useGameStore((s) => s.guideModalOpen);
  const setOpen = useGameStore((s) => s.setGuideModalOpen);

  if (!open) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(8, 4, 20, 0.84)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 40,
        padding: 16,
      }}
    >
      <div
        className="neon-panel"
        style={{
          width: 'min(820px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, color: '#4cf6ff', fontSize: 20 }}>
              TOWER WARDEN // FIELD MANUAL
            </h2>
            <div style={{ fontSize: 12, color: '#d8b4fe' }}>
              Defend the Core Beacon against digital-fluid swarms across 5 Neon Sectors.
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            style={{
              background: 'linear-gradient(135deg, #ff2a85, #7209b7)',
              border: '1px solid #ff8cc2',
              color: '#fff',
              borderRadius: 8,
              padding: '8px 18px',
              fontWeight: 800,
              fontSize: 13,
            }}
          >
            PLAY NOW
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 12,
          }}
        >
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(76, 246, 255, 0.08)',
              border: '1px solid rgba(76, 246, 255, 0.4)',
            }}
          >
            <strong style={{ color: '#4cf6ff', fontSize: 14 }}>1. BUILD &amp; PAUSE [SPACE]</strong>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#f3e8ff', lineHeight: 1.45 }}>
              You start with <strong>Cryo Spire [1]</strong> (slows &amp; freezes) and{' '}
              <strong>Napalm Prism [3]</strong> (AoE fire). Pick a tower below, click any purple
              grid pad near the cyan road, then click <strong>LAUNCH WAVE 1</strong>. Press{' '}
              <strong>Space</strong> anytime to pause while still building, upgrading, or rotating
              the camera (<code>Q</code>/<code>E</code>).
            </p>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(255, 42, 133, 0.08)',
              border: '1px solid rgba(255, 42, 133, 0.4)',
            }}
          >
            <strong style={{ color: '#ff4ecd', fontSize: 14 }}>2. DIGITAL FLUID &amp; EROSION</strong>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#f3e8ff', lineHeight: 1.45 }}>
              Enemies leave glowing digital fluid that <strong>pools at corners &amp; barriers</strong>,
              slowing them and conducting Tesla arcs, and a flooded lane pushes traffic onto the
              other route. Pressure <strong>erodes walls &amp; ridges</strong>. Most breaches are harmless
              notches, but <strong style={{ color: '#ffb347' }}>amber ridges guard shortcuts</strong>:
              if one breaks, the swarm's route gets several tiles shorter. Protect them with Synth-Resin,
              Cryo freezes, the Restore power, or by building a tower on them (occupied tiles can't erode).
            </p>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(255, 209, 102, 0.08)',
              border: '1px solid rgba(255, 209, 102, 0.4)',
            }}
          >
            <strong style={{ color: '#ffd166', fontSize: 14 }}>3. LIGHT VS. DARK RESONANCE</strong>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#f3e8ff', lineHeight: 1.45 }}>
              The top meter reacts to your unspent Credits:
              <br />• <strong>Spend Credits (&lt;30%) → DARK</strong>: Unlocks{' '}
              <em>Blackout Surge</em> (vaporizes pooled fluid) &amp; <em>Overclock</em> (+80% speed).
              <br />• <strong>Save Credits (&gt;70%) → LIGHT</strong>: Unlocks{' '}
              <em>Solar Flare</em> (orbital beam) &amp; <em>Restore</em> (heals eroded ridges).
            </p>
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: 'rgba(52, 255, 210, 0.08)',
              border: '1px solid rgba(52, 255, 210, 0.4)',
            }}
          >
            <strong style={{ color: '#34ffd2', fontSize: 14 }}>4. UNLOCKS &amp; META WORKSHOP</strong>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#f3e8ff', lineHeight: 1.45 }}>
              Reaching new waves unlocks more towers (Tesla Coil at Wave 2, Synth-Resin at Wave 3,
              Hardlight at Wave 4, Aegis at Wave 5). Open <strong>META</strong> to unlock up to 4
              Active &amp; 4 Passive slots, sell chips (85% Shard refund) to pivot, or{' '}
              <strong>merge compatible chips</strong> into Evolved Modules.
            </p>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#f3e8ff', lineHeight: 1.45 }}>
              <strong style={{ color: '#ffd166' }}>Tower Fusion:</strong> two max-tier (T3) towers side by
              side can <strong>FUSE</strong> into one of 8 evolutions (e.g. Napalm + Tesla = Plasma
              Railgun). Select a T3 tower to see what it can become.
            </p>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#f3e8ff', lineHeight: 1.45 }}>
              <strong style={{ color: '#ffd166' }}>Tower Limit &amp; Build Tax:</strong> you can build anywhere, but at most{' '}
              {ECONOMY.maxTowers} towers at once, and every tower you own makes the next one{' '}
              {Math.round(ECONOMY.buildCostRamp * 100)}% pricier to build. Upgrades never get pricier, so a few strong
              towers beat a carpet of weak ones (and fusing two into one lowers the tax).
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            fontSize: 11,
            color: '#c4b5fd',
            borderTop: '1px solid rgba(255,255,255,0.12)',
            paddingTop: 10,
          }}
        >
          <span>
            Mouse: Left-click place/inspect • Right-drag pan • Wheel zoom • Q/E rotate • Space pause
          </span>
          <span>Tablet: Tap place/inspect • Two-finger pinch zoom &amp; pan</span>
        </div>
      </div>
    </div>
  );
};
