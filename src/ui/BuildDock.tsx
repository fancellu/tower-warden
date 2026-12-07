import React from 'react';
import { useShallow } from 'zustand/react/shallow';
import { buildCost, ECONOMY } from '../data/economy';
import { META_MODULES } from '../data/metaModules';
import { TOWER_LIST } from '../data/towers';
import type { GameEngine } from '../engine/GameEngine';
import { useGameStore } from '../store/gameStore';
import { TargetDomainBadges, TowerIcon } from './TowerIcons';

interface Props {
  engine: GameEngine | null;
}

const ACTIVE_KEYS = ['Z', 'X', 'C', 'V'];

export const BuildDock: React.FC<Props> = ({ engine }) => {
  const s = useGameStore(
    useShallow((st) => ({
      coachTip: st.coachTip,
      unlockedTowers: st.meta.unlockedTowers,
      activeSlotsUnlocked: st.meta.activeSlotsUnlocked,
      equippedActive: st.meta.equippedActive,
      passiveSlotsUnlocked: st.meta.passiveSlotsUnlocked,
      equippedPassive: st.meta.equippedPassive,
      cd0: Math.ceil(st.activeCooldowns[0] ?? 0),
      cd1: Math.ceil(st.activeCooldowns[1] ?? 0),
      cd2: Math.ceil(st.activeCooldowns[2] ?? 0),
      cd3: Math.ceil(st.activeCooldowns[3] ?? 0),
      selectedBuildTower: st.selectedBuildTower,
      credits: st.credits,
      towersOwned: st.towersOwned,
      setMetaModalOpen: st.setMetaModalOpen,
    }))
  );
  const cooldowns = [s.cd0, s.cd1, s.cd2, s.cd3];
  const atCap = s.towersOwned >= ECONOMY.maxTowers;
  const unlockedSet = new Set(s.unlockedTowers);
  const unlockedTowers = TOWER_LIST.filter((t) => unlockedSet.has(t.id));
  const lockedTowers = TOWER_LIST.filter((t) => !unlockedSet.has(t.id));

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 12,
        left: 12,
        right: 12,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        pointerEvents: 'none',
        zIndex: 10,
      }}
    >
      {/* Contextual Coaching Tip */}
      {s.coachTip && (
        <div
          className="neon-panel"
          style={{
            pointerEvents: 'auto',
            padding: '6px 14px',
            borderColor: '#4cf6ff',
            background: 'rgba(18, 12, 42, 0.88)',
            color: '#e9d8fd',
            fontSize: 12,
            maxWidth: 760,
            textAlign: 'center',
          }}
        >
          {s.coachTip}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'flex-end',
          gap: 10,
          width: '100%',
        }}
      >
        {/* Active Meta Slots */}
        <div
          className="neon-panel"
          style={{
            pointerEvents: 'auto',
            display: 'flex',
            gap: 6,
            padding: '6px 8px',
            alignItems: 'center',
          }}
        >
          {Array.from({ length: s.activeSlotsUnlocked }).map((_, i) => {
            const modId = s.equippedActive[i];
            const mod = modId ? META_MODULES[modId] : null;
            const cd = cooldowns[i] ?? 0;
            return (
              <button
                key={i}
                onClick={() => (mod ? engine?.triggerActiveSlot(i) : s.setMetaModalOpen(true))}
                disabled={Boolean(mod && cd > 0)}
                title={mod ? `${mod.name}: ${mod.description}` : 'Empty Active Slot (open Meta)'}
                style={{
                  minWidth: 74,
                  padding: '6px 8px',
                  borderRadius: 7,
                  background: mod ? 'rgba(255, 78, 205, 0.2)' : 'rgba(255,255,255,0.06)',
                  border: `1px solid ${mod ? mod.color : 'rgba(255,255,255,0.24)'}`,
                  color: '#fff',
                  fontSize: 11,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span style={{ color: '#c4b5fd', fontSize: 10 }}>[{ACTIVE_KEYS[i]}]</span>
                <strong style={{ fontSize: 11 }}>{mod ? mod.name.split(' ')[0] : '+ACTIVE'}</strong>
                {cd > 0 && <span style={{ color: '#ffd166', fontSize: 10 }}>{cd.toFixed(0)}s</span>}
              </button>
            );
          })}

          <div style={{ width: 1, alignSelf: 'stretch', background: 'rgba(255,255,255,0.14)', margin: '0 2px' }} />

          {/* Passive Meta Slots: always-on, so shown as status chips rather than buttons to press */}
          {Array.from({ length: s.passiveSlotsUnlocked }).map((_, i) => {
            const modId = s.equippedPassive[i];
            const mod = modId ? META_MODULES[modId] : null;
            return (
              <button
                key={`p${i}`}
                onClick={() => s.setMetaModalOpen(true)}
                title={mod ? `${mod.name} (passive): ${mod.description}` : 'Empty Passive Slot (open Meta)'}
                style={{
                  minWidth: 74,
                  padding: '6px 8px',
                  borderRadius: 7,
                  background: mod ? 'rgba(52, 255, 210, 0.08)' : 'rgba(255,255,255,0.03)',
                  border: `1px dashed ${mod ? mod.color : 'rgba(255,255,255,0.2)'}`,
                  color: mod ? '#fff' : '#a695c4',
                  fontSize: 11,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <span style={{ color: mod ? mod.color : '#7b6c99', fontSize: 10 }}>PASSIVE</span>
                <strong style={{ fontSize: 11 }}>{mod ? mod.name.split(' ')[0] : '+PASSIVE'}</strong>
              </button>
            );
          })}
        </div>

        {/* Unlocked Towers + Teased Next Unlocks */}
        <div
          className="neon-panel"
          style={{
            pointerEvents: 'auto',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            padding: '6px 8px',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <div
            title={`Tower limit: build anywhere, but at most ${ECONOMY.maxTowers} towers at once. Upgrade, fuse or sell to make room.`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              minWidth: 52,
              padding: '4px 6px',
              borderRadius: 8,
              border: `1px solid ${atCap ? '#ff2a85' : 'rgba(255,255,255,0.18)'}`,
              color: atCap ? '#ff2a85' : '#d8c8ff',
              fontSize: 10,
              lineHeight: 1.2,
            }}
          >
            <span>TOWERS</span>
            <strong style={{ fontSize: 15, color: atCap ? '#ff2a85' : '#fff' }}>
              {s.towersOwned}/{ECONOMY.maxTowers}
            </strong>
          </div>
          {unlockedTowers.map((tw) => {
            const selected = s.selectedBuildTower === tw.id;
            const cost = buildCost(tw.tiers[0].cost, s.towersOwned);
            const affordable = s.credits >= cost && !atCap;
            return (
              <button
                key={tw.id}
                className={selected ? 'tower-card tower-card-selected' : 'tower-card'}
                onClick={() => engine?.selectBuildTower(tw.id)}
                title={`${tw.name} (${tw.damageType.toUpperCase()}) — ${tw.description} ${tw.erosionNote} Build price rises ${Math.round(ECONOMY.buildCostRamp * 100)}% for every tower you own (base ${tw.tiers[0].cost}); upgrades are not affected.`}
                style={{
                  minWidth: 96,
                  padding: '6px 8px',
                  borderRadius: 8,
                  background: selected
                    ? 'rgba(0, 240, 255, 0.28)'
                    : 'rgba(28, 16, 56, 0.9)',
                  border: `1px solid ${selected ? '#fff' : tw.color}`,
                  color: affordable ? '#fff' : '#8b7ca8',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                  boxShadow: selected ? `0 0 18px ${tw.color}` : '0 4px 12px rgba(0,0,0,0.35)',
                }}
              >
                <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', fontSize: 10 }}>
                  <span style={{ color: tw.color }}>[{tw.hotkey}]</span>
                  <span style={{ color: affordable ? '#ffd166' : '#ff2a85', fontWeight: 700 }}>{cost}</span>
                </div>
                <TowerIcon towerId={tw.id} color={tw.color} size={26} />
                <strong style={{ fontSize: 11 }}>{tw.name.split(' ')[0]}</strong>
                <TargetDomainBadges def={tw} compact />
              </button>
            );
          })}

          {lockedTowers.slice(0, 2).map((tw) => (
            <button
              key={tw.id}
              className="tower-card"
              onClick={() => s.setMetaModalOpen(true)}
              title={`${tw.name} — ${tw.unlockHint} (or unlock early for ${tw.unlockShardCost} Shards in META)`}
              style={{
                minWidth: 84,
                padding: '6px 8px',
                borderRadius: 8,
                background: 'rgba(20, 12, 38, 0.65)',
                border: '1px dashed rgba(255,255,255,0.22)',
                color: '#a695c4',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 3,
                opacity: 0.78,
              }}
            >
              <span style={{ fontSize: 9, color: '#ffd166' }}>LOCKED W{tw.unlockWave}</span>
              <TowerIcon towerId={tw.id} color="#8b7ca8" size={22} />
              <strong style={{ fontSize: 11 }}>{tw.name.split(' ')[0]}</strong>
              <TargetDomainBadges def={tw} compact />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
